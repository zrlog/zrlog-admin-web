package com.zrlog.admin.data.repository;

import com.hibegin.common.dao.DataSourceWrapper;
import com.hibegin.common.dao.entity.BaseEntity;
import com.hibegin.common.dao.entity.Column;
import com.hibegin.common.dao.entity.Entity;
import com.hibegin.common.dao.entity.EntityRepository;
import com.zrlog.common.exception.ArgsException;
import java.sql.SQLException;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.logging.Level;
import java.util.logging.Logger;

/** The database, not a web process, owns the publishing key and the current sync attempt. */
public final class PublicationRepository {
    private static final Logger LOGGER = Logger.getLogger(PublicationRepository.class.getName());
    private static final long RETENTION = Duration.ofDays(7).toMillis();
    private static final long STALE_ATTEMPT = Duration.ofHours(2).toMillis();
    private static final String MATCH = "id=? AND user_id=? AND publish_id=? AND version=?";
    private final EntityRepository<Receipt, Long> rows;
    private final boolean transactional;

    public PublicationRepository(DataSourceWrapper db) {
        rows = new EntityRepository<>(Receipt.class, db);
        transactional = !db.isWebApi();
    }

    PublicationRepository(EntityRepository<Receipt, Long> rows) {
        this.rows = rows;
        transactional = true;
    }

    public Optional<Receipt> find(int userId, String key) throws SQLException {
        return rows.findMatching(Map.of("userId", userId, "publishId", key), 1).stream()
                .findFirst();
    }

    public Receipt reserve(int userId, String key) throws SQLException {
        long now = System.currentTimeMillis();
        rows.deleteWhere("user_id=? AND started_at<?", userId, now - RETENTION);
        var receipt = new Receipt();
        receipt.userId = userId;
        receipt.publishId = key;
        receipt.logId = 0;
        receipt.articleVersion = 0;
        receipt.state = "saving";
        receipt.startedAt = now;
        receipt.jdbcReservation = transactional;
        try {
            rows.insert(receipt);
        } catch (SQLException | RuntimeException failure) {
            if (find(userId, key).isPresent()) throw new ArgsException("publishId");
            throw failure;
        }
        return receipt;
    }

    public void saved(Receipt receipt, int logId, int version) throws SQLException {
        try {
            bind(receipt, logId, version, "running");
        } catch (SQLException | RuntimeException failure) {
            if (transactional) throw failure;
            // The remote article write already succeeded. Completion can still bind the result.
            LOGGER.log(Level.WARNING, "Could not bind publication for article " + logId, failure);
        }
    }

    private void bind(Receipt receipt, int logId, int version, String state) throws SQLException {
        Receipt patch = new Receipt();
        patch.logId = logId;
        patch.articleVersion = version;
        patch.state = state;
        patch.startedAt = System.currentTimeMillis();
        if (rows.updateWhere(
                        patch,
                        List.of("logId", "articleVersion", "state", "startedAt"),
                        MATCH + " AND state='saving'",
                        receipt.getId(),
                        receipt.userId,
                        receipt.publishId,
                        receipt.getVersion())
                != 1) throw new SQLException("Publication reservation lost");
    }

    public void rejectRolledBack(Receipt receipt) throws SQLException {
        // Remote writes may have committed even when the response never arrived.
        if (transactional) transition(receipt, receipt.getVersion(), "saving", "rejected");
    }

    boolean confirmsCommit(Receipt reserved, int logId, int version) throws SQLException {
        if (!transactional || !reserved.jdbcReservation) return false;
        var stored = find(reserved.userId, reserved.publishId).orElse(null);
        return stored != null
                && reserved.getId().equals(stored.getId())
                && stored.getVersion() == reserved.getVersion() + 1
                && "running".equals(stored.state)
                && stored.logId() == logId
                && stored.articleVersion() == version;
    }

    /** Called only after deleting the confirmed owner's lock inside the same JDBC transaction. */
    void rejectStoppedWriter(int articleId, String owner) throws SQLException {
        var match =
                java.util.regex.Pattern.compile(
                                "[0-9a-f-]{36}:publication:([0-9]+):([0-9]+):([0-9]+):([0-9]+)")
                        .matcher(owner);
        if (!match.matches() || !match.group(1).equals(Integer.toString(articleId))) return;
        var patch = new Receipt();
        patch.state = "rejected";
        rows.updateWhere(
                patch,
                List.of("state"),
                "id=? AND user_id=? AND started_at=? AND state='saving' AND log_id=0 AND article_version=0",
                Long.parseLong(match.group(2)),
                Integer.parseInt(match.group(3)),
                Long.parseLong(match.group(4)));
    }

    public boolean finish(Receipt previous, int logId, int version, String result)
            throws SQLException {
        if (transition(previous, previous.getVersion() + 1, "running", result)) return true;
        if (transactional || !"saving".equals(previous.state)) return false;
        bind(previous, logId, version, result);
        return true;
    }

    public boolean retry(Receipt receipt) throws SQLException {
        if (!receipt.retryable()) return false;
        return transition(receipt, receipt.getVersion(), receipt.state, "running");
    }

    public boolean transition(Receipt receipt, long version, String expected, String next)
            throws SQLException {
        Receipt patch = new Receipt();
        patch.state = next;
        boolean restarting = "running".equals(next);
        if (restarting) patch.startedAt = System.currentTimeMillis();
        return rows.updateWhere(
                        patch,
                        restarting ? List.of("state", "startedAt") : List.of("state"),
                        MATCH + " AND state=?",
                        receipt.getId(),
                        receipt.userId,
                        receipt.publishId,
                        version,
                        expected)
                == 1;
    }

    public void removeArticle(long logId) throws SQLException {
        Receipt removed = new Receipt();
        removed.state = "removed";
        rows.updateWhere(removed, List.of("state"), "log_id=? AND state<>'removed'", logId);
    }

    void removeForEncryption(int logId, int version, int ownerId) throws SQLException {
        Receipt removed = new Receipt();
        removed.state = "removed";
        rows.updateWhere(
                removed,
                List.of("state"),
                "log_id=? AND state<>'removed' AND EXISTS (SELECT 1 FROM log WHERE logId=? AND version=? AND userId=?)",
                logId,
                logId,
                version,
                ownerId);
    }

    @Entity(table = "log_publication", idColumn = "id", generatedId = true)
    public static final class Receipt extends BaseEntity<Long> {
        private transient boolean jdbcReservation;

        public String lockReference(int articleId) {
            if (!jdbcReservation) return null;
            return "publication:" + articleId + ":" + getId() + ":" + userId + ":" + startedAt;
        }

        @Column("user_id")
        private Integer userId;

        @Column("publish_id")
        private String publishId;

        @Column("log_id")
        private Integer logId;

        @Column("article_version")
        private Integer articleVersion;

        @Column("state")
        private String state;

        @Column("started_at")
        private Long startedAt;

        public int logId() {
            return logId;
        }

        public int articleVersion() {
            return articleVersion;
        }

        public String state() {
            return state;
        }

        public boolean retryable() {
            return "failed".equals(state)
                    || ("running".equals(state)
                            && startedAt < System.currentTimeMillis() - STALE_ATTEMPT);
        }
    }
}

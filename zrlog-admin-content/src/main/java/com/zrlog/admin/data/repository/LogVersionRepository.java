package com.zrlog.admin.data.repository;

import com.google.gson.JsonParser;
import com.hibegin.common.dao.DataSourceWrapper;
import com.hibegin.common.dao.entity.BaseRepository;
import com.hibegin.common.dao.entity.EntityRepository;
import com.hibegin.common.dao.entity.EntitySession;
import com.zaxxer.hikari.HikariDataSource;
import com.zrlog.common.CacheService;
import com.zrlog.data.cache.ArticleVisibility;
import com.zrlog.data.util.LockManager;
import com.zrlog.model.Log;
import com.zrlog.model.LogVersion;
import com.zrlog.model.WebSite;
import jakarta.inject.Inject;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.List;
import java.util.UUID;

public class LogVersionRepository extends BaseRepository<LogVersion, Long> {

    private final DataSourceWrapper database;

    public static final String TABLE_NAME = "log_version";

    public static final class Write {
        private final EntityRepository<Log, Long> articles;
        private final EntityRepository<LogVersion, Long> history;
        private final ArticleDraftRepository drafts;
        private final PublicationRepository publications;
        private final EntityRepository<WebSite, Long> websites;
        private final boolean transactional;
        private PublicationRepository.Receipt reservation;
        private int publishedId;
        private int publishedVersion;

        private Write(
                EntityRepository<Log, Long> articles,
                EntityRepository<LogVersion, Long> history,
                ArticleDraftRepository drafts,
                PublicationRepository publications,
                EntityRepository<WebSite, Long> websites,
                boolean transactional) {
            this.articles = articles;
            this.history = history;
            this.drafts = drafts;
            this.publications = publications;
            this.websites = websites;
            this.transactional = transactional;
        }

        public EntityRepository<Log, Long> articles() {
            return articles;
        }

        public EntityRepository<LogVersion, Long> history() {
            return history;
        }

        public ArticleDraftRepository drafts() {
            return drafts;
        }

        public PublicationRepository publications() {
            return publications;
        }

        public void recordPublication(PublicationRepository.Receipt receipt, int logId, int version)
                throws SQLException {
            publications.saved(receipt, logId, version);
            reservation = receipt;
            publishedId = logId;
            publishedVersion = version;
        }

        public boolean transactional() {
            return transactional;
        }

        private static final String OWNS_VISIBILITY =
                " AND EXISTS (SELECT 1 FROM website WHERE name=? AND value=? AND remark=?)";
        private WebSite visibility;
        private Runnable afterWithdrawal;

        public void prepareWithdrawal(Log article, Runnable invalidate) throws SQLException {
            java.util.Objects.requireNonNull(invalidate);
            var change = ArticleVisibility.change(article, transactional);
            if (websites.updateWhere(change, List.of("value", "remark"), "name=?", change.getName())
                    == 0) websites.insert(change);
            if (!transactional) visibility = change;
            afterWithdrawal = invalidate;
        }

        private void notifyWithdrawal() {
            if (afterWithdrawal != null) afterWithdrawal.run();
        }

        @FunctionalInterface
        private interface ArticleMutation {
            boolean execute() throws SQLException;
        }

        private boolean commitWebApiWithdrawal(ArticleMutation mutation) throws SQLException {
            // WebAPI commits the article in one statement. A missing response can follow
            // commit, but a rejected compare-and-set did not change the published article.
            boolean changedOrUnknown = true;
            try {
                changedOrUnknown = mutation.execute();
                return changedOrUnknown;
            } finally {
                if (changedOrUnknown) notifyWithdrawal();
            }
        }

        public boolean deleteArticle(Log article) throws SQLException {
            if (visibility == null) {
                articles.delete(article);
                return true;
            }
            return commitWebApiWithdrawal(
                    () ->
                            articles.deleteWhere(
                                            "logId=? AND version=?" + OWNS_VISIBILITY,
                                            article.getId(),
                                            article.getVersion(),
                                            CacheService.ARTICLE_VISIBILITY_KEY,
                                            visibility.getValue(),
                                            visibility.getRemark())
                                    == 1);
        }

        public boolean hasLargePatch(long articleId, long lower, long upper, int threshold)
                throws SQLException {
            return !history.select(
                            "WHERE log_id=? AND article_version>? AND article_version<? "
                                    + "AND length(patch_json)>? LIMIT 1",
                            articleId,
                            lower,
                            upper,
                            threshold)
                    .isEmpty();
        }

        private static final String CURRENT =
                "EXISTS (SELECT 1 FROM log WHERE logId=? AND version=?)";

        /**
         * The caller holds the existing article write lock. Remove old plaintext history first,
         * then confirm an empty history and advance the version with one compare-and-set update. No
         * plaintext reverse patch is written. Failed cleanup leaves the article unconverted; on a
         * nontransactional source a retry may continue the completed purge steps.
         */
        public boolean encryptWithoutHistory(
                Log values, List<String> fields, int logId, int version, int ownerId)
                throws SQLException {
            history.deleteWhere(
                    "log_id=? AND EXISTS (SELECT 1 FROM log WHERE logId=? AND version=? AND userId=?)",
                    logId,
                    logId,
                    version,
                    ownerId);
            drafts.removeForEncryption(logId, version, ownerId);
            publications.removeForEncryption(logId, version, ownerId);
            String predicate =
                    "logId=? AND version=? AND userId=?"
                            + " AND NOT EXISTS (SELECT 1 FROM log_version WHERE log_id=?)"
                            + " AND NOT EXISTS (SELECT 1 FROM log_draft WHERE log_id=?)"
                            + " AND NOT EXISTS (SELECT 1 FROM log_publication WHERE log_id=? AND state<>'removed')";
            var params =
                    new ArrayList<Object>(
                            Arrays.asList(logId, version, ownerId, logId, logId, logId));
            return updateArticle(values, fields, predicate, params);
        }

        private boolean updateArticle(
                Log values, List<String> fields, String predicate, List<Object> params)
                throws SQLException {
            if (visibility == null)
                return articles.updateWhere(values, fields, predicate, params.toArray()) == 1;
            params.addAll(
                    List.of(
                            CacheService.ARTICLE_VISIBILITY_KEY,
                            visibility.getValue(),
                            visibility.getRemark()));
            return commitWebApiWithdrawal(
                    () ->
                            articles.updateWhere(
                                            values,
                                            fields,
                                            predicate + OWNS_VISIBILITY,
                                            params.toArray())
                                    == 1);
        }

        /**
         * With single-statement WebAPI, advancing the article version commits the prepared patch.
         */
        public boolean publishWithHistory(
                LogVersion patch, Log values, List<String> fields, Long draftId, Long draftVersion)
                throws SQLException {
            if (transactional) throw new IllegalStateException("JDBC writes use the transaction");
            int logId = patch.getLogId();
            int version = patch.getFromVersion();
            if (patch.getArticleVersion() != version + 1)
                throw new IllegalArgumentException("version");
            // Only replace our own preparations. A concurrent writer must still prove ownership
            // of its inserted row in the statement that advances the article.
            history.deleteWhere(
                    "log_id=? AND article_version=? AND from_version=? AND json_extract(patch_json,'$._webApi')=1 AND "
                            + CURRENT,
                    logId,
                    version + 1,
                    version,
                    logId,
                    version);
            String writeId = UUID.randomUUID().toString();
            var json = JsonParser.parseString(patch.getPatchJson()).getAsJsonObject();
            json.addProperty("_webApi", 1);
            json.addProperty("_writeId", writeId);
            if (draftId != null) json.addProperty("_consumedDraft", draftId + ":" + draftVersion);
            patch.setPatchJson(json.toString());
            if (!history.insertWhen(patch, CURRENT, logId, version)) return false;
            String ownPatch =
                    "id=? AND log_id=? AND article_version=? AND from_version=?"
                            + " AND json_extract(patch_json,'$._writeId')=?";
            String predicate =
                    "logId=? AND version=? AND EXISTS (SELECT 1 FROM log_version WHERE "
                            + ownPatch
                            + ")";
            var params =
                    new ArrayList<Object>(
                            Arrays.asList(
                                    logId,
                                    version,
                                    patch.getId(),
                                    logId,
                                    version + 1,
                                    version,
                                    writeId));
            if (draftId != null) {
                predicate +=
                        " AND EXISTS (SELECT 1 FROM log_draft WHERE id=? AND log_id=?"
                                + " AND user_id=? AND base_version=? AND version=?)";
                params.addAll(
                        Arrays.asList(draftId, logId, patch.getUserId(), version, draftVersion));
            }
            if (updateArticle(values, fields, predicate, params)) return true;
            // Only a definite zero-row result permits cleanup. A transport error may follow commit.
            history.deleteWhere(ownPatch, patch.getId(), logId, version + 1, version, writeId);
            return false;
        }
    }

    @FunctionalInterface
    public interface Change<T> {
        T apply(Write write) throws SQLException;
    }

    public boolean releaseStoppedWriter(int articleId, String expected, LockManager locks)
            throws SQLException {
        if (database.isWebApi()) return locks.releaseArticleLock(articleId, expected);
        if (articleId <= 0 || expected == null || expected.isBlank()) return false;
        String key = LockManager.storageKey("write_article_" + articleId);
        return write(
                session -> {
                    var matches = session.websites.findMatching(java.util.Map.of("name", key), 1);
                    if (matches.isEmpty()) return false;
                    String owner = matches.get(0).getValue();
                    if (!LockManager.matchesArticleLock(articleId, expected, owner)) return false;
                    if (session.websites.deleteWhere("name=? AND value=?", key, owner) != 1)
                        return false;
                    session.publications.rejectStoppedWriter(articleId, owner);
                    return true;
                });
    }

    /** A JDBC revision includes the article, its reverse patch and any consumed draft. */
    public <T> T write(Change<T> change) throws SQLException {
        if (database.isWebApi()) {
            return change.apply(
                    new Write(
                            new EntityRepository<>(Log.class, database),
                            new EntityRepository<>(LogVersion.class, database),
                            new ArticleDraftRepository(database),
                            new PublicationRepository(database),
                            new EntityRepository<>(WebSite.class, database),
                            false));
        }
        Write committing = null;
        T result = null;
        try (var connection = database.getConnection()) {
            boolean sqlite =
                    "SQLite".equalsIgnoreCase(connection.getMetaData().getDatabaseProductName());
            connection.setAutoCommit(false);
            try (var session = new EntitySession(database, connection)) {
                if (sqlite) {
                    // JDBC begins a deferred SQLite transaction. Reserve the writer without
                    // changing rows before the first read, or an unrelated WAL commit can
                    // invalidate this snapshot before the article and history are saved.
                    try (var statement = connection.createStatement()) {
                        statement.executeUpdate("UPDATE log SET version=version WHERE 0");
                    }
                }
                var write =
                        new Write(
                                session.repository(Log.class),
                                session.repository(LogVersion.class),
                                new ArticleDraftRepository(
                                        session.repository(ArticleDraftRepository.Draft.class)),
                                new PublicationRepository(
                                        session.repository(PublicationRepository.Receipt.class)),
                                session.repository(WebSite.class),
                                true);
                result = change.apply(write);
                committing = write;
                connection.commit();
                return result;
            } catch (SQLException | RuntimeException | Error failure) {
                try {
                    connection.rollback();
                } catch (SQLException rollback) {
                    failure.addSuppressed(rollback);
                    // SQLite can end the transaction itself on SQLITE_FULL. Do not reuse
                    // a connection whose driver and database disagree on transaction state.
                    if (database instanceof HikariDataSource) {
                        ((HikariDataSource) database).evictConnection(connection);
                    }
                }
                throw failure;
            }
        } catch (SQLException failure) {
            // A lost commit acknowledgement can follow a durable write. Release the
            // failed connection before consulting the receipt, even with a one-slot pool.
            if (committing != null && committing.reservation != null) {
                try {
                    if (new PublicationRepository(database)
                            .confirmsCommit(
                                    committing.reservation,
                                    committing.publishedId,
                                    committing.publishedVersion)) {
                        return result;
                    }
                } catch (SQLException | RuntimeException lookupFailure) {
                    failure.addSuppressed(lookupFailure);
                }
            }
            throw failure;
        } finally {
            // Only a commit attempt can make a JDBC withdrawal visible. Release the
            // connection before cleanup, including when the acknowledgement was lost.
            if (committing != null) committing.notifyWithdrawal();
        }
    }

    @Inject
    public LogVersionRepository(DataSourceWrapper database) {
        super(LogVersion.class, database);
        this.database = database;
    }

    public boolean deleteByLogIdAndArticleVersion(Integer logId, Integer articleVersion)
            throws SQLException {
        return execute(
                "delete from " + tableName + " where log_id=? and article_version=?",
                logId,
                articleVersion);
    }

    public boolean savePatch(
            Integer logId,
            Integer articleVersion,
            String patchJson,
            Integer userId,
            String title,
            Date createdAt,
            Integer fromVersion)
            throws SQLException {
        new EntityRepository<>(
                        LogVersion.class,
                        database,
                        java.time.Clock.fixed(
                                java.time.Instant.ofEpochMilli(createdAt.getTime()),
                                java.time.ZoneOffset.UTC))
                .insert(patch(logId, articleVersion, patchJson, userId, title, fromVersion));
        return true;
    }

    public static LogVersion patch(
            Integer logId,
            Integer articleVersion,
            String patchJson,
            Integer userId,
            String title,
            Integer fromVersion) {
        LogVersion history = new LogVersion();
        history.setLogId(logId);
        history.setArticleVersion(articleVersion);
        history.setPatchJson(patchJson);
        history.setUserId(userId);
        history.setTitle(title);
        history.setFromVersion(fromVersion);
        return history;
    }

    public static final class Summary {
        public Integer articleVersion;
        public Integer fromVersion;
        public java.sql.Timestamp createdAt;
        public Integer userId;
        public String title;
    }

    public List<Summary> findVersionList(Integer logId) throws SQLException {
        return queryList(
                "SELECT article_version AS articleVersion,from_version AS fromVersion,created_at AS createdAt,user_id AS userId,title FROM log_version WHERE log_id=? AND article_version <= (SELECT version FROM log WHERE logId=?) ORDER BY article_version DESC",
                Summary.class,
                logId,
                logId);
    }

    public List<LogVersion> findReversePatchesGreaterThanVersion(
            Integer logId, Integer targetVersion) throws SQLException {
        return select(
                "WHERE log_id=? AND article_version>? ORDER BY article_version DESC",
                logId,
                targetVersion);
    }

    public List<LogVersion> findReversePatches(int logId, int targetVersion, int throughVersion)
            throws SQLException {
        return select(
                "WHERE log_id=? AND article_version>? AND article_version<=? ORDER BY article_version DESC",
                logId,
                targetVersion,
                throughVersion);
    }
}

package com.zrlog.admin.data.repository;

import com.hibegin.common.dao.DataSourceWrapper;
import com.hibegin.common.dao.entity.BaseEntity;
import com.hibegin.common.dao.entity.Column;
import com.hibegin.common.dao.entity.Entity;
import com.hibegin.common.dao.entity.EntityRepository;
import jakarta.inject.Inject;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** The caller checks article permissions and supplies the authenticated user ID. */
public final class ArticleDraftRepository {
    private static final String PUBLIC_BASE =
            "EXISTS (SELECT 1 FROM log WHERE logId=? AND version=? AND rubbish=? AND privacy=?)";
    // A replacement after discard starts at version zero again, but has a new ID.
    private static final String EXPECTED_DRAFT = "log_id=? AND user_id=? AND id=? AND version=?";
    private final EntityRepository<Draft, Long> drafts;
    private final boolean webApi;

    @Inject
    public ArticleDraftRepository(DataSourceWrapper database) {
        this.drafts = new EntityRepository<>(Draft.class, database);
        this.webApi = database.isWebApi();
    }

    ArticleDraftRepository(EntityRepository<Draft, Long> drafts) {
        this.drafts = drafts;
        this.webApi = false;
    }

    public Optional<Draft> find(int logId, int userId) throws SQLException {
        return drafts.findMatching(Map.of("logId", logId, "userId", userId), 1).stream()
                .findFirst();
    }

    public Optional<Draft> recover(int logId, int userId, int publishedVersion)
            throws SQLException {
        var found = find(logId, userId);
        if (!webApi || found.isEmpty() || found.get().getBaseVersion() >= publishedVersion)
            return found;
        var draft = found.get();
        // A successful version advance confirms this exact draft, even if cleanup was interrupted.
        int removed =
                drafts.deleteWhere(
                        EXPECTED_DRAFT
                                + " AND base_version=? AND EXISTS ("
                                + "SELECT 1 FROM log_version h JOIN log l ON l.logId=h.log_id "
                                + "WHERE h.log_id=? AND h.user_id=? AND h.from_version=? AND h.article_version=? "
                                + "AND l.version>=h.article_version AND json_extract(h.patch_json,'$._webApi')=1 "
                                + "AND json_extract(h.patch_json,'$._consumedDraft')=?)",
                        logId,
                        userId,
                        draft.getId(),
                        draft.getVersion(),
                        draft.getBaseVersion(),
                        logId,
                        userId,
                        draft.getBaseVersion(),
                        draft.getBaseVersion() + 1,
                        draft.getId() + ":" + draft.getVersion());
        return removed == 1 ? Optional.empty() : found;
    }

    public Optional<Draft> create(int logId, int userId, int baseVersion, String snapshot)
            throws SQLException {
        Draft draft = new Draft();
        draft.logId = logId;
        draft.userId = userId;
        draft.baseVersion = baseVersion;
        draft.draftJson = snapshot;
        return drafts.insertWhen(draft, PUBLIC_BASE, logId, baseVersion, false, false)
                ? Optional.of(draft)
                : Optional.empty();
    }

    public boolean replace(
            int logId,
            int userId,
            long draftId,
            long expectedVersion,
            int baseVersion,
            String snapshot)
            throws SQLException {
        Draft next = new Draft();
        next.baseVersion = baseVersion;
        next.draftJson = snapshot;
        return drafts.updateWhere(
                        next,
                        List.of("baseVersion", "draftJson"),
                        EXPECTED_DRAFT + " AND " + PUBLIC_BASE,
                        logId,
                        userId,
                        draftId,
                        expectedVersion,
                        logId,
                        baseVersion,
                        false,
                        false)
                == 1;
    }

    public boolean discard(int logId, int userId, long draftId, long expectedVersion)
            throws SQLException {
        return drafts.deleteWhere(EXPECTED_DRAFT, logId, userId, draftId, expectedVersion) == 1;
    }

    public void removeForDeletedArticle(int logId) throws SQLException {
        drafts.deleteWhere("log_id=?", logId);
    }

    void removeForEncryption(int logId, int version, int ownerId) throws SQLException {
        drafts.deleteWhere(
                "log_id=? AND EXISTS (SELECT 1 FROM log WHERE logId=? AND version=? AND userId=?)",
                logId,
                logId,
                version,
                ownerId);
    }

    @Entity(table = "log_draft", idColumn = "id", generatedId = true)
    public static final class Draft extends BaseEntity<Long> {
        @Column("log_id")
        private Integer logId;

        @Column("user_id")
        private Integer userId;

        @Column("base_version")
        private Integer baseVersion;

        @Column("draft_json")
        private String draftJson;

        public int getBaseVersion() {
            return baseVersion;
        }

        public String getDraftJson() {
            return draftJson;
        }
    }
}

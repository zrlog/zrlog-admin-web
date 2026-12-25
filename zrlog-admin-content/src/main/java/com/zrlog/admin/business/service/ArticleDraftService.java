package com.zrlog.admin.business.service;

import com.google.gson.Gson;
import com.zrlog.admin.business.audit.AdminAuditContext;
import com.zrlog.admin.business.content.ArticlePublicationScheduler;
import com.zrlog.admin.business.exception.AdminErrorCode;
import com.zrlog.admin.business.exception.EncryptedArticleException;
import com.zrlog.admin.business.exception.PermissionErrorException;
import com.zrlog.admin.business.exception.UpdateArticleExpireException;
import com.zrlog.admin.business.rest.request.DiscardArticleDraftRequest;
import com.zrlog.admin.business.rest.request.ScheduleArticleDraftRequest;
import com.zrlog.admin.business.rest.request.UpdateArticleRequest;
import com.zrlog.admin.business.rest.response.ArticleDraftResponse;
import com.zrlog.admin.data.repository.ArticleDraftRepository;
import com.zrlog.common.exception.ArgsException;
import com.zrlog.data.security.AccountAccess;
import com.zrlog.data.security.AccountAction;
import com.zrlog.model.Log;
import jakarta.inject.Inject;
import java.sql.SQLException;
import java.util.Objects;
import java.util.function.Supplier;

public final class ArticleDraftService {
    private static final Gson GSON = new Gson();
    private final AdminArticleService articles;
    private final ArticleDraftRepository drafts;
    private final AccountPermissionService permissions;
    private final AccountIdentityService identities;
    private final Supplier<ArticlePublicationScheduler> scheduler;

    @Inject
    public ArticleDraftService(
            AdminArticleService articles,
            ArticleDraftRepository drafts,
            AccountPermissionService permissions,
            AccountIdentityService identities,
            Supplier<ArticlePublicationScheduler> scheduler) {
        this.scheduler = scheduler;
        this.articles = articles;
        this.drafts = drafts;
        this.permissions = permissions;
        this.identities = identities;
    }

    private static void requireId(Integer logId) {
        if (logId == null || logId <= 0) throw new ArgsException("logId");
    }

    private Log editable(AccountAccess actor, int logId) throws SQLException {
        var current = identities.revalidate(actor);
        permissions.require(current, AccountAction.ARTICLE_READ);
        permissions.require(current, AccountAction.ARTICLE_UPDATE);
        Log row = permissions.article(current, logId, true);
        if (!AccountPermissionService.isPublic(row)) throw new PermissionErrorException();
        return row;
    }

    public ArticleDraftResponse load(AccountAccess actor, Integer logId) throws SQLException {
        requireId(logId);
        Log row = editable(actor, logId);
        return response(logId, actor.getUserId(), row);
    }

    private ArticleDraftResponse response(int logId, int userId, Log row) throws SQLException {
        ArticleDraftResponse result = new ArticleDraftResponse();
        result.publishedVersion = Math.toIntExact(row.getVersion());
        var saved = drafts.recover(logId, userId, result.publishedVersion).orElse(null);
        if (saved == null) return result;
        var snapshot = GSON.fromJson(saved.getDraftJson(), UpdateArticleRequest.class);
        snapshot.setLogId(logId);
        snapshot.setVersion(saved.getBaseVersion());
        snapshot.setDraftId(saved.getId());
        snapshot.setDraftVersion(saved.getVersion());
        result.article = snapshot;
        result.updatedAt = saved.getUpdatedAt().getTime();
        return result;
    }

    public ArticleDraftResponse save(AccountAccess actor, UpdateArticleRequest body)
            throws SQLException {
        Integer logId = body.getLogId();
        requireId(logId);
        if (body.getVersion() == null || body.getVersion() < 0) throw new ArgsException("version");
        Long id = body.getDraftId();
        Long version = body.getDraftVersion();
        if ((id == null) != (version == null) || (id != null && (id <= 0 || version < 0))) {
            throw new ArgsException("draftId/draftVersion");
        }
        body.doValid();
        if (EncryptedArticle.requested(body))
            throw new EncryptedArticleException(AdminErrorCode.ARTICLE_ENCRYPTED_DRAFT);
        var lock = articles.lockForWrite(logId);
        try {
            Log row = editable(actor, logId);
            int userId = actor.getUserId();
            if (!Objects.equals(row.getVersion(), body.getVersion().longValue())) {
                throw new UpdateArticleExpireException();
            }
            // Transport controls are not part of a recoverable document.
            body.setTransparentPublish(false);
            body.setPublishAt(null);
            body.setPublishId(null);
            body.setConversationId(null);
            body.setRubbish(true);
            body.setDraftId(null);
            body.setDraftVersion(null);
            String json = GSON.toJson(body);
            if (id == null) {
                if (drafts.recover(logId, userId, body.getVersion()).isPresent()
                        || drafts.create(logId, userId, body.getVersion(), json).isEmpty()) {
                    throw new UpdateArticleExpireException();
                }
            } else if (!drafts.replace(logId, userId, id, version, body.getVersion(), json)) {
                throw new UpdateArticleExpireException();
            }
            return response(logId, userId, row);
        } finally {
            lock.unlock();
        }
    }

    UpdateArticleRequest confirmed(
            AccountAccess actor, int logId, int version, long draftId, long draftVersion)
            throws SQLException {
        permissions.require(actor, AccountAction.ARTICLE_PUBLISH);
        var saved = load(actor, logId);
        var draft = saved.article;
        if (draft == null
                || draft.isPrivacy()
                || saved.publishedVersion != version
                || draft.getVersion() != version
                || draft.getDraftId() != draftId
                || draft.getDraftVersion() != draftVersion)
            throw new UpdateArticleExpireException();
        return draft;
    }

    public ArticlePublicationScheduler.Schedule schedule(
            AccountAccess actor, ScheduleArticleDraftRequest body, AdminAuditContext audit)
            throws Exception {
        body.doValid();
        var host = scheduler.get();
        if (host == null) throw new ArgsException("publishAt");
        var draft = confirmed(actor, body.logId, body.version, body.draftId, body.draftVersion);
        return host.scheduleRevision(
                actor,
                body.logId,
                body.version,
                body.draftId,
                body.draftVersion,
                draft.getTitle(),
                body.publishAt,
                audit);
    }

    public void discard(AccountAccess actor, DiscardArticleDraftRequest body) throws SQLException {
        body.doValid();
        var lock = articles.lockForWrite(body.logId);
        try {
            editable(actor, body.logId);
            if (!drafts.discard(body.logId, actor.getUserId(), body.draftId, body.draftVersion)) {
                throw new UpdateArticleExpireException();
            }
        } finally {
            lock.unlock();
        }
    }
}

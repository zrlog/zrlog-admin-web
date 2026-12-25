package com.zrlog.admin.business.service;

import com.hibegin.common.util.LoggerUtil;
import com.hibegin.http.server.api.HttpRequest;
import com.zrlog.admin.business.audit.AdminAuditContext;
import com.zrlog.admin.business.exception.ArticleMarkdownRenderException;
import com.zrlog.admin.business.rest.request.CreateArticleRequest;
import com.zrlog.admin.business.rest.request.UpdateArticleRequest;
import com.zrlog.admin.business.rest.response.AdminPageDataResponse;
import com.zrlog.admin.business.rest.response.ArticleGlobalResponse;
import com.zrlog.admin.business.rest.response.ArticlePublicationStatus;
import com.zrlog.admin.business.rest.response.CreateOrUpdateArticleResponse;
import com.zrlog.admin.business.rest.response.DeleteResponse;
import com.zrlog.admin.business.type.AdminAuditAction;
import com.zrlog.admin.data.repository.PublicationRepository;
import com.zrlog.business.plugin.type.StaticSiteType;
import com.zrlog.business.service.CacheRefreshService;
import com.zrlog.business.service.MarkdownRenderer;
import com.zrlog.common.exception.ArgsException;
import com.zrlog.data.exception.DAOException;
import com.zrlog.data.security.AccountAccess;
import com.zrlog.util.I18nUtil;
import jakarta.inject.Inject;
import jakarta.inject.Singleton;
import java.sql.SQLException;
import java.util.Arrays;
import java.util.List;
import java.util.Objects;
import java.util.logging.Level;
import java.util.logging.Logger;

@Singleton
public class ArticlePublishingService {
    private static final Logger LOGGER = LoggerUtil.getLogger(ArticlePublishingService.class);
    private final AdminAuditService adminAuditService;
    private final MessageCenterOperationService messageCenterOperationService;
    private final AdminArticleService articleService;
    private final ArticleQueryService queries;
    private final java.util.function.Supplier<
                    com.zrlog.admin.business.content.ArticlePublicationScheduler>
            scheduler;
    private final AccountPermissionService permissions;

    private final CacheRefreshService cacheRefresh;
    private final MarkdownRenderer markdownRenderer;

    @Inject
    public ArticlePublishingService(
            AdminArticleService articleService,
            ArticleQueryService queries,
            CacheRefreshService cacheRefresh,
            MarkdownRenderer markdownRenderer,
            AdminAuditService adminAuditService,
            MessageCenterOperationService messageCenterOperationService,
            java.util.function.Supplier<
                            com.zrlog.admin.business.content.ArticlePublicationScheduler>
                    scheduler,
            AccountPermissionService permissions) {
        this.scheduler = scheduler;
        this.permissions = permissions;
        this.adminAuditService = adminAuditService;
        this.messageCenterOperationService = messageCenterOperationService;

        this.articleService = articleService;
        this.queries = queries;
        this.cacheRefresh = cacheRefresh;
        this.markdownRenderer = Objects.requireNonNull(markdownRenderer);
    }

    // Standalone content consumers can publish immediately without installing the host scheduler.
    public ArticlePublishingService(
            AdminArticleService articles,
            ArticleQueryService queries,
            CacheRefreshService cache,
            MarkdownRenderer markdown,
            AdminAuditService audit,
            MessageCenterOperationService messages) {
        this(articles, queries, cache, markdown, audit, messages, () -> null, null);
    }

    private boolean scheduled(CreateArticleRequest body) {
        return body.getPublishAt() != null && body.getPublishAt() > System.currentTimeMillis();
    }

    private boolean preparePublication(AccountAccess actor, CreateArticleRequest body)
            throws SQLException {
        if (!scheduled(body)) return false;
        AccountPermissionService.requireActions(
                actor, List.of("article.read", "article.update", "article.publish"));
        if (body.isRubbish() || body.isPrivacy() || scheduler.get() == null)
            throw new com.zrlog.common.exception.ArgsException("publishAt");
        if (body instanceof UpdateArticleRequest) {
            var current =
                    permissions.article(actor, ((UpdateArticleRequest) body).getLogId(), true);
            if (!Boolean.TRUE.equals(current.getRubbish()))
                throw new com.zrlog.common.exception.ArgsException("publishAt");
        }
        body.setRubbish(true);
        return true;
    }

    private void schedulePublication(
            AccountAccess actor,
            CreateArticleRequest body,
            CreateOrUpdateArticleResponse saved,
            AdminAuditContext audit,
            boolean scheduled) {
        if (!scheduled) {
            if (!Boolean.TRUE.equals(saved.getRubbish())
                    && !Boolean.TRUE.equals(saved.getPrivacy())
                    && scheduler.get() != null) {
                try {
                    scheduler.get().cancel(actor, saved.getLogId(), audit);
                } catch (Exception failure) {
                    LOGGER.log(
                            Level.WARNING,
                            "Could not pause the previous publication plan for article "
                                    + saved.getLogId(),
                            failure);
                }
            }
            return;
        }
        try {
            saved.setPublicationSchedule(
                    scheduler
                            .get()
                            .schedule(
                                    actor,
                                    saved.getLogId(),
                                    saved.getVersion(),
                                    body.getTitle(),
                                    body.getPublishAt(),
                                    audit));
        } catch (Exception failure) {
            // The draft is durable already. Return its real ID/version so retrying cannot duplicate
            // the article.
            var result =
                    new com.zrlog.admin.business.content.ArticlePublicationScheduler.Schedule();
            result.state = "failed";
            result.publishAt = body.getPublishAt();
            result.articleVersion = saved.getVersion();
            saved.setPublicationSchedule(result);
            LOGGER.log(
                    Level.WARNING,
                    "Publication schedule failed for saved draft " + saved.getLogId(),
                    failure);
        }
    }

    public void prepareEditorRequest(AccountAccess actor, CreateArticleRequest request)
            throws SQLException {
        if (request instanceof UpdateArticleRequest && blank(request.getEditorType())) {
            Integer id = ((UpdateArticleRequest) request).getLogId();
            if (id != null && id > 0) {
                request.setEditorType(articleService.storedEditorType(actor, id));
            }
        }
        prepareRequest(request);
    }

    private static boolean blank(String value) {
        return value == null || value.isBlank();
    }

    static void inferEditorType(CreateArticleRequest request) {
        if (blank(request.getEditorType()) && !blank(request.getMarkdown())) {
            request.setEditorType("markdown");
        }
    }

    public void prepareRequest(CreateArticleRequest request) {
        if (EncryptedArticle.requested(request)) return;
        inferEditorType(request);
        if (!"markdown".equals(request.getEditorType())
                || !blank(request.getContent())
                || blank(request.getMarkdown())) return;
        String content;
        try {
            content = markdownRenderer.render(request.getMarkdown());
        } catch (RuntimeException | LinkageError failure) {
            LOGGER.log(Level.WARNING, "Markdown rendering failed", failure);
            throw new ArticleMarkdownRenderException();
        }
        if (blank(content)) throw new ArticleMarkdownRenderException();
        request.setContent(content);
    }

    public DeleteResponse deleteArticles(AccountAccess actor, String ids, AdminAuditContext audit)
            throws SQLException {
        boolean deleted =
                Arrays.stream(ids.split(","))
                        .allMatch(
                                id -> {
                                    try {
                                        boolean removed =
                                                articleService.delete(actor, Long.valueOf(id));
                                        if (removed) {
                                            cacheRefresh.invalidatePublicPages();
                                            this.adminAuditService.record(
                                                    audit, AdminAuditAction.DELETE_ARTICLE, id);
                                        }
                                        return removed;
                                    } catch (SQLException e) {
                                        throw new DAOException(e);
                                    }
                                });
        return new DeleteResponse(deleted);
    }

    public boolean shouldUseTransparentPublishStream(CreateArticleRequest request) {
        return !scheduled(request)
                && request.isTransparentPublish()
                && !request.isRubbish()
                && !request.isPrivacy();
    }

    public CreateOrUpdateArticleResponse saveFromEditor(
            AccountAccess actor,
            CreateArticleRequest body,
            AdminAuditContext audit,
            HttpRequest request)
            throws SQLException {
        String id = body.getPublishId();
        if (id != null && (scheduled(body) || body.isPrivacy() || body.isRubbish()))
            throw new com.zrlog.common.exception.ArgsException("publishId");
        if (id == null)
            return body instanceof UpdateArticleRequest
                    ? update(actor, (UpdateArticleRequest) body, audit)
                    : create(actor, body, audit);
        PublicationReceipts.validate(actor.getUserId(), id);
        var store = articleService.publications();
        var reserved = store.reserve(actor.getUserId(), id);
        try {
            var saved = articleService.save(actor, body, null, reserved);
            schedulePublication(actor, body, saved, audit, false);
            if (!(body instanceof UpdateArticleRequest))
                adminAuditService.record(audit, AdminAuditAction.CREATE_ARTICLE, body.getTitle());
            recordPublication(body, saved, audit);
            var task =
                    saved.isPublicCacheRefreshRequired()
                            ? cacheRefresh.updateCacheAsync(request, List.of(StaticSiteType.BLOG))
                            : java.util.concurrent.CompletableFuture.completedFuture(false);
            saved.setPublicationTask(
                    observe(
                            store,
                            reserved,
                            Math.toIntExact(saved.getLogId()),
                            saved.getVersion(),
                            task));
            return saved;
        } catch (RuntimeException | SQLException error) {
            try {
                store.rejectRolledBack(reserved);
            } catch (SQLException | RuntimeException cleanup) {
                error.addSuppressed(cleanup);
            }
            throw error;
        }
    }

    private java.util.concurrent.CompletableFuture<Boolean> observe(
            PublicationRepository store,
            PublicationRepository.Receipt previous,
            int articleId,
            int version,
            java.util.concurrent.CompletableFuture<Boolean> task) {
        return task.whenComplete(
                (generated, failure) -> {
                    String state =
                            failure != null
                                    ? "failed"
                                    : Boolean.TRUE.equals(generated) ? "success" : "not-required";
                    try {
                        if (!store.finish(previous, articleId, version, state)) return;
                        if (failure != null || Boolean.TRUE.equals(generated))
                            recordBlogStaticSiteSync(failure == null);
                    } catch (SQLException | RuntimeException error) {
                        LOGGER.log(
                                Level.WARNING,
                                "Could not record publication refresh result",
                                error);
                    }
                });
    }

    private static PublicationRepository.Receipt lookup(
            PublicationRepository store, int owner, String id) throws SQLException {
        PublicationReceipts.validate(owner, id);
        return store.find(owner, id)
                .filter(row -> !"removed".equals(row.state()))
                .orElseThrow(() -> new ArgsException("publishId"));
    }

    public ArticlePublicationStatus publication(
            AccountAccess actor, String id, HttpRequest request, boolean retry)
            throws SQLException {
        var store = articleService.publications();
        var receipt = lookup(store, actor.getUserId(), id);
        if (receipt.logId() == 0)
            return new ArticlePublicationStatus(id, 0, 0, receipt.state(), false);
        var article = permissions.article(actor, receipt.logId(), retry);
        boolean current =
                article.getVersion() == receipt.articleVersion()
                        && !Boolean.TRUE.equals(article.getPrivacy())
                        && !Boolean.TRUE.equals(article.getRubbish());
        if (retry && current) {
            AccountPermissionService.requireActions(
                    actor, List.of("article.read", "article.update", "article.publish"));
            if (store.retry(receipt))
                observe(
                        store,
                        receipt,
                        receipt.logId(),
                        receipt.articleVersion(),
                        cacheRefresh.updateCacheAsync(request, List.of(StaticSiteType.BLOG)));
            receipt = lookup(store, actor.getUserId(), id);
        }
        return new ArticlePublicationStatus(
                id,
                receipt.logId(),
                receipt.articleVersion(),
                receipt.state(),
                current,
                receipt.retryable());
    }

    public AdminPageDataResponse<ArticleGlobalResponse> editorResponse(
            AccountAccess actor,
            CreateOrUpdateArticleResponse saved,
            boolean refreshCache,
            HttpRequest request,
            String id)
            throws SQLException {
        var detail = articleResponse(actor, saved, refreshCache && id == null, request);
        if (id != null) {
            detail.getData().publication =
                    new ArticlePublicationStatus(
                            id,
                            saved.getLogId(),
                            saved.getVersion(),
                            PublicationReceipts.status(saved.publicationTask()),
                            detail.getData().getArticle().getVersion() == saved.getVersion());
        }
        return detail;
    }

    public boolean isTransparentPublish(
            CreateArticleRequest request, CreateOrUpdateArticleResponse response) {
        return request.isTransparentPublish()
                && Objects.equals(response.getRubbish(), false)
                && !Objects.equals(response.getPrivacy(), true);
    }

    public CreateOrUpdateArticleResponse create(
            AccountAccess actor, CreateArticleRequest body, AdminAuditContext audit)
            throws SQLException {
        return create(actor, body, audit, null);
    }

    CreateOrUpdateArticleResponse create(
            AccountAccess actor, CreateArticleRequest body, AdminAuditContext audit, String runId)
            throws SQLException {
        boolean scheduled = preparePublication(actor, body);
        CreateOrUpdateArticleResponse response = articleService.create(actor, body, runId);
        schedulePublication(actor, body, response, audit, scheduled);
        this.adminAuditService.record(audit, AdminAuditAction.CREATE_ARTICLE, body.getTitle());
        recordPublication(body, response, audit);
        return response;
    }

    public CreateOrUpdateArticleResponse update(
            AccountAccess actor, UpdateArticleRequest body, AdminAuditContext audit)
            throws SQLException {
        boolean scheduled = preparePublication(actor, body);
        CreateOrUpdateArticleResponse response = articleService.update(actor, body);
        if (response.isPublicCacheRefreshRequired() && (body.isPrivacy() || body.isRubbish()))
            cacheRefresh.invalidatePublicPages();
        schedulePublication(actor, body, response, audit, scheduled);
        recordPublication(body, response, audit);
        return response;
    }

    private void recordPublication(
            CreateArticleRequest body,
            CreateOrUpdateArticleResponse saved,
            AdminAuditContext audit) {
        // Admin APIs, MCP and the built-in assistant share the same publication policy.
        if (Objects.equals(saved.getRubbish(), false)
                && Objects.equals(saved.getPrivacy(), false)) {
            this.adminAuditService.record(audit, AdminAuditAction.PUBLISH_ARTICLE, body.getTitle());
        }
    }

    public AdminPageDataResponse<ArticleGlobalResponse> articleResponse(
            AccountAccess actor,
            CreateOrUpdateArticleResponse saveResponse,
            boolean refreshCache,
            HttpRequest request)
            throws SQLException {
        AdminPageDataResponse<ArticleGlobalResponse> detail =
                queries.loadDetailById(actor, saveResponse.getLogId() + "", request);
        if (refreshCache && saveResponse.isPublicCacheRefreshRequired()) {
            // The article is already saved. Refresh public data now, but do not hold
            // the editor's acknowledgement while plugins regenerate the static site.
            cacheRefresh.updateCache(true, request, List.of(StaticSiteType.BLOG));
        }
        detail.getData().setPublicationSchedule(saveResponse.getPublicationSchedule());
        if (saveResponse.getPublicationSchedule() != null) {
            detail.setMessage(
                    I18nUtil.getAdminBackendStringFromRes(
                            "scheduled".equals(saveResponse.getPublicationSchedule().state)
                                    ? "admin.assistant.publish.success.scheduled"
                                    : "admin.assistant.publish.error.scheduleFailed"));
            return detail;
        }
        boolean saved =
                Objects.equals(saveResponse.getRubbish(), true)
                        || Objects.equals(saveResponse.getPrivacy(), true);
        detail.setMessage(
                I18nUtil.getAdminBackendStringFromRes(
                        saved ? "admin.article.save.success" : "admin.article.release.success"));
        return detail;
    }

    public void updateBlogCacheWithStaticSyncNotice(HttpRequest request) {
        try {
            cacheRefresh.updateCacheSynchronouslyOrThrow(request, List.of(StaticSiteType.BLOG));
            recordBlogStaticSiteSync(true);
        } catch (RuntimeException e) {
            recordBlogStaticSiteSync(false);
            throw e;
        }
    }

    private void recordBlogStaticSiteSync(boolean synced) {
        if (cacheRefresh.isStaticSiteDisabled()) {
            return;
        }
        try {
            this.messageCenterOperationService.recordBlogStaticSiteSync(synced);
        } catch (Exception e) {
            LOGGER.log(Level.FINE, "Record blog static sync notice failed", e);
        }
    }
}

package com.zrlog.admin.web.controller.api;

import com.hibegin.common.dao.dto.Direction;
import com.hibegin.common.dao.dto.OrderBy;
import com.hibegin.common.dao.dto.PageRequest;
import com.hibegin.common.dao.dto.PageRequestImpl;
import com.hibegin.common.util.StringUtils;
import com.hibegin.http.HttpMethod;
import com.hibegin.http.annotation.RequestMethod;
import com.hibegin.http.annotation.ResponseBody;
import com.zrlog.admin.business.content.ArticlePublishCheck;
import com.zrlog.admin.business.exception.PermissionErrorException;
import com.zrlog.admin.business.rest.base.UserPreferences;
import com.zrlog.admin.business.rest.request.CreateArticleRequest;
import com.zrlog.admin.business.rest.request.UpdateArticleRequest;
import com.zrlog.admin.business.rest.response.*;
import com.zrlog.admin.business.service.AdminPageDataFactory;
import com.zrlog.admin.business.service.ArticleDraftService;
import com.zrlog.admin.business.service.ArticlePublishingService;
import com.zrlog.admin.business.service.ArticleQueryService;
import com.zrlog.admin.business.service.UserPreferenceService;
import com.zrlog.admin.util.AdminStaticSiteSsePublisher;
import com.zrlog.admin.web.annotation.RefreshCache;
import com.zrlog.admin.web.annotation.RequiresAction;
import com.zrlog.admin.web.audit.AdminAuditContexts;
import com.zrlog.admin.web.security.AdminRequestIdentity;
import com.zrlog.admin.web.token.AdminTokenThreadLocal;
import com.zrlog.business.plugin.type.StaticSiteType;
import com.zrlog.business.util.ControllerUtil;
import com.zrlog.common.controller.BaseController;
import com.zrlog.common.exception.ArgsException;
import com.zrlog.common.rest.response.ApiStandardResponse;
import com.zrlog.data.security.AccountAction;
import com.zrlog.util.ZrLogUtil;
import jakarta.inject.Inject;
import java.io.IOException;
import java.sql.SQLException;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Supplier;

public class AdminArticleController extends BaseController {
    private final UserPreferenceService userPreferenceService;
    private final AdminRequestIdentity requestIdentity;

    private final AdminPageDataFactory pages;

    private final ArticleQueryService articleService;
    private final ArticleDraftService drafts;
    private final Supplier<ArticlePublishCheck> publishCheck;
    private final ArticlePublishingService publishingService;
    private final AdminStaticSiteSsePublisher staticSitePublisher;

    @Inject
    public AdminArticleController(
            ArticleQueryService articleService,
            ArticleDraftService drafts,
            ArticlePublishingService publishingService,
            AdminStaticSiteSsePublisher staticSitePublisher,
            Supplier<ArticlePublishCheck> publishCheck,
            AdminPageDataFactory pages,
            UserPreferenceService userPreferenceService,
            AdminRequestIdentity requestIdentity) {
        this.requestIdentity = requestIdentity;
        this.userPreferenceService = userPreferenceService;

        this.pages = pages;
        this.publishCheck = Objects.requireNonNull(publishCheck);
        this.articleService = articleService;
        this.drafts = drafts;
        this.staticSitePublisher = staticSitePublisher;
        this.publishingService = publishingService;
    }

    @RefreshCache(async = true, updateStaticSites = StaticSiteType.BLOG)
    @ResponseBody
    @RequiresAction(
            value = AccountAction.ARTICLE_DELETE,
            articleIds = true,
            descriptionKey = "article.delete")
    @RequestMethod(method = HttpMethod.POST)
    public DeleteResponse delete() throws SQLException {
        if (ZrLogUtil.isPreviewMode()) {
            throw new PermissionErrorException();
        }
        String idStr = getParamWithEmptyCheck("id");
        if (StringUtils.isEmpty(idStr)) {
            throw new ArgsException("id");
        }
        return publishingService.deleteArticles(
                requestIdentity.current(),
                idStr,
                AdminAuditContexts.from(request, AdminTokenThreadLocal.getUserId()));
    }

    @RequestMethod(method = HttpMethod.POST)
    @RequiresAction(
            value = AccountAction.ARTICLE_CREATE,
            conditional = AccountAction.ARTICLE_PUBLISH,
            descriptionKey = "article.create")
    public void create() throws SQLException, IOException {
        save(getRequestBodyWithNullCheck(CreateArticleRequest.class));
    }

    @RequestMethod(method = HttpMethod.POST)
    @RequiresAction(
            value = AccountAction.ARTICLE_UPDATE,
            conditional = AccountAction.ARTICLE_PUBLISH,
            descriptionKey = "article.update")
    public void update() throws SQLException, IOException {
        save(getRequestBodyWithNullCheck(UpdateArticleRequest.class));
    }

    private void save(CreateArticleRequest body) throws SQLException, IOException {
        var actor = requestIdentity.current();
        publishingService.prepareEditorRequest(actor, body);
        var audit = AdminAuditContexts.from(request, actor.getUserId());
        if (publishingService.shouldUseTransparentPublishStream(body)) {
            writeTransparentPublishStream(
                    body, () -> publishingService.saveFromEditor(actor, body, audit, request));
            return;
        }
        renderArticleSaveResponse(
                body, publishingService.saveFromEditor(actor, body, audit, request));
    }

    @ResponseBody
    @RequestMethod(method = HttpMethod.GET)
    @RequiresAction(value = AccountAction.ARTICLE_READ, descriptionKey = "article.editor")
    public ApiStandardResponse<ArticlePublicationStatus> publication() throws SQLException {
        return publicationStatus(false);
    }

    @ResponseBody
    @RequestMethod(method = HttpMethod.POST)
    @RequiresAction(value = AccountAction.ARTICLE_PUBLISH, descriptionKey = "article.update")
    public ApiStandardResponse<ArticlePublicationStatus> retryPublication() throws SQLException {
        return publicationStatus(true);
    }

    private ApiStandardResponse<ArticlePublicationStatus> publicationStatus(boolean retry)
            throws SQLException {
        response.addHeader("Cache-Control", "private, no-store");
        return new ApiStandardResponse<>(
                publishingService.publication(
                        requestIdentity.current(),
                        getParamWithEmptyCheck("publishId"),
                        request,
                        retry));
    }

    private void renderArticleSaveResponse(
            CreateArticleRequest body, CreateOrUpdateArticleResponse saveResponse)
            throws SQLException, IOException {
        if (publishingService.isTransparentPublish(body, saveResponse)) {
            writeTransparentPublishStream(body, () -> saveResponse);
            return;
        }
        response.renderJson(
                publishingService.editorResponse(
                        requestIdentity.current(),
                        saveResponse,
                        true,
                        request,
                        body.getPublishId()));
    }

    private void writeTransparentPublishStream(CreateArticleRequest body, ArticleSaveTask saveTask)
            throws IOException {
        List<StaticSiteType> siteTypes = List.of(StaticSiteType.BLOG);
        AtomicReference<AdminPageDataResponse<ArticleGlobalResponse>> detailRef =
                new AtomicReference<>();
        AtomicReference<CreateOrUpdateArticleResponse> saved = new AtomicReference<>();
        AtomicReference<ArticlePublishCheck.PublishProgress> progressRef =
                new AtomicReference<>(ArticlePublishCheck.PublishProgress.NONE);
        staticSitePublisher.write(
                response,
                "transparent-publish",
                "publish-error",
                "static-error",
                siteTypes,
                emitter -> {
                    saved.set(saveTask.save());
                    var detail =
                            publishingService.editorResponse(
                                    requestIdentity.current(),
                                    saved.get(),
                                    false,
                                    request,
                                    body.getPublishId());
                    detailRef.set(detail);
                    emitter.send("publish-start", AdminSsePayloads.message(detail.getMessage()));
                    emitter.send("article", detail);
                    progressRef.set(
                            Objects.requireNonNullElse(publishCheck.get(), ArticlePublishCheck.NONE)
                                    .beginPublishCheck(
                                            requestIdentity.current(),
                                            detail.getData(),
                                            body,
                                            emitter));
                },
                () -> {
                    if (body.getPublishId() == null)
                        publishingService.updateBlogCacheWithStaticSyncNotice(request);
                    else saved.get().publicationTask().join();
                },
                emitter -> progressRef.get().progress(emitter),
                emitter -> {
                    AdminPageDataResponse<ArticleGlobalResponse> detail = detailRef.get();
                    progressRef.get().complete(emitter);
                    emitter.send("publish-complete", AdminSsePayloads.message(detail.getMessage()));
                });
    }

    @ResponseBody
    @RequiresAction(value = AccountAction.ARTICLE_READ, descriptionKey = "article.list")
    @RequestMethod(method = HttpMethod.GET)
    public AdminPageDataResponse<ArticlePageData> index()
            throws SQLException, ExecutionException, InterruptedException {
        var actor = requestIdentity.current();
        String key = request.getParaToStr("key", "");
        String types = request.getParaToStr("types", "");
        UserPreferences.ArticleList preferences =
                this.userPreferenceService.effective(actor).articleList;
        String status =
                request.decodeParamMap().containsKey("status")
                        ? request.getParaToStr("status", "")
                        : preferences.status;
        int pageSize = articleService.resolveAdminPageSize(actor, request.getParaToInt("size", -1));
        PageRequest requested = ControllerUtil.toPageRequest(this, pageSize);
        PageRequestImpl page = new PageRequestImpl(requested.getPage(), requested.getSize());
        page.setOrders(requested.getSorts());
        if (!request.decodeParamMap().containsKey("sort")
                && !request.decodeParamMap().containsKey("sidx")) {
            String[] sort = preferences.sort.split(",");
            page.setOrders(java.util.List.of(new OrderBy(sort[0], Direction.valueOf(sort[1]))));
        }
        ArticlePageData pageData =
                articleService.adminPage(actor, page, key, types, status, request);
        pageData.setColumns(preferences.columns);
        return pages.response(actor, pageData, "", request.getUri());
    }

    @ResponseBody
    @RequiresAction(
            value = AccountAction.ARTICLE_READ,
            articleQuery = true,
            optionalArticleId = true,
            descriptionKey = "article.editor")
    @RequestMethod(method = HttpMethod.GET)
    public AdminPageDataResponse<ArticleGlobalResponse> articleEdit() throws SQLException {
        String id = request.getParaToStr("id", "");
        var actor = requestIdentity.current();
        var detail = articleService.loadDetailById(actor, id, request);
        var article = detail.getData().getArticle();
        if (article != null
                && article.getLogId() != null
                && article.getLogId() > 0
                && !article.isRubbish()
                && !article.isPrivacy()
                && actor.canPublish()
                && AccountAction.ARTICLE_UPDATE.allowed(actor)) {
            detail.getData().editingDraft = drafts.load(actor, article.getLogId());
        }
        return detail;
    }

    /**
     * 仅保留，便于测试
     *
     * @return
     * @throws SQLException
     */
    @ResponseBody
    @Deprecated
    @RequiresAction(
            value = AccountAction.ARTICLE_READ,
            articleQuery = true,
            descriptionKey = "article.detail")
    public AdminPageDataResponse<LoadEditArticleResponse> detail() throws SQLException {
        var actor = requestIdentity.current();
        return pages.response(
                actor, articleService.loadDetail(actor, getParamWithEmptyCheck("id"), request));
    }

    @FunctionalInterface
    private interface ArticleSaveTask {

        CreateOrUpdateArticleResponse save() throws Exception;
    }
}

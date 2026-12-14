package com.zrlog.admin.web.controller.api;

import com.hibegin.http.HttpMethod;
import com.hibegin.http.annotation.RequestMethod;
import com.hibegin.http.annotation.ResponseBody;
import com.zrlog.admin.business.content.ArticlePublicationScheduler;
import com.zrlog.admin.business.rest.request.DiscardArticleDraftRequest;
import com.zrlog.admin.business.rest.request.ScheduleArticleDraftRequest;
import com.zrlog.admin.business.rest.request.UpdateArticleRequest;
import com.zrlog.admin.business.rest.response.ArticleDraftResponse;
import com.zrlog.admin.business.service.ArticleDraftService;
import com.zrlog.admin.web.annotation.RequiresAction;
import com.zrlog.admin.web.audit.AdminAuditContexts;
import com.zrlog.admin.web.security.AdminRequestIdentity;
import com.zrlog.common.controller.BaseController;
import com.zrlog.common.rest.response.ApiStandardResponse;
import com.zrlog.data.security.AccountAction;
import jakarta.inject.Inject;
import java.sql.SQLException;

public final class AdminArticleDraftController extends BaseController {
    private final ArticleDraftService drafts;
    private final AdminRequestIdentity identity;

    @Inject
    public AdminArticleDraftController(ArticleDraftService drafts, AdminRequestIdentity identity) {
        this.drafts = drafts;
        this.identity = identity;
    }

    @ResponseBody
    @RequestMethod(method = HttpMethod.GET)
    @RequiresAction(
            value = AccountAction.ARTICLE_READ,
            articleQuery = true,
            descriptionKey = "article.readDraft")
    public ApiStandardResponse<ArticleDraftResponse> index() throws SQLException {
        return new ApiStandardResponse<>(
                drafts.load(identity.current(), request.getParaToInt("id", 0)));
    }

    @ResponseBody
    @RequestMethod(method = HttpMethod.POST)
    @RequiresAction(value = AccountAction.ARTICLE_UPDATE, descriptionKey = "article.saveDraft")
    public ApiStandardResponse<ArticleDraftResponse> save() throws SQLException {
        return new ApiStandardResponse<>(
                drafts.save(
                        identity.current(),
                        getRequestBodyWithNullCheck(UpdateArticleRequest.class)));
    }

    @ResponseBody
    @RequestMethod(method = HttpMethod.POST)
    @RequiresAction(value = AccountAction.ARTICLE_PUBLISH, descriptionKey = "article.scheduleDraft")
    public ApiStandardResponse<ArticlePublicationScheduler.Schedule> schedule() throws Exception {
        var actor = identity.current();
        return new ApiStandardResponse<>(
                drafts.schedule(
                        actor,
                        getRequestBodyWithNullCheck(ScheduleArticleDraftRequest.class),
                        AdminAuditContexts.from(request, actor.getUserId())));
    }

    @ResponseBody
    @RequestMethod(method = HttpMethod.POST)
    @RequiresAction(value = AccountAction.ARTICLE_UPDATE, descriptionKey = "article.discardDraft")
    public ApiStandardResponse<Boolean> discard() throws SQLException {
        drafts.discard(
                identity.current(), getRequestBodyWithNullCheck(DiscardArticleDraftRequest.class));
        return new ApiStandardResponse<>(Boolean.TRUE);
    }
}

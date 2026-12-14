package com.zrlog.admin.web.controller.api;

import com.hibegin.http.HttpMethod;
import com.hibegin.http.annotation.RequestMethod;
import com.hibegin.http.annotation.ResponseBody;
import com.zrlog.admin.business.rest.request.UpdateArticleRequest;
import com.zrlog.admin.business.service.ArticlePreviewService;
import com.zrlog.admin.web.annotation.RequiresAction;
import com.zrlog.admin.web.security.AdminRequestIdentity;
import com.zrlog.common.controller.BaseController;
import com.zrlog.common.rest.response.ApiStandardResponse;
import com.zrlog.data.ArticlePreviewRenderer;
import com.zrlog.data.security.AccountAction;
import java.util.function.Supplier;

public final class AdminArticlePreviewController extends BaseController {
    private final ArticlePreviewService previews;
    private final AdminRequestIdentity identity;
    private final Supplier<ArticlePreviewRenderer> renderer;

    public AdminArticlePreviewController(
            ArticlePreviewService previews,
            AdminRequestIdentity identity,
            Supplier<ArticlePreviewRenderer> renderer) {
        this.previews = previews;
        this.identity = identity;
        this.renderer = renderer;
    }

    @ResponseBody
    @RequestMethod(method = HttpMethod.POST)
    @RequiresAction(
            value = AccountAction.ARTICLE_READ,
            conditional = {
                AccountAction.ARTICLE_CREATE,
                AccountAction.ARTICLE_UPDATE,
                AccountAction.ARTICLE_PUBLISH
            },
            descriptionKey = "article.previewTheme")
    public ApiStandardResponse<String> index() throws Exception {
        response.addHeader("Cache-Control", "private, no-store");
        response.addHeader("X-Content-Type-Options", "nosniff");
        var snapshot =
                previews.snapshot(
                        identity.current(),
                        getRequestBodyWithNullCheck(UpdateArticleRequest.class));
        var blog = renderer.get();
        if (blog == null) return new ApiStandardResponse<>("");
        return new ApiStandardResponse<>(
                com.zrlog.admin.util.PreviewHtml.sanitize(blog.renderPreview(request, snapshot)));
    }
}

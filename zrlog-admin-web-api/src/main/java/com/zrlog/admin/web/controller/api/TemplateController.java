package com.zrlog.admin.web.controller.api;

import com.hibegin.common.util.EnvKit;
import com.hibegin.common.util.StringUtils;
import com.hibegin.http.HttpMethod;
import com.hibegin.http.annotation.RequestMethod;
import com.hibegin.http.annotation.ResponseBody;
import com.hibegin.http.server.web.cookie.Cookie;
import com.zrlog.admin.business.rest.request.UpdateTemplateConfigRequest;
import com.zrlog.admin.business.rest.response.*;
import com.zrlog.admin.business.service.AdminPageDataFactory;
import com.zrlog.admin.business.service.TemplateService;
import com.zrlog.admin.util.AdminTemplateUtils;
import com.zrlog.admin.web.annotation.RefreshCache;
import com.zrlog.admin.web.annotation.RequestLock;
import com.zrlog.admin.web.annotation.RequiresAction;
import com.zrlog.admin.web.audit.AdminAuditContexts;
import com.zrlog.admin.web.security.AdminRequestIdentity;
import com.zrlog.admin.web.token.AdminTokenThreadLocal;
import com.zrlog.business.plugin.type.StaticSiteType;
import com.zrlog.common.Constants;
import com.zrlog.common.controller.BaseController;
import com.zrlog.common.exception.ArgsException;
import com.zrlog.common.rest.response.ApiStandardResponse;
import com.zrlog.common.vo.TemplateVO;
import com.zrlog.data.security.AccountAction;
import com.zrlog.util.I18nUtil;
import jakarta.inject.Inject;
import java.io.File;
import java.io.IOException;
import java.net.URI;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import java.util.Objects;

public class TemplateController extends BaseController {
    private final AdminRequestIdentity requestIdentity;

    private final AdminPageDataFactory pages;

    private final TemplateService templateService;
    private final java.util.function.Supplier<com.zrlog.data.ThemePreviewRenderer> previews;

    @Inject
    public TemplateController(
            TemplateService templateService,
            AdminPageDataFactory pages,
            AdminRequestIdentity requestIdentity,
            java.util.function.Supplier<com.zrlog.data.ThemePreviewRenderer> previews) {
        this.previews = previews;
        this.requestIdentity = requestIdentity;
        this.pages = pages;
        this.templateService = templateService;
    }

    @RefreshCache(updateStaticSites = StaticSiteType.BLOG)
    @ResponseBody
    @RequestLock
    @RequiresAction(value = AccountAction.SITE_CONFIGURE, descriptionKey = "template.apply")
    public ApiStandardResponse<Void> apply() throws SQLException {
        ApiStandardResponse<Void> apiStandardResponse = new ApiStandardResponse<>();
        String template = AdminTemplateUtils.loadTemplatePathByRequestInfo(this);
        if (templateService.apply(
                template, AdminAuditContexts.from(request, AdminTokenThreadLocal.getUserId()))) {
            Cookie cookie = new Cookie();
            cookie.setName("template");
            cookie.setValue("");
            cookie.setPath("/");
            cookie.setHttpOnly(true);
            getResponse().addCookie(cookie);
        }
        apiStandardResponse.setMessage(
                I18nUtil.getAdminBackendStringFromRes("admin.common.update.success"));
        return apiStandardResponse;
    }

    @ResponseBody
    @RequiresAction(value = AccountAction.SITE_CONFIGURE, descriptionKey = "template.preview")
    public ApiStandardResponse<String> preview() throws Exception {
        if (EnvKit.isFaaSMode()) {
            // Render in this invocation without relying on a cookie reaching the public site.
            String template =
                    Constants.TEMPLATE_BASE_PATH + getParamWithEmptyCheck("shortTemplate");
            return renderHomepage(template, Map.of());
        }
        String template = AdminTemplateUtils.loadTemplatePathByRequestInfo(this);
        Cookie cookie = new Cookie();
        cookie.setName("template");
        cookie.setValue(template);
        cookie.setPath("/");
        cookie.setHttpOnly(true);
        getResponse().addCookie(cookie);
        return new ApiStandardResponse<>();
    }

    @ResponseBody
    @RequestLock
    @RequiresAction(value = AccountAction.SITE_CONFIGURE, descriptionKey = "template.delete")
    public DeleteResponse delete() {
        String shortTemplate = getParamWithEmptyCheck("shortTemplate");
        return templateService.delete(
                shortTemplate, AdminAuditContexts.from(request, AdminTokenThreadLocal.getUserId()));
    }

    @ResponseBody
    @RequestMethod(method = HttpMethod.POST)
    @RequestLock
    @RefreshCache(async = true, updateStaticSites = StaticSiteType.BLOG)
    @RequiresAction(value = AccountAction.SITE_CONFIGURE, descriptionKey = "template.upload")
    public UploadTemplateResponse upload() throws IOException {
        String uploadFieldName = "file";
        File uploadFile = request.getFile(uploadFieldName);
        if (Objects.isNull(uploadFile)) {
            throw new ArgsException("file");
        }
        String shortTemplate = getParamWithEmptyCheck("shortTemplate");
        boolean overwrite = Boolean.parseBoolean(request.getParaToStr("overwrite", "false"));
        return templateService.uploadAndRecord(
                shortTemplate,
                overwrite,
                uploadFile,
                AdminAuditContexts.from(request, AdminTokenThreadLocal.getUserId()));
    }

    @RefreshCache(updateStaticSites = StaticSiteType.BLOG)
    @ResponseBody
    @RequestMethod(method = HttpMethod.POST)
    @RequestLock
    @RequiresAction(value = AccountAction.SITE_CONFIGURE, descriptionKey = "template.saveConfig")
    public UpdateRecordResponse config() throws SQLException, IOException {
        UpdateTemplateConfigRequest param =
                getRequestBodyWithNullCheck(UpdateTemplateConfigRequest.class);
        String template = param.getTemplate();
        if (StringUtils.isNotEmpty(template)) {
            param.remove("template");
            return templateService.saveAndRecord(
                    template,
                    param,
                    AdminAuditContexts.from(request, AdminTokenThreadLocal.getUserId()));
        }
        return new UpdateRecordResponse();
    }

    @ResponseBody
    @RequestMethod(method = HttpMethod.POST)
    @RequiresAction(value = AccountAction.SITE_CONFIGURE, descriptionKey = "template.preview")
    public ApiStandardResponse<String> previewConfig() throws Exception {
        var param = getRequestBodyWithNullCheck(UpdateTemplateConfigRequest.class);
        return renderHomepage(param.getTemplate(), param);
    }

    private ApiStandardResponse<String> renderHomepage(
            String template, Map<String, Object> settings) throws Exception {
        response.addHeader("Cache-Control", "private, no-store");
        response.addHeader("X-Content-Type-Options", "nosniff");
        var blog = previews.get();
        if (blog == null) {
            return new ApiStandardResponse<>("");
        }
        var values = templateService.previewSettings(template, settings);
        return new ApiStandardResponse<>(
                com.zrlog.admin.util.PreviewHtml.themeHomepage(
                        blog.renderHome(request, template, values)));
    }

    @ResponseBody
    @RequiresAction(value = AccountAction.SITE_CONFIGURE, descriptionKey = "template.readConfig")
    public AdminPageDataResponse<TemplateVO> configParams() throws IOException {
        String template = AdminTemplateUtils.loadTemplatePathByRequestInfo(this);
        return pages.response(
                requestIdentity.optional(),
                templateService.loadTemplateConfig(template, request),
                "",
                request.getUri());
    }

    @ResponseBody
    @RequiresAction(value = AccountAction.SITE_CONFIGURE, descriptionKey = "template.previewValue")
    public ApiStandardResponse<TemplateValuePreviewResponse> previewConfigValue() {
        return new ApiStandardResponse<>(
                new TemplateValuePreviewResponse(
                        templateService.previewValue(request.getParaToStr("value"), request)));
    }

    @ResponseBody
    @RequiresAction(value = AccountAction.SITE_CONFIGURE, descriptionKey = "template.list")
    public AdminPageDataResponse<List<TemplateEntryResponse>> index() throws IOException {
        templateService.prepareTemplates();
        return pages.response(
                requestIdentity.optional(),
                templateService.getAllTemplates(templateService.getTemplatePath(getRequest())),
                "",
                request.getUri());
    }

    @ResponseBody
    @RequiresAction(value = AccountAction.SITE_CONFIGURE, descriptionKey = "template.catalog")
    public AdminPageDataResponse<TemplateDownloadResponse> templateCenter() {
        String host = request.getParaToStr("host", "");
        if (StringUtils.isEmpty(host)) {
            String referer = request.getHeader("referer");
            if (StringUtils.isNotEmpty(referer)) {
                host = URI.create(referer).getAuthority();
            } else {
                host = getRequest().getHeader("Host");
            }
        }
        TemplateDownloadResponse downloadResponse =
                templateService.templateCenter(
                        AdminTokenThreadLocal.getUserProtocol(), host, request.getContextPath());
        return pages.response(requestIdentity.optional(), downloadResponse, "", request.getUri());
    }
}

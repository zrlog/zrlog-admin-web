package com.zrlog.admin.web.controller.api;

import com.hibegin.http.HttpMethod;
import com.hibegin.http.annotation.RequestMethod;
import com.hibegin.http.annotation.ResponseBody;
import com.zrlog.admin.business.rest.request.AdminDashboardConfigRequest;
import com.zrlog.admin.business.rest.request.FirstUseChecklistRequest;
import com.zrlog.admin.business.rest.response.*;
import com.zrlog.admin.business.service.AdminAuditService;
import com.zrlog.admin.business.service.AdminDashboardService;
import com.zrlog.admin.business.service.AdminPageDataFactory;
import com.zrlog.admin.business.service.IpInfoService;
import com.zrlog.admin.business.type.AdminAuditAction;
import com.zrlog.admin.web.annotation.RefreshCache;
import com.zrlog.admin.web.annotation.RequiresAction;
import com.zrlog.admin.web.audit.AdminAuditContexts;
import com.zrlog.admin.web.security.AdminRequestIdentity;
import com.zrlog.admin.web.token.AdminTokenThreadLocal;
import com.zrlog.business.plugin.type.StaticSiteType;
import com.zrlog.common.controller.BaseController;
import com.zrlog.common.rest.response.ApiStandardResponse;
import com.zrlog.data.security.AccountAction;
import com.zrlog.util.I18nUtil;
import jakarta.inject.Inject;
import java.sql.SQLException;
import java.util.Map;

public class AdminController extends BaseController {
    private final AdminRequestIdentity requestIdentity;

    private final AdminAuditService adminAuditService;

    private final AdminPageDataFactory pages;

    private final AdminDashboardService dashboardService;
    private final IpInfoService ipInfoService;

    @Inject
    public AdminController(
            IpInfoService ipInfoService,
            AdminDashboardService dashboardService,
            AdminPageDataFactory pages,
            AdminAuditService adminAuditService,
            AdminRequestIdentity requestIdentity) {
        this.requestIdentity = requestIdentity;
        this.adminAuditService = adminAuditService;

        this.pages = pages;
        this.dashboardService = dashboardService;
        this.ipInfoService = ipInfoService;
    }

    @ResponseBody
    @RequestMethod(method = HttpMethod.POST)
    @RequiresAction(value = AccountAction.COMMENT_MANAGE, descriptionKey = "ip.info")
    public ApiStandardResponse<Map<String, String>> ipInfo() {
        return new ApiStandardResponse<>(ipInfoService.lookup(request.getParaToStr("ip", "")));
    }

    /** 触发更新缓存 */
    @ResponseBody
    @RefreshCache(updateStaticSites = {StaticSiteType.ADMIN, StaticSiteType.BLOG})
    @RequiresAction(value = AccountAction.SYSTEM_MANAGE, descriptionKey = "system.refreshCache")
    public UpdateRecordResponse refreshCache() {
        this.adminAuditService.record(
                AdminAuditContexts.from(request, AdminTokenThreadLocal.getUserId()),
                AdminAuditAction.REFRESH_CACHE);
        return new UpdateRecordResponse();
    }

    @ResponseBody
    @RequiresAction(value = AccountAction.SESSION, descriptionKey = "admin.error")
    public AdminPageDataResponse<ErrorPageResponse> error() {
        return pages.response(
                requestIdentity.optional(),
                new ErrorPageResponse(request.getParaToStr("message", "")),
                "",
                request.getUri());
    }

    @ResponseBody
    @RequiresAction(value = AccountAction.PLUGIN_MANAGE, descriptionKey = "plugin.list")
    public AdminPageDataResponse<PluginInfoResponse> plugin() {
        String page = getRequest().getParaToStr("page", "");
        return pages.response(
                requestIdentity.optional(),
                new PluginInfoResponse("admin/plugins/" + page),
                "",
                request.getUri());
    }

    @ResponseBody
    @RequiresAction(value = AccountAction.DASHBOARD_READ, descriptionKey = "dashboard.read")
    public AdminPageDataResponse<IndexResponse> index() throws SQLException {
        var actor = requestIdentity.optional();
        return pages.response(
                actor,
                dashboardService.loadIndex(actor, request, AdminTokenThreadLocal.getUser()),
                "",
                request.getUri());
    }

    @ResponseBody
    @RequiresAction(value = AccountAction.DASHBOARD_READ, descriptionKey = "dashboard.configure")
    public ApiStandardResponse<AdminDashboardConfigResponse> indexConfig() {
        AdminDashboardConfigResponse config;
        String message = "";
        if (request.getMethod() == HttpMethod.POST) {
            config =
                    dashboardService.saveConfig(
                            requestIdentity.optional(),
                            getRequestBodyWithNullCheck(AdminDashboardConfigRequest.class),
                            request,
                            AdminTokenThreadLocal.getUser());
            this.adminAuditService.record(
                    AdminAuditContexts.from(request, AdminTokenThreadLocal.getUserId()),
                    AdminAuditAction.UPDATE_DASHBOARD_CONFIG);
            message = I18nUtil.getAdminBackendStringFromRes("admin.dashboard.save.success");
        } else {
            config =
                    dashboardService.getConfig(
                            requestIdentity.optional(), request, AdminTokenThreadLocal.getUser());
        }
        return new ApiStandardResponse<>(config, message);
    }

    @ResponseBody
    @RequestMethod(method = HttpMethod.POST)
    @RequiresAction(
            value = AccountAction.DASHBOARD_READ,
            descriptionKey = "dashboard.dismissChecklist")
    public ApiStandardResponse<FirstUseChecklistResponse> dismissFirstUseChecklist()
            throws SQLException {
        FirstUseChecklistRequest body = getRequestBodyWithNullCheck(FirstUseChecklistRequest.class);
        return new ApiStandardResponse<>(
                dashboardService.dismissFirstUseChecklist(body.getVersion()));
    }
}

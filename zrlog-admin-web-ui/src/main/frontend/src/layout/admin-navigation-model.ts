import type { AdminDashboardRouteIconKey } from "../components/admin-dashboard-routes";
import { getAccountPage, USER_ROUTES } from "../utils/account-page-routes";
import { getRes } from "../utils/constants";
import { getAdminSettingsItems } from "../utils/settings-navigation";

export const isSettingsRoute = (pathname: string) => {
    const path = pathname
        .split(/[?#]/)[0]
        .replace(/\/$/, "")
        .replace(/\.html$/, "");
    if (path === USER_ROUTES.authorize || path === "/website/template") return false;
    return path === "/dev" || path === "/upgrade" || /^\/(website|system|user)(\/|$)/.test(path);
};

export type NavigationEntry = {
    path: string;
    text: string;
    icon: AdminDashboardRouteIconKey;
};

export const getNavigation = () => {
    const res = getRes();
    const primary: NavigationEntry[] = [
        { path: "/article-edit", text: res.articleEdit.title, icon: "edit" },
        { path: "/index", text: res.index.title, icon: "dashboard" },
    ];
    const groups: { key: string; label: string; entries: NavigationEntry[] }[] = [
        {
            key: "content",
            label: res.common.content,
            entries: [
                { path: "/article", text: res.article.title, icon: "file-text" },
                { path: "/article-type", text: res.articleType.title, icon: "appstore" },
                { path: "/tag", text: res.tagManage.title, icon: "tags" },
                { path: "/comment", text: res.comment.title, icon: "comment" },
                { path: "/file-manager", text: res.fileManager.title, icon: "folder" },
            ],
        },
        {
            key: "site",
            label: res.common.site,
            entries: [
                { path: "/nav", text: res.nav.title, icon: "bars" },
                { path: "/link", text: res.link.title, icon: "link" },
                { path: "/template", text: res.websiteTemplate.title, icon: "skin" },
                { path: "/plugin", text: res.plugin.title, icon: "api" },
            ],
        },
    ];
    return { primary, groups };
};

export const getNavigationPath = (pathname: string) => {
    const path = pathname.replace(/\/$/, "").replace(/\.html$/, "");
    return path.startsWith("/template") ? "/template" : path || "/index";
};

export const getSettingsBreadcrumb = (pathname: string) => {
    const path = getNavigationPath(pathname).replace(/^\/website\/upgrade$/, "/system/upgrade");
    const res = getRes();
    const personal = path === USER_ROUTES.profile || path.startsWith(USER_ROUTES.profile + "/");
    const group = personal ? res.common.personalCenter : res.common.settings;
    if (path === "/upgrade") return { group, title: res.upgrade.wizard };
    if (path === "/system/version" || path === "/website/version") return { group, title: res.system.version.title };
    const title = getAccountPage(path)?.title(res) || getAdminSettingsItems().find((item) => item.path === path)?.text;
    return { group, title };
};

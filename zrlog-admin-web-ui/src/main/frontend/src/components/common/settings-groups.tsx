import UserIcon from "@zrlog/ui/icons/user";
import LockIcon from "@zrlog/ui/icons/lock";
import LoginIcon from "@zrlog/ui/icons/login";
import AppearanceIcon from "@zrlog/ui/icons/appearance";
import EditIcon from "@zrlog/ui/icons/edit";
import RobotIcon from "@zrlog/ui/icons/robot";
import KeyIcon from "@zrlog/ui/icons/key";
import SecurityIcon from "@zrlog/ui/icons/security";
import ApiIcon from "@zrlog/ui/icons/api";
import { isFeaturePathEnabled } from "../../utils/module-capabilities";

import { getRes } from "../../utils/constants";
import { getAdminSettingsItems, AdminSettingsPage, getVisibleSettingsItems } from "../../utils/settings-navigation";
import { renderAdminDashboardRouteIcon } from "../admin-dashboard-routes";
import { USER_ROUTES, UserApplicationPage, UserPreferencePage } from "../../utils/account-page-routes";
import { hasAction, actionForPath } from "../../utils/account-access";
import type { SidebarGroup } from "./SidebarNavigation";
import type { UserSettingsPage } from "./UserSettingsLayout";

export function getAdminGroups(activeKey: AdminSettingsPage) {
    const res = getRes();

    const visibleItems = getVisibleSettingsItems(activeKey);
    return [
        { key: "settings.site", label: res.website.nav.site },
        { key: "settings.feature", label: res.website.nav.feature },
        { key: "settings.lab", label: res.websiteLab.title },
        { key: "settings.system", label: res.website.nav.system },
    ]
        .map(({ key, label }) => ({
            key,
            label,
            items: visibleItems
                .filter((item) => item.group === label)
                .map((item) => ({
                    key: item.key,
                    label: item.text,
                    path: item.path,
                    icon: renderAdminDashboardRouteIcon(item.iconKey, item.key === activeKey),
                })),
        }))
        .filter((group) => group.items.length > 0);
}
export function getUserGroups(activeKey: UserSettingsPage, colorPrimary: string, administrator?: boolean) {
    const res = getRes();
    const canManageClients = administrator ?? hasAction("oauth.client.manage");
    const groups: SidebarGroup[] = [
        {
            key: "user.account",
            label: res.user.settings.navigation,
            items: [
                {
                    key: "profile",
                    label: res.user.title,
                    path: USER_ROUTES.profile,
                    icon: <UserIcon style={activeKey === "profile" ? { color: colorPrimary } : undefined} />,
                },
                {
                    key: "security",
                    label: res.accountSecurity.title,
                    path: USER_ROUTES.security,
                    icon: activeKey === "security" ? <LockIcon selected /> : <LockIcon />,
                },
            ],
        },
        {
            key: "user.preferences",
            label: res.user.preferences.title,
            items: [
                {
                    key: "appearance",
                    label: res.user.preferences.appearanceTitle,
                    icon: activeKey === "appearance" ? <AppearanceIcon selected /> : <AppearanceIcon />,
                },
                {
                    key: "writing",
                    label: res.user.preferences.writingTitle,
                    icon: activeKey === "writing" ? <EditIcon selected /> : <EditIcon />,
                },
                {
                    key: "session",
                    label: res.user.preferences.sessionTitle,
                    icon: activeKey === "session" ? <LoginIcon selected /> : <LoginIcon />,
                },
                {
                    key: "assistant",
                    label: res.user.preferences.assistantTitle,
                    icon: activeKey === "assistant" ? <RobotIcon selected /> : <RobotIcon />,
                },
            ].map((item) => ({ ...item, path: USER_ROUTES[item.key as UserPreferencePage] })),
        },
        {
            key: "user.applications",
            label: res.oauth.title,
            items: [
                {
                    key: "tokens",
                    label: res.oauth.personalTokens.title,
                    icon: <KeyIcon style={activeKey === "tokens" ? { color: colorPrimary } : undefined} />,
                },
                {
                    key: "grants",
                    label: res.oauth.grants,
                    icon: activeKey === "grants" ? <SecurityIcon selected /> : <SecurityIcon />,
                },
                ...(canManageClients
                    ? [
                          {
                              key: "clients",
                              label: res.oauth.applications,
                              icon: activeKey === "clients" ? <ApiIcon selected /> : <ApiIcon />,
                          },
                      ]
                    : []),
            ].map((item) => ({ ...item, path: USER_ROUTES[item.key as UserApplicationPage] })),
        },
    ];
    return groups
        .map((group) => ({ ...group, items: group.items.filter((item) => isFeaturePathEnabled(item.path)) }))
        .filter((group) => group.items.length > 0);
}

export function getSettingsNavigation(path: string, colorPrimary: string, administrator?: boolean) {
    const userKey = (Object.keys(USER_ROUTES) as Array<keyof typeof USER_ROUTES>).find(
        (key) => USER_ROUTES[key] === path
    );
    if (userKey && userKey !== "authorize") {
        return { section: "user", activeKey: userKey, groups: getUserGroups(userKey, colorPrimary, administrator) };
    }
    const target = path === "/upgrade" || path === "/website/upgrade" ? "/system/upgrade" : path;
    const activeKey =
        target === "/system/version" || target === "/website/version"
            ? hasAction(actionForPath("/system"))
                ? "system"
                : "basic"
            : getAdminSettingsItems().find((item) => item.path === target)?.key;
    if (activeKey) return { section: "admin", activeKey, groups: getAdminGroups(activeKey) };
}

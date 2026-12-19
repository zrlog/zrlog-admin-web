import { SettingsFrame } from "../components/common/SettingsLayout";
import { getSettingsNavigation } from "../components/common/settings-groups";
import { adminGutter } from "../base/admin-metrics";
import { SettingsHeader, ExpandSettingsSidebar, SettingsSaveTarget } from "./settings-header";
import { Alert, FloatButton, Layout } from "antd";
import Tag from "@zrlog/ui/antd/Tag";
import HomeIcon from "@zrlog/ui/icons/home";
import { getAccountPage } from "../utils/account-page-routes";
import { hasAction } from "../utils/account-access";

import { getRes } from "../utils/constants";
import { CSSProperties, FunctionComponent, PropsWithChildren, useCallback, useEffect, useRef, useState } from "react";
import UserInfo from "./user-info";
import SliderMenu from "./slider";
import { ApiResponse, BasicUserInfo, MessageCenterNotice } from "../type";
import MyLoadingComponent from "../components/my-loading-component";
import PWAHandler from "../base/PWAHandler";
import StyledIndexLayout from "./styled-index-layout";
import useBreakpoint from "antd/es/grid/hooks/useBreakpoint";
import StaticSite from "../components/StaticSite";
import { useAxiosBaseInstance } from "../base/AppBase";
import { getAppState } from "../base/ConfigProviderApp";
import { useTheme } from "antd-style";
import SpotlightSearch from "./spotlight-search";
import { createPath, useLocation } from "react-router-dom";
import MessageCenter from "../components/message-center";
import NavigationTriggerButton from "./navigation-trigger-button";
import AdminNavigationDrawer from "./admin-navigation-drawer";
import AssistantEntry from "./assistant-entry";
import { isAssistantPage } from "../utils/assistant-page-routes";
import { useAssistantNotices } from "./use-assistant-notices";
import { syncMessageCenterNotices } from "../utils/message-center-notice-sync";
import { getNavigation, getNavigationPath, getSettingsPageTitle, isSettingsRoute } from "./admin-navigation-model";
import { SettingsOrigin } from "./settings-return";
import { SidebarExpanded, SidebarGroupStorage, useSidebarPreference } from "./sidebar-state";
import { getContextPath } from "../utils/helpers";
import {
    getMessageCenterStatus,
    MessageCenterStatus,
    subscribeMessageCenterStatus,
} from "../utils/message-center-status";

const { Header, Content, Sider } = Layout;
const NAVIGATION_SIZE = 64;
const MESSAGE_CENTER_REFRESH_INTERVAL = 30 * 1000;

type AdminManageLayoutProps = PropsWithChildren & {
    applicationAdministrator?: boolean;
    loading: boolean;
    fullScreen?: boolean;
    offline: boolean;
    basicUserInfo: BasicUserInfo;
    syncStaticSite: boolean;
    systemNotification: string;
    messageCenter?: MessageCenterStatus;
};

const AdminManageLayout: FunctionComponent<AdminManageLayoutProps> = ({
    offline,
    applicationAdministrator,
    children,
    loading,
    fullScreen,
    basicUserInfo,
    syncStaticSite,
    systemNotification,
    messageCenter,
}) => {
    const screens = useBreakpoint();
    const theme = useTheme();
    const borderSecondary = `${theme.lineWidth}px ${theme.lineType} ${theme.colorBorderSecondary}`;
    const location = useLocation();
    const axiosInstance = useAxiosBaseInstance();
    const [saveTarget, setSaveTarget] = useState<HTMLDivElement | null>(null);
    const [settingsTitle, setSettingsTitle] = useState<HTMLDivElement | null>(null);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const { collapsed, toggleSidebar, groupStorage } = useSidebarPreference(getContextPath(), basicUserInfo.userId);
    const secondary = isSettingsRoute(location.pathname);
    const hidePrimaryNavigation = fullScreen || secondary;
    const showSidebar = secondary ? screens.md === true : screens.lg === true;
    const drawerMode = !secondary && !showSidebar;
    const previousPage = useRef<string>();
    const [messageCenterLoading, setMessageCenterLoading] = useState(false);
    const [messageCenterStatus, setMessageCenterStatus] = useState(messageCenter || getMessageCenterStatus());
    const messageCenterRefreshPendingRef = useRef(false);
    const messageCenterRequestingRef = useRef(false);
    const messageCenterRequestSeqRef = useRef(0);
    const messageCenterRevisionRef = useRef(messageCenterStatus.revision);
    const messageCenterSyncAtRef = useRef(0);
    const mobileMode = screens.xs === true;
    const assistantNotices = useAssistantNotices(basicUserInfo.key, !offline && hasAction("account.session"));

    useEffect(() => {
        setDrawerOpen(false);
        if (!secondary) previousPage.current = createPath(location);
    }, [location, secondary, drawerMode]);

    const refreshMessageCenter = useCallback(
        (force = false) => {
            if (offline || !hasAction("site.configure")) {
                setMessageCenterLoading(false);
                return;
            }
            const now = Date.now();
            if (messageCenterRequestingRef.current) {
                if (force) {
                    messageCenterRefreshPendingRef.current = true;
                }
                return;
            }
            if (!force && now - messageCenterSyncAtRef.current < MESSAGE_CENTER_REFRESH_INTERVAL) {
                return;
            }
            const firstSync = messageCenterSyncAtRef.current === 0;
            const requestSeq = messageCenterRequestSeqRef.current + 1;
            messageCenterRequestSeqRef.current = requestSeq;
            messageCenterRequestingRef.current = true;
            if (firstSync) {
                setMessageCenterLoading(true);
            }
            axiosInstance
                .get<ApiResponse<MessageCenterNotice[]>>("/api/admin/message-center", { showError: false } as any)
                .then(({ data }) => {
                    if (requestSeq === messageCenterRequestSeqRef.current) {
                        syncMessageCenterNotices(data.data || [], "site");
                        messageCenterSyncAtRef.current = Date.now();
                    }
                })
                .catch(() => undefined)
                .finally(() => {
                    if (requestSeq === messageCenterRequestSeqRef.current) {
                        messageCenterRequestingRef.current = false;
                        setMessageCenterLoading(false);
                        if (messageCenterRefreshPendingRef.current) {
                            messageCenterRefreshPendingRef.current = false;
                            refreshMessageCenter(true);
                        }
                    }
                });
        },
        [axiosInstance, offline]
    );

    useEffect(() => {
        return subscribeMessageCenterStatus((nextStatus) => {
            if (nextStatus.revision !== messageCenterRevisionRef.current) {
                messageCenterSyncAtRef.current = 0;
                messageCenterRevisionRef.current = nextStatus.revision;
            }
            setMessageCenterStatus(nextStatus);
        });
    }, []);

    if (screens.xs === undefined) {
        return <></>;
    }

    const compact = getAppState().compactMode;
    const headerHeight = fullScreen ? 0 : compact || mobileMode ? 54 : NAVIGATION_SIZE;
    const mainHeight = `calc(100dvh - ${headerHeight}px)`;
    const panelWidth = 240;
    const siderWidth = collapsed ? NAVIGATION_SIZE : panelWidth;
    const expanded = !showSidebar || !collapsed;
    const res = getRes();
    const { primary, groups } = getNavigation();
    const path = getNavigationPath(location.pathname);
    const settings = secondary ? getSettingsPageTitle(path) : undefined;
    const settingsNav = secondary
        ? getSettingsNavigation(path, theme.colorPrimary, applicationAdministrator)
        : undefined;
    const group = groups.find(({ entries }) => entries.some((entry) => entry.path === path));
    const page = (group?.entries || primary).find((entry) => entry.path === path);
    const sectionTitle = group?.label;
    const getPageTitle = () => {
        if (settings) return settings;
        if (isAssistantPage(path)) return res.assistant.title;
        if (location.pathname.startsWith("/template-center")) return res.templateCenter.title;
        if (location.pathname.startsWith("/template-config")) return res.templateConfig.title;
        return page?.text || getAccountPage(path)?.title(res) || res.common.management;
    };
    const toggleNavigation = () => {
        if (drawerMode) setDrawerOpen((open) => !open);
        else toggleSidebar();
    };
    const navigation = (
        <div className="sidebar-shell">
            <SliderMenu expanded={expanded} />
            <UserInfo offline={offline} data={basicUserInfo} expanded={expanded} />
        </div>
    );

    const isPlugin = location.pathname.endsWith("/plugin") || location.pathname.endsWith("/plugin.html");
    const isTemplateCenter =
        location.pathname.endsWith("/template-center") || location.pathname.endsWith("/template-center.html");

    const contentPadding = (): number => {
        if (isPlugin || isTemplateCenter || hidePrimaryNavigation) {
            return 0;
        }
        return adminGutter(mobileMode, getAppState().compactMode);
    };

    return (
        <PWAHandler>
            <StyledIndexLayout
                className={getAppState().theme === "default" ? "admin-material-shell" : undefined}
                style={
                    {
                        "--admin-panel-width": siderWidth + "px",
                        "--admin-loading-start": showSidebar && !fullScreen ? "var(--admin-panel-width)" : "0px",
                        "--admin-loading-top": headerHeight + "px",
                        "--admin-sidebar-duration": theme.motionDurationMid,
                        "--admin-navigation-size": NAVIGATION_SIZE + "px",
                    } as CSSProperties
                }
                compactMode={compact}
                colorPrimary={theme.colorPrimary}
                borderRadius={theme.borderRadius}
                borderRadiusLG={theme.borderRadiusLG}
                lineWidth={theme.lineWidth}
                lineType={theme.lineType}
                colorBgContainer={theme.colorBgContainer}
                colorBorderSecondary={theme.colorBorderSecondary}
                colorError={theme.colorError}
                colorFillQuaternary={theme.colorFillQuaternary}
                colorFillSecondary={theme.colorFillSecondary}
                textColor={theme.colorText}
                textSecondaryColor={theme.colorTextSecondary}
            >
                {systemNotification && systemNotification.length > 0 && (
                    <Alert
                        showIcon={true}
                        banner={true}
                        type={"info"}
                        title={systemNotification}
                        style={{
                            position: "fixed",
                            zIndex: theme.zIndexPopupBase,
                            top: 38,
                            borderRadius: theme.borderRadius,
                            left: "50%",
                            transform: "translateX(-50%)",
                            width: "fit-content",
                        }}
                    />
                )}
                <Header
                    style={{
                        height: headerHeight,
                        position: "sticky",
                        top: 0,
                        zIndex: 10,
                        display: fullScreen ? "none" : "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        backgroundColor: theme.colorBgContainer,
                        backdropFilter: "blur(20px) saturate(180%)",
                        WebkitBackdropFilter: "blur(20px) saturate(180%)",
                        padding: mobileMode ? "0 8px 0 14px" : !showSidebar ? "0 20px" : "0 20px 0 0",
                        boxSizing: "border-box",
                        borderBottom: borderSecondary,
                    }}
                >
                    <div className="admin-header-start">
                        <div
                            className="admin-site"
                            data-expanded={expanded}
                            style={{ width: showSidebar && expanded ? panelWidth : undefined }}
                        >
                            <a
                                className="admin-site-link"
                                href={res.homeUrl + "?spm=admin&buildId=" + res.buildId}
                                title={res.websiteTitle}
                                aria-label={res.websiteTitle}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                <span className="admin-site-icon">
                                    <HomeIcon />
                                </span>
                                {expanded && <span className="admin-site-name">{res.websiteTitle}</span>}
                            </a>
                            {(drawerMode || showSidebar) && (
                                <NavigationTriggerButton
                                    drawerMode={drawerMode}
                                    expanded={drawerMode ? drawerOpen : expanded}
                                    onClick={toggleNavigation}
                                />
                            )}
                        </div>
                        {showSidebar && (
                            <div className="admin-breadcrumb">
                                {sectionTitle && <span>{sectionTitle} / </span>}
                                {secondary && <div ref={setSettingsTitle} className="settings-header-title" />}
                                <strong aria-current="page">{getPageTitle()}</strong>
                            </div>
                        )}
                    </div>
                    <div
                        style={{
                            display: "flex",
                            alignItems: "center",
                            gap: mobileMode ? theme.marginXXS : theme.marginSM,
                            flexShrink: 0,
                        }}
                    >
                        {secondary && <div className="settings-save-slot" ref={setSaveTarget} />}
                        {!secondary && <SpotlightSearch compact iconOnly={!screens.md} />}
                        {!secondary && hasAction("account.session") && <AssistantEntry />}
                        {!secondary && hasAction("account.session") && (
                            <MessageCenter
                                compact
                                showSiteNotices={hasAction("site.configure")}
                                loading={messageCenterLoading || assistantNotices.loading}
                                hasUnread={
                                    (hasAction("site.configure") && messageCenterStatus.hasUnread) ||
                                    (basicUserInfo.userId !== undefined &&
                                        messageCenterStatus.assistantUnreadUserId === basicUserInfo.userId)
                                }
                                onSiteNoticesChanged={() => refreshMessageCenter(true)}
                                onRefresh={(force) => {
                                    refreshMessageCenter(force);
                                    void assistantNotices.refresh();
                                }}
                            />
                        )}
                        {offline && (
                            <Tag
                                bordered={false}
                                style={{
                                    marginInlineEnd: 0,
                                    borderRadius: theme.borderRadiusLG,
                                    paddingInline: 10,
                                    height: 30,
                                    lineHeight: "30px",
                                    fontSize: 12,
                                    fontWeight: 600,
                                    backgroundColor: theme.colorErrorBg,
                                    color: theme.colorError,
                                }}
                            >
                                {getRes().offline.short}
                            </Tag>
                        )}
                    </div>
                </Header>

                <SidebarGroupStorage.Provider value={groupStorage}>
                    <Layout hasSider style={{ minHeight: mainHeight }}>
                        {!hidePrimaryNavigation && !drawerMode && (
                            <Sider
                                width={siderWidth}
                                style={{
                                    position: "sticky",
                                    top: headerHeight,
                                    height: mainHeight,
                                    backgroundColor: theme.colorBgContainer,
                                    borderRight: borderSecondary,
                                    overflow: "hidden",
                                }}
                            >
                                {navigation}
                            </Sider>
                        )}
                        <Layout
                            style={{ minWidth: 0, minHeight: mainHeight, overflow: fullScreen ? "hidden" : "auto" }}
                        >
                            <Content
                                style={
                                    {
                                        position: "relative",
                                        padding: contentPadding(),
                                        "--admin-content-height": `calc(100dvh - ${
                                            headerHeight + 2 * contentPadding()
                                        }px)`,
                                    } as CSSProperties
                                }
                            >
                                {loading && <MyLoadingComponent mode="delayed" />}
                                <SidebarExpanded.Provider value={expanded}>
                                    <SettingsOrigin.Provider value={previousPage.current}>
                                        <SettingsHeader.Provider value={settingsTitle}>
                                            <ExpandSettingsSidebar.Provider value={toggleSidebar}>
                                                <SettingsSaveTarget.Provider value={saveTarget}>
                                                    {settingsNav ? (
                                                        <SettingsFrame
                                                            key={settingsNav.section}
                                                            desktop={showSidebar}
                                                            title={getPageTitle()}
                                                            activeKey={settingsNav.activeKey}
                                                            groups={settingsNav.groups}
                                                        >
                                                            {children}
                                                        </SettingsFrame>
                                                    ) : (
                                                        children
                                                    )}
                                                </SettingsSaveTarget.Provider>
                                            </ExpandSettingsSidebar.Provider>
                                        </SettingsHeader.Provider>
                                    </SettingsOrigin.Provider>
                                </SidebarExpanded.Provider>
                            </Content>
                        </Layout>
                    </Layout>
                    {!hidePrimaryNavigation && drawerMode && (
                        <AdminNavigationDrawer
                            open={drawerOpen}
                            width={panelWidth}
                            onClose={() => setDrawerOpen(false)}
                        >
                            {navigation}
                        </AdminNavigationDrawer>
                    )}
                </SidebarGroupStorage.Provider>
                {(syncStaticSite || !mobileMode) && (
                    <FloatButton.Group>
                        {syncStaticSite && (
                            <StaticSite data={{ synced: false }} offlineData={false} offline={offline} />
                        )}
                        {!mobileMode && <FloatButton.BackTop />}
                    </FloatButton.Group>
                )}
            </StyledIndexLayout>
        </PWAHandler>
    );
};

export default AdminManageLayout;

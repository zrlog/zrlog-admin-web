import { useUiApp } from "@zrlog/ui/feedback";
import CalendarIcon from "@zrlog/ui/icons/calendar";
import RefreshIcon from "@zrlog/ui/icons/refresh";
import { Button } from "antd";
import { getRes } from "../../utils/constants";
import { getSsDate } from "../../base/SsData";
import { RecentArticles, RecentComments, RecentArticle, RecentComment } from "./RecentContent";
import { fallbackConfig } from "./dashboard-layout";
import "./dashboard.css";
import { CSSProperties, FunctionComponent, ReactNode, useEffect, useRef, useState } from "react";
import {
    AdminCommonProps,
    AdminDashboardCardConfig,
    AdminDashboardConfig,
    AdminDashboardLayoutItem,
    ApiResponse,
    FirstUseChecklist as FirstUseChecklistState,
    IndexData,
    StatisticsInfoState,
} from "../../type";
import ActivityGraph, { ActivityDay, generateCompleteData } from "./ActivityGraph";
import StatisticsInfo, { SystemInfo } from "./StatisticsInfo";
import QuickActionCard from "./QuickAction";
import DataInsights from "./DataInsights";
import AuditTrail from "./AuditTrail";

import { useAxiosBaseInstance } from "../../base/AppBase";
import PluginSurfacePanels from "./PluginSurfacePanels";
import DashboardConfigDrawer from "./DashboardConfigDrawer";
import { useLocation } from "react-router";
import { getPageDataCacheKeyByPath } from "../../utils/cache";
import LocalDraftCard from "./LocalDraftCard";
import { getLocalArticleCaches } from "../../utils/article-cache";
import { useTheme } from "antd-style";

import FirstUseChecklist from "./FirstUseChecklist";

type IndexProps = AdminCommonProps<IndexData>;
type WelcomeCardData = {
    welcomeTip?: string;
    tips?: string[];
    versionInfo?: string;
};
type QuickActionCardData = {
    draftCount?: number;
};
type DataInsightsCardData = {
    typeData?: StatisticsInfoState["typeData"];
    tagData?: StatisticsInfoState["tagData"];
};

const Index: FunctionComponent<IndexProps> = ({ data, updateCache, offline }) => {
    const axiosInstance = useAxiosBaseInstance();
    const location = useLocation();
    const theme = useTheme();
    const [lastUpdate, setLastUpdate] = useState(() => new Date());
    const [refreshing, setRefreshing] = useState(false);
    const configRevision = useRef(0);
    const { message } = useUiApp();
    const [dashboardConfig, setDashboardConfig] = useState<AdminDashboardConfig>(
        data.dashboardConfig || fallbackConfig
    );
    const [firstUseChecklist, setFirstUseChecklist] = useState<FirstUseChecklistState | null>(
        data.firstUseChecklist || null
    );
    const [dismissingFirstUseChecklist, setDismissingFirstUseChecklist] = useState(false);
    const [localDrafts, setLocalDrafts] = useState(() => getLocalArticleCaches());
    const refreshRunningRef = useRef(false);
    const firstUseChecklistDismissedRef = useRef(false);

    useEffect(() => {
        setDashboardConfig(data.dashboardConfig || fallbackConfig);
        setFirstUseChecklist(firstUseChecklistDismissedRef.current ? null : data.firstUseChecklist || null);
        if (firstUseChecklistDismissedRef.current && data.firstUseChecklist) {
            updateCache?.(
                { ...data, firstUseChecklist: null },
                getPageDataCacheKeyByPath(location.pathname, location.search)
            );
        }
    }, [data, location.pathname, location.search, updateCache]);

    useEffect(() => {
        const refreshLocalDraft = () => {
            setLocalDrafts(getLocalArticleCaches());
        };
        const handleVisibilityChange = () => {
            if (document.visibilityState === "visible") {
                refreshLocalDraft();
            }
        };
        window.addEventListener("focus", refreshLocalDraft);
        document.addEventListener("visibilitychange", handleVisibilityChange);
        return () => {
            window.removeEventListener("focus", refreshLocalDraft);
            document.removeEventListener("visibilitychange", handleVisibilityChange);
        };
    }, []);

    const cardItems = dashboardConfig.cards.filter(
        (item): item is Extract<AdminDashboardLayoutItem, { kind: "card" }> => item.kind === "card"
    );
    const cards = cardItems
        .filter((card) => card.id !== "pluginPanels" && card.id !== "welcome" && card.enabled !== false)
        .sort((a, b) => (a.sort || 0) - (b.sort || 0));
    const welcomeCard =
        cardItems.find((card) => card.id === "welcome") || ({ id: "welcome", enabled: true, sort: 0 } as const);
    const pluginPanels = dashboardConfig.cards.filter(
        (item): item is Extract<AdminDashboardLayoutItem, { kind: "plugin" }> =>
            item.kind === "plugin" && item.enabled !== false
    );

    const updateIndexData = (nextData: IndexData) => {
        const normalizedData = firstUseChecklistDismissedRef.current
            ? { ...nextData, firstUseChecklist: null }
            : nextData;
        setLastUpdate(new Date());
        setDashboardConfig(normalizedData.dashboardConfig || fallbackConfig);
        setFirstUseChecklist(normalizedData.firstUseChecklist || null);
        updateCache?.(normalizedData, getPageDataCacheKeyByPath(location.pathname, location.search));
    };

    const dismissFirstUseChecklist = async () => {
        if (!firstUseChecklist || dismissingFirstUseChecklist) {
            return;
        }
        setDismissingFirstUseChecklist(true);
        try {
            const { data: response } = await axiosInstance.post<ApiResponse<FirstUseChecklistState>>(
                "/api/admin/index/first-use/dismiss",
                { version: firstUseChecklist.version }
            );
            if (response.error) {
                void message.error(response.message);
                return;
            }
            if (response.data.status === "dismissed") {
                firstUseChecklistDismissedRef.current = true;
                setFirstUseChecklist(null);
                updateCache?.(
                    { dashboardConfig, firstUseChecklist: null },
                    getPageDataCacheKeyByPath(location.pathname, location.search)
                );
            }
        } catch {
            // The shared Axios interceptor presents transport and server errors.
        } finally {
            setDismissingFirstUseChecklist(false);
        }
    };

    const reload = async (manual: boolean) => {
        if (refreshRunningRef.current || offline) return;
        const revision = configRevision.current;
        refreshRunningRef.current = true;
        if (manual) setRefreshing(true);
        try {
            const { data: response } = await axiosInstance.get<ApiResponse<IndexData>>("/api/admin/index");
            if (revision !== configRevision.current) return;
            if (response.error || !response.data) {
                if (manual) void message.error(response.message || getRes().error.requestFailed);
                return;
            }
            updateIndexData(response.data);
        } catch {
            // The shared Axios interceptor handles network errors.
        } finally {
            refreshRunningRef.current = false;
            if (manual) setRefreshing(false);
        }
    };
    useEffect(() => {
        if (offline || dashboardConfig.autoRefreshEnabled !== true) {
            return;
        }
        let timer: number | undefined;
        let stopped = false;
        const interval = Math.max(dashboardConfig.autoRefreshIntervalSeconds || 60, 10) * 1000;
        const clearTimer = () => {
            if (timer) {
                window.clearTimeout(timer);
                timer = undefined;
            }
        };
        const refresh = async () => {
            if (stopped || document.visibilityState !== "visible") {
                return;
            }
            try {
                await reload(false);
            } finally {
                if (!stopped && document.visibilityState === "visible") {
                    timer = window.setTimeout(refresh, interval);
                }
            }
        };
        const schedule = () => {
            clearTimer();
            if (document.visibilityState === "visible") {
                timer = window.setTimeout(refresh, interval);
            }
        };
        const handleVisibilityChange = () => {
            clearTimer();
            if (document.visibilityState === "visible") {
                refresh();
            }
        };
        document.addEventListener("visibilitychange", handleVisibilityChange);
        schedule();
        return () => {
            stopped = true;
            clearTimer();
            document.removeEventListener("visibilitychange", handleVisibilityChange);
        };
    }, [
        axiosInstance,
        offline,
        dashboardConfig.autoRefreshEnabled,
        dashboardConfig.autoRefreshIntervalSeconds,
        location.pathname,
        location.search,
        updateCache,
    ]);

    const getCardData = <T,>(card: AdminDashboardCardConfig | undefined): T | undefined => card?.data as T | undefined;

    const welcome = getCardData<WelcomeCardData>(welcomeCard);
    const welcomeHint = welcome?.tips?.find((tip) => tip.trim());
    const active = (id: string) => cards.find((card) => card.id === id);
    const activity = getCardData<ActivityDay[]>(active("activity"));
    const activityDays = activity ? generateCompleteData(activity) : undefined;
    const statistics = getCardData<StatisticsInfoState>(active("statistics"));
    const text = getRes().index.board;
    const now = new Date(),
        hour = now.getHours();
    const lang = getRes().lang === "zh_CN" ? "zh-CN" : "en-US";
    const name = getSsDate().user?.userName;
    const greeting = hour < 6 || hour >= 18 ? text.evening : hour < 12 ? text.morning : text.afternoon;
    const renderers: Record<string, (card: AdminDashboardCardConfig) => ReactNode> = {
        recentArticles: (card) => <RecentArticles items={getCardData<RecentArticle[]>(card)} />,
        recentComments: (card) => <RecentComments items={getCardData<RecentComment[]>(card)} />,
        quickAction: (card) => <QuickActionCard data={getCardData<QuickActionCardData>(card)} />,
        activity: () => <ActivityGraph data={activityDays ?? generateCompleteData([])} />,
        auditTrail: (card) => <AuditTrail data={getCardData(card)} />,
        dataInsights: (card) => <DataInsights data={getCardData<DataInsightsCardData>(card)} />,
        systemInfo: (card) => <SystemInfo storage={getCardData(card) ?? statistics} version={welcome?.versionInfo} />,
    };
    const layout = [
        ...cards
            .filter((c) => renderers[c.id])
            .map((c) => ({ key: "card:" + c.id, sort: c.sort ?? 0, node: renderers[c.id](c) })),
        ...pluginPanels.map((p) => ({
            key: "plugin:" + (p.id || p.surfaceUrl || p.pluginName),
            sort: p.sort ?? p.order ?? 0,
            node: <PluginSurfacePanels axiosInstance={axiosInstance} panels={[p]} />,
        })),
    ].sort((a, b) => a.sort - b.sort);
    const tokens = {
        "--board-bg": theme.colorBgContainer,
        "--board-line": theme.colorSplit,
        "--board-soft": theme.colorFillQuaternary,
        "--board-text": theme.colorText,
        "--board-sub": theme.colorTextSecondary,
        "--board-tint": theme.colorPrimaryBg,
        "--board-primary": theme.colorPrimary,
        "--board-radius": theme.borderRadiusLG + "px",
        "--board-sm": theme.borderRadius + "px",
        "--board-good": "color-mix(in srgb, " + theme.colorSuccessText + " 45%, var(--board-text))",
        "--board-good-bg": theme.colorSuccessBg,
        "--board-warn": "color-mix(in srgb, " + theme.colorWarningText + " 45%, var(--board-text))",
        "--board-warn-bg": theme.colorWarningBg,
        "--board-art-opacity": theme.isDarkMode ? 0.68 : 1,
    } as CSSProperties;
    return (
        <div className="admin-board" style={tokens}>
            <section className="board-welcome">
                <div className="board-date">
                    <CalendarIcon />
                    {now.toLocaleDateString(lang, { year: "numeric", month: "long", day: "numeric", weekday: "long" })}
                </div>
                <h1>{name ? greeting.replace("{name}", name) : welcome?.welcomeTip || getRes().index.title}</h1>
                {welcomeHint && <p className="board-welcome-hint">{welcomeHint}</p>}
                <LocalDraftCard
                    localDrafts={active("localDraft") ? localDrafts : []}
                    onClear={() => setLocalDrafts(getLocalArticleCaches())}
                />
                <div className="board-options">
                    <DashboardConfigDrawer
                        axiosInstance={axiosInstance}
                        config={dashboardConfig}
                        onSaved={(next) => {
                            configRevision.current++;
                            updateIndexData(next);
                        }}
                    />
                </div>
            </section>
            {firstUseChecklist?.status === "pending" && (
                <div className="board-card">
                    <FirstUseChecklist
                        dismissing={dismissingFirstUseChecklist}
                        onDismiss={() => void dismissFirstUseChecklist()}
                    />
                </div>
            )}
            {statistics && (
                <StatisticsInfo
                    data={statistics}
                    articles={activityDays ? activityDays.slice(-14).map((d) => d.count) : undefined}
                />
            )}
            <div className="board-grid">
                {layout.map(({ node, key }) => (
                    <div key={key} className="admin-dashboard-item">
                        {node}
                    </div>
                ))}
            </div>
            {!offline && (
                <div className="board-footer">
                    <span>{text.updated.replace("{time}", lastUpdate.toLocaleTimeString(lang))}</span>
                    <span>
                        {dashboardConfig.autoRefreshEnabled
                            ? text.interval.replace(
                                  "{seconds}",
                                  String(dashboardConfig.autoRefreshIntervalSeconds || 60)
                              )
                            : text.manual}
                    </span>
                    <Button
                        size="small"
                        type="link"
                        icon={<RefreshIcon />}
                        loading={refreshing}
                        onClick={() => void reload(true)}
                    >
                        {getRes().common.refresh}
                    </Button>
                </div>
            )}
        </div>
    );
};
export default Index;

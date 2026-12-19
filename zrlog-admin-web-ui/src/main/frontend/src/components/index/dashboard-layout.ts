import type { AdminDashboardConfig, AdminDashboardPluginPanelConfig } from "../../type";
const sortValue = (item: { sort?: number; order?: number }) => item.sort ?? item.order ?? 0;
export const panelEnabled = (panel: AdminDashboardPluginPanelConfig) => panel.enabled !== false;
const randomSuffix = () => Math.random().toString(36).slice(2, 6);
const buildPluginId = () => `plugin-${randomSuffix()}`;
export const toPanelConfig = (panel: AdminDashboardPluginPanelConfig): AdminDashboardPluginPanelConfig => ({
    id: panel.id || buildPluginId(),
    enabled: panel.enabled,
    type: panel.type,
    pluginName: panel.pluginName,
    title: panel.title,
    surfaceUrl: panel.surfaceUrl,
    actionUrl: panel.actionUrl,
    viewUrl: panel.viewUrl,
    maxItems: panel.maxItems,
    height: panel.height,
    sort: panel.sort,
    order: panel.order,
});

export const defaultPanel = (sort: number): AdminDashboardPluginPanelConfig => ({
    id: buildPluginId(),
    enabled: true,
    type: "surface",
    maxItems: 5,
    height: 360,
    sort,
});

export const defaultOrder = [
    "welcome",
    "localDraft",
    "statistics",
    "recentArticles",
    "recentComments",
    "activity",
    "quickAction",
    "dataInsights",
    "auditTrail",
    "systemInfo",
];
export const normalizeConfig = (value: AdminDashboardConfig): AdminDashboardConfig => ({
    autoRefreshEnabled: !!value.autoRefreshEnabled,
    autoRefreshIntervalSeconds: Math.max(10, value.autoRefreshIntervalSeconds || 60),
    cards: value.cards
        .filter((item) => item.kind !== "card" || item.id !== "pluginPanels")
        .sort((a, b) => sortValue(a) - sortValue(b))
        .map((item, i) =>
            item.kind === "plugin"
                ? { kind: "plugin", ...toPanelConfig(item), sort: i * 10 }
                : { kind: "card", id: item.id, enabled: item.id === "welcome" || item.enabled !== false, sort: i * 10 }
        ),
});

// Without a server configuration, keep only local actions. Server cards require authorized data.
export const fallbackConfig: AdminDashboardConfig = {
    autoRefreshEnabled: false,
    autoRefreshIntervalSeconds: 60,
    cards: defaultOrder
        .filter((id) => ["welcome", "localDraft", "quickAction"].includes(id))
        .map((id, i) => ({ kind: "card", id, enabled: true, sort: i * 10 })),
};

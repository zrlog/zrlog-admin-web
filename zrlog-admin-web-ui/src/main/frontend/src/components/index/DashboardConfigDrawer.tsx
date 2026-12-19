import AdminActionScope from "../../common/AdminActionScope";
import { useAdminScreens } from "../../common/useAdminScreens";
import { getErrorMessage } from "../../utils/error-message";
import Switch from "@zrlog/ui/antd/Switch";
import Input from "@zrlog/ui/antd/Input";
import InputNumber from "@zrlog/ui/antd/InputNumber";
import { useUiMessage } from "@zrlog/ui/feedback";
import DeleteIcon from "@zrlog/ui/icons/delete";
import MenuIcon from "@zrlog/ui/icons/menu";
import AddIcon from "@zrlog/ui/icons/add";
import ArrowUpIcon from "@zrlog/ui/icons/arrow-up";
import ArrowDownIcon from "@zrlog/ui/icons/arrow-down";
import SettingsIcon from "@zrlog/ui/icons/settings";
import { Button, Collapse, Drawer, Modal, Select, Space, theme, Tabs, Typography } from "antd";
import { AxiosInstance } from "axios";
import { FunctionComponent, useState } from "react";
import {
    AdminDashboardConfig,
    AdminDashboardLayoutItem,
    AdminDashboardPluginPanelConfig,
    ApiResponse,
    IndexData,
} from "../../type";
import { getRes } from "../../utils/constants";

import { defaultOrder, defaultPanel, normalizeConfig, panelEnabled, toPanelConfig } from "./dashboard-layout";

type DashboardConfigDrawerProps = {
    axiosInstance: AxiosInstance;
    config: AdminDashboardConfig;
    onSaved: (data: IndexData) => void;
};

const moveItem = <T,>(items: T[], fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) {
        return items;
    }
    const next = [...items];
    const [removed] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, removed);
    return next;
};
const fixed = (item: AdminDashboardLayoutItem) =>
    item.kind === "card" && ["welcome", "localDraft", "statistics"].includes(item.id);
const DashboardConfigDrawer: FunctionComponent<DashboardConfigDrawerProps> = ({ axiosInstance, config, onSaved }) => {
    const [open, setOpen] = useState(false);
    const [panelSettingsOpen, setPanelSettingsOpen] = useState(false);
    const [selectedPanel, setSelectedPanel] = useState<AdminDashboardPluginPanelConfig>();
    const [editingPanelId, setEditingPanelId] = useState<string>();
    const [addingPanel, setAddingPanel] = useState(false);
    const [draftConfig, setDraftConfig] = useState<AdminDashboardConfig>(() => normalizeConfig(config));
    const [saving, setSaving] = useState(false);
    const [tab, setTab] = useState("layout");
    const { token } = theme.useToken();
    const screens = useAdminScreens();
    const compactLayout = screens.sm !== true;
    const settingsGridColumns = compactLayout ? "minmax(0, 1fr)" : "repeat(2, minmax(0, 1fr))";
    const drawerWidth = compactLayout ? "100vw" : 446;
    const panelSettingsWidth = compactLayout ? "calc(100vw - 32px)" : 640;
    const [messageApi, contextHolder] = useUiMessage({ maxCount: 1 });
    const res = getRes().index.dashboardConfig;

    const text = getRes().index.board;
    const layoutItems = draftConfig.cards.filter((item) => !fixed(item));
    const topItems = draftConfig.cards.filter((item) => fixed(item) && item.id !== "welcome");
    const panels = draftConfig.cards.filter(
        (item): item is Extract<AdminDashboardLayoutItem, { kind: "plugin" }> => item.kind === "plugin"
    );
    const updateCards = (cards: AdminDashboardLayoutItem[]) =>
        setDraftConfig((prev) => ({ ...prev, cards: cards.map((item, i) => ({ ...item, sort: i * 10 })) }));
    const reorder = (from: number, to: number) => {
        if (
            !Number.isInteger(from) ||
            from < 0 ||
            to < 0 ||
            from >= layoutItems.length ||
            to >= layoutItems.length ||
            from === to
        )
            return;
        updateCards([...draftConfig.cards.filter(fixed), ...moveItem(layoutItems, from, to)]);
    };
    const reset = () => {
        const position = (c: AdminDashboardLayoutItem) =>
            c.kind === "card" ? defaultOrder.indexOf(c.id) : defaultOrder.length;
        updateCards(
            draftConfig.cards
                .map((c) => (c.kind === "card" ? { ...c, enabled: true } : c))
                .sort((a, b) => position(a) - position(b))
        );
        setDraftConfig((prev) => ({ ...prev, autoRefreshEnabled: false, autoRefreshIntervalSeconds: 60 }));
    };
    const persistConfig = async (configToSave: AdminDashboardConfig) => {
        if (
            panels.some(
                (panel) => panelEnabled(panel) && !panel.pluginName?.trim() && !panel.viewUrl && !panel.surfaceUrl
            )
        ) {
            messageApi.error(res.pluginNameTip);
            return;
        }
        const values = normalizeConfig(configToSave);
        setSaving(true);
        try {
            const { data: result } = await axiosInstance.post<ApiResponse<AdminDashboardConfig>>(
                "/api/admin/index/config",
                values
            );
            if (result.error !== 0) {
                messageApi.error(result.message || getRes().error.requestFailed);
                return;
            }
            const { data } = await axiosInstance.get<ApiResponse<IndexData>>("/api/admin/index");
            if (data.error !== 0) {
                messageApi.error(data.message || getRes().error.requestFailed);
                return;
            }
            onSaved(data.data);
            setOpen(false);
            messageApi.success(result.message || getRes().common.operationCompleted);
        } catch (error) {
            messageApi.error(getErrorMessage(error, getRes().error.requestFailed));
        } finally {
            setSaving(false);
        }
    };

    const cardName = (id: string) => {
        const names: Record<string, string> = res.cardName;
        return names[id] || id;
    };

    const cardDescription = (id: string) => {
        const descriptions: Record<string, string> = res.cardDescription;
        return descriptions[id] || "";
    };

    const panelName = (panel: AdminDashboardPluginPanelConfig) =>
        panel.title ||
        (panel.data as { title?: string } | undefined)?.title ||
        panel.pluginName ||
        panel.id ||
        res.pluginPanels;

    const updateSelectedPanel = (patch: Partial<AdminDashboardPluginPanelConfig>) => {
        setSelectedPanel((current) => (current ? { ...current, ...patch } : current));
    };

    const removePanel = (panel: AdminDashboardPluginPanelConfig) => {
        updateCards(draftConfig.cards.filter((item) => item.kind !== "plugin" || item.id !== panel.id));
        setPanelSettingsOpen(false);
        setSelectedPanel(undefined);
        setEditingPanelId(undefined);
        setAddingPanel(false);
    };

    const addPanel = () => {
        const maxSort = layoutItems.reduce((max, item) => {
            const sort = item.sort;
            return Math.max(max, sort || 0);
        }, 0);
        const panel = defaultPanel(maxSort + 10);
        setSelectedPanel(panel);
        setEditingPanelId(undefined);
        setAddingPanel(true);
        setPanelSettingsOpen(true);
    };

    const openPanelSettings = (panel: AdminDashboardPluginPanelConfig) => {
        setSelectedPanel({ ...panel });
        setEditingPanelId(panel.id);
        setAddingPanel(false);
        setPanelSettingsOpen(true);
    };

    const closePanelSettings = () => {
        setPanelSettingsOpen(false);
        setSelectedPanel(undefined);
        setEditingPanelId(undefined);
        setAddingPanel(false);
    };

    const applyPanelSettings = () => {
        if (!selectedPanel) {
            return;
        }
        const panel = { kind: "plugin" as const, ...toPanelConfig(selectedPanel) };
        updateCards(
            addingPanel
                ? [...draftConfig.cards, panel]
                : draftConfig.cards.map((item) => (item.kind === "plugin" && item.id === editingPanelId ? panel : item))
        );
        closePanelSettings();
    };

    const removeSelectedPanel = () => {
        if (!selectedPanel) {
            return;
        }
        removePanel(selectedPanel);
    };

    const renderRow = (item: AdminDashboardLayoutItem, index: number, sortable: boolean) => {
        const label = item.kind === "card" ? cardName(item.id) : panelName(item);
        const itemKey = item.kind + ":" + item.id;
        return (
            <div
                key={itemKey}
                className="board-setting"
                style={{ borderBottom: "1px solid " + token.colorSplit }}
                draggable={sortable}
                onDragStart={(e) => {
                    if (sortable) e.dataTransfer.setData("dashboardConfigItem", String(index));
                }}
                onDragOver={(e) => {
                    if (sortable) e.preventDefault();
                }}
                onDrop={(e) => {
                    if (sortable) {
                        e.preventDefault();
                        const pos = e.dataTransfer.getData("dashboardConfigItem");
                        if (pos) reorder(Number(pos), index);
                    }
                }}
            >
                {sortable && <MenuIcon style={{ color: token.colorTextTertiary, cursor: "grab" }} />}
                <span title={item.kind === "card" ? cardDescription(item.id) : label}>{label}</span>
                {sortable && (
                    <>
                        <Button
                            type="text"
                            size="small"
                            aria-label={text.up + " " + label}
                            disabled={!index}
                            icon={<ArrowUpIcon />}
                            onClick={() => reorder(index, index - 1)}
                        />
                        <Button
                            type="text"
                            size="small"
                            aria-label={text.down + " " + label}
                            disabled={index === layoutItems.length - 1}
                            icon={<ArrowDownIcon />}
                            onClick={() => reorder(index, index + 1)}
                        />
                    </>
                )}
                <Switch
                    aria-label={label}
                    checked={item.enabled !== false}
                    onChange={(enabled) =>
                        updateCards(draftConfig.cards.map((c) => (c === item ? { ...c, enabled } : c)))
                    }
                />
            </div>
        );
    };
    const renderPanelSettings = () => {
        if (!selectedPanel) {
            return null;
        }
        return (
            <div style={{ display: "grid", gap: token.marginSM }}>
                <Space wrap align="center" style={{ width: "100%" }}>
                    <Select
                        value={selectedPanel.type || "surface"}
                        style={{ width: compactLayout ? "100%" : 140 }}
                        options={[
                            { value: "surface", label: res.typeOption.surface },
                            { value: "view", label: res.typeOption.view },
                        ]}
                        onChange={(type) => updateSelectedPanel({ type })}
                    />
                </Space>
                <div
                    style={{
                        display: "grid",
                        gridTemplateColumns: settingsGridColumns,
                        gap: token.marginSM,
                    }}
                >
                    <Input
                        value={selectedPanel.pluginName}
                        placeholder={res.pluginName}
                        onChange={(event) => {
                            const pluginName = event.target.value.trim();
                            updateSelectedPanel({ pluginName });
                        }}
                    />
                    {selectedPanel.type === "view" ? (
                        <>
                            <Input
                                value={selectedPanel.viewUrl}
                                placeholder={res.viewUrl}
                                onChange={(event) => updateSelectedPanel({ viewUrl: event.target.value })}
                            />
                            <InputNumber
                                min={180}
                                value={selectedPanel.height}
                                placeholder={res.height}
                                style={{ width: "100%" }}
                                onChange={(height) => updateSelectedPanel({ height: height ?? undefined })}
                            />
                        </>
                    ) : (
                        <InputNumber
                            min={1}
                            value={selectedPanel.maxItems}
                            placeholder={res.maxItems}
                            style={{ width: "100%" }}
                            onChange={(maxItems) => updateSelectedPanel({ maxItems: maxItems ?? undefined })}
                        />
                    )}
                </div>
                <Typography.Text type="secondary">{res.pluginNameTip}</Typography.Text>
                <Collapse
                    size="small"
                    ghost
                    items={[
                        {
                            key: "advanced",
                            label: res.advanced,
                            children: (
                                <div
                                    style={{
                                        display: "grid",
                                        gridTemplateColumns: settingsGridColumns,
                                        gap: token.marginSM,
                                    }}
                                >
                                    <Input
                                        value={selectedPanel.surfaceUrl}
                                        placeholder={res.surfaceUrl}
                                        onChange={(event) => updateSelectedPanel({ surfaceUrl: event.target.value })}
                                    />
                                    <Input
                                        value={selectedPanel.actionUrl}
                                        placeholder={res.actionUrl}
                                        onChange={(event) => updateSelectedPanel({ actionUrl: event.target.value })}
                                    />
                                </div>
                            ),
                        },
                    ]}
                />
            </div>
        );
    };

    return (
        <AdminActionScope>
            {contextHolder}
            <Button
                aria-label={res.title}
                icon={<SettingsIcon />}
                onClick={() => {
                    setDraftConfig(normalizeConfig(config));
                    setTab("layout");
                    setOpen(true);
                }}
            >
                {!compactLayout && res.entry}
            </Button>
            <Drawer
                title={res.title}
                open={open}
                width={drawerWidth}
                closable={{ placement: "end" }}
                onClose={() => {
                    if (!saving) {
                        setOpen(false);
                        closePanelSettings();
                    }
                }}
                footer={
                    <div className="board-settings-footer">
                        <Button type="text" disabled={saving} onClick={reset}>
                            {text.defaults}
                        </Button>
                        <Button onClick={() => setOpen(false)} disabled={saving}>
                            {getRes().common.cancel}
                        </Button>
                        <Button type="primary" loading={saving} onClick={() => void persistConfig(draftConfig)}>
                            {getRes().common.save}
                        </Button>
                    </div>
                }
            >
                <fieldset style={{ padding: 0, border: 0, margin: 0, minWidth: 0 }} disabled={saving}>
                    <Tabs
                        tabBarGutter={compactLayout ? 18 : undefined}
                        activeKey={tab}
                        onChange={setTab}
                        items={[
                            {
                                key: "layout",
                                label: res.cards,
                                children: (
                                    <>
                                        <Typography.Text type="secondary">{text.top}</Typography.Text>
                                        {topItems.map((item, index) => renderRow(item, index, false))}
                                        <div style={{ marginTop: 24 }}>
                                            <Typography.Text type="secondary">{text.content}</Typography.Text>
                                        </div>
                                        {layoutItems.map((item, index) => renderRow(item, index, true))}
                                    </>
                                ),
                            },
                            {
                                key: "plugins",
                                label: res.pluginPanels,
                                children: (
                                    <>
                                        {panels.map((panel) => (
                                            <div className="board-setting" key={panel.id}>
                                                <span>{panelName(panel)}</span>
                                                <Button
                                                    icon={<SettingsIcon />}
                                                    onClick={() => openPanelSettings(panel)}
                                                >
                                                    {res.entry}
                                                </Button>
                                            </div>
                                        ))}
                                        <Button onClick={addPanel} icon={<AddIcon />}>
                                            {res.addPluginPanel}
                                        </Button>
                                    </>
                                ),
                            },
                            {
                                key: "refresh",
                                label: res.autoRefresh,
                                children: (
                                    <>
                                        <div className="board-setting">
                                            <span>{res.autoRefreshState}</span>
                                            <Switch
                                                aria-label={res.autoRefreshState}
                                                checked={!!draftConfig.autoRefreshEnabled}
                                                onChange={(autoRefreshEnabled) =>
                                                    setDraftConfig((prev) => ({ ...prev, autoRefreshEnabled }))
                                                }
                                            />
                                        </div>
                                        <div className="board-setting">
                                            <span>{res.autoRefreshInterval}</span>
                                            <InputNumber
                                                aria-label={res.autoRefreshInterval}
                                                min={10}
                                                precision={0}
                                                value={draftConfig.autoRefreshIntervalSeconds}
                                                disabled={!draftConfig.autoRefreshEnabled}
                                                onChange={(n) =>
                                                    setDraftConfig((prev) => ({
                                                        ...prev,
                                                        autoRefreshIntervalSeconds: n ?? 60,
                                                    }))
                                                }
                                            />
                                            {res.autoRefreshIntervalUnit}
                                        </div>
                                    </>
                                ),
                            },
                        ]}
                    />
                </fieldset>
                <Modal
                    title={
                        addingPanel ? res.addPluginPanel : selectedPanel ? panelName(selectedPanel) : res.pluginPanels
                    }
                    open={panelSettingsOpen}
                    width={panelSettingsWidth}
                    onCancel={closePanelSettings}
                    footer={
                        <div
                            style={{
                                display: "flex",
                                flexDirection: compactLayout ? "column-reverse" : "row",
                                justifyContent: addingPanel ? "flex-end" : "space-between",
                                gap: token.marginSM,
                            }}
                        >
                            {!addingPanel && (
                                <Button
                                    danger
                                    aria-label={getRes().common.delete}
                                    icon={<DeleteIcon />}
                                    style={{ alignSelf: "flex-start", flexShrink: 0 }}
                                    onClick={removeSelectedPanel}
                                />
                            )}
                            <Space
                                direction={compactLayout ? "vertical" : "horizontal"}
                                style={{ width: compactLayout ? "100%" : undefined }}
                            >
                                <Button block={compactLayout} onClick={closePanelSettings}>
                                    {getRes().common.cancel}
                                </Button>
                                <Button
                                    type="primary"
                                    block={compactLayout}
                                    disabled={panelEnabled(selectedPanel || {}) && !selectedPanel?.pluginName?.trim()}
                                    onClick={applyPanelSettings}
                                >
                                    {res.apply}
                                </Button>
                            </Space>
                        </div>
                    }
                >
                    {renderPanelSettings()}
                </Modal>
            </Drawer>
        </AdminActionScope>
    );
};

export default DashboardConfigDrawer;

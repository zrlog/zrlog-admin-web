import { adminType } from "../../base/admin-metrics";
import { SettingsFields } from "./SettingsFields";
import SearchField from "./SearchField";
import type { InputRef } from "antd";
import SearchIcon from "@zrlog/ui/icons/search";
import { createPortal } from "react-dom";
import { SettingsHeader, ExpandSettingsSidebar, SettingsSaveTarget } from "../../layout/settings-header";
import { confirmSettingsLeave } from "./settings-leave";
import { ReactNode, useContext, useEffect, useRef, useState } from "react";
import { Button, Card, Grid, Select, theme, Tooltip } from "antd";
import ArrowLeftIcon from "@zrlog/ui/icons/arrow-left";
import { Link, useNavigate } from "react-router-dom";
import { SidebarExpanded } from "../../layout/sidebar-state";
import { useSettingsReturnTo } from "../../layout/settings-return";
import { getRealRouteUrl, getRes } from "../../utils/constants";
import { SettingsSubmitTarget } from "./SettingsSubmitBar";
import SidebarNavItem from "./SidebarNavItem";
import SidebarNavigation, { SidebarGroup } from "./SidebarNavigation";

type SettingsLayoutProps = {
    activeKey: string;
    title: string;
    summary?: ReactNode;
    extra?: ReactNode;
    groups: SidebarGroup[];
    children: ReactNode;
    footer?: ReactNode;
    wide?: boolean;
    replaceNavigation?: boolean;
};

const SettingsLayout = ({
    activeKey,
    title,
    summary,
    extra,
    groups,
    children,
    footer,
    wide = false,
    replaceNavigation = false,
}: SettingsLayoutProps) => {
    const navigate = useNavigate();
    const settingsReturnTo = useSettingsReturnTo();
    const state = { settingsReturnTo };
    const screens = Grid.useBreakpoint();
    const { token } = theme.useToken();
    const compact = screens.md !== true;
    // Keep the scrollbar at the edge while centering the 800px form and its actions.
    const gutter = compact ? token.padding : token.paddingLG;
    const paddingInline = wide ? gutter : `max(${gutter}px, (100% - 800px) / 2)`;
    const sidebarExpanded = useContext(SidebarExpanded);
    const expanded = compact || sidebarExpanded;
    const header = useContext(SettingsHeader);
    const actionTarget = useContext(SettingsSaveTarget);
    const expandSidebar = useContext(ExpandSettingsSidebar);
    const focusSearch = useRef(false);
    const searchInput = useRef<InputRef>(null);
    useEffect(() => {
        if (compact) return;
        const focus = (event: KeyboardEvent) => {
            if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.key !== "k") return;
            event.preventDefault();
            if (expanded) searchInput.current?.select();
            else if (!event.repeat) {
                focusSearch.current = true;
                expandSidebar?.();
            }
        };
        window.addEventListener("keydown", focus);
        return () => window.removeEventListener("keydown", focus);
    }, [compact, expanded, expandSidebar]);
    const [query, setQuery] = useState("");
    const keyword = expanded ? query.trim().toLowerCase() : "";
    const visibleGroups = keyword
        ? groups
              .map((group) => ({
                  ...group,
                  items: group.items.filter((item) => item.label.toLowerCase().includes(keyword)),
              }))
              .filter((group) => group.items.length)
        : groups;
    const searchLabel = getRes().common.searchSettings;
    const titleTarget = !compact && header;
    const showTitle =
        !compact || !groups.some((group) => group.items.some((item) => item.key === activeKey && item.label === title));
    const border = `${token.lineWidth}px ${token.lineType} ${token.colorBorderSecondary}`;
    const [target, setTarget] = useState<HTMLDivElement | null>(null);
    const submitSlot = <div className="settings-submit-slot" ref={setTarget} />;
    const height = "var(--admin-content-height)";
    const back = (
        <Tooltip title={expanded ? null : getRes().goBack} placement="right" trigger={["hover", "focus"]}>
            <Link to={settingsReturnTo} replace className="settings-back" aria-label={getRes().goBack}>
                <ArrowLeftIcon size={18} />
                {expanded && !compact && getRes().goBack}
            </Link>
        </Tooltip>
    );
    const options = groups.map((group) => ({
        label: group.label,
        options: group.items.map((item) => ({
            value: item.key,
            searchLabel: item.label,
            label: <SidebarNavItem icon={item.icon} label={item.label} />,
        })),
    }));
    const description = summary && <div style={{ ...adminType.body, color: token.colorTextSecondary }}>{summary}</div>;
    return (
        <Card
            variant="borderless"
            style={{
                border: 0,
                borderRadius: 0,
                boxShadow: "none",
                height,
                maxHeight: height,
                minHeight: 0,
                width: "100%",
                overflow: "hidden",
                boxSizing: "border-box",
            }}
            styles={{
                body: {
                    display: "flex",
                    flexDirection: compact ? "column" : "row",
                    height: "100%",
                    minHeight: 0,
                    padding: 0,
                    overflow: "hidden",
                },
            }}
        >
            {compact ? (
                <div className="settings-mobile-nav">
                    {back}
                    <Select
                        aria-label={title}
                        popupMatchSelectWidth={Math.min(280, window.innerWidth - 56)}
                        labelRender={({ value }) =>
                            groups.flatMap((group) => group.items).find((item) => item.key === value)?.label
                        }
                        showSearch={{ optionFilterProp: "searchLabel" }}
                        value={activeKey}
                        options={options}
                        listHeight={screens.sm ? 360 : 288}
                        virtual={false}
                        getPopupContainer={(node) => node.parentElement || document.body}
                        classNames={{ popup: { root: "settings-select-popup", list: "settings-select-popup-list" } }}
                        onChange={(key) => {
                            const item = groups.flatMap((group) => group.items).find((entry) => entry.key === key);
                            if (item && confirmSettingsLeave())
                                navigate(getRealRouteUrl(item.path), { replace: replaceNavigation, state });
                        }}
                        style={{ flex: 1, minWidth: 0 }}
                    />
                    {submitSlot}
                </div>
            ) : (
                <aside className="sidebar-shell settings-sidebar" data-expanded={expanded}>
                    <div className="settings-return">{back}</div>
                    <div className="settings-search">
                        {expanded ? (
                            <SearchField
                                ref={searchInput}
                                autoFocus={focusSearch.current}
                                onFocus={() => {
                                    focusSearch.current = false;
                                }}
                                aria-label={searchLabel}
                                placeholder={searchLabel}
                                allowClear
                                value={query}
                                onChange={(event) => setQuery(event.target.value)}
                                onKeyDown={(event) => {
                                    if (event.key === "Escape") setQuery("");
                                }}
                            />
                        ) : (
                            <Button
                                type="text"
                                aria-label={searchLabel}
                                icon={<SearchIcon size={20} />}
                                onClick={() => {
                                    focusSearch.current = true;
                                    expandSidebar?.();
                                }}
                            />
                        )}
                    </div>
                    {keyword && !visibleGroups.length && (
                        <div role="status" style={{ padding: token.padding, color: token.colorTextSecondary }}>
                            {getRes().common.noMatchingSettings}
                        </div>
                    )}
                    <SidebarNavigation
                        label={groups.map((group) => group.label).join(" / ")}
                        expanded={expanded}
                        activeKey={activeKey}
                        groups={visibleGroups}
                        linkProps={{ replace: replaceNavigation, state }}
                    />
                </aside>
            )}
            <div
                key={activeKey}
                style={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column" }}
            >
                <>{titleTarget && createPortal(<strong aria-current="page">{title}</strong>, titleTarget)}</>
                <>{actionTarget && extra && createPortal(extra, actionTarget)}</>
                <SettingsFields
                    $borderColor={token.colorBorderSecondary}
                    className="settings-page-body"
                    style={{
                        flex: 1,
                        minHeight: 0,
                        overflow: "auto",
                        paddingInline,
                        paddingTop: titleTarget ? 0 : gutter,
                        paddingBottom: `calc(${token.paddingLG}px + env(safe-area-inset-bottom))`,
                    }}
                >
                    {(showTitle || (!actionTarget && extra)) && (
                        <div
                            className="settings-page-header"
                            style={{
                                minHeight: titleTarget ? 48 : undefined,
                                paddingTop: titleTarget ? token.padding : 0,
                                marginBottom: titleTarget ? token.marginXS : token.margin,
                            }}
                        >
                            <div style={{ flex: 1, minWidth: 0 }}>
                                {!titleTarget && showTitle && <h2 style={{ ...adminType.page, margin: 0 }}>{title}</h2>}
                                {!compact && description}
                            </div>
                            {!actionTarget && extra}
                            {!compact && submitSlot}
                        </div>
                    )}
                    {compact && description && <div style={{ marginBottom: token.margin }}>{description}</div>}
                    <SettingsSubmitTarget.Provider value={target}>{children}</SettingsSubmitTarget.Provider>
                </SettingsFields>
                {footer && (
                    <div
                        style={{
                            flexShrink: 0,
                            borderTop: border,
                            paddingTop: token.padding,
                            paddingInline,
                            paddingBottom: `calc(${token.padding}px + env(safe-area-inset-bottom))`,
                        }}
                    >
                        {footer}
                    </div>
                )}
            </div>
        </Card>
    );
};

export default SettingsLayout;

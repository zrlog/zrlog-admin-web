import { ReactNode, useContext } from "react";
import { Card, Grid, Select, theme, Tooltip } from "antd";
import ArrowLeftIcon from "@zrlog/ui/icons/arrow-left";
import { Link, useNavigate } from "react-router-dom";
import { SidebarExpanded } from "../../layout/sidebar-state";
import { useSettingsReturnTo } from "../../layout/settings-return";
import { getRealRouteUrl, getRes } from "../../utils/constants";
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
    replaceNavigation = false,
}: SettingsLayoutProps) => {
    const navigate = useNavigate();
    const settingsReturnTo = useSettingsReturnTo();
    const state = { settingsReturnTo };
    const screens = Grid.useBreakpoint();
    const { token } = theme.useToken();
    const compact = screens.md !== true;
    const sidebarExpanded = useContext(SidebarExpanded);
    const expanded = compact || sidebarExpanded;
    const showTitle =
        !compact || !groups.some((group) => group.items.some((item) => item.key === activeKey && item.label === title));
    const border = `${token.lineWidth}px ${token.lineType} ${token.colorBorderSecondary}`;
    const height = compact && !footer ? undefined : "var(--admin-content-height)";
    const back = (
        <Tooltip title={expanded ? null : getRes().goBack} placement="right" trigger={["hover", "focus"]}>
            <Link to={settingsReturnTo} replace className="settings-back" aria-label={getRes().goBack}>
                <ArrowLeftIcon size={18} />
                {expanded && getRes().goBack}
            </Link>
        </Tooltip>
    );
    const options = groups.map((group) => ({
        label: group.label,
        options: group.items.map((item) => ({
            value: item.key,
            label: <SidebarNavItem icon={item.icon} label={item.label} />,
        })),
    }));
    const content = (
        <>
            <div style={{ marginBottom: token.marginLG }}>
                {(showTitle || extra) && (
                    <div
                        style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: showTitle ? "space-between" : "flex-end",
                            flexWrap: "wrap",
                            gap: token.marginSM,
                            marginBottom: token.marginXS,
                        }}
                    >
                        {showTitle && (
                            <h2 style={{ fontSize: token.fontSizeHeading5, fontWeight: 600, margin: 0 }}>{title}</h2>
                        )}
                        {extra}
                    </div>
                )}
                {summary && (
                    <div
                        style={{
                            marginBottom: token.margin,
                            fontSize: token.fontSizeSM,
                            lineHeight: 1.7,
                            color: token.colorTextSecondary,
                        }}
                    >
                        {summary}
                    </div>
                )}
            </div>
            {children}
        </>
    );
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
                    height: height ? "100%" : undefined,
                    minHeight: 0,
                    padding: 0,
                    overflow: compact && !footer ? "visible" : "hidden",
                },
            }}
        >
            {compact ? (
                <div className="settings-mobile-nav">
                    {back}
                    <Select
                        aria-label={title}
                        value={activeKey}
                        options={options}
                        listHeight={screens.sm ? 360 : 288}
                        virtual={false}
                        getPopupContainer={(node) => node.parentElement || document.body}
                        classNames={{ popup: { root: "settings-select-popup", list: "settings-select-popup-list" } }}
                        onChange={(key) => {
                            const item = groups.flatMap((group) => group.items).find((entry) => entry.key === key);
                            if (item) navigate(getRealRouteUrl(item.path), { replace: replaceNavigation, state });
                        }}
                        style={{ flex: 1, minWidth: 0 }}
                    />
                </div>
            ) : (
                <aside className="settings-sidebar" data-expanded={expanded}>
                    <div className="settings-return">{back}</div>
                    <SidebarNavigation
                        label={groups.map((group) => group.label).join(" / ")}
                        expanded={expanded}
                        activeKey={activeKey}
                        groups={groups}
                        linkProps={{ replace: replaceNavigation, state }}
                    />
                </aside>
            )}
            <div
                key={activeKey}
                style={{
                    flex: 1,
                    minWidth: 0,
                    minHeight: 0,
                    background: token.colorBgContainer,
                    padding: footer ? 0 : token.padding,
                    paddingBottom: 0,
                    overflow: footer ? "hidden" : compact ? "visible" : "auto",
                    ...(footer && { display: "flex", flexDirection: "column" }),
                }}
            >
                {footer ? (
                    <>
                        <div
                            style={{
                                flex: 1,
                                minHeight: 0,
                                overflow: "auto",
                                padding: token.padding,
                                paddingBottom: 0,
                            }}
                        >
                            {content}
                        </div>
                        <div
                            style={{
                                flexShrink: 0,
                                borderTop: border,
                                padding: token.padding,
                                paddingBottom: `calc(${token.padding}px + env(safe-area-inset-bottom))`,
                            }}
                        >
                            {footer}
                        </div>
                    </>
                ) : (
                    content
                )}
            </div>
        </Card>
    );
};

export default SettingsLayout;

import { ReactNode, useEffect, useRef } from "react";
import { useSidebarGroups } from "../../layout/sidebar-state";
import { Tooltip } from "antd";
import { Link, LinkProps } from "react-router-dom";
import { getRealRouteUrl } from "../../utils/constants";

export const SIDEBAR_ICON_SIZE = { labeled: 18, collapsed: 20 } as const;

type SidebarItem = {
    key: string;
    label: string;
    path: string;
    icon: ReactNode;
    className?: string;
};

export type SidebarGroup = {
    key: string;
    label: string;
    items: SidebarItem[];
};

type SidebarNavigationProps = {
    label: string;
    expanded: boolean;
    activeKey: string;
    primary?: SidebarItem[];
    groups: SidebarGroup[];
    filtering?: boolean;
    linkProps?: Pick<LinkProps, "replace" | "state" | "onClick">;
};

const SidebarNavigation = ({
    label,
    expanded,
    activeKey,
    primary,
    groups,
    filtering = false,
    linkProps,
}: SidebarNavigationProps) => {
    const { folded, toggleGroup } = useSidebarGroups(activeKey);
    const iconSize = expanded ? SIDEBAR_ICON_SIZE.labeled : SIDEBAR_ICON_SIZE.collapsed;
    const currentItem = useRef<HTMLAnchorElement>(null);
    useEffect(() => {
        currentItem.current?.scrollIntoView?.({ block: "nearest" });
    }, [activeKey, expanded]);

    const renderItem = (item: SidebarItem) => {
        const selected = item.key === activeKey;
        return (
            <Tooltip key={item.key} title={expanded ? null : item.label} placement="right" trigger={["hover", "focus"]}>
                <Link
                    {...linkProps}
                    ref={selected ? currentItem : undefined}
                    className={item.className ? "admin-nav-item " + item.className : "admin-nav-item"}
                    aria-label={item.label}
                    aria-current={selected ? "page" : undefined}
                    to={getRealRouteUrl(item.path)}
                >
                    <span className="admin-nav-icon" aria-hidden="true" style={{ fontSize: iconSize }}>
                        {item.icon}
                    </span>
                    {expanded && <span>{item.label}</span>}
                </Link>
            </Tooltip>
        );
    };

    return (
        <nav className="admin-nav" aria-label={label} data-expanded={expanded}>
            {primary?.map(renderItem)}
            {groups.map(({ key, label, items }) => {
                if (!items.length) return null;
                const current = items.some((item) => item.key === activeKey);
                const hidden = expanded && !filtering && folded(key, current);
                return (
                    <div key={key} className="admin-nav-group">
                        {expanded &&
                            (!filtering ? (
                                <button
                                    type="button"
                                    className="admin-nav-heading"
                                    aria-expanded={!hidden}
                                    onClick={() => toggleGroup(key, hidden, current)}
                                >
                                    {label}
                                </button>
                            ) : (
                                <div className="admin-nav-heading">{label}</div>
                            ))}
                        {!hidden && items.map(renderItem)}
                    </div>
                );
            })}
        </nav>
    );
};

export default SidebarNavigation;

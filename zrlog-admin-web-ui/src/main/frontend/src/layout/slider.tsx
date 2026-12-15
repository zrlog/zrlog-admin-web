import { isFeaturePathEnabled } from "../utils/module-capabilities";
import { canAccessPage } from "../utils/account-access";
import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Modal, Tooltip } from "antd";
import { getRealRouteUrl, getRes } from "../utils/constants";
import { tryBlock } from "../utils/helpers";
import { renderAdminDashboardRouteIcon } from "../components/admin-dashboard-routes";
import { getNavigation, getNavigationPath, NavigationEntry } from "./admin-navigation-model";

export function colorToRgba(color: string, alpha: number) {
    if (color.startsWith("#")) {
        const hex = color.slice(1);
        let bigint;
        if (hex.length === 3) {
            bigint = parseInt(hex, 16) * 0x10101;
        } else if (hex.length === 6) {
            bigint = parseInt(hex, 16);
        } else {
            throw new Error("Invalid hexadecimal color format");
        }
        const r = (bigint >> 16) & 255;
        const g = (bigint >> 8) & 255;
        const b = bigint & 255;
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    } else if (color.startsWith("rgba(")) {
        return color.replace(/[^,]+(?=\))/, alpha.toString());
    } else if (color.startsWith("rgb(")) {
        return `rgba(${color.slice(color.indexOf("(") + 1, color.lastIndexOf(","))}, ${alpha})`;
    } else {
        throw new Error("Unsupported color format");
    }
}

const SliderMenu = ({ expanded }: { expanded: boolean }) => {
    const location = useLocation();
    const [modal, contextHolder] = Modal.useModal();
    const [folded, setFolded] = useState<Record<string, boolean>>({});
    const current = getNavigationPath(location.pathname);
    const { primary, groups } = getNavigation();

    const visible = ({ path }: NavigationEntry) => isFeaturePathEnabled(path) && canAccessPage(path);
    const renderEntry = ({ path, text, icon }: NavigationEntry) => {
        const selected = current === path;
        const writing = path === "/article-edit";
        const id = writing && selected && new URLSearchParams(location.search).get("id");
        return (
            <Tooltip key={path} title={expanded ? null : text} placement="right" trigger={["hover", "focus"]}>
                <Link
                    className={writing ? "admin-nav-item admin-nav-write" : "admin-nav-item"}
                    aria-label={text}
                    aria-current={selected ? "page" : undefined}
                    to={getRealRouteUrl(id ? path + "?id=" + encodeURIComponent(id) : path)}
                    onClick={(e) => tryBlock(e, modal)}
                >
                    {renderAdminDashboardRouteIcon(icon, selected, expanded ? 18 : 20)}
                    {expanded && <span>{text}</span>}
                </Link>
            </Tooltip>
        );
    };

    return (
        <nav className="admin-nav" aria-label={getRes().common.management} data-expanded={expanded}>
            {contextHolder}
            {primary.filter(visible).map(renderEntry)}
            {groups.map(({ key, label, entries }) => {
                const items = entries.filter(visible);
                if (!items.length) return null;
                return (
                    <div key={key} className="admin-nav-group">
                        {expanded && (
                            <button
                                type="button"
                                className="admin-nav-heading"
                                aria-expanded={!folded[key]}
                                onClick={() => setFolded((prev) => ({ ...prev, [key]: !prev[key] }))}
                            >
                                {label}
                            </button>
                        )}
                        {(!expanded || !folded[key]) && items.map(renderEntry)}
                    </div>
                );
            })}
        </nav>
    );
};

export default SliderMenu;

import { isFeaturePathEnabled } from "../utils/module-capabilities";
import { canAccessPage } from "../utils/account-access";
import SidebarNavigation from "../components/common/SidebarNavigation";
import { useLocation } from "react-router-dom";
import { Modal } from "antd";
import { getRes } from "../utils/constants";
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
    const current = getNavigationPath(location.pathname);
    const { primary, groups } = getNavigation();

    const visible = ({ path }: NavigationEntry) => isFeaturePathEnabled(path) && canAccessPage(path);
    const toItem = ({ path, text, icon }: NavigationEntry) => {
        const selected = current === path;
        const writing = path === "/article-edit";
        const id = writing && selected && new URLSearchParams(location.search).get("id");
        return {
            key: path,
            path: id ? path + "?id=" + encodeURIComponent(id) : path,
            label: text,
            icon: renderAdminDashboardRouteIcon(icon, selected),
            className: writing ? "admin-nav-write" : undefined,
        };
    };

    return (
        <>
            {contextHolder}
            <SidebarNavigation
                label={getRes().common.management}
                expanded={expanded}
                activeKey={current}
                primary={primary.filter(visible).map(toItem)}
                groups={groups.map(({ key, label, entries }) => ({
                    key,
                    label,
                    items: entries.filter(visible).map(toItem),
                }))}
                collapsible
                linkProps={{ onClick: (e) => tryBlock(e, modal) }}
            />
        </>
    );
};

export default SliderMenu;

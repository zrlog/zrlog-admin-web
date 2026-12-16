import SettingsIcon from "@zrlog/ui/icons/settings";
import LogoutIcon from "@zrlog/ui/icons/logout";
import UserIcon from "@zrlog/ui/icons/user";
import { Avatar, Dropdown, MenuProps, Modal } from "antd";
import { createPath, Link, useLocation } from "react-router-dom";
import { USER_ROUTES } from "../utils/account-page-routes";
import { getBackendServerUrl, getRealRouteUrl, getRes, isStaticPage } from "../utils/constants";
import { BasicUserInfo } from "../type";
import { tryBlock } from "../utils/helpers";
import { resolveBackendImageSrc } from "../common/BackendImage";
import { SIDEBAR_ICON_SIZE } from "../components/common/SidebarNavigation";
import { announceAccountChange } from "../utils/account-change";
import { canAccessPage } from "../utils/account-access";
import { isFeaturePathEnabled } from "../utils/module-capabilities";
import { getSettingsEntryPath } from "../utils/settings-navigation";

type UserInfoProps = { data: BasicUserInfo; offline: boolean; expanded: boolean };

const UserInfo = ({ data, offline, expanded }: UserInfoProps) => {
    const [modal, contextHolder] = Modal.useModal();
    const res = getRes();
    const settingsReturnTo = createPath(useLocation());
    const settingsPath = getSettingsEntryPath();
    const items: NonNullable<MenuProps["items"]> = [];
    const link = (path: string, title: string) => (
        <Link to={getRealRouteUrl(path)} state={{ settingsReturnTo }} onClick={(event) => tryBlock(event, modal)}>
            {title}
        </Link>
    );
    if (isFeaturePathEnabled(USER_ROUTES.profile) && canAccessPage(USER_ROUTES.profile)) {
        items.push({ key: "profile", icon: <UserIcon />, label: link(USER_ROUTES.profile, res.common.personalCenter) });
    }
    if (settingsPath) {
        items.push({ key: "settings", icon: <SettingsIcon />, label: link(settingsPath, res.common.settings) });
    }
    if (!offline) {
        if (items.length) items.push({ type: "divider" });
        items.push({
            key: "logout",
            icon: <LogoutIcon />,
            label: (
                <a
                    href={getBackendServerUrl() + "admin/logout" + (isStaticPage() ? "?sp=true" : "")}
                    onClick={(event) => {
                        tryBlock(event, modal);
                        if (!event.defaultPrevented) announceAccountChange();
                    }}
                >
                    {res.user.logout}
                </a>
            ),
        });
    }

    return (
        <div className="admin-account">
            {contextHolder}
            <Dropdown
                trigger={["click"]}
                placement="topLeft"
                menu={{ items }}
                disabled={!items.length}
                styles={{ root: { minWidth: 188 }, itemIcon: { fontSize: SIDEBAR_ICON_SIZE.labeled } }}
            >
                <button type="button" aria-haspopup="menu" aria-label={data.userName} className="admin-account-button">
                    <Avatar
                        className="userAvatarImg"
                        src={resolveBackendImageSrc(data.header)}
                        size={32}
                        icon={<UserIcon />}
                    />
                    {expanded && (
                        <>
                            <span className="admin-account-info">
                                <strong>{data.userName}</strong>
                                {data.role && <small>{res.access.roles[data.role]}</small>}
                            </span>
                            <SettingsIcon style={{ fontSize: SIDEBAR_ICON_SIZE.labeled }} />
                        </>
                    )}
                </button>
            </Dropdown>
        </div>
    );
};

export default UserInfo;

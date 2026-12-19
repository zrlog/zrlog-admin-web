import { ReactNode } from "react";
import { theme } from "antd";
import { AdminSettingsPage, getAdminSettingsItems } from "../../utils/settings-navigation";
import { getAdminGroups } from "./settings-groups";
import SettingsLayout, { useSettingsGroups } from "./SettingsLayout";

const AdminSettingsLayout = ({
    activeKey,
    children,
    extra,
    title,
    summary,
    footer,
}: {
    activeKey: AdminSettingsPage;
    children: ReactNode;
    extra?: ReactNode;
    title?: string;
    summary?: ReactNode;
    footer?: ReactNode;
}) => {
    const { token } = theme.useToken();
    const activeMeta = getAdminSettingsItems().find((item) => item.key === activeKey)!;
    const groups = useSettingsGroups() ?? getAdminGroups(activeKey);
    return (
        <SettingsLayout
            activeKey={activeKey}
            wide={activeKey === "system" || activeKey === "dev"}
            title={title ?? activeMeta.text}
            summary={summary === undefined ? activeMeta.summary : summary}
            groups={groups}
            extra={extra}
            footer={footer && <div style={{ maxWidth: 800 }}>{footer}</div>}
        >
            <div
                style={{
                    paddingBottom: activeKey === "members" ? token.padding : 0,
                }}
            >
                {children}
            </div>
        </SettingsLayout>
    );
};

export default AdminSettingsLayout;

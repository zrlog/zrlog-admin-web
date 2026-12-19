import { ReactNode } from "react";
import { theme } from "antd";

import { getRes } from "../../utils/constants";
import { UserApplicationPage, UserPreferencePage } from "../../utils/account-page-routes";
import { getUserGroups } from "./settings-groups";
import SettingsLayout, { useSettingsGroups } from "./SettingsLayout";
import PermissionHelp from "./PermissionHelp";

export type UserSettingsPage = "profile" | "security" | UserPreferencePage | UserApplicationPage;

const UserSettingsLayout = ({
    activeKey,
    administrator,
    children,
}: {
    activeKey: UserSettingsPage;
    administrator?: boolean;
    children: ReactNode;
}) => {
    const res = getRes();
    const { token } = theme.useToken();
    const groups = useSettingsGroups() ?? getUserGroups(activeKey, token.colorPrimary, administrator);
    const active = groups.flatMap((group) => group.items).find((item) => item.key === activeKey);
    const applicationPage = ["tokens", "grants", "clients"].includes(activeKey);
    const summaries = {
        profile: res.user.settings.profileSummary,
        security: res.user.settings.securitySummary,
        appearance: res.user.preferences.appearanceDescription,
        writing: res.user.preferences.writingDescription,
        assistant: res.user.preferences.assistantDescription,
        session: res.user.preferences.sessionHelp,
        tokens: res.oauth.personalTokens.description,
        grants: res.oauth.grantsDescription,
        clients: res.oauth.clientsDescription,
    };
    return (
        <SettingsLayout
            activeKey={activeKey}
            title={active?.label ?? res.oauth.applications}
            summary={summaries[activeKey]}
            groups={groups}
            extra={applicationPage && <PermissionHelp initialView="scopes" />}
        >
            <div
                style={{
                    paddingBottom: applicationPage || activeKey === "security" ? token.padding : 0,
                }}
            >
                {children}
            </div>
        </SettingsLayout>
    );
};

export default UserSettingsLayout;

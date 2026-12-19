import AdminActionScope from "./AdminActionScope";
import type { CSSProperties, PropsWithChildren } from "react";
import { theme } from "antd";
import "./management.css";

export default function ManagementPage({
    children,
    className = "",
    style,
}: PropsWithChildren<{ className?: string; style?: CSSProperties }>) {
    const { token } = theme.useToken();
    const variables = {
        "--management-text": token.colorText,
        "--management-sub": token.colorTextSecondary,
        "--management-primary": token.colorPrimary,
        "--management-bg": token.colorBgContainer,
        "--management-line": token.colorSplit,
        "--management-tint": token.colorPrimaryBg,
        "--management-soft": token.colorFillQuaternary,
        "--management-radius": token.borderRadiusLG + "px",
        "--management-small": token.borderRadius + "px",
        ...style,
    } as CSSProperties;
    return (
        <AdminActionScope>
            <div className={("management-page " + className).trim()} style={variables}>
                {children}
            </div>
        </AdminActionScope>
    );
}

import { theme as antdTheme } from "antd";
import { FunctionComponent } from "react";

// Mounted only by the default theme. Shell overrides use a dedicated scope so
// switching to Desk / Ant Design also removes all Material presentation.
const DefaultGlobalStyle: FunctionComponent = () => {
    const { token: t } = antdTheme.useToken();
    return (
        <>
            <style data-admin-material-style>
                {`
            .admin-material-shell.admin-material-shell {
                background: ${t.colorBgLayout};
            }
            .admin-material-shell.admin-material-shell .ant-card {
                border-color: transparent;
                box-shadow: none;
            }
            .admin-material-shell.admin-material-shell .ant-card-head {
                border-bottom-color: transparent;
                font-weight: ${t.fontWeightStrong};
            }
            .admin-material-shell.admin-material-shell .dashboard-welcome {
                background: ${t.colorPrimaryBg};
            }
            .admin-material-shell.admin-material-shell .dashboard-welcome > .ant-card-head {
                background: transparent !important;
                color: ${t.colorPrimaryText} !important;
            }
            .admin-material-shell.admin-material-shell .dashboard-action-tile-icon {
                background: ${t.colorPrimaryBg} !important;
                color: ${t.colorPrimaryText} !important;
            }
            .admin-material-shell.admin-material-shell .dashboard-action-tile:hover {
                background: ${t.controlItemBgHover} !important;
            }
            .admin-material-shell.admin-material-shell .ant-table thead > tr > th {
                background: ${t.colorFillAlter};
                color: ${t.colorTextSecondary};
                font-weight: ${t.fontWeightStrong};
                border-bottom-width: ${t.lineWidth}px;
            }
            .admin-material-shell.admin-material-shell a:focus-visible {
                outline: ${t.lineWidthFocus}px ${t.lineType} ${t.colorPrimary};
                outline-offset: 2px;
            }
            @media (prefers-reduced-motion: reduce) {
                .admin-material-shell.admin-material-shell .dashboard-action-tile,
                .admin-material-shell.admin-material-shell .admin-dashboard-item {
                    animation: none !important;
                    transition: none !important;
                }
            }
            `}
            </style>
        </>
    );
};
export default DefaultGlobalStyle;

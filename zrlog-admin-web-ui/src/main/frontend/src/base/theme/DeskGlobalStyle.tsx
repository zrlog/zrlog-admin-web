import { theme as antdTheme } from "antd";
import { FunctionComponent } from "react";

const DeskGlobalStyle: FunctionComponent = () => {
    const { token } = antdTheme.useToken();

    return (
        <style>
            {`
body.light {
              background-color: ${token.colorBgLayout};
              background-image:
                linear-gradient(rgba(23, 32, 51, 0.035) 1px, transparent 1px),
                linear-gradient(90deg, rgba(23, 32, 51, 0.035) 1px, transparent 1px);
              background-size: 72px 72px;
            }
body.light .ant-app,
            body.light .ant-layout,
            body.light .ant-layout-content,
            body.light .ant-layout-footer {
              background: transparent;
            }
body.light .ant-layout-sider,
            body.light .ant-layout-header {
              background: ${token.colorBgContainer};
            }
body.light .admin-header-icon-entry {
              border-radius: ${token.borderRadiusSM}px;
            }
body.light .sidebar-shell {
              background:
                linear-gradient(180deg, rgba(255, 253, 248, 0.98) 0%, rgba(246, 240, 230, 0.98) 100%);
              border-right: ${token.lineWidth}px ${token.lineType} ${token.colorBorder};
              box-shadow: inset -1px 0 0 rgba(23, 32, 51, 0.04);
            }
body.light .activity-graph {
              scrollbar-color: ${token.colorBorder} transparent;
              scrollbar-width: thin;
            }
body.light .activity-graph::-webkit-scrollbar {
              height: 6px;
            }
body.light .activity-graph::-webkit-scrollbar-thumb {
              background: ${token.colorBorder};
              border-radius: ${token.borderRadiusSM}px;
            }
body.light .cm-editor,
            body.light .cm-scroller,
            body.light .cm-gutters {
              color: ${token.colorText};
            }
body.light .cm-gutters {
              background: ${token.colorBgContainer};
            }
body.light .cm-gutters,
            body.light .cm-activeLineGutter {
              color: ${token.colorTextTertiary};
              border-color: ${token.colorBorderSecondary};
            }
body.light .cm-activeLine,
            body.light .cm-activeLineGutter {
              background: ${token.colorFillSecondary} !important;
            }
body.light .cm-focused .cm-selectionBackground,
            body.light .cm-selectionBackground,
            body.light .cm-content ::selection {
              background: rgba(23, 32, 51, 0.16) !important;
            }
          `}
        </style>
    );
};

export default DeskGlobalStyle;

import { adminType } from "../../../base/admin-metrics";
import { createStyles } from "antd-style";

export const useAssistantSettingsStyles = createStyles(({ token, css }) => ({
    page: css`
        display: grid;
        gap: ${token.marginLG}px;
        min-width: 0;
    `,
    disclosures: css`
        &&,
        && > .ant-collapse-item,
        && > .ant-collapse-item > .ant-collapse-header {
            border-radius: 0;
        }
        .setting-item + &&,
        && > .ant-collapse-item + .ant-collapse-item {
            border-top: 1px solid ${token.colorBorderSecondary};
        }
        && > .ant-collapse-item > .ant-collapse-header {
            padding: 16px 0;
            align-items: center;
        }
        && .ant-collapse-title {
            min-width: 0;
        }
        && .ant-collapse-extra {
            order: 2;
            margin-inline-start: ${token.marginSM}px;
        }
        && .ant-collapse-expand-icon {
            padding-inline-end: 0;
        }
        && .ant-collapse-body {
            padding: 0;
        }
    `,
    externalFields: css`
        min-width: 0;
        border-top: 1px solid ${token.colorBorderSecondary};
    `,
    label: css`
        display: grid;
        gap: ${token.marginXXS}px;
        min-width: 0;
        overflow-wrap: anywhere;
    `,
    help: css`
        margin: 0;
        color: ${token.colorTextSecondary};
        font-size: ${adminType.note.fontSize}px;
        line-height: ${adminType.note.lineHeight};
        font-weight: normal;
    `,
    toggle: css`
        flex-shrink: 0;
    `,
    details: css`
        display: grid;
        gap: ${token.margin}px;
        min-width: 0;
    `,
    taskTitle: css`
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: ${token.marginXS}px;
        min-width: 0;
    `,
}));

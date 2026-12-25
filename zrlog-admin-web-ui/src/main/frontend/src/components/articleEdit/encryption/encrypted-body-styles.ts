import { createStyles } from "antd-style";

export const useEncryptedBodyStyles = createStyles(({ token, css }) => ({
    access: css`
        box-sizing: border-box;
        min-height: 260px;
        padding: ${token.paddingLG}px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex: 1 1 auto;
    `,
    form: css`
        width: 100%;
        max-width: 420px;
    `,
    heading: css`
        display: flex;
        align-items: center;
        gap: ${token.marginSM}px;
    `,
    editorSlot: css`
        flex: 1 1 0;
        min-height: 120px;
        overflow: auto;
        display: flex;
        flex-direction: column;
    `,
    meta: css`
        flex: none;
        display: flex;
        align-items: center;
        gap: ${token.marginSM}px;
        padding: ${token.paddingSM}px;
        flex-wrap: wrap;
    `,
    category: css`
        max-width: 124px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        padding: 0 ${token.paddingXS}px;
    `,
    frame: css`
        @container article-heading (max-width: 670px) {
            & .article-edit-controls {
                flex-wrap: wrap;
            }
            & .article-edit-actions {
                flex: 1 1 auto;
                flex-wrap: wrap;
                justify-content: flex-end;
            }
        }
    `,
    footer: css`
        padding: ${token.paddingXS}px;
    `,
}));

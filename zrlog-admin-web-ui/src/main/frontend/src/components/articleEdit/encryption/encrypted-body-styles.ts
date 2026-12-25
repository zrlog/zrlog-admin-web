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
    // The shared editor toolbar exposes semantic icons but v2.2.1 has
    // no per-tool disable API. Keep only local tools; the transport is also
    // independently disabled in ProtectedBodyEditor.
    localEditor: css`
        display: flex;
        flex-direction: column;
        height: 100%;
        min-height: 120px;
        & > div:has(> button [data-editor-icon^="preview"]) > :has(
            [data-editor-icon="image"], [data-editor-icon="video"],
            [data-editor-icon="attachment"], [data-editor-icon="copyHtml"]
        ) {
            display: none !important;
        }
        &[data-read-only="true"] > div:has(> button [data-editor-icon^="preview"]) > :not(:has([data-editor-icon^="preview"])) {
            display: none !important;
        }
    `,
    editorPanels: css`
        display: flex;
        flex: 1 1 0;
        min-height: 0;
        overflow: hidden;
        & > .cm-theme-light, & > .cm-theme-dark {
            flex: 1 1 0;
            min-width: 0;
            overflow: auto;
        }
        & > [data-encrypted-body="unlocked"] {
            flex: 1 1 0;
            min-width: 0;
            overflow: auto;
            border-inline-start: 1px solid ${token.colorBorderSecondary};
        }
        @container writing (max-width: 850px) {
            &:has(> [data-encrypted-body="unlocked"]) > :is(.cm-theme-light, .cm-theme-dark) {
                display: none;
            }
            & > [data-encrypted-body="unlocked"] {
                border-inline-start: none;
            }
        }
    `,
}));

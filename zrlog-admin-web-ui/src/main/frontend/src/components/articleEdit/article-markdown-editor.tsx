import { CSSProperties, ReactNode, useRef, useState } from "react";
import { useTheme } from "antd-style";
import Button from "antd/es/button";
import ChevronDownIcon from "@zrlog/ui/icons/chevron-down";
import type { ZrLogEditorProps } from "@zrlog/editor/core";
import { getRes } from "../../utils/constants";
import AdminEditor from "../editor/AdminEditor";
import "./article-markdown-editor.css";

// Keep the editor's own toolbar, selection menu, uploads and live preview mounted.
// Only the article page needs the compact layout and the disclosure control.
export function ArticleMarkdownLayout({children, showToolbar = true, fill = false}: {children: ReactNode; showToolbar?: boolean; fill?: boolean}) {
    const theme = useTheme();
    const toggle = useRef<HTMLButtonElement>(null);
    const [expanded, setExpanded] = useState(false);
    const { editorTools, preview } = getRes();
    const toggleLabel = expanded ? editorTools.collapse : editorTools.expand;

    return (
        <div
            className="article-markdown"
            data-expanded={expanded}
            style={
                {
                    ...(fill ? { flex: "1 1 0", minHeight: 120 } : {}),
                    "--writing-text": theme.colorText,
                    "--writing-muted": theme.colorTextSecondary,
                    "--writing-line": theme.colorBorderSecondary,
                    "--writing-soft": theme.colorBgLayout,
                    "--writing-accent": theme.colorPrimary,
                    "--writing-highlight": theme.colorPrimaryBg,
                    "--writing-radius": theme.borderRadius + "px",
                    "--writing-preview": JSON.stringify(preview),
                    "--writing-close": JSON.stringify(editorTools.closePreview),
                } as CSSProperties
            }
            onKeyDown={(event) => {
                if (expanded && event.key === "Escape") {
                    setExpanded(false);
                    toggle.current?.focus();
                }
            }}
            onClick={(event) => {
                if (!expanded || !(event.target instanceof Element)) return;
                const button = event.target.closest("button");
                if (button?.querySelector("[data-editor-icon]") || event.target.closest(".cm-content")) {
                    setExpanded(false);
                }
            }}
        >
            {showToolbar && <Button
                ref={toggle}
                type="text"
                className="article-markdown-expand"
                icon={<ChevronDownIcon />}
                aria-expanded={expanded}
                aria-label={toggleLabel}
                title={toggleLabel}
                onClick={() => setExpanded(!expanded)}
            />}
            {children}
        </div>
    );
}

export default function ArticleMarkdownEditor(props: ZrLogEditorProps) {
    return <ArticleMarkdownLayout><AdminEditor {...props}/></ArticleMarkdownLayout>;
}

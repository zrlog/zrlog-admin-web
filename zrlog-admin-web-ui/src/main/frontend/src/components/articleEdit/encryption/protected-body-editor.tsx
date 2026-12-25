import {useMemo} from "react";
import CodeMirror, {EditorView} from "@uiw/react-codemirror";
import {markdown} from "@codemirror/lang-markdown";
import {html} from "@codemirror/lang-html";
import {getAppState} from "../../../base/ConfigProviderApp";
import {useTheme} from "antd-style";
import type {CSSProperties} from "react";
import "../article-markdown-editor.css";

// The normal editor also uses CodeMirror. Keep that editing surface and styling,
// but omit its automatic HTML preview, network upload, link enrichment and AI integration.
export default function ProtectedBodyEditor({value, mode, disabled, onChange, label}: {
    value: string; mode?: string; disabled: boolean; onChange: (value: string) => void; label: string;
}) {
    const theme = useTheme();
    const extensions = useMemo(() => [
        mode === "markdown" ? markdown() : html(),
        EditorView.contentAttributes.of({"aria-label": label, spellcheck: "false", autocorrect: "off", autocomplete: "off"}),
        EditorView.lineWrapping,
    ], [mode, label]);
    return <div className="article-markdown" style={{
        "--writing-text": theme.colorText, "--writing-muted": theme.colorTextSecondary,
        "--writing-line": theme.colorBorderSecondary, "--writing-soft": theme.colorBgLayout,
        "--writing-accent": theme.colorPrimary, flex: "1 1 0", minHeight: 120,
    } as CSSProperties}>
        <CodeMirror value={value} height="100%" style={{height: "100%"}} theme={getAppState().dark ? "dark" : "light"}
            extensions={extensions} editable={!disabled} basicSetup={{searchKeymap: true}} onChange={onChange}/>
    </div>;
}

import {useMemo, useRef} from "react";
import CodeMirror, {EditorView} from "@uiw/react-codemirror";
import {markdown} from "@codemirror/lang-markdown";
import {html} from "@codemirror/lang-html";
import axios from "axios";
import EditorToolBar from "@zrlog/editor/core/editor/editor-tool-bar";
import {StyledEditor} from "@zrlog/editor/dist/editor/styles/styled-editor";
import {setEditorLang, Locale} from "@zrlog/editor/dist/editor/lang/editor-lang";
import {getAppState} from "../../../base/ConfigProviderApp";
import {getRes} from "../../../utils/constants";
import {AdminEditorIcons, insertTextAtCursor} from "../../editor/AdminEditor";
import {ArticleMarkdownLayout} from "../article-markdown-editor";
import SafeArticlePreview from "./safe-article-preview";
import {useEncryptedBodyStyles} from "./encrypted-body-styles";

// The package toolbar requires an upload config, but an encrypted article must
// never send plaintext or an attachment. It has no per-tool disable API yet.
const noUpload = {
    axiosInstance: axios.create({adapter: async () => { throw new Error("Encrypted article upload unavailable"); }}),
    buildUploadUrl: () => { throw new Error("Encrypted article upload unavailable"); },
    formName: "file",
};

export default function ProtectedBodyEditor({value, mode, disabled, viewOnly, onChange, label, preview, previewHtml, onPreview}: {
    value: string; mode?: string; disabled: boolean; viewOnly?: boolean; onChange: (value: string) => void; label: string;
    preview: boolean; previewHtml: string; onPreview: () => void;
}) {
    const {styles, cx} = useEncryptedBodyStyles();
    const app = getAppState();
    const view = useRef<EditorView>();
    const extensions = useMemo(() => [
        mode === "markdown" ? markdown() : html(),
        EditorView.contentAttributes.of({"aria-label": label, spellcheck: "false", autocorrect: "off", autocomplete: "off"}),
        EditorView.lineWrapping,
    ], [mode, label]);
    // Reuse the package's formatting toolbar and the admin's layout and icons.
    // Do not mount the normal editor's paste/upload/AI or unfiltered preview.
    const showToolbar = mode === "markdown" && !viewOnly;
    setEditorLang(app.lang as Locale);
    return <ArticleMarkdownLayout showToolbar={showToolbar} fill>
        <StyledEditor dark={app.dark} mainColor={app.colorPrimary} style={{height: "100%"}}>
        <div className={cx(app.dark ? "editor-dark" : "editor-light", styles.localEditor)} data-read-only={disabled}>
            {showToolbar && <AdminEditorIcons>
                <EditorToolBar dark={app.dark} uploadConfig={noUpload} preview={preview}
                    onEditorModeChange={onPreview}
                    onChange={(text, cursor) => {if (!disabled && view.current) insertTextAtCursor(text, cursor, view.current);}}/>
            </AdminEditorIcons>}
            <div className={styles.editorPanels}>
                {!viewOnly && <CodeMirror value={value} height="100%" style={{height: "100%"}} theme={app.dark ? "dark" : "light"}
                    placeholder={getRes().articleEdit.editor.placeholder}
                    onCreateEditor={editor => {view.current = editor;}}
                    extensions={extensions} editable={!disabled} basicSetup={{searchKeymap: true}} onChange={onChange}/>}
                {preview && <SafeArticlePreview html={previewHtml}/>}
            </div>
        </div>
        </StyledEditor>
    </ArticleMarkdownLayout>;
}

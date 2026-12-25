import {useEffect, useRef, useState} from "react";
import {Alert, Button, Card, Input, Select, Space} from "antd";
import {markdownToHtml} from "@zrlog/editor/dist/editor/utils/marked-utils";
import {useAxiosBaseInstance} from "../../../base/AppBase";
import {createUri, getRealRouteUrl, getRes, updateUri} from "../../../utils/constants";
import {getCachedData, putCache} from "../../../utils/cache";
import {purgeArticleDraftsForEncryption} from "../../../utils/article-draft-storage";
import {useLocation, useNavigate} from "react-router-dom";
import {hasAction} from "../../../utils/account-access";
import type {ArticleEditProps, ArticleEntry} from "../index.types";
import {ArticleSession, createArticleSession, encryptedArticle, openArticleBodies, sealArticle, unlockArticle} from "./article-crypto";


// A preview must not send URLs, embedded scripts, images or secret-bearing attributes to a host.
// Parse in an inert template, then rebuild only formatting elements and text with no attributes.
function safePreview(html: string) {
    const template = document.createElement("template");
    template.innerHTML = html;
    const output = document.createElement("div");
    const allowed = new Set(["P", "DIV", "SPAN", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI",
        "PRE", "CODE", "BLOCKQUOTE", "STRONG", "EM", "B", "I", "BR", "HR", "TABLE", "THEAD", "TBODY",
        "TR", "TH", "TD", "DEL", "INS", "SUP", "SUB"]);
    const copy = (node: Node, parent: Node) => {
        if (node.nodeType === Node.TEXT_NODE) {
            parent.appendChild(document.createTextNode(node.textContent || ""));
            return;
        }
        if (!(node instanceof Element)) return;
        if (["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "META", "LINK", "BASE", "SVG", "MATH", "TEMPLATE"].includes(node.tagName)) return;
        const target = allowed.has(node.tagName) ? document.createElement(node.tagName.toLowerCase()) : parent;
        if (target !== parent) parent.appendChild(target);
        node.childNodes.forEach(child => copy(child, target));
    };
    template.content.childNodes.forEach(node => copy(node, output));
    return output.innerHTML;
}

// Conversion can purge the old article's drafts and cached editor responses on this browser only.
function clearPreviousCopies(id: number) {
    const cacheKey = "local-article-cache-" + id;
    purgeArticleDraftsForEncryption(cacheKey);
    const record = getCachedData();
    for (const key of Object.keys(record)) {
        if (key === cacheKey || key === cacheKey + "-meta" ||
            (key.startsWith("/article-edit") && String(record[key]?.article?.logId) === String(id))) delete record[key];
    }
    putCache(record);
}

type Props = ArticleEditProps & {cancelNew: () => void};
type Version = {version: number; current: boolean; title: string};

export default function EncryptedEditor({data, offline, updateCache, cancelNew}: Props) {
    const res = getRes().articleEdit.encryption;
    const api = useAxiosBaseInstance();
    const navigate = useNavigate();
    const location = useLocation();
    const previewIntent = new URLSearchParams(location.search).get("previewMode") === "true";
    const [stored, setStored] = useState(data.article);
    const [session, setSession] = useState<ArticleSession>();
    const [article, setArticle] = useState<ArticleEntry>();
    const [password, setPassword] = useState("");
    const [confirm, setConfirm] = useState("");
    const [busy, setBusy] = useState(false);
    const [dirty, setDirty] = useState(false);
    const [renderMarkdown, setRenderMarkdown] = useState(false);
    const [error, setError] = useState("");
    const [preview, setPreview] = useState(false);
    const [previewHtml, setPreviewHtml] = useState("");
    const [versions, setVersions] = useState<Version[]>([]);
    const [versionChoice, setVersionChoice] = useState<number>();
    const [created, setCreated] = useState(encryptedArticle(data.article));
    const canEdit = hasAction(stored.logId ? "article.update" : "article.create");
    const active = useRef(true);
    const pending = useRef(false);
    useEffect(() => {
        active.current = true;
        return () => {active.current = false;};
    }, []);

    const lock = () => {
        if (pending.current) return;
        if (dirty && !window.confirm(res.discardUnsaved)) return;
        setSession(undefined);
        setArticle(undefined);
        setPreviewHtml("");
        setPreview(false);
        setDirty(false);
        setRenderMarkdown(false);
        setPassword("");
        setConfirm("");
        setError("");
    };

    useEffect(() => {
        if (!session || dirty || busy) return;
        const timer = window.setTimeout(lock, 15 * 60 * 1000);
        return () => window.clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [session, dirty, busy, preview, article]);

    useEffect(() => {
        if (!dirty) return;
        const beforeUnload = (event: BeforeUnloadEvent) => {event.preventDefault(); event.returnValue = "";};
        window.addEventListener("beforeunload", beforeUnload);
        return () => window.removeEventListener("beforeunload", beforeUnload);
    }, [dirty]);

    const run = async (operation: () => Promise<void>) => {
        if (pending.current) return;
        pending.current = true;
        setBusy(true);
        setError("");
        try {
            await operation();
        } catch {
            if (active.current) setError(res.operationFailed);
        } finally {
            pending.current = false;
            if (active.current) setBusy(false);
        }
    };

    const unlock = () => run(async () => {
        let next: ArticleSession;
        let bodies: {content: string; markdown: string};
        if (created) {
            try {
                next = await unlockArticle(stored.encryption || "", password);
                bodies = await openArticleBodies(next, stored);
            } catch {
                setPassword("");
                setError(res.wrongPassword);
                return;
            }
        } else {
            if (password.length < 10 || password !== confirm) {
                setError(res.passwordMismatch);
                return;
            }
            next = await createArticleSession(password);
            bodies = {content: stored.content || "", markdown: stored.markdown || ""};
        }
        if (!active.current) return;
        setSession(next);
        setArticle({
            ...stored, ...bodies, title: stored.title || "", version: stored.version ?? -1, editorType: stored.editorType || "markdown",
            typeId: stored.typeId || data.types?.[0]?.id, privacy: true,
            rubbish: false, canComment: false, recommended: false, digest: "", thumbnail: "",
        });
        setPassword("");
        setConfirm("");
        if (created && (previewIntent || !canEdit)) {
            setPreviewHtml(safePreview(bodies.content));
            setPreview(true);
        }
    });

    const change = (patch: Partial<ArticleEntry>) => {
        setArticle(value => value ? {...value, ...patch} : undefined);
        setDirty(true);
        if (patch.markdown !== undefined || patch.editorType === "markdown") setRenderMarkdown(true);
        setError("");
        setPreviewHtml("");
        setPreview(false);
    };

    const renderBody = async (value: ArticleEntry) => value.editorType === "markdown" && (renderMarkdown || !value.content)
        ? markdownToHtml(value.markdown || "", {linkPreview: false})
        : value.content || "";

    const save = () => run(async () => {
        if (!session || !article || offline || !canEdit || !article.title.trim() || !article.typeId) return;
        const next = {...article, content: await renderBody(article)};
        const payload = await sealArticle(session, next);
        const creating = !article.logId;
        const converting = !created && Boolean(article.logId);
        const response = (await api.post(creating ? createUri : updateUri, payload)).data;
        if (response.error || !response.data?.article) throw new Error("save");
        const saved: ArticleEntry = response.data.article;
        if (!encryptedArticle(saved) || saved.encryption !== session.metadata || !saved.logId) throw new Error("save");
        let cleanupFailed = false;
        if (converting) {
            try { clearPreviousCopies(saved.logId); } catch { cleanupFailed = true; }
        }
        if (!active.current) return;
        setStored(saved);
        setCreated(true);
        setArticle({...next, logId: saved.logId, version: saved.version});
        setDirty(false);
        setRenderMarkdown(false);
        if (cleanupFailed) setError(res.cleanupFailed);
        updateCache?.(response.data, "/article-edit?id=" + saved.logId);
        if (creating) navigate(getRealRouteUrl("/article-edit?id=" + saved.logId), {replace: true});
    });

    useEffect(() => {
        if (!created || !article?.logId || !dirty || !session || busy || offline || error) return;
        const interval = Math.max(5, data.articleEditAutoSaveInterval || 5) * 1000;
        const timer = window.setTimeout(save, interval);
        return () => window.clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [created, article, dirty, session, busy, offline, error, data.articleEditAutoSaveInterval]);

    const showPreview = () => run(async () => {
        if (!article) return;
        const html = safePreview(await renderBody(article));
        if (active.current) {
            setPreviewHtml(html);
            setPreview(true);
        }
    });

    const listVersions = () => run(async () => {
        if (!stored.logId) return;
        const response = (await api.get("/api/admin/article-version", {params: {id: stored.logId}})).data;
        if (response.error) throw new Error("versions");
        setVersions(response.data || []);
    });

    const restore = () => run(async () => {
        if (!session || !article || versionChoice === undefined || !stored.logId) return;
        const response = (await api.get("/api/admin/article-version/compare", {params: {
            id: stored.logId, fromVersion: versionChoice, toVersion: stored.version,
        }})).data;
        if (response.error || !response.data?.fromArticle) throw new Error("version");
        const older = response.data.fromArticle as ArticleEntry;
        const bodies = await openArticleBodies(session, older);
        if (!active.current) return;
        setArticle({...older, ...bodies, logId: stored.logId, version: stored.version, privacy: true, rubbish: false});
        setDirty(true);
        setRenderMarkdown(false);
        setPreview(false);
    });

    const title = res.title;
    return <Card title={title}>
        {!crypto?.subtle && <Alert type="error" message={res.secureContext} />}
        {error && <Alert type="error" showIcon message={error}/>}
        {!session || !article ? <Space direction="vertical" style={{width: "100%"}}>
            <Alert type="info" showIcon message={created ? res.unlockPrompt : res.setPrompt}
                description={res.passwordHint}/>
            {!created && stored.logId && <Alert type="warning" message={res.convertWarning}/>}
            <Input.Password aria-label={res.password} autoComplete="off" value={password} disabled={busy} onChange={e => setPassword(e.target.value)} onPressEnter={unlock}/>
            {!created && <Input.Password aria-label={res.confirmPassword} autoComplete="off" value={confirm} disabled={busy} onChange={e => setConfirm(e.target.value)} onPressEnter={unlock}/>}
            <Space>
                <Button type="primary" disabled={!crypto?.subtle || busy} loading={busy} onClick={unlock}>{created ? res.unlock : res.setPassword}</Button>
                {!created && <Button disabled={busy} onClick={cancelNew}>{getRes().common.cancel}</Button>}
            </Space>
        </Space> : <Space direction="vertical" style={{width: "100%"}}>
            <Alert type="success" message={res.unlocked}/>
            <label>{res.titleLabel}<Input value={article.title} disabled={busy || !canEdit} onChange={e => change({title: e.target.value})}/></label>
            <label>{res.category} <Select style={{minWidth: 160}} value={article.typeId} disabled={busy || !canEdit} options={(data.types || []).map(type => ({label: type.typeName, value: type.id}))} onChange={value => change({typeId: value})}/></label>
            <label>{res.tags}<Input value={article.keywords} disabled={busy || !canEdit} onChange={e => change({keywords: e.target.value})}/></label>
            <label>{res.editor} <Select style={{minWidth: 160}} value={article.editorType} disabled={busy || !canEdit} options={[{value: "markdown", label: "Markdown"}, {value: "html", label: "HTML"}, ...(article.editorType && !["markdown", "html"].includes(article.editorType) ? [{value: article.editorType, label: article.editorType}] : [])]} onChange={value => change({editorType: value})}/></label>
            {preview ? <div style={{whiteSpace: "pre-wrap"}} dangerouslySetInnerHTML={{__html: previewHtml}}/> : <Input.TextArea rows={18} spellCheck={false} autoComplete="off" aria-label={res.body} disabled={busy || !canEdit} value={article.editorType === "markdown" ? article.markdown : article.content} onChange={e => change(article.editorType === "markdown" ? {markdown: e.target.value} : {content: e.target.value})}/>}
            <Space wrap>
                <Button type="primary" disabled={!canEdit || offline || busy || !article.title.trim() || !article.typeId} loading={busy} onClick={save}>{res.save}</Button>
                <Button disabled={busy || (preview && !canEdit)} onClick={preview ? () => {setPreview(false); setPreviewHtml("");} : showPreview}>{preview ? res.edit : res.preview}</Button>
                <Button disabled={busy} onClick={lock}>{res.lock}</Button>
                {created && <Button disabled={busy || offline} onClick={listVersions}>{res.versions}</Button>}
            </Space>
            {versions.length > 0 && <Space>
                <Select placeholder={res.selectVersion} value={versionChoice} options={versions.filter(v => !v.current).map(v => ({value: v.version, label: "v" + v.version}))} onChange={setVersionChoice}/>
                <Button disabled={busy || !canEdit || versionChoice === undefined} onClick={restore}>{res.restore}</Button>
            </Space>}
        </Space>}
    </Card>;
}

import {useEffect, useRef, useState} from "react";
import {useTheme} from "antd-style";
import type {CSSProperties} from "react";
import {Alert, Button, Divider, Empty, Input, Select, Typography} from "antd";
import {useUiApp} from "@zrlog/ui/feedback";
import {getErrorMessage, getResponseMessage, ApiResponseError} from "../../../utils/error-message";
import Tag from "@zrlog/ui/antd/Tag";
import LockIcon from "@zrlog/ui/icons/lock";
import SaveIcon from "@zrlog/ui/icons/save";
import EyeIcon from "@zrlog/ui/icons/eye";
import FullscreenExitIcon from "@zrlog/ui/icons/fullscreen-exit";
import Tags from "../../../common/Tags";
import {ArticleEditFrame, ArticleEditHeading} from "../article-edit-frame";
import EncryptedBodyPassword, {UnlockedBodies} from "./encrypted-body-password";
import SafeArticlePreview from "./safe-article-preview";
import ProtectedBodyEditor from "./protected-body-editor";
import {markdownToHtml} from "@zrlog/editor/dist/editor/utils/marked-utils";
import {useAxiosBaseInstance} from "../../../base/AppBase";
import {createUri, getRealRouteUrl, getRes, updateUri} from "../../../utils/constants";
import {getCachedData, putCache} from "../../../utils/cache";
import {purgeArticleDraftsForEncryption} from "../../../utils/article-draft-storage";
import {removeLocalArticleCache} from "../../../utils/article-cache";
import {useLocation, useNavigate} from "react-router-dom";
import {hasAction} from "../../../utils/account-access";
import type {ArticleEditProps, ArticleEntry} from "../index.types";
import {ArticleSession, encryptedArticle, openArticleBodies, sealArticle, SEALED_PREFIX} from "./article-crypto";


// Conversion can purge the old article's drafts and cached editor responses on this browser only.
function clearPreviousCopies(id: number) {
    const cacheKey = "local-article-cache-" + id;
    purgeArticleDraftsForEncryption(cacheKey);
    const record = getCachedData();
    for (const key of Object.keys(record)) {
        const entry = record[key];
        if (key === cacheKey || key === cacheKey + "-meta" ||
            (key.startsWith("/article-edit") && String(entry?.article?.logId) === String(id)) ||
            (key.startsWith("/article") && Array.isArray(entry?.rows) && entry.rows.some((row: {id?: number}) => String(row.id) === String(id)))) delete record[key];
    }
    putCache(record);
}

type Props = ArticleEditProps & {cancelNew: () => void};
type Version = {version: number; current: boolean; title: string};

export default function EncryptedEditor({data, offline, updateCache, cancelNew, fullScreen, onExitFullScreen}: Props) {
    const res = getRes().articleEdit.encryption;
    const theme = useTheme();
    const api = useAxiosBaseInstance();
    const {modal} = useUiApp();
    const [showVersions, setShowVersions] = useState(false);
    const navigate = useNavigate();
    const location = useLocation();
    const previewIntent = new URLSearchParams(location.search).get("previewMode") === "true";
    const [stored, setStored] = useState(data.article);
    const [session, setSession] = useState<ArticleSession>();
    const [article, setArticle] = useState<ArticleEntry>();
    const [busy, setBusy] = useState(false);
    const [saving, setSaving] = useState(false);
    const [confirmLockOpen, setConfirmLockOpen] = useState(false);
    const [dirty, setDirty] = useState(false);
    const [renderMarkdown, setRenderMarkdown] = useState(false);
    const [error, setError] = useState("");
    const [preview, setPreview] = useState(false);
    const [previewHtml, setPreviewHtml] = useState("");
    const [previewOnUnlock, setPreviewOnUnlock] = useState(previewIntent);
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
        if (dirty) {
            setConfirmLockOpen(true);
            modal.confirm({
                title: res.lock, content: res.discardUnsaved, okText: res.lock,
                cancelText: getRes().common.cancel,
                onOk: () => {if (!pending.current) clearUnlocked();},
                afterClose: () => setConfirmLockOpen(false),
            });
            return;
        }
        clearUnlocked();
    };

    const clearUnlocked = () => {
        setSession(undefined);
        setArticle(undefined);
        setPreviewHtml("");
        setPreview(false);
        setDirty(false);
        setRenderMarkdown(false);
        setError("");
    };

    useEffect(() => {
        if (!session || dirty || busy) return;
        const timer = window.setTimeout(lock, 15 * 60 * 1000);
        return () => window.clearTimeout(timer);
    }, [session, dirty, busy, preview, article]);

    useEffect(() => {
        if (!dirty) return;
        const beforeUnload = (event: BeforeUnloadEvent) => {event.preventDefault(); event.returnValue = "";};
        window.addEventListener("beforeunload", beforeUnload);
        return () => window.removeEventListener("beforeunload", beforeUnload);
    }, [dirty]);

    const run = async (operation: () => Promise<void>, isSave = false) => {
        if (pending.current) return;
        pending.current = true;
        setBusy(true);
        setSaving(isSave);
        setError("");
        try {
            await operation();
        } catch (failure) {
            if (active.current) setError(failure instanceof ApiResponseError ? failure.message : getErrorMessage(failure, res.operationFailed));
        } finally {
            pending.current = false;
            if (active.current) {setBusy(false); setSaving(false);}
        }
    };

    const unlock = (next: ArticleSession, bodies: UnlockedBodies) => {
        if (!active.current) return;
        setSession(next);
        setArticle({
            ...stored, ...bodies, title: stored.title || "", version: stored.version ?? -1,
            editorType: stored.editorType || "markdown", typeId: stored.typeId || data.types?.[0]?.id,
            privacy: true, rubbish: false, canComment: false, recommended: false, digest: "", thumbnail: "",
        });
        if (!created && !stored.logId && (stored.editorType || "markdown") === "markdown") setRenderMarkdown(true);
        if (created && (previewOnUnlock || !canEdit)) {
            setPreviewHtml(bodies.content);
            setPreview(true);
        }
    };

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
        const response = (await api.post(creating ? createUri : updateUri, payload, {showError: false} as any)).data;
        if (response.error || !response.data?.article) throw new ApiResponseError(getResponseMessage(response) || getRes().error.requestFailed);
        const saved: ArticleEntry = response.data.article;
        if (!saved.content?.startsWith(SEALED_PREFIX) || !saved.markdown?.startsWith(SEALED_PREFIX) || saved.encryption !== session.metadata || !saved.logId) throw new Error("save");
        let cleanupFailed = false;
        if (converting || creating) {
            try {
                if (converting) clearPreviousCopies(saved.logId);
                if (creating) removeLocalArticleCache();
            } catch { cleanupFailed = true; }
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
    }, true);

    useEffect(() => {
        if (!created || !article?.logId || !dirty || !session || busy || offline || error || confirmLockOpen) return;
        const interval = Math.max(5, data.articleEditAutoSaveInterval || 5) * 1000;
        const timer = window.setTimeout(save, interval);
        return () => window.clearTimeout(timer);
    }, [created, article, dirty, session, busy, offline, error, confirmLockOpen, data.articleEditAutoSaveInterval]);

    const showPreview = () => run(async () => {
        if (!article) return;
        const html = await renderBody(article);
        if (active.current) {
            setPreviewHtml(html);
            setPreview(true);
        }
    });

    const listVersions = () => run(async () => {
        if (!stored.logId) return;
        const response = (await api.get("/api/admin/article-version", {params: {id: stored.logId}, showError: false} as any)).data;
        if (response.error) throw new ApiResponseError(getResponseMessage(response) || getRes().error.requestFailed);
        setShowVersions(true);
        setVersions(response.data || []);
    });

    const restore = () => run(async () => {
        if (!session || !article || versionChoice === undefined || !stored.logId) return;
        const response = (await api.get("/api/admin/article-version/compare", {params: {
            id: stored.logId, fromVersion: versionChoice, toVersion: stored.version,
        }, showError: false} as any)).data;
        if (response.error || !response.data?.fromArticle) throw new ApiResponseError(getResponseMessage(response) || getRes().error.requestFailed);
        const older = response.data.fromArticle as ArticleEntry;
        const bodies = await openArticleBodies(session, older);
        if (!active.current) return;
        setArticle({...older, ...bodies, logId: stored.logId, version: stored.version, privacy: true, rubbish: false});
        setDirty(true);
        setRenderMarkdown(false);
        setPreview(false);
    });

    // The title, category, tags, status, and history affordance remain visible when locked.
    // Writes still require the unlocked signing key, so metadata is read-only until unlock.
    const metadata = article || stored;
    const unlocked = Boolean(session && article);
    const readOnly = !unlocked || busy || !canEdit;
    const saveDisabled = readOnly || offline || !metadata.title?.trim() || !metadata.typeId;
    const togglePreview = () => {
        if (!unlocked) {setPreviewOnUnlock(true); return;}
        if (preview) {setPreview(false); setPreviewHtml("");}
        else void showPreview();
    };
    return <ArticleEditFrame fullScreen={fullScreen} className="encrypted-article-frame">
        <ArticleEditHeading
            title={<label><span className="article-edit-title-label">{getRes().title}</span>
                <Input variant="borderless" size="large" maxLength={100} aria-label={getRes().title}
                    placeholder={getRes().articleEdit.inputTitle} value={metadata.title || ""} readOnly={readOnly}
                    onChange={e => change({title: e.target.value})}/></label>}
            status={<Tag variant="filled" title={res.title} icon={<LockIcon/>}>{unlocked ? res.unlockedStatus : res.lockedStatus}</Tag>}
            category={readOnly ? <Typography.Text aria-label={getRes().articleEdit.selectCategory} className="encrypted-body-category">
                {(data.types || []).find(type => type.id === metadata.typeId)?.typeName || getRes().articleEdit.selectCategory}
                </Typography.Text> : <Select className="article-edit-category" aria-label={getRes().articleEdit.selectCategory} variant="borderless" size="large"
                value={metadata.typeId} placeholder={getRes().articleEdit.selectCategory}
                options={(data.types || []).map(type => ({label: type.typeName, value: type.id}))} onChange={value => change({typeId: value})}/>}
            actions={<>
                {created && <Button type="text" disabled={busy || offline} onClick={() => showVersions ? setShowVersions(false) : void listVersions()} aria-expanded={showVersions}>{getRes().articleEdit.version.label}</Button>}
                <Button type="text" disabled={busy || (!unlocked && !created) || (preview && !canEdit)} onClick={togglePreview}
                    icon={<EyeIcon/>}>{preview ? getRes().edit : getRes().preview}</Button>
                {unlocked && <Button type="text" disabled={busy} onClick={lock} icon={<LockIcon/>}>{res.lock}</Button>}
                {fullScreen && <Button type="text" aria-label={getRes().fullscreen.exit}
                    title={getRes().fullscreen.exit} icon={<FullscreenExitIcon/>} onClick={onExitFullScreen}/>}
                <Button type="primary" disabled={saveDisabled} loading={saving} onClick={save} icon={<SaveIcon/>}>{getRes().common.save}</Button>
            </>}
        />
        <div className="encrypted-body-meta" style={{"--encrypted-body-padding": theme.paddingSM + "px", "--encrypted-body-gap": theme.marginSM + "px"} as CSSProperties}>
            <Typography.Text type="secondary">{getRes().article.previewSnapshot.keywords}</Typography.Text>
            {readOnly ? <Tags keywords={metadata.keywords || ""} closeable={false}/> : <Input size="small" style={{width: 240, maxWidth: "100%"}}
                aria-label={getRes().article.previewSnapshot.keywords} value={metadata.keywords || ""} onChange={e => change({keywords: e.target.value})}/>}
        </div>
        <Divider style={{margin: 0, flex: "none"}}/>
        {showVersions && <div className="encrypted-body-meta" style={{"--encrypted-body-padding": theme.paddingSM + "px", "--encrypted-body-gap": theme.marginSM + "px"} as CSSProperties}>
            {versions.some(v => !v.current) ? <>
            <Select aria-label={res.selectVersion} placeholder={res.selectVersion} value={versionChoice} options={versions.filter(v => !v.current).map(v => ({value: v.version, label: "v" + v.version}))} onChange={setVersionChoice}/>
            <Button disabled={readOnly || versionChoice === undefined} onClick={restore}>{res.restore}</Button>
            </> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={getRes().articleEdit.version.empty}/>}
        </div>}
        {error && <Alert type="error" showIcon message={error}/>}
        <div className="encrypted-body-editor-slot">
            {!session || !article ? <EncryptedBodyPassword article={stored} setup={!created} onReady={unlock} onCancel={cancelNew}/>
                : preview ? <SafeArticlePreview html={previewHtml}/>
                    : <ProtectedBodyEditor key={article.editorType || "markdown"} mode={article.editorType || "markdown"} label={getRes().articleEdit.version.fields.markdown}
                        value={(article.editorType === "markdown" ? article.markdown : article.content) || ""} disabled={readOnly}
                        onChange={value => change(article.editorType === "markdown" ? {markdown: value} : {content: value})}/>}
        </div>
        {saving && <div className="article-editor-footer" style={{padding: theme.paddingXS}}><Typography.Text type="secondary">
            {getRes().articleEdit.saving}
        </Typography.Text></div>}
    </ArticleEditFrame>;
}

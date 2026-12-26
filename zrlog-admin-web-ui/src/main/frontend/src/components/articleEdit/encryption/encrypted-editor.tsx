import {useCallback, useEffect, useRef, useState} from "react";
import {Alert, Divider, InputRef} from "antd";
import {useUiApp} from "@zrlog/ui/feedback";
import {getErrorMessage, getResponseMessage, ApiResponseError} from "../../../utils/error-message";
import Tag from "@zrlog/ui/antd/Tag";
import LockIcon from "@zrlog/ui/icons/lock";
import EyeIcon from "@zrlog/ui/icons/eye";
import FullscreenExitIcon from "@zrlog/ui/icons/fullscreen-exit";
import HistoryIcon from "@zrlog/ui/icons/history";
import {ArticleEditFrame} from "../article-edit-frame";
import {replaceCreatedArticleRoute} from "../created-article-route";
import {ArticleEditHeaderLayout} from "../article-edit-header";
import ArticleEditSettingButton from "../article-edit-setting-button";
import ArticleEditActionBar from "../article-edit-action-bar";
import {ArticleEditMoreMenu} from "../article-edit-more-actions";
import ArticleEditorFooter from "../article-editor-footer";
import ArticleVersionDrawer from "../article-version-drawer";
import EncryptedBodyPassword, {UnlockedBodies} from "./encrypted-body-password";
import ProtectedBodyEditor from "./protected-body-editor";
import { useEncryptedBodyStyles } from "./encrypted-body-styles";
import {markdownToHtml} from "@zrlog/editor/dist/editor/utils/marked-utils";
import {useAxiosBaseInstance} from "../../../base/AppBase";
import {createUri, getRealRouteUrl, getRes, updateUri} from "../../../utils/constants";
import {getCachedData, putCache} from "../../../utils/cache";
import {purgeArticleDraftsForEncryption} from "../../../utils/article-draft-storage";
import {removeLocalArticleCache} from "../../../utils/article-cache";
import {disableExitTips} from "../../../utils/helpers";
import {useLocation, useNavigate} from "react-router-dom";
import {hasAction} from "../../../utils/account-access";
import type {ArticleEditProps, ArticleEntry, ArticleChangeableValue} from "../index.types";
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

export default function EncryptedEditor({data, offline, updateCache, cancelNew, fullScreen, onExitFullScreen}: Props) {
    const res = getRes().articleEdit.encryption;
    const { styles } = useEncryptedBodyStyles();
    const api = useAxiosBaseInstance();
    const {modal, message} = useUiApp();
    const [showVersions, setShowVersions] = useState(false);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [inputRevision, setInputRevision] = useState(0);
    const cardRef = useRef<HTMLDivElement>(null);
    const titleRef = useRef<InputRef>(null);
    const aliasRef = useRef<InputRef>(null);
    const digestRef = useRef<InputRef>(null);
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
        setShowVersions(false);
        setSettingsOpen(false);
        setInputRevision(value => value + 1);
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
        const opened: ArticleEntry = {
            ...stored, ...bodies, title: stored.title || "", version: stored.version ?? -1,
            editorType: stored.editorType || "markdown", typeId: stored.typeId || data.types?.[0]?.id,
            privacy: true, rubbish: false, canComment: false, recommended: false, digest: "", thumbnail: "",
        };
        setSession(next);
        setArticle(opened);
        if (!created) {
            // Setting and confirming the password is the explicit first-save action.
            setRenderMarkdown(opened.editorType === "markdown");
            setDirty(true);
            void saveArticle(next, opened, true);
        }
        if (created && (previewOnUnlock || !canEdit)) {
            setPreviewHtml(bodies.content);
            setPreview(true);
        }
    };

    const change = (patch: Partial<ArticleEntry>) => {
        if (pending.current || !session || !canEdit) return;
        setArticle(value => value ? {...value, ...patch} : undefined);
        setDirty(true);
        if (patch.markdown !== undefined || patch.editorType === "markdown") setRenderMarkdown(true);
        setError("");
    };

    const renderBody = async (value: ArticleEntry, regenerate = renderMarkdown) => value.editorType === "markdown" && (regenerate || !value.content)
        ? markdownToHtml(value.markdown || "", {linkPreview: false})
        : value.content || "";

    useEffect(() => {
        if (!preview || !session || !article) return;
        let active = true;
        void renderBody(article).then(html => {
            if (active) setPreviewHtml(html);
        }).catch(() => { if (active) setError(res.operationFailed); });
        return () => {active = false;};
    }, [preview, session, article, renderMarkdown]);

    const saveArticle = (key: ArticleSession, value: ArticleEntry, regenerate = renderMarkdown) => {
        if (offline || !canEdit || !value.title.trim() || !value.typeId) return;
        return run(async () => {
            const next = {...value, content: await renderBody(value, regenerate)};
            const payload = await sealArticle(key, next);
            const creating = !value.logId;
            const converting = !created && Boolean(value.logId);
            const response = (await api.post(creating ? createUri : updateUri, payload, {showError: false} as any)).data;
            if (response.error || !response.data?.article) throw new ApiResponseError(getResponseMessage(response) || getRes().error.requestFailed);
            const saved: ArticleEntry = response.data.article;
            if (!saved.content?.startsWith(SEALED_PREFIX) || !saved.markdown?.startsWith(SEALED_PREFIX) || saved.encryption !== key.metadata || !saved.logId) throw new Error("save");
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
            if (converting || creating) {
                disableExitTips();
                const savedMessage = getResponseMessage(response);
                if (savedMessage) void message.success(savedMessage);
            }
            if (cleanupFailed) setError(res.cleanupFailed);
            updateCache?.(response.data, "/article-edit?id=" + saved.logId);
            if (creating) replaceCreatedArticleRoute(navigate, location, getRealRouteUrl("/article-edit?id=" + saved.logId));
        }, true);
    };

    const save = () => {
        if (session && article) return saveArticle(session, article);
    };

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

    const restore = (versionChoice: number) => run(async () => {
        if (!session || !article || !stored.logId) return;
        const response = (await api.get("/api/admin/article-version/compare", {params: {
            id: stored.logId, fromVersion: versionChoice, toVersion: stored.version,
        }, showError: false} as any)).data;
        if (response.error || !response.data?.fromArticle) throw new ApiResponseError(getResponseMessage(response) || getRes().error.requestFailed);
        const older = response.data.fromArticle as ArticleEntry;
        const bodies = await openArticleBodies(session, older);
        if (!active.current) return;
        setArticle({...older, ...bodies, logId: stored.logId, version: stored.version, privacy: true, rubbish: false});
        setInputRevision(value => value + 1);
        setDirty(true);
        setRenderMarkdown(false);
        setPreview(false);
    });

    // The common layout receives metadata only, never the decrypted body.
    const metadata = article || stored;
    const unlocked = Boolean(session && article);
    const readOnly = !unlocked || busy || !canEdit;
    const saveDisabled = readOnly || offline || !metadata.title?.trim() || !metadata.typeId;
    const metadataOnly: ArticleEntry = {
        ...metadata, markdown: undefined, content: undefined, privacy: true,
        digest: "", thumbnail: "", arrange_plugin: "", recommended: false, canComment: false,
        rubbish: false,
    };
    const changeMetadata = (patch: ArticleChangeableValue) => {
        // The shared settings drawer only has title, category, alias and tags
        // enabled. Project precisely those fields, even if a caller changes.
        if (readOnly) return;
        if ("title" in patch) change({title: patch.title});
        if ("typeId" in patch) change({typeId: patch.typeId});
        if ("alias" in patch) change({alias: patch.alias});
        if ("keywords" in patch) change({keywords: patch.keywords});
    };
    const togglePreview = async () => {
        if (!unlocked) {setPreviewOnUnlock(true); return;}
        if (preview) {setPreview(false); setPreviewHtml("");}
        else await showPreview();
    };
    const decodeCompare = useCallback(async (result: {fromVersion: number; toVersion: number; changedFields: string[];
        fromArticle: Record<string, any>; toArticle: Record<string, any>}) => {
        if (!session) throw new Error("locked");
        const from = await openArticleBodies(session, result.fromArticle as ArticleEntry);
        const to = await openArticleBodies(session, result.toArticle as ArticleEntry);
        return {...result, fromArticle: {...result.fromArticle, ...from}, toArticle: {...result.toArticle, ...to}};
    }, [session]);
    const savingState = {rubbishSaving: false, previewIng: false, autoSaving: false, releaseSaving: saving};
    const typeOptions = (data.types || []).map(type => ({label: type.typeName, value: type.id}));
    const resAll = getRes();
    return <ArticleEditFrame fullScreen={fullScreen} cardRef={cardRef}>
        <ArticleEditHeaderLayout
            article={metadataOnly}
            titleRef={titleRef}
            titleInputKey={String(inputRevision)}
            typeOptions={typeOptions}
            containerRef={cardRef}
            readOnly={readOnly}
            onValuesChange={changeMetadata}
            status={<Tag variant="filled" title={res.title} icon={<LockIcon/>}>{unlocked ? res.unlockedStatus : res.lockedStatus}</Tag>}
            actions={<>
                <ArticleEditSettingButton article={metadataOnly} encrypted readOnly={readOnly} saving={saving}
                    tags={data.tags || []} containerRef={cardRef} digestRef={digestRef} aliasRef={aliasRef}
                    aliasInputKey={String(inputRevision)} initDigest="" handleValuesChange={changeMetadata}
                    open={settingsOpen} onOpenChange={setSettingsOpen}/>
                <ArticleEditActionBar data={{article: metadataOnly, saving: savingState}}
                    fullScreen={fullScreen} offline={offline} draftAiPending={false}
                    encryptedSave={{disabled: saveDisabled, allowed: canEdit}}
                    shortcutsDisabled={busy || settingsOpen || showVersions || confirmLockOpen}
                    onOpenSettings={() => setSettingsOpen(true)}
                    canOpenVersionHistory={created && unlocked && !offline}
                    onOpenVersionHistory={() => setShowVersions(true)}
                    onPreview={busy || (!unlocked && !created) || (preview && !canEdit) ? undefined : togglePreview}
                    onSubmit={async () => {if (!saveDisabled) await save(); return !saveDisabled;}}/>
                <ArticleEditMoreMenu containerRef={cardRef} items={[
                    {key: "preview", icon: <EyeIcon/>, label: preview ? resAll.edit : resAll.preview,
                        disabled: busy || (!unlocked && !created) || (preview && !canEdit), onClick: () => void togglePreview()},
                    {key: "version", icon: <HistoryIcon/>, label: resAll.articleEdit.version.label,
                        disabled: !created || !unlocked || offline || busy, onClick: () => setShowVersions(true)},
                    {key: "lock", icon: <LockIcon/>, label: res.lock,
                        disabled: !unlocked || busy, onClick: lock},
                    ...(fullScreen ? [{key: "fullscreen", icon: <FullscreenExitIcon/>,
                        label: resAll.fullscreen.exit, onClick: onExitFullScreen}] : []),
                ]}/>
            </>}
        />
        <Divider style={{margin: 0, flex: "none"}}/>
        {error && <Alert type="error" showIcon message={error}/>}
        <div className={styles.editorSlot}>
            {!session || !article ? <EncryptedBodyPassword article={stored} setup={!created} onReady={unlock} onCancel={cancelNew}/>
                : <ProtectedBodyEditor key={article.editorType || "markdown"} mode={article.editorType || "markdown"}
                    label={resAll.articleEdit.version.fields.markdown}
                    value={(article.editorType === "markdown" ? article.markdown : article.content) || ""} disabled={readOnly} viewOnly={!canEdit}
                    preview={preview} previewHtml={previewHtml} onPreview={() => void togglePreview()}
                    onChange={value => change(article.editorType === "markdown" ? {markdown: value} : {content: value})}/>}
        </div>
        <ArticleEditorFooter state={{
            article: {...metadataOnly, markdown: unlocked ? article?.markdown : undefined},
            contentSource: dirty ? "localEdit" : "server", saving: {...savingState, releaseSaving: false, autoSaving: saving},
        }} offline={offline} locked={!unlocked}/>
        {unlocked && showVersions && <ArticleVersionDrawer logId={stored.logId} currentVersion={stored.version}
            axiosInstance={api} containerRef={cardRef} open onOpenChange={setShowVersions}
            onRollback={restore} decodeCompare={decodeCompare} restoreLabel={res.restore}
            restoreDisabled={readOnly} showTrigger={false}/>}
    </ArticleEditFrame>;
}

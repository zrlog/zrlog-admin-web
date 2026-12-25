import {getResponseMessage} from "../../utils/error-message";
import { useUiApp, useUiMessage } from "@zrlog/ui/feedback";
import { isModuleEnabled } from "../../utils/module-capabilities";
import {
    FunctionComponent,
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";
import { InputRef } from "antd";
import Alert from "antd/es/alert";
import Button from "antd/es/button";
import Divider from "antd/es/divider";
import { getRealRouteUrl, getRes, tryAppendBackendServerUrl } from "../../utils/constants";
import { useAxiosBaseInstance } from "../../base/AppBase";
import { ArticleEditInfo, ArticleEditProps, ArticleEntry, PublishCheckTarget } from "./index.types";
import ArticleEditHeader from "./article-edit-header";
import useArticleFieldAi from "./use-article-field-ai";
import { getEditorUser } from "../../utils/helpers";
import { useLocation } from "react-router";
import { addToCache, getCacheByKey } from "../../utils/cache";
import { getAppState } from "../../base/ConfigProviderApp";
import { insertTextAtCursor } from "../editor/AdminEditor";
import ArticleMarkdownEditor from "./article-markdown-editor";
import ArticleEditorFooter from "./article-editor-footer";
import { EditorView } from "@uiw/react-codemirror";
import { Locale } from "@zrlog/editor/dist/editor/lang/editor-lang";
import { AIStateCache } from "@zrlog/editor/dist/ai/AIStateCache";
import { useNavigate } from "react-router-dom";
import PublishStatusBar from "./publish-status-bar";
import { useAssistantConversation } from "../assistant/use-assistant-conversation";
import { createWritingScope, writingComposerKey } from "../assistant/chat/assistant-composer-drafts";
import useWritingConversation, { useDraftViewKey } from "../assistant/writing/use-writing-conversation";
import { getSsDate } from "../../base/SsData";
import useArticleEditUiState from "./use-article-edit-ui-state";
import ArticleVersionConflict from "./version-sync/article-version-conflict";
import useArticleSaveCoordinator from "./use-article-save-coordinator";
import { markdownToHtml } from "@zrlog/editor/dist/editor/utils/marked-utils";
import { buildMarkdownImportedArticle, buildMarkdownImportedPatch } from "./markdown-import";
import { MarkdownImportApplyOptions } from "./markdown-import-modal";
import ArticlePublishReviewModal from "./article-publish-review-modal";
import ArticleLinkModal from "./article-link-modal";
import ArticleSeriesModal from "./article-series-modal";
import OfflineCopyModal from "./offline-copy-modal";
import PublicationNotices from "./publication-notices";
import AuthorStyleModal from "./author-style-modal";
import { ArticlePublishReviewTarget } from "./article-publish-review";
import { createDraftAiSaveGate } from "./draft-ai-save-gate";
import useArticleEditorDocument from "./use-article-editor-document";
import ArticleImageModal, { ImageSelection } from "./article-image-modal";
import { hasAction } from "../../utils/account-access";
import useArticleEditorHeight from "./use-article-editor-height";
import {ArticleEditFrame} from "./article-edit-frame";
import EncryptedEditor from "./encryption/encrypted-editor";
import { encryptedArticle } from "./encryption/article-crypto";

const Index: FunctionComponent<ArticleEditProps & {onEncrypt: (article: ArticleEntry) => void}> = ({
    offline,
    data,
    onExitFullScreen,
    onFullScreen,
    fullScreen,
    updateCache,
    onEncrypt,
}) => {
    const location = useLocation();
    const draftViewKey = useDraftViewKey(location.key, data.article.logId);
    const editCardRef = useRef<HTMLDivElement>(null);
    const getEditCard = useCallback(() => editCardRef.current as HTMLElement, []);
    const suppressedEditorMarkdownRef = useRef<string>();
    const [publishReviewOpen, setPublishReviewOpen] = useState(false);
    const [publishReviewMode, setPublishReviewMode] = useState<"publish" | "preview">("publish");
    const preferredTypeId = useMemo(() => {
        const rawTypeId = new URLSearchParams(location.search).get("typeId");
        const typeId = rawTypeId ? Number(rawTypeId) : undefined;
        return typeId && Number.isFinite(typeId) && typeId > 0 ? typeId : undefined;
    }, [location.search]);
    const importMarkdownIntent = useMemo(
        () => new URLSearchParams(location.search).get("intent") === "import-markdown",
        [location.search]
    );
    const {
        cacheKey: articleEditUiStateCacheKey,
        settingsOpen,
        versionDrawerOpen,
        articleAssistantOpen,
        publishStatus,
        restore: applyCachedArticleEditUiState,
        migrateToArticle: migrateArticleEditUiState,
        updateSettingsOpen,
        updateVersionDrawerOpen,
        updateArticleAssistantOpen,
        updatePublishStatus,
    } = useArticleEditUiState(data.article.logId, location.search, draftViewKey);
    const titleRef = useRef<InputRef>(null);
    const aliasRef = useRef<InputRef>(null);
    const digestRef = useRef<InputRef>(null);
    const [messageApi, messageContextHolder] = useUiMessage({
        maxCount: 3,
        getContainer: getEditCard,
    });
    const { modal } = useUiApp();
    const axiosInstance = useAxiosBaseInstance(getEditCard);
    const navigate = useNavigate();
    const writingDraftConversation = useRef<string>();
    const accountKey = getSsDate().key;
    const writingScope = useMemo(createWritingScope, [accountKey]);
    const draftAiSaveGate = useMemo(createDraftAiSaveGate, []);
    const draftAiPendingCount = useSyncExternalStore(
        draftAiSaveGate.subscribe,
        draftAiSaveGate.getPendingAiCount,
        draftAiSaveGate.getPendingAiCount
    );
    const {
        applyGeneratedCover,
        applyImportedArticle,
        createImportedDraft,
        handleValuesChange,
        getCurrentArticle,
        isSaving,
        retryConflictRead,
        retryLocalSave,
        versionSync,
        onRollback,
        published,
        scheduleRevision,
        discardRevision,
        onSubmit,
        onArticleUpdated,
        restoreInputRevision,
        state,
        updateAiMessageCache,
    } = useArticleSaveCoordinator({
        aliasRef,
        axiosInstance,
        data,
        draftAiPendingCount,
        draftAiSaveGate,
        writingDraftConversation,
        digestRef,
        editCardRef,
        location,
        messageApi,
        modal,
        navigate,
        offline,
        preferredTypeId,
        migrateUiStateToArticle: (id) => {
            migrateArticleEditUiState(id);
            writingScope.migrate(accountKey, draftViewKey, id, writingDraftConversation.current);
        },
        restoreUiState: applyCachedArticleEditUiState,
        updateCache,
        updatePublishStatus,
    });
    useEffect(() => {
        if (state.contentConflict) setPublishReviewOpen(false);
    }, [state.contentConflict]);
    useEffect(() => {
        if (publishStatus.publishState === "unknown") setPublishReviewOpen(false);
    }, [publishStatus.publishState]);

    const editorDocument = useArticleEditorDocument(state.article.markdown, restoreInputRevision, handleValuesChange);
    const editorViewRef = editorDocument.viewRef;
    const imageInput = useRef<HTMLInputElement>(null);
    const [images, setImages] = useState<ImageSelection>();
    const [links, setLinks] =
        useState<{ mode: "links" | "series"; view: EditorView; doc: string; cursor: number; id: number }>();
    const LinkDialog = links?.mode === "series" ? ArticleSeriesModal : ArticleLinkModal;
    const canSuggest = isModuleEnabled("ai") && state.aiConfigured === true;
    const [styleText, setStyleText] = useState<string>();
    const [offlineDocument, setOfflineDocument] = useState<{ view: EditorView; markdown: string }>();
    const userId = getSsDate().user?.userId;
    useLayoutEffect(
        () => setOfflineDocument(undefined),
        [accountKey, state.article.logId, offline, state.contentConflict]
    );
    useEffect(() => {
        setLinks(undefined);
        setStyleText(undefined);
    }, [state.article.logId, canSuggest, offline]);
    const selectImages = (files: File[]) => {
        const view = editorViewRef.current;
        if (!view || !files.length || images || state.contentConflict || offline || !hasAction("asset.upload")) return;
        setImages({ files, view, document: view.state.doc, position: view.state.selection.main.head });
    };
    useLayoutEffect(
        () => setImages(undefined),
        [accountKey, data.article.logId, draftViewKey, restoreInputRevision, state.contentConflict]
    );
    const draftAiPending = !state.article.logId && draftAiPendingCount > 0;
    const isNewArticle = !state.article.logId;
    const articleStatusText = isNewArticle
        ? getRes().articleEdit.new
        : state.rubbish
        ? getRes().articleEdit.status.draft
        : state.article.privacy
        ? getRes().articleEdit.status.private
        : getRes().articleEdit.status.published;

    const updatePublishStatusOpen = (open: boolean) => {
        updatePublishStatus((previousState) => ({
            ...previousState,
            open,
        }));
    };

    const closePublishStatus = () => {
        updatePublishStatus((previousState) => ({
            ...previousState,
            open: false,
        }));
    };

    const focusInputRef = (inputRef: { current: InputRef | null }) => {
        window.setTimeout(() => inputRef.current?.focus(), 160);
    };

    const locatePublishCheckTarget = (target: PublishCheckTarget) => {
        closePublishStatus();
        if (target === "markdown") {
            updateSettingsOpen(false);
            editCardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
            window.setTimeout(() => editorViewRef.current?.focus(), 160);
            return;
        }
        if (target === "title") {
            updateSettingsOpen(false);
            editCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            focusInputRef(titleRef);
            return;
        }
        if (target === "alias") {
            updateSettingsOpen(true);
            focusInputRef(aliasRef);
            return;
        }
        updateSettingsOpen(true);
        if (target === "digest") {
            focusInputRef(digestRef);
        }
    };

    const locatePublishReviewTarget = (target: ArticlePublishReviewTarget) => {
        setPublishReviewOpen(false);
        if (target === "category") {
            updateSettingsOpen(false);
            editCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            return;
        }
        locatePublishCheckTarget(target);
    };

    const openPublishReview = () => {
        setPublishReviewMode("publish");
        setPublishReviewOpen(true);
    };

    const openContentPreview = async () => {
        setPublishReviewMode("preview");
        setPublishReviewOpen(true);
    };

    const fieldAi = useArticleFieldAi({
        getCurrentArticle,
        onValuesChange: handleValuesChange,
        onApplied: () => {
            void messageApi.success(getRes().articleEdit.assistant.applySuccess);
        },
    });
    const [markdownImportInputRevision, setMarkdownImportInputRevision] = useState(0);

    const getCurrentMarkdown = () => editorViewRef.current?.state.doc.toString() ?? state.article.markdown ?? "";

    const importMarkdown = async ({
        preview,
        selectedFields,
        selectedTypeId,
        target,
        expectedCurrentMarkdown,
    }: MarkdownImportApplyOptions): Promise<boolean> => {
        try {
            const html = await markdownToHtml(preview.markdown, {
                linkPreview: false,
            });
            if (target === "current" && getCurrentMarkdown() !== expectedCurrentMarkdown) {
                await messageApi.warning(getRes().articleEdit.markdownImport.stateChanged);
                return false;
            }
            const importedArticle = buildMarkdownImportedArticle({
                article: {
                    ...state.article,
                    markdown: getCurrentMarkdown(),
                },
                preview,
                selectedFields,
                selectedTypeId,
                target,
                html,
            });
            if (target === "newDraft") {
                return createImportedDraft(importedArticle);
            }
            const importedPatch = buildMarkdownImportedPatch({
                preview,
                selectedFields,
                selectedTypeId,
                html,
            });
            if (!applyImportedArticle(importedPatch)) {
                await messageApi.warning(getRes().articleEdit.markdownImport.stateChanged);
                return false;
            }
            const editorView = editorViewRef.current;
            if (getCurrentMarkdown() !== preview.markdown) {
                suppressedEditorMarkdownRef.current = preview.markdown;
                if (editorView) {
                    editorView.dispatch({
                        changes: {
                            from: 0,
                            to: editorView.state.doc.length,
                            insert: preview.markdown,
                        },
                    });
                }
            }
            if (selectedFields.has("digest") && digestRef.current?.input) {
                digestRef.current.input.value = importedPatch.digest || "";
            }
            setMarkdownImportInputRevision((revision) => revision + 1);
            await messageApi.success(getRes().articleEdit.markdownImport.importedCurrent);
            return true;
        } catch (error) {
            await messageApi.error(
                error instanceof Error ? error.message : getRes().articleEdit.markdownImport.errors.unknown
            );
            return false;
        }
    };

    const editorLayout = useArticleEditorHeight();

    const insertAssetToMarkdown = (path: string) => {
        const fileName = path.split("/").pop() || "file";
        const isImage = /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)$/i.test(fileName);
        const insertMarkdown = isImage ? `![${fileName}](${path})` : `[${fileName}](${path})`;
        const editorView = editorViewRef.current;
        if (editorView) {
            insertTextAtCursor(insertMarkdown, insertMarkdown.length, editorView);
            return;
        }
        const currentMarkdown = state.article.markdown || "";
        const needLeadingBreak = currentMarkdown.length > 0 && !currentMarkdown.endsWith("\n");
        const nextMarkdown = `${currentMarkdown}${needLeadingBreak ? "\n\n" : ""}${insertMarkdown}`;
        handleValuesChange({ markdown: nextMarkdown });
    };

    const writingSessions = useWritingConversation(
        axiosInstance,
        state.article.logId || 0,
        isModuleEnabled("ai") && state.aiConfigured && !offline,
        state.aiMessages,
        data.draftConversationId
    );
    writingDraftConversation.current =
        !state.article.logId && !writingSessions.readOnly ? writingSessions.sessionId : undefined;
    const composerKey = writingComposerKey(
        accountKey,
        draftViewKey,
        state.article.logId || 0,
        writingSessions.sessionId
    );
    const assistantData = { ...state, aiMessages: writingSessions.messages };
    const assistantConfig = useAssistantConversation({
        context: { articleId: state.article.logId || 0, sessionId: writingSessions.sessionId },
        editor: {
            article: state.article,
            coverAspectRatio: state.articleCoverAspectRatio,
            scopeKey: writingScope.queueKey(composerKey),
            composerKey,
            ensureDraftConversation: async () => {
                const draft = await writingSessions.ensureDraft();
                if (!writingSessions.sessionId && !state.article.logId && draft.sessionId) {
                    writingScope.migrate(accountKey, draftViewKey, 0, draft.sessionId);
                }
                writingDraftConversation.current = draft.sessionId;
                return draft;
            },
            readOnly: writingSessions.readOnly,
            draftAiSaveGate,
            onArticleUpdated,
            onApplyValues: fieldAi.applyGeneratedValues,
            getSkillContextRevision: fieldAi.getSkillContextRevision,
            onApplyGeneratedCover: (cover) => applyGeneratedCover(cover, writingSessions.sessionId),
        },
        data: assistantData,
        offline: offline || writingSessions.loading || Boolean(writingSessions.error),
        axiosInstance,
        onAiMessagesChange: (messages, articleId) => {
            writingSessions.change(messages);
            if (!writingSessions.sessionId && !writingDraftConversation.current)
                updateAiMessageCache(messages, articleId);
        },
    });

    const aiDrawerCacheKey = "ai/chat/drawer/width";
    const editorPreviewStateKey = "editor/preview";
    const articleAiStateCacheKey = `ai/chat/state/${composerKey}`;
    const articleAiStateCache = useMemo<AIStateCache>(
        () => ({
            key: articleAiStateCacheKey,
            read: getCacheByKey,
            write: addToCache,
        }),
        [articleAiStateCacheKey]
    );

    const getDefaultAiDrawerWidth = () => {
        const width = getCacheByKey(aiDrawerCacheKey);
        if (!width) {
            return "large";
        }
        return width;
    };

    const [initialPreview] = useState(() => getCacheByKey<boolean>(editorPreviewStateKey) ?? false);

    const updateAiDrawerWidth = (size: number) => {
        addToCache(aiDrawerCacheKey, size);
    };

    const getSelectStyle = () => {
        if (
            getAppState().theme === "bootstrap" ||
            getAppState().theme === "shadcn" ||
            getAppState().theme === "default"
        ) {
            return { border: "none" };
        }
        return {};
    };

    return (
        <>
            {messageContextHolder}
            {offlineDocument && userId && state.article.logId && (
                <OfflineCopyModal
                    account={userId}
                    article={state.article}
                    markdown={offlineDocument.markdown}
                    client={axiosInstance}
                    container={getEditCard}
                    close={() => setOfflineDocument(undefined)}
                    apply={(markdown) => {
                        const view = editorViewRef.current;
                        if (view !== offlineDocument.view || getCurrentMarkdown() !== offlineDocument.markdown)
                            return false;
                        view.dispatch({
                            changes: { from: 0, to: view.state.doc.length, insert: markdown },
                            userEvent: "input",
                        });
                        setOfflineDocument(undefined);
                        view.focus();
                        return true;
                    }}
                />
            )}
            <ArticleEditFrame fullScreen={fullScreen} cardRef={editCardRef}>
                {retryLocalSave && (
                    <Alert
                        type="error"
                        showIcon
                        role="alert"
                        title={getRes().articleEdit.contentSource.storageFailed}
                        action={
                            <Button onClick={retryLocalSave}>{getRes().articleEdit.contentSource.retryStorage}</Button>
                        }
                    />
                )}
                <PublicationNotices
                    api={axiosInstance}
                    offline={offline}
                    articleId={state.article.logId || 0}
                    pendingId={
                        publishStatus.publishState === "unknown" ||
                        publishStatus.staticStatus === "failed" ||
                        publishStatus.staticStatus === "unknown"
                            ? publishStatus.publishId
                            : undefined
                    }
                    onChecked={(row) => {
                        if (row.publishId !== publishStatus.publishId || !row.current) return;
                        const status = row.staticStatus;
                        if (status === "saving" || status === "rejected") return;
                        updatePublishStatus((previous) =>
                            previous.publishId !== row.publishId
                                ? previous
                                : {
                                      ...previous,
                                      publishState: "success",
                                      publishText: getRes().staticSite.publishComplete,
                                      publishError: undefined,
                                      updatedAt: Date.now(),
                                      staticStatus: status,
                                      staticText: undefined,
                                      staticError: undefined,
                                  }
                        );
                    }}
                />
                {state.contentConflict && (
                    <ArticleVersionConflict
                        conflict={state.contentConflict}
                        sync={versionSync}
                        typeOptions={state.typeOptions}
                        containerRef={editCardRef}
                        offline={offline}
                        onRetry={retryConflictRead}
                    />
                )}
                <div {...(state.contentConflict ? { inert: "" } : {})} style={{ flex: "none" }}>
                    <ArticleEditHeader
                        articleVersion={state.article.version}
                        articleStatusText={articleStatusText}
                        dataDigest={state.article.digest}
                        state={state}
                        draftAiPending={draftAiPending}
                        writingAssistant={{ data: assistantData, sessions: writingSessions, config: assistantConfig }}
                        fullScreen={fullScreen}
                        offline={offline}
                        shortcutsDisabled={publishReviewOpen}
                        editCardRef={editCardRef}
                        getFullScreenElement={() => editCardRef.current}
                        titleRef={titleRef}
                        aliasRef={aliasRef}
                        digestRef={digestRef}
                        titleInputRevision={
                            fieldAi.titleInputRevision + restoreInputRevision + markdownImportInputRevision
                        }
                        aliasInputRevision={
                            fieldAi.aliasInputRevision + restoreInputRevision + markdownImportInputRevision
                        }
                        settingsOpen={settingsOpen}
                        versionDrawerOpen={versionDrawerOpen}
                        axiosInstance={axiosInstance}
                        aiDrawerWidth={getDefaultAiDrawerWidth()}
                        aiStateCache={articleAiStateCache}
                        articleAssistantOpen={articleAssistantOpen}
                        onArticleAssistantOpenChange={updateArticleAssistantOpen}
                        stateCacheKey={articleEditUiStateCacheKey}
                        saving={isSaving}
                        onValuesChange={handleValuesChange}
                        onSettingsOpenChange={updateSettingsOpen}
                        onVersionOpenChange={updateVersionDrawerOpen}
                        onRollback={onRollback}
                        onSubmit={onSubmit}
                        onRequestPublish={openPublishReview}
                        onPreview={openContentPreview}
                        onAiDrawerSizeChange={updateAiDrawerWidth}
                        onInsertMarkdownFromAsset={insertAssetToMarkdown}
                        onInsertImages={() => imageInput.current?.click()}
                        getCurrentMarkdown={getCurrentMarkdown}
                        onOfflineCopy={
                            userId && state.article.logId && state.article.markdown != null
                                ? () => {
                                      const view = editorViewRef.current;
                                      if (view && !isSaving)
                                          setOfflineDocument({ view, markdown: getCurrentMarkdown() });
                                  }
                                : undefined
                        }
                        onCompareStyle={canSuggest && userId ? () => setStyleText(getCurrentMarkdown()) : undefined}
                        onSuggestLinks={
                            canSuggest
                                ? (mode) => {
                                      const view = editorViewRef.current;
                                      if (view)
                                          setLinks({
                                              mode,
                                              view,
                                              doc: view.state.doc.toString(),
                                              cursor: view.state.selection.main.head,
                                              id: state.article.logId || 0,
                                          });
                                  }
                                : undefined
                        }
                        onJumpToHeading={(offset) => {
                            const view = editorViewRef.current;
                            if (!view || offset > view.state.doc.length) return;
                            view.dispatch({
                                selection: { anchor: offset },
                                effects: EditorView.scrollIntoView(offset, { y: "center" }),
                            });
                            view.focus();
                        }}
                        onImportMarkdown={importMarkdown}
                        importMarkdownIntent={importMarkdownIntent}
                        onExitFullScreen={onExitFullScreen}
                        onFullScreen={onFullScreen}
                        getSelectStyle={getSelectStyle}
                        onEncrypt={() => onEncrypt({...getCurrentArticle(), markdown: getCurrentMarkdown()})}
                    />
                </div>
                <Divider style={{ padding: 0, margin: 0, flex: "none" }} />
                <div
                    {...(state.contentConflict ? { inert: "" } : {})}
                    ref={editorLayout.slotRef}
                    style={{ flex: "1 1 0", minHeight: 120 }}
                >
                    <input
                        type="file"
                        accept="image/*"
                        multiple
                        hidden
                        ref={imageInput}
                        onChange={(event) => {
                            selectImages(
                                Array.from(event.target.files || []).filter((file) => file.type.startsWith("image/"))
                            );
                            event.target.value = "";
                        }}
                    />
                    {images && !state.contentConflict && (
                        <ArticleImageModal
                            selection={images}
                            viewRef={editorViewRef}
                            containerRef={editCardRef}
                            client={axiosInstance}
                            close={() => setImages(undefined)}
                        />
                    )}
                    <div
                        ref={editorLayout.contentRef}
                        onPasteCapture={(event) => {
                            if (!editorViewRef.current?.contentDOM.contains(event.target as Node)) return;
                            const files = Array.from(event.clipboardData.files).filter((file) =>
                                file.type.startsWith("image/")
                            );
                            if (!files.length) return;
                            event.preventDefault();
                            event.stopPropagation();
                            selectImages(files);
                        }}
                    >
                        <ArticleMarkdownEditor
                            config={
                                {
                                    lang: getAppState().lang as Locale,
                                    dark: getAppState().dark,
                                    onPreviewChange: (preview: boolean) => {
                                        addToCache(editorPreviewStateKey, preview);
                                    },
                                    preview: initialPreview,
                                    disableStatusBar: true,
                                    colorPrimary: getAppState().colorPrimary,
                                    uploadConfig: {
                                        buildUploadUrl: (type: string) => {
                                            return "/api/admin/upload?dir=" + type;
                                        },
                                        axiosInstance: axiosInstance,
                                        formName: "imgFile",
                                        tryAppendBackendServerUrl: tryAppendBackendServerUrl,
                                    },
                                    aiConfig: isModuleEnabled("ai")
                                        ? {
                                              aiApiUri: "/api/admin/assistant/chat",
                                              configUrl: getRealRouteUrl("/website/ai"),
                                              subject: state.article.title,
                                              aiProvider: state.aiConfigured === true ? state.aiProvider : undefined,
                                              aiMessages: writingSessions.messages,
                                              messages: assistantConfig.messages,
                                              contentMaxWidth: assistantConfig.contentMaxWidth,
                                              renderMessage: assistantConfig.renderMessage,
                                              renderFooter: ({ selectedText }: { selectedText?: string }) =>
                                                  assistantConfig.renderFooter(selectedText),
                                              overlays: assistantConfig.overlays,
                                              onAiMessagesChange: writingSessions.change,
                                              drawerWidth: getDefaultAiDrawerWidth(),
                                              stateCache: articleAiStateCache,
                                              user: getEditorUser(),
                                              onSizeChange: updateAiDrawerWidth,
                                              sessionId: state.article.logId ? state.article.logId : 0,
                                          }
                                        : undefined,
                                    linkPreview: {
                                        enabled: state.linkPreviewEnabled,
                                        apiUrl: "/api/admin/link-preview",
                                    },
                                } as any
                            }
                            fullscreen={fullScreen}
                            placeholder={getRes().articleEdit.editor.placeholder}
                            height={editorLayout.height}
                            loadSuccess={(editor) => {
                                editorDocument.onLoad(editor as EditorView);
                                editorLayout.onLoad(editor as EditorView);
                            }}
                            previewContent={state.article.content ? state.article.content : ""}
                            getContainer={() => {
                                return editCardRef.current as HTMLDivElement;
                            }}
                            axiosInstance={axiosInstance}
                            value={state.article.markdown}
                            onChange={(v) => {
                                if (suppressedEditorMarkdownRef.current !== undefined) {
                                    const suppress = suppressedEditorMarkdownRef.current === v.value;
                                    suppressedEditorMarkdownRef.current = undefined;
                                    if (suppress) {
                                        return;
                                    }
                                }
                                editorDocument.onChange(v);
                            }}
                        />
                    </div>
                </div>
                <ArticleEditorFooter state={state} offline={offline}>
                    <PublishStatusBar
                        saving={state.saving}
                        publishStatus={publishStatus}
                        onOpenChange={updatePublishStatusOpen}
                        onClose={closePublishStatus}
                        onOpenAssistant={
                            isModuleEnabled("ai") && !fullScreen ? () => updateArticleAssistantOpen(true) : undefined
                        }
                        onLocatePublishCheckTarget={locatePublishCheckTarget}
                        getContainer={() => editCardRef.current as HTMLDivElement}
                    />
                </ArticleEditorFooter>
            </ArticleEditFrame>
            {styleText !== undefined && userId && canSuggest && !offline && !state.contentConflict && (
                <AuthorStyleModal
                    key={userId}
                    owner={userId}
                    client={axiosInstance}
                    doc={styleText}
                    id={state.article.logId}
                    close={() => setStyleText(undefined)}
                    container={() => editCardRef.current!}
                />
            )}
            {links &&
                userId &&
                canSuggest &&
                !offline &&
                !state.contentConflict &&
                links.id === (state.article.logId || 0) && (
                    <LinkDialog
                        key={userId}
                        owner={userId}
                        initial={links}
                        client={axiosInstance}
                        close={() => setLinks(undefined)}
                        current={() => editorViewRef.current}
                        container={() => editCardRef.current!}
                    />
                )}
            <ArticlePublishReviewModal
                client={axiosInstance}
                open={publishReviewOpen}
                published={published}
                onSchedule={state.contentSource === "server" && state.article.draftId ? scheduleRevision : undefined}
                onDiscard={state.contentSource === "server" && state.article.draftId ? discardRevision : undefined}
                previewOnly={publishReviewMode === "preview"}
                article={state.article}
                typeOptions={state.typeOptions}
                offline={offline}
                draftAiPending={draftAiPending}
                saving={isSaving}
                contentConflict={Boolean(state.contentConflict)}
                getContainer={() => editCardRef.current as HTMLElement}
                onOpenChange={setPublishReviewOpen}
                onLocate={locatePublishReviewTarget}
                onConfirm={(publishAt) => onSubmit({ ...state.article, publishAt }, true, false, false)}
            />
        </>
    );
};

const ArticleEditorMode: FunctionComponent<ArticleEditProps> = (props) => {
    const id = props.data.article.logId || 0;
    const [conversion, setConversion] = useState<{routeId: number; data: ArticleEditInfo}>();
    const pending = useRef(false);
    const routeId = useRef(id);
    routeId.current = id;
    const api = useAxiosBaseInstance();
    const {message, modal} = useUiApp();
    const locked = encryptedArticle(props.data.article);
    const conversionData = !locked && conversion?.routeId === id ? conversion.data : undefined;
    useEffect(() => {
        if (locked || (conversion && conversion.routeId !== id)) setConversion(undefined);
    }, [locked, conversion, id]);
    const beginEncryption = async (current: ArticleEntry) => {
        if (pending.current) return;
        if (!current.logId) {
            setConversion({routeId: id, data: {...props.data, article: current}});
            return;
        }
        const confirmed = await new Promise<boolean>(resolve => {
            modal.confirm({
                title: getRes().articleEdit.encryption.setPrompt,
                content: getRes().articleEdit.encryption.confirmConversion,
                okText: getRes().articleEdit.encryption.setPassword,
                cancelText: getRes().common.cancel,
                onOk: () => resolve(true),
                onCancel: () => resolve(false),
            });
        });
        if (!confirmed || routeId.current !== id || pending.current) return;
        pending.current = true;
        try {
            // Convert the authoritative saved revision, not an obsolete list/editor cache.
            const {data: response} = await api.get("/api/admin/article-edit", {params: {id: current.logId}});
            if (response.error || Number(response.data?.article?.logId) !== Number(current.logId)) {
                if (routeId.current === id) void message.error(getResponseMessage(response) || getRes().error.requestFailed);
                return;
            }
            if (routeId.current === id) setConversion({routeId: id, data: response.data});
        } catch {
            // Shared HTTP handler presents the localized response message.
        } finally {pending.current = false;}
    };
    if (locked || conversionData) return <EncryptedEditor key={getSsDate().key + ":" + id} {...props}
        data={conversionData || props.data} cancelNew={() => setConversion(undefined)}/>;
    return <Index {...props} onEncrypt={beginEncryption}/>;
};

export default ArticleEditorMode;

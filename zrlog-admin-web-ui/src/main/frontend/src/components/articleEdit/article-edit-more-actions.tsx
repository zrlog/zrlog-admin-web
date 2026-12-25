import { useUiApp } from "@zrlog/ui/feedback";
import MoreIcon from "@zrlog/ui/icons/more";
import ListIcon from "@zrlog/ui/icons/list";
import LockIcon from "@zrlog/ui/icons/lock";
import ArticleOutlineModal from "./article-outline-modal";
import EyeIcon from "@zrlog/ui/icons/eye";
import MarkdownIcon from "@zrlog/ui/icons/markdown";
import PdfIcon from "@zrlog/ui/icons/pdf";
import FolderIcon from "@zrlog/ui/icons/folder";
import ImageFileIcon from "@zrlog/ui/icons/image-file";
import FullscreenExitIcon from "@zrlog/ui/icons/fullscreen-exit";
import FullscreenIcon from "@zrlog/ui/icons/fullscreen";
import HistoryIcon from "@zrlog/ui/icons/history";
import ShareIcon from "@zrlog/ui/icons/share";
import { hasAction } from "../../utils/account-access";
import { Button, Dropdown, Modal } from "antd";
import type { MenuProps } from "antd";
import useArticleEditorScreens from "./use-article-editor-screens";

import { ChangeEvent, FunctionComponent, RefObject, useCallback, useEffect, useRef, useState } from "react";
import screenfull from "screenfull";
import { getEnterFullscreen, getExitFullscreen, getRes } from "../../utils/constants";
import ArticleVersionDrawer from "./article-version-drawer";
import { getShortcutTitle, isTouchLikeDevice } from "./shortcut-utils";
import { getWritingAssistantDrawerOpen } from "../assistant/writing/writing-assistant-button";
import FileManagerPicker from "../file-manager/picker";
import ArticleSocialPreviewDrawer from "./article-social-preview-drawer";
import { ArticleEntry, SocialPreview } from "./index.types";
import { exportArticlePdf } from "../article/ArticlePdfAction";
import { addToCache, getCacheByKey } from "../../utils/cache";
import MarkdownImportModal, { MarkdownImportApplyOptions } from "./markdown-import-modal";
import {
    ArticleTypeOption,
    MarkdownImportError,
    MarkdownImportErrorCode,
    MarkdownImportPreview,
    readMarkdownImportFile,
} from "./markdown-import";

type ArticleEditMoreActionsProps = {
    fullScreen: boolean;
    offline: boolean;
    article: ArticleEntry;
    contentConflict: boolean;
    typeOptions: ArticleTypeOption[];
    logId?: number;
    socialPreview?: SocialPreview;
    currentVersion: number;
    axiosInstance: any;
    containerRef: RefObject<HTMLDivElement>;
    getFullScreenElement: () => HTMLElement | null;
    stateCacheKey: string;
    versionDrawerOpen: boolean;
    onPreview?: () => Promise<void>;
    onRollback: (targetVersion: number) => Promise<void>;
    onVersionOpenChange: (open: boolean) => void;
    onInsertMarkdownFromAsset: (path: string) => void;
    onInsertImages?: () => void;
    getCurrentMarkdown: () => string;
    onJumpToHeading: (offset: number) => void;
    onSuggestLinks?: (mode: "links" | "series") => void;
    onOfflineCopy?: () => void;
    onCompareStyle?: () => void;
    onImportMarkdown: (options: MarkdownImportApplyOptions) => Promise<boolean>;
    importMarkdownIntent?: boolean;
    onExitFullScreen: () => void;
    onFullScreen: () => void;
    onEncrypt?: () => void;
    encryptDisabled?: boolean;
};

export function ArticleEditMoreMenu({items, selectedKeys, containerRef, open, onOpenChange}: {
    items: MenuProps["items"]; selectedKeys?: string[]; containerRef: RefObject<HTMLDivElement>;
    open?: boolean; onOpenChange?: (open: boolean) => void;
}) {
    return (
            <Dropdown
                menu={{ items, selectedKeys }}
                trigger={["click"]}
                getPopupContainer={() => containerRef.current as HTMLElement}
                placement="bottomRight"
                open={open}
                onOpenChange={onOpenChange}
            >
                <Button
                    type="text"
                    aria-label={getRes().articleEdit.actions.more}
                    title={getRes().articleEdit.actions.more}
                    icon={<MoreIcon size={20} />}
                />
            </Dropdown>
    );
}

const ArticleEditMoreActions: FunctionComponent<ArticleEditMoreActionsProps> = ({
    fullScreen,
    offline,
    article,
    contentConflict,
    typeOptions,
    logId,
    socialPreview,
    currentVersion,
    axiosInstance,
    containerRef,
    getFullScreenElement,
    stateCacheKey,
    versionDrawerOpen,
    onPreview,
    onRollback,
    onVersionOpenChange,
    onInsertMarkdownFromAsset,
    onInsertImages,
    getCurrentMarkdown,
    onJumpToHeading,
    onSuggestLinks,
    onOfflineCopy,
    onCompareStyle,
    onImportMarkdown,
    importMarkdownIntent,
    onExitFullScreen,
    onFullScreen,
    onEncrypt,
    encryptDisabled,
}) => {
    const { message } = useUiApp();
    const assetPickerOpenCacheKey = `${stateCacheKey}/assetPickerOpen`;
    const socialPreviewOpenCacheKey = `${stateCacheKey}/socialPreviewOpen`;
    const [assetPickerOpen, setAssetPickerOpenState] = useState(
        getCacheByKey<boolean>(assetPickerOpenCacheKey) === true
    );
    const [socialPreviewOpen, setSocialPreviewOpenState] = useState(
        getCacheByKey<boolean>(socialPreviewOpenCacheKey) === true
    );
    const [markdownImportPreview, setMarkdownImportPreview] = useState<MarkdownImportPreview>();
    const [markdownImportSource, setMarkdownImportSource] = useState("");
    const [outlineOpen, setOutlineOpen] = useState(false);
    const [moreActionsOpen, setMoreActionsOpen] = useState(importMarkdownIntent === true);
    const markdownFileInputRef = useRef<HTMLInputElement>(null);
    const markdownImportReadGenerationRef = useRef(0);
    const screens = useArticleEditorScreens();
    const narrow = screens.md !== true;
    const assetPickerWidth = narrow ? "100vw" : screens.lg ? 860 : 720;
    const setAssetPickerOpen = useCallback(
        (open: boolean) => {
            setAssetPickerOpenState(open);
            addToCache(assetPickerOpenCacheKey, open);
        },
        [assetPickerOpenCacheKey]
    );
    const setSocialPreviewOpen = useCallback(
        (open: boolean) => {
            setSocialPreviewOpenState(open);
            addToCache(socialPreviewOpenCacheKey, open);
        },
        [socialPreviewOpenCacheKey]
    );

    useEffect(() => {
        setAssetPickerOpenState(getCacheByKey<boolean>(assetPickerOpenCacheKey) === true);
        setSocialPreviewOpenState(getCacheByKey<boolean>(socialPreviewOpenCacheKey) === true);
    }, [assetPickerOpenCacheKey, socialPreviewOpenCacheKey]);

    useEffect(() => {
        if (importMarkdownIntent) {
            setMoreActionsOpen(true);
        }
    }, [importMarkdownIntent]);

    const getMarkdownImportErrorMessage = (code: MarkdownImportErrorCode) => {
        const errors = getRes().articleEdit.markdownImport.errors;
        switch (code) {
            case "invalid-extension":
                return errors.invalidExtension;
            case "too-large":
                return errors.tooLarge;
            case "invalid-utf8":
                return errors.invalidUtf8;
            case "empty-file":
                return errors.emptyFile;
            case "binary-file":
                return errors.binaryFile;
            case "unclosed-front-matter":
                return errors.unclosedFrontMatter;
            case "invalid-front-matter":
                return errors.invalidFrontMatter;
            case "front-matter-root":
                return errors.frontMatterRoot;
            case "front-matter-too-complex":
                return errors.frontMatterTooComplex;
        }
    };

    const selectMarkdownFile = () => {
        markdownFileInputRef.current?.click();
    };

    const readMarkdownFile = async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (!file) {
            return;
        }
        const readGeneration = ++markdownImportReadGenerationRef.current;
        try {
            const preview = await readMarkdownImportFile(file);
            if (readGeneration !== markdownImportReadGenerationRef.current) {
                return;
            }
            setMarkdownImportSource(getCurrentMarkdown());
            setMarkdownImportPreview(preview);
        } catch (error) {
            if (readGeneration !== markdownImportReadGenerationRef.current) {
                return;
            }
            const errorMessage =
                error instanceof MarkdownImportError
                    ? getMarkdownImportErrorMessage(error.code)
                    : getRes().articleEdit.markdownImport.errors.unknown;
            void message.error(errorMessage);
        }
    };

    const closeMarkdownImport = () => {
        setMarkdownImportPreview(undefined);
        setMarkdownImportSource("");
    };

    const toggleFullScreen = useCallback(() => {
        if (fullScreen) {
            if (screenfull.isEnabled) {
                screenfull.exit().finally(onExitFullScreen);
            } else {
                onExitFullScreen();
            }
            return;
        }
        const fullScreenElement = getFullScreenElement() || containerRef.current;
        if (screenfull.isEnabled && fullScreenElement) {
            screenfull.request(fullScreenElement).finally(onFullScreen);
        } else {
            onFullScreen();
        }
    }, [containerRef, fullScreen, getFullScreenElement, onExitFullScreen, onFullScreen]);

    useEffect(() => {
        const nativeFullscreenChange = () => {
            if (!document.fullscreenElement && fullScreen) {
                onExitFullScreen();
            }
        };
        document.addEventListener("fullscreenchange", nativeFullscreenChange);
        return () => {
            document.removeEventListener("fullscreenchange", nativeFullscreenChange);
        };
    }, [fullScreen, onExitFullScreen]);

    useEffect(() => {
        const handleKeyPress = (event: KeyboardEvent) => {
            if (getWritingAssistantDrawerOpen() || isTouchLikeDevice()) {
                return;
            }
            if (event.altKey && event.shiftKey && event.key.toLowerCase() === "f") {
                event.preventDefault();
                toggleFullScreen();
            }
        };
        window.addEventListener("keydown", handleKeyPress);
        return () => {
            window.removeEventListener("keydown", handleKeyPress);
        };
    }, [toggleFullScreen]);

    const items = [
        {
            key: "outline",
            icon: <ListIcon />,
            label: getRes().articleEdit.actions.outline,
            onClick: () => setOutlineOpen(true),
        },
        ...(onEncrypt
            ? [
                  {
                      key: "encrypt-article",
                      icon: <LockIcon />,
                      label: getRes().articleEdit.encryption.action,
                      disabled: offline || contentConflict || encryptDisabled,
                      onClick: onEncrypt,
                  },
              ]
            : []),
        ...(onOfflineCopy
            ? [
                  {
                      key: "offline-copy",
                      icon: <LockIcon />,
                      label: getRes().articleEdit.offlineCopy.title,
                      disabled: offline || contentConflict,
                      onClick: onOfflineCopy,
                  },
              ]
            : []),
        ...(onSuggestLinks
            ? [
                  {
                      key: "links",
                      icon: <ShareIcon />,
                      label: getRes().articleEdit.links.title,
                      disabled: offline || contentConflict,
                      onClick: () => onSuggestLinks("links"),
                  },
                  {
                      key: "series",
                      icon: <FolderIcon />,
                      label: getRes().articleEdit.series.title,
                      disabled: offline || contentConflict,
                      onClick: () => onSuggestLinks("series"),
                  },
              ]
            : []),
        ...(onCompareStyle
            ? [
                  {
                      key: "author-style",
                      icon: <MarkdownIcon />,
                      label: getRes().articleEdit.style.title,
                      disabled: offline || contentConflict,
                      onClick: onCompareStyle,
                  },
              ]
            : []),
        {
            key: "preview",
            icon: <EyeIcon />,
            label: getRes().preview,
            disabled: offline || !onPreview,
            onClick: () => void onPreview?.(),
        },
        {
            key: "version",
            icon: <HistoryIcon />,
            label: getRes().articleEdit.version.label,
            disabled: !logId,
            onClick: () => onVersionOpenChange(true),
        },
        {
            key: "social-preview",
            icon: <ShareIcon />,
            label: getRes().articleEdit.socialPreview.title,
            disabled: !logId || !socialPreview,
            onClick: () => setSocialPreviewOpen(true),
        },
        {
            key: "export-pdf",
            icon: <PdfIcon />,
            label: getRes().article.exportPdf,
            onClick: () => exportArticlePdf(article, () => message.warning(getRes().article.exportPdfPopupBlocked)),
        },
        {
            key: "import-markdown",
            icon: <MarkdownIcon />,
            label: getRes().articleEdit.markdownImport.menu,
            onClick: selectMarkdownFile,
        },
        ...(onInsertImages
            ? [
                  {
                      key: "insert-images",
                      disabled: offline || !hasAction("asset.upload"),
                      icon: <ImageFileIcon />,
                      label: getRes().articleEdit.upload.insert,
                      onClick: onInsertImages,
                  },
              ]
            : []),
        {
            key: "asset",
            disabled: !hasAction("file.manage"),
            icon: <FolderIcon />,
            label: getRes().articleEdit.actions.chooseFromAssets,
            onClick: () => setAssetPickerOpen(true),
        },
        {
            key: "fullscreen",
            icon: fullScreen ? <FullscreenExitIcon /> : <FullscreenIcon />,
            label: fullScreen ? getExitFullscreen() : getEnterFullscreen(),
            title: getShortcutTitle(fullScreen ? getExitFullscreen() : getEnterFullscreen(), {
                alt: true,
                shift: true,
                key: "F",
            }),
            onClick: ({ domEvent }: any) => {
                domEvent.preventDefault();
                domEvent.stopPropagation();
                toggleFullScreen();
            },
        },
    ];

    return (
        <>
            <input
                ref={markdownFileInputRef}
                type="file"
                accept=".md,.markdown,text/markdown"
                hidden
                onChange={(event) => void readMarkdownFile(event)}
            />
            <ArticleEditMoreMenu items={items} selectedKeys={importMarkdownIntent ? ["import-markdown"] : []}
                containerRef={containerRef} open={moreActionsOpen} onOpenChange={setMoreActionsOpen}/>

            {outlineOpen && (
                <ArticleOutlineModal
                    containerRef={containerRef}
                    getCurrentMarkdown={getCurrentMarkdown}
                    onJump={onJumpToHeading}
                    onClose={() => setOutlineOpen(false)}
                />
            )}
            <ArticleVersionDrawer
                logId={logId}
                currentVersion={currentVersion}
                axiosInstance={axiosInstance}
                onRollback={onRollback}
                containerRef={containerRef}
                open={versionDrawerOpen}
                onOpenChange={onVersionOpenChange}
                showTrigger={false}
            />
            <ArticleSocialPreviewDrawer
                preview={socialPreview}
                containerRef={containerRef}
                open={socialPreviewOpen}
                onOpenChange={setSocialPreviewOpen}
            />
            <MarkdownImportModal
                article={article}
                contentConflict={contentConflict}
                containerRef={containerRef}
                offline={offline}
                open={Boolean(markdownImportPreview)}
                preview={markdownImportPreview}
                currentMarkdown={markdownImportSource}
                typeOptions={typeOptions}
                onApply={onImportMarkdown}
                onCancel={closeMarkdownImport}
            />
            <Modal
                title={getRes().articleEdit.actions.chooseFromAssets}
                open={assetPickerOpen}
                onCancel={() => setAssetPickerOpen(false)}
                footer={null}
                width={assetPickerWidth}
                getContainer={() => containerRef.current as HTMLElement}
                destroyOnClose
                style={narrow ? { top: 0, maxWidth: "100vw", paddingBottom: 0 } : undefined}
                styles={{
                    body: {
                        height: narrow ? "calc(100dvh - 112px)" : "70vh",
                        minHeight: narrow ? 360 : 420,
                        padding: 0,
                    },
                }}
            >
                <FileManagerPicker
                    stateCacheKey={`${stateCacheKey}/assetPicker`}
                    style={{ height: "100%" }}
                    onSelectFile={(path) => {
                        onInsertMarkdownFromAsset(path);
                        setAssetPickerOpen(false);
                    }}
                />
            </Modal>
        </>
    );
};

export default ArticleEditMoreActions;

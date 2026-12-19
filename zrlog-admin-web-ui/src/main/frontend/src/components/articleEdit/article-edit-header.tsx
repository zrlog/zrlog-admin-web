import "./article-edit-header.css";
import Tag from "@zrlog/ui/antd/Tag";
import LockIcon from "@zrlog/ui/icons/lock";
import StarIcon from "@zrlog/ui/icons/star";
import type { WritingAssistantState } from "../assistant/writing/writing-assistant-button";
import { InputRef } from "antd";
import Select from "antd/es/select";

import { CSSProperties, FunctionComponent, RefObject } from "react";
import BaseInput from "../../common/BaseInput";
import { getRes } from "../../utils/constants";
import ArticleEditActionBar from "./article-edit-action-bar";
import ArticleEditMoreActions from "./article-edit-more-actions";
import ArticleEditSettingButton from "./article-edit-setting-button";
import { ArticleChangeableValue, ArticleEditState, ArticleEntry } from "./index.types";
import { AIStateCache } from "@zrlog/editor/dist/ai/AIStateCache";
import { useTheme } from "antd-style";
import { MarkdownImportApplyOptions } from "./markdown-import-modal";

type ArticleEditHeaderProps = {
    articleVersion: number;
    articleStatusText: string;
    dataDigest?: string;
    state: ArticleEditState;
    draftAiPending: boolean;
    writingAssistant: WritingAssistantState;
    fullScreen: boolean;
    offline: boolean;
    shortcutsDisabled?: boolean;
    editCardRef: RefObject<HTMLDivElement>;
    getFullScreenElement: () => HTMLElement | null;
    titleRef: RefObject<InputRef>;
    aliasRef: RefObject<InputRef>;
    digestRef: RefObject<InputRef>;
    titleInputRevision: number;
    aliasInputRevision: number;
    settingsOpen: boolean;
    versionDrawerOpen: boolean;
    axiosInstance: any;
    aiDrawerWidth?: number | "default" | "large";
    aiStateCache?: AIStateCache;
    articleAssistantOpen?: boolean;
    onArticleAssistantOpenChange?: (open: boolean) => void;
    stateCacheKey: string;
    saving: boolean;
    onValuesChange: (cv: ArticleChangeableValue) => void;
    onSettingsOpenChange: (open: boolean) => void;
    onVersionOpenChange: (open: boolean) => void;
    onRollback: (targetVersion: number) => Promise<void>;
    onSubmit: (article: ArticleEntry, release: boolean, preview: boolean, autoSave: boolean) => Promise<boolean>;
    onRequestPublish: () => void;
    onPreview?: () => Promise<void>;
    onAiDrawerSizeChange: (newSize: number) => void;
    onInsertMarkdownFromAsset: (path: string) => void;
    onInsertImages: () => void;
    getCurrentMarkdown: () => string;
    onJumpToHeading: (offset: number) => void;
    onSuggestLinks?: (mode: "links" | "series") => void;
    onOfflineCopy?: () => void;
    onCompareStyle?: () => void;
    onImportMarkdown: (options: MarkdownImportApplyOptions) => Promise<boolean>;
    importMarkdownIntent?: boolean;
    onExitFullScreen: () => void;
    onFullScreen: () => void;
    getSelectStyle: () => Record<string, any>;
};

const ArticleEditHeader: FunctionComponent<ArticleEditHeaderProps> = ({
    articleVersion,
    articleStatusText,
    dataDigest,
    state,
    draftAiPending,
    writingAssistant,
    fullScreen,
    offline,
    shortcutsDisabled,
    editCardRef,
    getFullScreenElement,
    titleRef,
    aliasRef,
    digestRef,
    titleInputRevision,
    aliasInputRevision,
    settingsOpen,
    versionDrawerOpen,
    axiosInstance,
    aiDrawerWidth,
    aiStateCache,
    articleAssistantOpen,
    onArticleAssistantOpenChange,
    stateCacheKey,
    saving,
    onValuesChange,
    onSettingsOpenChange,
    onVersionOpenChange,
    onRollback,
    onSubmit,
    onRequestPublish,
    onPreview,
    onAiDrawerSizeChange,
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
    getSelectStyle,
}) => {
    const theme = useTheme();
    const getContainer = () => editCardRef.current as HTMLElement;
    const contentSourceText = (() => {
        if (state.contentSource === "localDraft") {
            return getRes().articleEdit.contentSource.localDraft;
        }
        if (state.contentSource === "localEdit") {
            return getRes().articleEdit.contentSource.localEdit;
        }
        return getRes().articleEdit.contentSource.server;
    })();
    const contentSourceColor = state.contentSource === "localEdit" ? "warning" : undefined;
    const categorySelect = (
        <Select
            className="article-edit-category"
            aria-label={getRes().articleEdit.selectCategory}
            getPopupContainer={getContainer}
            popupMatchSelectWidth={200}
            variant="borderless"
            style={getSelectStyle()}
            size="large"
            value={state.article.typeId}
            showSearch={{
                optionFilterProp: "children",
                filterOption: (input, option) => (option?.label ?? "").includes(input),
                filterSort: (optionA, optionB) =>
                    (optionA?.label ?? "").toLowerCase().localeCompare((optionB?.label ?? "").toLowerCase()),
            }}
            onChange={(value) => onValuesChange({ typeId: value })}
            options={state.typeOptions}
            placeholder={getRes().articleEdit.selectCategory}
        />
    );

    return (
        <div
            className="article-edit-header"
            style={
                {
                    "--article-header-primary": theme.colorPrimary,
                    "--article-header-line": theme.colorBorderSecondary,
                    "--article-header-muted": theme.colorTextSecondary,
                } as CSSProperties
            }
        >
            <div className="article-edit-heading">
                <div className="article-edit-title">
                    <label title={getRes().articleEdit.titleLimit}>
                        <span className="article-edit-title-label">{getRes().articleEdit.titleLimit}</span>
                        <BaseInput
                            ref={titleRef}
                            maxLength={100}
                            variant="borderless"
                            size="large"
                            key={`${articleVersion}-${titleInputRevision}`}
                            placeholder={getRes().articleEdit.inputTitle}
                            defaultValue={state.article.title || undefined}
                            onChange={(title) => onValuesChange({ title })}
                        />
                    </label>
                    <div className="article-edit-status">
                        <Tag variant="filled" icon={state.article.privacy ? <LockIcon /> : undefined}>
                            {articleStatusText}
                        </Tag>
                        {state.article.recommended && (
                            <Tag
                                className="article-edit-recommended"
                                color="gold"
                                variant="filled"
                                title={getRes().articleEdit.recommended}
                                icon={<StarIcon selected label={getRes().articleEdit.recommended} />}
                            >
                                {getRes().articleEdit.recommended}
                            </Tag>
                        )}
                        {state.contentSource !== "server" && (
                            <Tag color={contentSourceColor} variant="filled">
                                {contentSourceText}
                            </Tag>
                        )}
                    </div>
                </div>
                <div className="article-edit-controls">
                    {categorySelect}
                    <div className="article-edit-actions">
                        <ArticleEditSettingButton
                            aliasRef={aliasRef}
                            aliasInputKey={`${articleVersion}-${aliasInputRevision}`}
                            initDigest={dataDigest ? dataDigest : ""}
                            digestRef={digestRef}
                            article={state.article}
                            saving={saving}
                            tags={state.tags}
                            containerRef={editCardRef}
                            open={settingsOpen}
                            onOpenChange={onSettingsOpenChange}
                            handleValuesChange={onValuesChange}
                            coverAspectRatio={state.articleCoverAspectRatio}
                        />
                        <ArticleEditActionBar
                            getContainer={getContainer}
                            offline={offline}
                            draftAiPending={draftAiPending}
                            writingAssistant={writingAssistant}
                            shortcutsDisabled={shortcutsDisabled}
                            fullScreen={fullScreen}
                            data={state}
                            onPreview={onPreview}
                            onOpenSettings={() => onSettingsOpenChange(true)}
                            onOpenVersionHistory={() => onVersionOpenChange(true)}
                            canOpenVersionHistory={Boolean(state.article.logId)}
                            onSubmit={onSubmit}
                            onRequestPublish={onRequestPublish}
                            aiDrawerOpen={articleAssistantOpen}
                            onAiDrawerOpenChange={onArticleAssistantOpenChange}
                            aiDrawerWidth={aiDrawerWidth}
                            aiStateCache={aiStateCache}
                            onAiDrawerSizeChange={onAiDrawerSizeChange}
                        />
                        <ArticleEditMoreActions
                            fullScreen={fullScreen}
                            offline={offline}
                            article={state.article}
                            contentConflict={Boolean(state.contentConflict)}
                            typeOptions={state.typeOptions}
                            logId={state.article.logId}
                            socialPreview={state.article.socialPreview}
                            currentVersion={state.article.version}
                            axiosInstance={axiosInstance}
                            containerRef={editCardRef}
                            getFullScreenElement={getFullScreenElement}
                            stateCacheKey={stateCacheKey}
                            versionDrawerOpen={versionDrawerOpen}
                            onPreview={onPreview}
                            onRollback={onRollback}
                            onVersionOpenChange={onVersionOpenChange}
                            onInsertMarkdownFromAsset={onInsertMarkdownFromAsset}
                            onInsertImages={onInsertImages}
                            getCurrentMarkdown={getCurrentMarkdown}
                            onJumpToHeading={onJumpToHeading}
                            onSuggestLinks={onSuggestLinks}
                            onOfflineCopy={onOfflineCopy}
                            onCompareStyle={onCompareStyle}
                            onImportMarkdown={onImportMarkdown}
                            importMarkdownIntent={importMarkdownIntent}
                            onExitFullScreen={onExitFullScreen}
                            onFullScreen={onFullScreen}
                        />
                    </div>
                </div>
            </div>
        </div>
    );
};

export default ArticleEditHeader;

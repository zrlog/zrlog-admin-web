import {AdminCommonProps, AIProviderType} from "../../type";
import {AIContent} from "@zrlog/editor/core/ai/AIContentItem";
import { WritingSkillPayload } from "../assistant/writing/writing-assistant.types";

export type ArticleEntry = ChangedContent &
    ThumbnailChanged &
    TitleChanged &
    AliasChanged &
    ArrangementChanged &
    DigestChanged &
    KeywordsChanged &
    RecommendedChanged &
    PrivacyChanged &
    CanCommentChanged &
    TypeChanged & {
    rubbish: boolean;
    logId?: number;
    draftId?: number;
    draftVersion?: number;
    lastUpdateDate?: number;
    version: number;
    previewUrl?: string;
    canonicalUrl?: string;
    socialPreview?: SocialPreview;
    transparentPublish?: boolean;
    publishAt?: number;
    editorType?: string;
    encryption?: string;
    encryptionSignature?: string;
};

export type SocialPreview = {
    type: string;
    title: string;
    description: string;
    url: string;
    siteName: string;
    image: string;
    twitterCard: string;
    author: string;
    publishedTime: string;
    modifiedTime: string;
    metaHtml: string;
};

export type ChangedContent = {
    content?: string;
    markdown?: string;
};

export type ThumbnailChanged = {
    thumbnail?: string;
};

export type TitleChanged = {
    title: string;
};

export type AliasChanged = {
    alias?: string;
};

export type ArrangementChanged = {
    arrange_plugin?: string;
};

export type DigestChanged = {
    digest?: string;
};

export type KeywordsChanged = {
    keywords?: string;
};

export type RecommendedChanged = {
    recommended?: boolean;
};

export type TypeChanged = {
    typeId?: number;
};

export type CanCommentChanged = {
    canComment?: boolean;
};
export type PrivacyChanged = {
    privacy?: boolean;
};

export type ArticleChangeableValue =
    | ArticleEntry
    | PrivacyChanged
    | CanCommentChanged
    | AliasChanged
    | ArrangementChanged
    | TypeChanged
    | TitleChanged
    | KeywordsChanged
    | RecommendedChanged
    | ChangedContent
    | ThumbnailChanged
    | DigestChanged;

export type ArticleEditInfo = {
    editingDraft?: {
        article?: ArticleEntry;
        updatedAt?: number;
        publishedVersion: number;
    };
    tags: any[];
    types: any[];
    article: ArticleEntry;
    aiProvider: AIProviderType;
    aiModel?: string;
    aiFileInput?: import("../assistant/chat/assistant-files").AiFileCapabilities;
    aiConfigured?: boolean;
    aiMessages: AIContent[];
    draftConversationId?: string;
    linkPreviewEnabled?: boolean;
    publishCheckEnabled?: boolean;
    articleCoverAspectRatio?: string;
    articleEditAutoSaveInterval?: number;
};

export type FullScreenProps = {
    onExitFullScreen: () => void;
    onFullScreen: () => void;
    fullScreen: boolean;
};

export type ArticleEditProps = FullScreenProps & AdminCommonProps<ArticleEditInfo> & {};

export type ArticleEditState = {
    typeOptions: any[];
    tags: any[];
    aiProvider: AIProviderType;
    aiModel?: string;
    aiFileInput?: import("../assistant/chat/assistant-files").AiFileCapabilities;
    aiConfigured: boolean;
    aiMessages: AIContent[];
    linkPreviewEnabled: boolean;
    publishCheckEnabled: boolean;
    articleCoverAspectRatio: string;
    articleEditAutoSaveInterval: number;
    rubbish: boolean;
    editorVersion: number;
    contentSource: "server" | "localDraft" | "localEdit";
    contentSourceUpdatedAt?: number;
    contentConflict?: {
        source: "localDraft" | "localEdit";
        localArticle: ArticleEntry;
        localVersion: number;
        localUpdatedAt?: number;
        serverVersion: number;
        baseArticle?: ArticleEntry;
        loading?: boolean;
        loadError?: boolean;
    };
    article: ArticleEntry;
    saving: ArticleSavingState;
};

export type ArticleSavingState = {
    rubbishSaving: boolean;
    previewIng: boolean;
    autoSaving: boolean;
    releaseSaving: boolean;
};

export type PublishStatusPopoverState = {
    publishId?: string;
    open: boolean;
    visible: boolean;
    updatedAt?: number;
    publishState: "idle" | "running" | "success" | "failed" | "unknown";
    publishText?: string;
    publishError?: string;
    publicUrl?: string;
    canonicalUrl?: string;
    staticStatus: "idle" | "running" | "success" | "failed" | "not-required" | "unknown";
    staticText?: string;
    staticError?: string;
    checkStatus: "idle" | "running" | "success" | "error";
    checkError?: string;
    checkPayload?: Extract<WritingSkillPayload, { tool: "publishCheck" }>;
};

export type PublishCheckTarget = "title" | "alias" | "digest" | "tags" | "cover" | "markdown" | "settings";

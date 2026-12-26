import type {ThemeAppearance, UiThemeOptions} from "@zrlog/ui";
import type {
    AuthenticationResponseJSON,
    PublicKeyCredentialCreationOptionsJSON,
    PublicKeyCredentialRequestOptionsJSON,
    RegistrationResponseJSON,
} from "@simplewebauthn/browser";
import type {MessageCenterStatus} from "./utils/message-center-status";
import type {BackgroundTaskStatus} from "./utils/background-task-store";

export type AppCompactModeState = Required<Pick<ThemeAppearance, "compactMode">>;

export type AppColorPrimaryState = Pick<ThemeAppearance, "colorPrimary">;

export type AppDarkState = Pick<ThemeAppearance, "dark">;

export type AppLangState = {
    lang: "en_US" | "zh_CN";
};

export type AppThemeState = Pick<UiThemeOptions, "theme">;

export type AppState = AppCompactModeState &
    AppColorPrimaryState &
    AppDarkState &
    AppLangState &
    AppThemeState & {
    offline: boolean;
};

export type UpgradeData = {
    upgrade: boolean;
    publishedAt?: number;
    checkedAt?: number;
    onlineUpgradable: boolean;
    disableUpgradeReason: string;
    version?: UpgradeVersion | null;
    backupProtection?: BackupProtectionStatus;
    backupProtectionMessage?: string;
    backupProtectionRecommendation?: string;
    dockerMode?: boolean;
    taskMessages?: {
        restoring: string;
        retrySubmission: string;
        unknown: string;
        failed: string;
        storageUnavailable: string;
    };
    systemServiceMode?: boolean;
    faasMode?: boolean;
    warMode?: boolean;
    nativeImageMode?: boolean;
    execution?: UpgradeExecution | null;
};

export type UpgradeExecution = {
    id: string;
    source: "manual" | "assistant";
    version: string;
    buildId: string;
    state: "pending" | "needs_review" | "confirmed";
    startedAt: number;
    confirmed: boolean;
    canRetry: boolean;
};

export type BackupProtectionStatus = {
    ready: boolean;
    requiresRiskAcceptance: boolean;
    status:
        | "READY"
        | "MISSING_BACKUP"
        | "BACKUP_STALE"
        | "MISSING_VERIFICATION"
        | "VERIFICATION_FAILED"
        | "VERIFICATION_STALE"
        | "BACKUP_CHANGED_AFTER_VERIFICATION"
        | "INVALID_EVIDENCE";
    lastBackupAt?: number;
    lastBackupFile?: string;
    lastBackupSha256?: string;
    lastVerifiedAt?: number;
    lastVerifiedFile?: string;
    lastVerifiedSha256?: string;
    verificationSuccess?: boolean;
    verificationMessage?: string;
    backupMaxAgeMillis: number;
    verificationMaxAgeMillis: number;
};

export type ApiResponse<T> = {
    data: T;
    error: number;
    message: string;
    pageBuildId: string;
    documentTitle?: string;
    messageCenter?: MessageCenterStatus;
};

export type UpgradeVersion = {
    artifactVersion?: string;
    channel?: "release" | "preview";
    changeLog: string;
    buildId: string;
    releaseDate?: string;
    version: string;
    type: string;
};

export type PublicVersionResponse = {
    buildId?: string;
};

export type AdminAuditLogEntry = {
    source?: "assistant" | "mcp" | "client" | "unknown";
    sourceLabel?: string;
    assistantRunId?: string;
    timestamp: number;
    ip: string;
    action: string;
    type: string;
    content?: string;
    os?: string;
    browser?: string;
    agentName?: string;
    agentVersion?: string;
    crawler?: boolean;
};

export type StatisticsInfoState = {
    dailyComments?: number[];
    hourlyComments?: number[];
    clickCount: number;
    articleCount: number;
    commCount: number;
    toDayCommCount: number;
    draftCount: number;
    privateCount: number;
    publishedCount: number;
    typeData: { typeName: string, alias: string, typeamount: number }[];
    tagData: { text: string, count: number }[];
    auditLogs?: AdminAuditLogEntry[];
    loading: boolean;
    usedCacheSpace: number | string;
    usedDiskSpace: number | string;
};

export type Version = {
    releaseDate?: string;
    type: string;
    version: string;
};

export type MessageCenterNoticeScope = "site" | "account";

export type MessageCenterNoticeSource = "versionUpdate" | "unreadComment" | "webhook" | "operation" | "assistant";

type MessageCenterNoticeBase = {
    taskKey: string;
    source?: MessageCenterNoticeSource;
    scope?: MessageCenterNoticeScope;
    referenceId?: string;
    type: "versionUpdate" | "unreadComment" | string;
    status: BackgroundTaskStatus;
    updatedAt: number;
};

export type VersionUpdateNotice = MessageCenterNoticeBase & {
    type: "versionUpdate";
    payload: {
        version: UpgradeVersion;
    };
};

export type UnreadCommentNotice = MessageCenterNoticeBase & {
    type: "unreadComment";
    payload: {
        count: number;
    };
};

export type WebhookMessageNotice = MessageCenterNoticeBase & {
    type: "webhookMessage";
    payload: {
        title: string;
        description?: string;
        actionLabel?: string;
        actionPath?: string;
        source?: string;
        closable?: boolean;
        payload?: Record<string, unknown>;
    };
};

export type OperationTaskNotice = MessageCenterNoticeBase & {
    type: "operationTask";
    payload: {
        title: string;
        description?: string;
        actionLabel?: string;
        actionPath?: string;
        source?: string;
        closable?: boolean;
        payload?: Record<string, unknown>;
    };
};

export type MessageCenterNotice =
    | VersionUpdateNotice
    | UnreadCommentNotice
    | WebhookMessageNotice
    | OperationTaskNotice
    | (MessageCenterNoticeBase & {
    payload?: Record<string, unknown>;
});

export type BasicUserInfo = import("./utils/user-appearance").UserAppearance & {
    userId?: number;
    role?: import("./utils/account-access").AccountRole;
    actions?: string[];
    userName: string;
    header: string;
    key: string;
};

export enum AIProviderType {
    DEEP_SEEK = "DEEP_SEEK",
    OPEN_AI = "OPEN_AI",
    QWEN = "QWEN",
    GOOGLE_GEMINI = "GOOGLE_GEMINI",
}

export type LoginUserResponseInfo = BasicUserInfo & {
    key: string;
    mfaEnabled?: boolean;
    cacheableApiUris?: string[];
};

export type LoginResponse = ApiResponse<LoginUserResponseInfo>;

export type PasskeyOptionsResponse<T> = {
    requestId: string;
    options: T;
};

export type PasskeyAuthenticationOptionsResponse = PasskeyOptionsResponse<PublicKeyCredentialRequestOptionsJSON>;

export type PasskeyRegistrationOptionsResponse = PasskeyOptionsResponse<PublicKeyCredentialCreationOptionsJSON>;

export type PasskeyAuthenticationVerifyRequest = {
    requestId: string;
    response: AuthenticationResponseJSON;
};

export type PasskeyRegistrationVerifyRequest = {
    requestId: string;
    response: RegistrationResponseJSON;
    name: string;
};

export type PasskeySummary = {
    id: number;
    name: string;
    createdAt: number;
    lastUsedAt?: number;
    transports?: string[];
};

export type MfaStatusResponse = {
    enabled: boolean;
    secret: string;
    issuer: string;
    accountName: string;
    otpauthUrl: string;
};

export type AdminCommonProps<P> = {
    data: P;
    offlineData: boolean;
    offline: boolean;
    fullScreen?: boolean;
    userInfo?: BasicUserInfo;
    pageBuildId?: string;
    systemNotification?: string;
    messageCenter?: MessageCenterStatus;
    updateCache?: (cache: P, cacheKey: string) => void;
};

export type ServerInfoEntry = {
    name: string;
    key: string;
    value: string;
};

export type IndexData = {
    dashboardConfig: AdminDashboardConfig;
    firstUseChecklist?: FirstUseChecklist | null;
};

export type FirstUseChecklist = {
    version: number;
    status: "pending" | "dismissed";
};

export type AdminDashboardCardConfig = {
    id: "welcome" | "localDraft" | "quickAction" | "statistics" | "activity" | "pluginPanels" | "auditTrail" | "dataInsights" | "recentArticles" | "recentComments" | "systemInfo" | string;
    enabled: boolean;
    sort?: number;
    title?: string;
    data?: unknown;
};

export type AdminDashboardPluginPanelConfig = {
    id?: string;
    enabled?: boolean;
    type?: "surface" | "view";
    pluginName?: string;
    title?: string;
    surfaceUrl?: string;
    actionUrl?: string;
    viewUrl?: string;
    maxItems?: number;
    height?: number;
    sort?: number;
    order?: number;
    data?: unknown;
    error?: string;
    surfaceLoaded?: boolean;
};

export type AdminDashboardConfig = {
    cards: AdminDashboardLayoutItem[];
    autoRefreshEnabled?: boolean;
    autoRefreshIntervalSeconds?: number;
};

export type AdminDashboardLayoutItem = ({
    kind: "card";
} & AdminDashboardCardConfig) | ({
    kind: "plugin";
} & AdminDashboardPluginPanelConfig);

export type SystemData = {
    serverInfos: ServerInfoEntry[];
    serverInfos2: ServerInfoEntry[];
    dockerMode: boolean;
    nativeImageMode: boolean;
};

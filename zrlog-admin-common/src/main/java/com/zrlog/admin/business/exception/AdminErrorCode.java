package com.zrlog.admin.business.exception;

public enum AdminErrorCode {
    AUTH_SESSION_EXPIRED(9001, "ADMIN_AUTH_SESSION_EXPIRED", "admin.session.timeout"),
    LOGIN_USERNAME_PASSWORD_REQUIRED(
            9009,
            "ADMIN_LOGIN_USERNAME_PASSWORD_REQUIRED",
            "admin.login.validation.usernameAndPasswordRequired"),
    LOGIN_USERNAME_PASSWORD_INVALID(
            9010, "ADMIN_LOGIN_USERNAME_PASSWORD_INVALID", "admin.login.error.usernameOrPassword"),
    USER_OLD_PASSWORD_INVALID(
            9013, "ADMIN_USER_OLD_PASSWORD_INVALID", "admin.user.password.error.oldPassword"),
    MFA_CODE_REQUIRED(9014, "ADMIN_MFA_CODE_REQUIRED", "admin.mfa.validation.codeRequired"),
    MFA_CODE_INVALID(9015, "ADMIN_MFA_CODE_INVALID", "admin.mfa.error.codeInvalid"),
    PERMISSION_DENIED(9016, "ADMIN_PERMISSION_DENIED", "admin.permission.error"),
    PASSKEY_REQUEST_INVALID(9017, "ADMIN_PASSKEY_REQUEST_INVALID", "admin.passkey.error.invalid"),
    PASSKEY_REQUEST_BUSY(9018, "ADMIN_PASSKEY_REQUEST_BUSY", "admin.passkey.error.busy"),
    PASSKEY_LIMIT_EXCEEDED(
            9019, "ADMIN_PASSKEY_LIMIT_EXCEEDED", "admin.passkey.error.limitExceeded"),
    ACCOUNT_STORAGE_UNSUPPORTED(
            9021, "ADMIN_ACCOUNT_STORAGE_UNSUPPORTED", "admin.accounts.storage.unsupported"),
    OAUTH_REQUEST_INVALID(9020, "ADMIN_OAUTH_REQUEST_INVALID", "admin.oauth.error.invalid"),
    ARTICLE_TYPE_DELETE_HAS_ARTICLE(
            9025,
            "ADMIN_ARTICLE_TYPE_DELETE_HAS_ARTICLE",
            "admin.articleType.error.deleteHasArticle"),
    ARTICLE_TITLE_REQUIRED(
            9026, "ADMIN_ARTICLE_TITLE_REQUIRED", "admin.article.validation.titleRequired"),
    ARTICLE_TYPE_REQUIRED(
            9027, "ADMIN_ARTICLE_TYPE_REQUIRED", "admin.article.validation.typeRequired"),
    WEBSITE_STATIC_HOST_REQUIRED(
            9028,
            "ADMIN_WEBSITE_STATIC_HOST_REQUIRED",
            "admin.website.blog.validation.staticHostRequired"),
    AI_REQUEST_FAILED(9030, "ADMIN_AI_REQUEST_FAILED", "admin.ai.error.request"),
    AI_RESPONSE_INVALID(9031, "ADMIN_AI_RESPONSE_INVALID", "admin.ai.error.response"),
    AI_PROMPT_RESOURCE_UNAVAILABLE(
            9032, "ADMIN_AI_PROMPT_RESOURCE_UNAVAILABLE", "admin.ai.error.promptResource"),
    AI_MESSAGE_SAVE_FAILED(9033, "ADMIN_AI_MESSAGE_SAVE_FAILED", "admin.ai.error.messageSave"),
    AI_TOOL_UNSUPPORTED(9034, "ADMIN_AI_TOOL_UNSUPPORTED", "admin.ai.error.unsupportedTool"),
    AI_IMAGE_GENERATION_UNSUPPORTED(
            9035,
            "ADMIN_AI_IMAGE_GENERATION_UNSUPPORTED",
            "admin.ai.error.unsupportedImageGeneration"),
    AI_IMAGE_DOWNLOAD_FAILED(
            9036, "ADMIN_AI_IMAGE_DOWNLOAD_FAILED", "admin.ai.error.imageDownload"),
    AI_RESPONSE_INCOMPLETE(9037, "ADMIN_AI_RESPONSE_INCOMPLETE", "admin.ai.error.incomplete"),
    AI_FILE_INVALID(9038, "ADMIN_AI_FILE_INVALID", "admin.ai.files.invalid"),
    AI_FILE_UNSUPPORTED(9039, "ADMIN_AI_FILE_UNSUPPORTED", "admin.ai.files.unsupported"),
    AI_FILE_SIZE(9040, "ADMIN_AI_FILE_SIZE", "admin.ai.files.size"),
    AI_FILE_QUOTA(9041, "ADMIN_AI_FILE_QUOTA", "admin.ai.files.quota"),
    AI_FILE_UNAVAILABLE(9042, "ADMIN_AI_FILE_UNAVAILABLE", "admin.ai.files.unavailable"),
    AI_ACTIVE_CONNECTION(9043, "ADMIN_AI_ACTIVE_CONNECTION", "admin.ai.error.activeConnection"),
    ARTICLE_UPDATE_EXPIRED(
            9094, "ADMIN_ARTICLE_UPDATE_EXPIRED", "admin.article.error.updateExpired"),
    ARTICLE_PINNING_NOT_ALLOWED(
            9095, "ADMIN_ARTICLE_PINNING_NOT_ALLOWED", "admin.article.error.pinningNotAllowed"),
    ARTICLE_MARKDOWN_RENDER_FAILED(
            9097, "ADMIN_ARTICLE_MARKDOWN_RENDER_FAILED", "admin.article.validation.htmlRequired"),
    ARTICLE_NOT_PINNED(9096, "ADMIN_ARTICLE_NOT_PINNED", "admin.article.error.notPinned"),
    ARTICLE_ENCRYPTION_INVALID(
            9098, "ADMIN_ARTICLE_ENCRYPTION_INVALID", "admin.article.error.encryptionInvalid"),
    ARTICLE_ENCRYPTED_PREVIEW(
            9099, "ADMIN_ARTICLE_ENCRYPTED_PREVIEW", "admin.article.error.encryptedPreview"),
    ARTICLE_ENCRYPTED_ROLLBACK(
            9100, "ADMIN_ARTICLE_ENCRYPTED_ROLLBACK", "admin.article.error.encryptedRollback"),
    ARTICLE_ENCRYPTED_DRAFT(
            9101, "ADMIN_ARTICLE_ENCRYPTED_DRAFT", "admin.article.error.encryptedDraft");

    private final int legacyCode;
    private final String code;
    private final String messageKey;

    AdminErrorCode(int legacyCode, String code, String messageKey) {
        this.legacyCode = legacyCode;
        this.code = code;
        this.messageKey = messageKey;
    }

    public int getLegacyCode() {
        return legacyCode;
    }

    public String getCode() {
        return code;
    }

    public String getMessageKey() {
        return messageKey;
    }
}

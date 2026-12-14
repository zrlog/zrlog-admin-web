package com.zrlog.admin.business.rest.response;

public final class ArticlePublicationStatus {
    public final String publishId;
    public final long articleId;
    public final int version;
    public final String staticStatus;
    public final boolean current;
    public final boolean retryable;

    public ArticlePublicationStatus(
            String publishId, long articleId, int version, String staticStatus, boolean current) {
        this(publishId, articleId, version, staticStatus, current, "failed".equals(staticStatus));
    }

    public ArticlePublicationStatus(
            String publishId,
            long articleId,
            int version,
            String staticStatus,
            boolean current,
            boolean retryable) {
        this.retryable = current && retryable;
        this.publishId = publishId;
        this.articleId = articleId;
        this.version = version;
        this.staticStatus = staticStatus;
        this.current = current;
    }
}

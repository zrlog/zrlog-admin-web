package com.zrlog.admin.business.rest.response;

import com.zrlog.admin.business.rest.request.UpdateArticleRequest;

public final class ArticleDraftResponse {
    public UpdateArticleRequest article;
    public Long updatedAt;
    public Integer publishedVersion;
}

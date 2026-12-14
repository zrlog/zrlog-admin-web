package com.zrlog.admin.business.rest.response;

import com.zrlog.admin.business.rest.request.UpdateArticleRequest;
import com.zrlog.common.vo.SocialPreviewDTO;

public class LoadEditArticleResponse extends UpdateArticleRequest {

    private String previewUrl;
    private String canonicalUrl;
    private Long lastUpdateDate;
    private SocialPreviewDTO socialPreview;
    // Only used when reconstructing and restoring a version on the server.
    private transient boolean historicalAutoDigest;

    public boolean historicalAutoDigest() {
        return historicalAutoDigest;
    }

    public void historicalAutoDigest(boolean automatic) {
        historicalAutoDigest = automatic;
    }

    public String getPreviewUrl() {
        return previewUrl;
    }

    public String getCanonicalUrl() {
        return canonicalUrl;
    }

    public void setCanonicalUrl(String canonicalUrl) {
        this.canonicalUrl = canonicalUrl;
    }

    public void setPreviewUrl(String previewUrl) {
        this.previewUrl = previewUrl;
    }

    public Integer getId() {
        return logId;
    }

    public Long getLastUpdateDate() {
        return lastUpdateDate;
    }

    public void setLastUpdateDate(Long lastUpdateDate) {
        this.lastUpdateDate = lastUpdateDate;
    }

    public SocialPreviewDTO getSocialPreview() {
        return socialPreview;
    }

    public void setSocialPreview(SocialPreviewDTO socialPreview) {
        this.socialPreview = socialPreview;
    }
}

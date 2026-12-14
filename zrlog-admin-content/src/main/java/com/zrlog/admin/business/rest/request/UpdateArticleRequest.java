package com.zrlog.admin.business.rest.request;

public class UpdateArticleRequest extends CreateArticleRequest {

    protected Integer logId;
    private Integer version;
    private Long draftId;
    private Long draftVersion;

    public Long getDraftId() {
        return draftId;
    }

    public void setDraftId(Long draftId) {
        this.draftId = draftId;
    }

    public Long getDraftVersion() {
        return draftVersion;
    }

    public void setDraftVersion(Long draftVersion) {
        this.draftVersion = draftVersion;
    }

    public Integer getLogId() {
        return logId;
    }

    public void setLogId(Integer logId) {
        this.logId = logId;
    }

    public Integer getVersion() {
        return version;
    }

    public void setVersion(Integer version) {
        this.version = version;
    }
}

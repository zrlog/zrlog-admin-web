package com.zrlog.admin.business.rest.request;

import com.zrlog.common.Validator;
import com.zrlog.common.exception.ArgsException;

public final class DiscardArticleDraftRequest implements Validator {
    public Integer logId;
    public Long draftId;
    public Long draftVersion;

    @Override
    public void doValid() {
        if (logId == null || logId <= 0) throw new ArgsException("logId");
        if (draftId == null || draftId <= 0 || draftVersion == null || draftVersion < 0) {
            throw new ArgsException("draftId/draftVersion");
        }
    }
}

package com.zrlog.admin.business.rest.request;

import com.zrlog.common.Validator;
import com.zrlog.common.exception.ArgsException;

public final class ScheduleArticleDraftRequest implements Validator {
    public Integer logId;
    public Integer version;
    public Long draftId;
    public Long draftVersion;
    public Long publishAt;

    @Override
    public void doValid() {
        if (logId == null || logId <= 0 || version == null || version < 0)
            throw new ArgsException("logId/version");
        if (draftId == null || draftId <= 0 || draftVersion == null || draftVersion < 0)
            throw new ArgsException("draftId/draftVersion");
        if (publishAt == null || publishAt <= System.currentTimeMillis())
            throw new ArgsException("publishAt");
    }
}

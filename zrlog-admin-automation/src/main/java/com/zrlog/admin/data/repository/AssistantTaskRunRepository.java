package com.zrlog.admin.data.repository;

import com.hibegin.common.dao.DataSourceWrapper;
import com.hibegin.common.dao.entity.BaseRepository;
import com.zrlog.admin.data.entity.AssistantTaskRun;
import jakarta.inject.Inject;

public final class AssistantTaskRunRepository extends BaseRepository<AssistantTaskRun, String> {
    @Inject
    public AssistantTaskRunRepository(DataSourceWrapper source) {
        super(AssistantTaskRun.class, AssistantTimeSource.forTasks(source));
        mysql = AssistantTimeSource.isMySql(source);
    }

    private final boolean mysql;

    public Object dateParameter(long millis) {
        var timestamp = new java.sql.Timestamp(millis);
        if (mysql) return timestamp;
        // SQLite and WebAPI compare the repository's text dates without a zero fraction.
        String text = timestamp.toString();
        return text.endsWith(".0") ? text.substring(0, text.length() - 2) : text;
    }

    public static final java.util.List<String> CONTENT_FIELDS =
            java.util.List.of(
                    "taskId",
                    "ownerId",
                    "taskName",
                    "taskNameKey",
                    "taskType",
                    "taskRevision",
                    "scheduledAt",
                    "startedAt",
                    "finishedAt",
                    "trigger",
                    "triggeredBy",
                    "executionUserId",
                    "status",
                    "errorCode",
                    "notifyOwner",
                    "summary",
                    "planSnapshot",
                    "result");
}

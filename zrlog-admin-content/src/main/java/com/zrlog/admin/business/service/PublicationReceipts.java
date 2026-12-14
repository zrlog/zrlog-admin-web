package com.zrlog.admin.business.service;

import com.zrlog.common.exception.ArgsException;
import java.util.concurrent.CompletableFuture;

final class PublicationReceipts {
    private PublicationReceipts() {}

    static void validate(int userId, String id) {
        if (userId < 1 || id == null || !id.matches("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"))
            throw new ArgsException("publishId");
    }

    static String status(CompletableFuture<Boolean> task) {
        if (!task.isDone()) return "running";
        if (task.isCompletedExceptionally()) return "failed";
        return task.getNow(false) ? "success" : "not-required";
    }
}

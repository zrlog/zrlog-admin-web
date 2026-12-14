package com.zrlog.admin.business.service;

import static org.junit.Assert.*;

import com.zrlog.common.exception.ArgsException;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import org.junit.Test;

public class PublicationReceiptsTest {
    @Test
    public void validatesOwnerAndKeyAndReportsOnlyThisRequest() {
        String key = UUID.randomUUID().toString();
        PublicationReceipts.validate(1, key);
        assertThrows(ArgsException.class, () -> PublicationReceipts.validate(0, key));
        assertThrows(ArgsException.class, () -> PublicationReceipts.validate(1, "invalid"));
        var task = new CompletableFuture<Boolean>();
        assertEquals("running", PublicationReceipts.status(task));
        task.completeExceptionally(new IllegalStateException("unavailable"));
        assertEquals("failed", PublicationReceipts.status(task));
        assertEquals(
                "success", PublicationReceipts.status(CompletableFuture.completedFuture(true)));
        assertEquals(
                "not-required",
                PublicationReceipts.status(CompletableFuture.completedFuture(false)));
    }
}

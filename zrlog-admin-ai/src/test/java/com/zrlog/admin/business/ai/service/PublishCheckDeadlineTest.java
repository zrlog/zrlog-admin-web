package com.zrlog.admin.business.ai.service;

import static org.junit.Assert.*;

import com.zrlog.admin.business.ai.service.AIPublishCheckService.PublishCheckPersistenceGuard;
import com.zrlog.admin.business.rest.response.PublishCheckResponse;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.Test;

public class PublishCheckDeadlineTest {
    @Test
    public void elapsedStaticWorkCountsAndLateChecksCannotPersist() {
        AtomicLong time = new AtomicLong(1000);
        var guard = new PublishCheckPersistenceGuard(time::get);
        assertEquals(60000, guard.remainingMillis());
        time.addAndGet(TimeUnit.SECONDS.toNanos(59));
        assertEquals(1000, guard.remainingMillis());
        time.addAndGet(TimeUnit.SECONDS.toNanos(1));
        assertEquals(0, guard.remainingMillis());
        assertThrows(
                TimeoutException.class,
                () ->
                        guard.commit(
                                () -> {
                                    throw new AssertionError();
                                }));
    }

    @Test
    public void completedResultIsNotLostOrPersistedTwice() throws Exception {
        AtomicLong time = new AtomicLong();
        var guard = new PublishCheckPersistenceGuard(time::get);
        time.addAndGet(TimeUnit.SECONDS.toNanos(60) - 1);
        assertEquals(1, guard.remainingMillis());
        var result = new PublishCheckResponse(null, "ok", "message-id", List.of());
        assertSame(result, guard.commit(() -> result));
        time.incrementAndGet();
        assertSame(result, guard.cancelOrGetCommitted());
        assertSame(
                result,
                guard.commit(
                        () -> {
                            throw new AssertionError();
                        }));
    }
}

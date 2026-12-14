package com.zrlog.admin.business.service;

import static org.junit.Assert.*;

import com.zrlog.admin.business.audit.AdminAuditContext;
import com.zrlog.admin.business.rest.request.CreateArticleRequest;
import com.zrlog.admin.business.rest.request.UpdateArticleRequest;
import com.zrlog.admin.data.repository.LogVersionRepository;
import com.zrlog.admin.data.repository.PublicationRepository;
import com.zrlog.admin.support.InMemoryZrLogDatabase;
import com.zrlog.admin.web.di.content.ContentComponent;
import com.zrlog.common.exception.ArgsException;
import com.zrlog.data.repository.UserRepository;
import com.zrlog.data.repository.WebSiteRepository;
import com.zrlog.data.security.AccountAccess;
import com.zrlog.data.util.LockManager;
import java.sql.SQLException;
import java.util.List;
import java.util.UUID;
import org.junit.Test;

public class PublicationRecoveryDatabaseTest {
    private static final AdminAuditContext AUDIT =
            new AdminAuditContext(1, "127.0.0.1", "/api/admin/article/create", "test");

    private static <T extends CreateArticleRequest> T body(T request) {
        request.setTypeId(1L);
        request.setAlias("recovery");
        request.setTitle("Published");
        request.setContent("<p>Reviewed article</p>");
        request.setPublishId(UUID.randomUUID().toString());
        return request;
    }

    private static AccountAccess user(InMemoryZrLogDatabase db) throws SQLException {
        return AccountAccess.from(new UserRepository(db.dataSource()).loadById(1L));
    }

    @Test
    public void recoveryRejectsOnlyTheUncommittedReceiptOfTheStoppedWriter() throws Exception {
        for (boolean committed : List.of(false, true)) {
            try (var db = InMemoryZrLogDatabase.openSqlite()) {
                var store = new PublicationRepository(db.dataSource());
                var revisions = new LogVersionRepository(db.dataSource());
                var site = new WebSiteRepository(db.dataSource());
                var locks = new LockManager(() -> site);
                String key = UUID.randomUUID().toString();
                var receipt = store.reserve(1, key);
                store.reserve(2, key);
                String other = UUID.randomUUID().toString();
                store.reserve(1, other);
                String owner = UUID.randomUUID() + ":" + receipt.lockReference(42);
                String lock = "lock_write_article_42";
                site.insertLock(lock, owner, "time");
                String match =
                        locks.getLocks().stream()
                                .filter(l -> "write_article_42".equals(l.getName()))
                                .findFirst()
                                .orElseThrow()
                                .getRecoveryId();
                assertFalse(revisions.releaseStoppedWriter(42, "stale", locks));
                assertFalse(revisions.releaseStoppedWriter(43, match, locks));
                assertEquals("saving", store.find(1, key).orElseThrow().state());
                if (committed) {
                    store.saved(receipt, 42, 3);
                } else {
                    db.execute(
                            "CREATE TRIGGER fail_rejection BEFORE UPDATE ON log_publication "
                                    + "WHEN NEW.state='rejected' BEGIN SELECT RAISE(ABORT,'blocked'); END");
                    assertThrows(
                            SQLException.class,
                            () -> revisions.releaseStoppedWriter(42, match, locks));
                    assertEquals(owner, site.findValueByName(lock));
                    assertEquals("saving", store.find(1, key).orElseThrow().state());
                    db.execute("DROP TRIGGER fail_rejection");
                }
                assertTrue(revisions.releaseStoppedWriter(42, match, locks));
                assertFalse(revisions.releaseStoppedWriter(42, match, locks));
                assertEquals(
                        committed ? "running" : "rejected",
                        store.find(1, key).orElseThrow().state());
                assertEquals("saving", store.find(1, other).orElseThrow().state());
                assertEquals("saving", store.find(2, key).orElseThrow().state());
            }
        }
    }

    @Test
    public void staleRefreshCanBeReclaimedOnceAndExpiredKeysAreScoped() throws Exception {
        try (var db = InMemoryZrLogDatabase.openSqlite()) {
            var store = new PublicationRepository(db.dataSource());
            String key = UUID.randomUUID().toString();
            var pending = store.reserve(1, key);
            store.reserve(2, key);
            store.saved(pending, 99, 2);
            assertFalse(store.retry(store.find(1, key).orElseThrow()));
            db.execute(
                    "update log_publication set started_at=? where user_id=1",
                    System.currentTimeMillis() - java.time.Duration.ofHours(3).toMillis());
            var previous = store.find(1, key).orElseThrow();
            assertTrue(previous.retryable());
            assertTrue(store.retry(previous));
            assertFalse(store.retry(previous));
            assertFalse(store.transition(previous, previous.getVersion(), "running", "success"));
            var running = store.find(1, key).orElseThrow();
            assertFalse(running.retryable());
            assertFalse(store.retry(running));
            assertTrue(store.transition(running, running.getVersion(), "running", "failed"));
            var failed = store.find(1, key).orElseThrow();
            assertTrue(store.retry(failed));
            assertFalse(store.retry(failed));
            db.execute("update log_publication set started_at=1");
            store.reserve(1, UUID.randomUUID().toString());
            assertTrue(store.find(1, key).isEmpty());
            assertTrue(store.find(2, key).isPresent());
        }
    }

    @Test
    public void remoteCommitWithMissingReceiptCannotBeMistakenForRejection() throws Exception {
        try (var db = InMemoryZrLogDatabase.openWebApi()) {
            db.loadAdminWebModules();
            var content = db.component(ContentComponent.class);
            var actor = user(db);
            var request = body(new CreateArticleRequest());
            db.execute(
                    "CREATE TRIGGER fail_receipt BEFORE UPDATE ON log_publication "
                            + "WHEN NEW.state='running' BEGIN SELECT RAISE(ABORT,'receipt failed'); END");
            var saved = content.publishing().saveFromEditor(actor, request, AUDIT, null);
            saved.publicationTask().get(5, java.util.concurrent.TimeUnit.SECONDS);
            assertEquals(
                    "not-required",
                    content.publishing()
                            .publication(actor, request.getPublishId(), null, false)
                            .staticStatus);
            assertEquals(
                    saved.getLogId().longValue(),
                    content.publishing()
                            .publication(actor, request.getPublishId(), null, false)
                            .articleId);
            assertThrows(
                    ArgsException.class,
                    () -> content.publishing().saveFromEditor(actor, request, AUDIT, null));
            assertEquals(
                    1,
                    ((Number) db.scalar("select count(*) from log where alias='recovery'"))
                            .intValue());
        }
    }

    @Test
    public void committedPublicationIsReadableThroughAnotherRepository() throws Exception {
        for (String backend : List.of("h2", "sqlite", "webapi")) {
            try (var db =
                    "sqlite".equals(backend)
                            ? InMemoryZrLogDatabase.openSqlite()
                            : "webapi".equals(backend)
                                    ? InMemoryZrLogDatabase.openWebApi()
                                    : InMemoryZrLogDatabase.open()) {
                db.loadAdminWebModules();
                var content = db.component(ContentComponent.class);
                var actor = user(db);
                var create = body(new CreateArticleRequest());
                var saved = content.publishing().saveFromEditor(actor, create, AUDIT, null);
                var id = create.getPublishId();
                var other = new PublicationRepository(db.dataSource());
                var found = other.find(1, id).orElseThrow();
                for (int i = 0; i < 200 && "running".equals(found.state()); i++) {
                    Thread.sleep(10);
                    found = other.find(1, id).orElseThrow();
                }
                assertEquals(backend, "not-required", found.state());
                assertEquals(saved.getLogId().intValue(), found.logId());
                assertEquals(0, found.articleVersion());
                assertTrue(other.find(2, id).isEmpty());
                assertThrows(ArgsException.class, () -> other.reserve(1, id));
                assertThrows(
                        ArgsException.class,
                        () -> content.publishing().saveFromEditor(actor, create, AUDIT, null));
                assertEquals(
                        1,
                        ((Number) db.scalar("select count(*) from log where alias='recovery'"))
                                .intValue());
                var revision = body(new UpdateArticleRequest());
                revision.setLogId(found.logId());
                revision.setVersion(0);
                revision.setTitle("New title");
                content.publishing().saveFromEditor(actor, revision, AUDIT, null);
                assertFalse(content.publishing().publication(actor, id, null, false).current);
                assertTrue(
                        content.publishing()
                                .publication(actor, revision.getPublishId(), null, false)
                                .current);
                assertEquals(
                        1, other.find(1, revision.getPublishId()).orElseThrow().articleVersion());
                assertEquals(
                        1,
                        ((Number)
                                        db.scalar(
                                                "select count(*) from log_version where log_id=?",
                                                found.logId()))
                                .intValue());
                content.articles().delete(actor, saved.getLogId().longValue());
                assertThrows(
                        ArgsException.class,
                        () -> content.publishing().publication(actor, id, null, false));
                assertThrows(ArgsException.class, () -> other.reserve(1, id));
            }
        }
    }

    @Test
    public void failureToBindReceiptRollsBackCreateAndDraftPublication() throws Exception {
        try (var db = InMemoryZrLogDatabase.openSqlite()) {
            db.loadAdminWebModules();
            var content = db.component(ContentComponent.class);
            var actor = user(db);
            var first = body(new CreateArticleRequest());
            db.execute(
                    "CREATE TRIGGER fail_receipt BEFORE UPDATE ON log_publication "
                            + "WHEN NEW.state='running' BEGIN SELECT RAISE(ABORT,'receipt failed'); END");
            assertThrows(
                    SQLException.class,
                    () -> content.publishing().saveFromEditor(actor, first, AUDIT, null));
            assertEquals(
                    0,
                    ((Number) db.scalar("select count(*) from log where alias='recovery'"))
                            .intValue());
            assertEquals(
                    "rejected",
                    content.publishing()
                            .publication(actor, first.getPublishId(), null, false)
                            .staticStatus);
            first.setPublishId(null);
            var live = content.publishing().create(actor, first, AUDIT);
            var edit = body(new UpdateArticleRequest());
            edit.setLogId(live.getLogId().intValue());
            edit.setVersion(0);
            edit.setTitle("Uncommitted");
            edit.setPublishId(null);
            var draft = content.drafts().save(actor, edit).article;
            draft.setRubbish(false);
            draft.setPublishId(UUID.randomUUID().toString());
            assertThrows(
                    SQLException.class,
                    () -> content.publishing().saveFromEditor(actor, draft, AUDIT, null));
            assertEquals(
                    "Published",
                    db.scalar(
                            "select title from log where logId=? and version=0", live.getLogId()));
            assertEquals(
                    0,
                    ((Number)
                                    db.scalar(
                                            "select count(*) from log_version where log_id=?",
                                            live.getLogId()))
                            .intValue());
            assertEquals(
                    draft.getDraftId(),
                    content.drafts().load(actor, draft.getLogId()).article.getDraftId());
            db.execute("DROP TRIGGER fail_receipt");
            draft.setPublishId(UUID.randomUUID().toString());
            var result = content.publishing().saveFromEditor(actor, draft, AUDIT, null);
            assertEquals(1, result.getVersion());
            assertNull(content.drafts().load(actor, draft.getLogId()).article);
        }
    }
}

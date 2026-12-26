package com.zrlog.admin.business.service;

import static org.junit.Assert.*;

import com.zrlog.admin.business.audit.AdminAuditContext;
import com.zrlog.admin.business.exception.PermissionErrorException;
import com.zrlog.admin.business.exception.UpdateArticleExpireException;
import com.zrlog.admin.business.rest.request.DiscardArticleDraftRequest;
import com.zrlog.admin.business.rest.request.UpdateArticleRequest;
import com.zrlog.admin.support.ApplicationServicesFixture;
import com.zrlog.admin.support.InMemoryZrLogDatabase;
import com.zrlog.admin.web.di.account.AccountComponent;
import com.zrlog.admin.web.di.content.ContentComponent;
import com.zrlog.common.vo.AdminTokenVO;
import com.zrlog.data.cache.ArticleVisibility;
import com.zrlog.data.repository.WebSiteRepository;
import java.sql.SQLException;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;

public class ArticleDraftWorkflowTest {
    private static AdminTokenVO token(int id) {
        var token = new AdminTokenVO();
        token.setUserId(id);
        token.setSessionId("draft-" + id);
        return token;
    }

    private static UpdateArticleRequest changes(String title) {
        var request = new UpdateArticleRequest();
        request.setLogId(42);
        request.setVersion(7);
        request.setTypeId(1L);
        request.setTitle(title);
        request.setContent(title + " body");
        request.setMarkdown(title + " body");
        request.setEditorType("markdown");
        request.setRubbish(true);
        return request;
    }

    @Test
    public void h2() throws Exception {
        try (var db = InMemoryZrLogDatabase.open()) {
            verify(db);
        }
    }

    @Test
    public void sqlite() throws Exception {
        try (var db = InMemoryZrLogDatabase.openSqlite()) {
            verify(db);
        }
    }

    @Test
    public void h2HistoryFailureRollsBackThePublication() throws Exception {
        try (var db = InMemoryZrLogDatabase.open()) {
            verifyHistoryFailure(db);
        }
    }

    @Test
    public void sqliteHistoryFailureRollsBackThePublication() throws Exception {
        try (var db = InMemoryZrLogDatabase.openSqlite()) {
            verifyHistoryFailure(db);
        }
    }

    private void verifyHistoryFailure(InMemoryZrLogDatabase db) throws Exception {
        db.loadAdminWebModules();
        db.execute(
                "insert into log(logId,userId,typeId,title,version,rubbish,privacy,sticky) values(42,1,1,'Public',7,false,false,1)");
        var content = db.component(ContentComponent.class);
        var admin = db.component(AccountComponent.class).identities().account(token(1));
        var revision = content.drafts().save(admin, changes("Revised")).article;
        revision.setRubbish(false);
        // Simulate a history insert failure after the optimistic article update.
        db.execute("alter table log_version rename to unavailable_history");
        assertThrows(java.sql.SQLException.class, () -> content.articles().update(admin, revision));
        assertEquals(
                "Public",
                db.scalar("select title from log where logId=42 and version=7 and sticky=1"));
        assertEquals(revision.getDraftId(), content.drafts().load(admin, 42).article.getDraftId());
        db.execute("alter table unavailable_history rename to log_version");
        content.articles().update(admin, revision);
        assertEquals("Revised", db.scalar("select title from log where logId=42 and version=8"));
        assertNull(content.drafts().load(admin, 42).article);
        assertEquals(
                1,
                ((Number)
                                db.scalar(
                                        "select count(*) from log_version where log_id=42 and from_version=7"))
                        .intValue());
    }

    @Test
    public void sqliteDraftCleanupFailureRollsBackArticleAndHistory() throws Exception {
        try (var db = InMemoryZrLogDatabase.openSqlite()) {
            db.loadAdminWebModules();
            db.execute(
                    "insert into log(logId,userId,typeId,title,version,rubbish,privacy,sticky) values(42,1,1,'Public',7,false,false,1)");
            var content = db.component(ContentComponent.class);
            var admin = db.component(AccountComponent.class).identities().account(token(1));
            var revision = content.drafts().save(admin, changes("Retry")).article;
            revision.setRubbish(false);
            db.execute(
                    "CREATE TRIGGER fail_cleanup BEFORE DELETE ON log_draft BEGIN SELECT RAISE(ABORT, 'cleanup failure'); END");
            assertThrows(
                    java.sql.SQLException.class, () -> content.articles().update(admin, revision));
            assertEquals("Public", db.scalar("select title from log where logId=42 and version=7"));
            assertEquals(
                    0,
                    ((Number) db.scalar("select count(*) from log_version where log_id=42"))
                            .intValue());
            assertEquals(
                    revision.getDraftId(), content.drafts().load(admin, 42).article.getDraftId());
            db.execute("DROP TRIGGER fail_cleanup");
            content.articles().update(admin, revision);
            assertEquals("Retry", db.scalar("select title from log where logId=42 and version=8"));
            assertNull(content.drafts().load(admin, 42).article);
        }
    }

    @Test
    public void webApiHistoryMustBeDurableBeforePublishing() throws Exception {
        try (var db = InMemoryZrLogDatabase.openWebApi()) {
            verifyHistoryFailure(db);
        }
    }

    @Test
    public void webApiRetriesAnInterruptedWriteAndRepairsDraftCleanup() throws Exception {
        try (var db = InMemoryZrLogDatabase.openWebApi()) {
            db.loadAdminWebModules();
            db.execute(
                    "insert into log(logId,userId,typeId,title,version,rubbish,privacy,sticky) values(42,1,1,'Public',7,false,false,1)");
            var content = db.component(ContentComponent.class);
            var admin = db.component(AccountComponent.class).identities().account(token(1));
            var revision = content.drafts().save(admin, changes("Retried")).article;
            revision.setRubbish(false);
            db.execute(
                    "CREATE TRIGGER fail_article BEFORE UPDATE ON log BEGIN SELECT RAISE(ABORT, 'stop before commit'); END");
            assertThrows(
                    java.sql.SQLException.class, () -> content.articles().update(admin, revision));
            assertEquals("Public", db.scalar("select title from log where logId=42 and version=7"));
            assertEquals(
                    1,
                    ((Number)
                                    db.scalar(
                                            "select count(*) from log_version where log_id=42 and article_version=8"))
                            .intValue());
            assertEquals(
                    revision.getDraftId(), content.drafts().load(admin, 42).article.getDraftId());
            db.execute("DROP TRIGGER fail_article");
            db.execute(
                    "CREATE TRIGGER fail_cleanup BEFORE DELETE ON log_draft BEGIN SELECT RAISE(ABORT, 'stop after commit'); END");
            content.articles().update(admin, revision);
            assertEquals(
                    "Retried", db.scalar("select title from log where logId=42 and version=8"));
            assertEquals(
                    1,
                    ((Number) db.scalar("select count(*) from log_version where log_id=42"))
                            .intValue());
            assertEquals(
                    1,
                    ((Number) db.scalar("select count(*) from log_draft where log_id=42"))
                            .intValue());
            db.execute("DROP TRIGGER fail_cleanup");
            assertNull(content.drafts().load(admin, 42).article);
            assertEquals(
                    0,
                    ((Number) db.scalar("select count(*) from log_draft where log_id=42"))
                            .intValue());
            assertThrows(
                    UpdateArticleExpireException.class,
                    () -> content.articles().update(admin, revision));
        }
    }

    @Test
    public void autoSummaryFollowsContentAndRespectsManualChangesOnJdbc() throws Exception {
        try (var db = InMemoryZrLogDatabase.openSqlite()) {
            verifyDigest(db);
        }
    }

    @Test
    public void autoSummaryFollowsContentAndRespectsManualChangesOnWebApi() throws Exception {
        try (var db = InMemoryZrLogDatabase.openWebApi()) {
            verifyDigest(db);
        }
    }

    private void verifyDigest(InMemoryZrLogDatabase db) throws Exception {
        db.loadAdminWebModules();
        db.execute(
                "insert into log(logId,userId,typeId,title,content,digest,extensions,version,rubbish,privacy,sticky) values(42,1,1,'Public','Public body','Public body',?,7,false,false,1)",
                "{\"metadata\":{\"owner\":42}}");
        var articles = db.component(ContentComponent.class).articles();
        var admin = db.component(AccountComponent.class).identities().account(token(1));
        String[] expected = {
            "Public body", "Second body", "Third body", "Custom", "Custom", "Custom"
        };
        String[] titles = {"First", "Second", "Third", "Fourth", "Fifth", "Sixth"};
        String[] digests = {"Public body", "", "Second body", "Custom", "Custom", null};
        for (int i = 0; i < titles.length; i++) {
            var request = changes(titles[i]);
            request.setVersion(7 + i);
            request.setRubbish(false);
            request.setDigest(digests[i]);
            articles.update(admin, request);
            assertEquals(expected[i], db.scalar("select digest from log where logId=42"));
            assertEquals(
                    42,
                    ((Number)
                                    db.scalar(
                                            "select json_extract(extensions,'$.metadata.owner') from log where logId=42"))
                            .intValue());
        }
    }

    @Test
    public void lostWebApiWithdrawalResponseRevokesBothEarlierCacheGenerations() throws Exception {
        verifyLostResponse(false, false);
        verifyLostResponse(false, true);
    }

    @Test
    public void lostWebApiDeleteResponseRevokesBothEarlierCacheGenerations() throws Exception {
        verifyLostResponse(true, false);
    }

    private void verifyLostResponse(boolean delete, boolean privacy) throws Exception {
        try (var db = InMemoryZrLogDatabase.openWebApi()) {
            db.loadAdminWebModules();
            db.execute(
                    "insert into log(logId,userId,typeId,title,version,rubbish,privacy,sticky) values(42,1,1,'Public',7,false,false,1)");
            var reader = new WebSiteRepository(db.dataSource());
            db.execute("insert into website(name,value) values('article_visibility','earlier')");
            String original = ArticleVisibility.read(reader);
            assertEquals("earlier", original);
            var cache = db.cacheService();
            assertEquals(original, cache.ensurePublicVisibility());
            assertTrue(
                    cache.getInitData().getHotLogs().stream()
                            .anyMatch(row -> row.getLogId() == 42L));
            var articles = db.component(ContentComponent.class).articles();
            var admin = db.component(AccountComponent.class).identities().account(token(1));
            var invalidations = new AtomicInteger();
            ApplicationServicesFixture.onBlogInvalidation(
                    db.config(), invalidations::incrementAndGet);
            var between = new AtomicReference<String>();
            db.beforeWebApiUpdate(
                    (sql, params) -> {
                        if (!sql.contains("FROM website WHERE name=? AND value=? AND remark=?"))
                            return;
                        assertEquals(
                                "Public",
                                db.scalar("select title from log where logId=42 and version=7"));
                        between.set(ArticleVisibility.read(reader));
                        assertEquals(between.get(), cache.ensurePublicVisibility());
                        assertTrue(
                                cache.getInitData().getHotLogs().stream()
                                        .anyMatch(row -> row.getLogId() == 42L));
                        assertEquals(0, invalidations.get());
                        // Execute the exact single SQL statement and then lose the response.
                        db.execute(sql, params);
                        throw new SQLException("response lost after commit");
                    });
            var request = changes("Withdrawn");
            request.setPrivacy(privacy);
            request.setRubbish(!privacy);
            assertThrows(
                    SQLException.class,
                    () -> {
                        if (delete) articles.delete(admin, 42L);
                        else articles.update(admin, request);
                    });
            assertEquals(1, invalidations.get());
            assertNotNull(between.get());
            assertNotEquals(original, between.get());
            assertEquals(
                    0,
                    ((Number)
                                    db.scalar(
                                            "select count(*) from log where logId=42 and privacy=false and rubbish=false"))
                            .intValue());
            String committed = ArticleVisibility.read(reader);
            assertNotEquals(original, committed);
            assertNotEquals(between.get(), committed);
            assertEquals(committed, cache.ensurePublicVisibility());
            assertTrue(
                    cache.getInitData().getHotLogs().stream()
                            .noneMatch(row -> row.getLogId() == 42L));
            assertEquals(committed, ArticleVisibility.read(new WebSiteRepository(db.dataSource())));
            if (!delete) {
                db.execute("update log set version=9,rubbish=false,privacy=false where logId=42");
                assertEquals(committed, ArticleVisibility.read(reader));
            }
        }
    }

    @Test
    public void supersededWebApiWithdrawalCannotChangeContent() throws Exception {
        for (boolean delete : new boolean[] {false, true}) {
            try (var db = InMemoryZrLogDatabase.openWebApi()) {
                db.loadAdminWebModules();
                db.execute(
                        "insert into log(logId,userId,typeId,title,version,rubbish,privacy,sticky) values(42,1,1,'Public',7,false,false,1)");
                var articles = db.component(ContentComponent.class).articles();
                var admin = db.component(AccountComponent.class).identities().account(token(1));
                var invalidations = new AtomicInteger();
                ApplicationServicesFixture.onBlogInvalidation(
                        db.config(), invalidations::incrementAndGet);
                db.beforeWebApiUpdate(
                        (sql, params) -> {
                            if (sql.contains("FROM website WHERE name=? AND value=? AND remark=?"))
                                db.execute(
                                        "update website set value='new-owner' where name='article_visibility'");
                        });
                assertThrows(
                        UpdateArticleExpireException.class,
                        () -> {
                            if (delete) articles.delete(admin, 42L);
                            else articles.update(admin, changes("Withdrawn"));
                        });
                assertEquals(0, invalidations.get());
                assertEquals(
                        "new-owner",
                        ArticleVisibility.read(new WebSiteRepository(db.dataSource())));
                assertEquals(
                        "Public", db.scalar("select title from log where logId=42 and version=7"));
                assertEquals(
                        0,
                        ((Number) db.scalar("select count(*) from log_version where log_id=42"))
                                .intValue());
            }
        }
    }

    @Test
    public void sqliteRollbackPreservesWithdrawalMarkerAndArticle() throws Exception {
        try (var db = InMemoryZrLogDatabase.openSqlite()) {
            db.loadAdminWebModules();
            db.execute(
                    "insert into log(logId,userId,typeId,title,version,rubbish,privacy,sticky) values(42,1,1,'Public',7,false,false,1)");
            db.execute("insert into website(name,value) values('article_visibility','earlier')");
            db.execute(
                    "CREATE TRIGGER reject_history BEFORE INSERT ON log_version BEGIN SELECT RAISE(ABORT,'history rejected'); END");
            var articles = db.component(ContentComponent.class).articles();
            var admin = db.component(AccountComponent.class).identities().account(token(1));
            var invalidations = new AtomicInteger();
            ApplicationServicesFixture.onBlogInvalidation(
                    db.config(), invalidations::incrementAndGet);
            assertThrows(SQLException.class, () -> articles.update(admin, changes("Withdrawn")));
            assertEquals(0, invalidations.get());
            assertEquals("earlier", ArticleVisibility.read(new WebSiteRepository(db.dataSource())));
            assertEquals("Public", db.scalar("select title from log where logId=42 and version=7"));
        }
    }

    @Test
    public void cleanupFailureDoesNotMaskCommittedWithdrawalOrPartialDelete() throws Exception {
        try (var db = InMemoryZrLogDatabase.openSqlite()) {
            db.loadAdminWebModules();
            db.execute(
                    "insert into log(logId,userId,typeId,title,version,rubbish,privacy,sticky) values(42,1,1,'Public',7,false,false,0),(43,1,1,'Other',7,false,false,0)");
            var content = db.component(ContentComponent.class);
            var admin = db.component(AccountComponent.class).identities().account(token(1));
            var invalidations = new AtomicInteger();
            ApplicationServicesFixture.onBlogInvalidation(
                    db.config(),
                    () -> {
                        invalidations.incrementAndGet();
                        throw new IllegalStateException("simulated cleanup failure");
                    });
            assertTrue(content.articles().update(admin, changes("Unpublished")).getRubbish());
            assertEquals(1, invalidations.get());
            db.execute(
                    "CREATE TRIGGER reject_delete BEFORE DELETE ON log WHEN OLD.logId=42 BEGIN SELECT RAISE(ABORT, 'delete rejected'); END");
            var audit =
                    new AdminAuditContext(
                            admin.getUserId(), "127.0.0.1", "/api/admin/article/delete", "JUnit");
            assertThrows(
                    com.zrlog.data.exception.DAOException.class,
                    () -> content.publishing().deleteArticles(admin, "43,42", audit));
            assertEquals(2, invalidations.get());
            assertEquals(
                    0, ((Number) db.scalar("select count(*) from log where logId=43")).intValue());
            assertEquals("Unpublished", db.scalar("select title from log where logId=42"));
        }
    }

    @Test
    public void localWebApi() throws Exception {
        try (var db = InMemoryZrLogDatabase.openWebApi()) {
            verify(db);
        }
    }

    private void verify(InMemoryZrLogDatabase db) throws Exception {
        db.loadAdminWebModules();
        db.execute(
                "insert into user(userId,userName,role,enabled) values(2,'editor2','editor',true)");
        db.execute(
                "insert into log(logId,userId,typeId,title,version,rubbish,privacy,sticky) values(42,1,1,'Public',7,false,false,1)");
        var content = db.component(ContentComponent.class);
        var drafts = content.drafts();
        var identities = db.component(AccountComponent.class).identities();
        var admin = identities.account(token(1));
        var editor = identities.account(token(2));
        var preview = content.previews();
        var proposed = changes("Preview");
        proposed.setLogId(null);
        assertEquals(Long.valueOf(0), preview.snapshot(editor, proposed).getLogId());
        assertEquals(Long.valueOf(2), preview.snapshot(editor, proposed).getUserId());
        proposed.setLogId(42);
        var detail = preview.snapshot(editor, proposed);
        assertEquals(Long.valueOf(1), detail.getUserId());
        assertEquals("Preview body", detail.getContent());
        assertEquals("Public", db.scalar("select title from log where logId=42 and version=7"));
        assertEquals(0, ((Number) db.scalar("select count(*) from log_draft")).intValue());
        assertEquals(0, ((Number) db.scalar("select count(*) from log_version")).intValue());
        db.execute("update log set privacy=true where logId=42");
        assertThrows(PermissionErrorException.class, () -> preview.snapshot(editor, proposed));
        db.execute("update log set privacy=false where logId=42");
        db.execute("update user set enabled=false where userId=2");
        assertThrows(PermissionErrorException.class, () -> preview.snapshot(editor, proposed));
        db.execute("update user set enabled=true where userId=2");
        var first = drafts.save(admin, changes("First")).article;
        assertNull(drafts.load(editor, 42).article);
        var other = drafts.save(editor, changes("Other")).article;
        assertThrows(
                UpdateArticleExpireException.class, () -> drafts.save(admin, changes("Duplicate")));
        var next = drafts.load(admin, 42).article;
        next.setTitle("Final");
        var confirmed = drafts.save(admin, next).article;
        assertEquals(Long.valueOf(1), confirmed.getDraftVersion());
        assertEquals(
                "Public",
                db.scalar(
                        "select title from log where logId=42 and sticky=1 and version=7 and rubbish=false"));
        assertEquals(0, ((Number) db.scalar("select count(*) from log_version")).intValue());

        var discard = new DiscardArticleDraftRequest();
        discard.logId = 42;
        discard.draftId = first.getDraftId();
        discard.draftVersion = first.getDraftVersion();
        assertThrows(UpdateArticleExpireException.class, () -> drafts.discard(admin, discard));
        first.setRubbish(false);
        assertThrows(
                UpdateArticleExpireException.class, () -> content.articles().update(admin, first));
        confirmed.setRubbish(false);
        content.articles().update(admin, confirmed);
        assertNull(drafts.load(admin, 42).article);
        assertEquals(
                "Final",
                db.scalar("select title from log where logId=42 and version=8 and rubbish=false"));
        assertEquals(
                1,
                ((Number)
                                db.scalar(
                                        "select count(*) from log_version where log_id=42 and from_version=7"))
                        .intValue());
        var pending = drafts.load(editor, 42);
        assertEquals("Other", pending.article.getTitle());
        assertEquals(Integer.valueOf(7), pending.article.getVersion());
        assertEquals(Integer.valueOf(8), pending.publishedVersion);
        other.setRubbish(false);
        assertThrows(
                UpdateArticleExpireException.class, () -> content.articles().update(editor, other));
        assertThrows(UpdateArticleExpireException.class, () -> drafts.save(editor, other));
        discard.draftId = other.getDraftId();
        discard.draftVersion = other.getDraftVersion();
        drafts.discard(editor, discard);
        assertNull(drafts.load(editor, 42).article);
        var newer = changes("Later");
        newer.setVersion(8);
        drafts.save(editor, newer);
        db.execute("update user set authVersion=authVersion+1 where userId=2");
        assertThrows(PermissionErrorException.class, () -> drafts.load(editor, 42));
        assertThrows(PermissionErrorException.class, () -> drafts.save(editor, newer));
        content.articles().delete(admin, 42L);
        assertEquals(
                0,
                ((Number) db.scalar("select count(*) from log_draft where log_id=42")).intValue());
    }
}

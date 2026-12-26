package com.zrlog.admin.business.service;

import static org.junit.Assert.*;

import com.hibegin.common.dao.DataSourceWrapper;
import com.hibegin.http.server.api.HttpRequest;
import com.zrlog.admin.business.rest.request.ArticleVersionRollbackRequest;
import com.zrlog.admin.business.rest.request.UpdateArticleRequest;
import com.zrlog.admin.business.rest.response.ArticleVersionCompareResponse;
import com.zrlog.admin.business.rest.response.CreateOrUpdateArticleResponse;
import com.zrlog.admin.business.rest.response.LoadEditArticleResponse;
import com.zrlog.admin.data.repository.AdminLogRepository;
import com.zrlog.admin.data.repository.LogVersionRepository;
import com.zrlog.admin.support.AccountServicesFixture;
import com.zrlog.admin.support.ApplicationServicesFixture;
import com.zrlog.admin.support.InMemoryZrLogDatabase;
import com.zrlog.common.exception.ArgsException;
import com.zrlog.common.exception.NotFindDbEntryException;
import com.zrlog.model.Log;
import java.lang.reflect.Method;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import org.junit.Test;

public class ArticleVersionServiceTest {
    @Test
    public void damagedOrdinaryPatchCannotChangeARecoveredArticle() throws Exception {
        try (var db = InMemoryZrLogDatabase.openSqlite()) {
            var service = newService(db.dataSource());
            db.execute(
                    "insert into log(logId,title,content,markdown,version,typeId,rubbish,privacy,canComment,recommended) values(8,'First','before','before',0,2,false,false,true,false)");
            service.write(
                    write -> {
                        var row = write.articles().findById(8L).orElseThrow();
                        var before = service.beforeUpdate(row);
                        row.setContent("after");
                        row.setMarkdown("after");
                        assertTrue(write.articles().update(row));
                        service.recordReversePatch(write, before, row, 1);
                        return null;
                    });
            var current = article(8, 1, "First");
            current.setContent("after");
            current.setMarkdown("after");
            assertEquals("before", service.loadVersion(8, 0, current).getContent());
            db.execute(
                    "update log_version set patch_json=replace(patch_json,'before','broken') where log_id=8 and article_version=1");
            assertThrows(NotFindDbEntryException.class, () -> service.loadVersion(8, 0, current));
            assertEquals("after", current.getContent());
        }
    }

    private static LoadEditArticleResponse article(Integer logId, Integer version, String title) {
        LoadEditArticleResponse article = new LoadEditArticleResponse();
        article.setLogId(logId);
        article.setVersion(version);
        article.setTitle(title);
        article.setContent("content");
        article.setMarkdown("markdown");
        article.setDigest("digest");
        article.setKeywords("keywords");
        article.setAlias("alias");
        article.setThumbnail("thumbnail");
        article.setTypeId(2L);
        article.setCanComment(true);
        article.setRecommended(false);
        article.setPrivacy(false);
        article.setRubbish(false);
        article.setEditorType("markdown");
        article.setPreviewUrl("/preview/" + logId);
        article.setLastUpdateDate(10L);
        return article;
    }

    private static Method method(String name, Class<?>... parameterTypes) throws Exception {
        Method method = ArticleVersionService.class.getDeclaredMethod(name, parameterTypes);
        method.setAccessible(true);
        return method;
    }

    private static ArticleVersionService newService(DataSourceWrapper testDataSource) {
        return new ArticleVersionService(
                AccountServicesFixture.component(testDataSource).permissions(),
                () -> new AdminLogRepository(testDataSource),
                () -> new LogVersionRepository(testDataSource));
    }

    private static FakeAdminArticleService fakeArticleService(
            LoadEditArticleResponse current, DataSourceWrapper testDataSource) throws Exception {
        FakeAdminArticleService fake = new FakeAdminArticleService(testDataSource);
        fake.queries.current = current;
        return fake;
    }

    @Test
    public void legacyLongChainAndTagBoundaryRemainRestorable() throws Exception {
        try (var db = InMemoryZrLogDatabase.open()) {
            var service = newService(db.dataSource());
            var history = new LogVersionRepository(db.dataSource());
            for (int version = 1; version <= 65; version++) {
                history.savePatch(
                        9,
                        version,
                        "{\"title\":\"Title " + (version - 1) + "\"}",
                        1,
                        "",
                        new java.util.Date(),
                        version - 1);
            }
            var current = article(9, 65, "Title 65");
            assertEquals("Title 1", service.loadVersion(9, 1, current).getTitle());
            db.execute("delete from log_version where log_id=9 and article_version=45");
            assertThrows(NotFindDbEntryException.class, () -> service.loadVersion(9, 1, current));
            db.execute(
                    "insert into log(logId,title,content,markdown,version,typeId,keywords,rubbish,privacy,canComment,recommended) values(10,'Before','<p>Before</p>','Before',31,2,'java',false,false,true,false)");
            assertTrue(service.updateKeywords(10, 31, "Before", "java", "server", 1));
            var previous = service.loadVersion(10, 31, article(10, 32, "Before"));
            assertEquals("java", previous.getKeywords());
            assertEquals("<p>Before</p>", previous.getContent());
            assertEquals("Before", previous.getMarkdown());
        }
    }

    @Test
    public void compareCheckpointAndLegacyReadCosts() throws Exception {
        try (var db = InMemoryZrLogDatabase.openSqlite()) {
            class CountingHistory extends LogVersionRepository {
                int rows;

                CountingHistory() {
                    super(db.dataSource());
                }

                @Override
                public List<com.zrlog.model.LogVersion> findReversePatches(
                        int id, int target, int through) throws SQLException {
                    var read = super.findReversePatches(id, target, through);
                    rows += read.size();
                    return read;
                }
            }
            var history = new CountingHistory();
            var service =
                    new ArticleVersionService(
                            null, () -> new AdminLogRepository(db.dataSource()), () -> history);
            String body = "A line of text.\n".repeat(256);
            db.execute(
                    "insert into log(logId,title,content,markdown,version,typeId,rubbish,privacy,canComment,recommended) values(8,'Title 0',?,?,0,2,false,false,true,false)",
                    body,
                    body);
            final int revisions = 512;
            var diff = method("buildReversePatch", ArticleVersionService.Revision.class, Log.class);
            var gson = new com.google.gson.Gson();
            service.write(
                    write -> {
                        var row = write.articles().findById(8L).orElseThrow();
                        for (int i = 1; i <= revisions; i++) {
                            var before = service.beforeUpdate(row);
                            row.setTitle("Title " + i);
                            assertTrue(write.articles().update(row));
                            service.recordReversePatch(write, before, row, 1);
                            String json;
                            try {
                                json = gson.toJson(diff.invoke(service, before, row));
                            } catch (ReflectiveOperationException e) {
                                throw new AssertionError(e);
                            }
                            write.history()
                                    .insert(
                                            LogVersionRepository.patch(
                                                    9, i, json, 1, "Title " + (i - 1), i - 1));
                        }
                        return null;
                    });
            long[][] timings = new long[2][11];
            for (int run = -3; run < 11; run++) {
                for (int index = 0; index < 2; index++) {
                    int mode = (run + index) & 1;
                    var current = article(8 + mode, revisions, "Title " + revisions);
                    current.setMarkdown(body);
                    current.setContent(body);
                    history.rows = 0;
                    long start = System.nanoTime();
                    var restored = service.loadVersion(8 + mode, 0, current);
                    long elapsed = System.nanoTime() - start;
                    assertEquals("Title 0", restored.getTitle());
                    assertEquals(body, restored.getMarkdown());
                    assertEquals(body, restored.getContent());
                    assertEquals(mode == 0 ? 32 : revisions, history.rows);
                    if (run >= 0) timings[mode][run] = elapsed;
                }
            }
            for (int mode = 0; mode < 2; mode++) {
                java.util.Arrays.sort(timings[mode]);
                var bytes =
                        db.scalar(
                                "select sum(length(cast(patch_json as blob))) from log_version where log_id=?",
                                8 + mode);
                System.out.printf(
                        java.util.Locale.ROOT,
                        "History %s: %s bytes, median %.3f ms%n",
                        mode == 0 ? "checkpoint" : "legacy",
                        bytes,
                        timings[mode][5] / 1_000_000d);
            }
        }
    }

    @Test
    public void webApiWriteMetadataDoesNotChangeTheCheckpointDigest() throws Exception {
        try (var db = InMemoryZrLogDatabase.openWebApi()) {
            var service = newService(db.dataSource());
            String title = "第 31 版 📝 <a> & \"引用\"";
            String body = "<p>甲 &amp; 乙</p>\n<code>x = '甲'</code>";
            db.execute(
                    "insert into log(logId,title,content,markdown,version,typeId,rubbish,privacy,canComment,recommended) values(8,?,?,?,31,2,false,false,true,false)",
                    title,
                    body,
                    body);
            service.write(
                    write -> {
                        var row = write.articles().findById(8L).orElseThrow();
                        var before = service.beforeUpdate(row);
                        row.setTitle("Next");
                        row.setContent("content");
                        row.setMarkdown("markdown");
                        return service.publishWebApi(write, before, row, 1, null);
                    });
            var restored = service.loadVersion(8, 31, article(8, 32, "Next"));
            assertEquals(title, restored.getTitle());
            assertEquals(body, restored.getContent());
            assertEquals(body, restored.getMarkdown());
        }
    }

    @Test
    public void supplementaryCharactersSurviveJdbcPatchRoundTrip() throws Exception {
        try (var db = InMemoryZrLogDatabase.openSqlite()) {
            var service = newService(db.dataSource());
            String previous = "图书 \uD83D\uDCD6 封面";
            String next = "图书 \uD83D\uDCDA 封面";
            String oldBody = "同尾 \uD840\uDC00 插图";
            String newBody = "同尾 \uD841\uDC00 插图";
            db.execute(
                    "insert into log(logId,title,content,markdown,version,typeId,rubbish,privacy,canComment,recommended) values(8,?,?,?,0,2,false,false,true,false)",
                    previous,
                    oldBody,
                    previous);
            service.write(
                    write -> {
                        var row = write.articles().findById(8L).orElseThrow();
                        var before = service.beforeUpdate(row);
                        row.setTitle(next);
                        row.setContent(newBody);
                        row.setMarkdown(next);
                        assertTrue(write.articles().update(row));
                        service.recordReversePatch(write, before, row, 1);
                        return null;
                    });
            var current = article(8, 1, next);
            current.setContent(newBody);
            current.setMarkdown(next);
            var restored = service.loadVersion(8, 0, current);
            assertEquals(previous, restored.getTitle());
            assertEquals(oldBody, restored.getContent());
            assertEquals(previous, restored.getMarkdown());
        }
    }

    @Test
    public void legacySplitSurrogateCanOnlyBeRestoredWhenTheOtherHalfIsIntact() throws Exception {
        try (var db = InMemoryZrLogDatabase.openSqlite()) {
            var service = newService(db.dataSource());
            var history = new LogVersionRepository(db.dataSource());
            var current = article(6, 7, "\uD83D\uDCDA");
            for (var middle : List.of("?", "\\uDCD6")) {
                String json =
                        "{\"title\":{\"type\":\"text\",\"prefixLength\":1,\"suffixLength\":0,\"oldMiddle\":\""
                                + middle
                                + "\"}}";
                history.savePatch(6, 7, json, 1, "", new java.util.Date(), 6);
                if (middle.equals("?")) {
                    assertThrows(
                            NotFindDbEntryException.class,
                            () -> service.loadVersion(6, 6, current));
                } else {
                    assertEquals("\uD83D\uDCD6", service.loadVersion(6, 6, current).getTitle());
                }
                history.deleteByLogIdAndArticleVersion(6, 7);
            }
        }
    }

    @Test
    public void deferredCheckpointsHaveAHardLimitAndKeepContinuityChecks() throws Exception {
        try (var db = InMemoryZrLogDatabase.openSqlite()) {
            var service = newService(db.dataSource());
            String longText = "清晨".repeat(20000);
            db.execute(
                    "insert into log(logId,title,content,markdown,version,typeId,rubbish,privacy,canComment,recommended) values(8,'Title 0',?,?,0,2,false,false,true,false)",
                    longText,
                    longText);
            service.write(
                    write -> {
                        var row = write.articles().findById(8L).orElseThrow();
                        for (int i = 1; i <= 128; i++) {
                            var before = service.beforeUpdate(row);
                            row.setTitle("Title " + i);
                            assertTrue(write.articles().update(row));
                            service.recordReversePatch(write, before, row, 1);
                        }
                        return null;
                    });
            assertEquals(
                    1,
                    ((Number)
                                    db.scalar(
                                            "select count(*) from log_version where log_id=8 and patch_json like '%_snapshotSha256%'"))
                            .intValue());
            assertTrue(
                    db.scalar(
                                    "select patch_json from log_version where log_id=8 and article_version=128")
                            .toString()
                            .contains("_snapshotSha256"));
            // A later snapshot of the current article can still use the checkpoint at v128.
            var current = article(8, 160, "Title 160");
            var restored = service.loadVersion(8, 0, current);
            assertEquals("Title 0", restored.getTitle());
            assertEquals(longText, restored.getMarkdown());
            assertEquals("Title 64", service.loadVersion(8, 64, current).getTitle());
            db.execute("delete from log_version where log_id=8 and article_version=65");
            assertThrows(NotFindDbEntryException.class, () -> service.loadVersion(8, 0, current));
        }
    }

    @Test
    public void longDocumentTagChangeUsesTheRecentPatchSizeAcrossBackends() throws Exception {
        for (String backend : List.of("sqlite", "h2", "webapi")) {
            try (var db =
                    backend.equals("sqlite")
                            ? InMemoryZrLogDatabase.openSqlite()
                            : backend.equals("h2")
                                    ? InMemoryZrLogDatabase.open()
                                    : InMemoryZrLogDatabase.openWebApi()) {
                var service = newService(db.dataSource());
                var history = new LogVersionRepository(db.dataSource());
                String longText = "春日".repeat(20000);
                for (int id : List.of(8, 9)) {
                    db.execute(
                            "insert into log(logId,title,content,markdown,version,typeId,keywords,rubbish,privacy,canComment,recommended) values(?,'Before',?,?,31,2,'old',false,false,true,false)",
                            id,
                            longText,
                            longText);
                    String oldBody = id == 8 ? "short" : longText;
                    history.savePatch(
                            id,
                            31,
                            new com.google.gson.Gson().toJson(Map.of("content", oldBody)),
                            1,
                            "Before",
                            new java.util.Date(),
                            30);
                    assertTrue(service.updateKeywords(id, 31, "Before", "old", "new", 1));
                    var saved = history.findReversePatches(id, 31, 32).get(0).getPatchJson();
                    assertEquals(backend, id == 9, saved.contains("_snapshotSha256"));
                    var current = article(id, 32, "Before");
                    current.setContent(longText);
                    current.setMarkdown(longText);
                    var restored = service.loadVersion(id, 30, current);
                    assertEquals("old", restored.getKeywords());
                    assertEquals(oldBody, restored.getContent());
                }
            }
        }
    }

    @Test
    public void restoreAcrossVerifiedCheckpoints() throws Exception {
        try (var db = InMemoryZrLogDatabase.openSqlite()) {
            var service = newService(db.dataSource());
            var history = new LogVersionRepository(db.dataSource());
            db.execute(
                    "insert into log(logId,title,content,markdown,version,typeId,rubbish,privacy,canComment,recommended) values(8,'Title 0','<p>0</p>','Body 0',0,2,false,false,true,false)");
            for (int version = 1; version <= 96; version++) {
                final int next = version;
                service.write(
                        write -> {
                            var row = write.articles().findById(8L).orElseThrow();
                            var before = service.beforeUpdate(row);
                            row.setTitle("Title " + next);
                            row.setContent("<p>" + next + "</p>");
                            row.setMarkdown("Body " + next);
                            assertTrue(write.articles().update(row));
                            service.recordReversePatch(write, before, row, 1);
                            return null;
                        });
            }
            var current = article(8, 96, "Title 96");
            current.setContent("<p>96</p>");
            current.setMarkdown("Body 96");
            current.setDigest(null);
            assertEquals(
                    3,
                    ((Number)
                                    db.scalar(
                                            "select count(*) from log_version where log_id=8 and patch_json like '%_snapshotSha256%'"))
                            .intValue());
            assertEquals(32, history.findReversePatches(8, 0, 32).size());
            for (int target : List.of(0, 1, 30, 31, 32, 33, 63, 64, 95)) {
                var restored = service.loadVersion(8, target, current);
                assertEquals(Integer.valueOf(target), restored.getVersion());
                assertEquals("Title " + target, restored.getTitle());
                assertEquals("<p>" + target + "</p>", restored.getContent());
                assertEquals("Body " + target, restored.getMarkdown());
                assertEquals(Long.valueOf(2), restored.getTypeId());
                assertNull(restored.getDigest());
            }
            assertEquals("Title 96", current.getTitle());
            db.execute(
                    "update log_version set patch_json=replace(patch_json,'Title 31','damaged') where log_id=8 and article_version=32");
            assertThrows(NotFindDbEntryException.class, () -> service.loadVersion(8, 1, current));
            var recent = article(8, 32, "Title 32");
            assertThrows(NotFindDbEntryException.class, () -> service.loadVersion(8, 31, recent));
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    public void shouldBuildReversePatchForChangedSnapshotFields() throws Exception {
        ArticleVersionService service = newService(null);
        Method method =
                method("buildReversePatch", ArticleVersionService.Revision.class, Log.class);
        Log oldLog = new Log();
        oldLog.setTitle("hello old world");
        oldLog.setContent("same");
        oldLog.setTypeId(2);
        oldLog.setEditorType("markdown");
        Log newLog = new Log();
        newLog.setTitle("hello new world");
        newLog.setContent("same");
        newLog.setTypeId(3);
        newLog.setEditorType("rich");

        Map<String, Object> patch =
                (Map<String, Object>) method.invoke(service, service.beforeUpdate(oldLog), newLog);

        assertEquals(3, patch.size());
        assertTrue(patch.containsKey("title"));
        assertTrue(patch.containsKey("typeId"));
        assertTrue(patch.containsKey("editorType"));
        assertFalse(patch.containsKey("content"));
        Map<String, Object> titlePatch = (Map<String, Object>) patch.get("title");
        assertEquals("text", titlePatch.get("type"));
        assertEquals("old", titlePatch.get("oldMiddle"));
        assertEquals(6, titlePatch.get("prefixLength"));
        assertEquals(6, titlePatch.get("suffixLength"));
        assertEquals(Map.of("type", "value", "old", 2), patch.get("typeId"));
        Map<String, Object> editorTypePatch = (Map<String, Object>) patch.get("editorType");
        assertEquals("text", editorTypePatch.get("type"));
        assertEquals("markdown", editorTypePatch.get("oldMiddle"));
    }

    @Test
    public void shouldApplyReversePatchToArticleSnapshot() throws Exception {
        ArticleVersionService service = newService(null);
        LoadEditArticleResponse article = article(9, 4, "hello new world");
        article.setContent("new content");
        article.setTypeId(3L);
        article.setCanComment(false);
        article.setRecommended(false);
        article.setPrivacy(true);
        article.setRubbish(true);
        article.setEditorType("rich");
        Method method = method("applyReversePatch", LoadEditArticleResponse.class, String.class);

        method.invoke(
                service,
                article,
                "{"
                        + "\"title\":{\"type\":\"text\",\"prefixLength\":6,\"suffixLength\":6,\"oldMiddle\":\"old\"},"
                        + "\"content\":{\"type\":\"value\",\"old\":\"old content\"},"
                        + "\"typeId\":{\"type\":\"value\",\"old\":2},"
                        + "\"canComment\":{\"type\":\"value\",\"old\":true},"
                        + "\"recommended\":{\"type\":\"value\",\"old\":true},"
                        + "\"privacy\":{\"type\":\"value\",\"old\":false},"
                        + "\"rubbish\":{\"type\":\"value\",\"old\":false},"
                        + "\"editorType\":{\"type\":\"value\",\"old\":\"markdown\"}"
                        + "}");

        assertEquals("hello old world", article.getTitle());
        assertEquals("old content", article.getContent());
        assertEquals(Long.valueOf(2), article.getTypeId());
        assertTrue(article.isCanComment());
        assertTrue(article.isRecommended());
        assertFalse(article.isPrivacy());
        assertFalse(article.isRubbish());
        assertEquals("markdown", article.getEditorType());
    }

    @Test
    public void historicalNullArrangementPatchRestoresDefaultInsteadOfPreservingCurrentPlugin()
            throws Exception {
        ArticleVersionService service = newService(null);
        LoadEditArticleResponse article = article(9, 4, "Layout");
        article.setArrange_plugin("retro-runtime");
        method("applyReversePatch", LoadEditArticleResponse.class, String.class)
                .invoke(service, article, "{\"arrange_plugin\":{\"type\":\"value\",\"old\":null}}");
        assertEquals("", article.getArrange_plugin());
    }

    @Test
    public void shouldHandlePrivateValueConversionHelpers() throws Exception {
        Method applyTextReversePatch = method("applyTextReversePatch", String.class, Map.class);
        Method toInteger = method("toInteger", Object.class);
        Method toBoolean = method("toBoolean", Object.class);
        Method toStringValue = method("toStringValue", Object.class);

        assertEquals(
                "hello old world",
                applyTextReversePatch.invoke(
                        null,
                        "hello new world",
                        Map.of("prefixLength", 6, "suffixLength", 6, "oldMiddle", "old")));
        assertEquals("old", applyTextReversePatch.invoke(null, null, Map.of("oldMiddle", "old")));
        assertEquals(7, toInteger.invoke(null, 7L));
        assertEquals(8, toInteger.invoke(null, "8"));
        assertNull(toInteger.invoke(null, new Object[] {null}));
        assertEquals(true, toBoolean.invoke(null, "true"));
        assertEquals(false, toBoolean.invoke(null, false));
        assertNull(toBoolean.invoke(null, new Object[] {null}));
        assertEquals("text", toStringValue.invoke(null, "text"));
        assertNull(toStringValue.invoke(null, new Object[] {null}));
    }

    @Test
    public void historyMustConnectToTheLoadedSnapshot() throws Exception {
        for (boolean sqlite : List.of(false, true)) {
            try (var db =
                    sqlite ? InMemoryZrLogDatabase.openSqlite() : InMemoryZrLogDatabase.open()) {
                var service = newService(db.dataSource());
                var history = new LogVersionRepository(db.dataSource());
                var current = article(6, 7, "Published");
                var now = new java.util.Date();
                history.savePatch(6, 6, "{\"title\":\"Five\"}", 1, "Five", now, 5);
                assertThrows(
                        NotFindDbEntryException.class, () -> service.loadVersion(6, 5, current));
                db.execute("insert into log(logId,title,version,sticky) values(6,'Published',6,0)");
                var articles = new AdminLogRepository(db.dataSource());
                Log row = articles.findById(6L).orElseThrow();
                var before = service.beforeUpdate(row);
                row.setSticky(1);
                assertTrue(articles.update(row));
                service.write(
                        write -> {
                            service.recordReversePatch(write, before, row, 1);
                            return null;
                        });
                assertEquals(
                        "{}",
                        db.scalar(
                                "select patch_json from log_version where log_id=6 and article_version=7"));
                history.savePatch(6, 8, "{\"content\":\"Later\"}", 1, "Later", now, 7);
                var old = service.loadVersion(6, 5, current);
                assertEquals("Five", old.getTitle());
                assertEquals("content", old.getContent());
                assertEquals("Published", current.getTitle());
                history.savePatch(6, 5, "{}", 1, "Wrong base", now, 3);
                assertThrows(
                        NotFindDbEntryException.class, () -> service.loadVersion(6, 4, current));
            }
        }
    }

    @Test
    public void retriesAfterSqliteHasAlreadyRolledBackTheTransaction() throws Exception {
        try (var db = InMemoryZrLogDatabase.openSqlite()) {
            db.execute("insert into log(logId,title,version,sticky) values(6,'Published',6,0)");
            db.execute(
                    "create trigger abort_revision before update on log when new.logId=6"
                            + " begin select raise(rollback,'aborted by SQLite'); end");
            var history = new LogVersionRepository(db.dataSource());
            LogVersionRepository.Change<Boolean> update =
                    write -> {
                        var article = write.articles().findById(6L).orElseThrow();
                        article.setTitle("Retried");
                        return write.articles().update(article);
                    };
            SQLException failure = assertThrows(SQLException.class, () -> history.write(update));
            assertTrue(failure.getMessage().contains("aborted by SQLite"));
            assertEquals("Published", db.scalar("select title from log where logId=6"));
            db.execute("drop trigger abort_revision");
            assertTrue(history.write(update));
            assertEquals("Retried", db.scalar("select title from log where logId=6"));
        }
    }

    @Test
    public void refusesToConstructOlderContentFromDamagedPatches() throws Exception {
        try (var db = InMemoryZrLogDatabase.openSqlite()) {
            var service = newService(db.dataSource());
            var history = new LogVersionRepository(db.dataSource());
            for (String patch :
                    List.of(
                            "",
                            "null",
                            "{",
                            "{\"content\":{\"type\":\"unknown\"}}",
                            "{\"content\":{\"type\":\"text\",\"prefixLength\":1.9,\"oldMiddle\":\"old\"}}",
                            "{\"content\":{\"type\":\"text\",\"suffixLength\":4294967297,\"oldMiddle\":\"old\"}}",
                            "{\"content\":{\"type\":\"text\",\"oldMiddle\":{}}}",
                            "{\"content\":{\"type\":\"text\",\"prefixLength\":10,\"suffixLength\":1,\"oldMiddle\":\"old\"}}",
                            "{\"content\":{\"type\":\"text\",\"prefixLength\":-1}}",
                            "{\"privacy\":{\"type\":\"value\"}}",
                            "{\"privacy\":{\"type\":\"value\",\"old\":\"unknown\"}}",
                            "{\"rubbish\":{\"type\":\"value\",\"old\":2}}",
                            "{\"_autoDigest\":\"false\"}")) {
                history.savePatch(6, 7, patch, 1, "Previous", new java.util.Date(), 6);
                var current = article(6, 7, "Current");
                assertThrows(
                        NotFindDbEntryException.class, () -> service.loadVersion(6, 6, current));
                assertEquals("content", current.getContent());
                history.deleteByLogIdAndArticleVersion(6, 7);
            }
        }
    }

    @Test
    public void shouldCompareCurrentVersionWithoutLoadingReversePatches() throws Exception {
        FakeAdminArticleService fake = fakeArticleService(article(5, 3, "Current"), null);
        ArticleVersionService service = newService(null);

        ArticleVersionCompareResponse response =
                new ArticleRevisionService(fake.queries, service, fake)
                        .compare(null, 5, 3, 3, null);

        assertEquals(Integer.valueOf(3), response.getFromVersion());
        assertEquals(Integer.valueOf(3), response.getToVersion());
        assertSame(fake.queries.current, response.getFromArticle());
        assertSame(fake.queries.current, response.getToArticle());
        assertEquals(List.of(), response.getChangedFields());
        assertEquals("5", fake.queries.loadedId);
    }

    @Test
    public void shouldRollbackToCurrentVersionThroughInjectedArticleService() throws Exception {
        FakeAdminArticleService fake = fakeArticleService(article(6, 4, "Rollback"), null);
        ArticleVersionService service = newService(null);
        ArticleVersionRollbackRequest request = new ArticleVersionRollbackRequest();
        request.setLogId(6);
        request.setVersion(5);
        request.setTargetVersion(4);

        CreateOrUpdateArticleResponse response =
                new ArticleRevisionService(fake.queries, service, fake)
                        .rollback(null, request, null);

        assertEquals(Long.valueOf(6), response.getLogId());
        assertEquals(Integer.valueOf(6), fake.updatedRequest.getLogId());
        assertEquals(Integer.valueOf(5), fake.updatedRequest.getVersion());
        assertEquals("Rollback", fake.updatedRequest.getTitle());
        assertEquals(Long.valueOf(2), fake.updatedRequest.getTypeId());
    }

    @Test
    public void shouldRejectRollbackMissingVersionInputs() throws Exception {
        ArticleVersionService service = newService(null);
        ArticleVersionRollbackRequest request = new ArticleVersionRollbackRequest();
        request.setLogId(1);
        request.setVersion(1);

        assertThrows(
                ArgsException.class,
                () ->
                        new ArticleRevisionService(null, service, null)
                                .rollback(null, request, null));
    }

    private static class FakeAdminArticleService extends AdminArticleService {
        private final FakeArticleQueryService queries = new FakeArticleQueryService();
        private UpdateArticleRequest updatedRequest;

        private FakeAdminArticleService(DataSourceWrapper testDataSource) {
            super(
                    () -> null,
                    AccountServicesFixture.component(testDataSource).permissions(),
                    AccountServicesFixture.component(testDataSource).identities(),
                    AccountServicesFixture.component(testDataSource).preferences(),
                    newService(testDataSource),
                    new ArticlePinningService(
                            () -> new AdminLogRepository(testDataSource),
                            ApplicationServicesFixture.locks(testDataSource)),
                    () -> new AdminLogRepository(testDataSource),
                    ApplicationServicesFixture.locks(testDataSource),
                    ApplicationServicesFixture.cacheRefresh(null, null));
        }

        @Override
        public CreateOrUpdateArticleResponse restore(
                com.zrlog.data.security.AccountAccess actor,
                UpdateArticleRequest updateArticleRequest,
                boolean automatic)
                throws SQLException {
            updatedRequest = updateArticleRequest;
            CreateOrUpdateArticleResponse response = new CreateOrUpdateArticleResponse();
            response.setLogId(updateArticleRequest.getLogId().longValue());
            response.setPrivacy(updateArticleRequest.isPrivacy());
            response.setRubbish(updateArticleRequest.isRubbish());
            return response;
        }
    }

    private static class FakeArticleQueryService extends ArticleQueryService {
        private LoadEditArticleResponse current;
        private String loadedId;

        FakeArticleQueryService() {
            super(null, () -> null, null, null, null, null);
        }

        @Override
        public LoadEditArticleResponse loadDetail(
                com.zrlog.data.security.AccountAccess actor, String id, HttpRequest request) {
            loadedId = id;
            return current;
        }
    }
}

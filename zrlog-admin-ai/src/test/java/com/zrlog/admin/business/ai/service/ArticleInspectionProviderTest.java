package com.zrlog.admin.business.ai.service;

import static org.junit.Assert.*;

import com.google.gson.Gson;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.zrlog.admin.business.automation.TaskExecutionContext;
import com.zrlog.admin.business.exception.PermissionErrorException;
import com.zrlog.admin.support.AccountServicesFixture;
import com.zrlog.admin.support.InMemoryZrLogDatabase;
import com.zrlog.data.repository.WebSiteRepository;
import java.net.URI;
import java.nio.file.Files;
import java.time.LocalDate;
import java.util.List;
import org.junit.Test;

public class ArticleInspectionProviderTest {
    private static final String TYPE = ArticleInspectionProvider.TYPE;

    @org.junit.Rule
    public org.junit.rules.TemporaryFolder folder = new org.junit.rules.TemporaryFolder();

    @Test
    public void localFilesOnlyAndRestoredFilesClearTheFinding() throws Exception {
        var root = folder.newFolder("attached").toPath();
        var site = URI.create("https://example.test/blog");
        var file = Files.createDirectories(root.resolve("images")).resolve("湖 畔+.png");
        String local = "/blog/attached/images/%E6%B9%96%20%E7%95%94+.png?x=2#hero";
        assertTrue(ArticleInspection.missing(local, site, root));
        assertTrue(ArticleInspection.missing("https://example.test" + local, site, root));
        Files.writeString(file, "sample");
        assertFalse(ArticleInspection.missing(local, site, root));
        assertFalse(ArticleInspection.missing("/attached/images/湖%20畔+.png", site, root));
        for (String other :
                List.of(
                        "//cdn.example/attached/absent.png",
                        "https://example.test:444/attached/absent.png",
                        "https://elsewhere.test/attached/absent.png",
                        "data:image/png;base64,AAAA",
                        "/assets/absent.png",
                        "/attached/%2e%2e/private.png",
                        "/attached/a%5Cb.png",
                        "/attached/invalid%XX.png",
                        "/attached/.hidden.png")) {
            assertFalse(other, ArticleInspection.missing(other, site, root));
        }
    }

    @Test
    public void checksLateElementsAndResolvesAnchorsAcrossTheFullArticle() throws Exception {
        var root = folder.newFolder("longform").toPath();
        var site = URI.create("https://example.test");
        var article = new com.zrlog.data.dto.ArticleBasicDTO();
        article.setTitle("Walk");
        article.setDigest("Summary");
        String start = "<h2 id='start'>Walk</h2><a href='#end'>end</a><img src='/assets/a' alt=''>";
        String text = start + "湖".repeat(31998 - start.length()) + "<a href='#start'>back</a>";
        String end = "<a name='end'></a><script>const x = '<img>';</script>";
        article.setContent(text + "🌿".repeat(100000) + end);
        assertTrue(ArticleInspection.inspect(article, site, root).isEmpty());
        article.setContent(
                article.getContent()
                        + "<h4>Late</h4><img src='/attached/missing.png'><a href='#lost'>lost</a>");
        var result = ArticleInspection.inspect(article, site, root);
        assertEquals(Integer.valueOf(2), result.get("imageFile"));
        assertEquals(Integer.valueOf(2), result.get("alt"));
        assertEquals(Integer.valueOf(2), result.get("heading"));
        assertEquals(Integer.valueOf(3), result.get("anchor"));
        article.setContent(start + "🌿".repeat(256000) + end);
        var partial = ArticleInspection.inspect(article, site, root);
        assertEquals(java.util.Set.of("partial"), partial.keySet());
    }

    @Test
    public void longReadsRecheckOwnershipVisibilityAndVersion() throws Exception {
        for (String backend : List.of("h2", "sqlite", "web-api")) {
            try (var db =
                    backend.equals("sqlite")
                            ? InMemoryZrLogDatabase.openSqlite()
                            : backend.equals("web-api")
                                    ? InMemoryZrLogDatabase.openWebApi()
                                    : InMemoryZrLogDatabase.open()) {
                var actor = AccountServicesFixture.component(db.dataSource());
                var service =
                        ContentToolsFixture.from(db.config())
                                .knowledge(
                                        actor.requestIdentity().current(),
                                        java.util.Set.of("articles:read"),
                                        "en_US");
                String html = "<p>" + "湖畔".repeat(51000) + "</p><a href='#missing'>tail</a>";
                var start = LocalDate.now().minusDays(6);
                db.execute(
                        "insert into log(logId,userId,typeId,title,digest,content,privacy,rubbish,version,last_update_date) values(1,1,1,'walk','text',?,false,false,4,?)",
                        html,
                        start + " 00:00:00");
                var row = service.recentPublicArticles(start, 1).get(0);
                assertEquals(32001, row.getContent().length());
                assertEquals(html, service.inspectionArticle(row, start).getContent());
                for (String change :
                        List.of(
                                "version=5",
                                "version=4,privacy=true",
                                "privacy=false,rubbish=true",
                                "rubbish=false,userId=2")) {
                    db.execute("update log set " + change + " where logId=1");
                    assertNull(service.inspectionArticle(row, start));
                }
            }
        }
    }

    @Test
    public void inspectsOnlyRecentPublicPostsAndHonorsExclusions() throws Exception {
        for (boolean sqlite : List.of(false, true)) {
            try (var db =
                    sqlite ? InMemoryZrLogDatabase.openSqlite() : InMemoryZrLogDatabase.open()) {
                var actor = AccountServicesFixture.component(db.dataSource());
                var owner = actor.requestIdentity().current();
                var provider =
                        new ArticleInspectionProvider(
                                AIServiceDependencies.config(db.dataSource()),
                                ContentToolsFixture.from(db.config()),
                                actor.identities(),
                                actor.preferences(),
                                actor.backend());
                var context =
                        new TaskExecutionContext(
                                "run", owner, Long.MAX_VALUE, System::currentTimeMillis, () -> {});
                var params = new JsonObject();
                assertEquals("weekly", provider.definitions().get(0).defaultSchedule.kind);
                assertTrue(provider.systemDefinitions().isEmpty());
                for (int i = 1; i <= 5; i++) {
                    db.execute(
                            "insert into log(logId,userId,typeId,title,digest,content,privacy,rubbish,last_update_date) values(?,?,?,?,?,?,?,?,?)",
                            i,
                            i == 2 ? 2 : 1,
                            1,
                            "private-title-" + i,
                            "",
                            "<h4>X</h4><img><img data-src='/attached/absent-private-name.png'><a href='#lost'>secret-body</a>",
                            i == 3,
                            i == 4,
                            LocalDate.now().minusDays(i == 5 ? 7 : 6) + " 00:00:00");
                }
                db.execute("update log set thumbnail='/attached/absent-cover-name.png'");
                params.addProperty("ignore", "1.alt, 1.alt");
                var normalized = provider.prepare(TYPE, params, owner);
                assertEquals("1.alt", normalized.get("ignore").getAsString());
                var report = provider.execute(TYPE, normalized, context);
                assertTrue(report.notifyOwner);
                assertEquals(1, report.children.size());
                var issue = report.children.get(0);
                assertEquals("/article-edit?id=1", issue.actionPath);
                for (var code : List.of("1.heading", "1.digest", "1.image", "1.anchor"))
                    assertTrue(issue.text, issue.text.contains(code));
                assertFalse(issue.text.contains("1.alt"));
                assertTrue(issue.text, issue.text.contains("1.imageFile"));
                assertTrue(issue.text, issue.text.contains("1.coverFile"));
                var stored = new Gson().toJson(report);
                assertFalse(stored.contains("private-title"));
                assertFalse(stored.contains("secret-body"));
                assertFalse(stored.contains("absent-"));
                params.addProperty("ignore", "1.imageFile, 1.coverFile");
                var ignored =
                        provider.execute(TYPE, provider.prepare(TYPE, params, owner), context);
                assertFalse(ignored.children.get(0).text.contains("1.imageFile"));
                assertFalse(ignored.children.get(0).text.contains("1.coverFile"));
                db.execute(
                        "update log set digest=?,content=?,thumbnail='' where logId=1",
                        "Summary",
                        "<h2 id='found'>Correct</h2><img alt='' src='/file.jpg'><a href='#found'>Here</a>");
                assertTrue(provider.execute(TYPE, normalized, context).children.isEmpty());
                params.addProperty("ignore", "1.wrong");
                assertThrows(
                        IllegalArgumentException.class,
                        () -> provider.prepare(TYPE, params, owner));
                actor.preferences()
                        .update(
                                owner,
                                JsonParser.parseString(
                                                "{\"assistant\":{\"knowledgeScope\":\"off\"}}")
                                        .getAsJsonObject());
                assertThrows(
                        PermissionErrorException.class,
                        () -> provider.execute(TYPE, normalized, context));
            }
        }
    }

    @Test
    public void checksSwitchAgainBeforeReturningResults() throws Exception {
        try (var db = InMemoryZrLogDatabase.open()) {
            var actor = AccountServicesFixture.component(db.dataSource());
            var provider =
                    new ArticleInspectionProvider(
                            AIServiceDependencies.config(db.dataSource()),
                            ContentToolsFixture.from(db.config()),
                            actor.identities(),
                            actor.preferences(),
                            actor.backend());
            var checks = new java.util.concurrent.atomic.AtomicInteger();
            var context =
                    new TaskExecutionContext(
                            "run",
                            actor.requestIdentity().current(),
                            Long.MAX_VALUE,
                            System::currentTimeMillis,
                            () -> {
                                if (checks.incrementAndGet() == 2)
                                    new WebSiteRepository(db.dataSource())
                                            .updateByKV("ai_enabled", "false");
                            });
            assertThrows(
                    PermissionErrorException.class,
                    () -> provider.execute(TYPE, new JsonObject(), context));
            assertEquals(2, checks.get());
            assertFalse(provider.definitions().get(0).available);
        }
    }
}

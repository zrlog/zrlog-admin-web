package com.zrlog.admin.business.service;

import static org.junit.Assert.*;

import com.google.gson.JsonParser;
import com.hibegin.common.dao.DataSourceWrapper;
import com.zrlog.admin.business.exception.PermissionErrorException;
import com.zrlog.admin.business.knowledge.KnowledgeModels.ArticleResult;
import com.zrlog.admin.business.knowledge.KnowledgeModels.Options;
import com.zrlog.admin.business.knowledge.KnowledgeModels.SearchResult;
import com.zrlog.admin.business.knowledge.KnowledgeModels.Source;
import com.zrlog.admin.business.knowledge.KnowledgeService;
import com.zrlog.admin.support.InMemoryZrLogDatabase;
import com.zrlog.data.repository.LogRepository;
import com.zrlog.data.repository.UserRepository;
import com.zrlog.data.security.AccountAccess;
import com.zrlog.data.security.ArticleAccess;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.Test;

@org.junit.runner.RunWith(org.junit.runners.Parameterized.class)
public class KnowledgeServiceTest {
    private final boolean sqlite;

    public KnowledgeServiceTest(boolean sqlite) {
        this.sqlite = sqlite;
    }

    @org.junit.runners.Parameterized.Parameters(name = "sqlite={0}")
    public static Boolean[] databases() {
        return new Boolean[] {false, true};
    }

    private InMemoryZrLogDatabase database() throws Exception {
        return sqlite ? InMemoryZrLogDatabase.openSqlite() : InMemoryZrLogDatabase.open();
    }

    private KnowledgeService service(
            int user, Set<String> scopes, DataSourceWrapper testDataSource) {
        return new KnowledgeService(
                () -> {
                    try {
                        return AccountAccess.from(
                                new UserRepository(testDataSource).loadById((long) user));
                    } catch (Exception e) {
                        throw new RuntimeException(e);
                    }
                },
                scopes,
                () -> "https://blog.example/sub",
                () -> false,
                () -> new LogRepository(testDataSource));
    }

    private void seed(InMemoryZrLogDatabase db) throws Exception {
        db.execute("insert into user(userId,userName,role) values(?,?,?)", 2, "writer", "author");
        for (int id = 1; id <= 6; id++)
            db.execute(
                    "insert into log(logId,userId,typeId,title,alias,digest,markdown,content,rubbish,privacy) values(?,?,?,?,?,?,?,?,?,?)",
                    id,
                    id <= 3 ? 1 : 2,
                    1,
                    "article " + id,
                    "article-" + id,
                    "<b>digest</b>",
                    "body 100%_literal " + id,
                    "<p>html</p>",
                    id == 2 || id == 5,
                    id == 3 || id == 6);
    }

    private SearchResult search(KnowledgeService service, String args) throws Exception {
        return (SearchResult)
                service.call("search_articles", JsonParser.parseString(args).getAsJsonObject());
    }

    private ArticleResult read(KnowledgeService service, int id) throws Exception {
        return (ArticleResult)
                service.call(
                        "read_article",
                        JsonParser.parseString("{\"id\":" + id + "}").getAsJsonObject());
    }

    @Test
    public void rolesAndScopesFilterBeforePaginationAndMatchRead() throws Exception {
        try (InMemoryZrLogDatabase db = database()) {
            seed(db);
            for (String role : List.of("owner", "admin", "editor", "author", "contributor")) {
                db.execute("update user set role=? where userId=1", role);
                for (boolean all : List.of(false, true))
                    for (boolean drafts : List.of(false, true))
                        for (boolean privateArticles : List.of(false, true)) {
                            Options options = new Options();
                            options.allArticles = all;
                            options.drafts = drafts;
                            options.privateArticles = privateArticles;
                            KnowledgeService service =
                                    service(1, options.scopes(), db.dataSource());
                            List<Long> ids = new ArrayList<>();
                            Integer offset = 0;
                            while (offset != null) {
                                SearchResult page =
                                        search(service, "{\"limit\":1,\"offset\":" + offset + "}");
                                for (Source s : page.articles) ids.add(s.id);
                                offset = page.nextOffset;
                            }
                            AccountAccess account =
                                    AccountAccess.from(
                                            new UserRepository(db.dataSource()).loadById(1L));
                            for (int id = 1; id <= 6; id++) {
                                boolean expected =
                                        ArticleAccess.canRead(
                                                account,
                                                options.scopes(),
                                                id <= 3 ? 1 : 2,
                                                id == 2 || id == 5,
                                                id == 3 || id == 6);
                                assertEquals(role + " id=" + id, expected, ids.contains((long) id));
                                if (expected) assertEquals(id, read(service, id).source.id);
                                else {
                                    final int denied = id;
                                    assertEquals(
                                            "Article unavailable",
                                            assertThrows(
                                                            IllegalArgumentException.class,
                                                            () -> read(service, denied))
                                                    .getMessage());
                                }
                            }
                        }
            }
        }
    }

    @Test
    public void sourceUrlsFollowInjectedStaticModeWithoutGlobalConfig() throws Exception {
        try (InMemoryZrLogDatabase db = database()) {
            seed(db);
            var staticHtml = new AtomicBoolean(false);
            KnowledgeService service =
                    new KnowledgeService(
                            () -> {
                                try {
                                    return AccountAccess.from(
                                            new UserRepository(db.dataSource()).loadById(1L));
                                } catch (Exception e) {
                                    throw new RuntimeException(e);
                                }
                            },
                            Set.of("articles:read", "articles:read_drafts"),
                            () -> "https://blog.example/sub",
                            staticHtml::get,
                            () -> new LogRepository(db.dataSource()));
            assertEquals("https://blog.example/sub/article-1", read(service, 1).source.url);
            staticHtml.set(true);
            assertEquals("https://blog.example/sub/article-1.html", read(service, 1).source.url);
            assertEquals(
                    "https://blog.example/sub/admin/article-edit?previewMode=true&id=2",
                    read(service, 2).source.url);
        }
    }

    @Test
    public void styleSamplesArePersonalEvenWhenAllContentIsAuthorized() throws Exception {
        try (var db = database()) {
            seed(db);
            var admin =
                    service(
                            1,
                            Set.of(
                                    "articles:read",
                                    "articles:all",
                                    "articles:read_private",
                                    "articles:read_drafts"),
                            db.dataSource());
            assertEquals(1, admin.styleSamples(0).articles.size());
            assertTrue(admin.styleSamples(4).articles.isEmpty());
            assertTrue(admin.styleSamples(2).articles.isEmpty());
            var writer = service(2, Set.of("articles:read"), db.dataSource());
            assertTrue(writer.styleSamples(1).articles.isEmpty());
            db.execute("update log set markdown=? where logId=4", "字".repeat(13000));
            assertEquals(12000, writer.styleSamples(4).articles.get(0).excerpt.length());
            db.execute("update log set privacy=? where logId=4", true);
            assertTrue(writer.styleSamples(4).articles.isEmpty());
        }
    }

    @Test
    public void filtersRepositoryTimestampsByCalendarDay() throws Exception {
        try (var db = database()) {
            seed(db);
            db.execute("update log set last_update_date=? where logId=1", "2024-02-29 00:00:00");
            var owner = service(1, Set.of("articles:read"), db.dataSource());
            var other = service(2, Set.of("articles:read"), db.dataSource());
            String old = "{\"updatedBefore\":\"2024-03-01\"}";
            assertEquals(1, search(owner, old).articles.size());
            var repo = new LogRepository(db.dataSource());
            var log = repo.loadById(1L);
            log.setTitle("Updated via repository");
            repo.update(log);
            var today = log.getUpdatedAt().toLocalDateTime().toLocalDate();
            String current =
                    "{\"query\":\"repository\",\"updatedFrom\":\""
                            + today
                            + "\",\"updatedBefore\":\""
                            + today.plusDays(1)
                            + "\"}";
            assertTrue(search(owner, old).articles.isEmpty());
            assertEquals(1, search(owner, current).articles.size());
            assertTrue(search(other, current).articles.isEmpty());
        }
    }

    @Test
    public void searchByModificationDateRespectsAccessAndDateBounds() throws Exception {
        try (var db = database()) {
            seed(db);
            db.execute("update log set last_update_date=?", "2024-02-29 00:00:00");
            db.execute("update log set last_update_date=? where logId=4", "2024-03-01 00:00:00");
            var own = service(1, Set.of("articles:read"), db.dataSource());
            var all = service(1, Set.of("articles:read", "articles:all"), db.dataSource());
            String period =
                    "{\"query\":\"literal\",\"updatedFrom\":\"2024-02-29\",\"updatedBefore\":\"2024-03-01\"}";
            var results = search(all, period).articles;
            assertEquals(1, results.size());
            assertEquals(1L, results.get(0).id);
            assertEquals(0, search(all, period.replace("literal", "missing")).articles.size());
            assertEquals(0, search(own, "{\"updatedFrom\":\"2024-03-01\"}").articles.size());
            assertEquals(4L, search(all, "{\"updatedFrom\":\"2024-03-01\"}").articles.get(0).id);
            for (String date : List.of("2024-03-01", "2025-01-01", "2024-02-30", "2024-2-29", ""))
                assertThrows(
                        IllegalArgumentException.class,
                        () -> search(all, period.replace("2024-02-29", date)));
        }
    }

    @Test
    public void literalSearchBoundedInputsAndChunkedContent() throws Exception {
        try (InMemoryZrLogDatabase db = database()) {
            seed(db);
            KnowledgeService service = service(1, Set.of("articles:read"), db.dataSource());
            assertEquals(1, search(service, "{\"query\":\"100%_literal\"}").articles.size());
            assertEquals(0, search(service, "{\"query\":\"100%_missing\"}").articles.size());
            assertEquals(0, search(service, "{\"query\":\"' OR 1=1 --\"}").articles.size());
            assertEquals("digest", search(service, "{}").articles.get(0).excerpt);
            ArticleResult part =
                    (ArticleResult)
                            service.call(
                                    "read_article",
                                    JsonParser.parseString("{\"id\":1,\"length\":4}")
                                            .getAsJsonObject());
            assertEquals("body", part.content);
            assertEquals(Integer.valueOf(4), part.nextOffset);
            assertTrue(part.source.url.startsWith("https://blog.example/sub/"));
            for (String args :
                    List.of(
                            "{\"limit\":11}",
                            "{\"limit\":1.1}",
                            "{\"limit\":\"1\"}",
                            "{\"offset\":-1}",
                            "{\"query\":null}",
                            "{\"sql\":\"select\"}"))
                assertThrows(IllegalArgumentException.class, () -> search(service, args));
            assertEquals(
                    "Article unavailable",
                    assertThrows(IllegalArgumentException.class, () -> read(service, 999))
                            .getMessage());
            db.execute("update user set enabled=? where userId=1", false);
            assertThrows(PermissionErrorException.class, () -> search(service, "{}"));
        }
    }
}

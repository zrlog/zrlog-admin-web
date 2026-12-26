package com.zrlog.admin.business.service;

import static org.junit.Assert.*;

import com.google.gson.Gson;
import com.google.gson.JsonObject;
import com.hibegin.common.dao.dto.PageRequestImpl;
import com.hibegin.http.server.api.HttpRequest;
import com.zrlog.admin.business.ai.service.AIConversationService;
import com.zrlog.admin.business.exception.ArticleMissingTitleException;
import com.zrlog.admin.business.exception.ArticleMissingTypeException;
import com.zrlog.admin.business.exception.UpdateArticleExpireException;
import com.zrlog.admin.business.rest.request.ArticleVersionRollbackRequest;
import com.zrlog.admin.business.rest.request.CreateArticleRequest;
import com.zrlog.admin.business.rest.request.UpdateArticleRequest;
import com.zrlog.admin.business.rest.response.*;
import com.zrlog.admin.support.AccountServicesFixture;
import com.zrlog.admin.support.ApplicationServicesFixture;
import com.zrlog.admin.support.InMemoryZrLogDatabase;
import com.zrlog.admin.web.di.account.AccountComponent;
import com.zrlog.admin.web.di.ai.AIComponent;
import com.zrlog.admin.web.di.content.ContentComponent;
import com.zrlog.common.exception.ArgsException;
import com.zrlog.common.vo.AdminTokenVO;
import com.zrlog.data.repository.LogRepository;
import java.lang.reflect.Proxy;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.Test;

public class AdminArticleServiceDatabaseTest {

    private static final Executor DIRECT_EXECUTOR = Runnable::run;

    private static CreateArticleRequest article(String title, String alias) {
        return article(title, alias, false, false);
    }

    private static CreateArticleRequest article(
            String title, String alias, boolean privacy, boolean rubbish) {
        CreateArticleRequest request = new CreateArticleRequest();
        request.setTitle(title);
        request.setAlias(alias);
        request.setContent("<p>" + title + " content</p>");
        request.setMarkdown(title + " markdown");
        request.setKeywords("java,zrlog");
        request.setTypeId(1L);
        request.setCanComment(true);
        request.setRecommended(false);
        request.setPrivacy(privacy);
        request.setRubbish(rubbish);
        request.setEditorType("markdown");
        return request;
    }

    private static UpdateArticleRequest updateArticle(
            int logId, int version, String title, String alias) {
        UpdateArticleRequest request = new UpdateArticleRequest();
        request.setLogId(logId);
        request.setVersion(version);
        request.setTitle(title);
        request.setAlias(alias);
        request.setContent("<p>" + title + " updated</p>");
        request.setMarkdown(title + " updated markdown");
        request.setDigest("Updated digest");
        request.setKeywords("updated,zrlog");
        request.setTypeId(1L);
        request.setCanComment(false);
        request.setRecommended(true);
        request.setPrivacy(true);
        request.setRubbish(false);
        request.setEditorType("markdown");
        return request;
    }

    private static AdminTokenVO token() {
        AdminTokenVO token = new AdminTokenVO();
        token.setUserId(1);
        token.setSessionId("session-1");
        token.setProtocol("http");
        return token;
    }

    private static HttpRequest request() {
        Map<String, Object> attrs = new HashMap<>();
        return (HttpRequest)
                Proxy.newProxyInstance(
                        AdminArticleServiceDatabaseTest.class.getClassLoader(),
                        new Class[] {HttpRequest.class},
                        (proxy, method, args) -> {
                            switch (method.getName()) {
                                case "getHeader":
                                    return "Host".equals(args[0]) ? "localhost:18080" : null;
                                case "getUri":
                                    return "/admin/article-edit";
                                case "getContextPath":
                                    return "/";
                                case "getScheme":
                                    return "http";
                                case "getAttr":
                                    return attrs;
                                case "getHeaderMap":
                                case "getParamMap":
                                case "decodeParamMap":
                                    return Map.of();
                                case "toString":
                                    return "HttpRequestProxy";
                                default:
                                    if (method.getReturnType().isPrimitive()) {
                                        return 0;
                                    }
                                    return null;
                            }
                        });
    }

    @Test
    public void personalEditorSettingsReachEditingPublishingAndDigestGeneration() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            UserPreferenceService preferences = db.component(AccountComponent.class).preferences();
            preferences.updateBody(
                    AccountServicesFixture.component(db.dataSource()).requestIdentity().current(),
                    "{\"editor\":{\"autoDigestLength\":0,\"linkPreviewEnabled\":true,\"publishCheckEnabled\":false,\"coverAspectRatio\":\"1:1\",\"autoSaveInterval\":10}}",
                    "writing");
            AdminArticleService service = db.component(ContentComponent.class).articles();
            ArticleGlobalResponse editor =
                    db.component(ContentComponent.class)
                            .queries()
                            .loadDetailById(
                                    AccountServicesFixture.component(db.dataSource())
                                            .requestIdentity()
                                            .current(),
                                    "",
                                    request())
                            .getData();
            assertEquals(Boolean.TRUE, editor.getLinkPreviewEnabled());
            assertEquals(Boolean.FALSE, editor.getPublishCheckEnabled());
            assertEquals("1:1", editor.getArticleCoverAspectRatio());
            assertEquals(Long.valueOf(10), editor.getArticleEditAutoSaveInterval());
            CreateOrUpdateArticleResponse emptyDigest =
                    service.create(
                            AccountServicesFixture.component(db.dataSource())
                                    .requestIdentity()
                                    .account(token()),
                            article("No summary", "no-summary"));
            assertEquals(
                    "", db.scalar("select digest from log where logId=?", emptyDigest.getLogId()));
            preferences.updateBody(
                    AccountServicesFixture.component(db.dataSource()).requestIdentity().current(),
                    "{\"editor\":{\"autoDigestLength\":-1}}",
                    "writing");
            CreateOrUpdateArticleResponse fullDigest =
                    service.create(
                            AccountServicesFixture.component(db.dataSource())
                                    .requestIdentity()
                                    .account(token()),
                            article("Full summary", "full-summary"));
            assertEquals(
                    "<p>Full summary content</p>",
                    db.scalar("select digest from log where logId=?", fullDigest.getLogId()));
            preferences.updateBody(
                    AccountServicesFixture.component(db.dataSource()).requestIdentity().current(),
                    "{\"editor\":{\"autoDigestLength\":0}}",
                    "writing");
            CreateArticleRequest custom = article("Custom summary", "custom-summary");
            custom.setDigest("Keep my summary");
            CreateOrUpdateArticleResponse customDigest =
                    service.create(
                            AccountServicesFixture.component(db.dataSource())
                                    .requestIdentity()
                                    .account(token()),
                            custom);
            assertEquals(
                    "Keep my summary",
                    db.scalar("select digest from log where logId=?", customDigest.getLogId()));
        }
    }

    @Test
    public void shouldCreateAndLoadArticleThroughRealDao() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            AdminArticleService service = db.component(ContentComponent.class).articles();
            AIConversationService conversationService =
                    db.component(AIComponent.class).conversations().captureAccount(1);
            assertTrue(
                    conversationService.saveAIMessage(
                            List.of(new AIResponseEntry.AIContentEntry("user", "draft")), -1L));

            CreateOrUpdateArticleResponse response =
                    service.create(
                            AccountServicesFixture.component(db.dataSource())
                                    .requestIdentity()
                                    .account(token()),
                            article("Hello Article", "hello.article"));
            Map<String, Object> row =
                    db.queryOne("select * from log where logId=?", response.getLogId());
            LoadEditArticleResponse loaded =
                    db.component(ContentComponent.class)
                            .queries()
                            .loadDetail(
                                    AccountServicesFixture.component(db.dataSource())
                                            .requestIdentity()
                                            .current(),
                                    "hello-article",
                                    request());

            assertEquals(Long.valueOf(1), response.getLogId());
            assertEquals("hello-article", row.get("alias"));
            assertEquals("Hello Article", row.get("title"));
            assertEquals("<p>Hello Article content</p>", row.get("content"));
            assertEquals(1, ((Number) row.get("userId")).intValue());
            assertEquals(1, ((Number) row.get("typeId")).intValue());
            assertEquals(Boolean.TRUE, row.get("canComment"));
            assertEquals("Hello Article", loaded.getTitle());
            assertEquals("hello-article", loaded.getAlias());
            assertEquals(Long.valueOf(1), loaded.getTypeId());
            assertTrue(loaded.getPreviewUrl().contains("/hello-article"));
            assertNotNull(loaded.getSocialPreview());
            assertTrue(
                    conversationService
                            .getAiMessageInfoByArticleId(response.getLogId())
                            .getAiMessages()
                            .isEmpty());
            assertEquals(
                    "draft",
                    conversationService
                            .getAiMessageInfoByArticleId(-1L)
                            .getAiMessages()
                            .get(0)
                            .getContent());
        }
    }

    @Test
    public void shouldTreatCustomAiEndpointWithoutApiKeyAsConfigured() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            db.putWebsite("ai_provider", "OPEN_AI");
            db.putWebsite("ai_model", "gpt-test");
            db.putWebsite("ai_base_url", "http://127.0.0.1:18081/v1");
            db.putWebsite("ai_api_key", "");

            AdminArticleService service = db.component(ContentComponent.class).articles();

            assertEquals(
                    Boolean.TRUE,
                    ((AIArticleGlobalResponse)
                                    db.component(ContentComponent.class)
                                            .queries()
                                            .loadDetailById(
                                                    AccountServicesFixture.component(
                                                                    db.dataSource())
                                                            .requestIdentity()
                                                            .current(),
                                                    "",
                                                    request())
                                            .getData())
                            .getAiConfigured());

            db.putWebsite("ai_base_url", "");
            assertEquals(
                    Boolean.FALSE,
                    ((AIArticleGlobalResponse)
                                    db.component(ContentComponent.class)
                                            .queries()
                                            .loadDetailById(
                                                    AccountServicesFixture.component(
                                                                    db.dataSource())
                                                            .requestIdentity()
                                                            .current(),
                                                    "",
                                                    request())
                                            .getData())
                            .getAiConfigured());
        }
    }

    @Test
    public void shouldPreserveUnsavedDraftAiMessagesForIndependentCreate() throws Exception {
        try (InMemoryZrLogDatabase ignored = InMemoryZrLogDatabase.open()) {
            ignored.loadAdminWebModules();
            AdminArticleService service = ignored.component(ContentComponent.class).articles();
            AIConversationService conversationService =
                    ignored.component(AIComponent.class).conversations().captureAccount(1);
            assertTrue(
                    conversationService.saveAIMessage(
                            List.of(new AIResponseEntry.AIContentEntry("user", "draft")), 0L));
            CreateArticleRequest request = article("Imported draft", "imported-draft");
            CreateOrUpdateArticleResponse response =
                    service.create(
                            AccountServicesFixture.component(ignored.dataSource())
                                    .requestIdentity()
                                    .account(token()),
                            request);

            assertTrue(
                    conversationService
                            .getAiMessageInfoByArticleId(response.getLogId())
                            .getAiMessages()
                            .isEmpty());
            assertEquals(
                    1, conversationService.getAiMessageInfoByArticleId(0L).getAiMessages().size());
        }
    }

    @Test
    public void shouldUpdateArticleAndRecordReversePatchThroughRealDao() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            AdminArticleService service = db.component(ContentComponent.class).articles();
            CreateOrUpdateArticleResponse created =
                    service.create(
                            AccountServicesFixture.component(db.dataSource())
                                    .requestIdentity()
                                    .account(token()),
                            article("First Title", "first"));
            UpdateArticleRequest update =
                    updateArticle(created.getLogId().intValue(), 0, "Second Title", "second");

            CreateOrUpdateArticleResponse updated =
                    service.update(
                            AccountServicesFixture.component(db.dataSource())
                                    .requestIdentity()
                                    .account(token()),
                            update);
            Map<String, Object> row =
                    db.queryOne(
                            "select title, alias, version, privacy from log where logId=?",
                            created.getLogId());
            Map<String, Object> patch =
                    db.queryOne(
                            "select article_version, from_version, title, patch_json from log_version where log_id=?",
                            created.getLogId());

            assertEquals(created.getLogId(), updated.getLogId());
            assertEquals(Boolean.TRUE, updated.getPrivacy());
            assertEquals("Second Title", row.get("title"));
            assertEquals("second", row.get("alias"));
            assertEquals(1, ((Number) row.get("version")).intValue());
            assertEquals(Boolean.TRUE, row.get("privacy"));
            assertEquals(1, ((Number) patch.get("article_version")).intValue());
            assertEquals(0, ((Number) patch.get("from_version")).intValue());
            assertEquals("First Title", patch.get("title"));
            assertTrue(String.valueOf(patch.get("patch_json")).contains("First Title"));
        }
    }

    @Test
    public void shouldClearStickyWhenPublishedArticleBecomesPrivate() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            AdminArticleService service = db.component(ContentComponent.class).articles();
            CreateOrUpdateArticleResponse created =
                    service.create(
                            AccountServicesFixture.component(db.dataSource())
                                    .requestIdentity()
                                    .account(token()),
                            article("Pinned", "pinned"));
            CreateOrUpdateArticleResponse other =
                    service.create(
                            AccountServicesFixture.component(db.dataSource())
                                    .requestIdentity()
                                    .account(token()),
                            article("Pinned Other", "pinned-other"));
            new ArticlePinningService(
                            () -> new LogRepository(db.dataSource()),
                            ApplicationServicesFixture.locks(db.dataSource()))
                    .pin(created.getLogId());
            new ArticlePinningService(
                            () -> new LogRepository(db.dataSource()),
                            ApplicationServicesFixture.locks(db.dataSource()))
                    .pin(other.getLogId());
            UpdateArticleRequest update =
                    updateArticle(
                            created.getLogId().intValue(), 0, "Pinned Private", "pinned-private");

            CreateOrUpdateArticleResponse updated =
                    service.update(
                            AccountServicesFixture.component(db.dataSource())
                                    .requestIdentity()
                                    .account(token()),
                            update);

            assertEquals(
                    0,
                    ((Number) db.scalar("select sticky from log where logId=?", created.getLogId()))
                            .intValue());
            assertEquals(
                    1L,
                    new ArticlePinningService(
                                    () -> new LogRepository(db.dataSource()),
                                    ApplicationServicesFixture.locks(db.dataSource()))
                            .list()
                            .getItems()
                            .get(0)
                            .getSticky()
                            .longValue());
            assertEquals(
                    other.getLogId(),
                    new ArticlePinningService(
                                    () -> new LogRepository(db.dataSource()),
                                    ApplicationServicesFixture.locks(db.dataSource()))
                            .list()
                            .getItems()
                            .get(0)
                            .getLogId());
            assertTrue(updated.isPublicCacheRefreshRequired());
        }
    }

    @Test
    public void shouldCountAndPageArticleStatusesThroughRealDao() throws Exception {
        try (InMemoryZrLogDatabase ignored = InMemoryZrLogDatabase.open()) {
            ignored.loadAdminWebModules();
            AdminArticleService service = ignored.component(ContentComponent.class).articles();
            service.create(
                    AccountServicesFixture.component(ignored.dataSource())
                            .requestIdentity()
                            .account(token()),
                    article("Published", "published"));
            service.create(
                    AccountServicesFixture.component(ignored.dataSource())
                            .requestIdentity()
                            .account(token()),
                    article("Private", "private", true, false));
            service.create(
                    AccountServicesFixture.component(ignored.dataSource())
                            .requestIdentity()
                            .account(token()),
                    article("Draft", "draft", false, true));

            ArticleStatusCountResponse counts =
                    ignored.component(ContentComponent.class)
                            .queries()
                            .getStatusCounts(
                                    AccountServicesFixture.component(ignored.dataSource())
                                            .requestIdentity()
                                            .current());
            ArticlePageData privatePage =
                    ignored.component(ContentComponent.class)
                            .queries()
                            .adminPage(
                                    AccountServicesFixture.component(ignored.dataSource())
                                            .requestIdentity()
                                            .current(),
                                    new PageRequestImpl(1L, 10L),
                                    "",
                                    "",
                                    "private",
                                    request());
            ArticlePageData publishedPage =
                    ignored.component(ContentComponent.class)
                            .queries()
                            .adminPage(
                                    AccountServicesFixture.component(ignored.dataSource())
                                            .requestIdentity()
                                            .current(),
                                    new PageRequestImpl(1L, 10L),
                                    "Published",
                                    "",
                                    "published",
                                    request());

            assertEquals(3, counts.getTotal());
            assertEquals(1, counts.getPublished());
            assertEquals(1, counts.getPrivateCount());
            assertEquals(1, counts.getDraft());
            assertEquals(1, privatePage.getRows().size());
            assertEquals("Private", privatePage.getRows().get(0).getTitle());
            assertEquals(1, publishedPage.getRows().size());
            assertFalse(publishedPage.getTypes().isEmpty());
            assertEquals(3, publishedPage.getStatusCounts().getTotal());
        }
    }

    @Test
    public void shouldDeleteArticleAndRemovePersistedAiMessageThroughRealDao() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            AdminArticleService service = db.component(ContentComponent.class).articles();
            AIConversationService conversationService =
                    db.component(AIComponent.class).conversations().captureAccount(1);
            CreateOrUpdateArticleResponse created =
                    service.create(
                            AccountServicesFixture.component(db.dataSource())
                                    .requestIdentity()
                                    .account(token()),
                            article("Delete Me", "delete-me"));
            assertTrue(
                    conversationService.saveAIMessage(
                            List.of(new AIResponseEntry.AIContentEntry("user", "keep")),
                            created.getLogId()));

            assertTrue(
                    service.delete(
                            AccountServicesFixture.component(db.dataSource())
                                    .requestIdentity()
                                    .current(),
                            created.getLogId()));

            assertNull(db.queryOne("select logId from log where logId=?", created.getLogId()));
            assertNull(
                    db.queryOne(
                                    "select value from website where name=?",
                                    "ai_chat_message_u1_" + created.getLogId())
                            .get("value"));
        }
    }

    @Test
    public void shouldRejectExpiredArticleVersionAgainstRealDao() throws Exception {
        try (InMemoryZrLogDatabase ignored = InMemoryZrLogDatabase.open()) {
            ignored.loadAdminWebModules();
            AdminArticleService service = ignored.component(ContentComponent.class).articles();
            CreateOrUpdateArticleResponse created =
                    service.create(
                            AccountServicesFixture.component(ignored.dataSource())
                                    .requestIdentity()
                                    .account(token()),
                            article("Versioned", "versioned"));
            UpdateArticleRequest staleUpdate =
                    updateArticle(created.getLogId().intValue(), -1, "Stale", "stale");

            assertThrows(
                    UpdateArticleExpireException.class,
                    () ->
                            service.update(
                                    AccountServicesFixture.component(ignored.dataSource())
                                            .requestIdentity()
                                            .account(token()),
                                    staleUpdate));
        }
    }

    @Test
    public void shouldRejectMissingRequiredArticleFieldsBeforeWritingDao() throws Exception {
        try (InMemoryZrLogDatabase ignored = InMemoryZrLogDatabase.open()) {
            ignored.loadAdminWebModules();
            AdminArticleService service = ignored.component(ContentComponent.class).articles();
            CreateArticleRequest missingTitle = article("", "missing-title");
            CreateArticleRequest missingType = article("Missing Type", "missing-type");
            missingType.setTypeId(0L);

            assertThrows(
                    ArticleMissingTitleException.class,
                    () ->
                            service.create(
                                    AccountServicesFixture.component(ignored.dataSource())
                                            .requestIdentity()
                                            .account(token()),
                                    missingTitle));
            assertThrows(
                    ArticleMissingTypeException.class,
                    () ->
                            service.create(
                                    AccountServicesFixture.component(ignored.dataSource())
                                            .requestIdentity()
                                            .account(token()),
                                    missingType));
        }
    }

    @Test
    public void shouldBuildRecentArticleActivityDataFromRealReleaseTimes() throws Exception {
        try (InMemoryZrLogDatabase ignored = InMemoryZrLogDatabase.open()) {
            ignored.loadAdminWebModules();
            ArticleQueryService queries = ignored.component(ContentComponent.class).queries();
            List<ArticleActivityData> empty = queries.activityDataList(DIRECT_EXECUTOR).get();
            assertEquals(LocalDate.now().toString(), empty.get(0).getDate());
            assertEquals(Long.valueOf(0L), empty.get(0).getCount());

            AdminArticleService service = ignored.component(ContentComponent.class).articles();
            service.create(
                    AccountServicesFixture.component(ignored.dataSource())
                            .requestIdentity()
                            .account(token()),
                    article("Activity One", "activity-one"));
            service.create(
                    AccountServicesFixture.component(ignored.dataSource())
                            .requestIdentity()
                            .account(token()),
                    article("Activity Two", "activity-two"));

            List<ArticleActivityData> activityData =
                    queries.activityDataList(DIRECT_EXECUTOR).get();

            assertEquals(1, activityData.size());
            assertEquals(Long.valueOf(2L), activityData.get(0).getCount());
            assertEquals(LocalDate.now().toString(), activityData.get(0).getDate());
        }
    }

    @Test
    public void arrangementCanBeCreatedLoadedPreservedChangedAndCleared() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            AdminArticleService service = db.component(ContentComponent.class).articles();
            CreateArticleRequest create = article("Toolbox", "toolbox");
            create.setArrange_plugin("retro-runtime");
            int id =
                    service.create(
                                    AccountServicesFixture.component(db.dataSource())
                                            .requestIdentity()
                                            .account(token()),
                                    create)
                            .getLogId()
                            .intValue();
            assertEquals(
                    "retro-runtime",
                    db.component(ContentComponent.class)
                            .queries()
                            .loadDetail(
                                    AccountServicesFixture.component(db.dataSource())
                                            .requestIdentity()
                                            .current(),
                                    "toolbox",
                                    request())
                            .getArrange_plugin());
            assertEquals(
                    "retro-runtime", db.scalar("select arrange_plugin from log where logId=?", id));
            Gson gson = new Gson();
            for (boolean explicitNull : new boolean[] {false, true}) {
                JsonObject body =
                        gson.toJsonTree(
                                        db.component(ContentComponent.class)
                                                .queries()
                                                .loadDetail(
                                                        AccountServicesFixture.component(
                                                                        db.dataSource())
                                                                .requestIdentity()
                                                                .current(),
                                                        "toolbox",
                                                        request()))
                                .getAsJsonObject();
                body.remove("arrange_plugin");
                if (explicitNull) body.add("arrange_plugin", com.google.gson.JsonNull.INSTANCE);
                body.addProperty("title", explicitNull ? "Explicit null" : "Legacy client");
                service.update(
                        AccountServicesFixture.component(db.dataSource())
                                .requestIdentity()
                                .account(token()),
                        gson.fromJson(body, UpdateArticleRequest.class));
                assertEquals(
                        "retro-runtime",
                        db.component(ContentComponent.class)
                                .queries()
                                .loadDetail(
                                        AccountServicesFixture.component(db.dataSource())
                                                .requestIdentity()
                                                .current(),
                                        "toolbox",
                                        request())
                                .getArrange_plugin());
            }
            UpdateArticleRequest update =
                    db.component(ContentComponent.class)
                            .queries()
                            .loadDetail(
                                    AccountServicesFixture.component(db.dataSource())
                                            .requestIdentity()
                                            .current(),
                                    "toolbox",
                                    request());
            update.setArrange_plugin("article-arranger");
            service.update(
                    AccountServicesFixture.component(db.dataSource())
                            .requestIdentity()
                            .account(token()),
                    update);
            assertEquals(
                    "article-arranger",
                    db.component(ContentComponent.class)
                            .queries()
                            .loadDetail(
                                    AccountServicesFixture.component(db.dataSource())
                                            .requestIdentity()
                                            .current(),
                                    "toolbox",
                                    request())
                            .getArrange_plugin());
            update.setArrange_plugin("");
            assertThrows(
                    UpdateArticleExpireException.class,
                    () ->
                            service.update(
                                    AccountServicesFixture.component(db.dataSource())
                                            .requestIdentity()
                                            .account(token()),
                                    update));
            assertEquals(
                    "article-arranger",
                    db.component(ContentComponent.class)
                            .queries()
                            .loadDetail(
                                    AccountServicesFixture.component(db.dataSource())
                                            .requestIdentity()
                                            .current(),
                                    "toolbox",
                                    request())
                            .getArrange_plugin());
            update.setVersion(
                    db.component(ContentComponent.class)
                            .queries()
                            .loadDetail(
                                    AccountServicesFixture.component(db.dataSource())
                                            .requestIdentity()
                                            .current(),
                                    "toolbox",
                                    request())
                            .getVersion());
            service.update(
                    AccountServicesFixture.component(db.dataSource())
                            .requestIdentity()
                            .account(token()),
                    update);
            assertEquals(
                    "",
                    db.component(ContentComponent.class)
                            .queries()
                            .loadDetail(
                                    AccountServicesFixture.component(db.dataSource())
                                            .requestIdentity()
                                            .current(),
                                    "toolbox",
                                    request())
                            .getArrange_plugin());
            assertEquals("", db.scalar("select arrange_plugin from log where logId=?", id));
        }
    }

    @Test
    public void restoringAPrivateRevisionInvalidatesOnceButPersonalDraftsDoNot() throws Exception {
        try (var db = InMemoryZrLogDatabase.openSqlite()) {
            db.loadAdminWebModules();
            var content = db.component(ContentComponent.class);
            var admin = db.component(AccountComponent.class).identities().account(token());
            var invalidations = new AtomicInteger();
            ApplicationServicesFixture.onBlogInvalidation(
                    db.config(), invalidations::incrementAndGet);
            var original =
                    content.articles().create(admin, article("Private", "private", true, false));
            int id = original.getLogId().intValue();
            var publish = updateArticle(id, original.getVersion(), "Public", "public");
            publish.setPrivacy(false);
            var published = content.articles().update(admin, publish);
            var personal = updateArticle(id, published.getVersion(), "New draft", "new-draft");
            personal.setRubbish(true);
            personal.setPrivacy(false);
            content.drafts().save(admin, personal);
            assertEquals(0, invalidations.get());

            var rollback = new ArticleVersionRollbackRequest();
            rollback.setLogId(id);
            rollback.setVersion(published.getVersion());
            rollback.setTargetVersion(original.getVersion());
            assertTrue(content.revisions().rollback(admin, rollback, request()).getPrivacy());
            assertEquals(1, invalidations.get());
            assertTrue(content.articles().delete(admin, original.getLogId()));
            assertEquals(1, invalidations.get());
        }
    }

    @Test
    public void arrangementHistoryRestoresPluginAndLegacyDefault() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            AdminArticleService service = db.component(ContentComponent.class).articles();
            int id =
                    service.create(
                                    AccountServicesFixture.component(db.dataSource())
                                            .requestIdentity()
                                            .account(token()),
                                    article("Layout", "layout"))
                            .getLogId()
                            .intValue();
            assertNull(db.scalar("select arrange_plugin from log where logId=?", id));
            assertEquals(
                    "",
                    db.component(ContentComponent.class)
                            .queries()
                            .loadDetail(
                                    AccountServicesFixture.component(db.dataSource())
                                            .requestIdentity()
                                            .current(),
                                    "layout",
                                    request())
                            .getArrange_plugin());
            UpdateArticleRequest update =
                    db.component(ContentComponent.class)
                            .queries()
                            .loadDetail(
                                    AccountServicesFixture.component(db.dataSource())
                                            .requestIdentity()
                                            .current(),
                                    "layout",
                                    request());
            update.setEditorType("markdown");
            update.setArrange_plugin("retro-runtime");
            service.update(
                    AccountServicesFixture.component(db.dataSource())
                            .requestIdentity()
                            .account(token()),
                    update);
            ArticleVersionService versions = db.component(ContentComponent.class).versions();
            assertEquals(
                    List.of("arrange_plugin"),
                    db.component(ContentComponent.class)
                            .revisions()
                            .compare(
                                    AccountServicesFixture.component(db.dataSource())
                                            .requestIdentity()
                                            .current(),
                                    id,
                                    0,
                                    1,
                                    request())
                            .getChangedFields());
            assertEquals(
                    "",
                    versions.loadVersion(
                                    id,
                                    0,
                                    db.component(ContentComponent.class)
                                            .queries()
                                            .loadDetail(
                                                    AccountServicesFixture.component(
                                                                    db.dataSource())
                                                            .requestIdentity()
                                                            .current(),
                                                    Integer.toString(id),
                                                    request()))
                            .getArrange_plugin());
            ArticleVersionRollbackRequest rollback = new ArticleVersionRollbackRequest();
            rollback.setLogId(id);
            rollback.setVersion(1);
            rollback.setTargetVersion(0);
            db.component(ContentComponent.class)
                    .revisions()
                    .rollback(
                            AccountServicesFixture.component(db.dataSource())
                                    .requestIdentity()
                                    .account(token()),
                            rollback,
                            request());
            assertEquals(
                    "",
                    db.component(ContentComponent.class)
                            .queries()
                            .loadDetail(
                                    AccountServicesFixture.component(db.dataSource())
                                            .requestIdentity()
                                            .current(),
                                    "layout",
                                    request())
                            .getArrange_plugin());
            rollback.setVersion(2);
            rollback.setTargetVersion(1);
            db.component(ContentComponent.class)
                    .revisions()
                    .rollback(
                            AccountServicesFixture.component(db.dataSource())
                                    .requestIdentity()
                                    .account(token()),
                            rollback,
                            request());
            assertEquals(
                    "retro-runtime",
                    db.component(ContentComponent.class)
                            .queries()
                            .loadDetail(
                                    AccountServicesFixture.component(db.dataSource())
                                            .requestIdentity()
                                            .current(),
                                    "layout",
                                    request())
                            .getArrange_plugin());
            assertEquals(
                    Integer.valueOf(3),
                    db.component(ContentComponent.class)
                            .queries()
                            .loadDetail(
                                    AccountServicesFixture.component(db.dataSource())
                                            .requestIdentity()
                                            .current(),
                                    "layout",
                                    request())
                            .getVersion());
        }
    }

    @Test
    public void invalidArrangementIsRejectedBeforePersisting() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            AdminArticleService service = db.component(ContentComponent.class).articles();
            int id =
                    service.create(
                                    AccountServicesFixture.component(db.dataSource())
                                            .requestIdentity()
                                            .account(token()),
                                    article("Valid", "valid"))
                            .getLogId()
                            .intValue();
            for (String invalid :
                    List.of(
                            "../widget",
                            "<plugin>",
                            "a/b",
                            "a\\b",
                            "a b",
                            " a",
                            "a\n",
                            "a".repeat(65))) {
                CreateArticleRequest create = article("Invalid", "invalid");
                create.setArrange_plugin(invalid);
                assertThrows(ArgsException.class, create::doValid);
                assertThrows(
                        ArgsException.class,
                        () ->
                                service.create(
                                        AccountServicesFixture.component(db.dataSource())
                                                .requestIdentity()
                                                .account(token()),
                                        create));
                UpdateArticleRequest update =
                        db.component(ContentComponent.class)
                                .queries()
                                .loadDetail(
                                        AccountServicesFixture.component(db.dataSource())
                                                .requestIdentity()
                                                .current(),
                                        "valid",
                                        request());
                update.setArrange_plugin(invalid);
                assertThrows(
                        ArgsException.class,
                        () ->
                                service.update(
                                        AccountServicesFixture.component(db.dataSource())
                                                .requestIdentity()
                                                .account(token()),
                                        update));
            }
            assertEquals(1, ((Number) db.scalar("select count(*) from log")).intValue());
            assertEquals(
                    Integer.valueOf(0),
                    db.component(ContentComponent.class)
                            .queries()
                            .loadDetail(
                                    AccountServicesFixture.component(db.dataSource())
                                            .requestIdentity()
                                            .current(),
                                    "valid",
                                    request())
                            .getVersion());
            UpdateArticleRequest update =
                    db.component(ContentComponent.class)
                            .queries()
                            .loadDetail(
                                    AccountServicesFixture.component(db.dataSource())
                                            .requestIdentity()
                                            .current(),
                                    "valid",
                                    request());
            update.setArrange_plugin("a_1.-" + "z".repeat(59));
            service.update(
                    AccountServicesFixture.component(db.dataSource())
                            .requestIdentity()
                            .account(token()),
                    update);
            assertEquals(
                    update.getArrange_plugin(),
                    db.scalar("select arrange_plugin from log where logId=?", id));
        }
    }
}

package com.zrlog.admin.web.controller.api;

import static org.junit.Assert.*;

import com.google.gson.JsonParser;
import com.hibegin.common.dao.DataSourceWrapper;
import com.hibegin.http.server.api.HttpRequest;
import com.hibegin.http.server.api.HttpResponse;
import com.hibegin.http.server.web.Controller;
import com.zrlog.admin.business.ai.service.*;
import com.zrlog.admin.business.ai.service.AIPublishCheckService.PublishCheckPersistenceGuard;
import com.zrlog.admin.business.ai.service.AIPublishCheckService.PublishCheckTask;
import com.zrlog.admin.business.content.ArticleConversationBindings;
import com.zrlog.admin.business.content.ArticleEditorDecorator;
import com.zrlog.admin.business.exception.ArticleMarkdownRenderException;
import com.zrlog.admin.business.exception.PermissionErrorException;
import com.zrlog.admin.business.rest.request.CreateArticleRequest;
import com.zrlog.admin.business.rest.response.*;
import com.zrlog.admin.business.service.*;
import com.zrlog.admin.data.repository.AdminLogRepository;
import com.zrlog.admin.data.repository.LogVersionRepository;
import com.zrlog.admin.support.AccountServicesFixture;
import com.zrlog.admin.support.ApplicationServicesFixture;
import com.zrlog.admin.support.InMemoryZrLogDatabase;
import com.zrlog.admin.util.AdminSseEmitter;
import com.zrlog.admin.util.AdminStaticSiteSsePublisher;
import com.zrlog.admin.web.AIWebSetup;
import com.zrlog.admin.web.controller.ai.AssistantChatController;
import com.zrlog.admin.web.di.account.AccountComponent;
import com.zrlog.admin.web.di.ai.AIComponent;
import com.zrlog.admin.web.di.content.ContentComponent;
import com.zrlog.admin.web.token.AdminTokenThreadLocal;
import com.zrlog.business.plugin.PluginCorePlugin;
import com.zrlog.business.service.CacheRefreshService;
import com.zrlog.business.service.MarkdownRenderer;
import com.zrlog.common.CacheService;
import com.zrlog.common.ZrLogConfig;
import com.zrlog.common.exception.ArgsException;
import com.zrlog.common.rest.response.ApiStandardResponse;
import com.zrlog.common.vo.AdminTokenVO;
import com.zrlog.data.repository.UserRepository;
import com.zrlog.data.repository.WebSiteRepository;
import com.zrlog.data.service.UserPreferenceStore;
import com.zrlog.util.I18nUtil;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.PipedInputStream;
import java.io.PipedOutputStream;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.After;
import org.junit.Test;

public class AdminArticleControllerDatabaseTest {

    private ZrLogConfig applicationConfig;

    private static String articleBody(String title, String alias, boolean rubbish) {
        return articleBody(title, alias, rubbish, false);
    }

    private static String articleBody(
            String title, String alias, boolean rubbish, boolean transparentPublish) {
        return "{"
                + "\"title\":\""
                + title
                + "\","
                + "\"alias\":\""
                + alias
                + "\","
                + "\"content\":\"<p>"
                + title
                + " content</p>\","
                + "\"markdown\":\""
                + title
                + " markdown\","
                + "\"keywords\":\"java,zrlog\","
                + "\"typeId\":1,"
                + "\"canComment\":true,"
                + "\"recommended\":false,"
                + "\"privacy\":false,"
                + "\"rubbish\":"
                + rubbish
                + ","
                + "\"transparentPublish\":"
                + transparentPublish
                + ","
                + "\"editorType\":\"markdown\""
                + "}";
    }

    private static CreateArticleRequest articleRequest(String title) {
        CreateArticleRequest request = new CreateArticleRequest();
        request.setTitle(title);
        request.setAlias(title.toLowerCase().replace(" ", "-"));
        request.setContent("<p>" + title + " content</p>");
        request.setMarkdown(title + " markdown");
        request.setDigest("Digest");
        request.setKeywords("java,zrlog");
        request.setTypeId(1L);
        request.setCanComment(true);
        request.setPrivacy(false);
        request.setRubbish(false);
        request.setTransparentPublish(true);
        request.setEditorType("markdown");
        return request;
    }

    private static String updateBody(int logId, String title, String alias) {
        return updateBody(logId, title, alias, true);
    }

    private static String updateBody(int logId, String title, String alias, boolean rubbish) {
        return updateBody(logId, title, alias, rubbish, false);
    }

    private static String updateBody(
            int logId, String title, String alias, boolean rubbish, boolean transparentPublish) {
        return "{"
                + "\"logId\":"
                + logId
                + ","
                + "\"version\":0,"
                + "\"title\":\""
                + title
                + "\","
                + "\"alias\":\""
                + alias
                + "\","
                + "\"content\":\"<p>"
                + title
                + " content</p>\","
                + "\"markdown\":\""
                + title
                + " markdown\","
                + "\"digest\":\"Digest\","
                + "\"keywords\":\"updated,zrlog\","
                + "\"typeId\":1,"
                + "\"canComment\":false,"
                + "\"recommended\":true,"
                + "\"privacy\":false,"
                + "\"rubbish\":"
                + rubbish
                + ","
                + "\"transparentPublish\":"
                + transparentPublish
                + ","
                + "\"editorType\":\"markdown\""
                + "}";
    }

    private static AssistantChatController aiController(
            Map<String, String> params,
            String body,
            ResponseRecorder response,
            DataSourceWrapper testDataSource)
            throws Exception {
        AssistantChatController controller =
                new AssistantChatController(
                        new UploadService(
                                () -> null,
                                AccountServicesFixture.component(testDataSource).identities(),
                                AccountServicesFixture.component(testDataSource).permissions(),
                                new DbFileService(() -> new WebSiteRepository(testDataSource))),
                        AIServiceDependencies.chat(
                                testDataSource,
                                null,
                                null,
                                new AIChatModelClient(new AIFileService()),
                                new AIFileService(),
                                AIServiceDependencies.writing(testDataSource)),
                        new AIReferenceService(
                                null,
                                AccountServicesFixture.component(testDataSource).identities(),
                                AccountServicesFixture.component(testDataSource).preferences()),
                        AccountServicesFixture.component(testDataSource).requestIdentity(),
                        new AIFileService(),
                        AIServiceDependencies.publishing(testDataSource),
                        AIServiceDependencies.images(testDataSource),
                        AIServiceDependencies.conversations(testDataSource));
        setControllerField(controller, "request", request(params, body));
        setControllerField(controller, "response", response.response());
        return controller;
    }

    private static void setControllerField(Controller controller, String name, Object value)
            throws Exception {
        Field field = Controller.class.getDeclaredField(name);
        field.setAccessible(true);
        field.set(controller, value);
    }

    private static Object invoke(Object controller, String name, Object... args) throws Exception {
        for (Method method : controller.getClass().getDeclaredMethods()) {
            if (method.getName().equals(name) && method.getParameterCount() == args.length) {
                method.setAccessible(true);
                return method.invoke(controller, args);
            }
        }
        throw new IllegalArgumentException("No method " + name);
    }

    private static PublishCheckResponse publishCheckResponse() {
        return new PublishCheckResponse(
                new PublishCheckToolPayload("publishCheck", Map.of("ok", true)),
                "ready",
                "publish-check-message",
                List.of());
    }

    private static int countOccurrences(String value, String needle) {
        int count = 0;
        int start = 0;
        while ((start = value.indexOf(needle, start)) >= 0) {
            count++;
            start += needle.length();
        }
        return count;
    }

    private static void awaitIgnoringInterrupts(CountDownLatch latch) {
        boolean interrupted = false;
        while (true) {
            try {
                latch.await();
                break;
            } catch (InterruptedException ignored) {
                interrupted = true;
            }
        }
        if (interrupted) {
            Thread.currentThread().interrupt();
        }
    }

    private static HttpRequest request(Map<String, String> params, String body) {
        Map<String, Object> attrs = new HashMap<>();
        return (HttpRequest)
                Proxy.newProxyInstance(
                        AdminArticleControllerDatabaseTest.class.getClassLoader(),
                        new Class[] {HttpRequest.class},
                        (proxy, method, args) -> {
                            switch (method.getName()) {
                                case "getParaToStr":
                                    if (args.length == 2) {
                                        return params.getOrDefault(
                                                args[0].toString(), args[1].toString());
                                    }
                                    return params.get(args[0].toString());
                                case "getParaToInt":
                                    return Integer.parseInt(
                                            params.getOrDefault(
                                                    args[0].toString(), args[1].toString()));
                                case "decodeParamMap":
                                    Map<String, String[]> decoded = new HashMap<>();
                                    params.forEach(
                                            (key, value) -> decoded.put(key, new String[] {value}));
                                    return decoded;
                                case "getInputStream":
                                    return body == null
                                            ? null
                                            : new ByteArrayInputStream(
                                                    body.getBytes(StandardCharsets.UTF_8));
                                case "getRequestBodyByteBuffer":
                                    return body == null
                                            ? null
                                            : java.nio.ByteBuffer.wrap(
                                                    body.getBytes(StandardCharsets.UTF_8));
                                case "getUri":
                                    return "/api/admin/article";
                                case "getHeader":
                                    return "User-Agent".equals(args[0]) ? "JUnit" : null;
                                case "getHeaderMap":
                                    return Map.of("X-Real-IP", "127.0.0.1");
                                case "getRemoteHost":
                                    return "127.0.0.1";
                                case "getContextPath":
                                    return "/";
                                case "getScheme":
                                    return "http";
                                case "getAttr":
                                    return attrs;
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

    private static void setAdminToken() throws Exception {
        AdminTokenVO token = new AdminTokenVO();
        token.setUserId(1);
        token.setSessionId("session-1");
        token.setProtocol("http");
        Method method =
                AdminTokenThreadLocal.class.getDeclaredMethod("setAdminToken", AdminTokenVO.class);
        method.setAccessible(true);
        method.invoke(null, token);
    }

    @After
    public void tearDown() {
        AdminTokenThreadLocal.remove();
    }

    @Test
    public void listDefaultsRespectAccountAndExplicitQueryOverrides() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            new UserPreferenceService(
                            ApplicationServicesFixture.settings(db.dataSource()),
                            new UserPreferenceStore(() -> new UserRepository(db.dataSource())))
                    .updateBody(
                            AccountServicesFixture.component(db.dataSource())
                                    .requestIdentity()
                                    .current(),
                            "{\"articleList\":{\"sort\":\"click,ASC\",\"status\":\"draft\",\"columns\":[\"click\"]}}",
                            "writing");
            ArticlePageData defaults =
                    controller(
                                    db.cacheService(),
                                    Map.of(),
                                    null,
                                    new ResponseRecorder(),
                                    db.dataSource())
                            .index()
                            .getData();
            assertEquals("draft", defaults.getStatus());
            assertEquals(List.of("click,ASC"), defaults.getSort());
            assertEquals(List.of("click"), defaults.getColumns());
            ArticlePageData explicit =
                    controller(
                                    db.cacheService(),
                                    Map.of("status", "", "sort", "releaseTime,DESC"),
                                    null,
                                    new ResponseRecorder(),
                                    db.dataSource())
                            .index()
                            .getData();
            assertEquals("", explicit.getStatus());
            assertEquals(List.of("releaseTime,DESC"), explicit.getSort());
        }
    }

    @Test
    public void shouldBindAnExplicitOwnedWritingConversationOnlyOnce() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            setAdminToken();

            var ai = db.component(AIComponent.class);
            String conversationId =
                    assistantController(db, Map.of())
                            .openDraftConversation()
                            .getData()
                            .conversationId;
            assertEquals(conversationId, UUID.fromString(conversationId).toString());
            var draft = ai.conversations().captureAccount(1).captureSession(conversationId);
            String draftMessage = "Continue writing this draft";
            assertTrue(
                    draft.saveAIMessage(
                            List.of(new AIResponseEntry.AIContentEntry("user", draftMessage)),
                            -1L));

            long unrelatedId = createDraftThroughController(db, "independent-article", null);
            assertTrue(draft.getAiMessageInfoByArticleId(unrelatedId).getAiMessages().isEmpty());
            assertEquals(
                    draftMessage,
                    assistantController(db, Map.of("id", "0", "sessionId", conversationId))
                            .conversation()
                            .getData()
                            .aiMessages
                            .get(0)
                            .getContent());

            String foreignId = ai.conversations().captureAccount(2).openDraftConversation();
            assertThrows(
                    ArgsException.class,
                    () -> createDraftThroughController(db, "foreign-draft", foreignId));
            assertNull(db.scalar("select logId from log where alias='foreign-draft'"));

            long articleId = createDraftThroughController(db, "bound-draft", conversationId);
            assertEquals(
                    draftMessage,
                    assistantController(
                                    db,
                                    Map.of(
                                            "id",
                                            Long.toString(articleId),
                                            "sessionId",
                                            conversationId))
                            .conversation()
                            .getData()
                            .aiMessages
                            .get(0)
                            .getContent());
            assertTrue(draft.getAiMessageInfoByArticleId(-1L).getAiMessages().isEmpty());

            assertThrows(
                    ArgsException.class,
                    () -> createDraftThroughController(db, "second-binding", conversationId));
            assertNull(db.scalar("select logId from log where alias='second-binding'"));
        }
    }

    @Test
    public void shouldReadAnEmptyDefaultDraftAfterDeletingItsLegacyConversation() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            setAdminToken();
            db.putWebsite("ai_provider", "OPEN_AI");
            db.putWebsite("ai_model", "gpt-4o");
            db.putWebsite("ai_base_url", "https://example.test/v1");

            var conversations = db.component(AIComponent.class).conversations().captureAccount(1);
            var message = new AIResponseEntry.AIContentEntry("user", "Legacy draft");
            assertTrue(conversations.saveAIMessage(List.of(message), -1L));
            var defaultDraft = assistantController(db, Map.of("id", "0"));
            assertEquals(
                    "Legacy draft",
                    defaultDraft.conversation().getData().aiMessages.get(0).getContent());

            assertTrue(
                    assistantController(db, Map.of(), "{\"articleId\":0}")
                            .deleteSession()
                            .getData());
            var emptyDraft = defaultDraft.conversation().getData();
            assertTrue(emptyDraft.aiMessages.isEmpty());
            assertTrue(emptyDraft.aiConfigured);
            assertEquals("gpt-4o", emptyDraft.aiModel);
            assertNull(defaultDraft.aiRun().getData());
            assertThrows(
                    PermissionErrorException.class,
                    () -> conversations.saveAIMessage(List.of(message), -1L));

            var deletedId = UUID.randomUUID().toString();
            assertTrue(
                    conversations.captureSession(deletedId).saveAIMessage(List.of(message), -1L));
            assertTrue(
                    assistantController(
                                    db,
                                    Map.of(),
                                    "{\"articleId\":0,\"sessionId\":\"" + deletedId + "\"}")
                            .deleteSession()
                            .getData());
            var deletedDraft = assistantController(db, Map.of("id", "0", "sessionId", deletedId));
            assertThrows(PermissionErrorException.class, deletedDraft::conversation);
            assertThrows(PermissionErrorException.class, deletedDraft::aiRun);

            String draftId = defaultDraft.openDraftConversation().getData().conversationId;
            assertTrue(conversations.captureSession(draftId).saveAIMessage(List.of(message), -1L));
            assertEquals(
                    "Legacy draft",
                    assistantController(db, Map.of("id", "0", "sessionId", draftId))
                            .conversation()
                            .getData()
                            .aiMessages
                            .get(0)
                            .getContent());
        }
    }

    private static AssistantChatController assistantController(
            InMemoryZrLogDatabase db, Map<String, String> params) throws Exception {
        return assistantController(db, params, null);
    }

    private static AssistantChatController assistantController(
            InMemoryZrLogDatabase db, Map<String, String> params, String body) throws Exception {
        HttpRequest draftRequest = request(params, body);
        var assistant = db.component(AIComponent.class).requests().create(draftRequest).articles();
        setControllerField(assistant, "request", draftRequest);
        setControllerField(assistant, "response", new ResponseRecorder().response());
        return assistant;
    }

    private long createDraftThroughController(
            InMemoryZrLogDatabase db, String alias, String conversationId) throws Exception {
        var body = JsonParser.parseString(articleBody(alias, alias, true)).getAsJsonObject();
        if (conversationId != null) body.addProperty("conversationId", conversationId);
        ResponseRecorder recorder = new ResponseRecorder();
        controller(db.cacheService(), Map.of(), body.toString(), recorder, db.dataSource())
                .create();
        var response = (AdminPageDataResponse<?>) recorder.rendered;
        return ((ArticleGlobalResponse) response.getData()).getArticle().getLogId();
    }

    @Test
    public void editorLoadsOwnedChangesBesideTheUnmodifiedPublishedArticle() throws Exception {
        try (var db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            setAdminToken();
            db.execute(
                    "insert into log(logId,alias,userId,typeId,title,version,rubbish,privacy,content,markdown,editor_type,releaseTime,last_update_date) values(42,'public',1,1,'Published',3,false,false,'Text','Text','markdown',now(),now())");
            var repository =
                    new com.zrlog.admin.data.repository.ArticleDraftRepository(db.dataSource());
            repository.create(42, 2, 3, "{\"title\":\"Someone else\"}").orElseThrow();
            var editor =
                    controller(
                            db.cacheService(),
                            Map.of("id", "42"),
                            null,
                            new ResponseRecorder(),
                            db.dataSource());
            assertNull(editor.articleEdit().getData().editingDraft.article);
            var mine =
                    repository
                            .create(42, 1, 3, "{\"title\":\"Revision\",\"rubbish\":true}")
                            .orElseThrow();
            var page = editor.articleEdit().getData();
            assertEquals("Published", page.getArticle().getTitle());
            assertEquals("Revision", page.editingDraft.article.getTitle());
            assertEquals(mine.getId(), page.editingDraft.article.getDraftId());
            assertEquals("Published", editor.detail().getData().getTitle());
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    public void shouldCreateUpdateListAndLoadDraftArticleThroughRealDao() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            setAdminToken();
            ResponseRecorder createResponse = new ResponseRecorder();
            controller(
                            db.cacheService(),
                            Map.of(),
                            articleBody("Draft Title", "draft-title", true),
                            createResponse,
                            db.dataSource())
                    .create();
            AdminPageDataResponse<ArticleGlobalResponse> created =
                    (AdminPageDataResponse<ArticleGlobalResponse>) createResponse.rendered;
            Long logId = Long.valueOf(created.getData().getArticle().getLogId());

            ResponseRecorder updateResponse = new ResponseRecorder();
            controller(
                            db.cacheService(),
                            Map.of(),
                            updateBody(logId.intValue(), "Updated Draft", "updated-draft"),
                            updateResponse,
                            db.dataSource())
                    .update();
            AdminPageDataResponse<ArticleGlobalResponse> updated =
                    (AdminPageDataResponse<ArticleGlobalResponse>) updateResponse.rendered;
            AdminPageDataResponse<ArticlePageData> page =
                    controller(
                                    db.cacheService(),
                                    Map.of("status", "draft", "size", "5"),
                                    null,
                                    new ResponseRecorder(),
                                    db.dataSource())
                            .index();
            AdminPageDataResponse<ArticleGlobalResponse> edit =
                    controller(
                                    db.cacheService(),
                                    Map.of("id", logId.toString()),
                                    null,
                                    new ResponseRecorder(),
                                    db.dataSource())
                            .articleEdit();
            AdminPageDataResponse<LoadEditArticleResponse> detail =
                    controller(
                                    db.cacheService(),
                                    Map.of("id", logId.toString()),
                                    null,
                                    new ResponseRecorder(),
                                    db.dataSource())
                            .detail();

            assertEquals("Draft Title", created.getData().getArticle().getTitle());
            assertNull(created.getData().getArticle().getCanonicalUrl());
            assertTrue(created.getData().getArticle().getPreviewUrl().contains("/403?"));
            assertEquals("Updated Draft", updated.getData().getArticle().getTitle());
            assertEquals("updated-draft", updated.getData().getArticle().getAlias());
            assertEquals(1, page.getData().getRows().size());
            assertEquals("Updated Draft", page.getData().getRows().get(0).getTitle());
            assertEquals("Updated Draft", edit.getData().getArticle().getTitle());
            assertEquals("Updated Draft", detail.getData().getTitle());
            assertEquals(
                    "Updated Draft",
                    db.queryOne("select title from log where logId=?", logId).get("title"));
            assertTrue(
                    String.valueOf(
                                    db.queryOne(
                                                    "select value from website where name=?",
                                                    "admin_audit_log")
                                            .get("value"))
                            .contains("CREATE_ARTICLE"));
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    public void shouldPersistInjectedMarkdownRenderingAndPreserveExplicitHtml() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            setAdminToken();
            MarkdownRenderer renderer =
                    markdown ->
                            Map.of(
                                            "# Rendered\n\nfirst line\nsecond line",
                                            "<h1>Rendered</h1>\n<p>first line<br>second line</p>\n",
                                            "## Updated\n\nnew body",
                                            "<h2>Updated</h2>\n<p>new body</p>\n")
                                    .get(markdown);
            String markdownOnly =
                    "{"
                            + "\"title\":\"Rendered Article\","
                            + "\"alias\":\"rendered-draft\","
                            + "\"markdown\":\"# Rendered\\n\\nfirst line\\nsecond line\","
                            + "\"typeId\":1,"
                            + "\"canComment\":true,"
                            + "\"recommended\":false,"
                            + "\"privacy\":false,"
                            + "\"rubbish\":false,"
                            + "\"transparentPublish\":false,"
                            + "\"editorType\":\"markdown\""
                            + "}";
            ResponseRecorder renderedResponse = new ResponseRecorder();

            controller(
                            db.cacheService(),
                            Map.of(),
                            markdownOnly,
                            renderedResponse,
                            renderer,
                            db.dataSource())
                    .create();

            AdminPageDataResponse<ArticleGlobalResponse> rendered =
                    (AdminPageDataResponse<ArticleGlobalResponse>) renderedResponse.rendered;
            Long renderedId = Long.valueOf(rendered.getData().getArticle().getLogId());
            assertEquals(
                    "<h1>Rendered</h1>\n<p>first line<br>second line</p>\n",
                    db.queryOne("select content from log where logId=?", renderedId)
                            .get("content"));
            assertEquals(
                    "# Rendered\n\nfirst line\nsecond line",
                    db.queryOne("select markdown from log where logId=?", renderedId)
                            .get("markdown"));

            assertEquals("markdown", rendered.getData().getArticle().getEditorType());
            String markdownUpdate =
                    "{"
                            + "\"logId\":"
                            + renderedId
                            + ","
                            + "\"version\":0,"
                            + "\"title\":\"Updated Markdown\","
                            + "\"alias\":\"updated-markdown\","
                            + "\"content\":\"\","
                            + "\"markdown\":\"## Updated\\n\\nnew body\","
                            + "\"typeId\":1,"
                            + "\"canComment\":true,"
                            + "\"recommended\":false,"
                            + "\"privacy\":false,"
                            + "\"rubbish\":false,"
                            + "\"transparentPublish\":false,"
                            + "\"editorType\":\"markdown\""
                            + "}";
            String legacyUpdate = markdownUpdate.replace(",\"editorType\":\"markdown\"", "");
            db.execute("update log set editor_type=null where logId=?", renderedId);
            var before =
                    db.queryOne(
                            "select version, content, markdown, editor_type from log where logId=?",
                            renderedId);
            org.junit.Assert.assertThrows(
                    ArticleMarkdownRenderException.class,
                    () ->
                            controller(
                                            db.cacheService(),
                                            Map.of(),
                                            legacyUpdate,
                                            new ResponseRecorder(),
                                            source -> null,
                                            db.dataSource())
                                    .update());
            assertEquals(
                    before,
                    db.queryOne(
                            "select version, content, markdown, editor_type from log where logId=?",
                            renderedId));
            controller(
                            db.cacheService(),
                            Map.of(),
                            legacyUpdate,
                            new ResponseRecorder(),
                            renderer,
                            db.dataSource())
                    .update();
            assertEquals(
                    "<h2>Updated</h2>\n<p>new body</p>\n",
                    db.queryOne("select content from log where logId=?", renderedId)
                            .get("content"));
            assertEquals(
                    "## Updated\n\nnew body",
                    db.queryOne("select markdown from log where logId=?", renderedId)
                            .get("markdown"));

            assertEquals(
                    "markdown",
                    db.queryOne("select editor_type from log where logId=?", renderedId)
                            .get("editor_type"));

            ResponseRecorder explicitResponse = new ResponseRecorder();
            controller(
                            db.cacheService(),
                            Map.of(),
                            articleBody("Explicit HTML", "explicit-html", true),
                            explicitResponse,
                            db.dataSource())
                    .create();
            AdminPageDataResponse<ArticleGlobalResponse> explicit =
                    (AdminPageDataResponse<ArticleGlobalResponse>) explicitResponse.rendered;
            Long explicitId = Long.valueOf(explicit.getData().getArticle().getLogId());
            assertEquals(
                    "<p>Explicit HTML content</p>",
                    db.queryOne("select content from log where logId=?", explicitId)
                            .get("content"));
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    public void shouldCreateAndUpdatePublishedArticleWithRefreshCachePathThroughRealDao()
            throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            setAdminToken();
            ResponseRecorder createResponse = new ResponseRecorder();
            controller(
                            db.cacheService(),
                            Map.of(),
                            articleBody("Published Title", "published-title", false),
                            createResponse,
                            db.dataSource())
                    .create();
            AdminPageDataResponse<ArticleGlobalResponse> created =
                    (AdminPageDataResponse<ArticleGlobalResponse>) createResponse.rendered;
            Long logId = Long.valueOf(created.getData().getArticle().getLogId());

            ResponseRecorder updateResponse = new ResponseRecorder();
            controller(
                            db.cacheService(),
                            Map.of(),
                            updateBody(
                                    logId.intValue(),
                                    "Published Updated",
                                    "published-updated",
                                    false),
                            updateResponse,
                            db.dataSource())
                    .update();
            AdminPageDataResponse<ArticleGlobalResponse> updated =
                    (AdminPageDataResponse<ArticleGlobalResponse>) updateResponse.rendered;
            Map<String, Object> row =
                    db.queryOne("select title,alias,rubbish,privacy from log where logId=?", logId);
            String auditLog =
                    String.valueOf(
                            db.queryOne("select value from website where name=?", "admin_audit_log")
                                    .get("value"));

            assertEquals("Published Title", created.getData().getArticle().getTitle());
            assertEquals("Published Updated", updated.getData().getArticle().getTitle());
            assertEquals("Published Updated", row.get("title"));
            assertEquals("published-updated", row.get("alias"));
            assertEquals(false, row.get("rubbish"));
            assertEquals(false, row.get("privacy"));
            assertTrue(auditLog.contains("CREATE_ARTICLE"));
            assertTrue(auditLog.contains("PUBLISH_ARTICLE"));
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    public void shouldRefreshBlogWhenPinnedArticleMovesToDraft() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            setAdminToken();
            ResponseRecorder createResponse = new ResponseRecorder();
            controller(
                            db.cacheService(),
                            Map.of(),
                            articleBody("Pinned Published", "pinned-published", false),
                            createResponse,
                            db.dataSource())
                    .create();
            AdminPageDataResponse<ArticleGlobalResponse> created =
                    (AdminPageDataResponse<ArticleGlobalResponse>) createResponse.rendered;
            Long logId = Long.valueOf(created.getData().getArticle().getLogId());
            new ArticlePinningService(
                            () -> new AdminLogRepository(db.dataSource()),
                            ApplicationServicesFixture.locks(db.dataSource()))
                    .pin(logId);
            long versionBeforeDraft = db.cacheService().getInitData().getVersion();

            controller(
                            db.cacheService(),
                            Map.of(),
                            updateBody(logId.intValue(), "Pinned Draft", "pinned-draft", true),
                            new ResponseRecorder(),
                            db.dataSource())
                    .update();

            assertTrue(db.cacheService().getInitData().getVersion() > versionBeforeDraft);
            assertEquals(
                    0,
                    ((Number) db.scalar("select sticky from log where logId=?", logId)).intValue());
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    public void shouldAcknowledgeDraftSaveBeforeSlowBlogRefreshAndAllowFurtherEdits()
            throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            setAdminToken();
            ResponseRecorder createdResponse = new ResponseRecorder();
            controller(
                            db.cacheService(),
                            Map.of(),
                            articleBody("Published", "published", false),
                            createdResponse,
                            db.dataSource())
                    .create();
            AdminPageDataResponse<ArticleGlobalResponse> created =
                    (AdminPageDataResponse<ArticleGlobalResponse>) createdResponse.rendered;
            int id = created.getData().getArticle().getLogId();
            CountDownLatch refreshStarted = new CountDownLatch(1);
            CountDownLatch releaseRefresh = new CountDownLatch(1);
            AtomicReference<Thread> refreshThread = new AtomicReference<>();
            PluginCorePlugin plugin =
                    (PluginCorePlugin)
                            Proxy.newProxyInstance(
                                    PluginCorePlugin.class.getClassLoader(),
                                    new Class<?>[] {PluginCorePlugin.class},
                                    (proxy, method, args) -> {
                                        if ("refreshCache".equals(method.getName())) {
                                            refreshThread.set(Thread.currentThread());
                                            refreshStarted.countDown();
                                            awaitIgnoringInterrupts(releaseRefresh);
                                            return true;
                                        }
                                        if (method.getReturnType() == boolean.class) return true;
                                        return null;
                                    });
            db.config().getAllPlugins().add(plugin);
            ResponseRecorder savedResponse = new ResponseRecorder();
            CompletableFuture<Void> saved = new CompletableFuture<>();
            Thread saveThread =
                    new Thread(
                            () -> {
                                try {
                                    setAdminToken();
                                    controller(
                                                    db.cacheService(),
                                                    Map.of(),
                                                    updateBody(
                                                            id, "Manual edit", "published", true),
                                                    savedResponse,
                                                    db.dataSource())
                                            .update();
                                    saved.complete(null);
                                } catch (Throwable error) {
                                    saved.completeExceptionally(error);
                                } finally {
                                    AdminTokenThreadLocal.remove();
                                }
                            });
            long versionBeforeSave = db.cacheService().getInitData().getVersion();
            try {
                saveThread.start();
                assertTrue(refreshStarted.await(5, TimeUnit.SECONDS));
                saved.get(2, TimeUnit.SECONDS);
                AdminPageDataResponse<ArticleGlobalResponse> response =
                        (AdminPageDataResponse<ArticleGlobalResponse>) savedResponse.rendered;
                assertEquals("Manual edit", response.getData().getArticle().getTitle());
                assertTrue(response.getData().getArticle().isRubbish());
                assertEquals(1, response.getData().getArticle().getVersion().intValue());
                assertTrue(db.cacheService().getInitData().getVersion() > versionBeforeSave);
                long refreshedVersion = db.cacheService().getInitData().getVersion();
                assertEquals(true, db.scalar("select rubbish from log where logId=?", id));

                String nextBody =
                        updateBody(id, "Second edit", "published", true)
                                .replace("\"version\":0", "\"version\":1");
                controller(
                                db.cacheService(),
                                Map.of(),
                                nextBody,
                                new ResponseRecorder(),
                                db.dataSource())
                        .update();
                assertEquals("Second edit", db.scalar("select title from log where logId=?", id));
                assertEquals(
                        2,
                        ((Number) db.scalar("select version from log where logId=?", id))
                                .intValue());
                assertEquals(
                        refreshedVersion, db.cacheService().getInitData().getVersion().longValue());
            } finally {
                releaseRefresh.countDown();
                saveThread.join(5000);
                Thread refresh = refreshThread.get();
                if (refresh != null && refresh != saveThread) refresh.join(5000);
                db.config().getAllPlugins().remove(plugin);
                assertFalse(saveThread.isAlive());
                if (refresh != null) assertFalse(refresh.isAlive());
            }
        }
    }

    @Test
    public void tracksJsonAndSseAfterLosingTheSaveResponse() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            setAdminToken();
            for (boolean stream : List.of(false, true)) {
                String alias = stream ? "receipt-sse" : "receipt-json";
                String id = java.util.UUID.randomUUID().toString();
                var input =
                        JsonParser.parseString(articleBody(alias, alias, false, stream))
                                .getAsJsonObject();
                input.addProperty("publishId", id);
                ResponseRecorder response = new ResponseRecorder();
                controller(db.cacheService(), Map.of(), input.toString(), response, db.dataSource())
                        .create();
                var check =
                        controller(
                                db.cacheService(),
                                Map.of("publishId", id),
                                "",
                                new ResponseRecorder(),
                                db.dataSource());
                var saved = check.publication().getData();
                for (int i = 0; i < 100 && "running".equals(saved.staticStatus); i++) {
                    Thread.sleep(10);
                    saved = check.publication().getData();
                }
                assertEquals("not-required", saved.staticStatus);
                assertTrue(saved.current);
                assertEquals(id, saved.publishId);
                assertEquals(
                        alias,
                        db.queryOne("select alias from log where logId=?", saved.articleId)
                                .get("alias"));
                if (stream) {
                    assertTrue(response.writtenBody.contains(id));
                    assertTrue(response.writtenBody.contains("event: publish-complete"));
                } else {
                    var detail =
                            (ArticleGlobalResponse)
                                    ((AdminPageDataResponse<?>) response.rendered).getData();
                    assertEquals(id, detail.publication.publishId);
                    assertEquals(detail.getArticle().getVersion().intValue(), saved.version);
                    assertThrows(
                            com.zrlog.common.exception.ArgsException.class,
                            () ->
                                    controller(
                                                    db.cacheService(),
                                                    Map.of(),
                                                    input.toString(),
                                                    new ResponseRecorder(),
                                                    db.dataSource())
                                            .create());
                }
                db.execute("update log set version=version+1 where logId=?", saved.articleId);
                assertFalse(check.publication().getData().current);
                assertFalse(check.retryPublication().getData().current);
                assertEquals(
                        saved.version + 1,
                        ((Number)
                                        db.queryOne(
                                                        "select version from log where logId=?",
                                                        saved.articleId)
                                                .get("version"))
                                .intValue());
            }
        }
    }

    @Test
    public void onlyPublicArticlesHaveAnUnversionedSharingUrl() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            setAdminToken();
            for (boolean privacy : List.of(false, true)) {
                String alias = privacy ? "private-post" : "shared-post";
                var input =
                        JsonParser.parseString(articleBody(alias, alias, false)).getAsJsonObject();
                input.addProperty("privacy", privacy);
                ResponseRecorder response = new ResponseRecorder();
                controller(db.cacheService(), Map.of(), input.toString(), response, db.dataSource())
                        .create();
                var detail =
                        (ArticleGlobalResponse)
                                ((AdminPageDataResponse<?>) response.rendered).getData();
                var article = detail.getArticle();
                if (privacy) {
                    assertNull(article.getCanonicalUrl());
                    assertTrue(article.getPreviewUrl().contains("/403?"));
                } else {
                    assertTrue(article.getCanonicalUrl().contains(alias));
                    assertFalse(article.getCanonicalUrl().contains("?"));
                    assertEquals(article.getCanonicalUrl(), article.getSocialPreview().getUrl());
                    assertEquals(
                            article.getCanonicalUrl() + "?v=" + article.getVersion(),
                            article.getPreviewUrl());
                }
            }
        }
    }

    @Test
    public void shouldCreatePublishedArticleWithTransparentPublishStreamThroughRealDao()
            throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            setAdminToken();
            ResponseRecorder response = new ResponseRecorder();

            controller(
                            db.cacheService(),
                            Map.of(),
                            articleBody("Stream Published", "stream-published", false, true),
                            response,
                            db.dataSource())
                    .create();
            Map<String, Object> row =
                    db.queryOne(
                            "select title,alias,rubbish,privacy from log where alias=?",
                            "stream-published");

            assertEquals("Stream Published", row.get("title"));
            assertEquals("stream-published", row.get("alias"));
            assertEquals(false, row.get("rubbish"));
            assertEquals(false, row.get("privacy"));
            int publishStartIndex = response.writtenBody.indexOf("event: publish-start");
            int articleEventIndex = response.writtenBody.indexOf("event: article");
            int articleEventEnd = response.writtenBody.indexOf("\n\n", articleEventIndex);
            assertTrue(publishStartIndex >= 0);
            assertTrue(articleEventIndex > publishStartIndex);
            assertTrue(articleEventEnd > articleEventIndex);
            String articleEvent =
                    response.writtenBody.substring(articleEventIndex, articleEventEnd);
            assertTrue(articleEvent.contains("\"previewUrl\":\""));
            assertTrue(articleEvent.contains("\"canonicalUrl\":\""));
            assertTrue(articleEvent.contains("stream-published"));
            assertTrue(response.writtenBody.contains("event: static-sync-skipped"));
            assertTrue(response.writtenBody.contains("event: publish-complete"));
            assertTrue(response.writtenBody.contains("Stream Published"));
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    public void shouldRenderExistingPublishedArticleAsTransparentPublishStreamThroughRealDao()
            throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            setAdminToken();
            ResponseRecorder createResponse = new ResponseRecorder();
            controller(
                            db.cacheService(),
                            Map.of(),
                            articleBody("Render Stream", "render-stream", false),
                            createResponse,
                            db.dataSource())
                    .create();
            AdminPageDataResponse<ArticleGlobalResponse> created =
                    (AdminPageDataResponse<ArticleGlobalResponse>) createResponse.rendered;
            CreateArticleRequest request = articleRequest("Render Stream");
            CreateOrUpdateArticleResponse saveResponse = new CreateOrUpdateArticleResponse();
            saveResponse.setLogId(Long.valueOf(created.getData().getArticle().getLogId()));
            saveResponse.setRubbish(false);
            saveResponse.setPrivacy(false);
            ResponseRecorder response = new ResponseRecorder();

            invoke(
                    controller(db.cacheService(), Map.of(), null, response, db.dataSource()),
                    "renderArticleSaveResponse",
                    request,
                    saveResponse);

            assertTrue(response.writtenBody.contains("event: article"));
            assertTrue(response.writtenBody.contains("event: publish-start"));
            assertTrue(response.writtenBody.contains("event: publish-complete"));
            assertTrue(response.writtenBody.contains("Render Stream"));
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    public void shouldUpdatePublishedArticleWithTransparentPublishStreamThroughRealDao()
            throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            setAdminToken();
            ResponseRecorder createResponse = new ResponseRecorder();
            controller(
                            db.cacheService(),
                            Map.of(),
                            articleBody("Before Stream Update", "before-stream-update", false),
                            createResponse,
                            db.dataSource())
                    .create();
            AdminPageDataResponse<ArticleGlobalResponse> created =
                    (AdminPageDataResponse<ArticleGlobalResponse>) createResponse.rendered;
            Long logId = Long.valueOf(created.getData().getArticle().getLogId());
            ResponseRecorder response = new ResponseRecorder();

            controller(
                            db.cacheService(),
                            Map.of(),
                            updateBody(
                                    logId.intValue(),
                                    "After Stream Update",
                                    "after-stream-update",
                                    false,
                                    true),
                            response,
                            db.dataSource())
                    .update();
            Map<String, Object> row =
                    db.queryOne("select title,alias,rubbish,privacy from log where logId=?", logId);

            assertEquals("After Stream Update", row.get("title"));
            assertEquals("after-stream-update", row.get("alias"));
            assertEquals(false, row.get("rubbish"));
            assertEquals(false, row.get("privacy"));
            assertTrue(response.writtenBody.contains("event: article"));
            assertTrue(response.writtenBody.contains("event: publish-start"));
            assertTrue(response.writtenBody.contains("event: publish-complete"));
            assertTrue(response.writtenBody.contains("After Stream Update"));
        }
    }

    @Test
    public void shouldUseWebsiteConfiguredArticlePageSizeWhenRequestSizeIsMissing()
            throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            setAdminToken();
            db.putWebsite("admin_article_page_size", 1);
            controller(
                            db.cacheService(),
                            Map.of(),
                            articleBody("First Draft", "first-draft", true),
                            new ResponseRecorder(),
                            db.dataSource())
                    .create();
            controller(
                            db.cacheService(),
                            Map.of(),
                            articleBody("Second Draft", "second-draft", true),
                            new ResponseRecorder(),
                            db.dataSource())
                    .create();

            AdminPageDataResponse<ArticlePageData> page =
                    controller(
                                    db.cacheService(),
                                    Map.of("status", "draft"),
                                    null,
                                    new ResponseRecorder(),
                                    db.dataSource())
                            .index();

            assertEquals(2L, page.getData().getTotalElements());
            assertEquals(1, page.getData().getRows().size());
        }
    }

    @Test
    public void shouldUseDefaultArticlePageSizeWhenWebsiteConfigIsBlank() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            setAdminToken();
            db.putWebsite("admin_article_page_size", "");
            controller(
                            db.cacheService(),
                            Map.of(),
                            articleBody("Default Size Draft", "default-size-draft", true),
                            new ResponseRecorder(),
                            db.dataSource())
                    .create();

            AdminPageDataResponse<ArticlePageData> page =
                    controller(
                                    db.cacheService(),
                                    Map.of("status", "draft"),
                                    null,
                                    new ResponseRecorder(),
                                    db.dataSource())
                            .index();

            assertEquals(1L, page.getData().getTotalElements());
            assertEquals(1, page.getData().getRows().size());
        }
    }

    @Test
    public void shouldDeleteArticleThroughRealDao() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            setAdminToken();
            ResponseRecorder createResponse = new ResponseRecorder();
            controller(
                            db.cacheService(),
                            Map.of(),
                            articleBody("Delete Draft", "delete-draft", true),
                            createResponse,
                            db.dataSource())
                    .create();
            AdminPageDataResponse<?> created = (AdminPageDataResponse<?>) createResponse.rendered;
            ArticleGlobalResponse data = (ArticleGlobalResponse) created.getData();
            String id = data.getArticle().getLogId().toString();

            DeleteResponse deleteResponse =
                    controller(
                                    db.cacheService(),
                                    Map.of("id", id),
                                    null,
                                    new ResponseRecorder(),
                                    db.dataSource())
                            .delete();

            assertTrue(deleteResponse.getData().getDelete());
            assertEquals(
                    null, db.queryOne("select logId from log where logId=?", Long.valueOf(id)));
        }
    }

    @Test
    public void shouldRecordPublishCheckNoticesThroughPublishingService() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            db.putWebsite("cache_v1:message_center_operation_notices_v2", "[]");
            AIPublishCheckService publishingService =
                    new AIPublishCheckService(
                            ApplicationServicesFixture.settings(db.dataSource()),
                            ApplicationServicesFixture.operations(db.dataSource()),
                            AIServiceDependencies.writing(db.dataSource()),
                            AIServiceDependencies.conversations(db.dataSource()),
                            com.zrlog.admin.support.AccountServicesFixture.component(
                                            db.dataSource())
                                    .identities(),
                            com.zrlog.admin.support.AccountServicesFixture.component(
                                            db.dataSource())
                                    .permissions());

            publishingService.recordPublishCheckSuccess(
                    7L, "Checked Article", Map.of("score", 90, "items", List.of("ok")));
            publishingService.recordPublishCheckError(8L, "Broken Article", "bad check");
            String stored =
                    String.valueOf(
                            db.queryOne(
                                            "select value from website where name=?",
                                            "cache_v1:message_center_operation_notices_v2")
                                    .get("value"));

            assertTrue(stored.contains("Checked Article"));
            assertTrue(stored.contains("\"score\":90"));
            assertTrue(stored.contains("Broken Article"));
            assertFalse(stored.contains("bad check"));
            assertTrue(
                    stored.contains("admin.messageCenter.operation.publishCheck.errorDescription"));
        }
    }

    @Test
    public void shouldManageArticleAiMessagesThroughRealWebsiteTable() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.execute(
                    "insert into log(logId,userId,typeId,title,markdown,rubbish,privacy,version) values(?,?,?,?,?,?,?,?)",
                    9,
                    1,
                    1,
                    "Article",
                    "Body",
                    true,
                    false,
                    0);
            db.loadAdminWebModules();
            applicationConfig = db.config();
            setAdminToken();
            AIResponseEntry.AIContentEntry message =
                    new AIResponseEntry.AIContentEntry("user", "Check this article");
            message.setMessageType("knowledge");
            assertTrue(
                    new AIConversationService(
                                    AccountServicesFixture.component(db.dataSource()).security(),
                                    ApplicationServicesFixture.websiteKv(db.dataSource()),
                                    () -> new WebSiteRepository(db.dataSource()),
                                    new AIFileService(),
                                    AIServiceDependencies.approvals(db.dataSource()),
                                    new com.zrlog.admin.business.ai.service.AIConversationIndex(
                                            AccountServicesFixture.component(db.dataSource())
                                                    .security()))
                            .captureAccount(
                                    Math.max(
                                            1,
                                            com.zrlog.admin.web.token.AdminTokenThreadLocal
                                                    .getUserId()))
                            .appendAIMessageEntries(List.of(message), 9L));

            ApiStandardResponse<Boolean> updated =
                    aiController(
                                    Map.of("id", "9"),
                                    "{\"messageId\":\""
                                            + message.getMessageId()
                                            + "\",\"tool\":\"publishCheck\","
                                            + "\"payload\":{\"ok\":true}}",
                                    new ResponseRecorder(),
                                    db.dataSource())
                            .updateAiMessage();
            ApiStandardResponse<ArticleAIMessageExportResponse> exported =
                    aiController(Map.of("id", "9"), null, new ResponseRecorder(), db.dataSource())
                            .exportAiMessages();
            ApiStandardResponse<Boolean> cleared =
                    aiController(Map.of("id", "9"), null, new ResponseRecorder(), db.dataSource())
                            .clearAiMessages();
            ApiStandardResponse<ArticleAIMessageExportResponse> afterClear =
                    aiController(Map.of("id", "9"), null, new ResponseRecorder(), db.dataSource())
                            .exportAiMessages();

            assertEquals("user", message.getRole());
            assertEquals("knowledge", message.getMessageType());
            assertFalse(message.getMessageId().isEmpty());
            assertTrue(updated.getData());
            assertEquals(1, exported.getData().getMessageCount());
            assertTrue(cleared.getData());
            assertEquals(0, afterClear.getData().getMessageCount());
        }
    }

    @Test
    public void shouldApplyExternalCoverAndUpdateAiMessagePayloadThroughRealWebsiteTable()
            throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            setAdminToken();
            AIResponseEntry.AIContentEntry message =
                    new AIResponseEntry.AIContentEntry("assistant", "Cover");
            assertTrue(
                    new AIConversationService(
                                    AccountServicesFixture.component(db.dataSource()).security(),
                                    ApplicationServicesFixture.websiteKv(db.dataSource()),
                                    () -> new WebSiteRepository(db.dataSource()),
                                    new AIFileService(),
                                    AIServiceDependencies.approvals(db.dataSource()),
                                    new com.zrlog.admin.business.ai.service.AIConversationIndex(
                                            AccountServicesFixture.component(db.dataSource())
                                                    .security()))
                            .captureAccount(
                                    Math.max(
                                            1,
                                            com.zrlog.admin.web.token.AdminTokenThreadLocal
                                                    .getUserId()))
                            .appendAIMessageEntries(List.of(message), 9L));
            String messageId = message.getMessageId();

            ApiStandardResponse<UploadFileResponse> applied =
                    aiController(
                                    Map.of("id", "9"),
                                    "{\"dataUrl\":\"/attached/cover.png\",\"extension\":\"png\",\"messageId\":\""
                                            + messageId
                                            + "\"}",
                                    new ResponseRecorder(),
                                    db.dataSource())
                            .applyCover();
            String stored =
                    String.valueOf(
                            db.queryOne(
                                            "select value from website where name=?",
                                            "ai_chat_message_u1_9")
                                    .get("value"));

            assertEquals("/attached/cover.png", applied.getData().getUrl());
            assertTrue(stored.contains("\"messageId\":\"" + messageId + "\""));
            assertTrue(stored.contains("\"tool\":\"cover\""));
            assertTrue(stored.contains("\"url\":\"/attached/cover.png\""));
        }
    }

    @Test
    public void shouldAuthorizeChatArticleFromBodyWithoutRequiringQueryId() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            db.execute("update user set role='editor' where userId=1");
            db.execute(
                    "insert into user(userId,userName,role) values(?,?,?)", 2, "writer", "author");
            db.execute(
                    "insert into log(logId,userId,typeId,title,privacy,rubbish) values(?,?,?,?,?,?)",
                    9,
                    2,
                    1,
                    "Private article",
                    true,
                    false);
            String body = "{\"input\":\"Read this article\",\"articleId\":9}";
            AccountServicesFixture.component(db.dataSource())
                    .routeAuthorizer()
                    .checkRoute(
                            AccountServicesFixture.component(db.dataSource())
                                    .requestIdentity()
                                    .current(),
                            AssistantChatController.class.getMethod("ai"),
                            request(Map.of(), body));
            org.junit.Assert.assertThrows(
                    PermissionErrorException.class,
                    () ->
                            aiController(Map.of(), body, new ResponseRecorder(), db.dataSource())
                                    .ai());
            org.junit.Assert.assertThrows(
                    ArgsException.class,
                    () ->
                            aiController(
                                            Map.of(),
                                            "{\"input\":\"Hello\",\"articleId\":0}",
                                            new ResponseRecorder(),
                                            db.dataSource())
                                    .ai());
        }
    }

    @Test
    public void shouldReturnAiToolConfigurationErrorAsSseResponse() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            ResponseRecorder response = new ResponseRecorder();

            aiController(
                            Map.of(
                                    "id",
                                    "0",
                                    "input",
                                    "check before publish",
                                    "tool",
                                    "publishCheck"),
                            "{\"title\":\"Article\",\"markdown\":\"Markdown\",\"digest\":\"Digest\",\"keywords\":\"java\"}",
                            response,
                            db.dataSource())
                    .ai();

            assertEquals(200, response.statusCode);
            assertTrue(response.writtenBody.contains("event: ai-error"));
            assertTrue(response.writtenBody.contains("\"errorType\":\"configuration_required\""));
            assertTrue(
                    response.writtenBody.contains(
                            I18nUtil.getAdminBackendStringFromRes("admin.ai.error.configuration")));
            assertFalse(response.writtenBody.contains("ai_provider"));
        }
    }

    @Test
    public void shouldShortCircuitPublishCheckAndEmitReadyStatesWithoutCallingAi()
            throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            ArticlePublishingService publishingService =
                    new ArticlePublishingService(
                            new AdminArticleService(
                                    () -> ArticleConversationBindings.NONE,
                                    AccountServicesFixture.component(db.dataSource()).permissions(),
                                    AccountServicesFixture.component(db.dataSource()).identities(),
                                    AccountServicesFixture.component(db.dataSource()).preferences(),
                                    new ArticleVersionService(
                                            AccountServicesFixture.component(db.dataSource())
                                                    .permissions(),
                                            () -> new AdminLogRepository(db.dataSource()),
                                            () -> new LogVersionRepository(db.dataSource())),
                                    new ArticlePinningService(
                                            () -> new AdminLogRepository(db.dataSource()),
                                            ApplicationServicesFixture.locks(db.dataSource())),
                                    () -> new AdminLogRepository(db.dataSource()),
                                    ApplicationServicesFixture.locks(db.dataSource()),
                                    ApplicationServicesFixture.cacheRefresh(
                                            db.cacheService(), db.config())),
                            new ArticleQueryService(
                                    db.cacheService(),
                                    () -> ArticleEditorDecorator.NONE,
                                    new AdminPageDataFactory(
                                            ApplicationServicesFixture.site(db.config()),
                                            ApplicationServicesFixture.buildId(db.resources()),
                                            ApplicationServicesFixture.messages(db.dataSource())),
                                    AccountServicesFixture.component(db.dataSource()).permissions(),
                                    AccountServicesFixture.component(db.dataSource()).preferences(),
                                    () -> new AdminLogRepository(db.dataSource())),
                            ApplicationServicesFixture.cacheRefresh(db.cacheService(), db.config()),
                            markdown -> null,
                            ApplicationServicesFixture.audit(db.dataSource()),
                            ApplicationServicesFixture.operations(db.dataSource()));
            CreateArticleRequest request = new CreateArticleRequest();
            request.setTransparentPublish(true);
            request.setRubbish(false);
            request.setPrivacy(false);
            AIArticleGlobalResponse global = new AIArticleGlobalResponse();
            global.setPublishCheckEnabled(false);
            global.setAiConfigured(true);
            AdminPageDataResponse<ArticleGlobalResponse> detail =
                    new AdminPageDataFactory(
                                    ApplicationServicesFixture.site(db.config()),
                                    ApplicationServicesFixture.buildId(db.resources()),
                                    ApplicationServicesFixture.messages(db.dataSource()))
                            .response(
                                    AccountServicesFixture.component(db.dataSource())
                                            .requestIdentity()
                                            .current(),
                                    global);

            assertTrue(publishingService.shouldUseTransparentPublishStream(request));
            assertNull(
                    new AIPublishCheckService(
                                    ApplicationServicesFixture.settings(db.dataSource()),
                                    ApplicationServicesFixture.operations(db.dataSource()),
                                    AIServiceDependencies.writing(db.dataSource()),
                                    AIServiceDependencies.conversations(db.dataSource()),
                                    com.zrlog.admin.support.AccountServicesFixture.component(
                                                    db.dataSource())
                                            .identities(),
                                    com.zrlog.admin.support.AccountServicesFixture.component(
                                                    db.dataSource())
                                            .permissions())
                            .startPublishCheck(
                                    com.zrlog.admin.business.ai.service.AIServiceDependencies.actor(
                                            db.dataSource()),
                                    detail.getData(),
                                    request));

            request.setPrivacy(true);
            global.setPublishCheckEnabled(true);
            global.setAiConfigured(false);

            assertFalse(publishingService.shouldUseTransparentPublishStream(request));
            assertNull(
                    new AIPublishCheckService(
                                    ApplicationServicesFixture.settings(db.dataSource()),
                                    ApplicationServicesFixture.operations(db.dataSource()),
                                    AIServiceDependencies.writing(db.dataSource()),
                                    AIServiceDependencies.conversations(db.dataSource()),
                                    com.zrlog.admin.support.AccountServicesFixture.component(
                                                    db.dataSource())
                                            .identities(),
                                    com.zrlog.admin.support.AccountServicesFixture.component(
                                                    db.dataSource())
                                            .permissions())
                            .startPublishCheck(
                                    com.zrlog.admin.business.ai.service.AIServiceDependencies.actor(
                                            db.dataSource()),
                                    detail.getData(),
                                    request));

            String successPayload =
                    emitPublishCheck(
                            CompletableFuture.completedFuture(
                                    new PublishCheckResponse(
                                            new PublishCheckToolPayload(
                                                    "publishCheck", Map.of("ok", true)),
                                            null,
                                            null,
                                            List.of())),
                            false);
            CompletableFuture<PublishCheckResponse> failed = new CompletableFuture<>();
            failed.completeExceptionally(new IllegalStateException("publish failed"));
            String errorPayload = emitPublishCheck(failed, true);

            assertTrue(successPayload.contains("event: publish-check-complete"));
            assertTrue(successPayload.contains("\"ok\":true"));
            assertTrue(errorPayload.contains("event: publish-check-error"));
            assertTrue(
                    errorPayload.contains(
                            I18nUtil.getAdminBackendStringFromRes(
                                    "admin.article.publishCheck.error.failed")));
            assertFalse(errorPayload.contains("publish failed"));
        }
    }

    @Test(timeout = 5000)
    public void shouldEmitPublishCheckErrorWhenWaitTimesOut() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            String payload = emitPublishCheck(new CompletableFuture<>(), true, 20);
            CompletableFuture<PublishCheckResponse> duringSync = new CompletableFuture<>();
            String expired = emitPublishCheck(duringSync, false, 0);
            assertTrue(expired.contains("event: publish-check-error"));
            assertTrue(expired.contains("60"));
            assertTrue(duringSync.isCancelled());

            assertTrue(payload.contains("event: publish-check-error"));
            assertTrue(
                    payload.contains(
                            I18nUtil.getAdminBackendStringFromRes(
                                    "admin.article.publishCheck.error.timeout")));
        }
    }

    @Test(timeout = 5000)
    public void shouldPreventLatePublishCheckPersistenceAfterTimeout() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            db.putWebsite("cache_v1:message_center_operation_notices_v2", "[]");
            CountDownLatch generationStarted = new CountDownLatch(1);
            CountDownLatch releaseGeneration = new CountDownLatch(1);
            CountDownLatch generationFinished = new CountDownLatch(1);
            AtomicBoolean commitAttempted = new AtomicBoolean(false);
            AtomicBoolean persistenceCalled = new AtomicBoolean(false);
            PublishCheckPersistenceGuard guard = new PublishCheckPersistenceGuard();
            CompletableFuture<PublishCheckResponse> future =
                    CompletableFuture.supplyAsync(
                            () -> {
                                generationStarted.countDown();
                                try {
                                    awaitIgnoringInterrupts(releaseGeneration);
                                    commitAttempted.set(true);
                                    return guard.commit(
                                            () -> {
                                                persistenceCalled.set(true);
                                                AIResponseEntry.AIContentEntry entry =
                                                        new AIResponseEntry.AIContentEntry(
                                                                "assistant", "late AI result");
                                                entry.setMessageId("late-ai-message");
                                                new AIConversationService(
                                                                AccountServicesFixture.component(
                                                                                db.dataSource())
                                                                        .security(),
                                                                ApplicationServicesFixture
                                                                        .websiteKv(db.dataSource()),
                                                                () ->
                                                                        new WebSiteRepository(
                                                                                db.dataSource()),
                                                                new AIFileService(),
                                                                AIServiceDependencies.approvals(
                                                                        db.dataSource()),
                                                                new com.zrlog.admin.business.ai
                                                                        .service
                                                                        .AIConversationIndex(
                                                                        AccountServicesFixture
                                                                                .component(
                                                                                        db
                                                                                                .dataSource())
                                                                                .security()))
                                                        .captureAccount(
                                                                Math.max(
                                                                        1,
                                                                        com.zrlog.admin.web.token
                                                                                .AdminTokenThreadLocal
                                                                                .getUserId()))
                                                        .appendAIMessageEntries(
                                                                List.of(entry), 42L);
                                                new MessageCenterOperationService(
                                                                ApplicationServicesFixture.messages(
                                                                        db.dataSource()),
                                                                ApplicationServicesFixture
                                                                        .websiteCache(
                                                                                db.dataSource()))
                                                        .recordPublishCheckSuccess(
                                                                42L, "Late publish check", 100, 0);
                                                return publishCheckResponse();
                                            });
                                } catch (Exception e) {
                                    throw new CompletionException(e);
                                } finally {
                                    generationFinished.countDown();
                                }
                            });
            PublishCheckTask task = new PublishCheckTask(future, guard, 42L, "Late publish check");

            assertTrue(generationStarted.await(1, TimeUnit.SECONDS));
            String payload = emitPublishCheck(task, true, 20);
            releaseGeneration.countDown();
            assertTrue(generationFinished.await(1, TimeUnit.SECONDS));

            assertTrue(payload.contains("event: publish-check-error"));
            assertTrue(
                    payload.contains(
                            I18nUtil.getAdminBackendStringFromRes(
                                    "admin.article.publishCheck.error.timeout")));
            assertTrue(future.isCancelled());
            assertTrue(commitAttempted.get());
            assertFalse(persistenceCalled.get());
            assertNull(
                    db.queryOne("select value from website where name=?", "ai_chat_message_u1_42"));
            String storedNotices =
                    String.valueOf(
                            db.queryOne(
                                            "select value from website where name=?",
                                            "cache_v1:message_center_operation_notices_v2")
                                    .get("value"));
            assertEquals(1, countOccurrences(storedNotices, "Late publish check"));
            assertFalse(
                    storedNotices.contains(
                            I18nUtil.getAdminBackendStringFromRes(
                                    "admin.messageCenter.operation.publishCheck.title")));
        }
    }

    @Test(timeout = 5000)
    public void shouldIgnoreLatePublishCheckFailureAfterTimeoutNotice() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            db.putWebsite("cache_v1:message_center_operation_notices_v2", "[]");
            CountDownLatch generationStarted = new CountDownLatch(1);
            CountDownLatch releaseGeneration = new CountDownLatch(1);
            CountDownLatch generationFinished = new CountDownLatch(1);
            PublishCheckPersistenceGuard guard = new PublishCheckPersistenceGuard();
            CompletableFuture<PublishCheckResponse> future =
                    CompletableFuture.supplyAsync(
                            () -> {
                                generationStarted.countDown();
                                try {
                                    awaitIgnoringInterrupts(releaseGeneration);
                                    throw new CompletionException(
                                            new IllegalStateException("late provider failure"));
                                } finally {
                                    generationFinished.countDown();
                                }
                            });
            PublishCheckTask task =
                    new PublishCheckTask(future, guard, 43L, "Late failed publish check");

            assertTrue(generationStarted.await(1, TimeUnit.SECONDS));
            String payload = emitPublishCheck(task, true, 20);
            releaseGeneration.countDown();
            assertTrue(generationFinished.await(1, TimeUnit.SECONDS));

            assertTrue(payload.contains("event: publish-check-error"));
            String storedNotices =
                    String.valueOf(
                            db.queryOne(
                                            "select value from website where name=?",
                                            "cache_v1:message_center_operation_notices_v2")
                                    .get("value"));
            assertEquals(1, countOccurrences(storedNotices, "Late failed publish check"));
            assertFalse(storedNotices.contains("late provider failure"));
        }
    }

    @Test(timeout = 5000)
    public void shouldEmitCommittedPublishCheckWhenCommitWinsTimeoutRace() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            PublishCheckPersistenceGuard guard = new PublishCheckPersistenceGuard();
            PublishCheckResponse response =
                    guard.commit(AdminArticleControllerDatabaseTest::publishCheckResponse);
            CompletableFuture<PublishCheckResponse> future = new CompletableFuture<>();
            PublishCheckTask task =
                    new PublishCheckTask(future, guard, null, "Committed publish check");

            String payload = emitPublishCheck(task, true, 20);

            assertNotNull(response);
            assertTrue(payload.contains("event: publish-check-complete"));
            assertTrue(payload.contains("\"ok\":true"));
            assertFalse(future.isCancelled());
        }
    }

    @Test
    public void shouldSendCompletedPublishCheckOnlyOnceAcrossCompetingCallbacks() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            CompletableFuture<PublishCheckResponse> future =
                    CompletableFuture.completedFuture(publishCheckResponse());
            PublishCheckTask task =
                    new PublishCheckTask(future, new PublishCheckPersistenceGuard(), null, null);

            String payload = emitPublishCheck(task, false, null, 2);

            assertEquals(1, countOccurrences(payload, "event: publish-check-complete"));
        }
    }

    @Test
    public void shouldRecordFailedPublishCheckOnlyOnceAcrossCompetingCallbacks() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            db.putWebsite("cache_v1:message_center_operation_notices_v2", "[]");
            CompletableFuture<PublishCheckResponse> future = new CompletableFuture<>();
            future.completeExceptionally(new IllegalStateException("provider unavailable"));
            PublishCheckTask task =
                    new PublishCheckTask(
                            future,
                            new PublishCheckPersistenceGuard(),
                            44L,
                            "Failed publish check");

            String payload = emitPublishCheck(task, true, null, 2);
            String storedNotices =
                    String.valueOf(
                            db.queryOne(
                                            "select value from website where name=?",
                                            "cache_v1:message_center_operation_notices_v2")
                                    .get("value"));

            assertEquals(1, countOccurrences(payload, "event: publish-check-error"));
            assertEquals(1, countOccurrences(storedNotices, "Failed publish check"));
            var notices = com.google.gson.JsonParser.parseString(storedNotices).getAsJsonArray();
            assertEquals(1, notices.size());
            assertEquals(
                    "admin.article.publishCheck.error.failed",
                    notices.get(0).getAsJsonObject().get("descriptionKey").getAsString());
            assertFalse(storedNotices.contains("provider unavailable"));
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    public void shouldStartPublishCheckAndRecordConfigurationErrorThroughRealWebsiteTable()
            throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            db.loadAdminWebModules();
            applicationConfig = db.config();
            db.putWebsite("cache_v1:message_center_operation_notices_v2", "[]");
            AdminArticleController controller =
                    controller(
                            db.cacheService(),
                            Map.of(),
                            null,
                            new ResponseRecorder(),
                            db.dataSource());
            CreateArticleRequest request = articleRequest("Publish Check");
            request.setMarkdown("");
            request.setContent("Publish Check content");
            db.execute(
                    "insert into log(logId,userId,typeId,title,rubbish,privacy) values(42,1,1,'Publish Check',false,false)");
            LoadEditArticleResponse article = new LoadEditArticleResponse();
            article.setLogId(42);
            AIArticleGlobalResponse global = new AIArticleGlobalResponse();
            global.setArticle(article);
            global.setPublishCheckEnabled(true);
            global.setAiConfigured(true);
            AdminPageDataResponse<ArticleGlobalResponse> detail =
                    new AdminPageDataFactory(
                                    ApplicationServicesFixture.site(db.config()),
                                    ApplicationServicesFixture.buildId(db.resources()),
                                    ApplicationServicesFixture.messages(db.dataSource()))
                            .response(
                                    AccountServicesFixture.component(db.dataSource())
                                            .requestIdentity()
                                            .current(),
                                    global);

            PublishCheckTask task =
                    new AIPublishCheckService(
                                    ApplicationServicesFixture.settings(db.dataSource()),
                                    ApplicationServicesFixture.operations(db.dataSource()),
                                    AIServiceDependencies.writing(db.dataSource()),
                                    AIServiceDependencies.conversations(db.dataSource()),
                                    com.zrlog.admin.support.AccountServicesFixture.component(
                                                    db.dataSource())
                                            .identities(),
                                    com.zrlog.admin.support.AccountServicesFixture.component(
                                                    db.dataSource())
                                            .permissions())
                            .startPublishCheck(
                                    com.zrlog.admin.business.ai.service.AIServiceDependencies.actor(
                                            db.dataSource()),
                                    detail.getData(),
                                    request);

            assertNotNull(task);
            String payload = emitPublishCheck(task, true, null);

            assertTrue(payload.contains("event: publish-check-error"));
            String stored =
                    String.valueOf(
                            db.queryOne(
                                            "select value from website where name=?",
                                            "cache_v1:message_center_operation_notices_v2")
                                    .get("value"));
            assertTrue(stored.contains("Publish Check"));
            assertTrue(stored.contains("admin.article.publishCheck.error.failed"));
            assertTrue(
                    payload.contains(
                            I18nUtil.getAdminBackendStringFromRes("admin.ai.error.configuration")));
            assertFalse(stored.contains("ai_provider"));
        }
    }

    private AdminArticleController controller(
            CacheService cache,
            Map<String, String> params,
            String body,
            ResponseRecorder response,
            DataSourceWrapper testDataSource)
            throws Exception {
        AdminArticleController controller =
                applicationConfig
                        .getServerConfig()
                        .getBindings()
                        .build()
                        .get(ContentComponent.class)
                        .adminArticleController();
        setControllerField(controller, "request", request(params, body));
        setControllerField(controller, "response", response.response());
        return controller;
    }

    private AdminArticleController controller(
            CacheService cache,
            Map<String, String> params,
            String body,
            ResponseRecorder response,
            MarkdownRenderer renderer,
            DataSourceWrapper testDataSource)
            throws Exception {
        // Isolate the Markdown renderer for its boundary contract; keep the application graph's
        // article service, preferences, metadata and publisher rather than rebuilding their trees.
        var bindings = applicationConfig.getServerConfig().getBindings().build();
        var account = bindings.get(AccountComponent.class);
        var articles = bindings.get(ContentComponent.class).articles();
        AdminArticleController controller =
                new AdminArticleController(
                        bindings.get(com.zrlog.admin.web.di.content.ContentComponent.class)
                                .queries(),
                        bindings.get(ContentComponent.class).drafts(),
                        new ArticlePublishingService(
                                articles,
                                bindings.get(com.zrlog.admin.web.di.content.ContentComponent.class)
                                        .queries(),
                                bindings.get(CacheRefreshService.class),
                                renderer,
                                ApplicationServicesFixture.audit(testDataSource),
                                ApplicationServicesFixture.operations(testDataSource)),
                        bindings.get(AdminStaticSiteSsePublisher.class),
                        () -> {
                            AIWebSetup ai = applicationConfig.getWebSetup(AIWebSetup.class);
                            return ai == null ? null : ai.articlePublishCheck();
                        },
                        account.pages(),
                        account.preferences(),
                        account.requestIdentity());
        setControllerField(controller, "request", request(params, body));
        setControllerField(controller, "response", response.response());
        return controller;
    }

    private String emitPublishCheck(CompletableFuture<PublishCheckResponse> future, boolean wait)
            throws Exception {
        return emitPublishCheck(future, wait, null);
    }

    private String emitPublishCheck(
            CompletableFuture<PublishCheckResponse> future, boolean wait, Integer timeoutMillis)
            throws Exception {
        return emitPublishCheck(
                new PublishCheckTask(future, new PublishCheckPersistenceGuard(), null, null),
                wait,
                timeoutMillis);
    }

    private String emitPublishCheck(PublishCheckTask task, boolean wait, Integer timeoutMillis)
            throws Exception {
        return emitPublishCheck(task, wait, timeoutMillis, 1);
    }

    private String emitPublishCheck(
            PublishCheckTask task, boolean wait, Integer timeoutMillis, int attempts)
            throws Exception {
        var publishCheck = applicationConfig.getWebSetup(AIWebSetup.class).articlePublishCheck();
        try (PipedInputStream inputStream = new PipedInputStream();
                PipedOutputStream outputStream = new PipedOutputStream(inputStream)) {
            AdminSseEmitter emitter = new AdminSseEmitter(outputStream);
            AtomicBoolean sent = new AtomicBoolean(false);
            for (int i = 0; i < attempts; i++) {
                if (timeoutMillis == null) {
                    invoke(publishCheck, "sendPublishCheckIfReady", task, sent, emitter, wait);
                } else {
                    invoke(
                            publishCheck,
                            "sendPublishCheckIfReady",
                            task,
                            sent,
                            emitter,
                            wait,
                            timeoutMillis.longValue());
                }
            }
            outputStream.close();
            return new String(inputStream.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    private static class ResponseRecorder {
        private Object rendered;
        private int statusCode = -1;
        private String writtenBody = "";

        private HttpResponse response() {
            return (HttpResponse)
                    Proxy.newProxyInstance(
                            AdminArticleControllerDatabaseTest.class.getClassLoader(),
                            new Class[] {HttpResponse.class},
                            (proxy, method, args) -> {
                                if ("renderJson".equals(method.getName())) {
                                    rendered = args[0];
                                }
                                if ("write".equals(method.getName())
                                        && args != null
                                        && args.length >= 2) {
                                    statusCode = (int) args[1];
                                    if (args[0] instanceof InputStream) {
                                        writtenBody =
                                                new String(
                                                        ((InputStream) args[0]).readAllBytes(),
                                                        StandardCharsets.UTF_8);
                                    }
                                }
                                if ("write".equals(method.getName())
                                        && args != null
                                        && args.length == 1
                                        && args[0] instanceof InputStream) {
                                    writtenBody =
                                            new String(
                                                    ((InputStream) args[0]).readAllBytes(),
                                                    StandardCharsets.UTF_8);
                                }
                                if ("getHeader".equals(method.getName())) {
                                    return new HashMap<String, String>();
                                }
                                if ("addHeader".equals(method.getName())) {
                                    return null;
                                }
                                return null;
                            });
        }
    }
}

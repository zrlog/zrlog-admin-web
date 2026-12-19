package com.zrlog.admin.business.service;

import static org.junit.Assert.*;

import com.hibegin.common.util.http.handle.CloseResponseHandle;
import com.hibegin.http.HttpMethod;
import com.zrlog.admin.business.content.ArticleEditorDecorator;
import com.zrlog.admin.business.rest.request.AdminDashboardCardRequest;
import com.zrlog.admin.business.rest.request.AdminDashboardConfigRequest;
import com.zrlog.admin.business.rest.response.AdminDashboardCardConfigResponse;
import com.zrlog.admin.business.rest.response.AdminDashboardCardResponse;
import com.zrlog.admin.business.rest.response.AdminDashboardConfigResponse;
import com.zrlog.admin.business.rest.response.FirstUseChecklistResponse;
import com.zrlog.admin.data.repository.AdminCommentRepository;
import com.zrlog.admin.data.repository.AdminLogRepository;
import com.zrlog.admin.support.AccountServicesFixture;
import com.zrlog.admin.support.ApplicationServicesFixture;
import com.zrlog.admin.support.InMemoryZrLogDatabase;
import com.zrlog.admin.support.RuntimeInfoFixture;
import com.zrlog.business.plugin.PluginCorePlugin;
import com.zrlog.business.service.WebsiteKvService;
import com.zrlog.common.ZrLogConfig;
import com.zrlog.common.vo.AdminTokenVO;
import com.zrlog.data.repository.WebSiteRepository;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpHeaders;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.TimeUnit;
import javax.net.ssl.SSLSession;
import org.junit.Test;

public class AdminDashboardServiceTest {

    private ZrLogConfig applicationConfig;
    private final DashboardLayoutPolicy layout = new DashboardLayoutPolicy();
    private final DashboardPluginLoader loader = new DashboardPluginLoader(() -> null);

    private static AdminDashboardCardConfigResponse cardConfig(
            String id, Boolean enabled, Integer sort) {
        AdminDashboardCardConfigResponse card = new AdminDashboardCardConfigResponse();
        card.setId(id);
        card.setEnabled(enabled);
        card.setSort(sort);
        return card;
    }

    private static AdminDashboardCardConfigResponse findCard(
            List<AdminDashboardCardConfigResponse> cards, String id) {
        for (AdminDashboardCardConfigResponse card : cards) {
            if (id.equals(card.getId())) {
                return card;
            }
        }
        return null;
    }

    private static AdminDashboardCardResponse panel(String id, String type, Integer sort) {
        AdminDashboardCardResponse panel = new AdminDashboardCardResponse();
        panel.setKind("plugin");
        panel.setId(id);
        panel.setType(type);
        panel.setPluginName(id);
        panel.setSort(sort);
        panel.setEnabled(true);
        return panel;
    }

    private static AdminDashboardCardResponse findDashboardItem(
            List<AdminDashboardCardResponse> cards, String id) {
        for (AdminDashboardCardResponse card : cards) {
            if (id.equals(card.getId())) {
                return card;
            }
        }
        return null;
    }

    private static AdminTokenVO token() {
        AdminTokenVO token = new AdminTokenVO();
        token.setUserId(1);
        token.setProtocol("http");
        token.setSessionId("dashboard-session");
        return token;
    }

    private static CloseResponseHandle closeResponse(String json) {
        CloseResponseHandle handle = new CloseResponseHandle();
        handle.setT(response(json));
        return handle;
    }

    private static HttpResponse<InputStream> response(String body) {
        return new HttpResponse<>() {
            @Override
            public int statusCode() {
                return 200;
            }

            @Override
            public java.net.http.HttpRequest request() {
                return java.net.http.HttpRequest.newBuilder(URI.create("https://example.com"))
                        .build();
            }

            @Override
            public Optional<HttpResponse<InputStream>> previousResponse() {
                return Optional.empty();
            }

            @Override
            public HttpHeaders headers() {
                return HttpHeaders.of(
                        Map.of("content-type", List.of("application/json")), (name, value) -> true);
            }

            @Override
            public InputStream body() {
                return new ByteArrayInputStream(
                        body.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            }

            @Override
            public Optional<SSLSession> sslSession() {
                return Optional.empty();
            }

            @Override
            public URI uri() {
                return URI.create("https://example.com");
            }

            @Override
            public HttpClient.Version version() {
                return HttpClient.Version.HTTP_1_1;
            }
        };
    }

    @Test
    public void missingCardsStayEnabledAndSavedDisabledCardsStayDisabled() {
        assertTrue(layout.isCardEnabled(null, "activity"));
        AdminDashboardConfigResponse config = new AdminDashboardConfigResponse();
        config.setCards(null);
        assertTrue(layout.isCardEnabled(config, "activity"));
        AdminDashboardCardResponse disabled = new AdminDashboardCardResponse();
        disabled.setKind("card");
        disabled.setId("activity");
        disabled.setEnabled(false);
        AdminDashboardCardResponse enabled = new AdminDashboardCardResponse();
        enabled.setKind("card");
        enabled.setId("auditTrail");
        enabled.setEnabled(true);
        config.setCards(List.of(disabled, enabled));
        assertFalse(layout.isCardEnabled(config, "activity"));
        assertTrue(layout.isCardEnabled(config, "auditTrail"));
        assertTrue(layout.isCardEnabled(config, "missing"));
    }

    @Test
    public void shouldFillSurfacePathsFromSafePluginName() {
        AdminDashboardCardResponse panel = new AdminDashboardCardResponse();
        panel.setType("surface");
        panel.setPluginName(" reminder ");

        AdminDashboardCardResponse normalizedPanel = DashboardLayoutPolicy.normalizePanel(panel);

        assertSame(panel, normalizedPanel);
        assertEquals("reminder", normalizedPanel.getId());
        assertEquals("reminder", normalizedPanel.getPluginName());
        assertEquals("/admin/plugins/reminder/surface", normalizedPanel.getSurfaceUrl());
        assertEquals("/admin/plugins/reminder/surfaceAction", normalizedPanel.getActionUrl());
    }

    @Test
    public void shouldKeepAdvancedInternalSurfacePaths() {
        AdminDashboardCardResponse panel = new AdminDashboardCardResponse();
        panel.setType("surface");
        panel.setId("custom-panel");
        panel.setSurfaceUrl(" /admin/plugins/reminder/surface?scope=dashboard ");
        panel.setActionUrl("/admin/plugins/reminder/surfaceAction");

        AdminDashboardCardResponse normalizedPanel = DashboardLayoutPolicy.normalizePanel(panel);

        assertSame(panel, normalizedPanel);
        assertEquals(
                "/admin/plugins/reminder/surface?scope=dashboard", normalizedPanel.getSurfaceUrl());
        assertEquals("/admin/plugins/reminder/surfaceAction", normalizedPanel.getActionUrl());
    }

    @Test
    public void shouldDropExternalSurfaceUrls() {
        AdminDashboardCardResponse panel = new AdminDashboardCardResponse();
        panel.setType("surface");
        panel.setId("external-panel");
        panel.setSurfaceUrl("https://example.com/surface");
        panel.setActionUrl("//example.com/surfaceAction");

        assertNull(DashboardLayoutPolicy.normalizePanel(panel));
    }

    @Test
    public void shouldDropPluginNameContainingPathSeparators() {
        AdminDashboardCardResponse panel = new AdminDashboardCardResponse();
        panel.setType("surface");
        panel.setPluginName("../reminder");

        assertNull(DashboardLayoutPolicy.normalizePanel(panel));
    }

    @Test
    public void shouldNormalizeInternalPluginViewPath() {
        AdminDashboardCardResponse panel = new AdminDashboardCardResponse();
        panel.setType("view");
        panel.setPluginName("reminder");
        panel.setViewUrl(" /settings/index?tab=base ");

        AdminDashboardCardResponse normalizedPanel = DashboardLayoutPolicy.normalizePanel(panel);

        assertSame(panel, normalizedPanel);
        assertEquals("settings/index?tab=base", normalizedPanel.getViewUrl());
    }

    @Test
    public void shouldKeepExternalHttpPluginViewUrl() {
        AdminDashboardCardResponse panel = new AdminDashboardCardResponse();
        panel.setType("view");
        panel.setViewUrl("https://example.com/dashboard");

        AdminDashboardCardResponse normalizedPanel = DashboardLayoutPolicy.normalizePanel(panel);

        assertSame(panel, normalizedPanel);
        assertEquals("https://example.com/dashboard", normalizedPanel.getViewUrl());
    }

    @Test
    public void shouldDefaultUnsafePluginViewPath() {
        AdminDashboardCardResponse panel = new AdminDashboardCardResponse();
        panel.setType("view");
        panel.setPluginName("reminder");
        panel.setViewUrl("../admin");

        AdminDashboardCardResponse normalizedPanel = DashboardLayoutPolicy.normalizePanel(panel);

        assertSame(panel, normalizedPanel);
        assertEquals("index", normalizedPanel.getViewUrl());
    }

    @Test
    public void shouldConvertDashboardCardRequestsToResponses() throws Exception {

        AdminDashboardCardRequest request = new AdminDashboardCardRequest();
        request.setKind("plugin");
        request.setId("reminder");
        request.setEnabled(false);
        request.setSort(12);
        request.setType("surface");
        request.setPluginName("reminder");
        request.setSurfaceUrl("/admin/plugins/reminder/surface");
        request.setActionUrl("/admin/plugins/reminder/surfaceAction");
        request.setViewUrl("index");
        request.setMaxItems(3);
        request.setHeight(260);
        request.setOrder(7);

        List<AdminDashboardCardResponse> cards = layout.toCardResponses(List.of(request));

        assertEquals(1, cards.size());
        AdminDashboardCardResponse card = cards.get(0);
        assertEquals("plugin", card.getKind());
        assertEquals("reminder", card.getId());
        assertEquals(false, card.getEnabled());
        assertEquals(Integer.valueOf(12), card.getSort());
        assertEquals("surface", card.getType());
        assertEquals("reminder", card.getPluginName());
        assertEquals("/admin/plugins/reminder/surface", card.getSurfaceUrl());
        assertEquals("/admin/plugins/reminder/surfaceAction", card.getActionUrl());
        assertEquals("index", card.getViewUrl());
        assertEquals(Integer.valueOf(3), card.getMaxItems());
        assertEquals(Integer.valueOf(260), card.getHeight());
        assertEquals(Integer.valueOf(7), card.getOrder());
        assertEquals(List.of(), layout.toCardResponses(null));
    }

    @Test
    public void shouldFillDashboardRefreshConfigWithDefaults() throws Exception {

        AdminDashboardConfigResponse target = new AdminDashboardConfigResponse();
        AdminDashboardConfigResponse source = new AdminDashboardConfigResponse();
        source.setAutoRefreshEnabled(true);
        source.setAutoRefreshIntervalSeconds(5);
        layout.fillRefreshConfig(target, source);

        AdminDashboardConfigRequest request = new AdminDashboardConfigRequest();
        request.setAutoRefreshEnabled(true);
        request.setAutoRefreshIntervalSeconds(15);
        AdminDashboardConfigResponse requestTarget = new AdminDashboardConfigResponse();
        layout.fillRefreshConfig(requestTarget, request);

        assertEquals(true, target.getAutoRefreshEnabled());
        assertEquals(Integer.valueOf(60), target.getAutoRefreshIntervalSeconds());
        assertEquals(true, requestTarget.getAutoRefreshEnabled());
        assertEquals(Integer.valueOf(15), requestTarget.getAutoRefreshIntervalSeconds());
    }

    @Test
    public void existingDashboardKeepsItsOrderAndAddsNewCardsAtTheEnd() {
        var cards =
                layout.mergeCards(
                        List.of(
                                cardConfig("activity", true, 30),
                                cardConfig("statistics", false, 7),
                                cardConfig("welcome", true, 0)));
        assertEquals(Integer.valueOf(7), findCard(cards, "statistics").getSort());
        assertEquals(Boolean.FALSE, findCard(cards, "statistics").getEnabled());
        assertEquals(Integer.valueOf(30), findCard(cards, "activity").getSort());
        for (String id : List.of("recentArticles", "recentComments", "systemInfo")) {
            assertTrue(findCard(cards, id).getSort() > 30);
        }
    }

    @Test
    public void missingActorDoesNotGetRecentContentOrSystemCards() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            applicationConfig = db.config();
            var dashboard = db.component(com.zrlog.admin.web.di.AdminComponent.class).dashboard();
            var cards = dashboard.getConfig(null, null, token()).getCards();
            for (String id :
                    List.of("recentArticles", "recentComments", "auditTrail", "systemInfo")) {
                assertNull(findDashboardItem(cards, id));
            }
        }
    }

    @Test
    public void shouldMergeDefaultDashboardCardsWithSavedOverrides() throws Exception {

        AdminDashboardCardConfigResponse welcome = cardConfig("welcome", false, 90);
        AdminDashboardCardConfigResponse localDraft = cardConfig("localDraft", false, 5);
        AdminDashboardCardConfigResponse unknown = cardConfig("unknown", false, 1);
        AdminDashboardCardConfigResponse missing = cardConfig(null, false, 1);

        List<AdminDashboardCardConfigResponse> cards =
                layout.mergeCards(List.of(welcome, localDraft, unknown, missing));

        assertEquals(10, cards.size());
        assertEquals("localDraft", cards.get(0).getId());
        assertEquals(false, cards.get(0).getEnabled());
        assertEquals(Integer.valueOf(5), cards.get(0).getSort());
        AdminDashboardCardConfigResponse mergedWelcome = findCard(cards, "welcome");
        assertEquals(true, mergedWelcome.getEnabled());
        assertEquals(Integer.valueOf(90), mergedWelcome.getSort());
        assertNull(findCard(cards, "unknown"));
    }

    @Test
    public void shouldMergePluginPanelsAndFillMissingStandardFields() throws Exception {

        AdminDashboardCardResponse standard = panel("reminder", "surface", 20);
        standard.setTitle("Reminder");
        standard.setSurfaceUrl("/admin/plugins/reminder/surface");
        standard.setActionUrl("/admin/plugins/reminder/surfaceAction");
        AdminDashboardCardResponse saved = new AdminDashboardCardResponse();
        saved.setId("reminder");
        saved.setPluginName("reminder");
        saved.setEnabled(false);
        saved.setSort(5);
        AdminDashboardCardResponse customView = new AdminDashboardCardResponse();
        customView.setType("view");
        customView.setPluginName("backup");
        customView.setViewUrl("settings");
        customView.setSort(15);

        List<AdminDashboardCardResponse> panels =
                layout.mergePluginPanels(List.of(saved, customView), List.of(standard));

        assertEquals(2, panels.size());
        assertEquals("reminder", panels.get(0).getId());
        assertEquals(false, panels.get(0).getEnabled());
        assertEquals("Reminder", panels.get(0).getTitle());
        assertEquals("/admin/plugins/reminder/surface", panels.get(0).getSurfaceUrl());
        assertEquals("/admin/plugins/reminder/surfaceAction", panels.get(0).getActionUrl());
        assertEquals("backup", panels.get(1).getId());
        assertEquals("view", panels.get(1).getType());
    }

    @Test
    public void shouldExtractItemsClearRuntimeDataAndBuildDashboardItems() throws Exception {

        AdminDashboardCardResponse cardItem = new AdminDashboardCardResponse();
        cardItem.setKind("card");
        cardItem.setId("welcome");
        cardItem.setEnabled(true);
        cardItem.setSort(20);
        cardItem.setTitle("Welcome");
        cardItem.setData(Map.of("runtime", true));
        AdminDashboardCardResponse pluginItem = panel("reminder", "surface", 10);
        pluginItem.setKind("plugin");
        pluginItem.setData(Map.of("value", 1));
        pluginItem.setError("error");
        pluginItem.setSurfaceLoaded(true);

        List<AdminDashboardCardConfigResponse> cards =
                layout.extractCardItems(List.of(cardItem, pluginItem));
        List<AdminDashboardCardResponse> plugins =
                layout.extractPluginItems(List.of(cardItem, pluginItem));
        layout.clearRuntimeData(List.of(pluginItem));
        List<AdminDashboardCardResponse> items = layout.toItems(cards, plugins);

        assertEquals(1, cards.size());
        assertEquals("welcome", cards.get(0).getId());
        assertEquals(Map.of("runtime", true), cards.get(0).getData());
        assertEquals(1, plugins.size());
        assertEquals("reminder", plugins.get(0).getId());
        assertNull(pluginItem.getData());
        assertNull(pluginItem.getError());
        assertNull(pluginItem.getSurfaceLoaded());
        assertEquals("plugin", items.get(0).getKind());
        assertEquals("reminder", items.get(0).getId());
        assertEquals("card", items.get(1).getKind());
    }

    @Test
    public void shouldNormalizePanelDefaultsAndDropInvalidPanels() {
        assertNull(DashboardLayoutPolicy.normalizePanel(null));
        AdminDashboardCardResponse invalidType = new AdminDashboardCardResponse();
        invalidType.setId("bad");
        invalidType.setType("chart");
        assertNull(DashboardLayoutPolicy.normalizePanel(invalidType));

        AdminDashboardCardResponse view = new AdminDashboardCardResponse();
        view.setType("view");
        view.setPluginName("reminder");
        view.setOrder(22);

        AdminDashboardCardResponse normalized = DashboardLayoutPolicy.normalizePanel(view);

        assertSame(view, normalized);
        assertEquals("reminder", normalized.getId());
        assertEquals(true, normalized.getEnabled());
        assertEquals(Integer.valueOf(5), normalized.getMaxItems());
        assertEquals(Integer.valueOf(22), normalized.getSort());
        assertEquals(Integer.valueOf(360), normalized.getHeight());
        assertEquals("index", normalized.getViewUrl());
    }

    @Test
    public void shouldValidatePluginMetadataEntriesAndUrls() throws Exception {

        assertTrue(loader.hasEntry(List.of("/surface", "other"), "surface"));
        assertTrue(loader.hasEntry(List.of("surfaceAction?scope=dashboard"), "surfaceAction"));
        assertFalse(loader.hasEntry(List.of("other"), "surface"));
        assertFalse(loader.hasEntry("surface", "surface"));
        assertTrue(
                loader.hasSurfaceMetadata(
                        Map.of("paths", List.of("surface"), "actions", List.of())));
        assertFalse(
                loader.hasSurfaceMetadata(
                        Map.of("paths", List.of("index"), "actions", List.of("other"))));
        assertEquals(
                "/admin/plugins/reminder/surface",
                DashboardLayoutPolicy.pluginUrl("reminder", "surface"));
        assertEquals("reminder", DashboardLayoutPolicy.normalizePluginName(" reminder "));
        assertNull(DashboardLayoutPolicy.normalizePluginName("../reminder"));
        assertEquals(
                "/admin/plugins/reminder/surface?x=1",
                DashboardLayoutPolicy.normalizePluginContextPath(
                        "/admin/plugins/reminder/surface?x=1"));
        assertNull(DashboardLayoutPolicy.normalizePluginContextPath("//example.com/surface"));
        assertEquals(
                "settings/index?tab=base",
                DashboardLayoutPolicy.normalizePluginViewUrl("/settings/index?tab=base"));
        assertNull(DashboardLayoutPolicy.normalizePluginViewUrl("ftp://example.com/file"));
        assertTrue(DashboardLayoutPolicy.hasParentPathSegment("a/../b"));
        assertFalse(DashboardLayoutPolicy.hasParentPathSegment("a/b"));
    }

    @Test
    @SuppressWarnings("unchecked")
    public void shouldSavePersonalConfigLoadPluginPanelsAndPreloadSurface() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            applicationConfig = db.config();
            FakePluginCorePlugin plugin = new FakePluginCorePlugin();
            db.config().getAllPlugins().add(plugin);
            AdminDashboardService service =
                    db.component(com.zrlog.admin.web.di.AdminComponent.class).dashboard();
            AdminDashboardConfigRequest request = new AdminDashboardConfigRequest();
            request.setAutoRefreshEnabled(true);
            request.setAutoRefreshIntervalSeconds(20);
            AdminDashboardCardRequest pluginCard = new AdminDashboardCardRequest();
            pluginCard.setKind("plugin");
            pluginCard.setPluginName("reminder");
            pluginCard.setType("surface");
            pluginCard.setEnabled(true);
            pluginCard.setSort(3);
            request.setCards(List.of(pluginCard));

            AdminDashboardConfigResponse config =
                    service.saveConfig(
                            AccountServicesFixture.component(db.dataSource())
                                    .identities()
                                    .account(token()),
                            request,
                            null,
                            token());
            AdminDashboardCardResponse pluginItem =
                    findDashboardItem(config.getCards(), "reminder");
            Map<String, Object> saved =
                    db.queryOne("select preferences as value from user where userId=1");
            assertNull(
                    db.scalar(
                            "select value from website where name=?",
                            AdminDashboardService.DASHBOARD_CONFIG_KEY));

            assertNotNull(pluginItem);
            assertEquals("plugin", pluginItem.getKind());
            assertEquals("surface", pluginItem.getType());
            assertEquals(Boolean.TRUE, pluginItem.getSurfaceLoaded());
            assertEquals("Reminder Surface", pluginItem.getTitle());
            assertEquals(
                    List.of("/api/plugins", "/api/plugins", "/admin/plugins/reminder/surface"),
                    plugin.requestedUris);
            assertEquals(
                    "Reminder Surface", ((Map<String, Object>) pluginItem.getData()).get("title"));
            assertNotNull(saved);
            assertTrue(String.valueOf(saved.get("value")).contains("\"pluginName\":\"reminder\""));
            assertFalse(String.valueOf(saved.get("value")).contains("Reminder Surface"));
        }
    }

    @Test
    public void shouldFallbackToDefaultsAndSurfaceErrorWhenSavedConfigCannotLoadPlugin()
            throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            applicationConfig = db.config();
            db.putWebsite(
                    AdminDashboardService.DASHBOARD_CONFIG_KEY,
                    "{\"cards\":[{\"kind\":\"plugin\",\"id\":\"missing\",\"enabled\":true,\"sort\":1,"
                            + "\"type\":\"surface\",\"surfaceUrl\":\"/admin/plugins/missing/surface\","
                            + "\"actionUrl\":\"/admin/plugins/missing/surfaceAction\"}],"
                            + "\"autoRefreshEnabled\":true,\"autoRefreshIntervalSeconds\":5}");
            AdminDashboardConfigResponse config =
                    db.component(com.zrlog.admin.web.di.AdminComponent.class)
                            .dashboard()
                            .getConfig(
                                    AccountServicesFixture.component(db.dataSource())
                                            .identities()
                                            .account(token()),
                                    null,
                                    token(),
                                    true);
            AdminDashboardCardResponse pluginItem = findDashboardItem(config.getCards(), "missing");

            assertEquals(Boolean.TRUE, config.getAutoRefreshEnabled());
            assertEquals(Integer.valueOf(60), config.getAutoRefreshIntervalSeconds());
            assertNotNull(findDashboardItem(config.getCards(), "welcome"));
            assertNotNull(pluginItem);
            assertEquals(Boolean.FALSE, pluginItem.getSurfaceLoaded());
            assertNotNull(pluginItem.getError());

            db.putWebsite(AdminDashboardService.DASHBOARD_CONFIG_KEY, "{bad json");
            AdminDashboardConfigResponse fallback =
                    db.component(com.zrlog.admin.web.di.AdminComponent.class)
                            .dashboard()
                            .getConfig(
                                    AccountServicesFixture.component(db.dataSource())
                                            .identities()
                                            .account(token()),
                                    null,
                                    token());

            assertEquals(10, fallback.getCards().size());
            assertNotNull(findDashboardItem(fallback.getCards(), "welcome"));
        }
    }

    @Test
    public void shouldOnlyExposePendingFirstUseChecklistAndPersistDismissal() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            applicationConfig = db.config();
            AdminDashboardService service =
                    db.component(com.zrlog.admin.web.di.AdminComponent.class).dashboard();

            assertNull(service.getFirstUseChecklist());

            db.putWebsite(AdminDashboardService.FIRST_USE_CHECKLIST_KEY, "pending");
            FirstUseChecklistResponse pending = service.getFirstUseChecklist();
            assertNotNull(pending);
            assertEquals(1, pending.getVersion());
            assertEquals("pending", pending.getStatus());

            FirstUseChecklistResponse dismissed = service.dismissFirstUseChecklist(1);
            assertEquals("dismissed", dismissed.getStatus());
            assertNull(service.getFirstUseChecklist());
            assertEquals(
                    "dismissed",
                    db.queryOne(
                                    "select value from website where name=?",
                                    AdminDashboardService.FIRST_USE_CHECKLIST_KEY)
                            .get("value"));
        }
    }

    @Test(timeout = 5000)
    public void shouldTimeoutSlowSurfacePreloadWithoutBlockingDashboardConfig() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            applicationConfig = db.config();
            SlowSurfacePluginCorePlugin plugin = new SlowSurfacePluginCorePlugin();
            db.config().getAllPlugins().add(plugin);
            try {
                db.putWebsite(
                        AdminDashboardService.DASHBOARD_CONFIG_KEY,
                        "{\"cards\":[{\"kind\":\"plugin\",\"id\":\"reminder\",\"enabled\":true,\"sort\":1,"
                                + "\"pluginName\":\"reminder\",\"type\":\"surface\","
                                + "\"surfaceUrl\":\"/admin/plugins/reminder/surface\","
                                + "\"actionUrl\":\"/admin/plugins/reminder/surfaceAction\"}]}");

                long start = System.nanoTime();
                AdminDashboardConfigResponse config =
                        new AdminDashboardService(
                                        new WebsiteKvService(
                                                () -> new WebSiteRepository(db.dataSource())),
                                        new AdminStatisticsService(
                                                db.unitCacheService(),
                                                RuntimeInfoFixture.from(db.config()),
                                                ApplicationServicesFixture.audit(db.dataSource()),
                                                () -> new AdminLogRepository(db.dataSource()),
                                                () -> new AdminCommentRepository(db.dataSource())),
                                        new ArticleQueryService(
                                                db.unitCacheService(),
                                                () -> ArticleEditorDecorator.NONE,
                                                new AdminPageDataFactory(
                                                        ApplicationServicesFixture.site(
                                                                db.config()),
                                                        ApplicationServicesFixture.buildId(
                                                                db.resources()),
                                                        ApplicationServicesFixture.messages(
                                                                db.dataSource())),
                                                AccountServicesFixture.component(db.dataSource())
                                                        .permissions(),
                                                AccountServicesFixture.component(db.dataSource())
                                                        .preferences(),
                                                () -> new AdminLogRepository(db.dataSource())),
                                        new com.zrlog.admin.business.service.DashboardPluginLoader(
                                                () -> db.config().getPlugin(PluginCorePlugin.class),
                                                50),
                                        AccountServicesFixture.component(db.dataSource())
                                                .preferences(),
                                        new com.zrlog.admin.business.service
                                                .DashboardLayoutPolicy())
                                .getConfig(
                                        AccountServicesFixture.component(db.dataSource())
                                                .identities()
                                                .account(token()),
                                        null,
                                        token(),
                                        true);
                long elapsedMillis = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start);
                AdminDashboardCardResponse pluginItem =
                        findDashboardItem(config.getCards(), "reminder");

                assertTrue(
                        "dashboard preload should timeout quickly, elapsed=" + elapsedMillis,
                        elapsedMillis < 1000);
                assertNotNull(pluginItem);
                assertEquals(Boolean.FALSE, pluginItem.getSurfaceLoaded());
                assertNotNull(pluginItem.getError());
                assertTrue(
                        "Timed-out plugin work must be interrupted",
                        plugin.interrupted.await(1, TimeUnit.SECONDS));
            } finally {
                plugin.release.countDown();
                db.config().getAllPlugins().remove(plugin);
            }
        }
    }

    private static class FakePluginCorePlugin implements PluginCorePlugin {
        private final List<String> requestedUris = new ArrayList<>();

        @Override
        public boolean refreshCache(
                String cacheVersion, com.hibegin.http.server.api.HttpRequest request) {
            return true;
        }

        @Override
        public CloseResponseHandle getContext(
                String uri,
                HttpMethod method,
                com.hibegin.http.server.api.HttpRequest request,
                AdminTokenVO adminTokenVO) {
            requestedUris.add(uri);
            if ("/api/plugins".equals(uri)) {
                return closeResponse(
                        "{\"plugins\":[{\"shortName\":\"reminder\",\"paths\":[\"surface\"],"
                                + "\"actions\":[\"surfaceAction\"],\"indexPage\":\"settings\"}]}");
            }
            if ("/admin/plugins/reminder/surface".equals(uri)) {
                return closeResponse(
                        "{\"success\":true,\"data\":{\"title\":\"Reminder Surface\",\"count\":2}}");
            }
            return closeResponse("{\"success\":false,\"message\":\"missing\"}");
        }

        @Override
        public <T> T requestService(
                com.hibegin.http.server.api.HttpRequest inputRequest,
                Map<String, String[]> params,
                AdminTokenVO adminTokenVO,
                Class<T> clazz) {
            return null;
        }

        @Override
        public boolean accessPlugin(
                String uri,
                com.hibegin.http.server.api.HttpRequest request,
                com.hibegin.http.server.api.HttpResponse response,
                AdminTokenVO adminTokenVO) {
            return false;
        }

        @Override
        public String getToken() {
            return "dashboard-token";
        }

        @Override
        public boolean start() {
            return true;
        }

        @Override
        public boolean isStarted() {
            return true;
        }

        @Override
        public boolean stop() {
            return true;
        }
    }

    private static class SlowSurfacePluginCorePlugin extends FakePluginCorePlugin {
        private final java.util.concurrent.CountDownLatch release =
                new java.util.concurrent.CountDownLatch(1);
        private final java.util.concurrent.CountDownLatch interrupted =
                new java.util.concurrent.CountDownLatch(1);

        @Override
        public CloseResponseHandle getContext(
                String uri,
                HttpMethod method,
                com.hibegin.http.server.api.HttpRequest request,
                AdminTokenVO adminTokenVO) {
            if ("/admin/plugins/reminder/surface".equals(uri)) {
                try {
                    release.await();
                } catch (InterruptedException e) {
                    interrupted.countDown();
                    Thread.currentThread().interrupt();
                }
                return closeResponse("{\"success\":true,\"data\":{\"title\":\"Late Surface\"}}");
            }
            return super.getContext(uri, method, request, adminTokenVO);
        }
    }
}

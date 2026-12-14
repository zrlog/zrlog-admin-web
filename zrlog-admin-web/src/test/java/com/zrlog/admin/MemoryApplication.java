package com.zrlog.admin;

import com.google.gson.Gson;
import com.hibegin.common.dao.InMemoryDatabase;
import com.hibegin.common.util.LoggerUtil;
import com.hibegin.common.util.http.handle.CloseResponseHandle;
import com.hibegin.http.HttpMethod;
import com.hibegin.http.server.WebServerBuilder;
import com.hibegin.http.server.api.HttpRequest;
import com.hibegin.http.server.api.HttpResponse;
import com.hibegin.http.server.util.PathUtil;
import com.zrlog.business.di.ServiceComponent;
import com.zrlog.business.plugin.PluginCorePlugin;
import com.zrlog.business.version.UpgradeVersionHandler;
import com.zrlog.common.Constants;
import com.zrlog.common.Updater;
import com.zrlog.common.vo.AdminTokenVO;
import com.zrlog.install.business.service.InstallService;
import com.zrlog.install.business.vo.InstallConfigVO;
import com.zrlog.install.web.config.DefaultInstallConfig;
import com.zrlog.plugin.IPlugin;
import com.zrlog.plugin.Plugins;
import com.zrlog.test.support.MemoryRuntime;
import java.io.File;
import java.net.URISyntaxException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.logging.Logger;

public class MemoryApplication {

    private static final Logger LOGGER = LoggerUtil.getLogger(MemoryApplication.class);
    private static final int DEFAULT_PORT = 17080;
    private static final Gson GSON = new Gson();
    private static final String MEMORY_INSTALL_CONFIG_TEMPLATE_FILE = "conf/memory-install.json";

    static {
        Constants.init();
    }

    public static void main(String[] args) {
        try {
            start(args);
        } catch (Exception e) {
            throw new IllegalStateException("Start memory application failed", e);
        }
    }

    static void start(String[] args) throws Exception {
        System.getProperties().put("sws.run.mode", "dev");
        int port = resolvePort(args);

        DevZrLogConfig config = prepareRuntime(port);
        if (Boolean.getBoolean("zrlog.test.rewrite")) {
            var candidate =
                    new com.zrlog.admin.business.rest.response.AIResponseEntry.AIContentEntry(
                            "assistant", "改稿建议");
            candidate.setMessageId("memory-rewrite");
            candidate.setTool("rewrite");
            candidate.setPayload(Map.of("markdown", "H2 改稿候选正文", "summary", "改稿建议"));
            config.getServerConfig()
                    .getBindings()
                    .build()
                    .get(com.zrlog.admin.web.di.ai.AIComponent.class)
                    .conversations()
                    .captureAccount(1)
                    .appendAIMessageEntries(List.of(candidate), 1L);
        }
        WebServerBuilder build = new WebServerBuilder.Builder().config(config).build();
        LOGGER.info(
                "Start ZrLog admin memory application at http://127.0.0.1:"
                        + port
                        + config.getServerConfig().getContextPath()
                        + "/admin/login, root="
                        + PathUtil.getRootPath());
        build.start();
    }

    static DevZrLogConfig prepareRuntime(int port) throws Exception {
        Path rootPath = MemoryRuntime.reset(MemoryRuntime.projectRoot());
        PathUtil.setRootPath(rootPath.toString());

        InstallConfigVO installConfig = readInstallConfigTemplate();
        applyRuntimeConfig(installConfig, port);
        installFromConfig(installConfig);
        DevZrLogConfig config = prepareConfig(port, installConfig.getContextPath());
        return config;
    }

    static DevZrLogConfig prepareConfig(int port, String contextPath) {
        return new MemoryZrLogConfig(port, null, contextPath);
    }

    static DevZrLogConfig prepareConfig(
            int port,
            String contextPath,
            java.util.function.UnaryOperator<com.hibegin.common.dao.DataSourceWrapper> decorate) {
        return new MemoryZrLogConfig(port, null, contextPath) {
            @Override
            public synchronized com.hibegin.common.dao.DataSourceWrapper configDatabase()
                    throws Exception {
                // Modules bind to the first data source during superclass construction.
                boolean initializing = dataSource == null;
                var original = super.configDatabase();
                if (initializing && original != null) dataSource = decorate.apply(original);
                return dataSource;
            }
        };
    }

    static int resolvePort(String[] args) {
        return MemoryRuntime.resolvePort(args, DEFAULT_PORT);
    }

    private static void applyRuntimeConfig(InstallConfigVO installConfig, int port) {
        Map<String, String> appendWebsite = installConfig.getAppendWebsite();
        if (appendWebsite == null) {
            appendWebsite = new LinkedHashMap<>();
            installConfig.setAppendWebsite(appendWebsite);
        }
        appendWebsite.put("host", "localhost:" + port);
    }

    private static InstallConfigVO readInstallConfigTemplate() throws Exception {
        Path configPath = MemoryRuntime.projectRoot().resolve(MEMORY_INSTALL_CONFIG_TEMPLATE_FILE);
        if (!Files.exists(configPath)) {
            throw new IllegalStateException("Missing " + configPath);
        }
        InstallConfigVO installConfigVO =
                GSON.fromJson(Files.readString(configPath), InstallConfigVO.class);
        Properties properties =
                InMemoryDatabase.h2Properties(installConfigVO.getDbConfig().getDbName());
        installConfigVO.getDbConfig().setJdbcUrl(properties.getProperty("jdbcUrl"));
        installConfigVO.getDbConfig().setDriverClass(properties.getProperty("driverClass"));
        return installConfigVO;
    }

    private static void installFromConfig(InstallConfigVO config) throws Exception {
        InstallService installService = new InstallService(new MemoryInstallConfig(), config);
        boolean install = installService.install();
        if (!install) {
            throw new IllegalStateException("Install memory database failed");
        }
    }

    private static class MemoryZrLogConfig extends DevZrLogConfig {
        private MemoryZrLogConfig(Integer port, Updater updater, String contextPath) {
            super(port, updater, contextPath);
        }

        @Override
        public boolean isTest() {
            return true;
        }

        @Override
        public List<IPlugin> getBasePluginList() {
            Plugins basePlugins = new Plugins();
            basePlugins.add(new MemoryPluginCorePlugin());
            basePlugins.add(
                    getServerConfig()
                            .getBindings()
                            .build()
                            .get(ServiceComponent.class)
                            .cacheManager());
            return basePlugins;
        }
    }

    private static class MemoryInstallConfig extends DefaultInstallConfig {
        @Override
        public String defaultTemplatePath() {
            return Constants.getDefaultTemplatePath();
        }

        @Override
        public String getZrLogSqlVersion() {
            return String.valueOf(UpgradeVersionHandler.SQL_VERSION);
        }

        @Override
        public File getDbPropertiesFile() {
            return PathUtil.getConfFile("db.properties");
        }
    }

    private static class MemoryPluginCorePlugin implements PluginCorePlugin {
        @Override
        public boolean refreshCacheWithinBudget(
                String cacheVersion, String triggerId, int actorId, long remainingMillis) {
            return Boolean.getBoolean("zrlog.test.acceptPluginRefresh")
                    && cacheVersion != null
                    && triggerId != null
                    && actorId > 0
                    && remainingMillis > 0;
        }

        @Override
        public boolean refreshCache(String cacheVersion, HttpRequest request) {
            if (Boolean.getBoolean("zrlog.test.failInteractiveRefresh")
                    && request != null
                    && !request.getUri().endsWith("/article/retryPublication"))
                throw new IllegalStateException("Simulated interactive refresh failure");
            return false;
        }

        @Override
        public CloseResponseHandle getContext(
                String uri, HttpMethod method, HttpRequest request, AdminTokenVO adminTokenVO) {
            var response = new CloseResponseHandle();
            Integer port = Integer.getInteger("zrlog.test.staticViewPort");
            if (port == null) return response;
            var view =
                    java.net.http.HttpRequest.newBuilder(
                                    java.net.URI.create("http://127.0.0.1:" + port + "/view"))
                            .timeout(java.time.Duration.ofSeconds(3))
                            .build();
            try {
                response.handle(
                        view,
                        java.net.http.HttpClient.newHttpClient()
                                .send(
                                        view,
                                        java.net.http.HttpResponse.BodyHandlers.ofInputStream()));
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException(e);
            } catch (java.io.IOException e) {
                throw new java.io.UncheckedIOException(e);
            }
            return response;
        }

        @Override
        public <T> T requestService(
                HttpRequest inputRequest,
                Map<String, String[]> params,
                AdminTokenVO adminTokenVO,
                Class<T> clazz) {
            return null;
        }

        @Override
        public boolean accessPlugin(
                String uri, HttpRequest request, HttpResponse response, AdminTokenVO adminTokenVO)
                throws URISyntaxException {
            return false;
        }

        @Override
        public String getToken() {
            return "memory";
        }

        @Override
        public boolean start() {
            return true;
        }

        @Override
        public boolean autoStart() {
            return false;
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
}

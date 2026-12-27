package com.zrlog.admin.web.controller.api;

import static org.junit.Assert.*;

import com.hibegin.common.dao.DataSourceWrapper;
import com.hibegin.common.util.EnvKit;
import com.hibegin.http.server.api.HttpRequest;
import com.hibegin.http.server.api.HttpResponse;
import com.hibegin.http.server.web.Controller;
import com.hibegin.http.server.web.cookie.Cookie;
import com.zrlog.admin.business.rest.response.DeleteResponse;
import com.zrlog.admin.business.rest.response.TemplateDownloadResponse;
import com.zrlog.admin.business.rest.response.TemplateValuePreviewResponse;
import com.zrlog.admin.business.rest.response.UploadTemplateResponse;
import com.zrlog.admin.business.service.AdminPageDataFactory;
import com.zrlog.admin.business.service.TemplateCatalog;
import com.zrlog.admin.business.service.TemplatePackageInstaller;
import com.zrlog.admin.business.service.TemplateService;
import com.zrlog.admin.business.service.TemplateSettingsService;
import com.zrlog.admin.support.AccountServicesFixture;
import com.zrlog.admin.support.ApplicationServicesFixture;
import com.zrlog.admin.support.InMemoryZrLogDatabase;
import com.zrlog.common.Constants;
import com.zrlog.common.ZrLogConfig;
import com.zrlog.common.exception.ArgsException;
import com.zrlog.common.rest.response.ApiStandardResponse;
import com.zrlog.data.ThemePreviewRenderer;
import com.zrlog.data.repository.WebSiteRepository;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.After;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class TemplateControllerTest {

    private final String previousRootPath = System.getProperty("sws.root.path");
    @Rule public TemporaryFolder temporaryFolder = new TemporaryFolder();
    private ZrLogConfig applicationConfig;

    private static void setControllerField(TemplateController controller, String name, Object value)
            throws Exception {
        Field field = Controller.class.getDeclaredField(name);
        field.setAccessible(true);
        field.set(controller, value);
    }

    private static HttpRequest request(Map<String, String> params, String body, File file) {
        return (HttpRequest)
                Proxy.newProxyInstance(
                        TemplateControllerTest.class.getClassLoader(),
                        new Class[] {HttpRequest.class},
                        (proxy, method, args) -> {
                            switch (method.getName()) {
                                case "getParaToStr":
                                    if (args.length == 2) {
                                        return params.getOrDefault(
                                                args[0].toString(), args[1].toString());
                                    }
                                    return params.get(args[0].toString());
                                case "getHeader":
                                    return params.get(args[0].toString());
                                case "getContextPath":
                                    return "/blog";
                                case "getCreateTime":
                                    return System.currentTimeMillis();
                                case "getUri":
                                    return "/api/admin/template";
                                case "getHeaderMap":
                                    return Map.of("X-Real-IP", "127.0.0.1");
                                case "getRemoteHost":
                                    return "127.0.0.1";
                                case "getInputStream":
                                    if (body == null) {
                                        return null;
                                    }
                                    return new ByteArrayInputStream(
                                            body.getBytes(StandardCharsets.UTF_8));
                                case "getFile":
                                    return file;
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

    @After
    public void tearDown() {
        if (previousRootPath == null) {
            System.clearProperty("sws.root.path");
        } else {
            System.setProperty("sws.root.path", previousRootPath);
        }
    }

    @Test
    public void shouldApplyDefaultTemplateAndClearPreviewCookie() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            applicationConfig = db.config();
            ResponseRecorder response = new ResponseRecorder();
            ApiStandardResponse<Void> applied =
                    controller(Map.of("shortTemplate", "default"), response, db.dataSource())
                            .apply();

            assertEquals(0, applied.getError());
            assertEquals(
                    Constants.getDefaultTemplatePath(),
                    db.queryOne("select value from website where name=?", "template").get("value"));
            assertEquals("template", response.cookie.getName());
            assertEquals("", response.cookie.getValue());
            assertTrue(
                    String.valueOf(
                                    db.queryOne(
                                                    "select value from website where name=?",
                                                    "admin_audit_log")
                                            .get("value"))
                            .contains("APPLY_TEMPLATE"));
        }
    }

    @Test
    public void shouldSetPreviewCookieForDefaultTemplate() throws Exception {
        ResponseRecorder response = new ResponseRecorder();

        var preview = controller(Map.of("shortTemplate", "default"), response, null).preview();

        assertEquals(0, preview.getError());
        assertNull(preview.getData());
        assertEquals("template", response.cookie.getName());
        assertEquals(Constants.getDefaultTemplatePath(), response.cookie.getValue());
    }

    @Test
    public void lambdaPreviewsTheSelectedThemeWithoutSettingACookie() throws Exception {
        File root = temporaryFolder.newFolder("lambda");
        File writable = temporaryFolder.newFolder("sws");
        File log = new File(writable, "preview.log");
        Path templates = Files.createDirectories(root.toPath().resolve("static/include/templates"));
        Path archive = templates.resolve("template-kernel.zip");
        var files =
                Map.of(
                        "template.properties", "name=Kernel\ndigest=Kernel\n",
                        "index.ftl", "<h1>Kernel</h1>",
                        "detail.ftl", "<h1>Article</h1>",
                        "setting/config-form.json", "{\"accent\":{\"contentType\":\"text\"}}");
        try (var zip = new ZipOutputStream(Files.newOutputStream(archive))) {
            for (var entry : files.entrySet()) {
                zip.putNextEntry(new ZipEntry(entry.getKey()));
                zip.write(entry.getValue().getBytes(StandardCharsets.UTF_8));
                zip.closeEntry();
            }
        }
        var builder =
                new ProcessBuilder(
                        Path.of(System.getProperty("java.home"), "bin", "java").toString(),
                        "-Dsws.root.path=" + writable.getAbsolutePath(),
                        "-cp",
                        System.getProperty(
                                "surefire.test.class.path", System.getProperty("java.class.path")),
                        TemplateControllerTest.class.getName());
        builder.environment().put("AWS_LAMBDA_FUNCTION_NAME", "theme-preview-test");
        builder.environment().put("LAMBDA_TASK_ROOT", root.getAbsolutePath());
        builder.environment().remove("DB_PROPERTIES");
        var child = builder.redirectErrorStream(true).redirectOutput(log).start();
        try {
            assertTrue("Lambda preview timed out", child.waitFor(30, TimeUnit.SECONDS));
            assertEquals(Files.readString(log.toPath()), 0, child.exitValue());
            assertTrue(Files.isRegularFile(archive));
            assertFalse(Files.exists(templates.resolve("template-kernel")));
            assertTrue(
                    new File(writable, "static/include/templates/template-kernel/index.ftl")
                            .isFile());
        } finally {
            if (child.isAlive()) child.destroyForcibly();
        }
    }

    public static void main(String[] args) throws Exception {
        assertTrue(EnvKit.isFaaSMode());
        var test = new TemplateControllerTest();
        test.previewArchivedThemeOnColdStart();
        var response = new ResponseRecorder();
        ThemePreviewRenderer renderer =
                (request, template, settings) -> {
                    assertEquals(Constants.getDefaultTemplatePath(), template);
                    assertTrue(settings.isEmpty());
                    return "<h1>Test theme</h1><script>document.title='ready'</script><iframe></iframe>";
                };
        var preview =
                test.controller(
                                Map.of("shortTemplate", "default"),
                                null,
                                null,
                                response,
                                null,
                                renderer)
                        .preview();
        assertEquals(0, preview.getError());
        String html = String.valueOf(preview.getData());
        assertTrue(html.contains("<h1>Test theme</h1>"));
        assertTrue(html.contains("<script>document.title='ready'</script>"));
        assertFalse(html.contains("<iframe"));
        assertFalse(com.zrlog.admin.util.PreviewHtml.sanitize(html).contains("<script"));
        assertEquals("private, no-store", response.headers.get("Cache-Control"));
        assertEquals("nosniff", response.headers.get("X-Content-Type-Options"));
        assertNull(response.cookie);
        assertThrows(
                ArgsException.class,
                () ->
                        test.controller(
                                        Map.of("shortTemplate", "../bad"),
                                        null,
                                        null,
                                        response,
                                        null,
                                        renderer)
                                .preview());
        assertNull(response.cookie);
    }

    private void previewArchivedThemeOnColdStart() throws Exception {
        var response = new ResponseRecorder();
        var body =
                "{\"template\":\"/include/templates/template-kernel\","
                        + "\"accent\":\"<b>blue</b>\",\"unknown\":\"ignored\"}";
        ThemePreviewRenderer renderer =
                (request, template, settings) -> {
                    assertEquals(Constants.TEMPLATE_BASE_PATH + "template-kernel", template);
                    assertEquals(Map.of("accent", "blue"), settings);
                    return "<h1>Kernel</h1>";
                };
        var preview = controller(Map.of(), body, null, response, null, renderer).previewConfig();
        assertEquals(0, preview.getError());
        assertTrue(preview.getData().contains("<h1>Kernel</h1>"));
        assertThrows(
                ArgsException.class,
                () ->
                        controller(
                                        Map.of("shortTemplate", "missing-theme"),
                                        null,
                                        null,
                                        response,
                                        null,
                                        renderer)
                                .preview());
        assertNull(response.cookie);
    }

    @Test
    public void shouldDeleteLocalTemplateDirectoryWhenPresent() throws Exception {
        try (InMemoryZrLogDatabase ignored = InMemoryZrLogDatabase.open()) {
            applicationConfig = ignored.config();
            withRootPath();
            File templateDir =
                    new File(temporaryFolder.getRoot(), "static/include/templates/local-template");
            assertTrue(templateDir.mkdirs());
            Files.writeString(new File(templateDir, "template.properties").toPath(), "name=Local");

            DeleteResponse deleted =
                    controller(
                                    Map.of("shortTemplate", "local-template"),
                                    new ResponseRecorder(),
                                    ignored.dataSource())
                            .delete();

            assertTrue(deleted.getData().getDelete());
            assertFalse(templateDir.exists());
        }
    }

    @Test
    public void shouldReturnFalseWhenDeletingMissingTemplate() throws Exception {
        withRootPath();

        DeleteResponse deleted =
                controller(
                                Map.of("shortTemplate", "missing-template"),
                                new ResponseRecorder(),
                                null)
                        .delete();

        assertFalse(deleted.getData().getDelete());
    }

    @Test
    public void shouldRejectUploadWithoutTemplateFile() throws Exception {
        ArgsException exception =
                assertThrows(
                        ArgsException.class,
                        () -> controller(Map.of(), new ResponseRecorder(), null).upload());

        assertTrue(exception.getMessage().contains("file"));
    }

    @Test
    public void shouldInstallUploadedThemeAndRecordAudit() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            applicationConfig = db.config();
            withRootPath();
            File zipFile = temporaryFolder.newFile("controller-theme.zip");
            try (ZipOutputStream output =
                    new ZipOutputStream(Files.newOutputStream(zipFile.toPath()))) {
                output.putNextEntry(new ZipEntry("template.properties"));
                output.write(
                        "name=Controller Theme\nversion=1.0.0\n".getBytes(StandardCharsets.UTF_8));
                output.closeEntry();
                output.putNextEntry(new ZipEntry("index.ftl"));
                output.write("<html></html>".getBytes(StandardCharsets.UTF_8));
                output.closeEntry();
            }

            UploadTemplateResponse response =
                    controllerWithFile(
                                    Map.of(
                                            "shortTemplate", "controller-theme",
                                            "overwrite", "false"),
                                    zipFile,
                                    new ResponseRecorder(),
                                    db.dataSource())
                            .upload();

            assertEquals(0, response.getError());
            assertEquals("controller-theme", response.getData().getShortTemplate());
            assertTrue(
                    new File(
                                    temporaryFolder.getRoot(),
                                    "static/include/templates/controller-theme/index.ftl")
                            .exists());
            String audit =
                    String.valueOf(
                            db.queryOne("select value from website where name=?", "admin_audit_log")
                                    .get("value"));
            assertTrue(audit.contains("UPLOAD_TEMPLATE"));
            assertTrue(audit.contains("controller-theme"));
        }
    }

    @Test
    public void shouldIgnoreConfigUpdateWhenTemplateIsBlank() throws Exception {
        try (InMemoryZrLogDatabase ignored = InMemoryZrLogDatabase.open()) {
            applicationConfig = ignored.config();
            assertNotNull(
                    controller(
                                    Map.of(),
                                    "{\"template\":\"\"}",
                                    new ResponseRecorder(),
                                    ignored.dataSource())
                            .config());
        }
    }

    @Test
    public void shouldPersistTemplateConfigAndAuditThroughRealDao() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            applicationConfig = db.config();
            assertNotNull(
                    controller(
                                    Map.of(),
                                    "{\"template\":\"" + Constants.getDefaultTemplatePath() + "\"}",
                                    new ResponseRecorder(),
                                    db.dataSource())
                            .config());

            assertTrue(
                    String.valueOf(
                                    db.queryOne(
                                                    "select value from website where name=?",
                                                    "admin_audit_log")
                                            .get("value"))
                            .contains("UPDATE_TEMPLATE_CONFIG"));
        }
    }

    @Test
    public void shouldReturnDownloadCenterUrlFromRefererHost() throws Exception {
        TemplateController controller =
                controller(
                        Map.of("referer", "https://example.com/admin/template"),
                        new ResponseRecorder(),
                        null);

        TemplateDownloadResponse download = controller.templateCenter().getData();

        assertTrue(download.getUrl().contains("from=http://example.com/blog/admin/template"));
        assertTrue(download.getUrl().contains("upgrade-v3=true"));
    }

    @Test
    public void shouldReturnDownloadCenterUrlFromRequestHostWhenRefererIsMissing()
            throws Exception {
        TemplateDownloadResponse download =
                controller(Map.of("Host", "host.example:8080"), new ResponseRecorder(), null)
                        .templateCenter()
                        .getData();

        assertTrue(download.getUrl().contains("from=http://host.example:8080/blog/admin/template"));
    }

    @Test
    public void shouldReturnDownloadCenterUrlFromExplicitHostParam() throws Exception {
        TemplateDownloadResponse download =
                controller(Map.of("host", "param.example"), new ResponseRecorder(), null)
                        .templateCenter()
                        .getData();

        assertTrue(download.getUrl().contains("from=http://param.example/blog/admin/template"));
    }

    @Test
    public void shouldPreviewTemplateConfigValue() throws Exception {
        ApiStandardResponse<TemplateValuePreviewResponse> response =
                controller(Map.of("value", "<p>Hello</p>"), new ResponseRecorder(), null)
                        .previewConfigValue();

        assertNotNull(response.getData().getPreviewValue());
        assertTrue(response.getData().getPreviewValue().contains("Hello"));
    }

    private void withRootPath() throws Exception {
        System.setProperty("sws.root.path", temporaryFolder.getRoot().getAbsolutePath());
    }

    private TemplateController controller(
            Map<String, String> params, ResponseRecorder response, DataSourceWrapper testDataSource)
            throws Exception {
        return controller(params, null, response, testDataSource);
    }

    private TemplateController controller(
            Map<String, String> params,
            String body,
            ResponseRecorder response,
            DataSourceWrapper testDataSource)
            throws Exception {
        return controller(params, body, null, response, testDataSource);
    }

    private TemplateController controllerWithFile(
            Map<String, String> params,
            File file,
            ResponseRecorder response,
            DataSourceWrapper testDataSource)
            throws Exception {
        return controller(params, null, file, response, testDataSource);
    }

    private TemplateController controller(
            Map<String, String> params,
            String body,
            File file,
            ResponseRecorder response,
            DataSourceWrapper testDataSource)
            throws Exception {
        return controller(params, body, file, response, testDataSource, null);
    }

    private TemplateController controller(
            Map<String, String> params,
            String body,
            File file,
            ResponseRecorder response,
            DataSourceWrapper testDataSource,
            ThemePreviewRenderer renderer)
            throws Exception {
        TemplateController controller =
                new TemplateController(
                        new TemplateService(
                                new InMemoryZrLogDatabase.TestCacheService(),
                                () -> null,
                                () -> null,
                                ApplicationServicesFixture.audit(testDataSource),
                                () -> new WebSiteRepository(testDataSource),
                                new TemplatePackageInstaller(new TemplateCatalog()),
                                new TemplateSettingsService(
                                        () -> new WebSiteRepository(testDataSource),
                                        new InMemoryZrLogDatabase.TestCacheService()),
                                new TemplateCatalog()),
                        new AdminPageDataFactory(
                                ApplicationServicesFixture.site(applicationConfig),
                                () -> "test",
                                ApplicationServicesFixture.messages(testDataSource)),
                        AccountServicesFixture.component(testDataSource).requestIdentity(),
                        () -> renderer);
        setControllerField(controller, "request", request(params, body, file));
        setControllerField(controller, "response", response.response());
        return controller;
    }

    private static class ResponseRecorder {
        private Cookie cookie;
        private final Map<String, String> headers = new HashMap<>();

        private HttpResponse response() {
            return (HttpResponse)
                    Proxy.newProxyInstance(
                            TemplateControllerTest.class.getClassLoader(),
                            new Class[] {HttpResponse.class},
                            (proxy, method, args) -> {
                                if ("addCookie".equals(method.getName())) {
                                    cookie = (Cookie) args[0];
                                }
                                if ("addHeader".equals(method.getName())) {
                                    headers.put((String) args[0], (String) args[1]);
                                }
                                if ("getHeader".equals(method.getName())) {
                                    return new HashMap<String, String>();
                                }
                                return null;
                            });
        }
    }
}

package com.zrlog.admin.web.controller.api;

import static org.junit.Assert.*;

import com.hibegin.common.dao.DataSourceWrapper;
import com.hibegin.http.server.api.HttpRequest;
import com.hibegin.http.server.api.HttpResponse;
import com.hibegin.http.server.web.Controller;
import com.zrlog.admin.business.rest.request.ReplaceArticleResourceUrlRequest;
import com.zrlog.admin.business.rest.response.*;
import com.zrlog.admin.business.service.*;
import com.zrlog.admin.support.AccountServicesFixture;
import com.zrlog.admin.support.ApplicationServicesFixture;
import com.zrlog.admin.support.InMemoryZrLogDatabase;
import com.zrlog.common.ZrLogConfig;
import com.zrlog.common.exception.ArgsException;
import com.zrlog.common.rest.response.ApiStandardResponse;
import com.zrlog.common.vo.AdminTokenVO;
import com.zrlog.data.repository.LogRepository;
import com.zrlog.data.repository.WebSiteRepository;
import com.zrlog.data.security.AccountAccess;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.InputStream;
import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.Test;

public class FileManagerControllerTest {

    private ZrLogConfig applicationConfig;

    private static void setControllerField(
            FileManagerController controller, String name, Object value) throws Exception {
        Field field = Controller.class.getDeclaredField(name);
        field.setAccessible(true);
        field.set(controller, value);
    }

    private static HttpRequest request(Map<String, String> params) {
        return request(params, null, Map.of());
    }

    private static HttpRequest request(
            Map<String, String> params, String body, Map<String, File> files) {
        return (HttpRequest)
                Proxy.newProxyInstance(
                        FileManagerControllerTest.class.getClassLoader(),
                        new Class[] {HttpRequest.class},
                        (proxy, method, args) -> {
                            if ("getParaToStr".equals(method.getName())) {
                                String key = args[0].toString();
                                if (args.length == 2) {
                                    return params.getOrDefault(key, args[1].toString());
                                }
                                return params.get(key);
                            }
                            if ("getParaToBool".equals(method.getName())) {
                                return Boolean.parseBoolean(
                                        params.getOrDefault(
                                                args[0].toString(), args[1].toString()));
                            }
                            if ("getUri".equals(method.getName())) {
                                return "/api/admin/file-manager";
                            }
                            if ("getInputStream".equals(method.getName())) {
                                if (body == null) {
                                    return null;
                                }
                                return new ByteArrayInputStream(
                                        body.getBytes(StandardCharsets.UTF_8));
                            }
                            if ("getFile".equals(method.getName())) {
                                return files.get(args[0].toString());
                            }
                            if ("toString".equals(method.getName())) {
                                return "HttpRequestProxy";
                            }
                            return null;
                        });
    }

    @Test
    @SuppressWarnings("unchecked")
    public void shouldSearchThroughFileManagerService() throws Exception {
        try (var db = InMemoryZrLogDatabase.open()) {
            applicationConfig = db.config();
            FakeFileManagerService service = new FakeFileManagerService(db.dataSource());
            FileManagerController controller =
                    controller(
                            Map.of("key", "logo"),
                            service,
                            new ResponseRecorder(),
                            db.dataSource());

            ApiStandardResponse<List<FileEntryVO>> response =
                    (ApiStandardResponse<List<FileEntryVO>>) controller.search();

            assertEquals("logo", service.searchKey);
            assertEquals(1, response.getData().size());
            assertEquals("logo.png", response.getData().get(0).getName());
        }
    }

    @Test
    public void shouldListShortcutsAndRefreshReferenceIndexThroughRealService() throws Exception {
        try (InMemoryZrLogDatabase ignored = InMemoryZrLogDatabase.open()) {
            applicationConfig = ignored.config();
            FileManagerController listController =
                    realController(
                            Map.of("path", ""), new ResponseRecorder(), ignored.dataSource());
            FileManagerController brokenController =
                    realController(
                            Map.of("resourceType", "broken", "key", "missing"),
                            new ResponseRecorder(),
                            ignored.dataSource());
            FileManagerController refreshController =
                    realController(Map.of(), new ResponseRecorder(), ignored.dataSource());

            AdminPageDataResponse<FileManagerResponse> list = listController.index();
            AdminPageDataResponse<FileManagerResponse> broken = brokenController.index();
            ApiStandardResponse<Boolean> refreshed = refreshController.refreshReferenceIndex();

            assertTrue(
                    list.getData().getShortcuts().stream()
                            .anyMatch(entry -> "/attached".equals(entry.getPath())));
            assertTrue(
                    list.getData().getEntries().stream()
                            .anyMatch(entry -> "/attached".equals(entry.getPath())));
            assertEquals(List.of(), broken.getData().getEntries());
            assertEquals(List.of(), broken.getData().getDirectoryActions());
            assertEquals(Boolean.FALSE, refreshed.getData());
        }
    }

    @Test
    public void shouldValidateActionParametersBeforeCallingService() throws Exception {
        FakeFileManagerService service = new FakeFileManagerService(null);
        FileManagerController controller =
                controller(new HashMap<>(), service, new ResponseRecorder(), null);

        assertThrows(ArgsException.class, controller::delete);
        assertThrows(ArgsException.class, controller::mkdir);
        assertThrows(ArgsException.class, controller::rename);
        assertThrows(ArgsException.class, controller::reuploadMissingLocalResource);
        assertThrows(
                ArgsException.class,
                () ->
                        controller(
                                        Map.of("path", "/attached/missing.png"),
                                        service,
                                        new ResponseRecorder(),
                                        null)
                                .reuploadMissingLocalResource());

        assertNull(service.deletedPath);
        assertNull(service.mkdirPath);
        assertNull(service.renamedPath);
    }

    @Test
    public void shouldReturnFalseForNoopFileActionsWithoutAuditing() throws Exception {
        try (var db = InMemoryZrLogDatabase.open()) {
            FakeFileManagerService service = new FakeFileManagerService(db.dataSource());
            FileManagerController deleteController =
                    controller(
                            Map.of("path", "/attached/missing.txt"),
                            service,
                            new ResponseRecorder(),
                            db.dataSource());
            FileManagerController mkdirController =
                    controller(
                            Map.of("path", "/attached/existing"),
                            service,
                            new ResponseRecorder(),
                            db.dataSource());
            FileManagerController renameController =
                    controller(
                            Map.of(
                                    "path", "/attached/a.txt",
                                    "newName", "b.txt",
                                    "syncArticleReferences", "true"),
                            service,
                            new ResponseRecorder(),
                            db.dataSource());

            assertEquals(Boolean.FALSE, deleteController.delete().getData());
            assertEquals(Boolean.FALSE, mkdirController.mkdir().getData());
            assertEquals(Boolean.FALSE, renameController.rename().getData());

            assertEquals("/attached/missing.txt", service.deletedPath);
            assertEquals("/attached/existing", service.mkdirPath);
            assertEquals("/attached/a.txt", service.renamedPath);
            assertEquals("b.txt", service.newName);
            assertTrue(service.syncArticleReferences);
        }
    }

    @Test
    public void retainedOriginalReportsSuccessAndAuditsTheRename() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            applicationConfig = db.config();
            var service = new FakeFileManagerService(db.dataSource());
            service.actionResult = true;
            service.retainOriginal = true;
            var result =
                    controller(
                                    Map.of(
                                            "path",
                                            "/attached/a.txt",
                                            "newName",
                                            "b.txt",
                                            "syncArticleReferences",
                                            "true"),
                                    service,
                                    new ResponseRecorder(),
                                    db.dataSource())
                            .rename();
            assertEquals(Boolean.TRUE, result.getData());
            assertEquals(
                    com.zrlog.util.I18nUtil.getAdminBackendStringFromRes(
                            "admin.fileManager.rename.retained"),
                    result.getMessage());
            assertTrue(
                    db.queryOne("select value from website where name=?", "admin_audit_log")
                            .get("value")
                            .toString()
                            .contains("RENAME_FILE"));
        }
    }

    @Test
    public void shouldAuditSuccessfulFileActionsThroughRealStore() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            applicationConfig = db.config();
            FakeFileManagerService service = new FakeFileManagerService(db.dataSource());
            service.actionResult = true;

            assertEquals(
                    Boolean.TRUE,
                    controller(
                                    Map.of("path", "/attached/delete.txt"),
                                    service,
                                    new ResponseRecorder(),
                                    db.dataSource())
                            .delete()
                            .getData());
            assertEquals(
                    Boolean.TRUE,
                    controller(
                                    Map.of("path", "/attached/new-dir"),
                                    service,
                                    new ResponseRecorder(),
                                    db.dataSource())
                            .mkdir()
                            .getData());
            assertEquals(
                    Boolean.TRUE,
                    controller(
                                    Map.of("path", "/attached/a.txt", "newName", "b.txt"),
                                    service,
                                    new ResponseRecorder(),
                                    db.dataSource())
                            .rename()
                            .getData());

            String audit =
                    String.valueOf(
                            db.queryOne("select value from website where name=?", "admin_audit_log")
                                    .get("value"));
            assertTrue(audit.contains("DELETE_FILE"));
            assertTrue(audit.contains("CREATE_DIRECTORY"));
            assertTrue(audit.contains("RENAME_FILE"));
        }
    }

    @Test
    public void shouldAuditSuccessfulReuploadThroughRealStore() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            applicationConfig = db.config();
            FakeFileManagerService service = new FakeFileManagerService(db.dataSource());
            service.uploadResponse = new UploadFileResponse("/attached/missing.png");
            File upload = File.createTempFile("zrlog-upload", ".png");
            upload.deleteOnExit();

            ApiStandardResponse<UploadFileResponse> response =
                    controller(
                                    Map.of("path", "/attached/missing.png"),
                                    null,
                                    Map.of("imgFile", upload),
                                    service,
                                    new ResponseRecorder(),
                                    db.dataSource())
                            .reuploadMissingLocalResource();

            assertEquals("/attached/missing.png", response.getData().getUrl());
            assertEquals("/attached/missing.png", service.reuploadPath);
            assertTrue(
                    String.valueOf(
                                    db.queryOne(
                                                    "select value from website where name=?",
                                                    "admin_audit_log")
                                            .get("value"))
                            .contains("REUPLOAD_MISSING_FILE"));
        }
    }

    @Test
    public void shouldRecordReplaceArticleResourceUrlThroughRealStores() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            applicationConfig = db.config();
            FakeFileManagerService service = new FakeFileManagerService(db.dataSource());
            ReplaceArticleResourceUrlResponse replaceResponse =
                    new ReplaceArticleResourceUrlResponse();
            replaceResponse.setScannedArticles(3);
            replaceResponse.setUpdatedArticles(2);
            replaceResponse.setUpdatedFields(4);
            service.replaceResponse = replaceResponse;

            ApiStandardResponse<ReplaceArticleResourceUrlResponse> response =
                    controller(
                                    Map.of(),
                                    "{\"fromUrl\":\"/attached/old.png\",\"toUrl\":\"/attached/new.png\"}",
                                    Map.of(),
                                    service,
                                    new ResponseRecorder(),
                                    db.dataSource())
                            .replaceArticleResourceUrl();

            assertEquals(3, response.getData().getScannedArticles());
            assertEquals(
                    com.zrlog.util.I18nUtil.getAdminBackendStringFromRes(
                                    "admin.fileManager.references.replace.success")
                            .replace("{articles}", "2")
                            .replace("{fields}", "4"),
                    response.getMessage());
            assertFalse(response.getMessage().contains("{articles}"));
            assertEquals("/attached/old.png", service.replaceRequest.getFromUrl());
            String audit =
                    String.valueOf(
                            db.queryOne("select value from website where name=?", "admin_audit_log")
                                    .get("value"));
            assertTrue(audit.contains("REPLACE_ARTICLE_RESOURCE_URL"));
            assertTrue(audit.contains("/attached/old.png"));
            assertTrue(audit.contains("/attached/new.png"));
        }
    }

    @Test
    public void shouldReadContentThroughFileManagerService() throws Exception {
        FakeFileManagerService service = new FakeFileManagerService(null);
        service.content = "hello";
        FileManagerController controller =
                controller(
                        Map.of("path", "/attached/a.txt"), service, new ResponseRecorder(), null);

        assertEquals("hello", controller.readContent().getData());
        assertEquals("hello", controller.read().getData());
        assertEquals("/attached/a.txt", service.readContentPath);
    }

    @Test
    public void shouldRedirectExternalDownloads() throws Exception {
        FakeFileManagerService service = new FakeFileManagerService(null);
        ResponseRecorder recorder = new ResponseRecorder();
        FileManagerController httpsController =
                controller(
                        Map.of("path", "https://cdn.example.com/a.png"), service, recorder, null);

        httpsController.download();

        assertEquals("https://cdn.example.com/a.png", recorder.redirect);
        assertNull(service.readPath);

        ResponseRecorder protocolRelative = new ResponseRecorder();
        controller(Map.of("path", "//cdn.example.com/a.png"), service, protocolRelative, null)
                .download();
        assertEquals("https://cdn.example.com/a.png", protocolRelative.redirect);
    }

    @Test
    public void shouldEncodeExternalDownloadUnicodeWithoutReencodingExistingEscapes()
            throws Exception {
        FakeFileManagerService service = new FakeFileManagerService(null);
        ResponseRecorder recorder = new ResponseRecorder();
        String url = "https://cdn.example.com/中文%20😀.png?filename=报告%2B.txt&token=a%2Fb%3D#片段";

        controller(Map.of("path", url), service, recorder, null).download();

        assertEquals(
                "https://cdn.example.com/%E4%B8%AD%E6%96%87%20%F0%9F%98%80.png"
                        + "?filename=%E6%8A%A5%E5%91%8A%2B.txt&token=a%2Fb%3D#%E7%89%87%E6%AE%B5",
                recorder.redirect);
        assertNull(service.readPath);
    }

    @Test
    public void shouldDownloadLocalFilesWithAttachmentHeader() throws Exception {
        FakeFileManagerService service = new FakeFileManagerService(null);
        service.bytes = "download".getBytes(StandardCharsets.UTF_8);
        ResponseRecorder recorder = new ResponseRecorder();
        FileManagerController controller =
                controller(Map.of("path", "/attached/a.txt"), service, recorder, null);

        controller.download();

        assertEquals("/attached/a.txt", service.readPath);
        assertEquals("attachment;filename=a.txt", recorder.headers.get("Content-Disposition"));
        assertArrayEquals("download".getBytes(StandardCharsets.UTF_8), recorder.writtenBytes);
    }

    private FileManagerController controller(
            Map<String, String> params,
            FakeFileManagerService service,
            ResponseRecorder responseRecorder,
            DataSourceWrapper testDataSource)
            throws Exception {
        return controller(params, null, Map.of(), service, responseRecorder, testDataSource);
    }

    private FileManagerController controller(
            Map<String, String> params,
            String body,
            Map<String, File> files,
            FakeFileManagerService service,
            ResponseRecorder responseRecorder,
            DataSourceWrapper testDataSource)
            throws Exception {
        FileManagerController controller =
                new FileManagerController(
                        service,
                        new AdminPageDataFactory(
                                ApplicationServicesFixture.site(applicationConfig),
                                () -> "test",
                                ApplicationServicesFixture.messages(testDataSource)),
                        AccountServicesFixture.component(testDataSource).requestIdentity());
        setControllerField(controller, "request", request(params, body, files));
        setControllerField(controller, "response", responseRecorder.response());
        return controller;
    }

    private FileManagerController realController(
            Map<String, String> params,
            ResponseRecorder responseRecorder,
            DataSourceWrapper testDataSource)
            throws Exception {
        FileManagerController controller =
                new FileManagerController(
                        new FileManagerService(
                                new UploadService(
                                        () -> null,
                                        AccountServicesFixture.component(testDataSource)
                                                .identities(),
                                        AccountServicesFixture.component(testDataSource)
                                                .permissions(),
                                        new DbFileService(
                                                () -> new WebSiteRepository(testDataSource))),
                                new FileManagerReferenceService(
                                        ApplicationServicesFixture.websiteCache(testDataSource),
                                        "",
                                        null,
                                        () -> new LogRepository(testDataSource)),
                                new DbFileService(() -> new WebSiteRepository(testDataSource)),
                                ApplicationServicesFixture.settings(testDataSource),
                                ApplicationServicesFixture.audit(testDataSource),
                                ApplicationServicesFixture.operations(testDataSource)),
                        new AdminPageDataFactory(
                                ApplicationServicesFixture.site(applicationConfig),
                                () -> "test",
                                ApplicationServicesFixture.messages(testDataSource)),
                        AccountServicesFixture.component(testDataSource).requestIdentity());
        setControllerField(controller, "request", request(params));
        setControllerField(controller, "response", responseRecorder.response());
        return controller;
    }

    private static class FakeFileManagerService extends FileManagerService {
        private String searchKey;
        private String deletedPath;
        private String mkdirPath;
        private String renamedPath;
        private String newName;
        private boolean syncArticleReferences;
        private String readContentPath;
        private String readPath;
        private String content = "";
        private byte[] bytes = new byte[0];
        private boolean actionResult;
        private boolean retainOriginal;
        private String reuploadPath;
        private UploadFileResponse uploadResponse = new UploadFileResponse("/attached/upload.png");
        private ReplaceArticleResourceUrlRequest replaceRequest;
        private ReplaceArticleResourceUrlResponse replaceResponse =
                new ReplaceArticleResourceUrlResponse();

        FakeFileManagerService(DataSourceWrapper testDataSource) {
            super(
                    new UploadService(
                            () -> null,
                            AccountServicesFixture.component(testDataSource).identities(),
                            AccountServicesFixture.component(testDataSource).permissions(),
                            new DbFileService(() -> new WebSiteRepository(testDataSource))),
                    new FileManagerReferenceService(
                            ApplicationServicesFixture.websiteCache(testDataSource),
                            "",
                            null,
                            () -> new LogRepository(testDataSource)),
                    new DbFileService(() -> new WebSiteRepository(testDataSource)),
                    ApplicationServicesFixture.settings(testDataSource),
                    ApplicationServicesFixture.audit(testDataSource),
                    ApplicationServicesFixture.operations(testDataSource));
        }

        @Override
        public List<FileEntryVO> search(AccountAccess actor, String key) {
            assertTrue(actor.isAdministrator());
            searchKey = key;
            return List.of(
                    new FileEntryVO("logo.png", "/attached/logo.png", "file", 10, "image/png", 0));
        }

        @Override
        public boolean delete(String path) {
            deletedPath = path;
            return actionResult;
        }

        @Override
        public boolean mkdir(String path) {
            mkdirPath = path;
            return actionResult;
        }

        @Override
        protected RenameResult renameResult(
                String path, String newName, boolean syncArticleReferences, AccountAccess actor) {
            renamedPath = path;
            this.newName = newName;
            this.syncArticleReferences = syncArticleReferences;
            if (!actionResult) return RenameResult.FAILED;
            return retainOriginal ? RenameResult.ORIGINAL_RETAINED : RenameResult.RENAMED;
        }

        @Override
        public String readContent(String path) {
            readContentPath = path;
            return content;
        }

        @Override
        public byte[] read(String path) {
            readPath = path;
            return bytes;
        }

        @Override
        public java.io.InputStream open(String path) {
            return new java.io.ByteArrayInputStream(read(path));
        }

        @Override
        public UploadFileResponse reuploadMissingLocalResource(
                String path, File uploadFile, HttpRequest request, AdminTokenVO user) {
            reuploadPath = path;
            return uploadResponse;
        }

        @Override
        public ReplaceArticleResourceUrlResponse replaceArticleResourceUrl(
                AccountAccess actor, ReplaceArticleResourceUrlRequest request) {
            replaceRequest = request;
            return replaceResponse;
        }
    }

    private static class ResponseRecorder {
        private final Map<String, String> headers = new HashMap<>();
        private String redirect;
        private byte[] writtenBytes;

        private HttpResponse response() {
            return (HttpResponse)
                    Proxy.newProxyInstance(
                            FileManagerControllerTest.class.getClassLoader(),
                            new Class[] {HttpResponse.class},
                            (proxy, method, args) -> {
                                if ("redirect".equals(method.getName())) {
                                    redirect = args[0].toString();
                                } else if ("addHeader".equals(method.getName())) {
                                    headers.put(args[0].toString(), args[1].toString());
                                } else if ("write".equals(method.getName()) && args.length == 1) {
                                    writtenBytes = ((InputStream) args[0]).readAllBytes();
                                }
                                return null;
                            });
        }
    }
}

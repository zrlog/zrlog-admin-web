package com.zrlog.admin.business.service;

import static com.zrlog.admin.business.AdminConstants.ADMIN_DB_ATTACHED_TMP;

import com.hibegin.common.util.EnvKit;
import com.hibegin.common.util.FileUtils;
import com.hibegin.common.util.IOUtil;
import com.hibegin.common.util.StringUtils;
import com.hibegin.http.server.api.HttpRequest;
import com.hibegin.http.server.util.PathUtil;
import com.zrlog.admin.business.AdminConstants;
import com.zrlog.admin.business.audit.AdminAuditContext;
import com.zrlog.admin.business.exception.PermissionErrorException;
import com.zrlog.admin.business.rest.request.ReplaceArticleResourceUrlRequest;
import com.zrlog.admin.business.rest.response.*;
import com.zrlog.admin.business.type.AdminAuditAction;
import com.zrlog.admin.business.type.FileDirectoryAction;
import com.zrlog.admin.business.type.FileEntryAccess;
import com.zrlog.admin.business.type.FileEntryAction;
import com.zrlog.admin.business.util.FileEntryUtils;
import com.zrlog.common.vo.AdminTokenVO;
import com.zrlog.data.security.AccountAccess;
import com.zrlog.data.security.AccountAction;
import com.zrlog.util.I18nUtil;
import jakarta.inject.Inject;
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.sql.SQLException;
import java.util.*;
import java.util.stream.Collectors;

public class FileManagerService {
    public static final String LIBRARY_ROOT = "";
    public static final String ATTACHED_ROOT = "/attached";
    public static final String EXTERNAL_ROOT = "/external";
    private final DbFileService dbFileService;
    private final WebSiteService webSiteService;
    private final AdminAuditService adminAuditService;
    private final MessageCenterOperationService messageCenterOperationService;
    private final FileManagerReferenceService referenceService;
    private final UploadService uploadService;

    @Inject
    public FileManagerService(
            UploadService uploadService,
            FileManagerReferenceService referenceService,
            DbFileService dbFileService,
            WebSiteService webSiteService,
            AdminAuditService adminAuditService,
            MessageCenterOperationService messageCenterOperationService) {
        this.dbFileService = dbFileService;
        this.webSiteService = webSiteService;
        this.adminAuditService = adminAuditService;
        this.messageCenterOperationService = messageCenterOperationService;

        this.uploadService = uploadService;
        this.referenceService = Objects.requireNonNull(referenceService);
    }

    public FileManagerResponse page(String path, String key, String resourceType)
            throws SQLException {
        return pageWithIndex(path, key, resourceType, sharedIndex());
    }

    public FileManagerResponse page(
            AccountAccess actor, String path, String key, String resourceType) throws SQLException {
        var index =
                StringUtils.isEmpty(key)
                                && LIBRARY_ROOT.equals(path)
                                && !"broken".equals(resourceType)
                        ? new FileReferenceIndexCacheVO()
                        : referenceIndex(actor);
        return pageWithIndex(path, key, resourceType, index);
    }

    private FileManagerResponse pageWithIndex(
            String path, String key, String resourceType, FileReferenceIndexCacheVO index)
            throws SQLException {
        FileManagerResponse response = new FileManagerResponse();
        response.setShortcuts(getShortcuts());
        if (Objects.equals(resourceType, "broken")) {
            response.setEntries(listBrokenLocalResourceReferences(key, index));
            response.setDirectoryActions(Collections.emptyList());
        } else {
            response.setEntries(StringUtils.isEmpty(key) ? list(path, index) : search(key, index));
            response.setDirectoryActions(
                    StringUtils.isEmpty(key) ? getDirectoryActions(path) : Collections.emptyList());
        }
        return response;
    }

    public ReplaceArticleResourceUrlResponse replaceArticleResourceUrlAndRecord(
            AccountAccess actor, ReplaceArticleResourceUrlRequest body, AdminAuditContext audit)
            throws SQLException {
        ReplaceArticleResourceUrlResponse response = replaceArticleResourceUrl(actor, body);
        this.adminAuditService.record(
                audit,
                AdminAuditAction.REPLACE_ARTICLE_RESOURCE_URL,
                body.getFromUrl() + " -> " + body.getToUrl());
        this.messageCenterOperationService.recordReplaceArticleResourceUrl(
                response.getScannedArticles(),
                response.getUpdatedArticles(),
                response.getUpdatedFields());
        return response;
    }

    public UploadFileResponse reuploadMissingLocalResourceAndRecord(
            String path,
            File uploadFile,
            HttpRequest request,
            AdminTokenVO user,
            AdminAuditContext audit)
            throws IOException {
        UploadFileResponse response = reuploadMissingLocalResource(path, uploadFile, request, user);
        this.adminAuditService.record(audit, AdminAuditAction.REUPLOAD_MISSING_FILE, path);
        return response;
    }

    public boolean deleteAndRecord(String path, AdminAuditContext audit) throws SQLException {
        boolean deleted = delete(path);
        if (deleted) {
            this.adminAuditService.record(audit, AdminAuditAction.DELETE_FILE, path);
        }
        return deleted;
    }

    public enum RenameResult {
        FAILED,
        RENAMED,
        ORIGINAL_RETAINED
    }

    public boolean renameAndRecord(
            String path,
            String newName,
            boolean syncArticleReferences,
            AccountAccess actor,
            AdminAuditContext audit)
            throws SQLException {
        return renameAndRecordResult(path, newName, syncArticleReferences, actor, audit)
                != RenameResult.FAILED;
    }

    public RenameResult renameAndRecordResult(
            String path,
            String newName,
            boolean syncArticleReferences,
            AccountAccess actor,
            AdminAuditContext audit)
            throws SQLException {
        var renamed = renameResult(path, newName, syncArticleReferences, actor);
        if (renamed != RenameResult.FAILED) {
            this.adminAuditService.record(
                    audit, AdminAuditAction.RENAME_FILE, path + " -> " + newName);
        }
        return renamed;
    }

    public boolean mkdirAndRecord(String path, AdminAuditContext audit) {
        boolean created = mkdir(path);
        if (created) {
            this.adminAuditService.record(audit, AdminAuditAction.CREATE_DIRECTORY, path);
        }
        return created;
    }

    public List<FileEntryVO> getShortcuts() {
        List<FileEntryVO> shortcuts = new ArrayList<>();
        FileEntryVO library =
                new FileEntryVO(
                        I18nUtil.getAdminBackendStringFromRes("admin.fileManager.title"),
                        LIBRARY_ROOT,
                        "directory",
                        0,
                        "",
                        0);
        shortcuts.add(decorateEntry(library));
        shortcuts.add(
                decorateEntry(
                        new FileEntryVO(
                                I18nUtil.getAdminBackendStringFromRes(
                                        "admin.fileManager.attachedDir"),
                                ATTACHED_ROOT,
                                "directory",
                                0,
                                "",
                                0)));
        shortcuts.add(
                decorateEntry(
                        new FileEntryVO(
                                I18nUtil.getAdminBackendStringFromRes(
                                        "admin.fileManager.externalLinks"),
                                EXTERNAL_ROOT,
                                "directory",
                                0,
                                "",
                                0)));

        if (EnvKit.isDevMode()) {
            shortcuts.add(
                    decorateEntry(
                            new FileEntryVO(
                                    I18nUtil.getAdminBackendStringFromRes(
                                            "admin.fileManager.projectRoot"),
                                    AdminConstants.ADMIN_DEV_FILE_URI_BASE_PATH,
                                    "directory",
                                    0,
                                    "",
                                    0)));
        }
        shortcuts.add(
                decorateEntry(
                        new FileEntryVO(
                                I18nUtil.getAdminBackendStringFromRes(
                                        "admin.fileManager.dbTempDir"),
                                ADMIN_DB_ATTACHED_TMP,
                                "directory",
                                0,
                                "",
                                0)));
        if (EnvKit.isDevMode()) {
            shortcuts.add(
                    decorateEntry(
                            new FileEntryVO(
                                    I18nUtil.getAdminBackendStringFromRes(
                                            "admin.fileManager.systemTempDir"),
                                    AdminConstants.ADMIN_DEV_FILE_SYSTEM_TEMP_URI_BASE_PATH,
                                    "directory",
                                    0,
                                    "",
                                    0)));
        }
        return shortcuts;
    }

    // Legacy Java callers do not supply an identity and never see independent revisions.
    private FileReferenceIndexCacheVO sharedIndex() throws SQLException {
        return webSiteService.isFeatureResourceReferenceEnabled()
                ? referenceService.getReferenceIndex()
                : new FileReferenceIndexCacheVO();
    }

    public List<FileEntryVO> list(String path) throws SQLException {
        return list(path, sharedIndex());
    }

    public List<FileEntryVO> search(String key) throws SQLException {
        return StringUtils.isEmpty(key) ? List.of() : search(key, sharedIndex());
    }

    public List<FileEntryVO> listBrokenLocalResourceReferences(String key) throws SQLException {
        return listBrokenLocalResourceReferences(key, sharedIndex());
    }

    private FileReferenceIndexCacheVO referenceIndex(AccountAccess actor) throws SQLException {
        return webSiteService.isFeatureResourceReferenceEnabled()
                ? referenceService.forAccount(actor)
                : new FileReferenceIndexCacheVO();
    }

    private List<FileEntryVO> list(String path, FileReferenceIndexCacheVO index)
            throws SQLException {
        if (Objects.equals(path, LIBRARY_ROOT)) {
            return getShortcuts().stream()
                    .filter(e -> !Objects.equals(e.getPath(), path))
                    .collect(Collectors.toList());
        }
        if (path.startsWith(EXTERNAL_ROOT)) {
            return referenceService.getExternalResources(
                    path, index.getExternalReferences(), this::decorateEntry);
        }
        if (path.startsWith(ADMIN_DB_ATTACHED_TMP)) {
            return this.dbFileService.getDbFiles(path);
        }
        File target = resolveAndValidate(path);
        List<FileEntryVO> entries = new ArrayList<>();
        if (target.exists() && target.isDirectory()) {
            File[] files = target.listFiles();
            if (files != null) {
                for (File child : files) {
                    String childRelPath =
                            path.endsWith("/")
                                    ? path + child.getName()
                                    : path + "/" + child.getName();
                    FileEntryVO vo =
                            new FileEntryVO(
                                    child.getName(),
                                    childRelPath,
                                    child.isDirectory() ? "directory" : "file",
                                    child.isDirectory() ? 0 : child.length(),
                                    child.isDirectory()
                                            ? ""
                                            : FileEntryUtils.toMimeType(child.getName()),
                                    child.lastModified());
                    entries.add(decorateEntry(vo));
                }
            }
        }
        return referenceService.applyReferenceInfo(entries, index.getLocalReferences());
    }

    public List<FileEntryVO> search(AccountAccess actor, String key) throws SQLException {
        return StringUtils.isEmpty(key) ? List.of() : search(key, referenceIndex(actor));
    }

    private List<FileEntryVO> search(String key, FileReferenceIndexCacheVO index)
            throws SQLException {
        List<FileEntryVO> results = new ArrayList<>();
        collectSearchResults(
                LIBRARY_ROOT, key.toLowerCase(Locale.ROOT), results, new HashSet<>(), index);
        return results;
    }

    private void collectSearchResults(
            String path,
            String key,
            List<FileEntryVO> results,
            Set<String> visited,
            FileReferenceIndexCacheVO index)
            throws SQLException {
        if (results.size() >= 100 || !visited.add(path)) {
            return;
        }
        for (FileEntryVO entry : list(path, index)) {
            if (matches(entry, key)) {
                results.add(entry);
                if (results.size() >= 100) {
                    return;
                }
            }
            if ("directory".equals(entry.getType())) {
                collectSearchResults(entry.getPath(), key, results, visited, index);
                if (results.size() >= 100) {
                    return;
                }
            }
        }
    }

    private boolean matches(FileEntryVO entry, String key) {
        String name = entry.getName() == null ? "" : entry.getName().toLowerCase(Locale.ROOT);
        String path = entry.getPath() == null ? "" : entry.getPath().toLowerCase(Locale.ROOT);
        return name.contains(key) || path.contains(key);
    }

    private List<FileEntryVO> listBrokenLocalResourceReferences(
            String key, FileReferenceIndexCacheVO index) {
        List<FileEntryVO> entries =
                referenceService.getMissingLocalResources(
                        index.getLocalReferences(), this::decorateEntry);
        if (StringUtils.isEmpty(key)) {
            return entries;
        }
        String normalizedKey = key.toLowerCase(Locale.ROOT);
        return entries.stream()
                .filter(entry -> matches(entry, normalizedKey))
                .collect(Collectors.toList());
    }

    public boolean refreshReferenceIndex() throws SQLException {
        if (!this.webSiteService.isFeatureResourceReferenceEnabled()) {
            return false;
        }
        return referenceService.refreshReferenceIndex();
    }

    public File resolveAndValidate(String relativePath) {
        if (relativePath == null || relativePath.isEmpty()) {
            relativePath = ATTACHED_ROOT;
        }
        String normalized = relativePath.replace("\\", "/");
        if (normalized.contains("..")) {
            throw new IllegalArgumentException("Invalid path");
        }

        if (normalized.startsWith(ATTACHED_ROOT)) {
            return PathUtil.getStaticFile(normalized);
        }
        if (normalized.startsWith(AdminConstants.ADMIN_DEV_FILE_SYSTEM_TEMP_URI_BASE_PATH)) {
            String subPath =
                    normalized.substring(
                            AdminConstants.ADMIN_DEV_FILE_SYSTEM_TEMP_URI_BASE_PATH.length());
            return new File("/tmp/" + subPath);
        }
        if (normalized.startsWith(AdminConstants.ADMIN_DEV_FILE_URI_BASE_PATH)) {
            String subPath =
                    normalized.substring(AdminConstants.ADMIN_DEV_FILE_URI_BASE_PATH.length());
            return new File(PathUtil.getRootPath() + subPath);
        }
        throw new IllegalArgumentException("Unauthorized path: " + relativePath);
    }

    public List<FileDirectoryAction> getDirectoryActions(String path) {
        if (path != null
                && (path.equals(ADMIN_DB_ATTACHED_TMP)
                        || path.startsWith(ADMIN_DB_ATTACHED_TMP + "/"))) {
            return List.of(FileDirectoryAction.UPLOAD);
        }
        if (path != null && (path.equals(ATTACHED_ROOT) || path.startsWith(ATTACHED_ROOT + "/"))) {
            return List.of(FileDirectoryAction.UPLOAD, FileDirectoryAction.MKDIR);
        }
        return Collections.emptyList();
    }

    public FileEntryVO decorateEntry(FileEntryVO entry) {
        entry.setAccess(resolveAccess(entry));
        FileEntryUtils.decorateEntry(entry);
        entry.setActions(resolveActions(entry));
        entry.setDirectoryActions(
                "directory".equals(entry.getType())
                        ? getDirectoryActions(entry.getPath())
                        : Collections.emptyList());
        return entry;
    }

    private FileEntryAccess resolveAccess(FileEntryVO entry) {
        String path = Objects.requireNonNullElse(entry.getPath(), "");
        if (entry.isMissing()) {
            return FileEntryAccess.VIRTUAL;
        }
        if (path.isEmpty() || (entry.isVirtual() && "directory".equals(entry.getType()))) {
            return FileEntryAccess.VIRTUAL;
        }
        if (path.startsWith(EXTERNAL_ROOT)) {
            return FileEntryAccess.VIRTUAL;
        }
        if (FileEntryUtils.isExternalUrl(path)
                || path.startsWith(ATTACHED_ROOT + "/")
                || path.equals(ATTACHED_ROOT)) {
            return FileEntryAccess.PUBLIC_URL;
        }
        return FileEntryAccess.ADMIN_ONLY;
    }

    private List<FileEntryAction> resolveActions(FileEntryVO entry) {
        String path = Objects.requireNonNullElse(entry.getPath(), "");
        List<FileEntryAction> actions = new ArrayList<>();
        if (entry.isMissing()) {
            if (path.startsWith(ATTACHED_ROOT + "/")) {
                actions.add(FileEntryAction.REUPLOAD);
                actions.add(FileEntryAction.UPDATE_REFERENCES);
            }
            return actions;
        }
        boolean directory = "directory".equals(entry.getType());
        if (directory) {
            actions.add(FileEntryAction.OPEN);
        }
        if ("file".equals(entry.getType()) && (entry.isImage() || entry.isTextPreviewable())) {
            actions.add(FileEntryAction.PREVIEW);
        }
        if ("file".equals(entry.getType())) {
            actions.add(FileEntryAction.DOWNLOAD);
        }
        if ("file".equals(entry.getType())
                && (FileEntryUtils.isExternalUrl(path) || path.startsWith(ATTACHED_ROOT + "/"))) {
            actions.add(FileEntryAction.COPY_URL);
            actions.add(FileEntryAction.SELECT);
        }
        if (path.startsWith(ATTACHED_ROOT + "/")) {
            actions.add(FileEntryAction.RENAME);
            actions.add(FileEntryAction.DELETE);
            actions.add(FileEntryAction.UPDATE_REFERENCES);
        }
        if (path.startsWith(ADMIN_DB_ATTACHED_TMP + "/")) {
            actions.add(FileEntryAction.DELETE);
        }
        if (path.startsWith(EXTERNAL_ROOT + "/")) {
            actions.add(FileEntryAction.UPDATE_REFERENCES);
        }
        return actions.stream().distinct().collect(Collectors.toList());
    }

    public ReplaceArticleResourceUrlResponse replaceArticleResourceUrl(
            AccountAccess actor, ReplaceArticleResourceUrlRequest request) throws SQLException {
        return referenceService.replaceArticleResourceUrl(actor, request);
    }

    public UploadFileResponse reuploadMissingLocalResource(
            String path, File uploadFile, HttpRequest request, AdminTokenVO user)
            throws IOException {
        if (StringUtils.isEmpty(path) || !path.startsWith(ATTACHED_ROOT + "/")) {
            throw new IllegalArgumentException("Invalid path");
        }
        File target = resolveAndValidate(path);
        if (target.exists()) {
            throw new IllegalArgumentException("Target file already exists");
        }
        File parent = target.getParentFile();
        if (parent != null && !parent.exists() && !parent.mkdirs()) {
            throw new IOException("Cannot create parent directory");
        }
        FileUtils.moveOrCopyFile(uploadFile.toString(), target.toString(), true);
        return uploadService.getCloudUrl(path, target.toString(), request, user);
    }

    public boolean hasSavedReferences(String path) throws SQLException {
        if (!path.startsWith(ATTACHED_ROOT + "/")) return false;
        File target = resolveAndValidate(path);
        String relative =
                resolveAndValidate(ATTACHED_ROOT)
                        .toPath()
                        .normalize()
                        .relativize(target.toPath().normalize())
                        .toString()
                        .replace(File.separatorChar, '/');
        if (relative.isEmpty()) throw new IllegalArgumentException("Expected an attachment");
        return referenceService.savedContentUsesPath(
                ATTACHED_ROOT + "/" + relative, target.isDirectory());
    }

    public boolean delete(String path) throws SQLException {
        if (!hasAction(path, FileEntryAction.DELETE)) {
            return false;
        }
        if (path.startsWith(ADMIN_DB_ATTACHED_TMP + "/")) {
            if ("directory".equals(resolveEntryType(path))) {
                return this.dbFileService.deleteByPrefix(path);
            }
            return this.dbFileService.deleteByKey(path);
        }
        File target = resolveAndValidate(path);
        return deleteRecursive(target);
    }

    public boolean mkdir(String path) {
        if (StringUtils.isEmpty(path)
                || !getDirectoryActions(parentPath(path)).contains(FileDirectoryAction.MKDIR)) {
            return false;
        }
        File target = resolveAndValidate(path);
        return target.exists() ? target.isDirectory() : target.mkdirs();
    }

    private boolean deleteRecursive(File file) {
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) {
                    deleteRecursive(child);
                }
            }
        }
        return file.delete();
    }

    public boolean rename(String path, String newName) throws SQLException {
        return rename(path, newName, false, null);
    }

    public boolean rename(
            String path, String newName, boolean syncArticleReferences, AccountAccess actor)
            throws SQLException {
        return renameResult(path, newName, syncArticleReferences, actor) != RenameResult.FAILED;
    }

    protected RenameResult renameResult(
            String path, String newName, boolean syncArticleReferences, AccountAccess actor)
            throws SQLException {
        if (syncArticleReferences && (actor == null || !AccountAction.FILE_MANAGE.allowed(actor))) {
            throw new PermissionErrorException();
        }
        if (!hasAction(path, FileEntryAction.RENAME)) {
            return RenameResult.FAILED;
        }
        File target = resolveAndValidate(path);
        if (newName == null
                || newName.isBlank()
                || newName.contains("/")
                || newName.contains("\\")
                || newName.contains("..")
                || ".".equals(newName)
                || newName.equals(target.getName())) {
            return RenameResult.FAILED;
        }
        File dest = new File(target.getParentFile(), newName);
        boolean directory = target.isDirectory();
        try {
            if (!syncArticleReferences || !hasAction(path, FileEntryAction.UPDATE_REFERENCES)) {
                Files.move(target.toPath(), dest.toPath());
                return RenameResult.RENAMED;
            }
            var pending = AttachmentRename.prepare(target.toPath(), dest.toPath());
            String originalPath = referenceService.normalizePath(path);
            referenceService.replaceArticleResourceReferences(
                    actor,
                    originalPath,
                    referenceService.normalizePath(toRelativePath(path, newName)),
                    directory);
            if (referenceService.revisionUsesPath(originalPath, directory)) {
                return RenameResult.ORIGINAL_RETAINED;
            }
            pending.finish();
            return RenameResult.RENAMED;
        } catch (IOException failure) {
            return RenameResult.FAILED;
        }
    }

    private String toRelativePath(String path, String newName) {
        int index = path.lastIndexOf('/');
        if (index < 0) {
            return newName;
        }
        return path.substring(0, index + 1) + newName;
    }

    private boolean hasAction(String path, FileEntryAction action) {
        return resolveActions(
                        new FileEntryVO(
                                new File(path).getName(), path, resolveEntryType(path), 0, "", 0))
                .contains(action);
    }

    private String resolveEntryType(String path) {
        if (FileEntryUtils.isExternalUrl(path)) {
            return "file";
        }
        if (path.startsWith(ADMIN_DB_ATTACHED_TMP + "/")) {
            try {
                return this.dbFileService.hasRecord(path) ? "file" : "directory";
            } catch (Exception e) {
                return "directory";
            }
        }
        if (path.startsWith(EXTERNAL_ROOT + "/")
                || path.equals(ATTACHED_ROOT)
                || path.equals(EXTERNAL_ROOT)) {
            return "directory";
        }
        try {
            return resolveAndValidate(path).isDirectory() ? "directory" : "file";
        } catch (Exception e) {
            return "file";
        }
    }

    private String parentPath(String path) {
        if (StringUtils.isEmpty(path)) {
            return "";
        }
        int index = path.lastIndexOf('/');
        if (index <= 0) {
            return "";
        }
        return path.substring(0, index);
    }

    public byte[] read(String path) throws IOException {
        if (path.startsWith(ADMIN_DB_ATTACHED_TMP)) {
            return this.dbFileService.loadDbFile(path);
        }
        File target = resolveAndValidate(path);
        return IOUtil.getByteByFile(target);
    }

    public java.io.InputStream open(String path) throws IOException {
        if (path.startsWith(ADMIN_DB_ATTACHED_TMP + "/")) return dbFileService.openDbFile(path);
        return new java.io.FileInputStream(resolveAndValidate(path));
    }

    public String readContent(String path) throws IOException {
        byte[] bytes;
        try (java.io.InputStream input = open(path)) {
            bytes = input.readNBytes(1024 * 1024 + 1);
        }
        if (bytes.length > 1024 * 1024) {
            return "File too large (max 1MB)";
        }
        return new String(bytes);
    }
}

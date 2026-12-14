package com.zrlog.admin.business.service;

import com.google.gson.Gson;
import com.hibegin.common.util.LoggerUtil;
import com.hibegin.common.util.StringUtils;
import com.hibegin.http.server.util.PathUtil;
import com.zrlog.admin.business.content.ArticleResourceReferences;
import com.zrlog.admin.business.rest.request.ReplaceArticleResourceUrlRequest;
import com.zrlog.admin.business.rest.request.UpdateArticleRequest;
import com.zrlog.admin.business.rest.response.FileEntryVO;
import com.zrlog.admin.business.rest.response.FileReferenceIndexCacheVO;
import com.zrlog.admin.business.rest.response.FileReferenceVO;
import com.zrlog.admin.business.rest.response.ReplaceArticleResourceUrlResponse;
import com.zrlog.admin.business.util.FileEntryUtils;
import com.zrlog.data.cache.WebsiteCacheService;
import com.zrlog.data.dto.ArticleBasicDTO;
import com.zrlog.data.repository.LogRepository;
import com.zrlog.data.security.AccountAccess;
import com.zrlog.data.security.AccountAction;
import jakarta.inject.Inject;
import java.io.File;
import java.sql.SQLException;
import java.util.*;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.stream.Collectors;

public class FileManagerReferenceService {
    private static final Gson GSON = new Gson();
    private static final Logger LOGGER = LoggerUtil.getLogger(FileManagerReferenceService.class);
    private static final Object REFERENCE_INDEX_CACHE_LOCK = new Object();
    private static final String REFERENCE_INDEX_CACHE_KEY = "file_manager_reference_index";
    private final Supplier<ArticleResourceService> articles;
    private final ArticleResourceReferences references;
    private final jakarta.inject.Provider<LogRepository> logProvider;
    private final WebsiteCacheService cacheService;
    private FileReferenceIndexCacheVO requestReferenceIndex;

    @Inject
    public FileManagerReferenceService(
            WebsiteCacheService cacheService,
            String contextPath,
            Supplier<ArticleResourceService> articles,
            jakarta.inject.Provider<LogRepository> logProvider) {
        this.cacheService = cacheService;
        this.references = new ArticleResourceReferences(contextPath);
        this.articles = articles;
        this.logProvider = logProvider;
    }

    public Map<String, List<FileReferenceVO>> buildLocalReferenceMap() throws SQLException {
        return getReferenceIndex().getLocalReferences();
    }

    public Map<String, List<FileReferenceVO>> buildExternalReferenceMap() throws SQLException {
        return getReferenceIndex().getExternalReferences();
    }

    public boolean refreshReferenceIndex() throws SQLException {
        String signature = buildArticleReferenceSignature();
        synchronized (REFERENCE_INDEX_CACHE_LOCK) {
            requestReferenceIndex = rebuildReferenceIndex(signature);
            return writeReferenceIndexCache(requestReferenceIndex);
        }
    }

    public List<FileEntryVO> getExternalResources(
            String path,
            boolean referenceEnabled,
            Function<FileEntryVO, FileEntryVO> entryDecorator)
            throws SQLException {
        return getExternalResources(
                path,
                referenceEnabled ? buildExternalReferenceMap() : Collections.emptyMap(),
                entryDecorator);
    }

    List<FileEntryVO> getExternalResources(
            String path,
            Map<String, List<FileReferenceVO>> referenceMap,
            Function<FileEntryVO, FileEntryVO> entryDecorator) {

        if (path.equals(FileManagerService.EXTERNAL_ROOT)) {
            Map<String, Map<String, FileReferenceVO>> domainReferenceMap = new LinkedHashMap<>();
            for (Map.Entry<String, List<FileReferenceVO>> entry : referenceMap.entrySet()) {
                mergeReferenceList(
                        domainReferenceMap.computeIfAbsent(
                                getDomain(entry.getKey()), ignored -> new LinkedHashMap<>()),
                        entry.getValue());
            }
            return domainReferenceMap.entrySet().stream()
                    .map(
                            entry -> {
                                FileEntryVO vo =
                                        entryDecorator.apply(
                                                new FileEntryVO(
                                                        entry.getKey(),
                                                        FileManagerService.EXTERNAL_ROOT
                                                                + "/"
                                                                + entry.getKey(),
                                                        "directory",
                                                        0,
                                                        "",
                                                        0));
                                setReferences(vo, new ArrayList<>(entry.getValue().values()));
                                return vo;
                            })
                    .collect(Collectors.toList());
        }

        String targetDomain = path.substring(FileManagerService.EXTERNAL_ROOT.length() + 1);
        return referenceMap.entrySet().stream()
                .filter(entry -> getDomain(entry.getKey()).equals(targetDomain))
                .map(
                        entry -> {
                            FileEntryVO vo =
                                    entryDecorator.apply(
                                            new FileEntryVO(
                                                    entry.getKey(),
                                                    entry.getKey(),
                                                    "file",
                                                    0,
                                                    FileEntryUtils.toMimeType(entry.getKey()),
                                                    0));
                            setReferences(vo, entry.getValue());
                            return vo;
                        })
                .collect(Collectors.toList());
    }

    public List<FileEntryVO> applyReferenceInfo(
            List<FileEntryVO> entries, Map<String, List<FileReferenceVO>> localReferenceMap) {
        for (FileEntryVO entry : entries) {
            if (!"file".equals(entry.getType())) {
                setReferences(entry, getDirectoryReferences(entry, localReferenceMap));
                continue;
            }
            setReferences(
                    entry,
                    localReferenceMap.getOrDefault(
                            normalizePath(entry.getPath()), Collections.emptyList()));
        }
        return entries;
    }

    public List<FileEntryVO> getMissingLocalResources(
            Function<FileEntryVO, FileEntryVO> entryDecorator) throws SQLException {
        return getMissingLocalResources(buildLocalReferenceMap(), entryDecorator);
    }

    List<FileEntryVO> getMissingLocalResources(
            Map<String, List<FileReferenceVO>> localReferenceMap,
            Function<FileEntryVO, FileEntryVO> entryDecorator) {
        List<String> paths = new ArrayList<>(localReferenceMap.keySet());
        Collections.sort(paths);
        List<FileEntryVO> entries = new ArrayList<>();
        for (String path : paths) {
            if (!path.startsWith(FileManagerService.ATTACHED_ROOT + "/")
                    || localResourceExists(path)) {
                continue;
            }
            FileEntryVO entry =
                    new FileEntryVO(
                            getResourceName(path),
                            path,
                            "file",
                            -1,
                            FileEntryUtils.toMimeType(path),
                            0);
            entry.setVirtual(true);
            entry.setMissing(true);
            entry.setMissingReason("targetMissing");
            FileEntryVO decorated = entryDecorator.apply(entry);
            setReferences(decorated, localReferenceMap.getOrDefault(path, Collections.emptyList()));
            entries.add(decorated);
        }
        return entries;
    }

    public ReplaceArticleResourceUrlResponse replaceArticleResourceUrl(
            AccountAccess actor, ReplaceArticleResourceUrlRequest request) throws SQLException {
        return replaceArticleResourceReferences(
                actor,
                request.getFromUrl(),
                request.getToUrl(),
                !FileEntryUtils.isExternalUrl(request.getFromUrl()));
    }

    public ReplaceArticleResourceUrlResponse replaceArticleResourceReferences(
            AccountAccess actor, String fromUrl, String toUrl, boolean prefix) throws SQLException {
        ReplaceArticleResourceUrlResponse response = null;
        try {
            response = articles.get().replaceReferences(actor, fromUrl, toUrl, prefix, references);
            return response;
        } finally {
            // A later article can fail after earlier articles already committed.
            if (response == null || response.getUpdatedArticles() > 0) {
                requestReferenceIndex = null;
                clearReferenceIndexCache();
            }
        }
    }

    public String normalizePath(String value) {
        return references.normalizePath(value);
    }

    FileReferenceIndexCacheVO getReferenceIndex() throws SQLException {
        if (requestReferenceIndex != null) {
            return requestReferenceIndex;
        }
        String signature = buildArticleReferenceSignature();
        synchronized (REFERENCE_INDEX_CACHE_LOCK) {
            FileReferenceIndexCacheVO cached = readReferenceIndexCache();
            if (cached != null && Objects.equals(signature, cached.getSignature())) {
                requestReferenceIndex = cached;
                return requestReferenceIndex;
            }
            requestReferenceIndex = rebuildReferenceIndex(signature);
            writeReferenceIndexCache(requestReferenceIndex);
            return requestReferenceIndex;
        }
    }

    private FileReferenceIndexCacheVO readReferenceIndexCache() {
        FileReferenceIndexCacheVO cached =
                cacheService.getJson(REFERENCE_INDEX_CACHE_KEY, FileReferenceIndexCacheVO.class);
        if (cached == null
                || cached.getLocalReferences() == null
                || cached.getExternalReferences() == null) {
            return null;
        }
        return cached;
    }

    boolean writeReferenceIndexCache(FileReferenceIndexCacheVO referenceIndex) {
        boolean saved = cacheService.putJson(REFERENCE_INDEX_CACHE_KEY, referenceIndex);
        if (!saved) {
            LOGGER.log(
                    Level.WARNING,
                    "Write file-manager reference index cache failed; using request-scoped index");
        }
        return saved;
    }

    boolean clearReferenceIndexCache() {
        boolean removed = cacheService.remove(REFERENCE_INDEX_CACHE_KEY);
        if (!removed) {
            LOGGER.log(Level.WARNING, "Clear file-manager reference index cache failed");
        }
        return removed;
    }

    private void setReferences(FileEntryVO entry, List<FileReferenceVO> references) {
        entry.setReferences(references);
        entry.setReferenceCount(references.size());
        entry.setReferenced(!references.isEmpty());
    }

    private boolean localResourceExists(String path) {
        if (StringUtils.isEmpty(path) || path.contains("..")) {
            return false;
        }
        File target = PathUtil.getStaticFile(path);
        return target.exists();
    }

    private String getResourceName(String path) {
        int index = path.lastIndexOf('/');
        if (index < 0 || index == path.length() - 1) {
            return path;
        }
        return path.substring(index + 1);
    }

    private List<FileReferenceVO> getDirectoryReferences(
            FileEntryVO entry, Map<String, List<FileReferenceVO>> localReferenceMap) {
        String path = entry.getPath();
        if (StringUtils.isEmpty(path) || !path.startsWith(FileManagerService.ATTACHED_ROOT + "/")) {
            return Collections.emptyList();
        }
        String prefix = normalizePath(path);
        Map<String, FileReferenceVO> referenceMap = new LinkedHashMap<>();
        for (Map.Entry<String, List<FileReferenceVO>> localReferenceEntry :
                localReferenceMap.entrySet()) {
            if (!localReferenceEntry.getKey().startsWith(prefix + "/")) {
                continue;
            }
            mergeReferenceList(referenceMap, localReferenceEntry.getValue());
        }
        return new ArrayList<>(referenceMap.values());
    }

    static final class ReferenceSignature {
        long articleCount;
        Long maxLogId;
        Long maxVersion;
        Long totalVersions;
        String updatedAt;
    }

    private String buildArticleReferenceSignature() throws SQLException {
        ReferenceSignature row =
                logProvider
                        .get()
                        .queryOne(
                                "select count(*) as articleCount,max(logId) as maxLogId,max(version) as maxVersion,sum(version) as totalVersions,max(last_update_date) as updatedAt from log",
                                ReferenceSignature.class);
        if (row == null) return "empty";
        return row.articleCount
                + ":"
                + Objects.toString(row.maxLogId, "0")
                + ":"
                + Objects.toString(row.maxVersion, "0")
                + ":"
                + Objects.toString(row.totalVersions, "0")
                + ":"
                + Objects.toString(row.updatedAt, "");
    }

    private FileReferenceIndexCacheVO rebuildReferenceIndex(String signature) throws SQLException {
        List<ArticleBasicDTO> articles =
                this.logProvider
                        .get()
                        .queryList(
                                "select logId,title,alias,thumbnail,content,markdown,rubbish from log",
                                ArticleBasicDTO.class);
        Map<String, Map<Integer, FileReferenceVO>> localReferenceMap = new HashMap<>();
        Map<String, Map<Integer, FileReferenceVO>> externalReferenceMap = new LinkedHashMap<>();
        for (ArticleBasicDTO article : articles) {
            int logId = toInt(article.getLogId());
            FileReferenceVO articleReference =
                    new FileReferenceVO(
                            logId,
                            Objects.toString(article.getTitle(), ""),
                            Objects.toString(article.getAlias(), ""));
            if (Boolean.TRUE.equals(article.getRubbish())) articleReference.setDraftKind("draft");
            collect(
                    localReferenceMap,
                    externalReferenceMap,
                    articleReference,
                    article.getThumbnail(),
                    article.getContent(),
                    article.getMarkdown());
        }
        FileReferenceIndexCacheVO cache = new FileReferenceIndexCacheVO();
        cache.setSignature(signature);
        cache.setLocalReferences(toReferenceListMap(localReferenceMap));
        cache.setExternalReferences(toReferenceListMap(externalReferenceMap));
        return cache;
    }

    private void collect(
            Map<String, Map<Integer, FileReferenceVO>> localReferenceMap,
            Map<String, Map<Integer, FileReferenceVO>> externalReferenceMap,
            FileReferenceVO articleReference,
            String thumbnail,
            String content,
            String markdown) {
        String normalizedThumbnail = normalizeLocalResourcePath(thumbnail);
        if (normalizedThumbnail != null) {
            FileReferenceVO reference =
                    addReference(localReferenceMap, normalizedThumbnail, articleReference);
            reference.setThumbnail(true);
        } else if (FileEntryUtils.isExternalUrl(thumbnail)) {
            FileReferenceVO reference =
                    addReference(externalReferenceMap, thumbnail.trim(), articleReference);
            reference.setThumbnail(true);
        }
        if (StringUtils.isNotEmpty(content)) {
            for (String path : references.extractLocalResourcePaths(content)) {
                FileReferenceVO reference = addReference(localReferenceMap, path, articleReference);
                reference.setContent(true);
            }
            for (String url : FileEntryUtils.extractExternalResourceUrls(content)) {
                FileReferenceVO reference =
                        addReference(externalReferenceMap, url, articleReference);
                reference.setContent(true);
            }
        }
        if (StringUtils.isNotEmpty(markdown)) {
            for (String path : references.extractLocalMarkdownResourcePaths(markdown)) {
                FileReferenceVO reference = addReference(localReferenceMap, path, articleReference);
                reference.setContent(true);
            }
            for (String url : references.extractExternalMarkdownResourceUrls(markdown)) {
                FileReferenceVO reference =
                        addReference(externalReferenceMap, url, articleReference);
                reference.setContent(true);
            }
        }
    }

    // A listing may be stale, disabled or scoped to one account. Check current saved documents
    // in bounded batches and return only whether any of them would lose an attachment.
    boolean savedContentUsesPath(String path, boolean directory) throws SQLException {
        if (revisionUsesPath(path, directory)) return true;
        var logs = logProvider.get();
        // Match the literal last path segment, including when a subdirectory or backslash
        // precedes it. HTML entities can hide any part of a name, so keep those rows too.
        // Full parsing below still decides whether this is an actual attachment reference.
        String name = path.substring(path.lastIndexOf('/') + 1);
        long lastId = 0;
        do {
            var rows =
                    logs.queryList(
                            "SELECT logId,thumbnail,content,digest,markdown FROM log WHERE logId>?"
                                    + " AND (instr(thumbnail,?)>0 OR instr(markdown,?)>0"
                                    + " OR instr(content,?)>0 OR instr(content,'&')>0"
                                    + " OR instr(digest,?)>0 OR instr(digest,'&')>0)"
                                    + " ORDER BY logId LIMIT 64",
                            ArticleBasicDTO.class,
                            lastId,
                            name,
                            name,
                            name,
                            name);
            for (var row : rows) {
                lastId = row.getLogId();
                if (usesPath(
                        path,
                        directory,
                        row.getThumbnail(),
                        row.getContent(),
                        row.getDigest(),
                        row.getMarkdown())) return true;
            }
            if (rows.size() < 64) return false;
        } while (true);
    }

    // A synchronized rename must not rewrite another author's revision or invalidate its images.
    // Check privately after updating the articles. Never put these rows into the shared index.
    boolean revisionUsesPath(String path, boolean directory) throws SQLException {
        var logs = logProvider.get();
        long lastId = 0;
        do {
            var rows =
                    logs.queryList(
                            "SELECT id AS logId, draft_json AS content FROM log_draft WHERE id>? ORDER BY id LIMIT 64",
                            ArticleBasicDTO.class,
                            lastId);
            for (var row : rows) {
                lastId = row.getLogId();
                var draft = GSON.fromJson(row.getContent(), UpdateArticleRequest.class);
                if (draft == null) return true;
                if (usesPath(
                        path,
                        directory,
                        draft.getThumbnail(),
                        draft.getContent(),
                        draft.getDigest(),
                        draft.getMarkdown())) return true;
            }
            if (rows.size() < 64) return false;
        } while (true);
    }

    private boolean usesPath(
            String path,
            boolean directory,
            String thumbnail,
            String content,
            String digest,
            String markdown) {
        return matchesPath(references.normalizeLocalResourcePath(thumbnail), path, directory)
                || htmlUsesPath(content, path, directory)
                || htmlUsesPath(digest, path, directory)
                || (markdown != null
                        && markdown.contains("](")
                        && references.extractLocalMarkdownResourcePaths(markdown).stream()
                                .anyMatch(value -> matchesPath(value, path, directory)));
    }

    private boolean htmlUsesPath(String html, String path, boolean directory) {
        // Do not build a DOM for text-only bodies or summaries (including decoded drafts).
        return html != null
                && html.indexOf('<') >= 0
                && (html.indexOf('&') >= 0 || html.contains("attached"))
                && references.extractLocalResourcePaths(html).stream()
                        .anyMatch(value -> matchesPath(value, path, directory));
    }

    private static boolean matchesPath(String value, String path, boolean directory) {
        return value != null && (value.equals(path) || (directory && value.startsWith(path + "/")));
    }

    // The site index covers log only. A revision belongs to one account even for administrators.
    FileReferenceIndexCacheVO forAccount(AccountAccess actor) throws SQLException {
        if (actor == null
                || !actor.isAdministrator()
                || !AccountAction.FILE_MANAGE.allowed(actor)
                || !AccountAction.ARTICLE_READ.allowed(actor))
            return new FileReferenceIndexCacheVO();
        var shared = getReferenceIndex();
        if (!AccountAction.ARTICLE_UPDATE.allowed(actor) || !actor.canPublish()) return shared;
        Map<String, Map<Integer, FileReferenceVO>> local = new LinkedHashMap<>();
        Map<String, Map<Integer, FileReferenceVO>> external = new LinkedHashMap<>();
        var drafts =
                logProvider
                        .get()
                        .queryList(
                                "SELECT d.log_id AS logId, d.draft_json AS content FROM log_draft d JOIN log l ON d.log_id=l.logId "
                                        + "WHERE d.user_id=? AND l.rubbish=? AND l.privacy=?",
                                ArticleBasicDTO.class,
                                actor.getUserId(),
                                false,
                                false);
        for (var row : drafts) {
            var draft = GSON.fromJson(row.getContent(), UpdateArticleRequest.class);
            var source =
                    new FileReferenceVO(
                            Math.toIntExact(row.getLogId()),
                            Objects.toString(draft.getTitle(), ""),
                            Objects.toString(draft.getAlias(), ""));
            source.setDraftKind("revision");
            collect(
                    local,
                    external,
                    source,
                    draft.getThumbnail(),
                    draft.getContent(),
                    draft.getMarkdown());
        }
        var view = new FileReferenceIndexCacheVO();
        view.setLocalReferences(withDrafts(shared.getLocalReferences(), local));
        view.setExternalReferences(withDrafts(shared.getExternalReferences(), external));
        return view;
    }

    private static Map<String, List<FileReferenceVO>> withDrafts(
            Map<String, List<FileReferenceVO>> shared,
            Map<String, Map<Integer, FileReferenceVO>> drafts) {
        if (drafts.isEmpty()) return shared;
        var result = new LinkedHashMap<>(shared);
        drafts.forEach(
                (path, sources) -> {
                    var entries = new ArrayList<>(shared.getOrDefault(path, List.of()));
                    entries.addAll(sources.values());
                    result.put(path, entries);
                });
        return result;
    }

    private FileReferenceVO addReference(
            Map<String, Map<Integer, FileReferenceVO>> referenceMap,
            String resourcePath,
            FileReferenceVO articleReference) {
        return referenceMap
                .computeIfAbsent(resourcePath, ignored -> new LinkedHashMap<>())
                .computeIfAbsent(
                        articleReference.getLogId(), ignored -> articleReference.copySource());
    }

    private void mergeReferenceList(
            Map<String, FileReferenceVO> target, List<FileReferenceVO> references) {
        for (FileReferenceVO reference : references) {
            FileReferenceVO merged =
                    target.computeIfAbsent(
                            reference.getLogId() + "/" + reference.getDraftKind(),
                            ignored -> reference.copySource());
            merged.setThumbnail(merged.isThumbnail() || reference.isThumbnail());
            merged.setContent(merged.isContent() || reference.isContent());
        }
    }

    private Map<String, List<FileReferenceVO>> toReferenceListMap(
            Map<String, Map<Integer, FileReferenceVO>> referenceMap) {
        Map<String, List<FileReferenceVO>> result = new LinkedHashMap<>();
        for (Map.Entry<String, Map<Integer, FileReferenceVO>> entry : referenceMap.entrySet()) {
            result.put(entry.getKey(), new ArrayList<>(entry.getValue().values()));
        }
        return result;
    }

    private int toInt(Object value) {
        if (value instanceof Number) {
            return ((Number) value).intValue();
        }
        return Integer.parseInt(Objects.toString(value, "0"));
    }

    String normalizeLocalResourcePath(String value) {
        return references.normalizeLocalResourcePath(value);
    }

    private String getDomain(String url) {
        try {
            if (url.startsWith("//")) {
                url = "http:" + url;
            }
            java.net.URI uri = new java.net.URI(url);
            String domain = uri.getHost();
            return domain == null ? "unknown" : domain;
        } catch (Exception e) {
            return "unknown";
        }
    }
}

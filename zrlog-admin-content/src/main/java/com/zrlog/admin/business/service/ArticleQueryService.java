package com.zrlog.admin.business.service;

import com.hibegin.common.dao.ResultValueConvertUtils;
import com.hibegin.common.dao.dto.PageData;
import com.hibegin.common.dao.dto.PageRequest;
import com.hibegin.common.util.BeanUtil;
import com.hibegin.common.util.LoggerUtil;
import com.hibegin.common.util.ObjectHelpers;
import com.hibegin.common.util.StringUtils;
import com.hibegin.http.server.api.HttpRequest;
import com.zrlog.admin.business.AdminConstants;
import com.zrlog.admin.business.content.ArticleEditorDecorator;
import com.zrlog.admin.business.exception.PermissionErrorException;
import com.zrlog.admin.business.rest.base.UserPreferences;
import com.zrlog.admin.business.rest.response.*;
import com.zrlog.admin.data.dto.ArticleCounts;
import com.zrlog.admin.data.repository.AdminLogRepository;
import com.zrlog.business.plugin.StaticSitePlugin;
import com.zrlog.common.CacheService;
import com.zrlog.common.Constants;
import com.zrlog.common.cache.dto.TypeDTO;
import com.zrlog.common.exception.NotFindDbEntryException;
import com.zrlog.common.vo.PublicWebSiteInfo;
import com.zrlog.common.vo.SocialPreviewDTO;
import com.zrlog.data.dto.ArticleBasicDTO;
import com.zrlog.data.security.AccountAccess;
import com.zrlog.data.util.SocialPreviewUtils;
import com.zrlog.util.I18nUtil;
import com.zrlog.util.ParseUtil;
import com.zrlog.util.ThreadUtils;
import com.zrlog.util.ZrLogUtil;
import jakarta.inject.Inject;
import jakarta.inject.Singleton;
import java.sql.SQLException;
import java.text.DateFormat;
import java.text.SimpleDateFormat;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.function.Supplier;
import java.util.logging.Logger;
import java.util.stream.Collectors;

@Singleton
public class ArticleQueryService {
    private static final Logger LOGGER = LoggerUtil.getLogger(ArticleQueryService.class);
    private final CacheService cacheService;
    private final Supplier<ArticleEditorDecorator> editorDecorator;
    private final AdminPageDataFactory pages;
    private final AccountPermissionService permissionService;
    private final UserPreferenceService userPreferenceService;
    private final jakarta.inject.Provider<AdminLogRepository> logProvider;

    @Inject
    public ArticleQueryService(
            CacheService cacheService,
            Supplier<ArticleEditorDecorator> editorDecorator,
            AdminPageDataFactory pages,
            AccountPermissionService permissionService,
            UserPreferenceService userPreferenceService,
            jakarta.inject.Provider<AdminLogRepository> logProvider) {
        this.cacheService = cacheService;
        this.editorDecorator = Objects.requireNonNull(editorDecorator);
        this.pages = pages;
        this.permissionService = permissionService;
        this.userPreferenceService = userPreferenceService;
        this.logProvider = logProvider;
    }

    private static String formatDateValue(Object date, String format) {
        Long time = parseDateValue(date);
        if (Objects.isNull(time)) {
            if (Objects.isNull(date)) {
                return "";
            }
            return date.toString();
        }
        return new SimpleDateFormat(format).format(new Date(time));
    }

    private static Long parseDateValue(Object date) {
        try {
            return ResultValueConvertUtils.parseDate(date);
        } catch (RuntimeException e) {
            Long parsed = parseGsonDateString(date);
            if (parsed != null) {
                return parsed;
            }
            throw e;
        }
    }

    private static Long parseGsonDateString(Object date) {
        if (!(date instanceof String)) {
            return null;
        }
        String value = ((String) date).replace('\u202f', ' ').replace('\u00a0', ' ');
        List<DateFormat> formats =
                Arrays.asList(
                        DateFormat.getDateTimeInstance(
                                DateFormat.MEDIUM, DateFormat.MEDIUM, Locale.getDefault()),
                        DateFormat.getDateTimeInstance(
                                DateFormat.MEDIUM, DateFormat.MEDIUM, Locale.ENGLISH),
                        new SimpleDateFormat("MMM d, yyyy, h:mm:ss a", Locale.ENGLISH));
        for (DateFormat format : formats) {
            try {
                return format.parse(value).getTime();
            } catch (java.text.ParseException ignored) {
            }
        }
        return null;
    }

    public int resolveAdminPageSize(AccountAccess access, int requestedSize) {
        if (requestedSize > 0) {
            return requestedSize;
        }
        return this.userPreferenceService.effective(access).articlePageSize;
    }

    private String getAccessUrl(ArticleResponseEntry articleResponseEntry, HttpRequest request) {
        if (articleResponseEntry.getPrivacy() || articleResponseEntry.getRubbish()) {
            return "/article-edit?previewMode=true&id=" + articleResponseEntry.getId();
        }
        String key = articleResponseEntry.getId() + "";
        if (StringUtils.isNotEmpty(articleResponseEntry.getAlias())) {
            key = articleResponseEntry.getAlias();
        }
        return ZrLogUtil.getHomeUrlWithHost(request, cacheService.getPublicWebSiteInfo().getHost())
                + Constants.getArticleUri()
                + key
                + StaticSitePlugin.getSuffix(
                        request,
                        Boolean.TRUE.equals(
                                cacheService.getPublicWebSiteInfo().getGenerator_html_status()));
    }

    /** 将输入的分页过后的对象，转化PageableResponse的对象 */
    private PageData<ArticleResponseEntry> convertPageable(
            PageData<ArticleBasicDTO> object, HttpRequest request) {
        List<ArticleResponseEntry> dataList = new ArrayList<>();
        for (ArticleBasicDTO obj : object.getRows()) {
            String lastUpdateDate = obj.getLastUpdateDate();
            ArticleResponseEntry entry = BeanUtil.convert(obj, ArticleResponseEntry.class);
            entry.setUrl(getAccessUrl(entry, request));
            entry.setLastUpdateDate(formatDateValue(lastUpdateDate, "yyyy-MM-dd"));
            entry.setReleaseTime(formatDateValue(obj.getReleaseTime(), "yyyy-MM-dd"));
            dataList.add(entry);
        }
        PageData<ArticleResponseEntry> pageData = new PageData<>();
        pageData.setTotalElements(object.getTotalElements());
        pageData.setRows(dataList);
        pageData.setPage(object.getPage());
        pageData.setSize(object.getSize());
        pageData.setSort(object.getSort());
        return pageData;
    }

    public ArticleStatusCountResponse getStatusCounts(AccountAccess access) {
        if (access == null || !access.isEnabled()) throw new PermissionErrorException();
        return getStatusCounts(
                access.managesAllArticles() ? null : access.getUserId(),
                access.isAdministrator() ? null : access.getUserId());
    }

    private ArticleStatusCountResponse getStatusCounts(Integer authorId, Integer privateOwnerId) {
        ArticleStatusCountResponse counts = new ArticleStatusCountResponse();
        try {
            ArticleCounts row = this.logProvider.get().getStatusCounts(authorId, privateOwnerId);
            counts.setTotal(row.totalCount);
            counts.setPublished(row.publishedCount);
            counts.setPrivateCount(row.privateCount);
            counts.setDraft(row.draftCount);
        } catch (SQLException e) {
            LOGGER.warning("Query article counts error: " + e.getMessage());
        }
        return counts;
    }

    public ArticlePageData adminPage(
            AccountAccess access,
            PageRequest pageRequest,
            String keywords,
            String typeAlias,
            String status,
            HttpRequest request) {
        if (access == null || !access.isEnabled()) throw new PermissionErrorException();
        Integer authorId = access.managesAllArticles() ? null : access.getUserId();
        Integer privateOwnerId = access.isAdministrator() ? null : access.getUserId();
        ExecutorService executorService = ThreadUtils.newFixedThreadPool(3);
        try {
            CompletableFuture<PageData<ArticleBasicDTO>> dataCompletableFuture =
                    CompletableFuture.supplyAsync(
                            () -> {
                                return this.logProvider
                                        .get()
                                        .find(
                                                pageRequest,
                                                keywords,
                                                typeAlias,
                                                status,
                                                authorId,
                                                privateOwnerId);
                            },
                            executorService);
            CompletableFuture<List<TypeDTO>> listCompletableFuture =
                    CompletableFuture.supplyAsync(
                            () -> {
                                return cacheService.getArticleTypes();
                            },
                            executorService);
            // 统计各状态数量
            CompletableFuture<ArticleStatusCountResponse> countFuture =
                    CompletableFuture.supplyAsync(
                            () -> getStatusCounts(authorId, privateOwnerId), executorService);
            CompletableFuture.allOf(listCompletableFuture, dataCompletableFuture, countFuture)
                    .join();
            PageData<ArticleResponseEntry> articleResponseEntryPageData =
                    convertPageable(dataCompletableFuture.join(), request);
            ArticlePageData convert =
                    BeanUtil.convert(articleResponseEntryPageData, ArticlePageData.class);
            convert.setTypes(listCompletableFuture.join());
            convert.setKey(keywords);
            convert.setStatus(status);
            convert.setStatusCounts(countFuture.join());
            convert.setArticle_thumbnail_status(
                    cacheService.getPublicWebSiteInfo().getArticle_thumbnail_status());
            convert.setDefaultPageSize(pageRequest.getSize());
            return convert;
        } finally {
            executorService.shutdown();
        }
    }

    public CompletableFuture<List<ArticleActivityData>> activityDataList(Executor executor) {
        return CompletableFuture.supplyAsync(
                () -> {
                    Map<String, Long> adminArticleData;
                    try {
                        adminArticleData = getRecentArticleActivityData();
                    } catch (SQLException e) {
                        LOGGER.warning("Query activityDataList error," + e.getMessage());
                        adminArticleData = new HashMap<>();
                    }
                    return adminArticleData.entrySet().stream()
                            .map(
                                    e -> {
                                        return new ArticleActivityData(e.getKey(), e.getValue());
                                    })
                            .collect(Collectors.toList());
                },
                executor);
    }

    private Map<String, Long> getRecentArticleActivityData() throws SQLException {
        LocalDate today = LocalDate.now();
        List<ArticleBasicDTO> rows =
                this.logProvider
                        .get()
                        .queryList(
                                "select releaseTime from "
                                        + AdminLogRepository.TABLE_NAME
                                        + " where releaseTime >= ? order by releaseTime desc",
                                ArticleBasicDTO.class,
                                today.minusYears(1).withDayOfMonth(1).toString());
        Map<String, Long> archives = new LinkedHashMap<>();
        // The first day anchors the chart to the server calendar even when no articles were posted
        // today.
        archives.put(today.toString(), 0L);
        for (ArticleBasicDTO row : rows) {
            Object value = row.getReleaseTime();
            if (Objects.isNull(value)) {
                continue;
            }
            String key = ResultValueConvertUtils.formatDate(value, "yyyy-MM-dd");
            archives.put(key, archives.getOrDefault(key, 0L) + 1);
        }
        return archives;
    }

    public AdminPageDataResponse<ArticleGlobalResponse> loadDetailById(
            AccountAccess access, String id, HttpRequest request) throws SQLException {
        if (access == null || !access.isEnabled()) throw new PermissionErrorException();
        int draftContextId = -access.getUserId();
        ArticleGlobalResponse response = new ArticleGlobalResponse();
        response.setArticle(
                StringUtils.isNotEmpty(id)
                        ? loadDetail(access, id, request)
                        : new LoadEditArticleResponse());
        response.setTags(cacheService.getTags());
        response.setTypes(cacheService.getArticleTypes());
        UserPreferences.Editor editor = this.userPreferenceService.effective(access).editor;
        response.setLinkPreviewEnabled(editor.linkPreviewEnabled);
        response.setPublishCheckEnabled(editor.publishCheckEnabled);
        response.setArticleCoverAspectRatio(editor.coverAspectRatio);
        response.setArticleEditAutoSaveInterval(editor.autoSaveInterval);
        Integer articleId = response.getArticle().getId();
        if (response.getArticle().getEncryption() == null)
            response =
                    Objects.requireNonNullElse(editorDecorator.get(), ArticleEditorDecorator.NONE)
                            .enrichEditor(
                                    response,
                                    articleId == null ? draftContextId : articleId,
                                    access.getUserId());
        AdminPageDataResponse<ArticleGlobalResponse> standardResponse =
                pages.response(access, response);
        StringJoiner sj = new StringJoiner(AdminConstants.ADMIN_TITLE_CHAR);
        if (Objects.nonNull(response.getArticle().getTitle())) {
            sj.add(response.getArticle().getTitle());
        }
        sj.add(pages.title(request.getUri()));
        standardResponse.setDocumentTitle(sj.toString());
        return standardResponse;
    }

    private String getCanonicalUrl(
            LoadEditArticleResponse articleResponseEntry, HttpRequest request) {
        if (request == null
                || articleResponseEntry.isPrivacy()
                || articleResponseEntry.isRubbish()) {
            return null;
        }
        String key = articleResponseEntry.getLogId() + "";
        if (StringUtils.isNotEmpty(articleResponseEntry.getAlias())) {
            key = articleResponseEntry.getAlias();
        }
        return ZrLogUtil.getHomeUrlWithHost(request, cacheService.getPublicWebSiteInfo().getHost())
                + Constants.getArticleUri()
                + key
                + StaticSitePlugin.getSuffix(
                        request,
                        Boolean.TRUE.equals(
                                cacheService.getPublicWebSiteInfo().getGenerator_html_status()));
    }

    private LoadEditArticleResponse toResponse(ArticleBasicDTO log, HttpRequest request) {
        Long lastUpdateDate = parseDateValue(log.getLastUpdateDate());
        // remove convert error str
        log.setLastUpdateDate(null);
        LoadEditArticleResponse loadEditArticleResponse =
                BeanUtil.convert(log, LoadEditArticleResponse.class);
        loadEditArticleResponse.setArrange_plugin(Objects.toString(log.getArrange_plugin(), ""));
        loadEditArticleResponse.historicalAutoDigest(
                ArticleDigest.isAutomatic(log.getExtensions()));
        if (Objects.isNull(loadEditArticleResponse.getDigest())) {
            loadEditArticleResponse.setDigest("");
        }
        if (Objects.isNull(loadEditArticleResponse.getContent())) {
            loadEditArticleResponse.setContent("");
        }
        loadEditArticleResponse.setLastUpdateDate(lastUpdateDate);
        String canonicalUrl = getCanonicalUrl(loadEditArticleResponse, request);
        loadEditArticleResponse.setCanonicalUrl(canonicalUrl);
        if (request != null) {
            loadEditArticleResponse.setPreviewUrl(
                    canonicalUrl == null
                            ? AdminConstants.ADMIN_URI_BASE_PATH
                                    + "/403?message="
                                    + I18nUtil.getAdminBackendStringFromRes(
                                            "admin.article.preview.error.forbidden")
                            : canonicalUrl + "?v=" + loadEditArticleResponse.getVersion());
        }
        boolean encrypted =
                EncryptedArticle.sealed(loadEditArticleResponse.getContent())
                        || EncryptedArticle.sealed(loadEditArticleResponse.getMarkdown())
                        || log.getExtensions() != null
                                && log.getExtensions().containsKey("encryption");
        if (encrypted) {
            Object value =
                    log.getExtensions() == null ? null : log.getExtensions().get("encryption");
            loadEditArticleResponse.setEncryption(value instanceof String ? (String) value : "");
            loadEditArticleResponse.setPrivacy(true);
            loadEditArticleResponse.setPreviewUrl(null);
            loadEditArticleResponse.setCanonicalUrl(null);
        } else {
            loadEditArticleResponse.setSocialPreview(
                    buildSocialPreview(loadEditArticleResponse, request));
        }
        return loadEditArticleResponse;
    }

    private SocialPreviewDTO buildSocialPreview(
            LoadEditArticleResponse loadEditArticleResponse, HttpRequest request) {
        PublicWebSiteInfo webSite = cacheService.getPublicWebSiteInfo();
        ArticleBasicDTO article = new ArticleBasicDTO();
        article.setTitle(loadEditArticleResponse.getTitle());
        article.setDigest(loadEditArticleResponse.getDigest());
        article.setContent(loadEditArticleResponse.getContent());
        article.setMarkdown(loadEditArticleResponse.getMarkdown());
        article.setPlain_content(
                ParseUtil.getPlainSearchText(
                        ObjectHelpers.requireNonNullElse(
                                loadEditArticleResponse.getContent(), "")));
        article.setThumbnail(loadEditArticleResponse.getThumbnail());
        String title = buildSocialPreviewTitle(loadEditArticleResponse.getTitle(), webSite);
        String url =
                StringUtils.isNotEmpty(loadEditArticleResponse.getCanonicalUrl())
                        ? loadEditArticleResponse.getCanonicalUrl()
                        : StringUtils.isNotEmpty(loadEditArticleResponse.getPreviewUrl())
                                ? loadEditArticleResponse.getPreviewUrl()
                                : ZrLogUtil.getFullUrl(request, webSite.getHost());
        return SocialPreviewUtils.article(
                webSite, article, title, url, loadEditArticleResponse.getThumbnail());
    }

    private String buildSocialPreviewTitle(String articleTitle, PublicWebSiteInfo webSite) {
        StringJoiner sj = new StringJoiner(AdminConstants.ADMIN_TITLE_CHAR);
        if (StringUtils.isNotEmpty(articleTitle)) {
            sj.add(articleTitle);
        }
        if (webSite != null && StringUtils.isNotEmpty(webSite.getTitle())) {
            sj.add(webSite.getTitle());
        }
        return sj.toString();
    }

    public LoadEditArticleResponse loadDetail(AccountAccess access, String id, HttpRequest request)
            throws SQLException {
        ArticleBasicDTO log = this.logProvider.get().findByIdOrAlias(id);
        if (log == null) {
            throw new NotFindDbEntryException();
        }
        var row = permissionService.article(access, log.getLogId(), false);
        var response = toResponse(log, request);
        if (EncryptedArticle.isEncrypted(row)) {
            response.setEncryption(Objects.toString(EncryptedArticle.metadata(row), ""));
            response.setPrivacy(true);
            response.setPreviewUrl(null);
            response.setCanonicalUrl(null);
            response.setSocialPreview(null);
        }
        response.setEditorType(row.getEditorType());
        ArticlePublishingService.inferEditorType(response);
        return response;
    }
}

package com.zrlog.admin.business.service;

import com.hibegin.common.dao.entity.OptimisticLockException;
import com.hibegin.common.util.LoggerUtil;
import com.hibegin.common.util.ObjectHelpers;
import com.hibegin.common.util.StringUtils;
import com.zrlog.admin.business.content.ArticleConversationBindings;
import com.zrlog.admin.business.content.ArticleResourceReferences;
import com.zrlog.admin.business.exception.ArticleMissingTitleException;
import com.zrlog.admin.business.exception.ArticleMissingTypeException;
import com.zrlog.admin.business.exception.PermissionErrorException;
import com.zrlog.admin.business.exception.UpdateArticleExpireException;
import com.zrlog.admin.business.rest.request.CreateArticleRequest;
import com.zrlog.admin.business.rest.request.UpdateArticleRequest;
import com.zrlog.admin.business.rest.response.CreateOrUpdateArticleResponse;
import com.zrlog.admin.data.repository.AdminLogRepository;
import com.zrlog.admin.data.repository.ArticleDraftRepository;
import com.zrlog.admin.data.repository.LogVersionRepository;
import com.zrlog.admin.data.repository.PublicationRepository;
import com.zrlog.business.service.CacheRefreshService;
import com.zrlog.common.exception.ResourceLockedException;
import com.zrlog.common.exception.UnknownException;
import com.zrlog.data.security.AccountAccess;
import com.zrlog.data.security.AccountAction;
import com.zrlog.data.service.DistributedLock;
import com.zrlog.model.Log;
import com.zrlog.util.ParseUtil;
import jakarta.inject.Inject;
import jakarta.inject.Singleton;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.Objects;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.Lock;
import java.util.function.Consumer;
import java.util.function.Supplier;
import java.util.logging.Level;
import java.util.logging.Logger;
import org.jsoup.Jsoup;
import org.jsoup.safety.Safelist;

@Singleton
public class AdminArticleService {
    private static final Logger LOGGER = LoggerUtil.getLogger(AdminArticleService.class);
    private final DistributedLock.Factory locks;
    private final CacheRefreshService cacheRefresh;
    private final Supplier<ArticleConversationBindings> conversations;
    private final AccountIdentityService identities;
    private final AccountPermissionService permissionService;
    private final UserPreferenceService userPreferenceService;
    private final ArticleVersionService articleVersionService;
    private final ArticlePinningService articlePinningService;
    private final jakarta.inject.Provider<AdminLogRepository> logProvider;

    @Inject
    public AdminArticleService(
            Supplier<ArticleConversationBindings> conversations,
            AccountPermissionService permissionService,
            AccountIdentityService identities,
            UserPreferenceService userPreferenceService,
            ArticleVersionService articleVersionService,
            ArticlePinningService articlePinningService,
            jakarta.inject.Provider<AdminLogRepository> logProvider,
            DistributedLock.Factory locks,
            CacheRefreshService cacheRefresh) {
        this.cacheRefresh = Objects.requireNonNull(cacheRefresh);
        this.conversations = Objects.requireNonNull(conversations);
        this.permissionService = permissionService;
        this.identities = identities;
        this.userPreferenceService = userPreferenceService;
        this.articleVersionService = articleVersionService;
        this.articlePinningService = articlePinningService;
        this.logProvider = logProvider;
        this.locks = locks;
    }

    private void invalidatePublicPages() {
        try {
            cacheRefresh.invalidatePublicPages();
        } catch (RuntimeException failure) {
            // A cleanup failure must not change the result of a durable article write.
            LOGGER.log(Level.WARNING, "Could not invalidate public article pages", failure);
        }
    }

    private DistributedLock getWriteLock(Integer logId) {
        // Existing articles share a lock across accounts; creation shares the max-id allocation
        // lock.
        return locks.create("write_article_" + (logId == null ? "create" : logId));
    }

    Lock lockForWrite(Integer logId) {
        return lockForWrite(logId, null);
    }

    private Lock lockForWrite(Integer logId, PublicationRepository.Receipt receipt) {
        DistributedLock lock = getWriteLock(logId);
        try {
            String reference =
                    logId == null || receipt == null ? null : receipt.lockReference(logId);
            if (!lock.tryLock(20, TimeUnit.SECONDS, () -> false, reference)) {
                throw new ResourceLockedException();
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new UnknownException(e);
        }
        return lock;
    }

    // Re-read and recompute inside the same lock as editor saves. Never apply a scanned snapshot.
    int replaceResourceReferences(
            AccountAccess actor,
            Integer logId,
            String from,
            String to,
            boolean prefix,
            ArticleResourceReferences references)
            throws SQLException {
        Lock lock = lockForWrite(logId);
        try {
            AccountAccess access = identities.revalidate(actor);
            permissionService.require(access, AccountAction.FILE_MANAGE);
            Log row = permissionService.article(access, logId, false);
            if (EncryptedArticle.isEncrypted(row)) return 0;
            var changes = references.replace(row, from, to, prefix);
            if (changes.isEmpty()) return 0;
            int changedFields = changes.size();
            commitUpdate(
                    row,
                    Math.toIntExact(row.getVersion()),
                    actor.getUserId(),
                    null,
                    null,
                    current -> {
                        changes.applyTo(current);
                        if (changes.getContent() != null) {
                            current.setPlainContent(
                                    ParseUtil.getPlainSearchText(current.getContent()));
                        }
                    });
            return changedFields;
        } finally {
            lock.unlock();
        }
    }

    private Log commitUpdate(
            Log row,
            Integer expectedVersion,
            Integer userId,
            UpdateArticleRequest draft,
            PublicationRepository.Receipt receipt,
            Consumer<Log> apply)
            throws SQLException {
        Long dbVersion = row.getVersion();
        if (expectedVersion == null
                || dbVersion.longValue() != expectedVersion
                || expectedVersion < 0
                || expectedVersion == Integer.MAX_VALUE) {
            throw new UpdateArticleExpireException();
        }
        try {
            return articleVersionService.write(
                    write -> {
                        // JDBC entities must be tracked by the transaction that updates them.
                        Log current =
                                write.transactional()
                                        ? write.articles()
                                                .findById(row.getId())
                                                .orElseThrow(UpdateArticleExpireException::new)
                                        : row;
                        if (!Objects.equals(current.getVersion(), dbVersion)
                                || !Objects.equals(current.getUserId(), row.getUserId()))
                            throw new UpdateArticleExpireException();
                        var revision = articleVersionService.beforeUpdate(current);
                        boolean wasPublic = AccountPermissionService.isPublic(current);
                        apply.accept(current);
                        if (wasPublic && !AccountPermissionService.isPublic(current))
                            write.prepareWithdrawal(current, this::invalidatePublicPages);
                        if (!write.transactional()) {
                            current =
                                    articleVersionService.publishWebApi(
                                            write, revision, current, userId, draft);
                        } else if (write.articles().update(current)) {
                            articleVersionService.recordReversePatch(
                                    write, revision, current, userId);
                        }
                        if (draft != null) consumeDraft(write, draft, userId);
                        if (receipt != null)
                            write.recordPublication(
                                    receipt,
                                    Math.toIntExact(current.getId()),
                                    Math.toIntExact(current.getVersion()));
                        return current;
                    });
        } catch (OptimisticLockException conflict) {
            throw new UpdateArticleExpireException();
        }
    }

    private void consumeDraft(
            LogVersionRepository.Write write, UpdateArticleRequest draft, int userId)
            throws SQLException {
        try {
            boolean removed =
                    write.drafts()
                            .discard(
                                    draft.getLogId(),
                                    userId,
                                    draft.getDraftId(),
                                    draft.getDraftVersion());
            if (!removed && write.transactional()) throw new UpdateArticleExpireException();
        } catch (SQLException failure) {
            if (write.transactional()) throw failure;
            // WebAPI already committed the publication. Do not invite a second publish.
            LOGGER.log(
                    Level.WARNING,
                    "Could not clear the published draft for article " + draft.getLogId(),
                    failure);
        }
    }

    public CreateOrUpdateArticleResponse create(
            AccountAccess actor, CreateArticleRequest createArticleRequest) throws SQLException {
        return create(actor, createArticleRequest, null);
    }

    CreateOrUpdateArticleResponse create(
            AccountAccess actor, CreateArticleRequest createArticleRequest, String runId)
            throws SQLException {
        return save(actor, createArticleRequest, runId, null);
    }

    public CreateOrUpdateArticleResponse update(
            AccountAccess actor, UpdateArticleRequest updateArticleRequest) throws SQLException {
        return save(actor, updateArticleRequest, null, null);
    }

    PublicationRepository publications() {
        return logProvider.get().publications();
    }

    CreateOrUpdateArticleResponse restore(
            AccountAccess actor, UpdateArticleRequest update, boolean automatic)
            throws SQLException {
        return save(actor, update, null, null, automatic);
    }

    CreateOrUpdateArticleResponse save(
            AccountAccess actor,
            CreateArticleRequest createArticleRequest,
            String runId,
            PublicationRepository.Receipt receipt)
            throws SQLException {
        return save(actor, createArticleRequest, runId, receipt, null);
    }

    private CreateOrUpdateArticleResponse save(
            AccountAccess actor,
            CreateArticleRequest createArticleRequest,
            String runId,
            PublicationRepository.Receipt receipt,
            Boolean restoredDigestMode)
            throws SQLException {
        if (Objects.isNull(createArticleRequest)
                || StringUtils.isEmpty(createArticleRequest.getTitle())) {
            throw new ArticleMissingTitleException();
        }
        if (Objects.isNull(createArticleRequest.getTypeId())
                || createArticleRequest.getTypeId() < 1) {
            throw new ArticleMissingTypeException();
        }
        createArticleRequest.validateArrangePlugin();
        Integer logId =
                (createArticleRequest instanceof UpdateArticleRequest
                        ? ((UpdateArticleRequest) createArticleRequest).getLogId()
                        : null);
        Lock lock = lockForWrite(logId, receipt);
        try {
            AccountAccess access = identities.revalidate(actor);
            permissionService.require(
                    access,
                    createArticleRequest instanceof UpdateArticleRequest
                            ? AccountAction.ARTICLE_UPDATE
                            : AccountAction.ARTICLE_CREATE);
            if ("contributor".equals(access.getRole()) && !createArticleRequest.isRubbish())
                throw new PermissionErrorException();
            if (!createArticleRequest.isRubbish()
                    && !createArticleRequest.isPrivacy()
                    && !access.canPublish()) throw new PermissionErrorException();
            String conversationId =
                    createArticleRequest instanceof UpdateArticleRequest
                            ? null
                            : createArticleRequest.getConversationId();
            if (conversationId != null) {
                if (EncryptedArticle.requested(createArticleRequest))
                    throw new PermissionErrorException();
                ArticleConversationBindings provider =
                        Objects.requireNonNullElse(
                                conversations.get(), ArticleConversationBindings.NONE);
                try (var binding =
                        provider.prepareDraftConversationBinding(access, conversationId, runId)) {
                    var saved =
                            persistArticle(
                                    access, createArticleRequest, null, false, receipt, null);
                    binding.bind(saved.getLogId());
                    return saved;
                }
            }
            Log row = null;
            if (createArticleRequest instanceof UpdateArticleRequest) {
                row =
                        permissionService.article(
                                access,
                                ((UpdateArticleRequest) createArticleRequest).getLogId(),
                                false);
                if ("contributor".equals(access.getRole())
                        && !Boolean.TRUE.equals(row.getRubbish()))
                    throw new PermissionErrorException();
                if (AccountPermissionService.isPublic(row) && !access.canPublish())
                    throw new PermissionErrorException();
            }
            EncryptedArticle.validate(createArticleRequest, row);
            Log trackedRow = row;
            boolean clearsPublicState =
                    AccountPermissionService.isPublic(row)
                            && (createArticleRequest.isPrivacy()
                                    || createArticleRequest.isRubbish());
            if (clearsPublicState) {
                return articlePinningService.withOrderLock(
                        () ->
                                persistArticle(
                                        actor,
                                        createArticleRequest,
                                        trackedRow,
                                        true,
                                        receipt,
                                        restoredDigestMode));
            }
            return persistArticle(
                    actor, createArticleRequest, trackedRow, false, receipt, restoredDigestMode);
        } finally {
            lock.unlock();
        }
    }

    String storedEditorType(AccountAccess actor, int id) throws SQLException {
        return permissionService.article(actor, id, false).getEditorType();
    }

    public boolean delete(AccountAccess actor, Long logId) throws SQLException {
        boolean deleted;
        Lock lock = lockForWrite(Math.toIntExact(logId));
        try {
            AccountAccess access = identities.revalidate(actor);
            permissionService.require(access, AccountAction.ARTICLE_DELETE);
            Log row = permissionService.article(access, logId, false);
            deleted =
                    articlePinningService.withOrderLock(
                            () -> {
                                articleVersionService.write(
                                        write -> {
                                            Log article =
                                                    write.articles()
                                                            .findById(logId)
                                                            .orElseThrow(
                                                                    UpdateArticleExpireException
                                                                            ::new);
                                            if (!Objects.equals(
                                                            article.getVersion(), row.getVersion())
                                                    || !Objects.equals(
                                                            article.getUserId(), row.getUserId()))
                                                throw new UpdateArticleExpireException();
                                            if (AccountPermissionService.isPublic(article))
                                                write.prepareWithdrawal(
                                                        article, this::invalidatePublicPages);
                                            if (!write.deleteArticle(article))
                                                throw new UpdateArticleExpireException();
                                            write.drafts()
                                                    .removeForDeletedArticle(
                                                            Math.toIntExact(logId));
                                            write.publications().removeArticle(logId);
                                            return null;
                                        });
                                this.articlePinningService.normalizeOrderLocked();
                                return true;
                            });
        } finally {
            lock.unlock();
        }
        if (deleted) {
            try {
                Objects.requireNonNullElse(conversations.get(), ArticleConversationBindings.NONE)
                        .articleDeleted(logId);
            } catch (RuntimeException error) {
                LOGGER.log(
                        Level.FINE,
                        "Remove article conversations failed, articleId=" + logId,
                        error);
            }
        }
        return deleted;
    }

    private ArticleDraftRepository checkDraftForPublication(
            AccountAccess actor, UpdateArticleRequest request, Log live) throws SQLException {
        if (request.getDraftId() == null && request.getDraftVersion() == null) return null;
        if (!AccountPermissionService.isPublic(live)
                || request.isRubbish()
                || request.isPrivacy()) {
            throw new UpdateArticleExpireException();
        }
        var drafts = logProvider.get().drafts();
        var draft =
                drafts.find(request.getLogId(), actor.getUserId())
                        .orElseThrow(UpdateArticleExpireException::new);
        if (!Objects.equals(draft.getId(), request.getDraftId())
                || !Objects.equals(draft.getVersion(), request.getDraftVersion())
                || !Objects.equals(draft.getBaseVersion(), request.getVersion())) {
            throw new UpdateArticleExpireException();
        }
        return drafts;
    }

    private CreateOrUpdateArticleResponse persistArticle(
            AccountAccess actor,
            CreateArticleRequest request,
            Log row,
            boolean normalizePinning,
            PublicationRepository.Receipt receipt,
            Boolean restoredDigestMode)
            throws SQLException {
        boolean wasPublic = AccountPermissionService.isPublic(row);
        boolean encrypted = EncryptedArticle.requested(request);
        ArticleDigest digest =
                encrypted
                        ? new ArticleDigest("", false)
                        : prepareDigest(actor, request, row, restoredDigestMode);
        if (row != null) {
            UpdateArticleRequest update = (UpdateArticleRequest) request;
            var drafts = checkDraftForPublication(actor, update, row);
            if (encrypted && !EncryptedArticle.isEncrypted(row)) {
                row =
                        convertToEncrypted(
                                row,
                                update,
                                current ->
                                        applyRequest(current, request, normalizePinning, digest));
            } else {
                row =
                        commitUpdate(
                                row,
                                update.getVersion(),
                                actor.getUserId(),
                                drafts == null ? null : update,
                                receipt,
                                current ->
                                        applyRequest(current, request, normalizePinning, digest));
            }
            if (normalizePinning) articlePinningService.normalizeOrderLocked();
        } else {
            row = new Log();
            row.setId(logProvider.get().findMaxId() + 1);
            row.setReleaseTime(new Timestamp(System.currentTimeMillis()));
            row.setUserId(actor.getUserId());
            applyRequest(row, request, true, digest);
            if (receipt == null) {
                logProvider.get().insert(row);
            } else {
                Log created = row;
                articleVersionService.write(
                        write -> {
                            write.articles().insert(created);
                            write.recordPublication(
                                    receipt,
                                    Math.toIntExact(created.getId()),
                                    Math.toIntExact(created.getVersion()));
                            return null;
                        });
            }
        }
        CreateOrUpdateArticleResponse response = new CreateOrUpdateArticleResponse();
        response.setLogId(row.getId());
        response.setVersion(Math.toIntExact(row.getVersion()));
        response.setPrivacy(request.isPrivacy());
        response.setRubbish(request.isRubbish());
        response.setPublicCacheRefreshRequired(wasPublic || AccountPermissionService.isPublic(row));
        return response;
    }

    /** First encryption starts a new history root; never record a reverse patch of plaintext. */
    private Log convertToEncrypted(Log previous, UpdateArticleRequest request, Consumer<Log> apply)
            throws SQLException {
        if (request.getVersion() == null
                || previous.getVersion().longValue() != request.getVersion()
                || request.getVersion() < 0
                || request.getVersion() == Integer.MAX_VALUE)
            throw new UpdateArticleExpireException();
        return articleVersionService.write(
                write -> {
                    Log row =
                            write.articles()
                                    .findById(previous.getId())
                                    .orElseThrow(UpdateArticleExpireException::new);
                    if (!Objects.equals(previous.getVersion(), row.getVersion())
                            || !Objects.equals(previous.getUserId(), row.getUserId())
                            || EncryptedArticle.isEncrypted(row))
                        throw new UpdateArticleExpireException();
                    boolean publicArticle = AccountPermissionService.isPublic(row);
                    var before = articleVersionService.beforeUpdate(row);
                    apply.accept(row);
                    if (publicArticle) write.prepareWithdrawal(row, this::invalidatePublicPages);
                    return articleVersionService.convertEncrypted(write, before, row);
                });
    }

    private ArticleDigest prepareDigest(
            AccountAccess actor,
            CreateArticleRequest request,
            Log previous,
            Boolean restoredDigestMode)
            throws SQLException {
        String digest =
                Jsoup.clean(
                        ObjectHelpers.requireNonNullElse(
                                request.getDigest(),
                                previous == null ? "" : Objects.toString(previous.getDigest(), "")),
                        Safelist.basicWithImages());
        if (restoredDigestMode != null) return new ArticleDigest(digest, restoredDigestMode);
        boolean automatic =
                StringUtils.isEmpty(digest)
                        || (previous != null
                                && ArticleDigest.isAutomatic(previous)
                                && digest.equals(
                                        Jsoup.clean(
                                                Objects.toString(previous.getDigest(), ""),
                                                Safelist.basicWithImages())));
        if (automatic && !request.isRubbish()) {
            long autoSize = userPreferenceService.effective(actor).editor.autoDigestLength;
            if (autoSize < 0) digest = request.getContent();
            else if (autoSize == 0) digest = "";
            else digest = ParseUtil.autoDigest(request.getContent(), (int) autoSize);
        }
        return new ArticleDigest(digest, automatic);
    }

    private void applyRequest(
            Log row, CreateArticleRequest request, boolean normalizePinning, ArticleDigest digest) {
        row.setContent(request.getContent());
        // Null/omitted values preserve arrangements selected by older clients.
        if (request.getArrange_plugin() != null) row.setArrangePlugin(request.getArrange_plugin());
        row.setTitle(Jsoup.clean(request.getTitle(), Safelist.basic()));
        row.setKeywords(
                StringUtils.isNotEmpty(request.getKeywords())
                        ? Jsoup.clean(request.getKeywords(), Safelist.basic())
                        : null);
        row.setMarkdown(request.getMarkdown());
        row.setTypeId(Math.toIntExact(request.getTypeId()));
        row.setCanComment(request.isCanComment());
        row.setRecommended(request.isRecommended());
        row.setPrivacy(request.isPrivacy());
        row.setRubbish(request.isRubbish());
        if (normalizePinning && (request.isPrivacy() || request.isRubbish())) row.setSticky(0);
        row.setThumbnail(StringUtils.isEmpty(request.getThumbnail()) ? "" : request.getThumbnail());
        digest.applyTo(row);
        if (EncryptedArticle.requested(request)) {
            EncryptedArticle.apply(row, request.getEncryption());
        } else {
            row.setPlainContent(ParseUtil.getPlainSearchText(row.getContent()));
        }
        row.setEditorType(request.getEditorType());
        String alias =
                StringUtils.isEmpty(request.getAlias())
                        ? Long.toString(row.getId())
                        : request.getAlias();
        row.setAlias(
                Jsoup.clean(alias.trim().replace(" ", "-").replace(".", "-"), Safelist.basic()));
    }
}

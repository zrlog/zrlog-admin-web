package com.zrlog.admin.business.service;

import com.zrlog.admin.business.exception.AdminErrorCode;
import com.zrlog.admin.business.exception.EncryptedArticleException;
import com.zrlog.admin.business.rest.request.UpdateArticleRequest;
import com.zrlog.common.CacheService;
import com.zrlog.common.exception.ArgsException;
import com.zrlog.data.dto.ArticleDetailDTO;
import com.zrlog.data.repository.UserRepository;
import com.zrlog.data.security.AccountAccess;
import com.zrlog.data.security.AccountAction;
import com.zrlog.model.Log;
import jakarta.inject.Inject;
import java.sql.SQLException;
import java.util.List;
import java.util.Objects;

public final class ArticlePreviewService {
    private final AccountIdentityService identities;
    private final AccountPermissionService permissions;
    private final ArticlePublishingService publishing;
    private final UserRepository users;
    private final CacheService cache;

    @Inject
    public ArticlePreviewService(
            AccountIdentityService identities,
            AccountPermissionService permissions,
            ArticlePublishingService publishing,
            UserRepository users,
            CacheService cache) {
        this.identities = identities;
        this.permissions = permissions;
        this.publishing = publishing;
        this.users = users;
        this.cache = cache;
    }

    public ArticleDetailDTO snapshot(AccountAccess actor, UpdateArticleRequest body)
            throws SQLException {
        var current = identities.revalidate(actor);
        permissions.require(current, AccountAction.ARTICLE_READ);
        int id = Objects.requireNonNullElse(body.getLogId(), 0);
        if (id < 0) throw new ArgsException("logId");
        permissions.require(
                current, id == 0 ? AccountAction.ARTICLE_CREATE : AccountAction.ARTICLE_UPDATE);
        Log row = id == 0 ? null : permissions.article(current, id, false);
        if (EncryptedArticle.isEncrypted(row) || EncryptedArticle.requested(body))
            throw new EncryptedArticleException(AdminErrorCode.ARTICLE_ENCRYPTED_PREVIEW);
        if (AccountPermissionService.isPublic(row))
            permissions.require(current, AccountAction.ARTICLE_PUBLISH);
        body.doValid();
        var category =
                cache.getArticleTypes().stream()
                        .filter(type -> body.getTypeId().equals(type.getId()))
                        .findFirst()
                        .orElseThrow(() -> new ArgsException("typeId"));
        var author = users.findBasicById(row == null ? current.getUserId() : row.getUserId());
        if (author == null) throw new ArgsException("userId");
        publishing.prepareRequest(body);
        var log = new ArticleDetailDTO();
        log.setLogId((long) id);
        log.setVersion(row == null ? 0L : row.getVersion());
        log.setAlias(
                body.getAlias() == null || body.getAlias().isBlank()
                        ? String.valueOf(id)
                        : body.getAlias());
        log.setTitle(Objects.toString(body.getTitle(), ""));
        log.setContent(body.getContent());
        log.setMarkdown(body.getMarkdown());
        log.setKeywords(body.getKeywords());
        log.setThumbnail(body.getThumbnail());
        log.setDigest(body.getDigest());
        log.setTypeId(category.getId());
        log.setTypeAlias(category.getAlias());
        log.setTypeName(category.getTypeName());
        log.setUserId(author.getUserId().longValue());
        log.setUserName(author.getUserName());
        log.setHeader(author.getHeader());
        var dates = new java.text.SimpleDateFormat("yyyy-MM-dd HH:mm:ss");
        String now = dates.format(new java.util.Date());
        log.setReleaseTime(
                row == null || row.getReleaseTime() == null
                        ? now
                        : dates.format(row.getReleaseTime()));
        log.setLastUpdateDate(now);
        log.setClick(row == null || row.getClick() == null ? 0L : row.getClick().longValue());
        log.setRubbish(false);
        log.setPrivacy(body.isPrivacy());
        log.setRecommended(body.isRecommended());
        log.setHot(false);
        log.setCanComment(false);
        log.setCommentSize(0L);
        log.setComments(List.of());
        return log;
    }
}

package com.zrlog.admin.business.ai.service;

import com.google.gson.JsonObject;
import com.zrlog.admin.business.ai.model.AIChatModels.ChatRequest;
import com.zrlog.admin.business.ai.model.AIChatModels.ResolvedReference;
import com.zrlog.admin.business.exception.PermissionErrorException;
import com.zrlog.admin.business.knowledge.ContentToolFactory;
import com.zrlog.admin.business.knowledge.KnowledgeModels.ArticleResult;
import com.zrlog.admin.business.knowledge.KnowledgeModels.SearchResult;
import com.zrlog.admin.business.knowledge.KnowledgeService;
import com.zrlog.admin.business.rest.base.UserPreferences;
import com.zrlog.admin.business.service.AccountIdentityService;
import com.zrlog.admin.business.service.UserPreferenceService;
import com.zrlog.common.exception.ArgsException;
import com.zrlog.data.security.AccountAccess;
import com.zrlog.data.security.AccountAction;
import com.zrlog.util.I18nUtil;
import jakarta.inject.Inject;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * Explicit references use the same account and preference boundary as assistant knowledge tools.
 */
public final class AIReferenceService {
    private final UserPreferenceService userPreferenceService;

    private final AccountIdentityService identities;

    private final ContentToolFactory tools;

    @Inject
    public AIReferenceService(
            ContentToolFactory tools,
            AccountIdentityService identities,
            UserPreferenceService userPreferenceService) {
        this.userPreferenceService = userPreferenceService;

        this.identities = identities;
        this.tools = tools;
    }

    private KnowledgeService knowledge(AccountAccess actor, UserPreferences.Assistant settings) {
        if (!AccountAction.ARTICLE_ASSIST.allowed(identities.revalidate(actor))
                || "off".equals(settings.knowledgeScope)) throw new PermissionErrorException();
        return Objects.requireNonNull(tools, "Content tools are required for article references")
                .knowledge(actor, AIChatAccessPolicy.scopes(settings), I18nUtil.getCurrentLocale());
    }

    public SearchResult search(AccountAccess actor, String query) throws SQLException {
        return references(actor, query, null);
    }

    public SearchResult references(AccountAccess actor, String query, Integer linkTarget)
            throws SQLException {
        return references(actor, query, linkTarget, false);
    }

    public SearchResult references(
            AccountAccess actor, String query, Integer linkTarget, boolean style)
            throws SQLException {
        return references(actor, query, linkTarget, style, null);
    }

    public SearchResult references(
            AccountAccess actor, String query, Integer linkTarget, boolean style, Integer beforeId)
            throws SQLException {
        if (query == null || query.length() > 200) throw new ArgsException();
        if (beforeId != null && (style || !Integer.valueOf(0).equals(linkTarget) || beforeId < 0))
            throw new ArgsException();
        identities.revalidate(actor);
        if (!AccountAction.ARTICLE_ASSIST.allowed(actor)) throw new PermissionErrorException();
        UserPreferences.Assistant settings = this.userPreferenceService.assistant(actor);
        if ("off".equals(settings.knowledgeScope) || !AccountAction.ARTICLE_READ.allowed(actor))
            return new SearchResult();
        if (linkTarget != null) {
            var content = knowledge(actor, settings);
            if (beforeId != null) return content.linkPage(beforeId);
            return style ? content.styleSamples(linkTarget) : content.linkCandidates(linkTarget);
        }
        JsonObject arguments = new JsonObject();
        arguments.addProperty("query", query);
        arguments.addProperty("limit", 8);
        return (SearchResult) knowledge(actor, settings).call("search_articles", arguments);
    }

    public List<ResolvedReference> resolve(
            AccountAccess actor, ChatRequest input, UserPreferences.Assistant settings)
            throws SQLException {
        identities.revalidate(actor);
        if (!AccountAction.ARTICLE_ASSIST.allowed(actor)) throw new PermissionErrorException();
        List<ResolvedReference> result = new ArrayList<>();
        for (var reference : input.references) {
            ResolvedReference resolved = new ResolvedReference();
            resolved.type = reference.type;
            if ("article".equals(reference.type)) {
                JsonObject arguments = new JsonObject();
                arguments.addProperty("id", reference.articleId);
                arguments.addProperty("length", 4000);
                resolved.article =
                        (ArticleResult) knowledge(actor, settings).call("read_article", arguments);
            } else {
                resolved.fileIndex = reference.fileIndex;
                resolved.fileName = input.files.get(reference.fileIndex).name;
            }
            result.add(resolved);
        }
        return result;
    }
}

package com.zrlog.admin.business.ai.service;

import com.google.gson.JsonObject;
import com.hibegin.http.server.util.PathUtil;
import com.zrlog.admin.business.automation.AutomationModels;
import com.zrlog.admin.business.automation.ScheduledTaskProvider;
import com.zrlog.admin.business.automation.TaskExecutionContext;
import com.zrlog.admin.business.exception.PermissionErrorException;
import com.zrlog.admin.business.knowledge.ContentToolFactory;
import com.zrlog.admin.business.knowledge.KnowledgeMessages;
import com.zrlog.admin.business.service.AccountIdentityService;
import com.zrlog.admin.business.service.UserPreferenceService;
import com.zrlog.admin.util.BackendServerUrl;
import com.zrlog.data.security.AccountAccess;
import com.zrlog.data.security.AccountAction;
import jakarta.inject.Inject;
import java.net.URI;
import java.time.LocalDate;
import java.util.*;

public final class ArticleInspectionProvider implements ScheduledTaskProvider {
    static final String TYPE = "assistant.inspection";
    private static final String PREFIX = "admin.assistant.inspection.";
    private static final int LIMIT = 50;
    private static final List<AccountAction> ACTIONS =
            List.of(
                    AccountAction.SESSION,
                    AccountAction.ARTICLE_READ,
                    AccountAction.ARTICLE_ASSIST);
    private final AIConfigService configuration;
    private final ContentToolFactory content;
    private final AccountIdentityService identities;
    private final UserPreferenceService preferences;
    private final BackendServerUrl backend;

    @Inject
    public ArticleInspectionProvider(
            AIConfigService configuration,
            ContentToolFactory content,
            AccountIdentityService identities,
            UserPreferenceService preferences,
            BackendServerUrl backend) {
        this.configuration = configuration;
        this.content = content;
        this.identities = identities;
        this.preferences = preferences;
        this.backend = backend;
    }

    @Override
    public List<String> types() {
        return List.of(TYPE);
    }

    @Override
    public List<AutomationModels.Definition> systemDefinitions() {
        return List.of();
    }

    @Override
    public String instanceKey(String type, JsonObject parameters) {
        return "weekly";
    }

    @Override
    public List<AutomationModels.Definition> definitions() {
        var definition = new AutomationModels.Definition();
        definition.type = TYPE;
        definition.category = "personal";
        definition.titleKey = PREFIX + "title";
        definition.descriptionKey = PREFIX + "description";
        definition.available = Boolean.TRUE.equals(configuration.ai().getAi_enabled());
        if (!definition.available) definition.unavailableReasonKey = PREFIX + "disabled";
        for (var action : ACTIONS) definition.requiredActions.add(action.getId());
        var ignore = new AutomationModels.Field();
        ignore.name = "ignore";
        ignore.type = "textarea";
        ignore.labelKey = PREFIX + "ignore";
        definition.fields = List.of(ignore);
        definition.defaultSchedule = new AutomationModels.Schedule();
        definition.defaultSchedule.kind = "weekly";
        definition.defaultSchedule.weekdays = List.of(1);
        definition.defaultSchedule.time = "09:00";
        return List.of(definition);
    }

    private AccountAccess authorize(AccountAccess actor) {
        var current = identities.revalidate(actor);
        for (var action : ACTIONS)
            if (!action.allowed(current)) throw new PermissionErrorException();
        if (!Boolean.TRUE.equals(configuration.ai().getAi_enabled())
                || "off".equals(preferences.assistant(current).knowledgeScope))
            throw new PermissionErrorException();
        return current;
    }

    private static Set<String> exclusions(String type, JsonObject parameters) {
        if (!TYPE.equals(type) || !Set.of("ignore").containsAll(parameters.keySet()))
            throw new IllegalArgumentException("automation.invalidParameters");
        var field = parameters.get("ignore");
        var codes = new LinkedHashSet<String>();
        if (field == null || field.isJsonNull()) return codes;
        if (!field.isJsonPrimitive()
                || !field.getAsJsonPrimitive().isString()
                || field.getAsString().length() > 2000)
            throw new IllegalArgumentException("automation.invalidParameters");
        for (String code : field.getAsString().split("[,，\\s]+")) {
            if (code.isBlank()) continue;
            if (!code.matches(
                    "[1-9][0-9]{0,18}\\.(title|digest|image|imageFile|coverFile|alt|link|anchor|heading)"))
                throw new IllegalArgumentException("automation.invalidParameters");
            codes.add(code);
        }
        return codes;
    }

    @Override
    public JsonObject prepare(String type, JsonObject parameters, AccountAccess actor) {
        authorize(actor);
        var result = new JsonObject();
        result.addProperty("ignore", String.join(", ", exclusions(type, parameters)));
        return result;
    }

    @Override
    public AutomationModels.Result execute(
            String type, JsonObject parameters, TaskExecutionContext context) throws Exception {
        context.checkActive();
        var owner = authorize(context.actor());
        var excluded = exclusions(type, parameters);
        var language = preferences.effective(owner).language;
        var messages = new KnowledgeMessages(language);
        var start = LocalDate.now().minusDays(6);
        var knowledge = content.knowledge(owner, Set.of("articles:read"), language);
        var articles = knowledge.recentPublicArticles(start, LIMIT + 1);
        var result = AutomationModels.Result.success(PREFIX + "completed");
        int checked = 0;
        int ignored = 0;
        var site = URI.create(backend.configured());
        var attachments = PathUtil.getStaticFile("/attached").toPath();
        for (int i = 0; i < Math.min(LIMIT, articles.size()); i++) {
            if (i % 10 == 0) context.checkActive();
            var article = knowledge.inspectionArticle(articles.get(i), start);
            if (article == null) continue;
            checked++;
            var details = new StringJoiner("\n");
            for (var issue : ArticleInspection.inspect(article, site, attachments).entrySet()) {
                String code = article.getLogId() + "." + issue.getKey();
                if (excluded.contains(code)) {
                    ignored++;
                    continue;
                }
                String reason =
                        messages.get(PREFIX + "issue." + issue.getKey())
                                .replace("{n}", issue.getValue().toString());
                details.add(issue.getKey().equals("partial") ? reason : reason + " (" + code + ")");
            }
            if (details.length() == 0) continue;
            var item = new AutomationModels.ChildResult();
            item.id = article.getLogId().toString();
            item.name = "#" + item.id;
            item.status = "success";
            item.text = details.toString();
            item.actionLabelKey = PREFIX + "open";
            item.actionPath = "/article-edit?id=" + item.id;
            result.children.add(item);
        }
        context.checkActive();
        authorize(owner);
        result.text =
                messages.get(PREFIX + "summary")
                        .replace("{start}", start.toString())
                        .replace("{end}", start.plusDays(6).toString())
                        .replace("{count}", String.valueOf(checked))
                        .replace("{issues}", String.valueOf(result.children.size()))
                        .replace("{ignored}", String.valueOf(ignored));
        if (articles.size() > LIMIT) result.text += "\n" + messages.get(PREFIX + "limited");
        result.notifyOwner = true;
        return result;
    }
}

package com.zrlog.admin.business.knowledge;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.zrlog.admin.business.exception.PermissionErrorException;
import com.zrlog.admin.business.knowledge.KnowledgeModels.*;
import com.zrlog.data.dto.ArticleBasicDTO;
import com.zrlog.data.repository.LogRepository;
import com.zrlog.data.security.AccountAccess;
import com.zrlog.data.security.ArticleAccess;
import dagger.assisted.Assisted;
import dagger.assisted.AssistedFactory;
import dagger.assisted.AssistedInject;
import jakarta.inject.Named;
import java.sql.SQLException;
import java.util.*;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;
import org.jsoup.Jsoup;

/** The one read boundary used by the internal assistant and remote MCP transport. */
public final class KnowledgeService implements ToolProvider {
    private final jakarta.inject.Provider<LogRepository> logProvider;

    private final Supplier<AccountAccess> actor;
    private final Set<String> scopes;
    private final Supplier<String> siteUrl;
    private final BooleanSupplier staticHtml;
    private final KnowledgeMessages messages;

    public KnowledgeService(
            Supplier<AccountAccess> actor,
            Set<String> scopes,
            Supplier<String> siteUrl,
            BooleanSupplier staticHtml,
            jakarta.inject.Provider<LogRepository> logProvider) {
        this(actor, scopes, siteUrl, staticHtml, "en_US", logProvider);
    }

    @AssistedInject
    public KnowledgeService(
            @Assisted Supplier<AccountAccess> actor,
            @Assisted Set<String> scopes,
            @Named("backendUrl") Supplier<String> siteUrl,
            BooleanSupplier staticHtml,
            @Assisted String language,
            jakarta.inject.Provider<LogRepository> logProvider) {
        this.logProvider = logProvider;

        this.actor = actor;
        this.scopes = Set.copyOf(scopes);
        this.siteUrl = siteUrl;
        this.staticHtml = Objects.requireNonNull(staticHtml);
        this.messages = new KnowledgeMessages(language);
    }

    public static List<Tool> tools() {
        return tools("en_US");
    }

    public static List<Tool> tools(String language) {
        KnowledgeMessages messages = new KnowledgeMessages(language);
        return List.of(
                tool(
                        messages,
                        "search_articles",
                        "admin.knowledge.tools.searchArticles",
                        "{\"type\":\"object\",\"properties\":{\"query\":{\"type\":\"string\",\"maxLength\":200},\"updatedFrom\":{\"type\":\"string\",\"format\":\"date\"},\"updatedBefore\":{\"type\":\"string\",\"format\":\"date\"},\"offset\":{\"type\":\"integer\",\"minimum\":0,\"maximum\":1000},\"limit\":{\"type\":\"integer\",\"minimum\":1,\"maximum\":10}},\"additionalProperties\":false}"),
                tool(
                        messages,
                        "read_article",
                        "admin.knowledge.tools.readArticle",
                        "{\"type\":\"object\",\"properties\":{\"id\":{\"type\":\"integer\",\"minimum\":1},\"offset\":{\"type\":\"integer\",\"minimum\":0,\"maximum\":1000000},\"length\":{\"type\":\"integer\",\"minimum\":1,\"maximum\":12000}},\"required\":[\"id\"],\"additionalProperties\":false}"));
    }

    private static Tool tool(KnowledgeMessages messages, String name, String key, String schema) {
        Tool t = new Tool();
        t.name = name;
        t.description = messages.get(key + ".description");
        // annotations.title is supported by all three advertised MCP versions.
        t.annotations.title = messages.get(key + ".title");
        t.inputSchema = JsonParser.parseString(schema).getAsJsonObject();
        t.inputSchema
                .getAsJsonObject("properties")
                .entrySet()
                .forEach(
                        property ->
                                property.getValue()
                                        .getAsJsonObject()
                                        .addProperty(
                                                "description",
                                                messages.get(
                                                        key + ".parameters." + property.getKey())));
        return t;
    }

    @Override
    public List<Tool> definitions(String language) {
        return tools(language);
    }

    public Object call(String name, JsonObject arguments) throws SQLException {
        JsonObject args = arguments == null ? new JsonObject() : arguments;
        if ("search_articles".equals(name)) {
            keys(args, Set.of("query", "offset", "limit", "updatedFrom", "updatedBefore"));
            String query = "";
            if (args.has("query")) {
                if (!args.get("query").isJsonPrimitive()
                        || !args.getAsJsonPrimitive("query").isString()) throw invalid();
                query = args.get("query").getAsString().trim();
            }
            if (query.length() > 200) throw invalid();
            var start = date(args, "updatedFrom");
            var end = date(args, "updatedBefore");
            if (start != null && end != null && !start.isBefore(end)) throw invalid();
            return search(
                    query,
                    integer(args, "offset", 0, 0, 1000),
                    integer(args, "limit", 5, 1, 10),
                    start,
                    end);
        }
        if ("read_article".equals(name)) {
            keys(args, Set.of("id", "offset", "length"));
            return read(
                    integer(args, "id", -1, 1, Integer.MAX_VALUE),
                    integer(args, "offset", 0, 0, 1000000),
                    integer(args, "length", 8000, 1, 12000));
        }
        throw new IllegalArgumentException(messages.get("admin.knowledge.error.unknownTool"));
    }

    private void keys(JsonObject args, Set<String> allowed) {
        if (!allowed.containsAll(args.keySet())) throw invalid();
    }

    private int integer(JsonObject args, String key, int fallback, int min, int max) {
        try {
            int value = fallback;
            if (args.has(key)) {
                JsonElement e = args.get(key);
                if (!e.isJsonPrimitive() || !e.getAsJsonPrimitive().isNumber()) throw invalid();
                value = e.getAsBigDecimal().intValueExact();
            }
            if (value < min || value > max) throw invalid();
            return value;
        } catch (ArithmeticException | NumberFormatException e) {
            throw invalid();
        }
    }

    private IllegalArgumentException invalid() {
        return new IllegalArgumentException(messages.get("admin.knowledge.validation.arguments"));
    }

    private AccountAccess account() {
        AccountAccess account = actor.get();
        if (!account.isEnabled()
                || !account.scopes().contains("articles:read")
                || !scopes.contains("articles:read")) throw new PermissionErrorException();
        return account;
    }

    private String filter(AccountAccess account, List<Object> params) {
        StringBuilder sql =
                new StringBuilder(
                        " where 1=1"
                                + com.zrlog.admin.business.service.EncryptedArticle
                                        .NOT_ENCRYPTED_SQL);
        if (!account.managesAllArticles() || !scopes.contains("articles:all")) {
            sql.append(" and userId=?");
            params.add(account.getUserId());
        }
        if (!scopes.contains("articles:read_drafts")) {
            sql.append(" and rubbish=?");
            params.add(false);
        }
        if (!scopes.contains("articles:read_private")) {
            sql.append(" and privacy=?");
            params.add(false);
        } else if (!account.isAdministrator()) {
            sql.append(" and (privacy=? or userId=?)");
            params.add(false);
            params.add(account.getUserId());
        }
        return sql.toString();
    }

    /** Bounded read for personal reports. Never pass this content to a model or the task log. */
    public List<ArticleBasicDTO> recentPublicArticles(java.time.LocalDate start, int limit)
            throws SQLException {
        if (limit < 1 || limit > 51) throw invalid();
        var owner = account();
        return logProvider
                .get()
                .queryList(
                        "select logId,version,title,thumbnail,substring(digest,1,500) as digest,substring(content,1,32001) as content"
                                + " from log where userId=? and rubbish=? and privacy=? and last_update_date>=? and last_update_date<?"
                                + " order by last_update_date desc,logId desc limit ?",
                        ArticleBasicDTO.class,
                        owner.getUserId(),
                        false,
                        false,
                        start + " 00:00:00",
                        start.plusDays(7) + " 00:00:00",
                        limit);
    }

    /**
     * Expand only the current long article. Recheck ownership, visibility and the selected version
     * before reading beyond the initial window. A changed article is skipped.
     */
    public ArticleBasicDTO inspectionArticle(ArticleBasicDTO row, java.time.LocalDate start)
            throws SQLException {
        if (row.getContent() == null || row.getContent().length() <= 32000) return row;
        // Some SQL engines count UTF-16 units. Allow two units per code point plus a sentinel.
        return logProvider
                .get()
                .queryOne(
                        "select logId,version,title,thumbnail,substring(digest,1,500) as digest,substring(content,1,512001) as content"
                                + " from log where logId=? and userId=? and rubbish=? and privacy=?"
                                + " and coalesce(version,0)=? and last_update_date>=? and last_update_date<?",
                        ArticleBasicDTO.class,
                        row.getLogId(),
                        account().getUserId(),
                        false,
                        false,
                        Objects.requireNonNullElse(row.getVersion(), 0L),
                        start + " 00:00:00",
                        start.plusDays(7) + " 00:00:00");
    }

    /** Small public projection for matching a paragraph locally in the editor. */
    public SearchResult linkCandidates(int targetId) throws SQLException {
        return publicCandidates(targetId, false, null);
    }

    /** Page by immutable id so editing an article between requests cannot shift a boundary. */
    public SearchResult linkPage(int beforeId) throws SQLException {
        if (beforeId < 0) throw invalid();
        return publicCandidates(0, false, beforeId);
    }

    public SearchResult styleSamples(int targetId) throws SQLException {
        return publicCandidates(targetId, true, null);
    }

    private SearchResult publicCandidates(int targetId, boolean ownSamples, Integer beforeId)
            throws SQLException {
        if (targetId < 0) throw invalid();
        List<Object> params = new ArrayList<>();
        var reader = account();
        String where =
                filter(reader, params)
                        + " and rubbish=? and privacy=? and userId in (select userId from user)"
                        + " and typeId in (select typeId from type)";
        params.add(false);
        params.add(false);
        if (ownSamples) {
            where += " and userId=? and markdown is not null and markdown<>''";
            params.add(reader.getUserId());
        }
        boolean excerpt = ownSamples && targetId > 0;
        if (targetId != 0) {
            where += " and logId=?";
            params.add(targetId);
        }
        if (beforeId != null && beforeId > 0) {
            where += " and logId<?";
            params.add(beforeId);
        }
        List<ArticleBasicDTO> rows =
                logProvider
                        .get()
                        .queryList(
                                "select logId,title,alias,keywords,rubbish,privacy,last_update_date"
                                        + (ownSamples || beforeId != null
                                                ? ""
                                                : ",releaseTime,(select typeName from type where typeId=log.typeId) as typeName")
                                        + (excerpt
                                                ? ",substring(markdown,1,12000) as markdown"
                                                : "")
                                        + " from log"
                                        + where
                                        + (beforeId == null
                                                ? " order by last_update_date desc,logId desc limit 512"
                                                : " order by logId desc limit 513"),
                                ArticleBasicDTO.class,
                                params.toArray());
        SearchResult result = new SearchResult();
        for (var row : rows) {
            if (beforeId != null && result.articles.size() == 512) {
                result.nextBeforeId = result.articles.get(511).id;
                break;
            }
            SearchHit hit = new SearchHit();
            fillSource(hit, row);
            if (excerpt) hit.excerpt = row.getMarkdown();
            if (!ownSamples) hit.keywords = row.getKeywords();
            if (!ownSamples && beforeId == null) {
                hit.category = row.getTypeName();
                hit.publishedAt = row.getReleaseTime();
            }
            result.articles.add(hit);
        }
        return result;
    }

    private java.time.LocalDate date(JsonObject args, String key) {
        if (!args.has(key)) return null;
        var value = args.get(key);
        if (!value.isJsonPrimitive()
                || !value.getAsJsonPrimitive().isString()
                || value.getAsString().length() != 10) throw invalid();
        try {
            var parsed = java.time.LocalDate.parse(value.getAsString());
            if (parsed.getYear() < 1000) throw invalid();
            return parsed;
        } catch (java.time.format.DateTimeParseException e) {
            throw invalid();
        }
    }

    private SearchResult search(
            String query, int offset, int limit, java.time.LocalDate start, java.time.LocalDate end)
            throws SQLException {
        AccountAccess account = account();
        List<Object> params = new ArrayList<>();
        String where = filter(account, params);
        if (start != null) {
            where += " and last_update_date>=?";
            params.add(start + " 00:00:00");
        }
        if (end != null) {
            where += " and last_update_date<?";
            params.add(end + " 00:00:00");
        }
        if (!query.isEmpty()) {
            // Each whitespace-delimited term must match. Escape LIKE metacharacters literally on
            // all supported DBs.
            for (String term : query.split("\\s+", 8)) {
                where +=
                        " and (lower(title) like ? escape '!' or lower(digest) like ? escape '!' or lower(keywords) like ? escape '!' or lower(markdown) like ? escape '!' or lower(content) like ? escape '!')";
                String pattern =
                        "%"
                                + term.toLowerCase(Locale.ROOT)
                                        .replace("!", "!!")
                                        .replace("%", "!%")
                                        .replace("_", "!_")
                                + "%";
                for (int i = 0; i < 5; i++) params.add(pattern);
            }
        }
        params.add(limit + 1);
        params.add(offset);
        List<ArticleBasicDTO> rows =
                this.logProvider
                        .get()
                        .queryList(
                                "select logId,userId,title,alias,digest,rubbish,privacy,last_update_date from log"
                                        + where
                                        + " order by last_update_date desc,logId desc limit ? offset ?",
                                ArticleBasicDTO.class,
                                params.toArray());
        SearchResult result = new SearchResult();
        if (rows.size() > limit && offset + limit <= 1000) result.nextOffset = offset + limit;
        for (ArticleBasicDTO row : rows.subList(0, Math.min(rows.size(), limit))) {
            SearchHit hit = new SearchHit();
            fillSource(hit, row);
            String excerpt = Jsoup.parse(Objects.toString(row.getDigest(), "")).text();
            hit.excerpt = excerpt.substring(0, Math.min(400, excerpt.length()));
            result.articles.add(hit);
        }
        return result;
    }

    private ArticleResult read(int id, int offset, int length) throws SQLException {
        AccountAccess account = account();
        List<Object> params = new ArrayList<>();
        String where = filter(account, params);
        params.add(id);
        ArticleBasicDTO row =
                this.logProvider
                        .get()
                        .queryOne(
                                "select logId,userId,title,alias,rubbish,privacy,last_update_date,markdown,content from log"
                                        + where
                                        + " and logId=?",
                                ArticleBasicDTO.class,
                                params.toArray());
        if (row == null
                || !ArticleAccess.canRead(
                        account,
                        scopes,
                        ((Number) row.getUserId()).intValue(),
                        AccountAccess.truth(row.getRubbish()),
                        AccountAccess.truth(row.getPrivacy())))
            throw new IllegalArgumentException(
                    messages.get("admin.knowledge.error.articleUnavailable"));
        String content = Objects.toString(row.getMarkdown(), "");
        ArticleResult result = new ArticleResult();
        result.source = new Source();
        fillSource(result.source, row);
        result.format = content.isEmpty() ? "text" : "markdown";
        if (content.isEmpty()) content = Jsoup.parse(Objects.toString(row.getContent(), "")).text();
        if (offset > content.length()) throw invalid();
        if (offset > 0
                && offset < content.length()
                && Character.isLowSurrogate(content.charAt(offset))
                && Character.isHighSurrogate(content.charAt(offset - 1))) throw invalid();
        int end = Math.min(content.length(), offset + length);
        if (end < content.length()
                && Character.isHighSurrogate(content.charAt(end - 1))
                && Character.isLowSurrogate(content.charAt(end))) end++;
        result.offset = offset;
        result.content = content.substring(offset, end);
        if (end < content.length() && end <= 1000000) result.nextOffset = end;
        return result;
    }

    private void fillSource(Source source, ArticleBasicDTO row) {
        source.id = ((Number) row.getLogId()).longValue();
        source.title = Objects.toString(row.getTitle(), "");
        source.draft = AccountAccess.truth(row.getRubbish());
        source.privateArticle = AccountAccess.truth(row.getPrivacy());
        source.updatedAt = Objects.toString(row.getLast_update_date(), "");
        String alias = Objects.toString(row.getAlias(), "");
        String key =
                alias.isBlank()
                        ? Long.toString(source.id)
                        : java.net.URLEncoder.encode(alias, java.nio.charset.StandardCharsets.UTF_8)
                                .replace("+", "%20");
        source.url =
                siteUrl.get()
                        + (source.draft || source.privateArticle
                                ? "/admin/article-edit?previewMode=true&id=" + source.id
                                : "/" + key + (staticHtml.getAsBoolean() ? ".html" : ""));
    }

    @AssistedFactory
    public interface Factory {
        KnowledgeService create(Supplier<AccountAccess> actor, Set<String> scopes, String language);
    }
}

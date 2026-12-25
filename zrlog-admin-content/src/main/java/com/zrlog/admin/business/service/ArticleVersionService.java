package com.zrlog.admin.business.service;

import com.google.gson.Gson;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;
import com.google.gson.reflect.TypeToken;
import com.hibegin.common.dao.ResultValueConvertUtils;
import com.hibegin.common.util.BeanUtil;
import com.zrlog.admin.business.exception.UpdateArticleExpireException;
import com.zrlog.admin.business.rest.request.UpdateArticleRequest;
import com.zrlog.admin.business.rest.response.ArticleVersionCompareResponse;
import com.zrlog.admin.business.rest.response.ArticleVersionResponse;
import com.zrlog.admin.business.rest.response.LoadEditArticleResponse;
import com.zrlog.admin.data.repository.LogVersionRepository;
import com.zrlog.common.exception.ArgsException;
import com.zrlog.common.exception.NotFindDbEntryException;
import com.zrlog.data.dto.ArticleBasicDTO;
import com.zrlog.data.repository.LogRepository;
import com.zrlog.data.security.AccountAccess;
import com.zrlog.model.Log;
import com.zrlog.model.LogVersion;
import jakarta.inject.Inject;
import java.lang.reflect.Type;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.SQLException;
import java.util.*;
import java.util.stream.Collectors;

public class ArticleVersionService {
    private static final Gson GSON = new Gson();
    private static final int CHECKPOINT_INTERVAL = 32;
    private static final int MAX_CHECKPOINT_INTERVAL = 4 * CHECKPOINT_INTERVAL;
    private static final int LONG_BODY_CHARS = 32768;
    private static final String CHECKPOINT = "_snapshotSha256";
    private static final String PATCH_HASH = "_patchSha256";
    private static final String AUTO_DIGEST = "_autoDigest";
    private static final Type PATCH_TYPE = new TypeToken<Map<String, Object>>() {}.getType();
    private static final List<String> SNAPSHOT_FIELDS =
            List.of(
                    "title",
                    "content",
                    "markdown",
                    "digest",
                    "keywords",
                    "alias",
                    "thumbnail",
                    "arrange_plugin",
                    "typeId",
                    "canComment",
                    "recommended",
                    "privacy",
                    "rubbish",
                    "editorType");
    private final jakarta.inject.Provider<LogRepository> logProvider;
    private final jakarta.inject.Provider<LogVersionRepository> logVersionProvider;
    private final AccountPermissionService permissionService;

    @Inject
    public ArticleVersionService(
            AccountPermissionService permissionService,
            jakarta.inject.Provider<LogRepository> logProvider,
            jakarta.inject.Provider<LogVersionRepository> logVersionProvider) {
        this.logProvider = logProvider;
        this.logVersionProvider = logVersionProvider;

        this.permissionService = permissionService;
    }

    private static Map<String, Object> getSnapshotValueMap(LoadEditArticleResponse article) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("title", article.getTitle());
        map.put("content", article.getContent());
        map.put("markdown", article.getMarkdown());
        map.put("digest", article.getDigest());
        map.put("keywords", article.getKeywords());
        map.put("alias", article.getAlias());
        map.put("arrange_plugin", Objects.toString(article.getArrange_plugin(), ""));
        map.put("thumbnail", article.getThumbnail());
        map.put("typeId", article.getTypeId());
        map.put("canComment", article.isCanComment());
        map.put("recommended", article.isRecommended());
        map.put("privacy", article.isPrivacy());
        map.put("rubbish", article.isRubbish());
        map.put("editorType", article.getEditorType());
        return map;
    }

    private static Object getSnapshotValue(LoadEditArticleResponse article, String field) {
        return getSnapshotValueMap(article).get(field);
    }

    private static String applyTextReversePatch(String current, Map<String, Object> delta) {
        Integer prefixValue = toInteger(delta.get("prefixLength"));
        Integer suffixValue = toInteger(delta.get("suffixLength"));
        int prefix = Objects.requireNonNullElse(prefixValue, 0);
        int suffix = Objects.requireNonNullElse(suffixValue, 0);
        if (!(delta.get("oldMiddle") instanceof String)) throw new NotFindDbEntryException();
        String oldMiddle = (String) delta.get("oldMiddle");
        if (current == null) {
            current = "";
        }
        if (prefix < 0 || suffix < 0 || prefix > current.length() - suffix) {
            throw new NotFindDbEntryException();
        }
        String restored =
                current.substring(0, prefix)
                        + oldMiddle
                        + current.substring(current.length() - suffix);
        // Legacy patches can split a pair. Accept them only when both joins are intact.
        checkJoin(restored, prefix);
        checkJoin(restored, restored.length() - suffix);
        return restored;
    }

    private static void checkJoin(String value, int position) {
        boolean high = position > 0 && Character.isHighSurrogate(value.charAt(position - 1));
        boolean low = position < value.length() && Character.isLowSurrogate(value.charAt(position));
        if (high != low) throw new NotFindDbEntryException();
    }

    private static boolean splitsPair(String value, int position) {
        return position > 0
                && position < value.length()
                && Character.isSurrogatePair(value.charAt(position - 1), value.charAt(position));
    }

    private static int commonPrefixLength(String oldStr, String newStr) {
        int max = Math.min(oldStr.length(), newStr.length());
        int index = 0;
        while (index < max && oldStr.charAt(index) == newStr.charAt(index)) {
            index++;
        }
        return splitsPair(oldStr, index) || splitsPair(newStr, index) ? index - 1 : index;
    }

    private static int commonSuffixLength(String oldStr, String newStr, int prefixLength) {
        int max = Math.min(oldStr.length(), newStr.length()) - prefixLength;
        int index = 0;
        while (index < max
                && oldStr.charAt(oldStr.length() - 1 - index)
                        == newStr.charAt(newStr.length() - 1 - index)) {
            index++;
        }
        return splitsPair(oldStr, oldStr.length() - index)
                        || splitsPair(newStr, newStr.length() - index)
                ? index - 1
                : index;
    }

    private static Integer toInteger(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof Number) {
            var number = (Number) value;
            int result = number.intValue();
            if (number.doubleValue() != result) throw new NotFindDbEntryException();
            return result;
        }
        return Integer.parseInt(value.toString());
    }

    private static Boolean toBoolean(Object value) {
        if (value == null) return null;
        if (value instanceof Boolean) return (Boolean) value;
        if (value instanceof Number) {
            double number = ((Number) value).doubleValue();
            if (number == 0 || number == 1) return number == 1;
        }
        if ("true".equalsIgnoreCase(Objects.toString(value)) || "1".equals(value)) return true;
        if ("false".equalsIgnoreCase(Objects.toString(value)) || "0".equals(value)) return false;
        throw new NotFindDbEntryException();
    }

    private static String toStringValue(Object value) {
        return value == null ? null : value.toString();
    }

    /** Immutable document values used only to construct the persisted reverse patch. */
    static final class Revision {
        private final Long id;
        private final Long version;
        private final String title;
        private final Integer sticky;
        private final String plainContent;
        private final String extensions;
        private final boolean automaticDigest;
        private final Object[] values;

        private Revision(Log article) {
            id = article.getId();
            version = article.getVersion();
            title = article.getTitle();
            sticky = article.getSticky();
            plainContent = article.getPlainContent();
            extensions = article.getExtensions();
            automaticDigest = ArticleDigest.isAutomatic(article);
            values =
                    SNAPSHOT_FIELDS.stream()
                            .map(field -> getLogFieldValue(article, field))
                            .toArray();
        }
    }

    Revision beforeUpdate(Log article) {
        return new Revision(article);
    }

    public boolean releaseStoppedWriter(
            int articleId, String expected, com.zrlog.data.util.LockManager locks)
            throws SQLException {
        return logVersionProvider.get().releaseStoppedWriter(articleId, expected, locks);
    }

    <T> T write(LogVersionRepository.Change<T> change) throws SQLException {
        return logVersionProvider.get().write(change);
    }

    void recordReversePatch(
            LogVersionRepository.Write write, Revision before, Log article, Integer userId)
            throws SQLException {
        if (!Objects.equals(before.id, article.getId())
                || before.version == null
                || article.getVersion() != Math.addExact(before.version, 1)) {
            throw new IllegalArgumentException(
                    "History requires the confirmed next article version");
        }
        String patch =
                needsCheckpoint(write, before, article)
                        ? checkpoint(before)
                        : checkedPatch(
                                before.id, before.version, buildReversePatch(before, article));
        // Even a metadata-only update needs a link to its predecessor.
        write.history()
                .insert(
                        LogVersionRepository.patch(
                                Math.toIntExact(article.getId()),
                                Math.toIntExact(article.getVersion()),
                                patch,
                                userId,
                                Objects.toString(before.title, ""),
                                Math.toIntExact(before.version)));
    }

    Log publishWebApi(
            LogVersionRepository.Write write,
            Revision before,
            Log article,
            int userId,
            UpdateArticleRequest draft)
            throws SQLException {
        var fields = changedFields(before, article);
        if (fields.isEmpty()) return article;
        int id = Math.toIntExact(before.id);
        int previous = Math.toIntExact(before.version);
        int next = Math.addExact(previous, 1);
        String json =
                needsCheckpoint(write, before, article)
                        ? checkpoint(before)
                        : checkedPatch(
                                before.id, before.version, buildReversePatch(before, article));
        Long draftId = draft == null ? null : draft.getDraftId();
        Long draftVersion = draft == null ? null : draft.getDraftVersion();
        var history =
                LogVersionRepository.patch(
                        id, next, json, userId, Objects.toString(before.title, ""), previous);
        var values = updateValues(article);
        if (!write.publishWithHistory(history, values, fields, draftId, draftVersion))
            throw new UpdateArticleExpireException();
        return write.articles().findById(before.id).orElseThrow(UpdateArticleExpireException::new);
    }

    Log convertEncrypted(LogVersionRepository.Write write, Revision before, Log article)
            throws SQLException {
        var fields = changedFields(before, article);
        if (fields.isEmpty()) throw new UpdateArticleExpireException();
        if (!write.encryptWithoutHistory(
                updateValues(article),
                fields,
                Math.toIntExact(before.id),
                Math.toIntExact(before.version),
                article.getUserId())) throw new UpdateArticleExpireException();
        return write.articles().findById(before.id).orElseThrow(UpdateArticleExpireException::new);
    }

    private static List<String> changedFields(Revision before, Log article) {
        var fields = new ArrayList<String>();
        for (int i = 0; i < SNAPSHOT_FIELDS.size(); i++) {
            String name = SNAPSHOT_FIELDS.get(i);
            if (!Objects.equals(before.values[i], getLogFieldValue(article, name)))
                fields.add(name.equals("arrange_plugin") ? "arrangePlugin" : name);
        }
        if (!Objects.equals(before.sticky, article.getSticky())) fields.add("sticky");
        if (!Objects.equals(before.extensions, article.getExtensions())) fields.add("extensions");
        if (!Objects.equals(before.plainContent, article.getPlainContent()))
            fields.add("plainContent");
        return fields;
    }

    private static Log updateValues(Log article) {
        // updateWhere requires an untracked template and changes only the named fields.
        Log values = new Log();
        values.setTitle(article.getTitle());
        values.setContent(article.getContent());
        values.setMarkdown(article.getMarkdown());
        values.setDigest(article.getDigest());
        values.setExtensions(article.getExtensions());
        values.setKeywords(article.getKeywords());
        values.setAlias(article.getAlias());
        values.setThumbnail(article.getThumbnail());
        values.setArrangePlugin(article.getArrangePlugin());
        values.setTypeId(article.getTypeId());
        values.setCanComment(article.getCanComment());
        values.setRecommended(article.getRecommended());
        values.setPrivacy(article.getPrivacy());
        values.setRubbish(article.getRubbish());
        values.setEditorType(article.getEditorType());
        values.setSticky(article.getSticky());
        values.setPlainContent(article.getPlainContent());
        return values;
    }

    private static boolean needsCheckpoint(
            LogVersionRepository.Write write, Revision before, Log after) throws SQLException {
        long next = before.version + 1;
        if (next % CHECKPOINT_INTERVAL != 0) return false;
        if (next % MAX_CHECKPOINT_INTERVAL == 0) return true;
        var html = before.values[SNAPSHOT_FIELDS.indexOf("content")];
        var markdown = before.values[SNAPSHOT_FIELDS.indexOf("markdown")];
        int size =
                Math.max(
                        Objects.toString(html, "").length(),
                        Objects.toString(markdown, "").length());
        if (size < LONG_BODY_CHARS
                || !Objects.equals(html, after.getContent())
                || !Objects.equals(markdown, after.getMarkdown())) return true;
        // Don't duplicate an untouched long document for a run of tiny metadata edits.
        // Use this transaction's history so the decision also sees uncommitted batch edits.
        return write.hasLargePatch(
                before.id, next - CHECKPOINT_INTERVAL, next, size / CHECKPOINT_INTERVAL);
    }

    private static String checksum(long id, long version, String json) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            digest.update((id + "/" + version + "/").getBytes(StandardCharsets.UTF_8));
            return Base64.getEncoder()
                    .encodeToString(digest.digest(json.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private static String checkedPatch(long id, long version, Map<String, ?> changes) {
        // Keep the existing empty continuity marker for non-document edits such as pinning.
        if (changes.isEmpty()) return "{}";
        Map<String, Object> fields = new LinkedHashMap<>(changes);
        fields.put(PATCH_HASH, checksum(id, version, GSON.toJson(fields)));
        return GSON.toJson(fields);
    }

    // Full value patches remain readable by clients that ignore unknown fields.
    private static String checkpoint(Revision before) {
        Map<String, Object> fields = new LinkedHashMap<>();
        for (int i = 0; i < SNAPSHOT_FIELDS.size(); i++) {
            Map<String, Object> field = new LinkedHashMap<>();
            field.put("type", "value");
            field.put("old", before.values[i]);
            fields.put(SNAPSHOT_FIELDS.get(i), field);
        }
        fields.put(AUTO_DIGEST, before.automaticDigest);
        fields.put(CHECKPOINT, checksum(before.id, before.version, GSON.toJson(fields)));
        return GSON.toJson(fields);
    }

    boolean updateKeywords(
            int logId, int version, String title, String before, String after, int userId)
            throws SQLException {
        Map<String, Object> patch = buildFieldReversePatch(before, after);
        if (patch == null || version < 0 || version == Integer.MAX_VALUE) return false;
        return write(
                write -> {
                    String json;
                    if ((version + 1) % CHECKPOINT_INTERVAL == 0) {
                        var current = write.articles().findById((long) logId).orElse(null);
                        if (current == null
                                || current.getVersion() != version
                                || !Objects.equals(current.getKeywords(), before)) return false;
                        var revision = beforeUpdate(current);
                        json =
                                needsCheckpoint(write, revision, current)
                                        ? checkpoint(revision)
                                        : checkedPatch(logId, version, Map.of("keywords", patch));
                    } else {
                        json = checkedPatch(logId, version, Map.of("keywords", patch));
                    }
                    var values = new Log();
                    values.setKeywords(after);
                    if (!write.transactional()) {
                        var row = write.articles().findById((long) logId).orElse(null);
                        if (row == null
                                || row.getVersion() != version
                                || !Objects.equals(row.getKeywords(), before)) return false;
                        return write.publishWithHistory(
                                LogVersionRepository.patch(
                                        logId,
                                        version + 1,
                                        json,
                                        userId,
                                        Objects.toString(title, ""),
                                        version),
                                values,
                                List.of("keywords"),
                                null,
                                null);
                    }
                    if (write.articles()
                                    .updateWhere(
                                            values,
                                            List.of("keywords"),
                                            "logId=? AND keywords=? AND version=?",
                                            logId,
                                            before,
                                            version)
                            != 1) return false;
                    write.history()
                            .insert(
                                    LogVersionRepository.patch(
                                            logId,
                                            version + 1,
                                            json,
                                            userId,
                                            Objects.toString(title, ""),
                                            version));
                    return true;
                });
    }

    public List<ArticleVersionResponse> listVersions(AccountAccess actor, Integer logId)
            throws SQLException {
        permissionService.readArticle(actor, logId);
        List<ArticleVersionResponse> responses = new ArrayList<>();
        responses.add(loadCurrentVersion(logId));

        List<LogVersionRepository.Summary> rows =
                this.logVersionProvider.get().findVersionList(logId);
        for (LogVersionRepository.Summary row : rows) {
            ArticleVersionResponse item = new ArticleVersionResponse();
            item.setVersion(toInteger(row.fromVersion));
            item.setCreatedAt(ResultValueConvertUtils.parseDate(row.createdAt));
            item.setUserId(toInteger(row.userId));
            item.setTitle(Objects.toString(row.title, ""));
            item.setCurrent(false);
            if (item.getVersion() != null) {
                responses.add(item);
            }
        }
        return responses.stream()
                .filter(e -> e.getVersion() != null)
                .collect(
                        Collectors.toMap(
                                ArticleVersionResponse::getVersion,
                                e -> e,
                                (a, b) -> a,
                                LinkedHashMap::new))
                .values()
                .stream()
                .sorted(Comparator.comparing(ArticleVersionResponse::getVersion).reversed())
                .collect(Collectors.toList());
    }

    private ArticleVersionResponse loadCurrentVersion(Integer logId) throws SQLException {
        ArticleBasicDTO row =
                logProvider
                        .get()
                        .queryOne(
                                "select version,title,last_update_date as lastUpdateDate from log where logId=?",
                                ArticleBasicDTO.class,
                                logId);
        if (row == null) throw new NotFindDbEntryException();
        ArticleVersionResponse currentVersion = new ArticleVersionResponse();
        currentVersion.setVersion(row.getVersion().intValue());
        currentVersion.setCreatedAt(ResultValueConvertUtils.parseDate(row.getLastUpdateDate()));
        currentVersion.setUserId(null);
        currentVersion.setTitle(Objects.toString(row.getTitle(), ""));
        currentVersion.setCurrent(true);
        return currentVersion;
    }

    LoadEditArticleResponse loadVersion(
            Integer logId, Integer targetVersion, LoadEditArticleResponse current)
            throws SQLException {
        if (logId == null || targetVersion == null) {
            throw new ArgsException("logId/targetVersion");
        }
        if (current.getVersion() == null
                || targetVersion > current.getVersion()
                || targetVersion < 0) {
            throw new NotFindDbEntryException();
        }
        if (Objects.equals(current.getVersion(), targetVersion)) {
            return current;
        }
        var history = logVersionProvider.get();
        LoadEditArticleResponse snapshot = cloneArticle(current);
        List<LogVersion> rows;
        LogVersion verified = null;
        if (current.getVersion() - targetVersion > CHECKPOINT_INTERVAL) {
            int boundary =
                    targetVersion + CHECKPOINT_INTERVAL - targetVersion % CHECKPOINT_INTERVAL;
            rows = history.findReversePatches(logId, targetVersion, boundary);
            while (true) {
                if (!rows.isEmpty()
                        && Objects.equals(rows.get(0).getArticleVersion(), boundary)
                        && verifiedCheckpoint(rows.get(0), logId)) {
                    verified = rows.get(0);
                    snapshot.setVersion(boundary);
                    break;
                }
                if (boundary == current.getVersion()) break;
                // Checkpoints can be deferred. Older installations can have none at all.
                int through =
                        boundary % MAX_CHECKPOINT_INTERVAL == 0
                                ? current.getVersion()
                                : (int)
                                        Math.min(
                                                current.getVersion(),
                                                (long) boundary + CHECKPOINT_INTERVAL);
                var newer = new ArrayList<>(history.findReversePatches(logId, boundary, through));
                newer.addAll(rows);
                rows = newer;
                boundary = through;
            }
        } else {
            rows = history.findReversePatches(logId, targetVersion, current.getVersion());
        }
        for (LogVersion row : rows) {
            Integer version = row.getArticleVersion();
            // The history query can see commits newer than the caller's snapshot.
            if (version != null && version > current.getVersion()) continue;
            if (!Objects.equals(version, snapshot.getVersion())
                    || !Objects.equals(row.getFromVersion(), version - 1)) {
                throw new NotFindDbEntryException();
            }
            if (row.getPatchJson() == null) throw new NotFindDbEntryException();
            if (row != verified
                    && (row.getPatchJson().contains(CHECKPOINT)
                            || row.getPatchJson().contains(PATCH_HASH)))
                verifiedCheckpoint(row, logId);
            applyReversePatch(snapshot, row.getPatchJson());
            snapshot.setVersion(row.getFromVersion());
            if (Objects.equals(snapshot.getVersion(), targetVersion)) {
                return snapshot;
            }
        }
        if (!Objects.equals(snapshot.getVersion(), targetVersion)) {
            throw new NotFindDbEntryException();
        }
        return snapshot;
    }

    public ArticleVersionCompareResponse compare(
            Integer fromVersion,
            Integer toVersion,
            LoadEditArticleResponse from,
            LoadEditArticleResponse to) {
        ArticleVersionCompareResponse response = new ArticleVersionCompareResponse();
        response.setFromVersion(fromVersion);
        response.setToVersion(toVersion);
        response.setFromArticle(from);
        response.setToArticle(to);
        response.setChangedFields(
                SNAPSHOT_FIELDS.stream()
                        .filter(
                                field ->
                                        !Objects.equals(
                                                getSnapshotValue(from, field),
                                                getSnapshotValue(to, field)))
                        .collect(Collectors.toList()));
        return response;
    }

    private LoadEditArticleResponse cloneArticle(LoadEditArticleResponse current) {
        LoadEditArticleResponse snapshot = BeanUtil.convert(current, LoadEditArticleResponse.class);
        snapshot.setVersion(current.getVersion());
        snapshot.setEncryption(current.getEncryption());
        snapshot.setLogId(current.getLogId());
        snapshot.setPreviewUrl(current.getPreviewUrl());
        snapshot.setCanonicalUrl(current.getCanonicalUrl());
        snapshot.historicalAutoDigest(current.historicalAutoDigest());
        snapshot.setLastUpdateDate(current.getLastUpdateDate());
        return snapshot;
    }

    private static boolean verifiedCheckpoint(LogVersion row, int logId) {
        try {
            var fields = JsonParser.parseString(row.getPatchJson()).getAsJsonObject();
            var hash = fields.remove(CHECKPOINT);
            var patchHash = fields.remove(PATCH_HASH);
            fields.remove("_consumedDraft");
            fields.remove("_webApi");
            fields.remove("_writeId");
            // Legacy deltas have no checksum. Only a verified full snapshot can end the search.
            if (hash == null && patchHash == null) return false;
            var expected = hash != null ? hash : patchHash;
            if ((hash != null && patchHash != null)
                    || !expected.isJsonPrimitive()
                    || !expected.getAsJsonPrimitive().isString()
                    || !checksum(logId, row.getArticleVersion() - 1L, GSON.toJson(fields))
                            .equals(expected.getAsString())) throw new NotFindDbEntryException();
            if (hash == null) return false;
            if (!fields.keySet().containsAll(SNAPSHOT_FIELDS)) throw new NotFindDbEntryException();
            for (String field : SNAPSHOT_FIELDS) {
                if (!"value".equals(fields.getAsJsonObject(field).get("type").getAsString()))
                    throw new NotFindDbEntryException();
            }
            return true;
        } catch (JsonParseException
                | IllegalStateException
                | ClassCastException
                | NullPointerException
                | UnsupportedOperationException ex) {
            throw new NotFindDbEntryException();
        }
    }

    private void applyReversePatch(LoadEditArticleResponse article, String patchJson) {
        try {
            Map<String, Object> patch = GSON.fromJson(patchJson, PATCH_TYPE);
            if (patch == null) throw new NotFindDbEntryException();
            if (patch.containsKey(AUTO_DIGEST)) {
                Object automatic = patch.remove(AUTO_DIGEST);
                if (!(automatic instanceof Boolean)) throw new NotFindDbEntryException();
                article.historicalAutoDigest((Boolean) automatic);
            } else if (patch.containsKey("digest") || patch.containsKey(CHECKPOINT)) {
                // Earlier patches cannot distinguish a generated summary from an author's text.
                article.historicalAutoDigest(false);
            }
            for (Map.Entry<String, Object> entry : patch.entrySet()) {
                setSnapshotValue(article, entry.getKey(), entry.getValue());
            }
        } catch (JsonParseException | NumberFormatException invalidPatch) {
            throw new NotFindDbEntryException();
        }
    }

    private void setSnapshotValue(LoadEditArticleResponse article, String field, Object value) {
        if (value instanceof Map) {
            Map<String, Object> delta = (Map<String, Object>) value;
            String type = Objects.toString(delta.get("type"), "");
            if (Objects.equals(type, "text")) {
                String current = Objects.toString(getSnapshotValue(article, field), "");
                value = applyTextReversePatch(current, delta);
            } else if (Objects.equals(type, "value")) {
                value = delta.get("old");
            } else {
                throw new NotFindDbEntryException();
            }
        }
        switch (field) {
            case "title":
                article.setTitle(toStringValue(value));
                break;
            case "content":
                article.setContent(toStringValue(value));
                break;
            case "markdown":
                article.setMarkdown(toStringValue(value));
                break;
            case "digest":
                article.setDigest(toStringValue(value));
                break;
            case "keywords":
                article.setKeywords(toStringValue(value));
                break;
            case "alias":
                article.setAlias(toStringValue(value));
                break;
            case "arrange_plugin":
                // Historical null values must clear the field, not mean "preserve" on rollback.
                article.setArrange_plugin(Objects.toString(value, ""));
                break;
            case "thumbnail":
                article.setThumbnail(toStringValue(value));
                break;
            case "typeId":
                Integer typeId = toInteger(value);
                article.setTypeId(typeId == null ? null : typeId.longValue());
                break;
            case "canComment":
                article.setCanComment(Boolean.TRUE.equals(toBoolean(value)));
                break;
            case "recommended":
                article.setRecommended(Boolean.TRUE.equals(toBoolean(value)));
                break;
            case "privacy":
                if (value == null) throw new NotFindDbEntryException();
                article.setPrivacy(toBoolean(value));
                break;
            case "rubbish":
                if (value == null) throw new NotFindDbEntryException();
                article.setRubbish(toBoolean(value));
                break;
            case "editorType":
                article.setEditorType(toStringValue(value));
                break;
            default:
        }
    }

    private Map<String, Object> buildReversePatch(Revision before, Log article) {
        Map<String, Object> patch = new LinkedHashMap<>();
        if (before.automaticDigest || ArticleDigest.isAutomatic(article))
            patch.put(AUTO_DIGEST, before.automaticDigest);
        for (int i = 0; i < SNAPSHOT_FIELDS.size(); i++) {
            String field = SNAPSHOT_FIELDS.get(i);
            Object oldValue = before.values[i];
            Object newValue = getLogFieldValue(article, field);
            Map<String, Object> fieldPatch = buildFieldReversePatch(oldValue, newValue);
            if (fieldPatch != null) {
                patch.put(field, fieldPatch);
            }
        }
        return patch;
    }

    private Map<String, Object> buildFieldReversePatch(Object oldValue, Object newValue) {
        if (Objects.equals(oldValue, newValue)) {
            return null;
        }
        if (oldValue instanceof String && newValue instanceof String) {
            String oldStr = (String) oldValue;
            String newStr = (String) newValue;
            int prefixLength = commonPrefixLength(oldStr, newStr);
            int suffixLength = commonSuffixLength(oldStr, newStr, prefixLength);
            Map<String, Object> patch = new LinkedHashMap<>();
            patch.put("type", "text");
            patch.put("prefixLength", prefixLength);
            patch.put("suffixLength", suffixLength);
            patch.put("oldMiddle", oldStr.substring(prefixLength, oldStr.length() - suffixLength));
            return patch;
        }
        Map<String, Object> patch = new LinkedHashMap<>();
        patch.put("type", "value");
        patch.put("old", oldValue);
        return patch;
    }

    private static Object getLogFieldValue(Log article, String field) {
        switch (field) {
            case "title":
                return article.getTitle();
            case "content":
                return article.getContent();
            case "markdown":
                return article.getMarkdown();
            case "digest":
                return article.getDigest();
            case "keywords":
                return article.getKeywords();
            case "alias":
                return article.getAlias();
            case "thumbnail":
                return article.getThumbnail();
            case "arrange_plugin":
                return Objects.toString(article.getArrangePlugin(), "");
            case "typeId":
                return article.getTypeId();
            case "canComment":
                return article.getCanComment();
            case "recommended":
                return article.getRecommended();
            case "privacy":
                return article.getPrivacy();
            case "rubbish":
                return article.getRubbish();
            case "editorType":
                return article.getEditorType();
            default:
                throw new IllegalArgumentException(field);
        }
    }
}

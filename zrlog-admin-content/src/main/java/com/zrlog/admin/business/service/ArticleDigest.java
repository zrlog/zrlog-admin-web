package com.zrlog.admin.business.service;

import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;
import com.zrlog.model.Log;

/** Preserve explicit summaries, including those written before their source was recorded. */
final class ArticleDigest {
    private static final String KEY = "_zrlogAutoDigest";

    static boolean isAutomatic(java.util.Map<String, Object> extensions) {
        return extensions != null && Boolean.TRUE.equals(extensions.get(KEY));
    }

    private final String text;
    private final boolean automatic;

    ArticleDigest(String text, boolean automatic) {
        this.text = text;
        this.automatic = automatic;
    }

    private static JsonObject extensions(Log article) {
        String json = article.getExtensions();
        if (json == null || json.isBlank()) return new JsonObject();
        try {
            var parsed = JsonParser.parseString(json);
            return parsed.isJsonObject() ? parsed.getAsJsonObject() : null;
        } catch (JsonParseException invalid) {
            return null;
        }
    }

    static boolean isAutomatic(Log article) {
        var data = extensions(article);
        if (data == null) return false;
        var flag = data.get(KEY);
        return flag != null
                && flag.isJsonPrimitive()
                && flag.getAsJsonPrimitive().isBoolean()
                && flag.getAsBoolean();
    }

    void applyTo(Log article) {
        article.setDigest(text);
        var data = extensions(article);
        if (data == null) return;
        var flag = data.get(KEY);
        if (flag != null && (!flag.isJsonPrimitive() || !flag.getAsJsonPrimitive().isBoolean()))
            return;
        if (automatic) {
            if (flag != null && flag.getAsBoolean()) return;
            data.addProperty(KEY, true);
        } else if (data.remove(KEY) == null) return;
        article.setExtensions(data.toString());
    }
}

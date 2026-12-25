package com.zrlog.admin.business.service;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.zrlog.admin.business.exception.AdminErrorCode;
import com.zrlog.admin.business.exception.EncryptedArticleException;
import com.zrlog.admin.business.rest.request.CreateArticleRequest;
import com.zrlog.admin.business.rest.request.UpdateArticleRequest;
import com.zrlog.model.Log;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.Signature;
import java.security.interfaces.ECPublicKey;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;
import java.util.Objects;
import java.util.Set;

/**
 * Opaque encrypted article protocol. No password, private signing key or body decryption on the
 * server.
 */
public final class EncryptedArticle {
    public static final String PREFIX = "zrlog-encrypted-v1:";
    private static final String KEY = "encryption";
    // Portable SQL on all supported stores. Ciphertext has the same prefix even if metadata is
    // lost.
    public static final String NOT_ENCRYPTED_SQL =
            " and (content is null or content not like 'zrlog-encrypted-v1:%')"
                    + " and (markdown is null or markdown not like 'zrlog-encrypted-v1:%')"
                    + " and (extensions is null or extensions not like '%\"encryption\"%')";

    private EncryptedArticle() {}

    public static boolean sealed(String value) {
        return value != null && value.startsWith(PREFIX);
    }

    public static boolean isEncrypted(Log article) {
        return article != null
                && (metadata(article) != null
                        || sealed(article.getContent())
                        || sealed(article.getMarkdown()));
    }

    /**
     * The stored metadata is immutable in v1, so history can reuse it. IVs travel with each body.
     */
    public static String metadata(Log article) {
        if (article == null || article.getExtensions() == null || article.getExtensions().isBlank())
            return null;
        try {
            var value = JsonParser.parseString(article.getExtensions());
            if (!value.isJsonObject() || !value.getAsJsonObject().has(KEY)) return null;
            var member = value.getAsJsonObject().get(KEY);
            return member.isJsonPrimitive() && member.getAsJsonPrimitive().isString()
                    ? member.getAsString()
                    : "";
        } catch (RuntimeException invalid) {
            return null;
        }
    }

    public static boolean requested(CreateArticleRequest body) {
        return body.getEncryption() != null
                || body.getEncryptionSignature() != null
                || sealed(body.getContent())
                || sealed(body.getMarkdown());
    }

    private static byte[] decode(String value) {
        return Base64.getDecoder().decode(value);
    }

    private static String string(JsonObject object, String key) {
        var value = object.get(key);
        if (value == null || !value.isJsonPrimitive() || !value.getAsJsonPrimitive().isString())
            throw new IllegalArgumentException();
        return value.getAsString();
    }

    private static boolean validEnvelope(String envelope) {
        if (!sealed(envelope)) return false;
        String[] parts = envelope.substring(PREFIX.length()).split(":", -1);
        return parts.length == 2 && decode(parts[0]).length == 12 && decode(parts[1]).length >= 16;
    }

    /** The explicit format is shared with the browser: UTF-8, newline-separated ASCII fields. */
    public static byte[] signingBytes(CreateArticleRequest body) {
        int id = 0;
        int version = -1;
        if (body instanceof UpdateArticleRequest) {
            UpdateArticleRequest update = (UpdateArticleRequest) body;
            id = Objects.requireNonNull(update.getLogId());
            version = Objects.requireNonNull(update.getVersion());
        }
        return String.join(
                        "\n",
                        "zrlog-encrypted-article-v1",
                        Integer.toString(id),
                        Integer.toString(version),
                        body.getEncryption(),
                        body.getContent(),
                        body.getMarkdown(),
                        Objects.toString(body.getEditorType(), ""))
                .getBytes(StandardCharsets.UTF_8);
    }

    public static void validate(CreateArticleRequest body, Log existing) {
        if (!requested(body) && !isEncrypted(existing)) return;
        try {
            if (!body.isPrivacy()
                    || body.isRubbish()
                    || body.getPublishAt() != null
                    || body.getPublishId() != null
                    || body.getConversationId() != null
                    || body.isTransparentPublish()
                    || !validEnvelope(body.getContent())
                    || !validEnvelope(body.getMarkdown())
                    || body.getEncryption() == null
                    || body.getEncryption().length() > 8192
                    || body.getEncryptionSignature() == null
                    || !Objects.toString(body.getDigest(), "").isEmpty()
                    || !Objects.toString(body.getThumbnail(), "").isEmpty()
                    || !Objects.toString(body.getArrange_plugin(), "").isEmpty()
                    || body.isCanComment()
                    || body.isRecommended()) throw new IllegalArgumentException();
            String metadata = body.getEncryption();
            if (isEncrypted(existing) && !Objects.equals(metadata(existing), metadata))
                throw new IllegalArgumentException();
            var meta = JsonParser.parseString(metadata).getAsJsonObject();
            if (!meta.keySet()
                            .equals(
                                    Set.of(
                                            "v",
                                            "iterations",
                                            "salt",
                                            "context",
                                            "publicKey",
                                            "wrappedKey"))
                    || meta.get("v").getAsInt() != 1
                    || meta.get("iterations").getAsInt() != 600000
                    || decode(string(meta, "salt")).length != 16
                    || decode(string(meta, "context")).length != 16
                    || !validEnvelope(string(meta, "wrappedKey")))
                throw new IllegalArgumentException();
            String contentIv = body.getContent().substring(PREFIX.length()).split(":", -1)[0];
            String markdownIv = body.getMarkdown().substring(PREFIX.length()).split(":", -1)[0];
            String wrappedIv =
                    string(meta, "wrappedKey").substring(PREFIX.length()).split(":", -1)[0];
            if (Set.of(contentIv, markdownIv, wrappedIv).size() != 3)
                throw new IllegalArgumentException();
            byte[] key = decode(string(meta, "publicKey"));
            var publicKey =
                    KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(key));
            if (!(publicKey instanceof ECPublicKey)
                    || ((ECPublicKey) publicKey).getParams().getCurve().getField().getFieldSize()
                            != 256) throw new IllegalArgumentException();
            byte[] signature = decode(body.getEncryptionSignature());
            if (signature.length != 64) throw new IllegalArgumentException();
            var verifier = Signature.getInstance("SHA256withECDSAinP1363Format");
            verifier.initVerify(publicKey);
            verifier.update(signingBytes(body));
            if (!verifier.verify(signature)) throw new IllegalArgumentException();
        } catch (Exception invalid) {
            // Never include request payload, keys, or cryptographic diagnostics in the
            // response/log.
            throw new EncryptedArticleException(AdminErrorCode.ARTICLE_ENCRYPTION_INVALID);
        }
    }

    static void apply(Log row, String metadata) {
        // Conversion must not preserve old plugin extension data that may contain extracted text.
        JsonObject extensions = new JsonObject();
        extensions.addProperty(KEY, metadata);
        row.setExtensions(extensions.toString());
        row.setPrivacy(true);
        row.setDigest("");
        row.setPlainContent("");
        row.setThumbnail("");
        row.setArrangePlugin("");
        row.setCanComment(false);
        row.setRecommended(false);
        row.setSticky(0);
    }
}

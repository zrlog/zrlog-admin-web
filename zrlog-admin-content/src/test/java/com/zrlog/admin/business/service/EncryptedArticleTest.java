package com.zrlog.admin.business.service;

import static org.junit.Assert.*;

import com.google.gson.JsonObject;
import com.zrlog.admin.business.content.ArticleConversationBindings;
import com.zrlog.admin.business.exception.AdminErrorCode;
import com.zrlog.admin.business.exception.EncryptedArticleException;
import com.zrlog.admin.business.exception.UpdateArticleExpireException;
import com.zrlog.admin.business.rest.request.CreateArticleRequest;
import com.zrlog.admin.business.rest.request.UpdateArticleRequest;
import com.zrlog.admin.business.rest.response.LoadEditArticleResponse;
import com.zrlog.admin.data.repository.AdminLogRepository;
import com.zrlog.admin.data.repository.LogVersionRepository;
import com.zrlog.admin.support.AccountServicesFixture;
import com.zrlog.admin.support.ApplicationServicesFixture;
import com.zrlog.admin.support.InMemoryZrLogDatabase;
import com.zrlog.common.vo.AdminTokenVO;
import com.zrlog.model.Log;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.util.Base64;
import org.junit.Test;

public class EncryptedArticleTest {
    private static String bytes(int size) {
        byte[] value = new byte[size];
        new SecureRandom().nextBytes(value);
        return Base64.getEncoder().encodeToString(value);
    }

    private static String envelope() {
        return EncryptedArticle.PREFIX + bytes(12) + ":" + bytes(32);
    }

    private static KeyPair pair() throws Exception {
        var generator = KeyPairGenerator.getInstance("EC");
        generator.initialize(new ECGenParameterSpec("secp256r1"));
        return generator.generateKeyPair();
    }

    private static String metadata(KeyPair pair) {
        var json = new JsonObject();
        json.addProperty("v", 1);
        json.addProperty("iterations", 600000);
        json.addProperty("salt", bytes(16));
        json.addProperty("context", bytes(16));
        json.addProperty(
                "publicKey", Base64.getEncoder().encodeToString(pair.getPublic().getEncoded()));
        json.addProperty("wrappedKey", envelope());
        return json.toString();
    }

    private static void populate(CreateArticleRequest body) {
        body.setTitle("Synthetic article");
        body.setAlias("synthetic-article");
        body.setPrivacy(true);
        body.setTypeId(1L);
        body.setEditorType("markdown");
        body.setContent("HTML-PLAINTEXT-FIXTURE");
        body.setMarkdown("MARKDOWN-PLAINTEXT-FIXTURE");
    }

    private static void seal(CreateArticleRequest body, String metadata, KeyPair pair)
            throws Exception {
        populate(body);
        body.setContent(envelope());
        body.setMarkdown(envelope());
        body.setEncryption(metadata);
        var signer = Signature.getInstance("SHA256withECDSAinP1363Format");
        signer.initSign(pair.getPrivate());
        signer.update(EncryptedArticle.signingBytes(body));
        body.setEncryptionSignature(Base64.getEncoder().encodeToString(signer.sign()));
    }

    @Test
    public void requiresAnImmutableVerificationKeyAndSignedPayload() throws Exception {
        var pair = pair();
        String meta = metadata(pair);
        var body = new CreateArticleRequest();
        seal(body, meta, pair);
        EncryptedArticle.validate(body, null);
        var row = new Log();
        row.setContent(body.getContent());
        row.setMarkdown(body.getMarkdown());
        EncryptedArticle.apply(row, meta);
        var update = new UpdateArticleRequest();
        update.setLogId(7);
        update.setVersion(2);
        seal(update, meta, pair);
        EncryptedArticle.validate(update, row);
        update.setVersion(3);
        var rejected =
                assertThrows(
                        EncryptedArticleException.class,
                        () -> EncryptedArticle.validate(update, row));
        assertEquals(AdminErrorCode.ARTICLE_ENCRYPTION_INVALID.getCode(), rejected.getErrorCode());
        seal(update, meta, pair);
        update.setContent(envelope());
        assertThrows(EncryptedArticleException.class, () -> EncryptedArticle.validate(update, row));
        var other = pair();
        seal(update, metadata(other), other);
        assertThrows(EncryptedArticleException.class, () -> EncryptedArticle.validate(update, row));
        seal(update, meta, pair);
        update.setPrivacy(false);
        assertThrows(EncryptedArticleException.class, () -> EncryptedArticle.validate(update, row));
        assertThrows(
                EncryptedArticleException.class,
                () -> EncryptedArticle.validate(new CreateArticleRequest(), row));
    }

    private static AdminArticleService service(
            InMemoryZrLogDatabase db, ArticleVersionService versions) {
        var source = db.dataSource();
        var account = AccountServicesFixture.component(source);
        return new AdminArticleService(
                () -> ArticleConversationBindings.NONE,
                account.permissions(),
                account.identities(),
                account.preferences(),
                versions,
                new ArticlePinningService(
                        () -> new AdminLogRepository(source),
                        ApplicationServicesFixture.locks(source)),
                () -> new AdminLogRepository(source),
                ApplicationServicesFixture.locks(source),
                ApplicationServicesFixture.cacheRefresh(db.unitCacheService(), db.config()));
    }

    @Test
    public void conversionDropsPlaintextHistoryAndStartsAnEncryptedChain() throws Exception {
        try (var db = InMemoryZrLogDatabase.openSqlite()) {
            checkConversion(db, false, true);
        }
    }

    @Test
    public void webApiConversionPurgesHistoryBeforeSavingCiphertextAndCanRetry() throws Exception {
        try (var db = InMemoryZrLogDatabase.openWebApi()) {
            checkConversion(db, true, true);
        }
    }

    @Test
    public void convertingPrivateArticlesDoesNotInvalidatePublicPages() throws Exception {
        try (var db = InMemoryZrLogDatabase.openSqlite()) {
            checkConversion(db, false, false);
        }
        try (var db = InMemoryZrLogDatabase.openWebApi()) {
            checkConversion(db, true, false);
        }
    }

    private void checkConversion(InMemoryZrLogDatabase db, boolean webApi, boolean wasPublic)
            throws Exception {
        var source = db.dataSource();
        var account = AccountServicesFixture.component(source);
        var token = new AdminTokenVO();
        token.setUserId(1);
        token.setSessionId("encrypted-test");
        var actor = account.requestIdentity().account(token);
        var versions =
                new ArticleVersionService(
                        account.permissions(),
                        () -> new AdminLogRepository(source),
                        () -> new LogVersionRepository(source));
        var articles = service(db, versions);
        var invalidations = new java.util.concurrent.atomic.AtomicInteger();
        ApplicationServicesFixture.onBlogInvalidation(db.config(), invalidations::incrementAndGet);
        var original = new CreateArticleRequest();
        populate(original);
        original.setPrivacy(!wasPublic);
        var created = articles.create(actor, original);
        int id = Math.toIntExact(created.getLogId());
        var ordinary = new UpdateArticleRequest();
        populate(ordinary);
        ordinary.setPrivacy(!wasPublic);
        ordinary.setLogId(id);
        ordinary.setVersion(created.getVersion());
        ordinary.setContent("second HTML plaintext fixture");
        var edited = articles.update(actor, ordinary);
        var pair = pair();
        String meta = metadata(pair);
        var conversion = new UpdateArticleRequest();
        conversion.setLogId(id);
        conversion.setVersion(edited.getVersion());
        seal(conversion, meta, pair);
        assertEquals(
                1,
                ((Number) db.scalar("select count(*) from log_version where log_id=?", id))
                        .intValue());
        // Model a stale draft left by the former ordinary article lifecycle.
        db.execute(
                "insert into log_draft(log_id,user_id,base_version,draft_json) values(?,?,?,?)",
                id,
                1,
                edited.getVersion(),
                "{\"markdown\":\"DRAFT-PLAINTEXT-FIXTURE\"}");
        db.execute(
                "create trigger reject_history_purge before delete on "
                        + (webApi ? "log_draft" : "log_version")
                        + " when old.log_id="
                        + id
                        + " begin select raise(abort,'synthetic conversion failure'); end");
        assertThrows(java.sql.SQLException.class, () -> articles.update(actor, conversion));
        assertEquals(
                "second HTML plaintext fixture",
                db.scalar("select content from log where logId=?", id));
        assertEquals(
                webApi ? 0 : 1,
                ((Number) db.scalar("select count(*) from log_version where log_id=?", id))
                        .intValue());
        assertEquals(
                edited.getVersion(),
                ((Number) db.scalar("select version from log where logId=?", id)).intValue());
        assertEquals(
                1,
                ((Number) db.scalar("select count(*) from log_draft where log_id=?", id))
                        .intValue());
        db.execute("drop trigger reject_history_purge");
        if (webApi) {
            // A racing stale draft inserted before the final CAS must prevent the
            // article from claiming encryption succeeded with old plaintext still present.
            var raced = new java.util.concurrent.atomic.AtomicBoolean();
            db.beforeWebApiUpdate(
                    (sql, args) -> {
                        if (sql.toLowerCase(java.util.Locale.ROOT)
                                        .contains("not exists (select 1 from log_draft")
                                && raced.compareAndSet(false, true)) {
                            db.execute(
                                    "insert into log_draft(log_id,user_id,base_version,draft_json)"
                                            + " values(?,?,?,?)",
                                    id,
                                    1,
                                    edited.getVersion(),
                                    "{\"markdown\":\"RACING-DRAFT-FIXTURE\"}");
                        }
                    });
            assertThrows(
                    UpdateArticleExpireException.class, () -> articles.update(actor, conversion));
            assertTrue(raced.get());
            assertEquals(
                    "second HTML plaintext fixture",
                    db.scalar("select content from log where logId=?", id));
            assertEquals(
                    1,
                    ((Number) db.scalar("select count(*) from log_draft where log_id=?", id))
                            .intValue());
        }
        assertEquals(0, invalidations.get());
        var converted = articles.update(actor, conversion);
        assertEquals(wasPublic ? 1 : 0, invalidations.get());
        assertEquals(
                0,
                ((Number) db.scalar("select count(*) from log_draft where log_id=?", id))
                        .intValue());
        assertEquals(
                0,
                ((Number) db.scalar("select count(*) from log_version where log_id=?", id))
                        .intValue());
        assertEquals("", db.scalar("select plain_content from log where logId=?", id));
        assertEquals("", db.scalar("select digest from log where logId=?", id));
        assertEquals(
                conversion.getContent(), db.scalar("select content from log where logId=?", id));
        assertEquals(
                conversion.getMarkdown(), db.scalar("select markdown from log where logId=?", id));
        var next = new UpdateArticleRequest();
        next.setLogId(id);
        next.setVersion(converted.getVersion());
        seal(next, meta, pair);
        var saved = articles.update(actor, next);
        assertEquals(wasPublic ? 1 : 0, invalidations.get());
        assertThrows(UpdateArticleExpireException.class, () -> articles.update(actor, next));
        var current = new LoadEditArticleResponse();
        current.setVersion(saved.getVersion());
        current.setLogId(id);
        current.setEncryption(meta);
        current.setContent(next.getContent());
        current.setMarkdown(next.getMarkdown());
        current.setTitle(next.getTitle());
        current.setPrivacy(true);
        current.setEditorType("markdown");
        var earlier = versions.loadVersion(id, converted.getVersion(), current);
        assertEquals(meta, earlier.getEncryption());
        assertEquals(conversion.getContent(), earlier.getContent());
        assertEquals(conversion.getMarkdown(), earlier.getMarkdown());
    }
}

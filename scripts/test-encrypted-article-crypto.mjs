// Run with Node >=22.18: node --test scripts/test-encrypted-article-crypto.mjs.
// Test the actual browser primitives without downloading frontend dependencies.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { tmpdir } from "node:os";
const root = new URL("../zrlog-admin-web-ui/src/main/frontend/src/", import.meta.url);

test("password-local encryption, distinct IVs, signature binding and history recovery", async () => {
    const temp = await mkdtemp(join(tmpdir(), "zrlog-crypto-test-"));
    try {
        const shared = await readFile(new URL("offline/password-crypto.ts", root), "utf8");
        const source = await readFile(new URL("components/articleEdit/encryption/article-crypto.ts", root), "utf8");
        await writeFile(join(temp, "password-crypto.ts"), shared);
        await writeFile(join(temp, "article-crypto.ts"), source
            .replace('"../../../offline/password-crypto"', '"./password-crypto.ts"')
            .replace('import type {ArticleEntry} from "../index.types";', ""));
        const {createArticleSession, unlockArticle, sealArticle, openArticleBodies} =
            await import(pathToFileURL(join(temp, "article-crypto.ts")).href);
        const password = "synthetic long unique test passphrase only";
        const session = await createArticleSession(password);
        assert.equal(session.key.extractable, false);
        assert.equal(session.signer.extractable, false);
        const plaintext = {title: "Title", content: "<p>HTML secret fixture</p>", markdown: "MARKDOWN secret fixture",
            version: 4, logId: 17, typeId: 1, editorType: "markdown"};
        const a = await sealArticle(session, plaintext);
        const b = await sealArticle(session, {...plaintext, version: 5, markdown: "next secret fixture"});
        const wire = JSON.stringify(a);
        assert(!wire.includes(password));
        assert(!wire.includes(plaintext.content));
        assert(!wire.includes(plaintext.markdown));
        assert.notEqual(a.content, a.markdown);
        assert.notEqual(a.content.split(":")[1], b.content.split(":")[1]);
        assert.equal(a.encryption, b.encryption);
        assert.equal(a.privacy, true);
        await assert.rejects(unlockArticle(a.encryption, "wrong password"));
        const reopened = await unlockArticle(a.encryption, password);
        assert.deepEqual(await openArticleBodies(reopened, a), {content: plaintext.content, markdown: plaintext.markdown});
        assert.equal((await openArticleBodies(reopened, b)).markdown, "next secret fixture");
        await assert.rejects(openArticleBodies(reopened, {...a, markdown: a.content}));
        const meta = JSON.parse(a.encryption);
        const publicKey = await crypto.subtle.importKey("spki", Buffer.from(meta.publicKey, "base64"),
            {name: "ECDSA", namedCurve: "P-256"}, false, ["verify"]);
        const message = (version) => new TextEncoder().encode([
            "zrlog-encrypted-article-v1", a.logId, version, a.encryption, a.content, a.markdown, a.editorType,
        ].join("\n"));
        const signature = Buffer.from(a.encryptionSignature, "base64");
        assert.equal(signature.length, 64);
        assert(await crypto.subtle.verify({name: "ECDSA", hash: "SHA-256"}, publicKey, signature, message(4)));
        assert.equal(await crypto.subtle.verify({name: "ECDSA", hash: "SHA-256"}, publicKey, signature, message(5)), false);
    } finally {
        await rm(temp, {recursive: true, force: true});
    }
});

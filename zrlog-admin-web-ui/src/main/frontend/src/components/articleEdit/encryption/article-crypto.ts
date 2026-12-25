import {derivePasswordKey, passwordBytes, passwordSalt} from "../../../offline/password-crypto";
import type {ArticleEntry} from "../index.types";

export const SEALED_PREFIX = "zrlog-encrypted-v1:";
const algorithm = {name: "ECDSA", namedCurve: "P-256"};
const signatureAlgorithm = {name: "ECDSA", hash: "SHA-256"};
const b64 = (input: ArrayBuffer | Uint8Array<ArrayBuffer>) => {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    // Avoid exceeding argument limits for long article bodies.
    let binary = "";
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...Array.from(bytes.subarray(i, i + 8192)));
    return btoa(binary);
};
const unb64 = (value: string) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));

type Metadata = {
    v: 1;
    iterations: 600000;
    salt: string;
    context: string;
    publicKey: string;
    wrappedKey: string;
};
export type ArticleSession = {metadata: string; context: string; key: CryptoKey; signer: CryptoKey};
type Field = "content" | "markdown" | "signer";

async function seal(key: CryptoKey, context: string, field: Field, data: BufferSource) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt({
        name: "AES-GCM", iv, additionalData: passwordBytes(context + ":" + field),
    }, key, data);
    return SEALED_PREFIX + b64(iv) + ":" + b64(ciphertext);
}

async function open(key: CryptoKey, context: string, field: Field, envelope: string) {
    if (!envelope.startsWith(SEALED_PREFIX)) throw new Error("envelope");
    const parts = envelope.substring(SEALED_PREFIX.length).split(":");
    if (parts.length !== 2) throw new Error("envelope");
    const iv = unb64(parts[0]);
    const ciphertext = unb64(parts[1]);
    if (iv.length !== 12 || ciphertext.length < 16) throw new Error("envelope");
    return crypto.subtle.decrypt({
        name: "AES-GCM", iv, additionalData: passwordBytes(context + ":" + field),
    }, key, ciphertext);
}

export const encryptedArticle = (article: Pick<ArticleEntry, "content" | "markdown" | "encryption">) =>
    article.encryption !== undefined && article.encryption !== null ||
    !!article.content?.startsWith(SEALED_PREFIX) || !!article.markdown?.startsWith(SEALED_PREFIX);

export async function createArticleSession(password: string): Promise<ArticleSession> {
    if (password.length < 10) throw new Error("weak password");
    const salt = passwordSalt();
    const context = b64(passwordSalt());
    const key = await derivePasswordKey(password, salt);
    const pair = await crypto.subtle.generateKey(algorithm, true, ["sign", "verify"]);
    const privateBytes = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
    try {
        const meta: Metadata = {
            v: 1, iterations: 600000, salt: b64(salt), context,
            publicKey: b64(await crypto.subtle.exportKey("spki", pair.publicKey)),
            wrappedKey: await seal(key, context, "signer", privateBytes),
        };
        const signer = await crypto.subtle.importKey("pkcs8", privateBytes, algorithm, false, ["sign"]);
        return {metadata: JSON.stringify(meta), context, key, signer};
    } finally { privateBytes.fill(0); }
}

export async function unlockArticle(metadata: string, password: string): Promise<ArticleSession> {
    const meta = JSON.parse(metadata) as Metadata;
    if (meta.v !== 1 || meta.iterations !== 600000 || unb64(meta.salt).length !== 16 ||
        unb64(meta.context).length !== 16) throw new Error("format");
    const key = await derivePasswordKey(password, unb64(meta.salt));
    const privateBytes = new Uint8Array(await open(key, meta.context, "signer", meta.wrappedKey));
    try {
        const signer = await crypto.subtle.importKey("pkcs8", privateBytes, algorithm, false, ["sign"]);
        const verifier = await crypto.subtle.importKey("spki", unb64(meta.publicKey), algorithm, false, ["verify"]);
        const challenge = passwordBytes("zrlog-encrypted-article-key-check");
        if (!await crypto.subtle.verify(signatureAlgorithm, verifier,
            await crypto.subtle.sign(signatureAlgorithm, signer, challenge), challenge)) throw new Error("key mismatch");
        return {metadata, context: meta.context, key, signer};
    } finally { privateBytes.fill(0); }
}

export async function openArticleBodies(session: ArticleSession, article: ArticleEntry) {
    if (article.encryption !== session.metadata) throw new Error("metadata");
    const decoder = new TextDecoder("utf-8", {fatal: true});
    const [content, markdown] = await Promise.all([
        open(session.key, session.context, "content", article.content || ""),
        open(session.key, session.context, "markdown", article.markdown || ""),
    ]);
    return {content: decoder.decode(content), markdown: decoder.decode(markdown)};
}

export async function sealArticle(session: ArticleSession, article: ArticleEntry): Promise<ArticleEntry> {
    const [content, markdown] = await Promise.all([
        seal(session.key, session.context, "content", passwordBytes(article.content || "")),
        seal(session.key, session.context, "markdown", passwordBytes(article.markdown || "")),
    ]);
    const editorType = article.editorType || "markdown";
    const signature = await crypto.subtle.sign(signatureAlgorithm, session.signer, passwordBytes([
        "zrlog-encrypted-article-v1", article.logId || 0,
        article.logId ? article.version : -1, session.metadata, content, markdown, editorType,
    ].join("\n")));
    // Explicit outbound projection: do not spread an editor state containing other plaintext fields.
    return {
        logId: article.logId, version: article.version, title: article.title,
        typeId: article.typeId, alias: article.alias, keywords: article.keywords,
        content, markdown, editorType, encryption: session.metadata,
        encryptionSignature: b64(signature), privacy: true, rubbish: false,
        canComment: false, recommended: false, digest: "", thumbnail: "", arrange_plugin: "",
    };
}

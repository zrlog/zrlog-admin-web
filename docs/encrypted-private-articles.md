# Encrypted private articles (v1, review design)

This is an article storage mode, not a credential manager or another article table. It uses the existing `log.content`, `log.markdown`, `log.extensions`, `log.privacy`, `log.version` and the existing reverse revision history. There are no database migrations or model columns.

- Only the browser derives an AES-256-GCM key (PBKDF2-SHA256, 600,000 iterations, a fresh 16-byte salt per article). The same derivation implementation is shared with encrypted offline writing. Each encrypted field is an opaque `zrlog-encrypted-v1:<base64 IV>:<base64 ciphertext+tag>` string. The browser uses a fresh 96-bit IV each time, and binds the field name and random article context as AAD. Both HTML and Markdown are encrypted, independent of editor type.
- The reserved `extensions.encryption` value contains the versioned metadata JSON string (salt, context, KDF parameters, verification key, encrypted signing key). In v1 this metadata is immutable. The IV is part of every field envelope, including each historical field, rather than mutable only on the current row. This lets existing revision reconstruction work without an additional column.
- An independent P-256 signing key proves possession of the existing unlocked article's key. Its private key is wrapped with the derived AES key and never transmitted unwrapped; the server verifies signatures with the pinned SPKI public key. Signed bytes are UTF-8 newline-separated: protocol marker, article ID (0 for create), expected version (-1 for create), exact metadata JSON string, content envelope, Markdown envelope, editor type. ECDSA uses SHA-256 and the 64-byte IEEE P1363 signature encoding. Ordinary authenticated edits may not replace the registered metadata or supply unsigned/plaintext bodies. The existing optimistic version check is separate. The signature cannot prove the decrypted text's correctness or protect against a compromised server/database administrator.
- Encrypted documents are always private. Generated summary, plaintext search column, thumbnail, arrangement, public publication, and regular draft paths are disabled. Title/category/tags/alias remain readable metadata; do not put secrets there. The knowledge and assistant paths exclude encrypted content. Ordinary server preview and ordinary server rollback reject encrypted input; the unlocked browser can preview or load a historical ciphertext and sign it as a new revision.
- The protected editor is mounted instead of the ordinary editor (which has plaintext draft persistence and network-assisted features). It uses one passphrase flow for editing and preview, non-extractable Web Crypto keys and in-memory opened data. Preview reconstructs formatting without active elements or resource attributes. Existing unlocked articles can be autosaved directly as encrypted revisions; new articles and first conversion require an explicit save. A dirty editor is not silently discarded. Attachments and offline editing are not supported by this path.
- First conversion of an existing article clears prior revision rows and server drafts without generating a reverse patch of old plaintext. Both JDBC and WebAPI use the existing article write lock and version check, and the normal repository write path: purge old revision rows and drafts, retire publication receipts, then conditionally advance the article version only when the old version and owner still match and these records are clear. A cleanup or compare-and-set failure leaves the body unconverted, although completed WebAPI cleanup steps cannot be rolled back; retry after checking the current version. New encrypted articles and signed updates use the existing storage path. The current browser's known old draft cache is cleared on successful conversion. Past copies on other devices, backup snapshots, old published/static output and database files/journals may still contain old plaintext; deleting active rows is not secure erasure. Rotate exposed credentials at their issuer.
- Password changes/recovery are not implemented. Strong independent passphrases are essential against offline guessing. An attacker serving modified app code can capture unlocked data; do not consider this a replacement for an OS-backed credential manager.

## Review checks

Use synthetic content only. Test wrong password, distinct IVs, tampering, signature/version rejection, immutable public key, conversion rollback, empty plaintext search/summary, and fresh-browser recovery of a previous revision. Verify actual browser request bodies, storage and exports with distinct markers in HTML and Markdown. Verify on each supported data adapter before expanding conversion support. Run:

```sh
node --test scripts/test-encrypted-article-crypto.mjs # Node >=22.18
./mvnw -pl zrlog-admin-content -am -Dtest=EncryptedArticleTest -Dsurefire.failIfNoSpecifiedTests=false test
cd zrlog-admin-web-ui/src/main/frontend && yarn type-check
```

### Body-only editing and list preview

The encrypted article uses the ordinary edit frame and heading. Title, category,
tags, and history controls remain visible while the body is locked. The metadata
is read-only until the browser has proved possession of the signing key; it does
not become encrypted. The unlocked body uses the same CodeMirror editing engine,
without the ordinary draft/cache, upload, AI, or automatic network preview paths.
The article-list preview opens the existing drawer and obtains the current stored
article through the authenticated edit-data API. It uses the same client-side
password component, renders only an inert, resource-free preview, and discards the
unlocked preview when the drawer closes. Reopening the drawer requires the password
again. An encrypted article is not passed to the ordinary PDF export.

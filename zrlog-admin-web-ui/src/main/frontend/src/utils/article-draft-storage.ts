import {getSsDate} from "../base/SsData";

export type TabArticleDraft = {
    article: unknown;
    meta: unknown;
    revision?: string;
    source?: { key: string; revision?: string; article?: unknown };
    merge?: unknown;
};

// Separate durable slots prevent one tab's save or cleanup from erasing another tab's offline work.
const prefix = () => `${window.location.host}_article_drafts_${getSsDate().key || "anonymous"}:`;
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const owner = () => {
    const key = `${prefix()}owner`;
    let id = sessionStorage.getItem(key);
    if (!id) {
        id = newId();
        sessionStorage.setItem(key, id);
    }
    return id;
};
// A duplicated tab inherits sessionStorage, even the old tab's owner. Each live document
// writes its own slot. The session pointer is only a reference to the last saved revision.
const documentId = newId();
const sessionKey = (articleKey: string) => `${prefix()}${owner()}:${articleKey}`;
export const articleTabStorageKey = (articleKey: string) => `${prefix()}${owner()}.${documentId}:${articleKey}`;

export const readStoredArticleDraft = (key: string): TabArticleDraft | undefined => {
    if (!key.startsWith(prefix())) return;
    try {
        const value = JSON.parse(localStorage.getItem(key) || "null");
        if (value && typeof value === "object" && value.article) return value;
    } catch (error) {
        console.error(error);
    }
};

const inherited = (articleKey: string) => {
    const pointer = sessionKey(articleKey);
    const saved = sessionStorage.getItem(pointer);
    if (!saved) {
        const legacy = readStoredArticleDraft(pointer);
        if (legacy) return {key: pointer, entry: legacy};
        return;
    }
    try {
        const {key, revision} = JSON.parse(saved);
        if (typeof key !== "string" || !key.endsWith(":" + articleKey) || key === articleTabStorageKey(articleKey)) return;
        const entry = readStoredArticleDraft(key);
        if (entry && entry.revision === revision) return {key, entry};
    } catch {
        // A malformed pointer must not select a different local draft.
    }
};

export const readTabArticleDraft = (articleKey: string) =>
    readStoredArticleDraft(articleTabStorageKey(articleKey)) ?? inherited(articleKey)?.entry;

const storeDraft = (key: string, entry: TabArticleDraft) => {
    try {
        localStorage.setItem(key, JSON.stringify(entry));
        return true;
    } catch (error) {
        console.error(error);
        return false;
    }
};

const sourceOf = (key: string, entry: TabArticleDraft) =>
    entry.revision ? {key, revision: entry.revision} : {key, article: entry.article};

export const writeTabArticleDraft = (articleKey: string, entry: TabArticleDraft, selecting = false) => {
    const key = articleTabStorageKey(articleKey);
    const previous = !selecting && inherited(articleKey);
    const source = previous ? sourceOf(previous.key, previous.entry) : entry.source;
    const revision = newId();
    if (!storeDraft(key, {...entry, source, revision})) return false;
    try {
        sessionStorage.setItem(sessionKey(articleKey), JSON.stringify({key, revision}));
    } catch {
        // The draft can still be opened from the dashboard after reloading.
    }
    const older = previous && unchangedSource(previous.entry, articleKey);
    if (older && older.key !== key && older.key !== previous.key) removeStoredArticleDraft(older.key);
    return true;
};

const unchangedSource = (entry: TabArticleDraft, articleKey: string) => {
    const ref = entry.source;
    if (!ref || typeof ref.key !== "string" || !ref.key.endsWith(":" + articleKey)) return;
    const source = readStoredArticleDraft(ref.key);
    if (!source || source.revision !== ref.revision) return;
    if (!ref.revision && JSON.stringify(source.article) !== JSON.stringify(ref.article)) return;
    return {key: ref.key, entry: source};
};

export const listTabArticleDrafts = () => {
    const entries: Array<{ key: string; articleKey: string; entry: TabArticleDraft }> = [];
    const superseded = new Set<string>();
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith(prefix())) continue;
        const entry = readStoredArticleDraft(key);
        if (!entry) continue;
        const articleKey = key.slice(key.lastIndexOf(":") + 1);
        const source = unchangedSource(entry, articleKey);
        if (source) superseded.add(source.key);
        entries.push({key, articleKey, entry});
    }
    return entries.filter(item => !superseded.has(item.key));
};

export const selectTabArticleDraft = (key: string, articleKey: string) => {
    const entry = readStoredArticleDraft(key);
    if (!entry || !key.endsWith(":" + articleKey) || key === articleTabStorageKey(articleKey)) return;
    const current = readTabArticleDraft(articleKey);
    if (inherited(articleKey)?.key === key) return;
    // A reload can repeat the same recovery URL after the writer has made more changes.
    if (current?.source?.key === key) return;
    if (current) {
        // Opening another recovery in this tab must leave its current work accessible.
        if (!storeDraft(prefix() + newId() + ":" + articleKey, current)) return;
    }
    const copied = writeTabArticleDraft(articleKey, {...entry, source: sourceOf(key, entry)}, true);
    // Keep one recovery source. Older unchanged copies would consume the quota on repeated opens.
    const older = copied && unchangedSource(entry, articleKey);
    if (older && older.key !== key) removeStoredArticleDraft(older.key);
};

export const removeStoredArticleDraft = (key: string) => {
    const articleKey = key.slice(key.lastIndexOf(":") + 1);
    let current = readStoredArticleDraft(key);
    while (current) {
        localStorage.removeItem(key);
        const source = unchangedSource(current, articleKey);
        if (!source) break;
        key = source.key;
        current = source.entry;
    }
};

export const removeTabArticleDraft = (articleKey: string) => {
    const key = articleTabStorageKey(articleKey);
    const own = readStoredArticleDraft(key);
    const previous = !own && inherited(articleKey);
    const entry = previous ? previous.entry : own;
    removeStoredArticleDraft(previous ? previous.key : key);
    sessionStorage.removeItem(sessionKey(articleKey));
    return entry;
};

/** Irreversible conversion removes every local recovery slot for this article, including old tabs' slots. */
export const purgeArticleDraftsForEncryption = (articleKey: string) => {
    for (const storage of [localStorage, sessionStorage]) {
        const keys = Array.from({length: storage.length}, (_, index) => storage.key(index));
        for (const key of keys) {
            if (key?.startsWith(prefix()) && key.endsWith(":" + articleKey)) storage.removeItem(key);
        }
    }
};

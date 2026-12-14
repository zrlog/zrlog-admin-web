export type OfflineText = {
    account: number;
    article: number;
    title: string;
    version: number;
    draftId?: number;
    draftVersion?: number;
    base: string;
    markdown: string;
};

export type SealedCopy = {
    id: string;
    salt: Uint8Array<ArrayBuffer>;
    iv: Uint8Array<ArrayBuffer>;
    revision: number;
    modified: number;
    ciphertext: ArrayBuffer;
};

export type OpenCopy = { record: SealedCopy; text: OfflineText; key: CryptoKey };

const random = (size: number) => crypto.getRandomValues(new Uint8Array(size));
const bytes = (text: string) => new TextEncoder().encode(text);
const scope = () => location.pathname.replace(/\/admin\/(?:index|article-edit)?(?:\.html)?$/, "/admin/");
const identity = (id: string, revision: number) => bytes(JSON.stringify([scope(), id, revision]));

async function derive(secret: string, salt: SealedCopy["salt"]) {
    const material = await crypto.subtle.importKey("raw", bytes(secret), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
        {name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt},
        material, {name: "AES-GCM", length: 256}, false, ["encrypt", "decrypt"]
    );
}

async function seal(text: OfflineText, key: CryptoKey, id: string, salt: SealedCopy["salt"], revision: number) {
    const iv = random(12);
    const ciphertext = await crypto.subtle.encrypt(
        {name:"AES-GCM", iv, additionalData:identity(id, revision)}, key, bytes(JSON.stringify(text))
    );
    const record = {id, salt, iv, ciphertext, revision, modified:Date.now()};
    return {record, text, key};
}

export async function unlock(record: SealedCopy, secret: string): Promise<OpenCopy> {
    const key = await derive(secret, record.salt);
    const data = await crypto.subtle.decrypt(
        {name:"AES-GCM", iv:record.iv, additionalData:identity(record.id, record.revision)}, key, record.ciphertext
    );
    const text: OfflineText = JSON.parse(new TextDecoder().decode(data));
    if (typeof text.markdown !== "string" || typeof text.base !== "string" ||
        typeof text.title !== "string" || record.id !== copyId(text.account, text.article)) throw new Error();
    return {key, record, text};
}

export const copyId = (account: number, article: number) => account + "." + article;
export class CopyConflict extends Error {}
export const isQuotaError = (error: unknown) => error instanceof DOMException && error.name === "QuotaExceededError";

const store = "copies";
function transaction<T>(mode: IDBTransactionMode, run: (db: IDBObjectStore, done: (out: T) => void) => void) {
    return new Promise<T>((resolve, reject) => {
        const request = indexedDB.open("zrlog-offline-v1:" + scope(), 1);
        request.onupgradeneeded = () => request.result.createObjectStore(store, {keyPath:"id"});
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            const db = request.result;
            try {
                const tx = db.transaction(store, mode);
                let result: T;
                tx.oncomplete = () => resolve(result);
                tx.onabort = () => reject(tx.error || new CopyConflict());
                run(tx.objectStore(store), value => { result = value; });
            } catch (error) {
                reject(error);
            } finally {
                db.close();
            }
        };
    });
}

export function listCopies() {
    return transaction<SealedCopy[]>("readonly", (db, done) => {
        const all = db.getAll();
        all.onsuccess = () => done(all.result.sort((a,b) => b.modified - a.modified));
    });
}

export function getCopy(id: string) {
    return transaction<SealedCopy | undefined>("readonly", (db, done) => {
        const row = db.get(id);
        row.onsuccess = () => done(row.result);
    });
}

// Compare the nonce too: deletion and re-creation both start at revision one.
function commit(id: string, previous?: SealedCopy, next?: SealedCopy) {
    return transaction<void>("readwrite", (db, done) => {
        const row = db.get(id);
        row.onsuccess = () => {
            const saved: SealedCopy | undefined = row.result;
            if (previous ? (!saved || previous.revision !== saved.revision ||
                !previous.iv.every((byte, i) => byte === saved.iv[i])) : !!saved) {
                db.transaction.abort();
                return;
            }
            if (next) db.put(next);
            else db.delete(id);
            done();
        };
    });
}

export async function createCopy(text: OfflineText, secret: string) {
    if (secret.length < 10 || !text.account || !text.article) throw new Error();
    const salt = random(16);
    const id = copyId(text.account, text.article);
    const copy = await seal(text, await derive(secret, salt), id, salt, 1);
    await commit(id, undefined, copy.record);
    return copy;
}

export async function updateCopy(copy: OpenCopy, markdown: string) {
    const {record, text, key} = copy;
    const next = await seal({...text, markdown}, key, record.id, record.salt, record.revision+1);
    await commit(record.id, record, next.record);
    return next;
}

export const deleteCopy = (copy: OpenCopy) => commit(copy.record.id, copy.record);

export function writerReady(): Promise<boolean> {
    const controller = navigator.serviceWorker?.controller;
    if (!controller) return Promise.resolve(false);
    return new Promise(resolve => {
        const channel = new MessageChannel();
        const finish = (available: boolean) => {
            channel.port1.close();
            resolve(available);
        };
        const timer = window.setTimeout(() => finish(false), 2500);
        channel.port1.onmessage = event => {
            clearTimeout(timer);
            finish(event.data === true);
        };
        controller.postMessage("zrlog-offline-writer", [channel.port2]);
    });
}

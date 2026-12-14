// One key per attempt keeps concurrent tabs from replacing one another's recovery pointers.
const lifetime = 7 * 24 * 60 * 60 * 1000;
const validId = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export type PendingPublication = {
    publishId: string;
    articleId: number;
    startedAt: number;
};

function prefix(owner: number) {
    return "zrlog.publication/" + encodeURIComponent(new URL(document.baseURI).pathname) + "/" + owner + "/";
}

export function rememberPublication(owner: number, publishId: string, articleId = 0) {
    if (!Number.isSafeInteger(owner) || owner <= 0 || !validId.test(publishId)) return;
    try {
        localStorage.setItem(prefix(owner) + publishId, JSON.stringify({articleId, startedAt: Date.now()}));
    } catch {
        // Publication must still work with storage disabled or full.
    }
}

export function forgetPublication(owner: number, publishId: string) {
    try {
        localStorage.removeItem(prefix(owner) + publishId);
    } catch {
        // Storage can become unavailable between submission and acknowledgement.
    }
}

export function pendingPublications(owner: number): PendingPublication[] {
    const entries: PendingPublication[] = [];
    if (!Number.isSafeInteger(owner) || owner <= 0) return entries;
    try {
        const start = prefix(owner);
        for (const key of Object.keys(localStorage)) {
            if (!key.startsWith(start)) continue;
            const publishId = key.slice(start.length);
            if (!validId.test(publishId)) continue;
            try {
                const {articleId, startedAt} = JSON.parse(localStorage.getItem(key) || "null");
                if (Number.isSafeInteger(articleId) && articleId >= 0 && Number.isSafeInteger(startedAt)
                    && startedAt > Date.now() - lifetime && startedAt <= Date.now() + 60000) {
                    entries.push({publishId, articleId, startedAt});
                    continue;
                }
            } catch {
                // Invalid records have no authority over editor content or network destinations.
            }
            forgetPublication(owner, publishId);
        }
    } catch {
        return [];
    }
    return entries.sort((a,b) => b.startedAt - a.startedAt);
}

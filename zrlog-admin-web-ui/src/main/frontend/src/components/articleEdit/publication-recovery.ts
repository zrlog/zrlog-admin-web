import type { AxiosInstance } from "axios";
import type { ArticleEditInfo } from "./index.types";
import type { ApiResponse } from "../../type";
import type { PendingPublication } from "./pending-publications";

export type Publication = {
    publishId: string;
    articleId: number;
    version: number;
    current: boolean;
    retryable?: boolean;
    staticStatus: "saving" | "rejected" | "running" | "failed" | "success" | "not-required";
};

const pause = (ms: number, signal?: AbortSignal) => new Promise<void>(resolve => {
    const finish = () => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", finish);
        resolve();
    };
    const timer = setTimeout(finish, ms);
    signal?.addEventListener("abort", finish, {once: true});
});

export async function checkPendingPublication(
    api: AxiosInstance, pending: PendingPublication, owner: number, session: string,
    active: () => boolean, retry = false
) {
    const config = { showError: false, timeout: 5000 };
    const user = (await api.get("/api/admin/user/info", config)).data;
    if (!session || user.error !== 0 || user.data?.userId !== owner || user.data?.key !== session || !active()) return;
    const {publishId, articleId} = pending;
    const row = await readPublication(api, publishId);
    if (!row || !active() || row.staticStatus === "saving" || row.staticStatus === "rejected") return row;
    if (!Number.isSafeInteger(row.articleId) || row.articleId <= 0 || (articleId && articleId !== row.articleId)) return;
    if (!retry || !row.current || !(row.staticStatus === "failed" || row.retryable)) return row;
    const {data} = await api.post<ApiResponse<Publication>>("/api/admin/article/retryPublication", {}, {
        ...config, params: {publishId},
    });
    if (data.error || !active() || data.data?.publishId !== publishId || data.data.articleId !== row.articleId
        || data.data.version !== row.version) return;
    return data.data;
}

export async function readPublication(api: AxiosInstance, publishId: string, signal?: AbortSignal) {
    const config = { params: { publishId }, showError: false, timeout: 4000, signal };
    const { data } = await api.get<ApiResponse<Publication>>("/api/admin/article/publication", config);
    return !data.error && data.data?.publishId === publishId ? data.data : undefined;
}

// Never replay a write, even when the stream ended before the first event.
export async function recoverPublication(api: AxiosInstance, publishId: string, expectedId?: number, signal?: AbortSignal) {
    for (const delay of [0, 400, 1000, 2000]) {
        if (signal?.aborted) return;
        if (delay) await pause(delay, signal);
        if (signal?.aborted) return;
        const saved = await readPublication(api, publishId, signal).catch(() => undefined);
        if (signal?.aborted) return;
        if (!saved || saved.staticStatus === "saving") continue;
        if (!saved.current || saved.articleId <= 0 || (expectedId && expectedId !== saved.articleId)) return;
        const config = { params: { id: saved.articleId }, showError: false, timeout: 5000, signal };
        const { data } = await api.get<ApiResponse<ArticleEditInfo>>("/api/admin/article-edit", config);
        const article = data.data?.article;
        if (data.error || !article || article.logId !== saved.articleId || article.version !== saved.version ||
            article.rubbish || article.privacy) return;
        return { ...data, data: { ...data.data, publication: saved } };
    }
}

export async function followStaticSync(api: AxiosInstance, initial: Publication, active: () => boolean) {
    let status = initial;
    const until = Date.now() + 60000;
    let delay = 500;
    while (status.staticStatus === "running" && active() && Date.now() < until) {
        await pause(delay);
        if (!active()) return;
        delay = Math.min(4000, delay * 2);
        const next = await readPublication(api, initial.publishId).catch(() => undefined);
        if (!next) continue;
        if (next.articleId !== initial.articleId || next.version !== initial.version || !next.current) return;
        status = next;
    }
    if (!active() || !status.current) return;
    if (status.staticStatus === "success" || status.staticStatus === "not-required" || status.staticStatus === "failed")
        return status.staticStatus;
}

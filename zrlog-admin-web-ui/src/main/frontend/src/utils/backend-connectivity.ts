// A browser with only a loopback interface reports offline even when the blog is running.
let reachable = false;
let lostConnection: (() => void) | undefined;

export const isOffline = () => !navigator.onLine && !reachable;

export const reportTransportFailure = () => {
    if (!navigator.onLine) lostConnection?.();
};

const checkBackend = async (url: string, signal: AbortSignal) => {
    const response = await fetch(url, {
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        redirect: "error",
        signal,
    });
    if (response.status !== 200 || response.redirected) return false;
    const result = await response.json();
    return result?.error === 0 && result.data !== null && typeof result.data === "object" && !Array.isArray(result.data);
};

// Owned by the single app provider. Synchronous save guards read the same result as React.
export const observeConnectivity = (getUrl: () => string, changed: (offline: boolean) => void) => {
    let pending: AbortController | undefined;
    let retry: number | undefined;
    const stop = () => {
        window.clearTimeout(retry);
        pending?.abort();
        pending = undefined;
    };
    const update = (available: boolean) => {
        reachable = available;
        changed(isOffline());
    };
    const check = async () => {
        if (pending || navigator.onLine || document.hidden) return;
        window.clearTimeout(retry);
        const attempt = new AbortController();
        pending = attempt;
        const timeout = window.setTimeout(() => attempt.abort(), 4000);
        let available = false;
        try {
            const url = getUrl();
            available = (await checkBackend(url, attempt.signal)) && !attempt.signal.aborted && url === getUrl();
        } catch {
            // Transport failures, redirects and non-API responses leave local draft protection in place.
        } finally {
            window.clearTimeout(timeout);
        }
        if (pending !== attempt) return;
        pending = undefined;
        update(available);
        retry = window.setTimeout(check, 15000);
    };
    const reset = () => {
        stop();
        update(false);
        void check();
    };
    const visibility = () => {
        if (document.hidden) stop();
        else void check();
    };
    lostConnection = () => {
        stop();
        update(false);
        retry = window.setTimeout(check, 15000);
    };
    window.addEventListener("online", reset);
    window.addEventListener("offline", reset);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", visibility);
    reset();
    return () => {
        stop();
        reachable = false;
        lostConnection = undefined;
        window.removeEventListener("online", reset);
        window.removeEventListener("offline", reset);
        window.removeEventListener("focus", check);
        document.removeEventListener("visibilitychange", visibility);
    };
};

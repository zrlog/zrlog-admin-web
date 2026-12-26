import type { AxiosInstance, AxiosRequestConfig } from "axios";
import { useEffect, useRef, useState } from "react";
import type { ApiResponse } from "../type";

export function postThemePreview(
    client: AxiosInstance,
    url: string,
    snapshot: object | undefined,
    signal: AbortSignal
) {
    return client.post<ApiResponse<string | null>>(url, snapshot, {
        signal,
        timeout: 15000,
        showError: false,
    } as AxiosRequestConfig);
}

// Only the current snapshot may be displayed. Undefined means pending, an empty document means unavailable.
export function useThemePreview(client: AxiosInstance | undefined, url: string, snapshot?: object) {
    const api = useRef(client);
    api.current = client;
    const active = !!client;
    const [result, setResult] = useState<{ snapshot: object; html: string }>();
    useEffect(() => {
        setResult(undefined);
        if (!active || !api.current || !snapshot) return;
        const abort = new AbortController();
        postThemePreview(api.current, url, snapshot, abort.signal)
            .then(({ data }) => {
                if (abort.signal.aborted) return;
                const html = data?.error === 0 && typeof data.data === "string" ? data.data : "";
                setResult({ snapshot, html });
            })
            .catch(() => {
                if (!abort.signal.aborted) setResult({ snapshot, html: "" });
            });
        return () => abort.abort();
    }, [active, url, snapshot]);

    return result && result.snapshot === snapshot ? result.html : undefined;
}

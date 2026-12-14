import { Alert, Spin } from "antd";
import type { AxiosInstance } from "axios";
import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { previewDocument, PreviewFrame } from "../preview-frame";
import { getRes } from "../../utils/constants";
import { resolveApplicationServerUrl } from "../../utils/application-server-url";
import type { ArticleEntry } from "./index.types";

type Props = {
    client?: AxiosInstance;
    mobile: boolean;
    article: ArticleEntry;
    content: string;
    children: ReactNode;
};

export default function ThemePreview({ client, article, content, children, mobile }: Props) {
    const res = getRes().articleEdit.publishReview;
    const { logId, title, typeId, alias, keywords, digest, thumbnail, markdown, privacy, recommended } = article;
    const snapshot = useMemo(
        () => ({
            logId,
            title,
            typeId,
            alias,
            keywords,
            digest,
            thumbnail,
            markdown,
            privacy,
            recommended,
            content,
        }),
        [logId, title, typeId, alias, keywords, digest, thumbnail, markdown, privacy, recommended, content]
    );
    const api = useRef(client);
    api.current = client;
    const active = !!client;
    const [result, setResult] = useState<{ snapshot: typeof snapshot; document: string }>();
    useEffect(() => {
        setResult(undefined);
        if (!active || !api.current) return;
        const abort = new AbortController();
        api.current
            .post("/api/admin/article/preview", snapshot, {
                signal: abort.signal,
                timeout: 15000,
                showError: false,
            } as import("axios").AxiosRequestConfig)
            .then(({ data }) => {
                if (abort.signal.aborted) return;
                const html = data?.error === 0 && typeof data.data === "string" && data.data;
                setResult({
                    snapshot,
                    document: html ? previewDocument(html, resolveApplicationServerUrl(undefined, "")) : "",
                });
            })
            .catch(() => {
                if (!abort.signal.aborted) setResult({ snapshot, document: "" });
            });
        return () => abort.abort();
    }, [active, snapshot]);

    if (!active) return <>{children}</>;
    if (result?.snapshot !== snapshot) return <Spin style={{ margin: "auto" }} />;
    if (!result.document)
        return (
            <>
                <Alert type="warning" showIcon title={res.themeFailed} />
                {children}
            </>
        );
    return <PreviewFrame html={result.document} width={mobile ? 390 : 1280} />;
}

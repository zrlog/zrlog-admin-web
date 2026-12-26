import { Alert, Spin } from "antd";
import type { AxiosInstance } from "axios";
import { ReactNode, useMemo } from "react";
import { DESKTOP_PREVIEW_WIDTH, MOBILE_PREVIEW_WIDTH, PreviewFrame } from "../preview-frame";
import { useThemePreview } from "../use-theme-preview";
import { getRes } from "../../utils/constants";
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
    const html = useThemePreview(client, "/api/admin/article/preview", snapshot);

    if (!client) return <>{children}</>;
    if (html === undefined) return <Spin style={{ margin: "auto" }} />;
    if (!html)
        return (
            <>
                <Alert type="warning" showIcon title={res.themeFailed} />
                {children}
            </>
        );
    return <PreviewFrame html={html} width={mobile ? MOBILE_PREVIEW_WIDTH : DESKTOP_PREVIEW_WIDTH} />;
}

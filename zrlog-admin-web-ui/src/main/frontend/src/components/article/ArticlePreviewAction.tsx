import { useAdminScreens } from "../../common/useAdminScreens";
import EditIcon from "@zrlog/ui/icons/edit";
import EyeIcon from "@zrlog/ui/icons/eye";
import { Alert, Button, Drawer, Space, Spin, theme, Tooltip } from "antd";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getRealRouteUrl, getRes } from "../../utils/constants";
import { getAppState } from "../../base/ConfigProviderApp";
import ArticlePreviewSnapshot from "./article-preview-snapshot";
import { markdownToHtmlSyncWithCallback } from "@zrlog/editor/dist/editor/utils/marked-utils";
import { ArticlePdfAction } from "./ArticlePdfAction";
import {getErrorMessage, getResponseMessage, ApiResponseError} from "../../utils/error-message";
import {useAxiosBaseInstance} from "../../base/AppBase";
import type {ArticleEntry} from "../articleEdit/index.types";
import {encryptedArticle} from "../articleEdit/encryption/article-crypto";
import EncryptedPreviewBody from "./encrypted-preview-body";

export type ArticlePrintableEntry = {
    title: string;
    markdown?: string;
    digest?: string;
    keywords?: string;
};

export type ArticleListEntry = ArticlePrintableEntry & {
    id: number;
    privacy?: boolean;
    typeName?: string;
    encryption?: string;
};

export const ArticlePreviewAction = ({ article, offline = false }: { article: ArticleListEntry; offline?: boolean }) => {
    const [visible, setVisible] = useState(false);
    const [previewHtml, setPreviewHtml] = useState("");
    const [detail, setDetail] = useState<ArticleEntry>();
    const [loading, setLoading] = useState(false);
    const [failed, setFailed] = useState("");
    const sequence = useRef(0);
    const api = useAxiosBaseInstance();
    useEffect(() => () => {sequence.current++;}, []);
    const screens = useAdminScreens();
    const { token } = theme.useToken();
    const isMobile = !screens.md;
    const drawerWidth = screens.lg ? 800 : screens.md ? 640 : "100%";
    const previewTitle = detail?.title || article.title || getRes().preview;
    const protectedBody = detail ? encryptedArticle(detail) : encryptedArticle(article);
    const printable = detail || article;

    const handlePreview = async () => {
        const current = ++sequence.current;
        setVisible(true);
        setDetail(undefined);
        setPreviewHtml("");
        setFailed("");
        setLoading(true);
        try {
            // Re-read the authoritative article before rendering. A list row may be stale
            // after conversion, and its markdown alone cannot supply encryption metadata.
            if (offline) {
                if (protectedBody) throw new ApiResponseError(getRes().articleEdit.encryption.previewUnavailable);
                const html = markdownToHtmlSyncWithCallback(article.markdown || "", next => {
                    if (sequence.current === current) setPreviewHtml(next);
                });
                if (sequence.current === current) setPreviewHtml(html);
                return;
            }
            const {data: response} = await api.get("/api/admin/article-edit", {params: {id: article.id}, showError: false} as any);
            const next: ArticleEntry | undefined = response.data?.article;
            if (response.error || !next || Number(next.logId) !== Number(article.id)) throw new ApiResponseError(getResponseMessage(response) || getRes().error.requestFailed);
            if (sequence.current !== current) return;
            setDetail(next);
            if (!encryptedArticle(next)) {
                const html = markdownToHtmlSyncWithCallback(next.markdown || "", value => {
                    if (sequence.current === current) setPreviewHtml(value);
                });
                setPreviewHtml(html);
            }
        } catch (failure) {
            if (sequence.current === current) setFailed(failure instanceof ApiResponseError ? failure.message : getErrorMessage(failure, getRes().error.requestFailed));
        } finally {
            if (sequence.current === current) setLoading(false);
        }
    };
    const closePreview = () => {
        sequence.current++;
        setVisible(false);
        setDetail(undefined);
        setPreviewHtml("");
        setFailed("");
        setLoading(false);
    };

    return (
        <>
            <Tooltip title={getRes().preview}>
                <Button
                    type="text"
                    size="small"
                    title={getRes().preview}
                    icon={<EyeIcon style={{ color: getAppState().colorPrimary }} />}
                    onClick={handlePreview}
                />
            </Tooltip>

            <Drawer
                title={<span title={previewTitle}>{previewTitle}</span>}
                closable={{ placement: "end", "aria-label": getRes().common.close }}
                extra={
                    <Space size={4} wrap>
                        {!loading && !failed && !protectedBody && <ArticlePdfAction article={printable} buttonSize="middle" buttonType="link" showText />}
                        <Link to={getRealRouteUrl("/article-edit?id=" + article.id)}>
                            <Button style={{ height: "auto" }} type="link" icon={<EditIcon />}>
                                {getRes().edit}
                            </Button>
                        </Link>
                    </Space>
                }
                width={drawerWidth}
                onClose={closePreview}
                open={visible}
                styles={{
                    header: isMobile
                        ? {
                              display: "grid",
                              gridTemplateColumns: "minmax(0, 1fr) auto",
                              rowGap: token.marginXS,
                          }
                        : undefined,
                    title: {
                        minWidth: 0,
                        display: "-webkit-box",
                        WebkitBoxOrient: "vertical",
                        WebkitLineClamp: 2,
                        overflow: "hidden",
                        overflowWrap: "anywhere",
                    },
                    extra: isMobile ? { gridColumn: "1 / -1", gridRow: 2, justifySelf: "end", minWidth: 0 } : undefined,
                    close: isMobile ? { gridColumn: 2, gridRow: 1, alignSelf: "start" } : undefined,
                    body: { height: "100%", marginBottom: 24 },
                }}
            >
                {visible && <ArticlePreviewSnapshot
                    htmlContent={previewHtml}
                    body={loading ? <Spin/> : failed ? <Alert type="error" showIcon message={failed}
                        action={<Button size="small" onClick={handlePreview}>{getRes().common.retry}</Button>}/>
                        : protectedBody && detail ? <EncryptedPreviewBody key={`${detail.logId}:${detail.version}`} article={detail}/>
                            : undefined}
                    dark={getAppState().dark}
                    tagText={article.typeName}
                    digest={loading || failed || protectedBody ? undefined : printable.digest}
                    digestLabel={getRes().article.previewSnapshot.digest}
                    keywords={printable.keywords}
                    keywordsLabel={getRes().article.previewSnapshot.keywords}
                    emptyDescription={getRes().article.previewSnapshot.empty}
                />}
            </Drawer>
        </>
    );
};

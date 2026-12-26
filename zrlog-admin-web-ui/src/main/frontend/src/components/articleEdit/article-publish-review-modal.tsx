import { Alert, Button, Grid, Modal, Popconfirm, Segmented, Space, Switch, Tooltip, Typography } from "antd";
import type { AxiosInstance } from "axios";
import ThemePreview from "./theme-preview";
import { DESKTOP_PREVIEW_WIDTH, MOBILE_PREVIEW_WIDTH } from "../preview-frame";
import Input from "@zrlog/ui/antd/Input";
import SuccessIcon from "@zrlog/ui/icons/success";
import ErrorIcon from "@zrlog/ui/icons/error";
import DesktopIcon from "@zrlog/ui/icons/desktop";
import EditIcon from "@zrlog/ui/icons/edit";
import AlertIcon from "@zrlog/ui/icons/alert";
import MobileIcon from "@zrlog/ui/icons/mobile";

import { useTheme } from "antd-style";
import { FunctionComponent, useEffect, useMemo, useRef, useState } from "react";
import { markdownToHtmlSyncWithCallback } from "@zrlog/editor/dist/editor/utils/marked-utils";
import { getAppState } from "../../base/ConfigProviderApp";
import { getRes } from "../../utils/constants";
import ArticlePreviewSnapshot from "../article/article-preview-snapshot";
import { ArticleEntry } from "./index.types";
import MarkdownDiffView from "./markdown-diff-view";
import {
    ArticlePublishReviewCheck,
    ArticlePublishReviewField,
    ArticlePublishReviewTarget,
    ArticlePublishTypeOption,
    buildArticlePublishReview,
} from "./article-publish-review";

type ArticlePublishReviewModalProps = {
    client?: AxiosInstance;
    open: boolean;
    previewOnly?: boolean;
    article: ArticleEntry;
    published?: ArticleEntry;
    onSchedule?: (publishAt: number) => Promise<boolean>;
    onDiscard?: () => Promise<boolean>;
    typeOptions: ArticlePublishTypeOption[];
    offline: boolean;
    draftAiPending: boolean;
    saving: boolean;
    contentConflict: boolean;
    getContainer?: () => HTMLElement;
    onOpenChange: (open: boolean) => void;
    onLocate: (target: ArticlePublishReviewTarget) => void;
    onConfirm: (publishAt?: number) => Promise<boolean>;
};

const CHECKLIST_WIDTH = 320;

type PreviewMode = "desktop" | "mobile" | "changes";

const ArticlePublishReviewModal: FunctionComponent<ArticlePublishReviewModalProps> = ({
    client,
    open,
    previewOnly = false,
    article,
    published,
    onSchedule,
    onDiscard,
    typeOptions,
    offline,
    draftAiPending,
    saving,
    contentConflict,
    getContainer,
    onOpenChange,
    onLocate,
    onConfirm,
}) => {
    const theme = useTheme();
    const screens = Grid.useBreakpoint();
    const res = getRes().articleEdit.publishReview;
    const [discardFailed, setDiscardFailed] = useState(false);
    const [scheduleFailed, setScheduleFailed] = useState(false);
    const revision = published && article.rubbish && published.logId === article.logId ? published : undefined;
    const comparison = (entry: ArticleEntry) =>
        [
            entry.title,
            res.fields.category +
                " · " +
                (typeOptions.find((type) => type.value === entry.typeId)?.label || entry.typeId || ""),
            res.fields.alias + " · " + (entry.alias || ""),
            res.fields.digest + " · " + (entry.digest || ""),
            res.fields.tags + " · " + (entry.keywords || ""),
            res.fields.cover + " · " + (entry.thumbnail || ""),
            ...(["canComment", "recommended", "privacy", "arrange_plugin"] as const)
                .filter((field) =>
                    field === "arrange_plugin"
                        ? (published?.[field] || "") !== (article[field] || "")
                        : Boolean(published?.[field]) !== Boolean(article[field])
                )
                .map((field) => {
                    const value =
                        field === "arrange_plugin" ? entry[field] || "" : entry[field] ? getRes().yes : getRes().no;
                    return getRes().articleEdit.version.fields[field] + " · " + value;
                }),
            "",
            entry.markdown ?? entry.content ?? "",
        ].join("\n");
    const timing = getRes().articleEdit.publication;
    const [publishLater, setPublishLater] = useState(false);
    const [publicationTime, setPublicationTime] = useState("");
    const publishAt = publicationTime ? new Date(publicationTime).getTime() : undefined;
    const canSchedule =
        !previewOnly && !article.privacy && (revision ? !!onSchedule : article.rubbish || !article.logId);
    const invalidPublicationTime =
        publishLater && (!canSchedule || !publishAt || !Number.isFinite(publishAt) || publishAt <= Date.now());
    useEffect(() => {
        if (open) {
            setDiscardFailed(false);
            setScheduleFailed(false);
            setPublishLater(false);
            setPublicationTime("");
        }
    }, [open]);
    const [previewMode, setPreviewMode] = useState<PreviewMode>("desktop");
    const [useSiteTheme, setUseSiteTheme] = useState(false);
    useEffect(() => {
        if (!open || offline) setUseSiteTheme(false);
    }, [open, offline, article.logId]);
    const [previewHtml, setPreviewHtml] = useState(article.content || "");
    const [confirming, setConfirming] = useState(false);
    const confirmingRef = useRef(false);
    const review = useMemo(() => buildArticlePublishReview(article, typeOptions), [article, typeOptions]);
    const borderSecondary = `${theme.lineWidth}px ${theme.lineType} ${theme.colorBorderSecondary}`;

    useEffect(() => {
        if (!open) {
            return;
        }
        setPreviewMode(screens.md === false ? "mobile" : "desktop");
        const nextHtml = markdownToHtmlSyncWithCallback(
            article.markdown || "",
            (renderedHtml) => setPreviewHtml(renderedHtml || article.content || ""),
            { linkPreview: false }
        );
        setPreviewHtml(nextHtml || article.content || "");
    }, [article.content, article.markdown, open]);

    const fieldLabel = (field: ArticlePublishReviewField) => {
        switch (field) {
            case "title":
                return res.fields.title;
            case "category":
                return res.fields.category;
            case "markdown":
                return res.fields.markdown;
            case "alias":
                return res.fields.alias;
            case "digest":
                return res.fields.digest;
            case "tags":
                return res.fields.tags;
            case "cover":
                return res.fields.cover;
        }
    };

    const checkDetail = (check: ArticlePublishReviewCheck) => {
        if (check.status === "ready") {
            if (check.field === "title") {
                return article.title.trim();
            }
            if (check.field === "category") {
                return review.categoryLabel || res.ready;
            }
            return res.ready;
        }
        switch (check.field) {
            case "title":
                return res.details.titleMissing;
            case "category":
                return res.details.categoryMissing;
            case "markdown":
                return res.details.markdownMissing;
            case "alias":
                return res.details.aliasMissing;
            case "digest":
                return res.details.digestMissing;
            case "tags":
                return res.details.tagsMissing;
            case "cover":
                return res.details.coverMissing;
        }
    };

    const statusIcon = (check: ArticlePublishReviewCheck) => {
        if (check.status === "blocker") {
            return <ErrorIcon style={{ color: theme.colorError }} />;
        }
        if (check.status === "warning") {
            return <AlertIcon style={{ color: theme.colorWarning }} />;
        }
        return <SuccessIcon style={{ color: theme.colorSuccess }} />;
    };

    const handleCancel = () => {
        if (!confirmingRef.current) {
            onOpenChange(false);
        }
    };

    const handleConfirm = async () => {
        if (
            confirmingRef.current ||
            saving ||
            offline ||
            draftAiPending ||
            contentConflict ||
            review.blockers.length > 0 ||
            invalidPublicationTime
        ) {
            return;
        }
        confirmingRef.current = true;
        setConfirming(true);
        try {
            if (publishLater && published) {
                try {
                    if (onSchedule && publishAt && (await onSchedule(publishAt))) onOpenChange(false);
                    else setScheduleFailed(true);
                } catch {
                    setScheduleFailed(true);
                }
            } else if (await onConfirm(publishLater ? publishAt : undefined)) {
                onOpenChange(false);
            }
        } finally {
            confirmingRef.current = false;
            setConfirming(false);
        }
    };

    const handleLocate = (target: ArticlePublishReviewTarget) => {
        onOpenChange(false);
        onLocate(target);
    };

    const confirmDisabled =
        !previewOnly &&
        (offline ||
            draftAiPending ||
            contentConflict ||
            saving ||
            review.blockers.length > 0 ||
            invalidPublicationTime);
    const blockingText = previewOnly
        ? undefined
        : offline
        ? res.offline
        : draftAiPending
        ? res.aiPending
        : contentConflict
        ? res.contentConflict
        : review.blockers.length > 0
        ? res.blocked
        : undefined;
    const previewFrameWidth = previewMode === "mobile" ? MOBILE_PREVIEW_WIDTH : "100%";
    // Let the desktop theme reach its full viewport before scaling it to fit smaller windows.
    const dialogWidth =
        useSiteTheme && previewMode === "desktop"
            ? DESKTOP_PREVIEW_WIDTH + CHECKLIST_WIDTH + theme.marginLG + 2 * (theme.paddingLG + theme.lineWidth)
            : 1080;

    return (
        <Modal
            title={previewOnly ? res.contentPreview : res.title}
            open={open}
            onCancel={handleCancel}
            onOk={() => void handleConfirm()}
            okText={publishLater ? timing.schedulePublication : res.confirm}
            cancelText={getRes().common.cancel}
            footer={
                previewOnly ? (
                    <Button type="primary" onClick={handleCancel}>
                        {getRes().common.close}
                    </Button>
                ) : undefined
            }
            okButtonProps={{ disabled: confirmDisabled }}
            cancelButtonProps={{ disabled: confirming }}
            confirmLoading={confirming}
            closable={!confirming}
            keyboard={!confirming}
            maskClosable={!confirming}
            width={screens.lg ? dialogWidth : "calc(100vw - 24px)"}
            style={screens.lg ? undefined : { top: 8, paddingBottom: 8 }}
            getContainer={getContainer}
            destroyOnHidden
            styles={{
                body: {
                    maxHeight: screens.lg ? "72vh" : "calc(100dvh - 156px)",
                    overflowY: "auto",
                },
            }}
        >
            <Space direction="vertical" size={theme.margin} style={{ display: "flex" }}>
                {canSchedule && (
                    <Space direction="vertical" style={{ width: "100%" }}>
                        <Typography.Text strong>{timing.publicationTime}</Typography.Text>
                        <Segmented
                            value={publishLater ? "later" : "now"}
                            options={[
                                { value: "now", label: timing.publishNow },
                                { value: "later", label: timing.publishLater },
                            ]}
                            onChange={(value) => {
                                setScheduleFailed(false);
                                setPublishLater(value === "later");
                            }}
                            disabled={saving || confirming}
                        />
                        {publishLater && (
                            <>
                                <Input
                                    type="datetime-local"
                                    aria-label={timing.publicationTime}
                                    value={publicationTime}
                                    onChange={(event) => setPublicationTime(event.target.value)}
                                    disabled={saving || confirming}
                                />
                                <Typography.Text type="secondary">
                                    {revision ? timing.revisionTimeHelp : timing.publicationTimeHelp}
                                </Typography.Text>
                                {publicationTime && invalidPublicationTime && (
                                    <Typography.Text type="danger">{timing.futureTimeRequired}</Typography.Text>
                                )}
                            </>
                        )}
                    </Space>
                )}
                {blockingText && <Alert showIcon type="error" message={blockingText} />}
                {discardFailed && <Alert showIcon type="error" message={res.discardFailed} />}
                {scheduleFailed && <Alert showIcon type="error" message={timing.revisionScheduleFailed} />}
                <div
                    style={{
                        display: "grid",
                        gridTemplateColumns: screens.lg
                            ? `minmax(260px, ${CHECKLIST_WIDTH}px) minmax(0, 1fr)`
                            : "minmax(0, 1fr)",
                        gap: theme.marginLG,
                        alignItems: "start",
                    }}
                >
                    <section aria-labelledby="article-publish-review-metadata-title">
                        <Typography.Title id="article-publish-review-metadata-title" level={5} style={{ marginTop: 0 }}>
                            {res.metadata}
                        </Typography.Title>
                        <div role="list" style={{ borderTop: borderSecondary }}>
                            {review.checks.map((check) => (
                                <div
                                    role="listitem"
                                    key={check.field}
                                    data-review-status={check.status}
                                    style={{
                                        display: "grid",
                                        gridTemplateColumns: "auto minmax(0, 1fr) auto",
                                        gap: theme.marginSM,
                                        alignItems: "center",
                                        minHeight: 52,
                                        paddingBlock: theme.paddingXS,
                                        borderBottom: borderSecondary,
                                    }}
                                >
                                    {statusIcon(check)}
                                    <div style={{ minWidth: 0 }}>
                                        <Typography.Text strong>{fieldLabel(check.field)}</Typography.Text>
                                        <Typography.Text
                                            type="secondary"
                                            style={{ display: "block", overflowWrap: "anywhere" }}
                                        >
                                            {checkDetail(check)}
                                        </Typography.Text>
                                    </div>
                                    {check.status !== "ready" && (
                                        <Tooltip title={getRes().edit}>
                                            <Button
                                                type="text"
                                                size="small"
                                                icon={<EditIcon />}
                                                aria-label={`${getRes().edit} ${fieldLabel(check.field)}`}
                                                onClick={() => handleLocate(check.target)}
                                            />
                                        </Tooltip>
                                    )}
                                </div>
                            ))}
                        </div>
                    </section>

                    <section aria-labelledby="article-publish-review-preview-title" style={{ minWidth: 0 }}>
                        <div
                            style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: theme.marginSM,
                                marginBottom: theme.marginSM,
                                flexWrap: "wrap",
                            }}
                        >
                            <Space wrap>
                                <Typography.Title
                                    id="article-publish-review-preview-title"
                                    level={5}
                                    style={{ margin: 0 }}
                                >
                                    {previewMode === "changes" ? res.compare : res.contentPreview}
                                </Typography.Title>
                                {client && previewMode !== "changes" && (
                                    <label
                                        style={{ display: "inline-flex", alignItems: "center", gap: theme.marginXS }}
                                    >
                                        <Switch
                                            size="small"
                                            aria-label={res.siteTheme}
                                            checked={useSiteTheme}
                                            disabled={offline || !article.typeId}
                                            onChange={setUseSiteTheme}
                                        />
                                        {res.siteTheme}
                                    </label>
                                )}
                            </Space>
                            <Segmented<PreviewMode>
                                value={previewMode}
                                onChange={setPreviewMode}
                                options={[
                                    { value: "desktop", label: res.desktop, icon: <DesktopIcon /> },
                                    { value: "mobile", label: res.mobile, icon: <MobileIcon /> },
                                    ...(revision ? [{ value: "changes" as const, label: res.compare }] : []),
                                ]}
                            />
                        </div>
                        {revision && previewMode === "changes" ? (
                            <MarkdownDiffView
                                beforeText={comparison(revision)}
                                afterText={comparison(article)}
                                beforeLabel={res.published}
                                afterLabel={res.revision}
                                maxHeight={440}
                            />
                        ) : (
                            <div
                                data-testid="article-publish-preview-frame"
                                data-preview-mode={previewMode}
                                style={{
                                    display: "flex",
                                    flexDirection: "column",
                                    width: "100%",
                                    maxWidth: previewFrameWidth,
                                    height: screens.md ? 520 : 440,
                                    marginInline: "auto",
                                    overflow: "hidden",
                                    border: borderSecondary,
                                    borderRadius: theme.borderRadiusLG,
                                    background: theme.colorBgContainer,
                                }}
                            >
                                <ThemePreview
                                    client={open && useSiteTheme && !offline && article.typeId ? client : undefined}
                                    article={article}
                                    content={previewHtml}
                                    mobile={previewMode === "mobile"}
                                >
                                    <div
                                        style={{
                                            flex: "none",
                                            padding: theme.padding,
                                            borderBottom: borderSecondary,
                                        }}
                                    >
                                        <Typography.Title level={3} style={{ margin: 0, overflowWrap: "anywhere" }}>
                                            {article.title.trim() || res.untitled}
                                        </Typography.Title>
                                    </div>
                                    <div style={{ flex: 1, minHeight: 0, paddingInline: theme.padding }}>
                                        <ArticlePreviewSnapshot
                                            htmlContent={previewHtml}
                                            dark={getAppState().dark}
                                            tagText={review.categoryLabel}
                                            digest={article.digest}
                                            digestLabel={getRes().article.previewSnapshot.digest}
                                            keywords={article.keywords}
                                            keywordsLabel={getRes().article.previewSnapshot.keywords}
                                            emptyDescription={getRes().article.previewSnapshot.empty}
                                        />
                                    </div>
                                </ThemePreview>
                            </div>
                        )}
                        {revision && onDiscard && (
                            <Popconfirm
                                title={res.discard}
                                description={res.discardConfirm}
                                okText={res.discard}
                                cancelText={getRes().common.cancel}
                                okButtonProps={{ danger: true }}
                                placement="topLeft"
                                styles={{ root: { maxWidth: "min(340px, calc(100vw - 32px))" } }}
                                onConfirm={async () => {
                                    if (confirmingRef.current) return;
                                    confirmingRef.current = true;
                                    setConfirming(true);
                                    try {
                                        if (await onDiscard()) onOpenChange(false);
                                        else setDiscardFailed(true);
                                    } catch {
                                        setDiscardFailed(true);
                                    } finally {
                                        confirmingRef.current = false;
                                        setConfirming(false);
                                    }
                                }}
                            >
                                <Button
                                    danger
                                    type="text"
                                    style={{ marginTop: theme.marginSM }}
                                    disabled={offline || draftAiPending || contentConflict || saving || confirming}
                                >
                                    {res.discard}
                                </Button>
                            </Popconfirm>
                        )}
                    </section>
                </div>
            </Space>
        </Modal>
    );
};

export default ArticlePublishReviewModal;

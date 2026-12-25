import { useAdminScreens } from "../../common/useAdminScreens";
import { getErrorMessage } from "../../utils/error-message";
import Tag from "@zrlog/ui/antd/Tag";
import Input from "@zrlog/ui/antd/Input";
import { useUiApp } from "@zrlog/ui/feedback";
import EditIcon from "@zrlog/ui/icons/edit";
import LockIcon from "@zrlog/ui/icons/lock";
import PinIcon from "@zrlog/ui/icons/pin";
import StarIcon from "@zrlog/ui/icons/star";
import { hasAction } from "../../utils/account-access";
import { useAxiosBaseInstance } from "../../base/AppBase";
import PublicationNotices from "../articleEdit/publication-notices";

import { Button, Select, Segmented, TableColumnsType, theme, Tooltip } from "antd";
import { getLabelValueSeparator, getRealRouteUrl, getRes } from "../../utils/constants";
import { useMemo, useRef, useState } from "react";
import BaseTable, { ArticlePageDataSource } from "../../common/BaseTable";
import { Link, useNavigate } from "react-router-dom";
import { useLocation } from "react-router";
import { ArticlePreviewAction } from "./ArticlePreviewAction";
import { getPageDataCacheKeyByPath, removeCacheDataByKey } from "../../utils/cache";
import BackendImage from "../../common/BackendImage";
import HighlightText from "../../common/HighlightText";
import ArticlePinningManager from "./ArticlePinningManager";
import {
    applyArticlePinningSnapshot,
    ArticlePinningEntry,
    ArticlePinningOverride,
    canPinArticle,
    finishArticlePinningRequest,
    PinnableArticle,
    resolveArticleStickyMap,
    toArticleStickyMap,
    tryBeginArticlePinningRequest,
    updateArticlePinning,
} from "./article-pinning";
import { AdminCommonProps } from "../../type";
import ManagementPage from "../../common/ManagementPage";
import { resolveApplicationServerUrl } from "../../utils/application-server-url";
import "./article-list.css";

const { Search } = Input;

type ArticleListRow = PinnableArticle & Record<string, any>;

const Index = ({ data, offline, updateCache }: AdminCommonProps<ArticlePageDataSource>) => {
    const api = useAxiosBaseInstance();
    const screens = useAdminScreens();
    const listMode = !screens.xl;
    const location = useLocation();
    const navigate = useNavigate();
    const { message } = useUiApp();
    const { token } = theme.useToken();
    const res = getRes();
    const pinningRes = res.article.pinning;
    const [pinningManagerOpen, setPinningManagerOpen] = useState(false);
    const [pinningLogId, setPinningLogId] = useState<number>();
    const pinningRequestGuard = useRef(false);
    const articleRows = data.rows as ArticleListRow[];
    const [pinningOverride, setPinningOverride] = useState<ArticlePinningOverride>();
    const stickyById = useMemo(
        () => resolveArticleStickyMap(articleRows, pinningOverride),
        [articleRows, pinningOverride]
    );

    const query = new URLSearchParams(location.search);
    const currentStatus = query.get("status") ?? data.status ?? "";
    const statusOptions = [
        { label: res.article.tag.all, value: "", count: data.statusCounts?.total },
        { label: res.article.status.published, value: "published", count: data.statusCounts?.published },
        { label: res.article.status.private, value: "private", count: data.statusCounts?.privateCount },
        { label: res.article.status.draft, value: "draft", count: data.statusCounts?.draft },
    ];
    const changeFilter = (field: "status" | "types" | "sort", value?: string) => {
        const params = new URLSearchParams(location.search);
        // An explicit empty status means "all", overriding the user's default status.
        if (field === "status" || value) params.set(field, value ?? "");
        else params.delete(field);
        params.delete("page");
        navigate(getRealRouteUrl(location.pathname + "?" + params.toString()));
    };

    const getSticky = (record: PinnableArticle) => stickyById.get(record.id) ?? (Number(record.sticky) || 0);

    const applyPinningItems = (items: ArticlePinningEntry[]) => {
        const nextRows = applyArticlePinningSnapshot(articleRows, items);
        setPinningOverride({
            sourceRows: articleRows,
            stickyById: toArticleStickyMap(nextRows),
        });
        updateCache?.(
            { ...data, rows: nextRows as ArticlePageDataSource["rows"] },
            getPageDataCacheKeyByPath(location.pathname, location.search)
        );
    };

    const updatePinning = async (record: PinnableArticle) => {
        if (offline || !canPinArticle(record) || !tryBeginArticlePinningRequest(pinningRequestGuard)) {
            return;
        }
        const pinned = getSticky(record) > 0;
        setPinningLogId(record.id);
        try {
            const response = await updateArticlePinning(pinned ? "unpin" : "pin", record.id, {
                messageApi: message,
                backgroundTaskTitle: pinningRes.syncTask,
            });
            if (response.error) {
                await message.error(response.message || pinningRes.actionFailed);
                return;
            }
            applyPinningItems(response.data.items);
            if (response.message) {
                await message.success(response.message);
            }
        } catch (error) {
            await message.error(getErrorMessage(error, pinningRes.actionFailed));
        } finally {
            finishArticlePinningRequest(pinningRequestGuard);
            setPinningLogId(undefined);
        }
    };

    const hasColumn = (name: string) => !data.columns || data.columns.includes(name);
    const showCover = data.article_thumbnail_status && hasColumn("thumbnail");
    const renderCover = (url?: string) => {
        const src = url?.trim() ? resolveApplicationServerUrl(url, "") : "";
        return src ? (
            <BackendImage
                src={src}
                alt=""
                width={76}
                height={47}
                style={{ objectFit: "cover", borderRadius: token.borderRadius }}
            />
        ) : null;
    };

    const renderArticleTitle = (text: string, record: ArticleListRow, compact: boolean) => {
        const title =
            text ||
            (record.rubbish ? res.index.quickAction.localDraftUntitled : res.index.quickAction.localEditUntitled);
        const titleText = <HighlightText text={title} keyword={data.key} />;
        const keywords = (record.keywords as string | undefined)
            ?.split(",")
            .map((tag) => tag.trim())
            .filter(Boolean);
        const pinned = getSticky(record) > 0;
        return (
            <div className="article-list-entry">
                {compact && showCover && renderCover(record.thumbnail)}
                <div className="article-list-details">
                    <Tooltip
                        placement="top"
                        title={
                            <>
                                {res.article.previewOpenPrefix}
                                {titleText}
                                {res.article.previewOpenSuffix}
                            </>
                        }
                    >
                        {record.url?.includes("previewMode") ? (
                            <Link className="management-name article-list-title" to={record.url}>
                                {titleText}
                            </Link>
                        ) : (
                            <a
                                className="management-name article-list-title"
                                rel="noopener noreferrer"
                                target="_blank"
                                href={record.url}
                            >
                                {titleText}
                            </a>
                        )}
                    </Tooltip>
                    {(record.rubbish || record.privacy || record.recommended || pinned || !!keywords?.length) && (
                        <div className="management-meta article-list-flags">
                            {record.rubbish && (
                                <Tag color="gold" bordered={false}>
                                    {res.article.status.draft}
                                </Tag>
                            )}
                            {record.privacy && (
                                <Tag bordered={false} icon={<LockIcon />}>
                                    {res.article.status.private}
                                </Tag>
                            )}
                            {record.recommended && (
                                <Tag color="gold" bordered={false} icon={<StarIcon selected />}>
                                    {res.article.recommended}
                                </Tag>
                            )}
                            {pinned && (
                                <Tag color="blue" bordered={false} icon={<PinIcon selected />}>
                                    {pinningRes.label}
                                </Tag>
                            )}
                            {keywords?.map((tag, i) => (
                                <span key={i}>#{tag}</span>
                            ))}
                        </div>
                    )}
                    {compact && (
                        <div className="management-meta">
                            {record.typeName && <span>{record.typeName}</span>}
                            <span>
                                {res.article.viewCount}
                                {getLabelValueSeparator()}
                                {record.click}
                            </span>
                            <span>
                                {res.article.commentSize}
                                {getLabelValueSeparator()}
                                {record.commentSize}
                            </span>
                            <span>
                                {res.article.lastUpdateDate}
                                {getLabelValueSeparator()}
                                {record.lastUpdateDate}
                            </span>
                        </div>
                    )}
                </div>
            </div>
        );
    };

    const getColumns = (): TableColumnsType<ArticleListRow> => {
        const sortParam = query.get("sort") ?? data.sort?.[0];
        const sorterMap: Record<string, "descend" | "ascend" | undefined> = {};
        if (sortParam) {
            const [field, order] = sortParam.split(",");
            sorterMap[field] = order?.toUpperCase() === "DESC" ? "descend" : "ascend";
        }

        const columns: TableColumnsType<ArticleListRow> = [
            {
                title: res.title,
                key: "title",
                dataIndex: "title",
                ellipsis: {
                    showTitle: false,
                },
                width: 262,
                render: (text: string, record: ArticleListRow) => renderArticleTitle(text, record, false),
            },
            {
                title: res.type,
                key: "typeName",
                dataIndex: "typeName",
                width: 100,
                render: (value: string) => <span className="article-list-category">{value}</span>,
            },
            {
                title: res.article.viewCount,
                key: "click",
                dataIndex: "click",
                width: 100,
                sorter: true,
                sortDirections: ["descend", "ascend"],
                sortOrder: sorterMap["click"],
            },
            {
                title: res.article.commentStatus,
                key: "canComment",
                dataIndex: "canComment",
                render: (v: boolean) => (v ? res.yes : res.no),
                width: 90,
            },
            {
                title: res.article.commentSize,
                key: "commentSize",
                dataIndex: "commentSize",
                width: 100,
                sorter: true,
                sortDirections: ["descend", "ascend"],
                sortOrder: sorterMap["commentSize"],
            },
            {
                title: res.article.createTime,
                key: "releaseTime",
                dataIndex: "releaseTime",
                width: 120,
                sorter: true,
                sortDirections: ["ascend", "descend"],
                sortOrder: sorterMap["releaseTime"],
            },
            {
                title: res.article.lastUpdateDate,
                key: "lastUpdateDate",
                dataIndex: "lastUpdateDate",
                width: 120,
                sorter: true,
                sortDirections: ["ascend", "descend"],
                sortOrder: sorterMap["lastUpdateDate"],
            },
        ];
        if (showCover) {
            columns.unshift({
                title: res.article.cover as string,
                dataIndex: "thumbnail",
                key: "thumbnail",
                width: 106,
                render: renderCover,
            });
        }
        return columns.filter((column) => column.key === "title" || hasColumn(String(column.key)));
    };

    const columns = getColumns();
    const pref = res.user.preferences;
    const [searchKey, setSearchKey] = useState(data.key);
    const sortOptions = columns.flatMap((c) =>
        "sorter" in c && c.sorter
            ? ["ASC", "DESC"].map((order) => ({
                  value: c.key + "," + order,
                  label: String(c.title) + " · " + (order === "ASC" ? pref.ascending : pref.descending),
              }))
            : []
    );
    return (
        <ManagementPage className="article-list-page">
            <PublicationNotices api={api} offline={offline} />
            <div className="management-toolbar article-list-toolbar">
                <div className="article-list-status">
                    {!screens.md ? (
                        <Select
                            aria-label={pref.listStatus}
                            className="article-list-status-select"
                            options={statusOptions.map(({ value, label, count }) => ({
                                value,
                                label: label + " (" + (count ?? 0) + ")",
                            }))}
                            value={currentStatus}
                            onChange={(value) => changeFilter("status", value)}
                        />
                    ) : (
                        <Segmented
                            aria-label={pref.listStatus}
                            options={statusOptions.map(({ value, label, count }) => ({
                                value,
                                label: (
                                    <>
                                        {label}
                                        <span className="article-list-count">{count ?? 0}</span>
                                    </>
                                ),
                            }))}
                            value={currentStatus}
                            onChange={(value) => changeFilter("status", String(value))}
                        />
                    )}
                    {hasAction("article.pin") && (
                        <Tooltip title={pinningRes.manage}>
                            <Button
                                className="article-list-pin"
                                icon={<PinIcon />}
                                aria-label={pinningRes.manage}
                                disabled={offline || pinningLogId !== undefined}
                                onClick={() => setPinningManagerOpen(true)}
                            >
                                <span className="article-list-pin-label">{pinningRes.manage}</span>
                            </Button>
                        </Tooltip>
                    )}
                </div>
                <div className="article-list-filters">
                    <Select
                        className="article-list-types"
                        allowClear
                        aria-label={res.type}
                        placeholder={res.type}
                        value={query.get("types") || undefined}
                        options={data.types?.map((type) => ({ value: type.alias, label: type.typeName }))}
                        onChange={(value) => changeFilter("types", value)}
                    />
                    {listMode && sortOptions.length > 0 && (
                        <Select
                            className="article-list-sort"
                            allowClear
                            aria-label={res.order}
                            placeholder={pref.listSort}
                            value={query.get("sort") || undefined}
                            options={sortOptions}
                            onChange={(value) => changeFilter("sort", value)}
                        />
                    )}
                    <Search
                        key={data.key}
                        allowClear
                        disabled={offline}
                        aria-label={res.article.listSearchTip}
                        placeholder={res.article.listSearchTip}
                        onSearch={setSearchKey}
                        defaultValue={data.key}
                        enterButton={res.article.search}
                        className="article-list-search"
                    />
                </div>
            </div>
            <BaseTable
                defaultPageSize={data.defaultPageSize}
                offline={offline}
                datasource={data}
                columns={listMode ? undefined : columns}
                renderItem={(record) => renderArticleTitle(record.title, record, true)}
                actionColumnWidth={148}
                editBtnRender={(id, record) => (
                    <>
                        <ArticlePreviewAction article={record} offline={offline} />
                        {hasAction("article.pin") && (
                            <Tooltip
                                title={
                                    canPinArticle(record)
                                        ? getSticky(record) > 0
                                            ? pinningRes.unpin
                                            : pinningRes.pin
                                        : pinningRes.publicOnly
                                }
                            >
                                <Button
                                    type="text"
                                    size="small"
                                    disabled={offline || pinningLogId !== undefined || !canPinArticle(record)}
                                    loading={pinningLogId === id}
                                    aria-label={getSticky(record) > 0 ? pinningRes.unpin : pinningRes.pin}
                                    icon={
                                        getSticky(record) > 0 ? (
                                            <PinIcon selected style={{ color: token.colorPrimary }} />
                                        ) : (
                                            <PinIcon />
                                        )
                                    }
                                    onClick={() => void updatePinning(record)}
                                />
                            </Tooltip>
                        )}
                        <Tooltip title={res.edit}>
                            <Link to={getRealRouteUrl("/article-edit?id=" + id)}>
                                <Button
                                    type="text"
                                    size="small"
                                    title={res.edit}
                                    icon={<EditIcon style={{ color: token.colorPrimary }} />}
                                />
                            </Link>
                        </Tooltip>
                    </>
                )}
                deleteSuccessCallback={(id) => {
                    removeCacheDataByKey(getRealRouteUrl("/article-edit?id=" + id));
                }}
                canDelete={hasAction("article.delete")}
                deleteApi="/api/admin/article/delete"
                searchKey={searchKey}
            />
            <ArticlePinningManager
                offline={offline}
                open={pinningManagerOpen}
                onOpenChange={setPinningManagerOpen}
                onItemsChange={applyPinningItems}
            />
        </ManagementPage>
    );
};

export default Index;

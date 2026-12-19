import { getErrorMessage } from "../../utils/error-message";
import Tag from "@zrlog/ui/antd/Tag";
import Input from "@zrlog/ui/antd/Input";
import { useUiApp } from "@zrlog/ui/feedback";
import AppsIcon from "@zrlog/ui/icons/apps";
import EditIcon from "@zrlog/ui/icons/edit";
import GlobeIcon from "@zrlog/ui/icons/globe";
import LockIcon from "@zrlog/ui/icons/lock";
import PinIcon from "@zrlog/ui/icons/pin";
import StarIcon from "@zrlog/ui/icons/star";
import { hasAction } from "../../utils/account-access";
import { useAxiosBaseInstance } from "../../base/AppBase";
import PublicationNotices from "../articleEdit/publication-notices";

import { Button, Grid, Select, Segmented, Space, TableColumnsType, theme, Tooltip, Typography } from "antd";
import Divider from "antd/es/divider";
import { getLabelValueSeparator, getRealRouteUrl, getRes } from "../../utils/constants";
import type * as React from "react";
import { ReactElement, useEffect, useMemo, useRef, useState } from "react";
import Tags from "../../common/Tags";
import BaseTable, { ArticlePageDataSource } from "../../common/BaseTable";
import { Link, useNavigate } from "react-router-dom";
import { useLocation } from "react-router";
import { getAppState } from "../../base/ConfigProviderApp";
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
import styled from "styled-components";

const { Search } = Input;
const { Text } = Typography;
const { useBreakpoint } = Grid;

type ArticleTypeFilter = {
    text: string;
    value: string;
    selected: boolean;
};

const genTypes = (d: ArticlePageDataSource, search: string): ArticleTypeFilter[] => {
    const typesStr = new URLSearchParams(search).get("types");

    return d.types
        ? d.types.map((e) => {
              return {
                  text: e.typeName,
                  value: e.alias,
                  selected: typesStr ? typesStr.split(",").includes(e.alias) : false,
              };
          })
        : [];
};

type ArticleListRow = PinnableArticle & Record<string, any>;

const StyledArticleList = styled.div<{ $gap: number }>`
    .article-desk-list-toolbar {
        align-items: center;
        display: flex;
        flex-flow: row wrap;
        gap: ${({ $gap }) => $gap}px;
        justify-content: space-between;
    }

    .article-desk-list-toolbar-controls {
        align-items: center;
        display: flex;
        flex: 1 1 0;
        gap: ${({ $gap }) => $gap}px;
        min-width: 0;
    }

    .article-status-segmented {
        flex: none;
        max-width: 100%;
        min-width: 0;
        width: auto;
    }

    .article-status-filter {
        min-width: 0;
        max-width: 100%;
        overflow-x: auto;
        scrollbar-width: thin;
    }

    .article-desk-list-search {
        max-width: 100%;
        width: 260px;
    }

    .article-pinning-manager-button {
        flex: none;
    }

    @media (max-width: 991.98px) {
        .article-desk-list-toolbar {
            align-items: stretch;
            flex-direction: column;
        }

        .article-desk-list-toolbar-controls {
            flex: none;
            width: 100%;
        }

        .article-status-filter {
            flex: 1 1 0;
        }

        .article-status-filter .article-status-segmented {
            max-width: none;
            width: max-content;
            min-width: 100%;
        }

        .article-desk-list-search {
            width: 100%;
        }

        .article-pinning-manager-label {
            display: none;
        }
    }
`;

const Index = ({ data, offline, updateCache }: AdminCommonProps<ArticlePageDataSource>) => {
    const api = useAxiosBaseInstance();
    const screens = useBreakpoint();
    const listMode = !screens.xl;
    const location = useLocation();
    const navigate = useNavigate();
    const { message } = useUiApp();
    const ds = genTypes(data, location.search);
    const { token } = theme.useToken();
    const pinningRes = getRes().article.pinning;
    const [pinningManagerOpen, setPinningManagerOpen] = useState(false);
    const [pinningLogId, setPinningLogId] = useState<number>();
    const pinningRequestGuard = useRef(false);
    const articleRows = data.rows as ArticleListRow[];
    const [pinningOverride, setPinningOverride] = useState<ArticlePinningOverride>();
    const stickyById = useMemo(
        () => resolveArticleStickyMap(articleRows, pinningOverride),
        [articleRows, pinningOverride]
    );

    const surface = {
        titleStateRow: {
            display: "flex",
            gap: token.marginXXS,
            whiteSpace: "normal" as const,
            flexFlow: "wrap" as const,
            alignItems: "center" as const,
        },
        titleStateDraft: {
            color: token.colorTextSecondary,
            fontSize: token.fontSizeSM,
        },
        titleStateIcon: {
            color: token.colorTextSecondary,
        },
        compactTitleMeta: {
            display: "flex",
            flexDirection: "column" as const,
            gap: token.marginXXS,
            minWidth: 0,
        },
        compactTitleMetaSpace: {
            h: token.marginXS,
            v: token.marginXXS,
        },
        titleText: {
            overflow: "hidden",
            textOverflow: "ellipsis",
            wordBreak: "break-word" as const,
        },
        compactTypeTag: {
            marginInlineEnd: 0,
        },
        thumbnailImage: {
            objectFit: "contain" as const,
            maxHeight: 108,
        },
        editActionIcon: {
            color: token.colorPrimary,
        },
        pinActionIcon: {
            color: token.colorPrimary,
        },
    };

    const statusOptions = [
        {
            label: `${getRes().article.tag.all} (${data.statusCounts?.total || 0})`,
            value: "",
            icon: <AppsIcon />,
        },
        {
            label: `${getRes().article.status.published} (${data.statusCounts?.published || 0})`,
            value: "published",
            icon: <GlobeIcon />,
        },
        {
            label: `${getRes().article.status.private} (${data.statusCounts?.privateCount || 0})`,
            value: "private",
            icon: <LockIcon />,
        },
        {
            label: `${getRes().article.status.draft} (${data.statusCounts?.draft || 0})`,
            value: "draft",
            icon: <EditIcon />,
        },
    ];

    const [filters, setFilters] = useState<ArticleTypeFilter[]>(ds);
    const jumped = useRef(false);

    // 从 URL 或后端数据中读取当前 status
    const currentStatus = data.status || new URLSearchParams(location.search).get("status") || "";
    const useCnBracket = getAppState().lang === "zh_CN";
    const leftBracket = useCnBracket ? "（" : "(";
    const rightBracket = useCnBracket ? "）" : ")";
    const currentStatusLabel =
        currentStatus === "published"
            ? getRes().article.status.published
            : currentStatus === "private"
            ? getRes().article.status.private
            : currentStatus === "draft"
            ? getRes().article.status.draft
            : getRes().article.tag.all;

    const handleStatusChange = (value: string | number) => {
        const params = new URLSearchParams(location.search);
        if (value) {
            params.set("status", value as string);
        } else {
            params.set("status", "");
        }
        navigate(getRealRouteUrl(location.pathname + "?" + params.toString()));
    };

    const handleNavigation = () => {
        const params = new URLSearchParams(location.search);
        const selectedTypes = filters
            .filter((e) => e.selected)
            .map((e) => e.value)
            .join(",");
        if (selectedTypes) {
            params.set("types", selectedTypes);
        } else {
            params.delete("types");
        }
        navigate(getRealRouteUrl(location.pathname + "?" + params.toString()));
    };

    const handleFilterChange = (value: string, checked: boolean) => {
        setFilters((prevFilters) => prevFilters.map((f) => (f.value === value ? { ...f, selected: checked } : f)));
    };

    useEffect(() => {
        if (jumped.current) {
            handleNavigation();
        }
        jumped.current = true;
    }, [filters]);

    const getSticky = (record: any) => stickyById.get(record.id) ?? Number(record.sticky) ?? 0;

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

    const updatePinning = async (record: any) => {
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

    const wrapperArticleStateInfo = (record: any, element: ReactElement) => {
        return (
            <span style={surface.titleStateRow}>
                {element}
                {record.rubbish && <span style={surface.titleStateDraft}>{getRes().article.status.draft}</span>}
                {record.privacy && <LockIcon style={surface.titleStateIcon} />}
                {record.recommended && (
                    <Tag color="gold" bordered={false} icon={<StarIcon selected />} style={{ marginInlineEnd: 0 }}>
                        {getRes().article.recommended}
                    </Tag>
                )}
                {getSticky(record) > 0 && (
                    <Tag color="blue" bordered={false} icon={<PinIcon selected />} style={{ marginInlineEnd: 0 }}>
                        {pinningRes.label}
                    </Tag>
                )}
                {record.keywords && <Tags closeable={false} keywords={record.keywords} />}
            </span>
        );
    };

    const renderArticleTitle = (text: string, record: any, compact: boolean) => {
        const keyword = data.key || "";
        const title = (
            <Tooltip
                placement="top"
                title={
                    <div>
                        {getRes().article.previewOpenPrefix}
                        <HighlightText text={text} keyword={keyword} />
                        {getRes().article.previewOpenSuffix}
                    </div>
                }
            >
                <HighlightText text={text} keyword={keyword} style={surface.titleText} />
            </Tooltip>
        );
        const titleLink = record["url"].includes("previewMode") ? (
            <Link to={record["url"]}>{title}</Link>
        ) : (
            <a rel="noopener noreferrer" target={"_blank"} href={record.url}>
                {title}
            </a>
        );
        const titleWithState = wrapperArticleStateInfo(record, titleLink);
        if (!compact) {
            return (
                <div className="article-desk-title-cell" style={surface.compactTitleMeta}>
                    {titleWithState}
                </div>
            );
        }
        return (
            <div style={surface.compactTitleMeta}>
                {titleWithState}
                <Space size={[surface.compactTitleMetaSpace.h, surface.compactTitleMetaSpace.v]} wrap>
                    {record.typeName ? <Tag style={surface.compactTypeTag}>{record.typeName}</Tag> : null}
                    <Text type="secondary">
                        {getRes().article.viewCount}
                        {getLabelValueSeparator()}
                        {record.click}
                    </Text>
                    <Text type="secondary">
                        {getRes().article.commentSize}
                        {getLabelValueSeparator()}
                        {record.commentSize}
                    </Text>
                    <Text type="secondary">
                        {getRes().article.lastUpdateDate}
                        {getLabelValueSeparator()}
                        {record.lastUpdateDate}
                    </Text>
                </Space>
            </div>
        );
    };

    const getColumns = (): TableColumnsType<any> => {
        const queryParams = new URLSearchParams(location.search);
        const sortParam = queryParams.get("sort") ?? data.sort?.[0];
        const sorterMap: Record<string, "descend" | "ascend" | undefined> = {};
        if (sortParam) {
            const [field, order] = sortParam.split(",");
            sorterMap[field] = order.toUpperCase() === "DESC" ? "descend" : "ascend";
        }

        const columns: TableColumnsType<any> = [
            {
                title: getRes().title,
                key: "title",
                dataIndex: "title",
                ellipsis: {
                    showTitle: false,
                },
                width: 288,
                render: (text: string, record: any) => renderArticleTitle(text, record, false),
            },
            {
                title: getRes().type,
                key: "typeName",
                dataIndex: "typeName",
                width: 100,
                filters: filters.map(({ text, value }) => ({ text, value })),
                filterMultiple: false,
                filteredValue: filters.filter((e) => e.selected).map((e) => e.value), // 动态绑定当前选中值
                onFilter: (value: React.Key | boolean) => {
                    const filterValue = String(value);
                    // 更新选中状态
                    if (
                        filters
                            .filter((e) => e.selected)
                            .map((e) => e.value)
                            .includes(filterValue)
                    ) {
                        return true;
                    }
                    handleFilterChange(filterValue, true);
                    handleNavigation();
                    return true; // 保留默认筛选功能
                },
            },
            {
                title: getRes().article.viewCount,
                key: "click",
                dataIndex: "click",
                width: 100,
                sorter: true,
                sortDirections: ["descend", "ascend"],
                sortOrder: sorterMap["click"],
            },
            {
                title: getRes().article.commentStatus,
                key: "canComment",
                dataIndex: "canComment",
                render: (v: boolean) => (v ? getRes().yes : getRes().no),
                width: 80,
            },
            {
                title: getRes().article.commentSize,
                key: "commentSize",
                dataIndex: "commentSize",
                width: 100,
                sorter: true,
                sortDirections: ["descend", "ascend"],
                sortOrder: sorterMap["commentSize"],
            },
            {
                title: getRes().article.createTime,
                key: "releaseTime",
                dataIndex: "releaseTime",
                width: 120,
                sorter: true,
                sortDirections: ["ascend", "descend"],
                sortOrder: sorterMap["releaseTime"],
            },
            {
                title: getRes().article.lastUpdateDate,
                key: "lastUpdateDate",
                dataIndex: "lastUpdateDate",
                width: 120,
                sorter: true,
                sortDirections: ["ascend", "descend"],
                sortOrder: sorterMap["lastUpdateDate"],
            },
        ];
        if (data.article_thumbnail_status) {
            columns.unshift({
                title: getRes().article.cover as string,
                dataIndex: "thumbnail",
                key: "thumbnail",
                width: 108,
                render: (url: string) => {
                    if (url && url.length > 0) {
                        return <BackendImage style={surface.thumbnailImage} src={url} />;
                    }
                    return <></>;
                },
            });
        }
        return columns.filter(
            (column) => column.key === "title" || !data.columns || data.columns.includes(String(column.key))
        );
    };

    const changeListFilter = (field: string, value?: string) => {
        const params = new URLSearchParams(location.search);
        if (value) params.set(field, value);
        else params.delete(field);
        params.delete("page");
        navigate(getRealRouteUrl(location.pathname + "?" + params.toString()));
    };
    const query = new URLSearchParams(location.search);
    const pref = getRes().user.preferences;
    const onSearch = (key: string) => {
        setSearchKey(key);
    };

    const getDeleteApiUri = () => {
        return "/api/admin/article/delete";
    };

    const [searchKey, setSearchKey] = useState<string>(data.key ? data.key : "");

    return (
        <StyledArticleList className="article-desk-list" $gap={token.margin}>
            <PublicationNotices api={api} offline={offline} />
            <div className="article-desk-list-toolbar">
                <div className="article-desk-list-toolbar-controls">
                    <div className="article-status-filter">
                        {!screens.md ? (
                            <Select
                                aria-label={getRes().user.preferences.listStatus}
                                style={{ width: "100%" }}
                                options={statusOptions.map(({ value, label }) => ({ value, label }))}
                                value={currentStatus}
                                onChange={handleStatusChange}
                            />
                        ) : (
                            <Segmented
                                className="article-status-segmented"
                                options={statusOptions}
                                value={currentStatus}
                                onChange={handleStatusChange}
                            />
                        )}
                    </div>
                    {hasAction("article.pin") && (
                        <Tooltip title={pinningRes.manage}>
                            <Button
                                className="article-pinning-manager-button"
                                icon={<PinIcon />}
                                aria-label={pinningRes.manage}
                                disabled={offline || pinningLogId !== undefined}
                                onClick={() => setPinningManagerOpen(true)}
                            >
                                <span className="article-pinning-manager-label">{pinningRes.manage}</span>
                            </Button>
                        </Tooltip>
                    )}
                </div>
                <Search
                    allowClear
                    disabled={offline}
                    placeholder={`${getRes().article.listSearchTip}${leftBracket}${currentStatusLabel}${rightBracket}`}
                    onSearch={onSearch}
                    defaultValue={data.key}
                    enterButton={getRes().article.search}
                    className="article-desk-list-search"
                />
            </div>
            {listMode && (
                <div style={{ display: "flex", gap: token.marginXS, marginTop: token.marginSM }}>
                    <Select
                        style={{ flex: 1, minWidth: 0 }}
                        allowClear
                        aria-label={getRes().type}
                        placeholder={getRes().type}
                        value={query.get("types") || undefined}
                        options={ds.map(({ text, value }) => ({ value, label: text }))}
                        onChange={(value) => changeListFilter("types", value)}
                    />
                    <Select
                        style={{ flex: 1.6, minWidth: 0 }}
                        allowClear
                        aria-label={getRes().order}
                        placeholder={pref.listSort}
                        value={query.get("sort") || undefined}
                        options={getColumns().flatMap((c) =>
                            "sorter" in c && c.sorter
                                ? ["ASC", "DESC"].map((order) => ({
                                      value: c.key + "," + order,
                                      label:
                                          String(c.title) +
                                          " · " +
                                          (order === "ASC" ? pref.ascending : pref.descending),
                                  }))
                                : []
                        )}
                        onChange={(value) => changeListFilter("sort", value)}
                    />
                </div>
            )}
            <Divider />
            <BaseTable
                defaultPageSize={data.defaultPageSize}
                offline={offline}
                datasource={data}
                columns={listMode ? undefined : getColumns()}
                renderItem={(record) => renderArticleTitle(record.title, record, true)}
                actionColumnWidth={148}
                editBtnRender={(id, record) => (
                    <>
                        <ArticlePreviewAction article={record} />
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
                                            <PinIcon selected style={surface.pinActionIcon} />
                                        ) : (
                                            <PinIcon style={surface.pinActionIcon} />
                                        )
                                    }
                                    onClick={() => void updatePinning(record)}
                                />
                            </Tooltip>
                        )}
                        <Tooltip title={getRes().edit}>
                            <Link to={getRealRouteUrl("/article-edit?id=" + id)}>
                                <Button
                                    type="text"
                                    size="small"
                                    title={getRes().edit}
                                    icon={<EditIcon style={surface.editActionIcon} />}
                                />
                            </Link>
                        </Tooltip>
                    </>
                )}
                deleteSuccessCallback={(id) => {
                    removeCacheDataByKey(getRealRouteUrl("/article-edit?id=" + id));
                }}
                canDelete={hasAction("article.delete")}
                deleteApi={getDeleteApiUri()}
                searchKey={searchKey}
            />
            <ArticlePinningManager
                offline={offline}
                open={pinningManagerOpen}
                onOpenChange={setPinningManagerOpen}
                onItemsChange={applyPinningItems}
            />
        </StyledArticleList>
    );
};

export default Index;

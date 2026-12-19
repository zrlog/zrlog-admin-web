import { useAdminScreens } from "../../common/useAdminScreens";
import Input from "@zrlog/ui/antd/Input";
import Pagination from "@zrlog/ui/antd/Pagination";
import { useUiMessage } from "@zrlog/ui/feedback";
import DeleteIcon from "@zrlog/ui/icons/delete";
import EditIcon from "@zrlog/ui/icons/edit";
import ExternalLinkIcon from "@zrlog/ui/icons/external-link";
import TagIcon from "@zrlog/ui/icons/tag";
import SwapIcon from "@zrlog/ui/icons/swap";
import { Button, Empty, Modal, Space, Typography, theme } from "antd";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useAxiosBaseInstance } from "../../base/AppBase";
import type { PageDataSource } from "../../common/BaseTable";
import ManagementPage from "../../common/ManagementPage";
import type { ApiResponse } from "../../type";
import { cacheIgnoreReloadTime, getLabelValueSeparator, getRealRouteUrl, getRes } from "../../utils/constants";
import { mapToQueryString } from "../../utils/helpers";
import { postRefreshCacheSse } from "../../utils/sse-utils";

type TagEntry = {
    id: number;
    text: string;
    count: number;
    url: string;
};

type TagAction = "rename" | "merge" | "delete";

type TagImpact = {
    id: number;
    title: string;
    beforeKeywords: string;
    afterKeywords: string;
};

type TagPreview = {
    sourceTag: string;
    targetTag: string;
    operation: TagAction;
    affectedArticleCount: number;
    updatedArticleCount: number;
    hasMore: boolean;
    executed: boolean;
    articles: TagImpact[];
};

type TagActionState = {
    open: boolean;
    action: TagAction;
    record?: TagEntry;
    targetTag: string;
    preview?: TagPreview;
    previewLoading: boolean;
    submitting: boolean;
};

const previewLimit = 10;
const tagActions = [
    { action: "rename", Icon: EditIcon },
    { action: "merge", Icon: SwapIcon },
    { action: "delete", Icon: DeleteIcon },
] as const;

const initialActionState: TagActionState = {
    open: false,
    action: "rename",
    targetTag: "",
    previewLoading: false,
    submitting: false,
};

const normalizeTag = (tag: string) => tag.trim();

const formatMessage = (template: string, values: Record<string, string | number>) =>
    Object.entries(values).reduce((text, [key, value]) => text.replace(`{${key}}`, String(value)), template);

const TagManagement = ({
    data,
    offline,
    offlineData = false,
}: {
    data: PageDataSource;
    offline: boolean;
    offlineData?: boolean;
}) => {
    const disabled = offline || offlineData;
    const rows = (data?.rows || []) as TagEntry[];
    const screens = useAdminScreens();
    const compact = screens.md !== true;
    const { token } = theme.useToken();
    const navigate = useNavigate();
    const axiosInstance = useAxiosBaseInstance();
    const [messageApi, contextHolder] = useUiMessage({ maxCount: 3 });
    const [searchKey, setSearchKey] = useState(data?.key || "");
    const [actionState, setActionState] = useState<TagActionState>(initialActionState);
    const tagRes = getRes().tagManage;

    useEffect(() => {
        setSearchKey(data?.key || "");
    }, [data?.key]);

    const buildUrl = (page: number, size: number, key?: string, reload = false) => {
        const query: Record<string, number | string> = {};
        if (page > 1) {
            query.page = page;
        }
        if (size !== (data?.defaultPageSize || 10)) {
            query.size = size;
        }
        const trimmedKey = normalizeTag(key || "");
        if (trimmedKey) {
            query.key = trimmedKey;
        }
        if (reload) {
            query[cacheIgnoreReloadTime] = Date.now();
        }
        const queryString = mapToQueryString(query);
        return getRealRouteUrl(queryString ? `/tag?${queryString}` : "/tag");
    };

    const refreshCurrentPage = () => {
        navigate(buildUrl(data?.page || 1, data?.size || data?.defaultPageSize || 10, searchKey, true));
    };

    const openAction = (record: TagEntry, action: TagAction) => {
        if (disabled) return;
        setActionState({
            ...initialActionState,
            open: true,
            action,
            record,
        });
    };

    const closeAction = () => {
        setActionState(initialActionState);
    };

    const buildRequestBody = () => ({
        sourceTag: actionState.record?.text || "",
        targetTag: actionState.action === "delete" ? "" : normalizeTag(actionState.targetTag),
    });

    const validateAction = () => {
        if (!actionState.record) {
            return false;
        }
        if (actionState.action === "delete") {
            return true;
        }
        const targetTag = normalizeTag(actionState.targetTag);
        if (!targetTag) {
            messageApi.warning(tagRes.targetTagRequired);
            return false;
        }
        if (targetTag === actionState.record.text) {
            messageApi.warning(tagRes.sameTarget);
            return false;
        }
        return true;
    };

    const loadPreview = async () => {
        if (disabled || !validateAction()) {
            return;
        }
        setActionState((prev) => ({ ...prev, previewLoading: true }));
        try {
            const { data: response } = await axiosInstance.post<ApiResponse<TagPreview>>(
                `/api/admin/tag/preview?operation=${actionState.action}`,
                buildRequestBody()
            );
            if (response.error) {
                messageApi.error(response.message);
                return;
            }
            setActionState((prev) => ({ ...prev, preview: response.data }));
        } finally {
            setActionState((prev) => ({ ...prev, previewLoading: false }));
        }
    };

    const executeAction = async () => {
        if (disabled || !validateAction()) {
            return;
        }
        setActionState((prev) => ({ ...prev, submitting: true }));
        try {
            const response = await postRefreshCacheSse<ApiResponse<TagPreview>>(
                `/api/admin/tag/${actionState.action}`,
                {
                    body: buildRequestBody(),
                    messageApi,
                    messageKey: "tagManageRefreshCache",
                    waitForComplete: true,
                }
            );
            if (response.error) {
                messageApi.error(response.message);
                return;
            }
            messageApi.success(response.message || getRes().common.operationCompleted);
            closeAction();
            refreshCurrentPage();
        } finally {
            setActionState((prev) => ({ ...prev, submitting: false }));
        }
    };

    const getActionTitle = () => {
        if (actionState.action === "merge") {
            return tagRes.mergeTitle;
        }
        if (actionState.action === "delete") {
            return tagRes.deleteTitle;
        }
        return tagRes.renameTitle;
    };

    return (
        <ManagementPage>
            {contextHolder}
            <div className="management-toolbar">
                <Input.Search
                    aria-label={tagRes.searchTip}
                    allowClear
                    enterButton={tagRes.search}
                    value={searchKey}
                    placeholder={tagRes.searchTip}
                    style={{ width: "100%", maxWidth: 360 }}
                    onChange={(event) => setSearchKey(event.target.value)}
                    onSearch={(value) => navigate(buildUrl(1, data?.size || data?.defaultPageSize || 10, value))}
                />
            </div>
            {rows.length ? (
                <ul className="management-panel management-list">
                    {rows.map((record) => (
                        <li className="management-row" key={record.id}>
                            <div className="management-content management-entry">
                                <span className="management-badge" aria-hidden>
                                    <TagIcon />
                                </span>
                                <div className="management-content">
                                    <a
                                        className="management-name"
                                        href={record.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title={tagRes.url}
                                    >
                                        {record.text}{" "}
                                        <ExternalLinkIcon size={14} style={{ color: token.colorTextSecondary }} />
                                    </a>
                                </div>
                                <span className="management-metric">
                                    {tagRes.count}
                                    <strong>{record.count}</strong>
                                </span>
                            </div>
                            <div className="management-actions" role="group" aria-label={record.text}>
                                {tagActions.map(({ action, Icon }) => (
                                    <Button
                                        key={action}
                                        type="text"
                                        disabled={disabled}
                                        title={tagRes[action]}
                                        aria-label={tagRes[action]}
                                        danger={action === "delete"}
                                        icon={<Icon />}
                                        onClick={() => openAction(record, action)}
                                    />
                                ))}
                            </div>
                        </li>
                    ))}
                </ul>
            ) : (
                <div className="management-panel">
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} style={{ paddingBlock: token.paddingXL }} />
                </div>
            )}
            <Pagination
                hideOnSinglePage
                align="end"
                simple={compact}
                current={data?.page || 1}
                pageSize={data?.size || data?.defaultPageSize || 10}
                total={data?.totalElements || 0}
                onChange={(page, size) => navigate(buildUrl(page, size, searchKey))}
            />
            <Modal
                open={actionState.open}
                title={getActionTitle()}
                onCancel={closeAction}
                onOk={executeAction}
                okText={
                    actionState.action === "merge"
                        ? tagRes.confirmMerge
                        : actionState.action === "delete"
                        ? tagRes.confirmDelete
                        : tagRes.confirmRename
                }
                okButtonProps={{
                    danger: actionState.action === "delete",
                    loading: actionState.submitting,
                    disabled,
                }}
                cancelText={getRes().common.cancel}
                destroyOnHidden
                width={compact ? undefined : 680}
            >
                <div style={{ display: "flex", flexDirection: "column", gap: token.margin, overflowWrap: "anywhere" }}>
                    <div>
                        <Typography.Text type="secondary">
                            {tagRes.name}
                            {getLabelValueSeparator()}
                        </Typography.Text>
                        <strong>{actionState.record?.text}</strong>
                    </div>
                    {actionState.action !== "delete" ? (
                        <Input
                            aria-label={tagRes.targetTag}
                            addonBefore={compact ? undefined : tagRes.targetTag}
                            value={actionState.targetTag}
                            placeholder={tagRes.targetTagPlaceholder}
                            disabled={disabled}
                            onChange={(event) =>
                                setActionState((prev) => ({
                                    ...prev,
                                    targetTag: event.target.value,
                                    preview: undefined,
                                }))
                            }
                        />
                    ) : (
                        <Typography.Text type="secondary">{tagRes.deleteWarning}</Typography.Text>
                    )}
                    <Space wrap>
                        <Button loading={actionState.previewLoading} disabled={disabled} onClick={loadPreview}>
                            {tagRes.preview}
                        </Button>
                        {actionState.preview ? (
                            <Typography.Text type="secondary">
                                {formatMessage(tagRes.affectedArticles, {
                                    count: actionState.preview.affectedArticleCount,
                                })}
                            </Typography.Text>
                        ) : null}
                    </Space>
                    {actionState.preview ? (
                        actionState.preview.articles.length > 0 ? (
                            <>
                                <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
                                    {actionState.preview.articles.map((article) => (
                                        <li
                                            key={article.id}
                                            style={{
                                                borderTop: "1px solid " + token.colorSplit,
                                                paddingBlock: token.paddingSM,
                                            }}
                                        >
                                            <a
                                                href={getRealRouteUrl(`/article-edit?id=${article.id}`)}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                {article.title}
                                            </a>
                                            <div
                                                style={{
                                                    display: "grid",
                                                    gridTemplateColumns:
                                                        "repeat(auto-fit,minmax(min(100%, 220px), 1fr))",
                                                    gap: token.marginXS,
                                                    marginTop: token.marginXS,
                                                }}
                                            >
                                                {[
                                                    [tagRes.before, article.beforeKeywords],
                                                    [tagRes.after, article.afterKeywords],
                                                ].map(([label, value]) => (
                                                    <div key={label}>
                                                        <Typography.Text
                                                            type="secondary"
                                                            style={{ display: "block", fontSize: 13 }}
                                                        >
                                                            {label}
                                                        </Typography.Text>
                                                        {value || "—"}
                                                    </div>
                                                ))}
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                                {actionState.preview.hasMore ? (
                                    <Typography.Text type="secondary">
                                        {formatMessage(tagRes.previewMore, { count: previewLimit })}
                                    </Typography.Text>
                                ) : null}
                            </>
                        ) : (
                            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={tagRes.previewEmpty} />
                        )
                    ) : null}
                </div>
            </Modal>
        </ManagementPage>
    );
};

export default TagManagement;

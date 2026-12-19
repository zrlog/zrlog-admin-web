import { useAdminScreens } from "../../common/useAdminScreens";
import { getErrorMessage } from "../../utils/error-message";
import Typography from "@zrlog/ui/antd/Typography";
import type { MenuProps } from "antd";
import { Button, Checkbox, Drawer, Dropdown, Modal, Select, Space, theme, Tooltip } from "antd";
import Tag from "@zrlog/ui/antd/Tag";
import Input from "@zrlog/ui/antd/Input";
import { useUiApp } from "@zrlog/ui/feedback";
import AppsIcon from "@zrlog/ui/icons/apps";
import CopyIcon from "@zrlog/ui/icons/copy";
import DeleteIcon from "@zrlog/ui/icons/delete";
import DownloadIcon from "@zrlog/ui/icons/download";
import EditIcon from "@zrlog/ui/icons/edit";
import ImageFileIcon from "@zrlog/ui/icons/image-file";
import FileTextIcon from "@zrlog/ui/icons/file-text";
import ArchiveIcon from "@zrlog/ui/icons/archive";
import FolderAddIcon from "@zrlog/ui/icons/folder-add";
import LinkIcon from "@zrlog/ui/icons/link";
import MoreIcon from "@zrlog/ui/icons/more";
import CloudUploadIcon from "@zrlog/ui/icons/cloud-upload";
import InfoIcon from "@zrlog/ui/icons/info";
import ArrowUpIcon from "@zrlog/ui/icons/arrow-up";
import ArrowDownIcon from "@zrlog/ui/icons/arrow-down";
import RefreshIcon from "@zrlog/ui/icons/refresh";
import UploadIcon from "@zrlog/ui/icons/upload";
import VideoIcon from "@zrlog/ui/icons/video";
import WarningIcon from "@zrlog/ui/icons/warning";
import {
    CSSProperties,
    FunctionComponent,
    KeyboardEvent,
    ReactNode,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import { Link, useSearchParams } from "react-router-dom";

import { useTheme } from "antd-style";
import { useAxiosBaseInstance } from "../../base/AppBase";
import { ADMIN_ERROR_CODE } from "../../common/admin-error-code";
import { addToCache, getCacheByKey } from "../../utils/cache";
import { getLabelValueSeparator, getRealRouteUrl, getRes, tryAppendBackendServerUrl } from "../../utils/constants";
import TimeAgo from "@zrlog/editor/dist/editor/TimeAgo";
import FileManagerView from "./view";
import FileDetailMetadata from "./detail-metadata";
import { FileEntry, formatSize, getFileIcon, hasAction, hasDirectoryAction, isExternalPath, isImage } from "./shared";
import BaseDragger, { DraggerUploadResponse } from "@zrlog/editor/dist/editor/common/BaseDragger";
import BackendImage, { resolveBackendImageSrc } from "../../common/BackendImage";
import { postRefreshCacheSse } from "../../utils/sse-utils";
import type { ApiResponse } from "../../type";
import { buildBackgroundTaskResult } from "../../utils/background-task-result";

const { Paragraph, Text } = Typography;

const FILE_MANAGER_API = "/api/admin/file-manager";
const UPLOAD_API = "/api/admin/upload";
const FILE_MANAGER_VIEW_MODE_CACHE_KEY = "fileManager/viewMode";
const EXTERNAL_ROOT = "/external";

export type FileManagerData = {
    shortcuts?: FileEntry[];
    entries: FileEntry[];
    directoryActions?: ("UPLOAD" | "MKDIR")[];
};

type FileManagerProps = {
    data?: FileManagerData;
    style?: CSSProperties;
};

type ReplaceArticleResourceUrlResponse = {
    scannedArticles: number;
    updatedArticles: number;
    updatedFields: number;
};

type ResourceTypeItem = {
    key: string;
    label: string;
    icon: ReactNode;
};

type FileManagerSortBy = "time" | "name" | "size";
type FileManagerSortOrder = "asc" | "desc";

const normalizeSortBy = (value: string | null): FileManagerSortBy => {
    return value === "name" || value === "size" || value === "time" ? value : "time";
};

const normalizeSortOrder = (value: string | null): FileManagerSortOrder | undefined => {
    return value === "asc" || value === "desc" ? value : undefined;
};

const FileManager: FunctionComponent<FileManagerProps> = ({ data, style }) => {
    const { token } = theme.useToken();
    const themeVars = useTheme();
    const screens = useAdminScreens();
    const axiosInstance = useAxiosBaseInstance();
    const { message: msgApi, modal } = useUiApp();
    const borderSecondary = `${token.lineWidth}px ${token.lineType} ${token.colorBorderSecondary}`;
    const res = getRes().fileManager;

    const [searchParams, setSearchParams] = useSearchParams();
    const currentPath = searchParams.get("path") || "";
    const searchKey = searchParams.get("key") || "";
    const resourceType = searchParams.get("resourceType") || "all";
    const sortBy = normalizeSortBy(searchParams.get("sortBy"));
    const sortOrder = normalizeSortOrder(searchParams.get("sortOrder")) || (sortBy === "name" ? "asc" : "desc");
    const urlViewMode = searchParams.get("view");
    const cachedViewMode = getCacheByKey(FILE_MANAGER_VIEW_MODE_CACHE_KEY);
    const viewMode =
        urlViewMode === "grid" || urlViewMode === "list"
            ? urlViewMode
            : cachedViewMode === "grid" || cachedViewMode === "list"
            ? cachedViewMode
            : "grid";
    const setCurrentPath = (path: string) => {
        setSearchParams((prev) => {
            prev.delete("key");
            if (resourceType === "broken" || (resourceType === "external" && !path.startsWith(EXTERNAL_ROOT)) || !path)
                prev.delete("resourceType");
            prev.set("path", path);
            return prev;
        });
    };
    const setSearchKey = (key: string) => {
        setSearchParams(
            (prev) => {
                const nextKey = key.trim();
                if (nextKey) {
                    prev.set("key", nextKey);
                    prev.delete("path");
                } else {
                    prev.delete("key");
                }
                prev.delete("_refresh");
                return prev;
            },
            { replace: true }
        );
    };

    const setViewMode = (view: "grid" | "list") => {
        addToCache(FILE_MANAGER_VIEW_MODE_CACHE_KEY, view);
        setSearchParams((prev) => {
            prev.set("view", view);
            return prev;
        });
    };
    const setResourceTypeFilter = (type: string) => {
        setSearchParams(
            (prev) => {
                if (type === "all") {
                    prev.delete("resourceType");
                } else {
                    prev.set("resourceType", type);
                }
                if (type === "broken") {
                    prev.delete("path");
                } else if (type === "external" && !searchKey && !currentPath.startsWith(EXTERNAL_ROOT)) {
                    prev.set("path", EXTERNAL_ROOT);
                } else if (!searchKey && (!currentPath || (currentPath.startsWith(EXTERNAL_ROOT) && type !== "all"))) {
                    prev.set("path", "/attached");
                }
                return prev;
            },
            { replace: true }
        );
    };
    const changeSort = (key: string) => {
        setSearchParams(
            (prev) => {
                if (key === "asc" || key === "desc") {
                    prev.set("sortOrder", key);
                } else {
                    prev.set("sortBy", key);
                    prev.set("sortOrder", sortOrder);
                }
                return prev;
            },
            { replace: true }
        );
    };
    const shortcuts = data?.shortcuts ?? [];
    const entries = data?.entries ?? [];
    const directoryActions = data?.directoryActions ?? [];
    const effectivePath = currentPath || "";
    const [newFolderOpen, setNewFolderOpen] = useState(false);
    const [newFolderName, setNewFolderName] = useState("");
    const [renameTarget, setRenameTarget] = useState<FileEntry | null>(null);
    const [renameName, setRenameName] = useState("");
    const [renameSyncReferences, setRenameSyncReferences] = useState(true);
    const [renameSubmitting, setRenameSubmitting] = useState(false);
    const [reuploadTarget, setReuploadTarget] = useState<FileEntry | null>(null);
    const [reuploading, setReuploading] = useState(false);
    const [previewSrc, setPreviewSrc] = useState<string | null>(null);
    const [previewContent, setPreviewContent] = useState<{ name: string; content: string } | null>(null);
    const [selectedEntry, setSelectedEntry] = useState<FileEntry | null>(null);
    const [detailOpen, setDetailOpen] = useState(false);
    const [referenceRefreshing, setReferenceRefreshing] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState<FileEntry | null>(null);
    const contentAreaRef = useRef<HTMLDivElement | null>(null);
    const entryRefMap = useRef<Record<string, HTMLDivElement | null>>({});
    const referenceResourceView =
        currentPath.startsWith(EXTERNAL_ROOT) ||
        resourceType === "external" ||
        resourceType === "broken" ||
        resourceType === "unused";

    const refreshData = async () => {
        setSearchParams((prev) => {
            prev.set("_refresh", Date.now().toString());
            return prev;
        });
    };

    const refreshReferenceIndex = async () => {
        setReferenceRefreshing(true);
        try {
            const { data } = await axiosInstance.post<ApiResponse<boolean>>(
                FILE_MANAGER_API + "/refreshReferenceIndex"
            );
            if (data.error) {
                msgApi.error(data.message);
                return;
            }
            if (data.data === false) {
                msgApi.warning(data.message || getRes().common.operationCompleted);
            } else {
                msgApi.success(data.message || getRes().common.operationCompleted);
            }
            await refreshData();
        } finally {
            setReferenceRefreshing(false);
        }
    };

    useEffect(() => {
        addToCache(FILE_MANAGER_VIEW_MODE_CACHE_KEY, viewMode);
    }, [viewMode]);

    const handlePreview = async (entry: FileEntry) => {
        const isImg = entry.image === true;
        const isText = entry.textPreviewable === true;

        if (isImg) {
            setPreviewSrc(entry.path.startsWith("/") ? entry.path : entry.path);
        } else if (isText) {
            try {
                const { data } = await axiosInstance.get(FILE_MANAGER_API + "/read", {
                    params: { path: entry.path },
                });
                if (data.error) throw data;
                setPreviewContent({ name: entry.name, content: data.data });
            } catch (e) {
                msgApi.error(getErrorMessage(e, res.readFailed));
            }
        }
    };

    const getMatchedRoot = useCallback(
        (path: string) => {
            return [...shortcuts]
                .sort((a, b) => b.path.length - a.path.length)
                .find((root) => path.startsWith(root.path));
        },
        [shortcuts]
    );
    const activeRoot = getMatchedRoot(effectivePath);

    // 面包屑
    const breadcrumbItems = (() => {
        if (!effectivePath) {
            return [{ key: "", title: res.title }];
        }
        const matchedRoot = activeRoot;
        if (!matchedRoot) {
            return [{ key: "", title: <a onClick={() => setCurrentPath("")}>{res.title}</a> }];
        }
        const rootKey = matchedRoot.path;
        const rootTitle = matchedRoot.name;
        const relativePath = effectivePath.substring(rootKey.length).replace(/^\/+/, "");
        const items = [
            {
                key: rootKey,
                title: <a onClick={() => setCurrentPath(rootKey)}>{rootTitle}</a>,
            },
        ];
        if (relativePath) {
            const parts = relativePath.split("/").filter(Boolean);
            parts.forEach((part, index) => {
                const path = `${rootKey}/${parts.slice(0, index + 1).join("/")}`;
                items.push({
                    key: path,
                    title: <a onClick={() => setCurrentPath(path)}>{part}</a>,
                });
            });
        }
        return [{ key: "", title: <a onClick={() => setCurrentPath("")}>{res.title}</a> }, ...items];
    })();

    const submitFileChange = async (operation: "delete" | "rename", params: URLSearchParams) => {
        const send = () => axiosInstance.post<ApiResponse<boolean>>(`${FILE_MANAGER_API}/${operation}?${params}`);
        const { data } = await send();
        if (data.error !== ADMIN_ERROR_CODE.attachmentInUse) return data;
        const action = operation === "delete" ? getRes().common.delete : res.rename;
        const confirmed = await new Promise<boolean>((resolve) => {
            modal.confirm({
                title: action,
                content: (
                    <Space orientation="vertical">
                        <Text strong style={{ overflowWrap: "anywhere" }}>
                            {params.get("path")?.split("/").pop()}
                        </Text>
                        <Text>{data.message}</Text>
                    </Space>
                ),
                okText: action,
                cancelText: getRes().common.cancel,
                okButtonProps: { danger: true },
                onOk: () => resolve(true),
                onCancel: () => resolve(false),
            });
        });
        if (!confirmed) return;
        // The acknowledgement belongs only to this request and is never persisted.
        params.set("confirmReferences", "true");
        return (await send()).data;
    };

    const handleDelete = async (entry: FileEntry) => {
        const params = new URLSearchParams({ path: entry.path });
        const data = await submitFileChange("delete", params);
        if (!data) return;
        if (data.error) {
            msgApi.error(data.message || getRes().error.requestFailed);
            return;
        }
        msgApi.success(data.message || getRes().common.operationCompleted);
        setDeleteTarget(null);
        if (selectedEntry?.path === entry.path) {
            setSelectedEntry(null);
            setDetailOpen(false);
        }
        await refreshData();
    };

    const isExternalReferenceEntry = (entry?: FileEntry | null) =>
        hasAction(entry, "UPDATE_REFERENCES") &&
        (entry?.path.startsWith(`${EXTERNAL_ROOT}/`) || isExternalPath(entry?.path || ""));

    const isMissingReferenceEntry = (entry?: FileEntry | null) =>
        hasAction(entry, "UPDATE_REFERENCES") && entry?.missing === true;

    const isReuploadMissingReferenceEntry = (entry?: FileEntry | null) =>
        hasAction(entry, "REUPLOAD") && entry?.missing === true;

    const isReplaceArticleResourceUrlEntry = (entry?: FileEntry | null) =>
        isExternalReferenceEntry(entry) || isMissingReferenceEntry(entry);

    const getReferenceReplacementValue = (entry: FileEntry) => {
        if (entry.type === "directory" && entry.path.startsWith(`${EXTERNAL_ROOT}/`)) {
            return entry.path.substring(EXTERNAL_ROOT.length + 1);
        }
        return entry.path;
    };

    const getReplaceArticleResourceUrlAction = (entry?: FileEntry | null) =>
        isMissingReferenceEntry(entry)
            ? res.replaceArticleResourceUrl.replaceMissingAction
            : res.replaceArticleResourceUrl.action;

    const getReplaceArticleResourceUrlTitle = (entry?: FileEntry | null) =>
        isMissingReferenceEntry(entry)
            ? res.replaceArticleResourceUrl.replaceMissingTitle
            : res.replaceArticleResourceUrl.title;

    const getReplaceArticleResourceUrlTip = (entry?: FileEntry | null) =>
        isMissingReferenceEntry(entry) ? res.replaceArticleResourceUrl.missingTip : res.replaceArticleResourceUrl.tip;

    const getReplaceArticleResourceUrlPlaceholder = (entry?: FileEntry | null) =>
        isMissingReferenceEntry(entry)
            ? res.replaceArticleResourceUrl.newReferencePlaceholder
            : res.replaceArticleResourceUrl.newDomainPlaceholder;

    const getEditableName = (entry: FileEntry) => {
        if (isReplaceArticleResourceUrlEntry(entry)) {
            return getReferenceReplacementValue(entry);
        }
        return entry.name;
    };

    const openRename = (entry: FileEntry) => {
        setRenameTarget(entry);
        setRenameName(getEditableName(entry));
        setRenameSyncReferences(hasAction(entry, "UPDATE_REFERENCES"));
    };

    const openReupload = (entry: FileEntry) => {
        setReuploadTarget(entry);
        setReuploading(false);
    };

    const resetReupload = () => {
        setReuploadTarget(null);
        setReuploading(false);
    };

    const resetRename = () => {
        setRenameTarget(null);
        setRenameName("");
        setRenameSyncReferences(true);
    };

    const handleRename = async () => {
        if (!renameTarget || !renameName.trim()) return;
        const nextName = renameName.trim();
        if (nextName === getEditableName(renameTarget)) {
            return;
        }
        setRenameSubmitting(true);
        try {
            if (hasAction(renameTarget, "RENAME")) {
                const params = new URLSearchParams({
                    path: renameTarget.path,
                    newName: nextName,
                    syncArticleReferences: String(renameSyncReferences && hasAction(renameTarget, "UPDATE_REFERENCES")),
                });
                const data = await submitFileChange("rename", params);
                if (!data) return;
                if (data.error) {
                    msgApi.error(data.message || getRes().error.requestFailed);
                    return;
                }
                msgApi.success(data.message || getRes().common.operationCompleted);
            } else if (hasAction(renameTarget, "UPDATE_REFERENCES")) {
                const data = await postRefreshCacheSse<ApiResponse<ReplaceArticleResourceUrlResponse>>(
                    `${FILE_MANAGER_API}/article-resource-url/replace`,
                    {
                        body: {
                            fromUrl: getReferenceReplacementValue(renameTarget),
                            toUrl: nextName,
                        },
                        messageApi: msgApi,
                        messageKey: "replaceArticleResourceUrl",
                        waitForComplete: true,
                        backgroundTaskTitle: getReplaceArticleResourceUrlTitle(renameTarget),
                        getBackgroundTaskResult: (response) =>
                            buildBackgroundTaskResult(response, {
                                successDescription: (item) => item.message || getRes().common.operationCompleted,
                            }),
                    }
                );
                if (data.error) {
                    msgApi.error(data.message);
                    return;
                }
                msgApi.success(data.message || getRes().common.operationCompleted);
            }
            resetRename();
        } finally {
            setRenameSubmitting(false);
        }
        await refreshData();
    };

    const handleMkdir = async () => {
        if (!newFolderName.trim()) return;
        const basePath = effectivePath;
        const newPath = basePath.endsWith("/")
            ? basePath + newFolderName.trim()
            : basePath + "/" + newFolderName.trim();
        const params = new URLSearchParams({ path: newPath });
        const { data } = await axiosInstance.post(`${FILE_MANAGER_API}/mkdir?${params.toString()}`);
        if (data.error) {
            msgApi.error(data.message || getRes().error.requestFailed);
            return;
        }
        msgApi.success(data.message || getRes().common.operationCompleted);
        setNewFolderOpen(false);
        setNewFolderName("");
        await refreshData();
    };

    const handleReuploadSuccess = (data: DraggerUploadResponse & { message?: string }) => {
        msgApi.success(data.message || getRes().common.operationCompleted);
        resetReupload();
        void refreshData();
    };

    const handleCopyUrl = (entry: FileEntry) => {
        const url = isExternalPath(entry.path) ? entry.path : tryAppendBackendServerUrl(entry.path);
        navigator.clipboard.writeText(url).then(() => {
            msgApi.success(res.urlCopied);
        });
    };

    const getEntryDisplayName = useCallback((entry: FileEntry) => {
        if (!isExternalPath(entry.path)) {
            return entry.originalName || entry.name;
        }
        try {
            const url = new URL(entry.path.startsWith("//") ? `https:${entry.path}` : entry.path);
            const pathName = url.pathname.split("/").filter(Boolean).pop();
            return pathName || url.hostname || entry.name;
        } catch (e) {
            const parts = entry.path.split("/").filter(Boolean);
            return parts[parts.length - 1] || entry.name;
        }
    }, []);

    const getReferenceText = (entry: FileEntry) => {
        const count = entry.referenceCount || 0;
        return count > 0 ? res.referenceCount.replace("{count}", count.toString()) : res.unreferenced;
    };

    const shouldShowReferenceCount = (entry: FileEntry) =>
        entry.access !== "ADMIN_ONLY" && (entry.type === "file" || hasAction(entry, "UPDATE_REFERENCES"));

    const getReferenceUsageText = (reference: NonNullable<FileEntry["references"]>[number]) => {
        const usages = [];
        if (reference.draftKind) usages.push(res.referenceUsage[reference.draftKind]);
        if (reference.thumbnail) {
            usages.push(res.referenceUsage.thumbnail);
        }
        if (reference.content) {
            usages.push(res.referenceUsage.content);
        }
        return usages.length > 0 ? usages.join(" / ") : res.referenceUsage.unknown;
    };

    const renderReferenceImpactPreview = (entry: FileEntry, deleting = false) => {
        const references = entry.references || [];
        const syncDisabled =
            !deleting && hasAction(entry, "RENAME") && hasAction(entry, "UPDATE_REFERENCES") && !renameSyncReferences;

        return (
            <div
                style={{
                    padding: token.paddingSM,
                    border: borderSecondary,
                    borderRadius: themeVars.borderRadius,
                    background: token.colorBgElevated,
                }}
            >
                <Space orientation="vertical" size={4} style={{ width: "100%" }}>
                    <Text strong>{res.replaceArticleResourceUrl.impactTitle}</Text>
                    {syncDisabled && <Text type="secondary">{res.replaceArticleResourceUrl.syncDisabled}</Text>}
                    {references.length > 0 ? (
                        <>
                            {deleting && <Text type="danger">{res.replaceArticleResourceUrl.deleteWarning}</Text>}
                            {!deleting && !syncDisabled && references.some((ref) => ref.draftKind === "revision") && (
                                <Text type="warning">{res.replaceArticleResourceUrl.revisionWarning}</Text>
                            )}
                            <Text type="secondary">
                                {res.replaceArticleResourceUrl.impactSummary.replace(
                                    "{count}",
                                    references.length.toString()
                                )}
                            </Text>
                            <Space
                                orientation="vertical"
                                size={4}
                                style={{ width: "100%", maxHeight: 180, overflowY: "auto" }}
                            >
                                {references.map((reference) => (
                                    <div
                                        key={`${reference.logId}-${reference.draftKind || "article"}`}
                                        style={{
                                            display: "flex",
                                            alignItems: "center",
                                            gap: token.marginXS,
                                            minWidth: 0,
                                        }}
                                    >
                                        <Link
                                            to={getRealRouteUrl(`/article-edit?id=${reference.logId}`)}
                                            style={{ flex: 1, minWidth: 0 }}
                                        >
                                            <Text ellipsis>{reference.title || reference.logId}</Text>
                                        </Link>
                                        <Tag style={{ marginInlineEnd: 0 }}>{getReferenceUsageText(reference)}</Tag>
                                    </div>
                                ))}
                            </Space>
                        </>
                    ) : (
                        <Text type="secondary">{res.replaceArticleResourceUrl.noImpact}</Text>
                    )}
                </Space>
            </div>
        );
    };

    const contextMenuItems = (entry: FileEntry): MenuProps["items"] => {
        const items: NonNullable<MenuProps["items"]> = [
            { key: "details", label: res.detailTitle, icon: <InfoIcon />, onClick: () => showDetails(entry) },
        ];

        if (hasAction(entry, "COPY_URL")) {
            items.push({
                key: "copy",
                label: res.copyUrl,
                icon: <CopyIcon />,
                onClick: () => handleCopyUrl(entry),
            });
        }
        if (hasAction(entry, "DOWNLOAD")) {
            items.push({
                key: "download",
                icon: <DownloadIcon />,
                label: res.download,
                onClick: () => {
                    const params = new URLSearchParams({ path: entry.path });
                    window.open(
                        tryAppendBackendServerUrl(`${FILE_MANAGER_API}/download?${params.toString()}`),
                        "_blank"
                    );
                },
            });
        }
        if (hasAction(entry, "PREVIEW")) {
            items.push({
                key: "preview",
                icon: <ImageFileIcon />,
                label: res.preview,
                onClick: () => handlePreview(entry),
                disabled: !(entry.image === true || entry.textPreviewable === true),
            });
        }

        if (isReplaceArticleResourceUrlEntry(entry)) {
            items.push({
                key: "replaceArticleResourceUrl",
                label: getReplaceArticleResourceUrlAction(entry),
                icon: <EditIcon />,
                onClick: () => openRename(entry),
            });
        }

        if (isReuploadMissingReferenceEntry(entry)) {
            items.push({
                key: "reuploadMissingResource",
                label: res.reuploadMissingAction,
                icon: <UploadIcon />,
                onClick: () => openReupload(entry),
            });
        }

        if (hasAction(entry, "RENAME") || hasAction(entry, "DELETE")) {
            items.push({ type: "divider" });
            if (hasAction(entry, "RENAME")) {
                items.push({
                    key: "rename",
                    label: res.rename,
                    icon: <EditIcon />,
                    onClick: () => {
                        openRename(entry);
                    },
                });
            }
            if (hasAction(entry, "DELETE")) {
                items.push({
                    key: "delete",
                    label: <span style={{ color: token.colorError }}>{getRes().common.delete}</span>,
                    onClick: () => setDeleteTarget(entry),
                    icon: <DeleteIcon style={{ color: token.colorError }} />,
                });
            }
        }
        return items;
    };

    const showDetails = (entry: FileEntry) => {
        setSelectedEntry(entry);
        setDetailOpen(true);
    };

    const handleEntryClick = (entry: FileEntry) => {
        if (entry.type === "directory" || hasAction(entry, "OPEN")) {
            setDetailOpen(false);
            setCurrentPath(entry.path);
        } else {
            showDetails(entry);
        }
    };

    const renderGridItem = (entry: FileEntry) => {
        const folder = entry.type === "directory";
        const selected = selectedEntry?.path === entry.path;
        const name = getEntryDisplayName(entry);
        const caption = name.replace(/^([a-f0-9]{6})[a-f0-9]{22,}([a-f0-9]{4}\.[a-z0-9]+)$/i, "$1…$2");
        const menu: MenuProps = {
            items: contextMenuItems(entry),
            onClick: ({ domEvent }) => domEvent.stopPropagation(),
        };
        return (
            <Dropdown key={entry.path} menu={menu} trigger={["contextMenu"]}>
                <div
                    ref={(el) => {
                        entryRefMap.current[entry.path] = el;
                    }}
                    tabIndex={selected ? 0 : -1}
                    role="option"
                    aria-selected={selected}
                    className="file-grid-item"
                    onClick={() => handleEntryClick(entry)}
                    onFocus={() => setSelectedEntry(entry)}
                    style={{
                        minWidth: 0,
                        overflow: "hidden",
                        cursor: "pointer",
                        border: selected
                            ? `${token.lineWidth}px ${token.lineType} ${token.colorPrimary}`
                            : `${token.lineWidth}px ${token.lineType} ${token.colorSplit}`,
                        borderRadius: token.borderRadiusLG,
                        background: selected ? token.colorPrimaryBg : token.colorBgContainer,
                    }}
                >
                    {!folder && (
                        <div
                            style={{
                                aspectRatio: "5 / 3",
                                display: "grid",
                                placeItems: "center",
                                background: token.colorFillAlter,
                                overflow: "hidden",
                            }}
                        >
                            {isImage(entry) && !entry.missing ? (
                                <img
                                    src={resolveBackendImageSrc(entry.path)}
                                    alt={name}
                                    loading="lazy"
                                    style={{
                                        width: "100%",
                                        height: "100%",
                                        minHeight: 0,
                                        minWidth: 0,
                                        objectFit: "cover",
                                    }}
                                />
                            ) : (
                                <Space orientation="vertical" align="center" size={6}>
                                    {getFileIcon(entry, token, screens.sm ? 42 : 30)}
                                    <Text type="secondary">{res.resourceType[getResourceType(entry)]}</Text>
                                </Space>
                            )}
                        </div>
                    )}
                    <div
                        style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            padding: screens.sm ? "9px 10px 9px 14px" : "6px 4px 6px 10px",
                        }}
                    >
                        {folder && getFileIcon(entry, token, 22)}
                        <Text
                            title={name}
                            ellipsis
                            style={{ minWidth: 0, flex: 1, fontWeight: 500, fontSize: screens.sm ? 14 : 13 }}
                        >
                            {caption}
                        </Text>
                        {entry.missing && <Tag color="warning">{res.resourceType.broken}</Tag>}
                        {!!entry.referenceCount && screens.sm && (
                            <Tooltip title={getReferenceText(entry)}>
                                <Text type="secondary" style={{ fontSize: 12 }}>
                                    <LinkIcon /> {entry.referenceCount}
                                </Text>
                            </Tooltip>
                        )}
                        <Dropdown menu={menu} trigger={["click"]}>
                            <Button
                                type="text"
                                size="small"
                                aria-label={res.actions.replace("{name}", name)}
                                onClick={(e) => e.stopPropagation()}
                                icon={<MoreIcon size={18} />}
                            />
                        </Dropdown>
                    </div>
                </div>
            </Dropdown>
        );
    };

    const renderListItem = (entry: FileEntry) => {
        const isDir = entry.type === "directory";
        const compact = !screens.sm;

        return (
            <Dropdown key={entry.path} menu={{ items: contextMenuItems(entry) }} trigger={["contextMenu"]}>
                <div
                    ref={(el) => {
                        entryRefMap.current[entry.path] = el;
                    }}
                    tabIndex={selectedEntry?.path === entry.path ? 0 : -1}
                    role="option"
                    aria-selected={selectedEntry?.path === entry.path}
                    style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        padding: compact ? "10px 12px" : "12px 18px",
                        borderTop: entry === visibleEntries[0] ? undefined : `1px solid ${token.colorSplit}`,
                        outlineOffset: -2,
                        background: selectedEntry?.path === entry.path ? token.colorPrimaryBg : token.colorBgContainer,
                        cursor: "pointer",
                    }}
                    onClick={() => handleEntryClick(entry)}
                    onFocus={() => setSelectedEntry(entry)}
                >
                    {getFileIcon(entry, token, 20)}
                    <Text
                        title={getEntryDisplayName(entry)}
                        ellipsis
                        style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 500 }}
                    >
                        {getEntryDisplayName(entry)}
                    </Text>
                    {!isDir && (
                        <Text type="secondary" style={{ fontSize: 12, whiteSpace: "nowrap" }}>
                            {formatSize(entry.size)}
                        </Text>
                    )}
                    {!compact && shouldShowReferenceCount(entry) && (
                        <Tag color={entry.referenced ? "processing" : "default"} style={{ marginInlineEnd: 0 }}>
                            {getReferenceText(entry)}
                        </Tag>
                    )}
                    {entry.missing === true && <Tag color="warning">{res.resourceType.broken}</Tag>}
                    {!compact && entry.lastModified > 0 && (
                        <Text type="secondary" style={{ fontSize: 12, whiteSpace: "nowrap" }}>
                            <TimeAgo timestamp={entry.lastModified} />
                        </Text>
                    )}
                    {compact ? (
                        <Button
                            type="text"
                            aria-label={res.detailTitle}
                            icon={<InfoIcon style={{ fontSize: 18 }} />}
                            onClick={(e) => {
                                e.stopPropagation();
                                showDetails(entry);
                            }}
                        />
                    ) : (
                        <Space size={4}>
                            {hasAction(entry, "PREVIEW") && (
                                <Tooltip title={res.preview}>
                                    <Button
                                        size="small"
                                        type="text"
                                        icon={<ImageFileIcon />}
                                        disabled={!(entry.image === true || entry.textPreviewable === true)}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            void handlePreview(entry);
                                        }}
                                    />
                                </Tooltip>
                            )}
                            {hasAction(entry, "COPY_URL") && (
                                <Tooltip title={res.copyUrl}>
                                    <Button
                                        size="small"
                                        type="text"
                                        icon={<CopyIcon />}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            handleCopyUrl(entry);
                                        }}
                                    />
                                </Tooltip>
                            )}
                            {isReuploadMissingReferenceEntry(entry) && (
                                <Tooltip title={res.reuploadMissingAction}>
                                    <Button
                                        size="small"
                                        type="text"
                                        icon={<UploadIcon />}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            openReupload(entry);
                                        }}
                                    />
                                </Tooltip>
                            )}
                            {(hasAction(entry, "RENAME") || hasAction(entry, "DELETE")) && (
                                <>
                                    {hasAction(entry, "RENAME") && (
                                        <Tooltip title={res.rename}>
                                            <Button
                                                size="small"
                                                type="text"
                                                icon={<EditIcon />}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    openRename(entry);
                                                }}
                                            />
                                        </Tooltip>
                                    )}
                                    {hasAction(entry, "DELETE") && (
                                        <Tooltip title={getRes().common.delete}>
                                            <Button
                                                size="small"
                                                type="text"
                                                danger
                                                aria-label={getRes().common.delete}
                                                icon={<DeleteIcon />}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setDeleteTarget(entry);
                                                }}
                                            />
                                        </Tooltip>
                                    )}
                                </>
                            )}
                        </Space>
                    )}
                </div>
            </Dropdown>
        );
    };

    const isRootOverview = !effectivePath && !searchKey && resourceType === "all";
    const canUpload = hasDirectoryAction(directoryActions, "UPLOAD");
    const canMkdir = hasDirectoryAction(directoryActions, "MKDIR");
    const getResourceType = useCallback((entry: FileEntry) => {
        if (entry.missing === true) return "broken";
        if (entry.type === "directory") return "directory";
        if (isExternalPath(entry.path)) return "external";
        if (isImage(entry)) return "image";
        const mimeType = (entry.mimeType || "").toLowerCase();
        if (mimeType.startsWith("video/")) return "video";
        if (mimeType.includes("zip") || mimeType.includes("rar") || mimeType.includes("7z")) return "archive";
        if (
            mimeType.startsWith("text/") ||
            mimeType.includes("pdf") ||
            mimeType.includes("word") ||
            mimeType.includes("excel")
        ) {
            return "document";
        }
        return "file";
    }, []);
    const categoryItems = useMemo<ResourceTypeItem[]>(
        () => [
            { key: "all", label: res.resourceType.all, icon: <AppsIcon selected={resourceType === "all"} /> },
            {
                key: "image",
                label: res.resourceType.image,
                icon: <ImageFileIcon selected={resourceType === "image"} />,
            },
            {
                key: "document",
                label: res.resourceType.document,
                icon: <FileTextIcon selected={resourceType === "document"} />,
            },
            { key: "video", label: res.resourceType.video, icon: <VideoIcon selected={resourceType === "video"} /> },
            {
                key: "archive",
                label: res.resourceType.archive,
                icon: <ArchiveIcon selected={resourceType === "archive"} />,
            },
            {
                key: "external",
                label: res.resourceType.external,
                icon: <LinkIcon selected={resourceType === "external"} />,
            },
            {
                key: "broken",
                label: res.resourceType.broken,
                icon: <WarningIcon selected={resourceType === "broken"} />,
            },
            {
                key: "unused",
                label: res.resourceType.unused,
                icon: <DeleteIcon selected={resourceType === "unused"} />,
            },
        ],
        [res.resourceType, resourceType]
    );
    const visibleEntries = useMemo(() => {
        const filtered = entries.filter((entry) => {
            if (resourceType === "all" || (entry.type === "directory" && resourceType !== "broken" && !searchKey))
                return true;
            if (resourceType === "unused") {
                return entry.type === "file" && !isExternalPath(entry.path) && entry.referenced !== true;
            }
            if (resourceType === "broken") {
                return entry.missing === true;
            }
            if (resourceType === "directory") return entry.type === "directory";
            return getResourceType(entry) === resourceType;
        });
        return filtered.sort((a, b) => {
            const direction = sortOrder === "asc" ? 1 : -1;
            if (a.type !== b.type) {
                return a.type === "directory" ? -1 : 1;
            }
            if (sortBy === "name") {
                return direction * getEntryDisplayName(a).localeCompare(getEntryDisplayName(b));
            }
            if (sortBy === "size") {
                const sizeCompare = (a.size || 0) - (b.size || 0);
                return sizeCompare === 0 ? a.name.localeCompare(b.name) : direction * sizeCompare;
            }
            const timeCompare = (a.lastModified || 0) - (b.lastModified || 0);
            return timeCompare === 0 ? a.name.localeCompare(b.name) : direction * timeCompare;
        });
    }, [entries, getEntryDisplayName, getResourceType, resourceType, searchKey, sortBy, sortOrder]);
    const selectedEntryType = selectedEntry ? getResourceType(selectedEntry) : "file";
    const selectedEntryUrl = selectedEntry
        ? isExternalPath(selectedEntry.path)
            ? selectedEntry.path
            : tryAppendBackendServerUrl(selectedEntry.path)
        : "";
    const selectedIndex = selectedEntry ? visibleEntries.findIndex((entry) => entry.path === selectedEntry.path) : -1;

    useEffect(() => {
        if (visibleEntries.length === 0) {
            setSelectedEntry(null);
            setDetailOpen(false);
            return;
        }
        if (!selectedEntry) {
            return;
        }
        const matched = visibleEntries.find((entry) => entry.path === selectedEntry.path);
        if (!matched) {
            setSelectedEntry(visibleEntries[0]);
            setDetailOpen(false);
        } else if (matched !== selectedEntry) {
            setSelectedEntry(matched);
        }
    }, [selectedEntry, visibleEntries]);

    useEffect(() => {
        if (!selectedEntry) {
            return;
        }
        const target = entryRefMap.current[selectedEntry.path];
        if (
            target &&
            contentAreaRef.current?.contains(document.activeElement) &&
            !target.contains(document.activeElement)
        ) {
            target.focus();
        }
        target?.scrollIntoView({ block: "nearest" });
    }, [selectedEntry]);

    const moveSelection = useCallback(
        (delta: number) => {
            if (visibleEntries.length === 0) {
                return;
            }
            const startIndex = selectedIndex >= 0 ? selectedIndex : delta > 0 ? -1 : 0;
            const nextIndex = Math.max(0, Math.min(visibleEntries.length - 1, startIndex + delta));
            setSelectedEntry(visibleEntries[nextIndex]);
        },
        [selectedIndex, visibleEntries]
    );

    const isTypingTarget = (event: KeyboardEvent<HTMLDivElement>) => {
        const target = event.target as HTMLElement | null;
        if (!target) {
            return false;
        }
        const tag = target.tagName.toLowerCase();
        return tag === "input" || tag === "textarea" || target.isContentEditable;
    };

    const handleContentKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (detailOpen || newFolderOpen || !!renameTarget || !!previewContent || !!deleteTarget) {
            return;
        }
        if (isTypingTarget(event) || (event.target as HTMLElement).closest("button, a")) {
            return;
        }

        const hasMeta = event.metaKey || event.ctrlKey;
        if (event.key === "ArrowDown" || event.key === "ArrowRight") {
            event.preventDefault();
            moveSelection(1);
            return;
        }
        if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
            event.preventDefault();
            moveSelection(-1);
            return;
        }
        if (event.key === "Home") {
            event.preventDefault();
            if (visibleEntries[0]) {
                setSelectedEntry(visibleEntries[0]);
            }
            return;
        }
        if (event.key === "End") {
            event.preventDefault();
            if (visibleEntries.length > 0) {
                setSelectedEntry(visibleEntries[visibleEntries.length - 1]);
            }
            return;
        }
        if (event.key === "Enter") {
            event.preventDefault();
            if (selectedEntry) handleEntryClick(selectedEntry);
            return;
        }
        if (event.key === " ") {
            event.preventDefault();
            if (selectedEntry && hasAction(selectedEntry, "PREVIEW")) {
                void handlePreview(selectedEntry);
            }
            return;
        }
        if (event.key === "F2") {
            event.preventDefault();
            if (selectedEntry && hasAction(selectedEntry, "RENAME")) {
                openRename(selectedEntry);
            }
            return;
        }
        if (event.key === "Delete") {
            event.preventDefault();
            if (hasAction(selectedEntry, "DELETE")) {
                setDeleteTarget(selectedEntry);
            }
            return;
        }
        if (hasMeta && event.key.toLowerCase() === "c" && selectedEntry && hasAction(selectedEntry, "COPY_URL")) {
            event.preventDefault();
            handleCopyUrl(selectedEntry);
            return;
        }
        if (event.key === "Escape") {
            event.preventDefault();
            setSelectedEntry(null);
            contentAreaRef.current?.focus();
        }
    };

    const renderUpload = (empty: boolean) =>
        canUpload &&
        effectivePath &&
        !searchKey && (
            <BaseDragger
                onSuccess={() => {
                    void refreshData();
                }}
                onError={(e) => msgApi.error(e.message || res.uploadFailed)}
                type={"any"}
                style={
                    empty
                        ? {
                              borderRadius: token.borderRadiusLG,
                              background: token.colorBgContainer,
                              padding: "48px 8px",
                          }
                        : { border: 0, background: "transparent", padding: 0 }
                }
                uploadConfig={{
                    buildUploadUrl: function (): string {
                        const params = new URLSearchParams({ dir: effectivePath + "/" });
                        return `${UPLOAD_API}?${params.toString()}`;
                    },
                    formName: "imgFile",
                    axiosInstance: axiosInstance,
                    tryAppendBackendServerUrl: tryAppendBackendServerUrl,
                }}
            >
                {empty ? (
                    <Space orientation="vertical" size={12} align="center">
                        <CloudUploadIcon style={{ fontSize: 40, color: token.colorPrimary }} />
                        <Text strong>{res.uploadDrop}</Text>
                        <Text type="secondary">{res.empty}</Text>
                    </Space>
                ) : (
                    <Button icon={<UploadIcon size={18} />} type="primary">
                        {res.upload}
                    </Button>
                )}
            </BaseDragger>
        );
    return (
        <FileManagerView
            style={style}
            screens={screens}
            token={token}
            shortcuts={shortcuts}
            activeRoot={activeRoot}
            breadcrumbItems={effectivePath && effectivePath !== activeRoot?.path ? breadcrumbItems : []}
            viewMode={viewMode}
            visibleEntries={visibleEntries}
            renderGridItem={renderGridItem}
            renderListItem={renderListItem}
            setCurrentPath={setCurrentPath}
            setViewMode={setViewMode}
            searchValue={searchKey}
            onSearchChange={setSearchKey}
            filterActions={
                <>
                    <Select
                        aria-label={res.filterType}
                        value={resourceType}
                        onChange={setResourceTypeFilter}
                        options={categoryItems.map((item) => ({
                            value: item.key,
                            label: (
                                <Space size={8}>
                                    <span style={{ display: "flex", fontSize: 16 }}>{item.icon}</span>
                                    <span>{item.label}</span>
                                </Space>
                            ),
                        }))}
                        variant="borderless"
                        style={{ width: screens.sm ? 148 : 132 }}
                        popupMatchSelectWidth={false}
                    />
                    <Dropdown
                        trigger={["click"]}
                        menu={{
                            selectable: true,
                            selectedKeys: [sortBy, sortOrder],
                            onClick: ({ key }) => changeSort(key),
                            items: [
                                ...Object.entries(res.sortBy).map(([key, label]) => ({ key, label })),
                                { type: "divider" },
                                { key: "asc", label: res.sortOrder.asc, icon: <ArrowUpIcon /> },
                                { key: "desc", label: res.sortOrder.desc, icon: <ArrowDownIcon /> },
                            ],
                        }}
                    >
                        <Button
                            type="text"
                            aria-label={res.sortBy[sortBy] + " · " + res.sortOrder[sortOrder]}
                            icon={sortOrder === "asc" ? <ArrowUpIcon size={18} /> : <ArrowDownIcon size={18} />}
                        >
                            {screens.sm && res.sortBy[sortBy]}
                        </Button>
                    </Dropdown>
                </>
            }
            emptyUpload={resourceType === "all" && !visibleEntries.length && renderUpload(true)}
            toolbarActions={
                <>
                    {canMkdir && !!effectivePath && !searchKey && (
                        <Button
                            aria-label={res.newFolder}
                            title={res.newFolder}
                            icon={<FolderAddIcon size={18} />}
                            onClick={() => {
                                setNewFolderName("");
                                setNewFolderOpen(true);
                            }}
                        >
                            {screens.sm && res.newFolder}
                        </Button>
                    )}
                    {renderUpload(false)}
                    {referenceResourceView && (
                        <Button
                            icon={<RefreshIcon />}
                            loading={referenceRefreshing}
                            onClick={() => void refreshReferenceIndex()}
                        >
                            {res.rescanReferences}
                        </Button>
                    )}
                </>
            }
            contentNotice={
                isRootOverview
                    ? res.rootOverviewActionHint
                    : effectivePath && !canUpload && !canMkdir
                    ? res.readOnlyHint
                    : undefined
            }
            overlays={
                <>
                    <Modal
                        title={res.confirmDelete}
                        open={!!deleteTarget}
                        onOk={() => {
                            if (deleteTarget) {
                                void handleDelete(deleteTarget);
                            }
                        }}
                        onCancel={() => setDeleteTarget(null)}
                        okButtonProps={{ danger: true }}
                        okText={getRes().common.delete}
                        cancelText={getRes().common.cancel}
                    >
                        <Space orientation="vertical" style={{ width: "100%" }}>
                            <Text style={{ overflowWrap: "anywhere" }}>{deleteTarget?.name}</Text>
                            {!!deleteTarget?.references?.length && renderReferenceImpactPreview(deleteTarget, true)}
                        </Space>
                    </Modal>
                    <Drawer
                        title={res.detailTitle}
                        placement={screens.md ? "right" : "bottom"}
                        size={screens.md ? 400 : "80dvh"}
                        open={detailOpen && !!selectedEntry}
                        onClose={() => setDetailOpen(false)}
                        destroyOnHidden
                        styles={{ body: { padding: token.padding, overflowWrap: "anywhere" } }}
                    >
                        {selectedEntry && (
                            <Space orientation="vertical" style={{ width: "100%" }} size={token.marginXS}>
                                {isImage(selectedEntry) ? (
                                    <BackendImage
                                        src={selectedEntry.path}
                                        alt={selectedEntry.name}
                                        preview={false}
                                        style={{
                                            width: "100%",
                                            maxHeight: 180,
                                            objectFit: "cover",
                                            borderRadius: themeVars.borderRadius,
                                            border: borderSecondary,
                                        }}
                                    />
                                ) : (
                                    <div
                                        style={{
                                            height: 120,
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            borderRadius: themeVars.borderRadius,
                                            border: borderSecondary,
                                        }}
                                    >
                                        {getFileIcon(selectedEntry, token, 36)}
                                    </div>
                                )}
                                <Text strong ellipsis={{ tooltip: selectedEntry.name }} style={{ width: "100%" }}>
                                    {getEntryDisplayName(selectedEntry)}
                                </Text>
                                <Tag>{res.resourceType[selectedEntryType] || res.type.file}</Tag>
                                <div
                                    style={{
                                        padding: token.paddingSM,
                                        border: borderSecondary,
                                        borderRadius: themeVars.borderRadius,
                                        background: token.colorBgElevated,
                                    }}
                                >
                                    <Space orientation="vertical" size={4}>
                                        <FileDetailMetadata entry={selectedEntry} />
                                        {selectedEntry.type === "file" && selectedEntry.missing !== true ? (
                                            <div>
                                                <Text type="secondary" style={{ overflowWrap: "anywhere" }}>
                                                    {res.accessUrl}
                                                    {getLabelValueSeparator()}
                                                </Text>
                                                <Paragraph
                                                    copyable={{ text: selectedEntryUrl }}
                                                    style={{ marginBottom: 0, wordBreak: "break-all" }}
                                                >
                                                    {selectedEntryUrl || "-"}
                                                </Paragraph>
                                            </div>
                                        ) : (
                                            <Text type="secondary">
                                                {res.path}
                                                {getLabelValueSeparator()}
                                                {selectedEntry.path}
                                            </Text>
                                        )}
                                    </Space>
                                </div>
                                {shouldShowReferenceCount(selectedEntry) && (
                                    <div
                                        style={{
                                            padding: token.paddingSM,
                                            border: borderSecondary,
                                            borderRadius: themeVars.borderRadius,
                                            background: token.colorBgElevated,
                                        }}
                                    >
                                        <Space orientation="vertical" size={token.marginXS} style={{ width: "100%" }}>
                                            <Text strong>{res.references}</Text>
                                            {selectedEntry.references && selectedEntry.references.length > 0 ? (
                                                selectedEntry.references.map((reference) => (
                                                    <div
                                                        key={`${reference.logId}-${reference.draftKind || "article"}`}
                                                        style={{
                                                            display: "flex",
                                                            alignItems: "center",
                                                            gap: token.marginXS,
                                                            minWidth: 0,
                                                        }}
                                                    >
                                                        <Link
                                                            to={getRealRouteUrl(`/article-edit?id=${reference.logId}`)}
                                                            style={{ flex: 1, minWidth: 0 }}
                                                        >
                                                            <Text ellipsis>{reference.title || reference.logId}</Text>
                                                        </Link>
                                                        <Tag style={{ marginInlineEnd: 0 }}>
                                                            {getReferenceUsageText(reference)}
                                                        </Tag>
                                                    </div>
                                                ))
                                            ) : (
                                                <Text type="secondary">{res.unreferenced}</Text>
                                            )}
                                        </Space>
                                    </div>
                                )}
                                <Space wrap>
                                    {hasAction(selectedEntry, "PREVIEW") && (
                                        <Button
                                            icon={<ImageFileIcon />}
                                            disabled={
                                                !(
                                                    selectedEntry.image === true ||
                                                    selectedEntry.textPreviewable === true
                                                )
                                            }
                                            onClick={() => {
                                                void handlePreview(selectedEntry);
                                            }}
                                        >
                                            {res.preview}
                                        </Button>
                                    )}
                                    {hasAction(selectedEntry, "COPY_URL") && (
                                        <Button icon={<CopyIcon />} onClick={() => handleCopyUrl(selectedEntry)}>
                                            {res.copyUrl}
                                        </Button>
                                    )}
                                    {hasAction(selectedEntry, "DOWNLOAD") && (
                                        <Button
                                            icon={<DownloadIcon />}
                                            onClick={() => {
                                                const params = new URLSearchParams({ path: selectedEntry.path });
                                                window.open(
                                                    tryAppendBackendServerUrl(
                                                        `${FILE_MANAGER_API}/download?${params.toString()}`
                                                    ),
                                                    "_blank"
                                                );
                                            }}
                                        >
                                            {res.download}
                                        </Button>
                                    )}
                                    {(hasAction(selectedEntry, "RENAME") ||
                                        isReplaceArticleResourceUrlEntry(selectedEntry)) && (
                                        <Button icon={<EditIcon />} onClick={() => openRename(selectedEntry)}>
                                            {isReplaceArticleResourceUrlEntry(selectedEntry)
                                                ? getReplaceArticleResourceUrlAction(selectedEntry)
                                                : res.rename}
                                        </Button>
                                    )}
                                    {isReuploadMissingReferenceEntry(selectedEntry) && (
                                        <Button icon={<UploadIcon />} onClick={() => openReupload(selectedEntry)}>
                                            {res.reuploadMissingAction}
                                        </Button>
                                    )}
                                    {hasAction(selectedEntry, "DELETE") && (
                                        <Button
                                            danger
                                            icon={<DeleteIcon />}
                                            onClick={() => setDeleteTarget(selectedEntry)}
                                        >
                                            {getRes().common.delete}
                                        </Button>
                                    )}
                                </Space>
                            </Space>
                        )}
                    </Drawer>
                    <Modal
                        title={res.newFolder}
                        open={newFolderOpen}
                        onOk={handleMkdir}
                        onCancel={() => setNewFolderOpen(false)}
                        okText={res.newFolder}
                        cancelText={getRes().common.cancel}
                    >
                        <Input
                            placeholder={res.newFolderPlaceholder}
                            value={newFolderName}
                            onChange={(e) => setNewFolderName(e.target.value)}
                            onPressEnter={handleMkdir}
                            autoFocus
                        />
                    </Modal>
                    <Modal
                        title={res.reuploadMissingTitle}
                        open={!!reuploadTarget}
                        onCancel={resetReupload}
                        footer={null}
                        destroyOnHidden
                    >
                        {reuploadTarget && (
                            <Space orientation="vertical" style={{ width: "100%" }}>
                                <Text type="secondary">{res.reuploadMissingTip}</Text>
                                <div
                                    style={{
                                        padding: token.paddingSM,
                                        border: borderSecondary,
                                        borderRadius: themeVars.borderRadius,
                                        background: token.colorBgElevated,
                                    }}
                                >
                                    <Text type="secondary">
                                        {res.path}
                                        {getLabelValueSeparator()}
                                    </Text>
                                    <Paragraph
                                        copyable={{ text: reuploadTarget.path }}
                                        style={{ marginBottom: 0, wordBreak: "break-all" }}
                                    >
                                        {reuploadTarget.path}
                                    </Paragraph>
                                </div>
                                <BaseDragger
                                    type="any"
                                    disabled={reuploading}
                                    onProgress={() => setReuploading(true)}
                                    onSuccess={handleReuploadSuccess}
                                    onError={(e) => {
                                        setReuploading(false);
                                        msgApi.error(e.message || res.uploadFailed);
                                    }}
                                    uploadConfig={{
                                        buildUploadUrl: function (): string {
                                            const params = new URLSearchParams({ path: reuploadTarget.path });
                                            return `${FILE_MANAGER_API}/reupload?${params.toString()}`;
                                        },
                                        formName: "imgFile",
                                        axiosInstance: axiosInstance,
                                        tryAppendBackendServerUrl: tryAppendBackendServerUrl,
                                    }}
                                >
                                    <div
                                        style={{
                                            padding: token.padding,
                                            borderRadius: themeVars.borderRadius,
                                        }}
                                    >
                                        <Space orientation="vertical" align="center" style={{ width: "100%" }}>
                                            <UploadIcon />
                                            <Text>{res.uploadDrop}</Text>
                                            <Button
                                                type="primary"
                                                icon={<UploadIcon />}
                                                loading={reuploading}
                                                disabled={reuploading}
                                            >
                                                {res.reuploadMissingAction}
                                            </Button>
                                        </Space>
                                    </div>
                                </BaseDragger>
                            </Space>
                        )}
                    </Modal>
                    <Modal
                        title={
                            renameTarget && !hasAction(renameTarget, "RENAME")
                                ? getReplaceArticleResourceUrlTitle(renameTarget)
                                : res.rename
                        }
                        open={!!renameTarget}
                        onOk={handleRename}
                        onCancel={resetRename}
                        okText={
                            renameTarget && !hasAction(renameTarget, "RENAME")
                                ? getReplaceArticleResourceUrlAction(renameTarget)
                                : res.rename
                        }
                        cancelText={getRes().common.cancel}
                        confirmLoading={renameSubmitting}
                        okButtonProps={{
                            disabled:
                                !renameTarget ||
                                !renameName.trim() ||
                                renameName.trim() === getEditableName(renameTarget),
                        }}
                    >
                        <Space orientation="vertical" style={{ width: "100%" }}>
                            {renameTarget && !hasAction(renameTarget, "RENAME") && (
                                <Text type="secondary">{getReplaceArticleResourceUrlTip(renameTarget)}</Text>
                            )}
                            <Input
                                value={renameName}
                                placeholder={getReplaceArticleResourceUrlPlaceholder(renameTarget)}
                                onChange={(e) => setRenameName(e.target.value)}
                                onPressEnter={handleRename}
                                autoFocus
                            />
                            {renameTarget &&
                                hasAction(renameTarget, "RENAME") &&
                                hasAction(renameTarget, "UPDATE_REFERENCES") && (
                                    <Checkbox
                                        checked={renameSyncReferences}
                                        onChange={(e) => setRenameSyncReferences(e.target.checked)}
                                    >
                                        {res.replaceArticleResourceUrl.syncReferences}
                                    </Checkbox>
                                )}
                            {renameTarget &&
                                hasAction(renameTarget, "UPDATE_REFERENCES") &&
                                renderReferenceImpactPreview(renameTarget)}
                        </Space>
                    </Modal>
                    <BackendImage
                        styles={{ root: { display: "none" } }}
                        preview={{
                            visible: !!previewSrc,
                            src: resolveBackendImageSrc(previewSrc ?? undefined),
                            onVisibleChange: (v) => {
                                if (!v) setPreviewSrc(null);
                            },
                        }}
                    />
                    <Modal
                        title={previewContent?.name}
                        open={!!previewContent}
                        onCancel={() => setPreviewContent(null)}
                        footer={[
                            <Button key="close" onClick={() => setPreviewContent(null)}>
                                {getRes().common.close}
                            </Button>,
                        ]}
                        width={screens.lg ? 800 : screens.md ? 640 : "calc(100vw - 32px)"}
                        centered
                    >
                        <div
                            style={{
                                maxHeight: "60vh",
                                overflow: "auto",
                                background: token.colorFillAlter,
                                padding: 16,
                                borderRadius: themeVars.borderRadius,
                            }}
                        >
                            <pre style={{ margin: 0, whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
                                {previewContent?.content}
                            </pre>
                        </div>
                    </Modal>
                </>
            }
            contentKeyboardProps={{
                tabIndex: 0,
                onKeyDown: handleContentKeyDown,
                onFocus: (event) => {
                    if (event.target === event.currentTarget && !selectedEntry && visibleEntries.length > 0) {
                        setSelectedEntry(visibleEntries[0]);
                    }
                },
                role: "listbox",
                "aria-label": res.title,
            }}
            contentKeyboardRef={(el) => {
                contentAreaRef.current = el;
            }}
        />
    );
};

export default FileManager;

import { adminType } from "../../base/admin-metrics";
import { getRes } from "../../utils/constants";
import Input from "@zrlog/ui/antd/Input";
import AppsIcon from "@zrlog/ui/icons/apps";
import ListIcon from "@zrlog/ui/icons/list";
import { CSSProperties, FunctionComponent, HTMLAttributes, ReactNode, useEffect, useRef, useState } from "react";
import { Breadcrumb, Button, Dropdown, Empty, Flex, Grid, Spin, Tooltip } from "antd";
import ChevronDownIcon from "@zrlog/ui/icons/chevron-down";
import FolderIcon from "@zrlog/ui/icons/folder";
import HelpIcon from "@zrlog/ui/icons/help";

import SearchIcon from "@zrlog/ui/icons/search";
import { FileEntry, getShortcutIcon, isImage } from "./shared";

const { useBreakpoint } = Grid;
const SEARCH_DEBOUNCE_MS = 500;

export type FileManagerViewProps = {
    style?: CSSProperties;
    screens: ReturnType<typeof useBreakpoint>;
    token: any;
    emptyUpload?: ReactNode;
    shortcuts: FileEntry[];
    activeRoot?: FileEntry;
    breadcrumbItems: any[];
    viewMode: "grid" | "list";
    visibleEntries: FileEntry[];
    renderGridItem: (entry: FileEntry) => any;
    renderListItem: (entry: FileEntry) => any;
    setCurrentPath: (path: string) => void;
    setViewMode: (view: "grid" | "list") => void;
    searchValue?: string;
    onSearchChange?: (value: string) => void;
    toolbarActions?: ReactNode;
    filterActions?: ReactNode;
    contentNotice?: ReactNode;
    overlays?: ReactNode;
    loading?: boolean;
    contentKeyboardProps?: Omit<HTMLAttributes<HTMLDivElement>, "ref">;
    contentKeyboardRef?: (el: HTMLDivElement | null) => void;
};

type FileManagerSearchInputProps = {
    value?: string;
    placeholder: string;
    onChange: (value: string) => void;
};

const FileManagerSearchInput: FunctionComponent<FileManagerSearchInputProps> = ({
    value = "",
    placeholder,
    onChange,
}) => {
    const [draft, setDraft] = useState(value);
    const onChangeRef = useRef(onChange);
    const timerRef = useRef<number | null>(null);
    const composingRef = useRef(false);

    const clearTimer = () => {
        if (timerRef.current !== null) {
            window.clearTimeout(timerRef.current);
            timerRef.current = null;
        }
    };

    useEffect(() => {
        onChangeRef.current = onChange;
    }, [onChange]);

    useEffect(() => {
        clearTimer();
        setDraft(value);
    }, [value]);

    useEffect(() => {
        return clearTimer;
    }, []);

    const commit = (nextValue: string) => {
        clearTimer();
        const nextKey = nextValue.trim();
        setDraft(nextKey);
        onChangeRef.current(nextKey);
    };

    const scheduleCommit = (nextValue: string) => {
        setDraft(nextValue);
        if (composingRef.current) {
            return;
        }
        clearTimer();
        const nextKey = nextValue.trim();
        if (!nextKey) {
            onChangeRef.current("");
            return;
        }
        timerRef.current = window.setTimeout(() => {
            onChangeRef.current(nextKey);
            timerRef.current = null;
        }, SEARCH_DEBOUNCE_MS);
    };

    return (
        <Input
            prefix={<SearchIcon style={{ color: "currentColor", opacity: 0.65, fontSize: 16 }} />}
            aria-label={placeholder}
            allowClear
            value={draft}
            placeholder={placeholder}
            onChange={(e) => scheduleCommit(e.target.value)}
            onPressEnter={(event) => {
                if (!composingRef.current) commit(event.currentTarget.value);
            }}
            style={{ width: "100%", borderRadius: 10 }}
            onCompositionStart={() => {
                composingRef.current = true;
                clearTimer();
            }}
            onCompositionEnd={(e) => {
                composingRef.current = false;
                scheduleCommit(e.currentTarget.value);
            }}
        />
    );
};

const FileManagerView: FunctionComponent<FileManagerViewProps> = ({
    style,
    screens,
    token,
    emptyUpload,
    shortcuts,
    activeRoot,
    breadcrumbItems,
    viewMode,
    visibleEntries,
    renderGridItem,
    renderListItem,
    setCurrentPath,
    setViewMode,
    searchValue,
    onSearchChange,
    toolbarActions,
    filterActions,
    contentNotice,
    overlays,
    loading = false,
    contentKeyboardProps,
    contentKeyboardRef,
}) => {
    const res = getRes().fileManager;
    const mobileMode = screens.sm !== true;
    const searchInput = onSearchChange ? (
        <FileManagerSearchInput value={searchValue} placeholder={res.searchPlaceholder} onChange={onSearchChange} />
    ) : null;
    const count = visibleEntries.length;
    const total = (count && visibleEntries.every(isImage) ? res.imageTotal : res.total).replace(
        "{count}",
        String(count)
    );
    const directories = visibleEntries.filter((entry) => entry.type === "directory");
    const files = visibleEntries.filter((entry) => entry.type !== "directory");
    const gap = mobileMode ? 10 : 20;
    const grid: CSSProperties = {
        display: "grid",
        gap,
        gridTemplateColumns: mobileMode ? "repeat(2,minmax(0,1fr))" : "repeat(auto-fill,minmax(min(100%, 288px),1fr))",
    };
    return (
        <>
            <div
                style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: mobileMode ? 12 : 18,
                    minHeight: 0,
                    overflow: "auto",
                    ...style,
                }}
            >
                <Flex align="center" justify="space-between" wrap gap={8}>
                    <Flex align="center" gap={8}>
                        <h1 className="admin-local-page-title" style={{ ...adminType.page, margin: 0 }}>
                            {res.title}
                        </h1>
                        <Dropdown
                            trigger={["click"]}
                            disabled={!shortcuts.length}
                            menu={{
                                selectable: true,
                                selectedKeys: [activeRoot?.path || ""],
                                items: shortcuts.map((root) => ({
                                    key: root.path,
                                    label: root.name,
                                    icon: getShortcutIcon(root, activeRoot?.path === root.path),
                                })),
                                onClick: ({ key }) => setCurrentPath(key),
                            }}
                        >
                            <Button
                                type="text"
                                size="small"
                                aria-label={res.switchDirectory}
                                title={res.switchDirectory}
                                style={{ color: token.colorTextSecondary }}
                                icon={<FolderIcon size={18} />}
                            >
                                {!mobileMode && activeRoot?.path && activeRoot.name}
                                <ChevronDownIcon />
                            </Button>
                        </Dropdown>
                    </Flex>
                    <Flex wrap align="center" gap={8}>
                        {toolbarActions}
                    </Flex>
                </Flex>
                <Flex align="center" gap={8} wrap>
                    <div style={{ flex: "1 1 170px", maxWidth: mobileMode ? undefined : 224, minWidth: 0 }}>
                        {searchInput}
                    </div>
                    <span style={{ color: token.colorTextSecondary, fontSize: 13, whiteSpace: "nowrap" }}>{total}</span>
                    <Flex
                        align="center"
                        gap={4}
                        wrap
                        style={{ marginInlineStart: mobileMode ? 0 : "auto", width: mobileMode ? "100%" : undefined }}
                    >
                        {filterActions}
                        <Flex
                            style={{
                                marginInlineStart: "auto",
                                background: token.colorFillQuaternary,
                                borderRadius: token.borderRadius,
                                padding: 3,
                            }}
                            gap={2}
                        >
                            {(["grid", "list"] as const).map((mode) => (
                                <Tooltip key={mode} title={res.view[mode]}>
                                    <Button
                                        size="small"
                                        type="text"
                                        aria-label={res.view[mode]}
                                        aria-pressed={viewMode === mode}
                                        style={{
                                            width: 34,
                                            height: 32,
                                            ...(viewMode === mode
                                                ? {
                                                      background: token.colorBgContainer,
                                                      color: token.colorPrimary,
                                                      boxShadow: token.boxShadowTertiary,
                                                  }
                                                : { color: token.colorTextSecondary }),
                                        }}
                                        onClick={() => {
                                            if (mode !== viewMode) setViewMode(mode);
                                        }}
                                        icon={mode === "grid" ? <AppsIcon size={18} /> : <ListIcon size={18} />}
                                    />
                                </Tooltip>
                            ))}
                        </Flex>
                        {screens.xl && (
                            <Tooltip title={res.keyboardTip} trigger={["hover", "focus"]}>
                                <Button
                                    type="text"
                                    size="small"
                                    aria-label={res.keyboardTip}
                                    icon={<HelpIcon style={{ color: token.colorTextSecondary, fontSize: 16 }} />}
                                />
                            </Tooltip>
                        )}
                    </Flex>
                </Flex>
                {!!breadcrumbItems.length && (
                    <div style={{ overflowWrap: "anywhere" }}>
                        <Breadcrumb items={breadcrumbItems} />
                    </div>
                )}
                {contentNotice && (
                    <div style={{ color: token.colorTextSecondary, fontSize: token.fontSizeSM }}>{contentNotice}</div>
                )}
                <div
                    ref={contentKeyboardRef}
                    style={{ flex: 1, minHeight: 160, overflow: "auto", padding: 2, overscrollBehaviorY: "contain" }}
                    {...contentKeyboardProps}
                >
                    {loading ? (
                        <Spin />
                    ) : !count ? (
                        emptyUpload || (
                            <Empty
                                description={searchValue ? res.searchEmpty : res.empty}
                                image={Empty.PRESENTED_IMAGE_SIMPLE}
                            />
                        )
                    ) : viewMode === "list" ? (
                        <div
                            style={{
                                background: token.colorBgContainer,
                                borderRadius: token.borderRadiusLG,
                                paddingInline: mobileMode ? 8 : 16,
                            }}
                        >
                            {visibleEntries.map(renderListItem)}
                        </div>
                    ) : (
                        <>
                            {!!directories.length && (
                                <div
                                    style={{
                                        ...grid,
                                        gap: 12,
                                        gridTemplateColumns: "repeat(auto-fill,minmax(min(100%, 222px),1fr))",
                                        marginBottom: gap,
                                    }}
                                >
                                    {directories.map(renderGridItem)}
                                </div>
                            )}
                            {!!files.length && <div style={grid}>{files.map(renderGridItem)}</div>}
                        </>
                    )}
                </div>
            </div>
            {overlays}
        </>
    );
};

export default FileManagerView;

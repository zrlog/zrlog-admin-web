import ManagementPage from "../../common/ManagementPage";
import { Alert, Button, Empty, Segmented, Select, Typography } from "antd";
import Input from "@zrlog/ui/antd/Input";
import AppsIcon from "@zrlog/ui/icons/apps";
import CloudDownloadIcon from "@zrlog/ui/icons/cloud-download";
import SearchIcon from "@zrlog/ui/icons/search";
import UnorderedListIcon from "@zrlog/ui/icons/unordered-list";
import UploadIcon from "@zrlog/ui/icons/upload";

import { useEffect, useMemo, useState } from "react";
import "./installed-themes.css";
import { getBackendServerUrl, getRealRouteUrl, getRes, isStaticPage } from "../../utils/constants";
import { useHref, useLinkClickHandler, useLocation } from "react-router-dom";
import { useAxiosBaseInstance } from "../../base/AppBase";
import { getCsrData, getTimeInfoBySearchStr } from "../../api";
import { addToCache } from "../../utils/cache";
import TemplateList from "./template-list";
import ThemeUpload from "./theme-upload";
import TemplateConfigDialog from "./template-config-dialog";
import { filterTemplates, TemplateEntry, TemplateFilter } from "./template-model";

export type { TemplateEntry } from "./template-model";

const Template = ({ data, offline = false }: { data: TemplateEntry[]; offline?: boolean }) => {
    const [templateState, setTemplateState] = useState<TemplateEntry[]>(data);
    const [filter, setFilter] = useState<TemplateFilter>("all");
    const [search, setSearch] = useState("");
    const [view, setView] = useState<"grid" | "list">("grid");
    const [uploadOpen, setUploadOpen] = useState(false);
    const [selectedTemplateName, setSelectedTemplateName] = useState<string>();
    const [configTemplate, setConfigTemplate] = useState<TemplateEntry>();
    const axiosInstance = useAxiosBaseInstance();
    const location = useLocation();
    const res = getRes().websiteTemplate;
    const load = () => {
        getCsrData("/template", getTimeInfoBySearchStr(location.search), axiosInstance).then(({ data }) => {
            setTemplateState(data);
            addToCache(data, location.pathname);
        });
    };
    useEffect(() => {
        setSelectedTemplateName(new URLSearchParams(location.search).get("shortTemplate") || undefined);
    }, [location.search]);
    useEffect(() => setTemplateState(data), [data]);
    const filteredTemplates = useMemo(
        () => filterTemplates(templateState, filter, search),
        [filter, search, templateState]
    );
    const previewTemplate = templateState.find((template) => template.preview && !template.use);
    const host = isStaticPage() ? new URL(getBackendServerUrl()).host : window.location.host;
    const centerUrl = getRealRouteUrl(`/template-center?host=${host}`);
    const centerHref = useHref(centerUrl);
    const openCenter = useLinkClickHandler<HTMLElement>(centerUrl);
    return (
        <ManagementPage>
            <div className="management-toolbar themes-toolbar">
                <Input
                    className="themes-search"
                    allowClear
                    prefix={<SearchIcon />}
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={res.searchPlaceholder}
                    aria-label={res.searchPlaceholder}
                />
                <Select<TemplateFilter>
                    value={filter}
                    onChange={setFilter}
                    aria-label={res.filterLabel}
                    className="themes-filter"
                    options={[
                        { label: res.allThemes, value: "all" },
                        { label: getRes().templateConfig.inUse, value: "active" },
                        { label: getRes().templateConfig.inPreview, value: "preview" },
                        { label: res.builtInThemes, value: "builtin" },
                        { label: res.removableThemes, value: "removable" },
                    ]}
                />
                <Segmented<"grid" | "list">
                    value={view}
                    onChange={setView}
                    aria-label={res.viewLabel}
                    options={[
                        { label: res.listView, value: "list", icon: <UnorderedListIcon selected={view === "list"} /> },
                        { label: res.gridView, value: "grid", icon: <AppsIcon selected={view === "grid"} /> },
                    ]}
                />
                <div className="themes-install">
                    <Button icon={<UploadIcon />} aria-expanded={uploadOpen} onClick={() => setUploadOpen(!uploadOpen)}>
                        {res.upload.title}
                    </Button>
                    <Button type="primary" icon={<CloudDownloadIcon />} href={centerHref} onClick={openCenter}>
                        {res.downloadMore}
                    </Button>
                </div>
            </div>
            {uploadOpen && (
                <ThemeUpload
                    templates={templateState}
                    onInstalled={(shortTemplate) => {
                        setSelectedTemplateName(shortTemplate);
                        setFilter("all");
                        setSearch("");
                        setUploadOpen(false);
                        load();
                    }}
                />
            )}
            {previewTemplate && (
                <Alert type="info" showIcon message={`${res.previewTheme} · ${previewTemplate.name}`} />
            )}
            <div className="themes-summary">
                <Typography.Text type="secondary" role="status">
                    {search.trim() || filter !== "all"
                        ? res.resultCount
                              .replace("{count}", String(filteredTemplates.length))
                              .replace("{total}", String(templateState.length))
                        : `${res.installedThemes} · ${templateState.length}`}
                </Typography.Text>
                <Typography.Text type="secondary">{res.manageDescription}</Typography.Text>
            </div>
            {filteredTemplates.length ? (
                <TemplateList
                    view={view}
                    templates={filteredTemplates}
                    onUpdate={load}
                    onConfigure={setConfigTemplate}
                    selected={selectedTemplateName}
                />
            ) : (
                <div className="management-panel themes-empty">
                    <Empty description={templateState.length ? res.filterEmpty : res.empty}>
                        {templateState.length > 0 && (
                            <Button
                                onClick={() => {
                                    setSearch("");
                                    setFilter("all");
                                }}
                            >
                                {res.clearFilters}
                            </Button>
                        )}
                    </Empty>
                </div>
            )}
            {configTemplate && (
                <TemplateConfigDialog
                    key={configTemplate.shortTemplate}
                    template={configTemplate}
                    offline={offline}
                    onClose={() => setConfigTemplate(undefined)}
                />
            )}
        </ManagementPage>
    );
};

export default Template;

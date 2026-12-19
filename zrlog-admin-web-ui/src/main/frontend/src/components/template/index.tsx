import { adminType } from "../../base/admin-metrics";
import { Alert, Button, Empty, Row, Segmented, Select, Space, Typography } from "antd";
import Tag from "@zrlog/ui/antd/Tag";
import Input from "@zrlog/ui/antd/Input";
import AppsIcon from "@zrlog/ui/icons/apps";
import CloudDownloadIcon from "@zrlog/ui/icons/cloud-download";
import SearchIcon from "@zrlog/ui/icons/search";
import UnorderedListIcon from "@zrlog/ui/icons/unordered-list";
import UploadIcon from "@zrlog/ui/icons/upload";

import { useEffect, useMemo, useState } from "react";
import { useTheme } from "antd-style";
import styled from "styled-components";
import { getBackendServerUrl, getRealRouteUrl, getRes, isStaticPage } from "../../utils/constants";
import { Link, useLocation } from "react-router-dom";
import { useAxiosBaseInstance } from "../../base/AppBase";
import { getCsrData, getTimeInfoBySearchStr } from "../../api";
import { addToCache } from "../../utils/cache";
import TemplateCard from "./template-card";
import TemplateList from "./template-list";
import ThemeUpload from "./theme-upload";
import TemplateConfigDialog from "./template-config-dialog";
import { filterTemplates, TemplateEntry, TemplateFilter } from "./template-model";

export type { TemplateEntry } from "./template-model";

// Resolve the width in CSS so the toolbar has its final layout on the first paint.
const TemplateSearchInput = styled(Input)<{ $screenMD: number }>`
    width: 100%;

    @media (min-width: ${({ $screenMD }) => $screenMD}px) {
        width: 280px;
    }
`;

const Template = ({ data, offline = false }: { data: TemplateEntry[]; offline?: boolean }) => {
    const [templateState, setTemplateState] = useState<TemplateEntry[]>(data);
    const [filter, setFilter] = useState<TemplateFilter>("all");
    const [search, setSearch] = useState("");
    const [view, setView] = useState("grid");
    const [uploadOpen, setUploadOpen] = useState(false);
    const [selectedTemplateName, setSelectedTemplateName] = useState<string>();
    const [configTemplate, setConfigTemplate] = useState<TemplateEntry>();
    const theme = useTheme();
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
    return (
        <Space
            direction="vertical"
            size="large"
            style={{ width: "100%", maxWidth: 1440, margin: "0 auto", display: "flex" }}
        >
            <div
                style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: theme.margin,
                    flexWrap: "wrap",
                }}
            >
                <Space direction="vertical" size="small">
                    <Space wrap>
                        <Typography.Title
                            className="admin-local-page-title"
                            level={4}
                            style={{ ...adminType.page, margin: 0 }}
                        >
                            {res.title}
                        </Typography.Title>
                        <Tag>
                            {res.installedThemes} · {templateState.length}
                        </Tag>
                    </Space>
                    <Typography.Text type="secondary">{res.description}</Typography.Text>
                </Space>
                <Space wrap>
                    <Button icon={<UploadIcon />} aria-expanded={uploadOpen} onClick={() => setUploadOpen(!uploadOpen)}>
                        {res.upload.title}
                    </Button>
                    <Link to={getRealRouteUrl(`/template-center?host=${host}`)}>
                        <Button type="primary" icon={<CloudDownloadIcon />}>
                            {res.downloadMore}
                        </Button>
                    </Link>
                </Space>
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
            <div style={{ display: "flex", alignItems: "center", gap: theme.marginSM, flexWrap: "wrap" }}>
                <TemplateSearchInput
                    $screenMD={theme.screenMD}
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
                    style={{ minWidth: 130 }}
                    options={[
                        { label: res.allThemes, value: "all" },
                        { label: getRes().templateConfig.inUse, value: "active" },
                        { label: getRes().templateConfig.inPreview, value: "preview" },
                        { label: res.builtInThemes, value: "builtin" },
                        { label: res.removableThemes, value: "removable" },
                    ]}
                />
                <Segmented
                    value={view}
                    onChange={(value) => setView(String(value))}
                    aria-label={res.viewLabel}
                    style={{ marginLeft: "auto" }}
                    options={[
                        { label: res.listView, value: "list", icon: <UnorderedListIcon selected={view === "list"} /> },
                        { label: res.gridView, value: "grid", icon: <AppsIcon selected={view === "grid"} /> },
                    ]}
                />
            </div>
            {filteredTemplates.length ? (
                view === "grid" ? (
                    <Row gutter={[theme.marginLG, theme.marginLG]} align="stretch">
                        {filteredTemplates.map((template) => (
                            <TemplateCard
                                key={template.template}
                                template={template}
                                onUpdate={load}
                                onConfigure={setConfigTemplate}
                                selected={selectedTemplateName === template.shortTemplate}
                            />
                        ))}
                    </Row>
                ) : (
                    <TemplateList
                        templates={filteredTemplates}
                        onUpdate={load}
                        onConfigure={setConfigTemplate}
                        selected={selectedTemplateName}
                    />
                )
            ) : (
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
            )}
            <div style={{ display: "flex", justifyContent: "space-between", gap: theme.marginSM, flexWrap: "wrap" }}>
                <Typography.Text type="secondary">
                    {res.resultCount
                        .replace("{count}", String(filteredTemplates.length))
                        .replace("{total}", String(templateState.length))}
                </Typography.Text>
                <Typography.Text type="secondary">{res.manageDescription}</Typography.Text>
            </div>
            {configTemplate && (
                <TemplateConfigDialog
                    key={configTemplate.shortTemplate}
                    template={configTemplate}
                    offline={offline}
                    onClose={() => setConfigTemplate(undefined)}
                />
            )}
        </Space>
    );
};

export default Template;

import Tag from "@zrlog/ui/antd/Tag";
import AppearanceIcon from "@zrlog/ui/icons/appearance";
import { Typography } from "antd";
import { useState } from "react";
import { getBackendServerUrl } from "../../utils/constants";
import { getTemplatePreviewUrl, TemplateEntry } from "./template-model";
import TemplateActions from "./template-actions";
import { TemplateAuthor, TemplateBadges } from "./template-details";

const TemplateCard = ({
    template,
    grid,
    onUpdate,
    onConfigure,
    selected,
}: {
    template: TemplateEntry;
    grid: boolean;
    onUpdate: () => void;
    onConfigure: (template: TemplateEntry) => void;
    selected: boolean;
}) => {
    const [failed, setFailed] = useState<string>();
    const src = getTemplatePreviewUrl(template.adminPreviewImage, getBackendServerUrl());
    return (
        <li
            className={grid ? "management-panel theme-entry" : "management-row theme-entry"}
            data-active={template.use}
            data-selected={selected}
        >
            <div className="theme-cover">
                {src && src !== failed ? (
                    <img src={src} alt={template.name} loading="lazy" onError={() => setFailed(src)} />
                ) : (
                    <AppearanceIcon aria-hidden />
                )}
            </div>
            <div className="theme-description">
                <div className="theme-heading">
                    <h2 className="management-name">{template.name}</h2>
                    <TemplateBadges template={template} />
                    {template.version && <Typography.Text type="secondary">v{template.version}</Typography.Text>}
                </div>
                {template.digest && (
                    <Typography.Paragraph
                        className="theme-digest"
                        type="secondary"
                        ellipsis={grid && { rows: 2, tooltip: template.digest }}
                    >
                        {template.digest}
                    </Typography.Paragraph>
                )}
                {(template.author || !!template.tags?.length) && (
                    <div className="theme-meta">
                        <TemplateAuthor template={template} />
                        {template.tags?.map((tag) => (
                            <Tag key={tag}>{tag}</Tag>
                        ))}
                    </div>
                )}
            </div>
            <div className="theme-actions">
                <TemplateActions template={template} onUpdate={onUpdate} onConfigure={onConfigure} />
            </div>
        </li>
    );
};

export default TemplateCard;

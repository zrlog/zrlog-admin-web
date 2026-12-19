import { getRes } from "../../utils/constants";
import type { TemplateEntry } from "./template-model";
import TemplateCard from "./template-card";

const TemplateList = ({
    templates,
    view,
    onUpdate,
    onConfigure,
    selected,
}: {
    templates: TemplateEntry[];
    view: "grid" | "list";
    onUpdate: () => void;
    onConfigure: (template: TemplateEntry) => void;
    selected?: string;
}) => (
    <ul
        className={view === "grid" ? "themes-grid" : "management-panel themes-list"}
        aria-label={getRes().websiteTemplate.installedThemes}
    >
        {templates.map((template) => (
            <TemplateCard
                key={template.template}
                template={template}
                grid={view === "grid"}
                onUpdate={onUpdate}
                onConfigure={onConfigure}
                selected={selected === template.shortTemplate}
            />
        ))}
    </ul>
);

export default TemplateList;

import { Button } from "antd";
import type { ReactNode } from "react";
import AddIcon from "@zrlog/ui/icons/add";
import EditIcon from "@zrlog/ui/icons/edit";
import { getRes } from "../utils/constants";

type EntryProps = {
    icon: ReactNode;
    name: string;
    url: string;
    metric: string;
    value?: number;
    children?: ReactNode;
};

export function ManagementEntry({ icon, name, url, metric, value, children }: EntryProps) {
    return (
        <div className="management-entry">
            <span className="management-badge" aria-hidden>
                {icon}
            </span>
            <div className="management-content">
                <a className="management-name" href={url} target="_blank" rel="noopener noreferrer">
                    {name}
                </a>
                <div className="management-meta">{children}</div>
            </div>
            {value != null && (
                <div className="management-metric">
                    <span>{metric}</span>
                    <strong>{value}</strong>
                </div>
            )}
        </div>
    );
}

export function AddAction({ disabled, label }: { disabled: boolean; label: string }) {
    return (
        <Button type="primary" disabled={disabled} icon={<AddIcon />}>
            {label}
        </Button>
    );
}

export function EditAction({ disabled }: { disabled: boolean }) {
    return (
        <Button type="text" disabled={disabled} aria-label={getRes().edit} title={getRes().edit} icon={<EditIcon />} />
    );
}

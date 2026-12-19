import { createContext, useContext, useEffect, useState } from "react";

export const SidebarGroupStorage = createContext<string | undefined>(undefined);
export const SidebarExpanded = createContext(true);

function readCollapsed(key: string) {
    try {
        return localStorage.getItem(key) === "true";
    } catch {
        return false;
    }
}

export function useSidebarPreference(site: string, userId?: number) {
    const key = `zrlog:admin:sidebar-collapsed:${site}:${userId ?? "local"}`;
    const [collapsed, setCollapsed] = useState(() => readCollapsed(key));

    useEffect(() => {
        setCollapsed(readCollapsed(key));
    }, [key]);

    const toggleSidebar = () => {
        const next = !collapsed;
        setCollapsed(next);
        try {
            localStorage.setItem(key, String(next));
        } catch {
            // Keep the current selection in memory if browser storage is unavailable.
        }
    };

    return { collapsed, toggleSidebar, groupStorage: `zrlog:admin:sidebar-groups:${site}:${userId ?? "local"}` };
}

function readGroups(storage?: string): string[] {
    if (!storage) return [];
    try {
        const keys = JSON.parse(sessionStorage.getItem(storage) || "[]");
        return Array.isArray(keys) ? keys.filter((key) => typeof key === "string") : [];
    } catch {
        return [];
    }
}

export function useSidebarGroups(activeKey: string) {
    const storage = useContext(SidebarGroupStorage);
    const [keys, setKeys] = useState(() => readGroups(storage));
    const [manualFold, setManualFold] = useState<string>();
    useEffect(() => {
        setKeys(readGroups(storage));
    }, [storage]);
    useEffect(() => setManualFold(undefined), [activeKey]);

    // Reveal a deep link even if its group was folded on another page.
    const folded = (key: string, current: boolean) => keys.includes(key) && (!current || manualFold === key);
    const toggleGroup = (key: string, hidden: boolean, current: boolean) => {
        const next = keys.filter((item) => item !== key);
        if (!hidden) next.push(key);
        setKeys(next);
        if (current) setManualFold(hidden ? undefined : key);
        if (!storage) return;
        try {
            sessionStorage.setItem(storage, JSON.stringify(next));
        } catch {
            // Keep the current menu usable with storage disabled.
        }
    };
    return { folded, toggleGroup };
}

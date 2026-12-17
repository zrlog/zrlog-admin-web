import { createContext, useEffect, useState } from "react";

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

    return { collapsed, toggleSidebar };
}

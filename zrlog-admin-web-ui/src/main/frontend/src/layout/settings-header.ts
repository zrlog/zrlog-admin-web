import { createContext } from "react";

export const SettingsHeader = createContext<HTMLElement | null>(null);
export const ExpandSettingsSidebar = createContext<(() => void) | null>(null);
export const SettingsSaveTarget = createContext<HTMLDivElement | null>(null);

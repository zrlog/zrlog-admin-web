import { createContext, useContext } from "react";
import { useLocation } from "react-router-dom";
import { getRealRouteUrl } from "../utils/constants";
import { isSettingsRoute } from "./admin-navigation-model";

// A direct visit has no origin. Links carry it across reloads, while the shell
// also tracks entry from global search and links inside other pages.
export const SettingsOrigin = createContext<string | undefined>(undefined);

export const useSettingsReturnTo = () => {
    const origin = useContext(SettingsOrigin);
    const target = useLocation().state?.settingsReturnTo ?? origin;
    return typeof target === "string" && /^\/(?![/\\])/.test(target) && !isSettingsRoute(target)
        ? target
        : getRealRouteUrl("/index");
};

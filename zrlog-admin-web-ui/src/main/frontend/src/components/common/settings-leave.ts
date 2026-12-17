import { useEffect } from "react";
import { getRes } from "../../utils/constants";

export function confirmSettingsLeave() {
    return !document.querySelector("[data-settings-dirty]") || window.confirm(getRes().common.discardSettings);
}

export function useSettingsLeave(dirty: boolean) {
    useEffect(() => {
        if (!dirty) return;
        const unload = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = "";
        };
        const click = (event: MouseEvent) => {
            if (
                event.defaultPrevented ||
                event.button ||
                event.ctrlKey ||
                event.metaKey ||
                event.shiftKey ||
                event.altKey
            )
                return;
            const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
            if (
                !(link instanceof HTMLAnchorElement) ||
                link.target ||
                link.hasAttribute("download") ||
                link.origin !== location.origin ||
                link.pathname === location.pathname
            )
                return;
            if (!confirmSettingsLeave()) {
                event.preventDefault();
                event.stopPropagation();
            }
        };
        const traverse = (event: Event) => {
            if (
                "navigationType" in event &&
                event.navigationType === "traverse" &&
                event.cancelable &&
                !confirmSettingsLeave()
            )
                event.preventDefault();
        };
        const navigation = (window as Window & { navigation?: EventTarget }).navigation;
        navigation?.addEventListener("navigate", traverse);
        window.addEventListener("beforeunload", unload);
        document.addEventListener("click", click, true);
        return () => {
            navigation?.removeEventListener("navigate", traverse);
            window.removeEventListener("beforeunload", unload);
            document.removeEventListener("click", click, true);
        };
    }, [dirty]);
}

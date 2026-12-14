// Notify other tabs without storing user identifiers or session keys.
const channelName = "zrlog:account-change";

export function announceAccountChange() {
    if (typeof BroadcastChannel !== "undefined") {
        const channel = new BroadcastChannel(channelName);
        channel.postMessage("changed");
        channel.close();
        return;
    }
    try {
        localStorage.setItem(channelName, String(Date.now()));
        localStorage.removeItem(channelName);
    } catch {
        // Storage may be unavailable in a restricted browser.
    }
}

export function onAccountChange(clear: () => void) {
    if (typeof BroadcastChannel !== "undefined") {
        const channel = new BroadcastChannel(channelName);
        channel.onmessage = clear;
        return () => channel.close();
    }
    const listener = (event: StorageEvent) => {
        if (event.key === channelName && event.newValue !== null) clear();
    };
    window.addEventListener("storage", listener);
    return () => window.removeEventListener("storage", listener);
}

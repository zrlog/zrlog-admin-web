import { afterEach, beforeEach, expect, it, jest } from "@jest/globals";
import { isOffline, observeConnectivity, reportTransportFailure } from "./backend-connectivity";

const originalFetch = window.fetch;
const check = jest.fn<Promise<any>, [string, RequestInit]>();
const valid = { status: 200, json: async () => ({ error: 0, data: {} }) };
const changed = jest.fn<void, [boolean]>();
const endpoint = "/blog/api/public/version";
let stop: () => void;
const browser = (online: boolean) => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: online });
    window.dispatchEvent(new Event(online ? "online" : "offline"));
};
const settled = async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
};

beforeEach(() => {
    jest.useFakeTimers();
    check.mockReset().mockResolvedValue(valid);
    changed.mockReset();
    window.fetch = check as typeof fetch;
    browser(false);
});

afterEach(() => {
    stop();
    window.fetch = originalFetch;
    jest.useRealTimers();
    Reflect.deleteProperty(navigator, "onLine");
    Reflect.deleteProperty(document, "hidden");
});

it("uses no requests or timers on a normally connected browser", async () => {
    browser(true);
    stop = observeConnectivity(() => endpoint, changed);
    window.dispatchEvent(new Event("focus"));
    jest.advanceTimersByTime(60000);
    expect(check).not.toHaveBeenCalled();
    expect(isOffline()).toBe(false);
    expect(jest.getTimerCount()).toBe(0);
});

it("confirms the local server without cookies and defers again on transport failure", async () => {
    stop = observeConnectivity(() => endpoint, changed);
    expect(isOffline()).toBe(true);
    await settled();
    expect(check).toHaveBeenCalledWith(endpoint, expect.objectContaining({
        cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
    }));
    expect(isOffline()).toBe(false);
    expect(changed).toHaveBeenLastCalledWith(false);
    reportTransportFailure();
    expect(isOffline()).toBe(true);
    expect(changed).toHaveBeenLastCalledWith(true);
    jest.advanceTimersByTime(15000);
    await settled();
    expect(check).toHaveBeenCalledTimes(2);
    expect(isOffline()).toBe(false);
});

it.each([
    { ...valid, status: 503 },
    { ...valid, redirected: true },
    { status: 200, json: async () => JSON.parse("<html>") },
    { status: 200, json: async () => ({ error: 1, data: {} }) },
    { status: 200, json: async () => ({ error: 0, data: null }) },
    { status: 200, json: async () => ({ error: 0, data: [] }) },
])("keeps draft protection when a probe is invalid %#", async (response) => {
    check.mockResolvedValueOnce(response);
    stop = observeConnectivity(() => endpoint, changed);
    await settled();
    expect(isOffline()).toBe(true);
    expect(changed).not.toHaveBeenCalledWith(false);
});

it("does not share the result between backend URLs", async () => {
    let url = endpoint;
    stop = observeConnectivity(() => url, changed);
    url = "/other/api/public/version";
    await settled();
    expect(isOffline()).toBe(true);
    window.dispatchEvent(new Event("focus"));
    await settled();
    expect(check.mock.calls[1][0]).toBe(url);
    expect(isOffline()).toBe(false);
});

it("ignores stale success after a new offline event and cancels work on unmount", async () => {
    let complete!: (result: unknown) => void;
    check.mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }));
    stop = observeConnectivity(() => endpoint, changed);
    window.dispatchEvent(new Event("focus"));
    expect(check).toHaveBeenCalledTimes(1);
    check.mockRejectedValueOnce(new TypeError("offline"));
    browser(false);
    expect(check.mock.calls[0][1].signal?.aborted).toBe(true);
    complete(valid);
    await settled();
    expect(isOffline()).toBe(true);
    stop();
    browser(false);
    jest.advanceTimersByTime(60000);
    expect(check).toHaveBeenCalledTimes(2);
});

it("aborts a stalled check and pauses retries in a hidden page", async () => {
    check.mockImplementationOnce((_, options) => new Promise((_, reject) => {
        options.signal?.addEventListener("abort", () => reject(new Error("timed out")));
    }));
    stop = observeConnectivity(() => endpoint, changed);
    jest.advanceTimersByTime(4000);
    await settled();
    expect(isOffline()).toBe(true);
    expect(check.mock.calls[0][1].signal?.aborted).toBe(true);
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    jest.advanceTimersByTime(60000);
    expect(check).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    document.dispatchEvent(new Event("visibilitychange"));
    await settled();
    expect(isOffline()).toBe(false);
    browser(true);
    expect(jest.getTimerCount()).toBe(0);
});

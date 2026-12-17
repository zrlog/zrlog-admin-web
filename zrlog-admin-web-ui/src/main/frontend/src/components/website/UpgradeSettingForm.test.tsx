import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { Simulate } from "react-dom/test-utils";
import { afterEach, beforeEach, expect, jest, test } from "@jest/globals";
import { SettingsSubmitTarget } from "../common/SettingsSubmitBar";
import UpgradeSettingForm from "./UpgradeSettingForm";
import type { Upgrade } from "./index";

jest.mock("antd/es/form", () => require("antd/lib/form"));
jest.mock("antd/es/select", () => require("antd/lib/select"));
jest.mock("antd/es/button", () => require("antd/lib/button"));
jest.mock("@zrlog/ui/antd/Switch", () => require("antd/lib/switch"));
jest.mock("@zrlog/ui/feedback", () => ({ useUiApp: () => ({ modal: {} }), useUiMessage: () => [{}, null] }));
jest.mock("react-router-dom", () => ({ useNavigate: () => () => undefined }));
jest.mock("../upgrade-content", () => () => null);
let mockNarrow = false;
jest.mock("../../utils/responsive-form", () => ({
    useResponsiveFormLayout: () => ({ formLayout: {}, narrow: mockNarrow, screens: { md: !mockNarrow } }),
}));
const mockGet = jest.fn<Promise<any>, any[]>();
const mockAxios = { get: mockGet };
let mockCanUpgrade = true;
jest.mock("../../utils/account-access", () => ({ hasAction: () => mockCanUpgrade }));
jest.mock("../../base/AppBase", () => ({ useAxiosBaseInstance: () => mockAxios }));
jest.mock("../../utils/constants", () => ({ getRes: () => require("../../i18n/admin").getAdminI18n("en_US") }));

let root: Root;
let container: HTMLDivElement;
const submit = jest.fn();
const data: Upgrade = {
    autoUpgradeVersion: 86400,
    upgradePreview: true,
    sourceSettings: {
        managedByUpdater: true,
        source: "docker.io/zrlog/zrlog",
        channel: "preview",
        label: "Docker image repository",
        description: "Choose a published source",
        options: ["docker.io/zrlog/zrlog", "registry.example/zrlog"].map((value) => ({ value, label: value })),
    },
};
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    (globalThis as any).ResizeObserver = class {
        observe() {
            return undefined;
        }

        unobserve() {
            return undefined;
        }

        disconnect() {
            return undefined;
        }
    };
    (globalThis as any).MessageChannel = class {
        port1 = { onmessage: () => undefined };
        port2 = { postMessage: () => Promise.resolve().then(() => this.port1.onmessage()) };
    };
    window.matchMedia = (() => ({
        matches: false,
        addListener() {
            return undefined;
        },
        removeListener() {
            return undefined;
        },
        addEventListener() {
            return undefined;
        },
        removeEventListener() {
            return undefined;
        },
    })) as any;
    const computedStyle = window.getComputedStyle;
    jest.spyOn(window, "getComputedStyle").mockImplementation((element) => computedStyle(element));
    submit.mockReset();
    mockGet.mockReset();
    mockCanUpgrade = true;
    mockNarrow = false;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.restoreAllMocks();
    delete (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    delete (globalThis as any).MessageChannel;
});
const render = async (value = data, offline = false) => {
    await act(async () =>
        root.render(<UpgradeSettingForm data={value} offline={offline} offlineData={false} onSubmit={submit} />)
    );
};
const save = async () => {
    await act(async () => Simulate.submit(container.querySelector("form")!));
};
test("Docker hydration shows only the repository with one final submit and no mode probe", async () => {
    await render();
    expect(container.textContent).toContain("Docker image repository");
    expect(container.textContent).not.toContain("Package download source");
    expect(mockGet).not.toHaveBeenCalled();
    expect(container.querySelectorAll('button[type="submit"]')).toHaveLength(1);
    expect(container.querySelectorAll("button")[container.querySelectorAll("button").length - 1].type).toBe("submit");
    await save();
    expect(submit).toHaveBeenLastCalledWith({ autoUpgradeVersion: 86400, upgradePreview: true });
});
test("Docker repository errors use the server message", async () => {
    await render({
        ...data,
        sourceSettings: {
            ...data.sourceSettings!,
            errorCode: "metadata_unavailable",
            errorMessage: "The selected update channel is unavailable. Select another channel",
        },
    });
    expect(container.textContent).toContain("The selected update channel is unavailable. Select another channel");
});
test("package deployments submit only the package source", async () => {
    await render({
        ...data,
        sourceSettings: {
            managedByUpdater: false,
            source: "github",
            channel: "release",
            label: "Package download source",
            description: "Published packages",
            options: [{ value: "github", label: "GitHub Release" }],
        },
    });
    expect(container.textContent).not.toContain("Docker image repository");
    expect(container.textContent).toContain("Package download source");
    await save();
    expect(submit).toHaveBeenLastCalledWith({
        autoUpgradeVersion: 86400,
        upgradePreview: true,
    });
    expect(mockGet).not.toHaveBeenCalled();
});
test("the common submit includes edited repository and retains it after a failed save", async () => {
    await render();
    const input = container.querySelector('input[aria-label="Docker image repository"]')!;
    await act(async () => Simulate.mouseDown(input));
    const option = Array.from(document.querySelectorAll(".ant-select-item-option")).find(
        (item) => item.textContent === "registry.example/zrlog"
    )!;
    await act(async () => Simulate.click(option));
    await save();
    expect(submit).toHaveBeenLastCalledWith({
        autoUpgradeVersion: 86400,
        upgradePreview: true,
        updateSource: "registry.example/zrlog",
    });
    await save();
    expect(submit).toHaveBeenCalledTimes(2);
    expect(submit.mock.calls[1]).toEqual(submit.mock.calls[0]);
});
test("channel refresh does not overwrite unsaved form fields", async () => {
    mockGet.mockResolvedValue({ data: { error: 0, data: { ...data, autoUpgradeVersion: -1, upgradePreview: true } } });
    await render();
    await act(async () => (container.querySelector("#upgradePreview") as HTMLElement).click());
    expect(mockGet).toHaveBeenCalledWith("/api/admin/system/upgrade", {
        params: { channel: "release" },
        showError: false,
    });
    await save();
    expect(submit).toHaveBeenLastCalledWith({ autoUpgradeVersion: 86400, upgradePreview: false });
});
test("offline data keeps the mode visible and cannot submit", async () => {
    await render(data, true);
    expect(container.textContent).toContain("Docker image repository");
    await save();
    expect(submit).not.toHaveBeenCalled();
    expect(mockGet).not.toHaveBeenCalled();
});

test("site configuration permission alone does not expose the system upgrade action", async () => {
    mockCanUpgrade = false;
    await render({
        ...data,
        sourceSettings: {
            managedByUpdater: false,
            source: "github",
            channel: "release",
            label: "Package download source",
            description: "Published packages",
            options: [{ value: "github", label: "GitHub Release" }],
        },
    });
    expect(container.textContent).not.toContain("Check for Updates");
    expect(container.querySelectorAll('button[type="submit"]')).toHaveLength(1);
    await save();
    expect(submit).toHaveBeenCalledTimes(1);
    expect(mockGet).not.toHaveBeenCalled();
});

test.each([false, true])("checking from the action bar never submits the settings (narrow=%s)", async (narrow) => {
    mockNarrow = narrow;
    const target = document.createElement("div");
    mockGet.mockRejectedValueOnce(new Error("check unavailable"));
    await act(async () =>
        root.render(
            <SettingsSubmitTarget.Provider value={target}>
                <UpgradeSettingForm data={data} offline={false} offlineData={false} onSubmit={submit} />
            </SettingsSubmitTarget.Provider>
        )
    );
    const buttons = target.querySelectorAll("button");
    expect(buttons).toHaveLength(2);
    expect(buttons[0].getAttribute("aria-label")).toBe("Check for Updates");
    expect(buttons[0].type).toBe("button");
    expect(buttons[1].type).toBe("submit");
    await act(async () => buttons[0].click());
    expect(mockGet).toHaveBeenCalledWith("/api/admin/upgrade", expect.objectContaining({ params: { fetch: true } }));
    expect(submit).not.toHaveBeenCalled();
});

test("finishes a failed version check without rethrowing the globally reported error", async () => {
    mockGet.mockRejectedValueOnce(new Error("private provider diagnostic"));
    await render();
    const button = Array.from(container.querySelectorAll("button")).find((item) =>
        item.textContent?.includes("Check for Updates")
    );
    expect(button).toBeDefined();
    await act(async () => button!.click());
    expect(mockGet).toHaveBeenCalled();
    expect(button!.className).not.toContain("ant-btn-loading");
    expect(container.textContent).not.toContain("private provider diagnostic");
});

test("cached actions block clicks immediately and only grey out for slow refreshes or offline mode", async () => {
    jest.useFakeTimers();
    try {
        const target = document.createElement("div");
        const show = async (offlineData: boolean, offline = false) =>
            act(async () =>
                root.render(
                    <SettingsSubmitTarget.Provider value={target}>
                        <UpgradeSettingForm data={data} offline={offline} offlineData={offlineData} onSubmit={submit} />
                    </SettingsSubmitTarget.Provider>
                )
            );
        await show(true);
        const buttons = Array.from(target.querySelectorAll("button"));
        expect(buttons).toHaveLength(2);
        for (const button of buttons) {
            expect(button.disabled).toBe(button.type === "submit");
            expect(button.closest('[aria-disabled="true"]')).not.toBeNull();
            expect(button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))).toBe(false);
        }
        expect(mockGet).not.toHaveBeenCalled();
        expect(submit).not.toHaveBeenCalled();
        await show(false);
        expect(buttons[0].closest('[aria-disabled="true"]')).toBeNull();
        await show(true);
        act(() => {
            jest.advanceTimersByTime(200);
        });
        expect(buttons.every((button) => button.disabled)).toBe(true);
        await show(false);
        expect(buttons[0].disabled).toBe(false);
        expect(buttons[1].disabled).toBe(true);
        await show(true, true);
        expect(buttons.every((button) => button.disabled)).toBe(true);
    } finally {
        jest.useRealTimers();
    }
});

test("assistant-managed schedules keep the stored interval and expose a separate action", async () => {
    await render({ ...data, scheduleManaged: true });
    const button = Array.from(container.querySelectorAll("button")).find(
        (item) => item.textContent === "Manage in Assistant"
    );
    expect(button?.type).toBe("button");
    expect(container.querySelector("#autoUpgradeVersion")).toBeNull();
    await save();
    expect(submit).toHaveBeenLastCalledWith({ autoUpgradeVersion: 86400, upgradePreview: true });
});

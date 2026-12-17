import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, jest, test } from "@jest/globals";
import { Grid } from "antd";
import { getRes } from "../../utils/constants";
import FileManager from "./index";
import type { FileEntry } from "./shared";

jest.mock("antd-style", () => ({ useTheme: () => ({}) }));
jest.mock("../../base/AppBase", () => ({ useAxiosBaseInstance: () => ({}) }));
jest.mock("@zrlog/ui/feedback", () => ({ useUiApp: () => ({}) }));
jest.mock("@zrlog/editor/dist/editor/common/BaseDragger", () => () => null);
jest.mock("@zrlog/editor/dist/editor/TimeAgo", () => () => null);
jest.mock("../../common/BackendImage", () => ({
    __esModule: true,
    default: () => null,
    resolveBackendImageSrc: () => undefined,
}));
jest.mock("../../utils/cache", () => ({ addToCache: () => undefined, getCacheByKey: () => undefined }));

const folder: FileEntry = {
    name: "Photos",
    path: "/attached",
    type: "directory",
    actions: ["OPEN"],
    size: 0,
    mimeType: "",
    lastModified: 0,
};
const file: FileEntry = {
    name: "memo.txt",
    path: "/attached/memo.txt",
    type: "file",
    actions: ["COPY_URL"],
    size: 100,
    mimeType: "text/plain",
    lastModified: 0,
};
let root: Root;
let container: HTMLDivElement;
const Location = () => <output>{useLocation().search}</output>;
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    (globalThis as any).ResizeObserver = class {
        observe = jest.fn();
        unobserve = jest.fn();
        disconnect = jest.fn();
    };
    window.matchMedia = jest.fn(() => ({ matches: false, addListener: jest.fn(), removeListener: jest.fn() })) as any;
    HTMLElement.prototype.scrollIntoView = jest.fn();
    const computedStyle = window.getComputedStyle;
    jest.spyOn(window, "getComputedStyle").mockImplementation((element) => computedStyle(element));
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.restoreAllMocks();
    Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
    delete (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
});

test.each([true, false])("folders navigate directly and files open details on demand (desktop=%s)", async (desktop) => {
    jest.spyOn(Grid, "useBreakpoint").mockReturnValue({ sm: desktop, md: desktop, xl: desktop });
    await act(async () =>
        root.render(
            <MemoryRouter
                initialEntries={["/file-manager?view=grid"]}
                future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
            >
                <Location />
                <FileManager data={{ shortcuts: [folder], entries: [folder, file] }} />
            </MemoryRouter>
        )
    );
    const labels = getRes().fileManager;
    expect(container.textContent).not.toContain(labels.detailTitle);
    expect(container.querySelector("[role=menu]")).toBeNull();
    const [directory, documentFile] = Array.from(container.querySelectorAll<HTMLElement>("[role=option]"));
    await act(async () => documentFile.focus());
    expect(documentFile.getAttribute("aria-selected")).toBe("true");
    await act(async () => documentFile.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    const details = document.body.querySelector("[role=dialog]");
    expect(details?.textContent).toContain(file.name);
    expect(details?.textContent).toContain(labels.copyUrl);
    await act(async () => document.querySelector<HTMLButtonElement>(".ant-drawer-close")!.click());
    await act(async () => directory.click());
    expect(new URLSearchParams(container.querySelector("output")!.textContent!).get("path")).toBe(folder.path);
});

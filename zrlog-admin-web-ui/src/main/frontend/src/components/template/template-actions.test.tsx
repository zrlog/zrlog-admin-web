import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, jest } from "@jest/globals";
import { PreviewFrame } from "../preview-frame";
import TemplateActions from "./template-actions";
import type { TemplateEntry } from "./template-model";

const mockPost = jest.fn<Promise<{ data: { error: number; data?: string | null; message?: string } }>, any[]>();
const mockError = jest.fn();
const update = jest.fn();
jest.mock("../../base/AppBase", () => ({ useAxiosBaseInstance: () => ({ post: mockPost }) }));
jest.mock("../../utils/sse-utils", () => ({}));
jest.mock("../../utils/application-server-url", () => ({ resolveApplicationServerUrl: () => "/blog/" }));
jest.mock("../../utils/constants", () => ({
    getRes: () => ({
        websiteTemplate: { actions: { preview: "Preview", apply: "Apply", config: "Configure" } },
        templateConfig: { preview: "Home", previewFailed: "Unavailable", retry: "Retry" },
        articleEdit: { publishReview: { desktop: "Desktop", mobile: "Mobile", siteTheme: "Theme" } },
    }),
}));
jest.mock("@zrlog/ui/feedback", () => ({ useUiMessage: () => [{ error: mockError }, null] }));
jest.mock("@zrlog/ui/antd/Popconfirm", () => () => null);
jest.mock("antd", () => ({
    Grid: { useBreakpoint: () => ({ md: true }) },
    theme: { useToken: () => ({ token: {} }) },
    Button: ({ children, onClick }: any) => <button onClick={onClick}>{children}</button>,
    Space: ({ children }: any) => children,
    Tooltip: ({ children }: any) => children,
    Modal: ({ children, onCancel }: any) => (
        <div>
            {children}
            <button onClick={onCancel}>Close</button>
        </div>
    ),
    Alert: ({ action }: any) => action,
    Segmented: ({ onChange }: any) => <button onClick={() => onChange(390)}>Mobile</button>,
    Spin: () => null,
}));

const template: TemplateEntry = {
    template: "/include/templates/template-margin",
    shortTemplate: "template-margin",
    name: "Margin",
    use: false,
    builtIn: false,
    deleteAble: false,
    preview: false,
    digest: "",
    version: "0.1.0",
    previewImage: "",
    adminPreviewImage: "",
    tags: [],
};
let root: Root;
let host: HTMLDivElement;
const env = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const originalObserver = globalThis.ResizeObserver;
beforeEach(async () => {
    env.IS_REACT_ACT_ENVIRONMENT = true;
    jest.clearAllMocks();
    jest.spyOn(window, "open").mockReturnValue(null);
    globalThis.ResizeObserver = class {
        observe = jest.fn();
        unobserve = jest.fn();
        disconnect = jest.fn();
    };
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () =>
        root.render(<TemplateActions template={template} onUpdate={update} onConfigure={jest.fn()} />)
    );
});
afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    jest.restoreAllMocks();
    globalThis.ResizeObserver = originalObserver;
    env.IS_REACT_ACT_ENVIRONMENT = false;
});
const click = async (title: string) => {
    const button = Array.from(host.querySelectorAll("button")).find((b) => b.textContent === title);
    expect(button).toBeDefined();
    await act(async () => button!.click());
};

it("keeps scripts disabled for article previews", async () => {
    await act(async () => root.render(<PreviewFrame html="<script>test()</script>" width={390} />));
    const frame = host.querySelector("iframe")!;
    expect(frame.getAttribute("sandbox")).toBe("");
    expect(frame.srcdoc).toContain("default-src 'none'");
    expect(frame.srcdoc).not.toContain("script-src");
});

it("shows Lambda HTML in the sandbox without switching the public site", async () => {
    mockPost.mockResolvedValueOnce({ data: { error: 0, data: "<h1>Margin</h1>" } });
    await click("Preview");
    expect(mockPost.mock.calls[0][0]).toBe("/api/admin/template/preview?shortTemplate=template-margin");
    const frame = host.querySelector("iframe")!;
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    expect(frame.srcdoc).toContain("script-src-elem 'unsafe-inline' " + location.origin + "/blog/include/templates/");
    expect(frame.srcdoc).toContain("form-action 'none'");
    expect(frame.srcdoc).toContain("<h1>Margin</h1>");
    expect(frame.srcdoc).toContain("default-src 'none'");
    expect(frame.style.width).toBe("1280px");
    await click("Mobile");
    expect(frame.style.width).toBe("390px");
    await click("Close");
    expect(host.querySelector("iframe")).toBeNull();
    expect(window.open).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
});

it("opens the public site only for a successful cookie preview", async () => {
    mockPost.mockResolvedValueOnce({ data: { error: 0 } });
    await click("Preview");
    expect(window.open).toHaveBeenCalledWith(document.baseURI, "_blank");
    expect(update).toHaveBeenCalledTimes(1);
    expect(host.querySelector("iframe")).toBeNull();
});

it("keeps an unavailable renderer and failed retries in the dialog", async () => {
    mockPost
        .mockResolvedValueOnce({ data: { error: 0, data: "" } })
        .mockRejectedValueOnce(new Error("timeout"))
        .mockResolvedValueOnce({ data: { error: 0, data: "<h1>Recovered</h1>" } });
    await click("Preview");
    await click("Retry");
    await click("Retry");
    expect(host.querySelector("iframe")?.srcdoc).toContain("Recovered");
    expect(window.open).not.toHaveBeenCalled();
});

it("reports access errors without opening the site", async () => {
    mockPost.mockResolvedValueOnce({ data: { error: 1, message: "Denied" } });
    await click("Preview");
    expect(mockError).toHaveBeenCalledWith("Denied");
    expect(window.open).not.toHaveBeenCalled();
});

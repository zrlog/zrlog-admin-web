import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, jest } from "@jest/globals";
import type { AxiosInstance } from "axios";
import ThemePreview from "../articleEdit/theme-preview";
import { PreviewFrame } from "../preview-frame";
import HomepagePreview from "./homepage-preview";
import TemplateActions from "./template-actions";
import TemplateConfigDialog from "./template-config-dialog";
import type { TemplateEntry } from "./template-model";

const mockPost = jest.fn<Promise<{ data: { error: number; data?: string | null; message?: string } }>, any[]>();
const mockError = jest.fn();
const update = jest.fn();
let mockDesktop = true;
const mockClient = {
    post: mockPost,
    get: async () => ({
        data: { data: { template: template.template, config: { title: { type: "text", value: "Test" } } } },
    }),
};
jest.mock("../../base/AppBase", () => ({ useAxiosBaseInstance: () => mockClient }));
jest.mock("antd-style", () => ({ useTheme: () => ({}) }));
jest.mock("./template-config-form", () => () => null);
jest.mock("../../utils/sse-utils", () => ({}));
jest.mock("../../utils/application-server-url", () => ({ resolveApplicationServerUrl: () => "/blog/" }));
jest.mock("../../utils/constants", () => ({
    getRes: () => ({
        common: { close: "Cancel", save: "Save" },
        websiteTemplate: { actions: { preview: "Preview", apply: "Apply", config: "Configure" } },
        templateConfig: { preview: "Home", previewFailed: "Unavailable", retry: "Retry" },
        articleEdit: {
            publishReview: { desktop: "Desktop", mobile: "Mobile", siteTheme: "Theme", themeFailed: "Failed" },
        },
    }),
}));
jest.mock("@zrlog/ui/feedback", () => ({ useUiMessage: () => [{ error: mockError }, null] }));
jest.mock("@zrlog/ui/antd/Popconfirm", () => () => null);
jest.mock("antd", () => ({
    Grid: { useBreakpoint: () => ({ sm: mockDesktop, md: mockDesktop }) },
    theme: { useToken: () => ({ token: {} }) },
    Button: ({ children, onClick }: any) => <button onClick={onClick}>{children}</button>,
    Space: ({ children }: any) => children,
    Tooltip: ({ children }: any) => children,
    Drawer: ({ footer }: any) => <aside>{footer}</aside>,
    Modal: Object.assign(
        ({ children, onCancel, footer }: any) => (
            <div>
                {children}
                {footer || <button onClick={onCancel}>Close</button>}
            </div>
        ),
        { useModal: () => [{}, null] }
    ),
    Alert: ({ action, title }: any) => action || title,
    Segmented: ({ onChange }: any) => <button onClick={() => onChange(390)}>Mobile</button>,
    Spin: () => <progress />,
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
    mockDesktop = true;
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

const stylesheet = '<link rel="stylesheet" href="/blog/include/templates/template-margin/css/style.css">';
const article = { title: "Article", typeId: 1, version: 1, rubbish: false };
const previewArticle = async (content: string, mobile = false) => {
    const client = { post: mockPost } as unknown as AxiosInstance;
    await act(async () =>
        root.render(
            <ThemePreview client={client} article={article} content={content} mobile={mobile}>
                Fallback
            </ThemePreview>
        )
    );
};

const deferPreview = () => {
    let finish!: (response: { data: { error: number; data: string } }) => void;
    mockPost.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    return async (html: string) => act(async () => finish({ data: { error: 0, data: html } }));
};

it("fits the iframe to its host rather than the intrinsic desktop width", async () => {
    jest.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(640);
    await act(async () => root.render(<PreviewFrame html="Article" width={1280} />));
    const frame = host.querySelector("iframe")!;
    expect(frame.parentElement!.style.width).toBe("100%");
    expect(frame.style.width).toBe("1280px");
    expect(frame.style.transform).toBe("scale(0.5)");
});

it.each([true, false])("keeps the same preview when crossing the configuration breakpoint from desktop=%s", async (desktop) => {
    const render = async (wide: boolean) => {
        mockDesktop = wide;
        await act(async () =>
            root.render(<TemplateConfigDialog template={template} offline={false} onClose={jest.fn()} />)
        );
    };
    await render(desktop);
    const finish = deferPreview();
    await click("Home");
    await render(!desktop);
    expect(mockPost.mock.calls[0][2].signal.aborted).toBe(false);
    await finish(stylesheet);
    const frame = host.querySelector("iframe")!;
    expect(frame.srcdoc).toContain(stylesheet);
    await click("Mobile");
    await render(desktop);
    await render(!desktop);
    expect(host.querySelector("iframe")).toBe(frame);
    expect(frame.style.width).toBe("390px");
    expect(mockPost).toHaveBeenCalledTimes(1);
    await click("Close");
    expect(host.querySelector("iframe")).toBeNull();
    expect(!!host.querySelector("aside")).toBe(desktop);
});

it("discards superseded article previews and keeps the current stylesheet when resizing", async () => {
    const finish = deferPreview();
    await previewArticle("First");
    expect(host.querySelector("progress")).not.toBeNull();
    const [url, body, options] = mockPost.mock.calls[0];
    expect(url).toBe("/api/admin/article/preview");
    expect(body.content).toBe("First");
    expect(options).toMatchObject({ timeout: 15000, showError: false });
    mockPost.mockResolvedValueOnce({ data: { error: 0, data: stylesheet + "Second" } });
    await previewArticle("Second");
    expect(options.signal.aborted).toBe(true);
    await finish("First");
    await previewArticle("Second", true);
    expect(mockPost).toHaveBeenCalledTimes(2);
    const frame = host.querySelector("iframe")!;
    expect(frame.srcdoc).toContain(stylesheet + "Second");
    expect(frame.srcdoc).toContain("style-src 'unsafe-inline' " + location.origin);
    expect(frame.getAttribute("sandbox")).toBe("");
    expect(frame.style.width).toBe("390px");
});

it("falls back to the content preview when the article renderer is unavailable", async () => {
    mockPost.mockResolvedValueOnce({ data: { error: 0, data: null } });
    await previewArticle("Draft");
    expect(host.textContent).toContain("Failed");
    expect(host.textContent).toContain("Fallback");
    expect(host.querySelector("iframe")).toBeNull();
    expect(window.open).not.toHaveBeenCalled();
});

it("cancels a closed configuration preview and retries the settings without changing the site", async () => {
    const values = { template: template.template, title: "Unsaved" };
    await act(async () => root.render(<HomepagePreview values={values} disabled={false} />));
    expect(mockPost).not.toHaveBeenCalled();
    const finish = deferPreview();
    await click("Home");
    const [url, body, options] = mockPost.mock.calls[0];
    expect(url).toBe("/api/admin/template/previewConfig");
    expect(body).toEqual(values);
    expect(options).toMatchObject({ timeout: 15000, showError: false });
    expect(host.querySelector("progress")).not.toBeNull();
    await click("Close");
    expect(options.signal.aborted).toBe(true);
    mockPost
        .mockRejectedValueOnce(new Error("timeout"))
        .mockResolvedValueOnce({ data: { error: 0, data: stylesheet } });
    await click("Home");
    await click("Retry");
    await finish("Closed");
    expect(mockPost).toHaveBeenCalledTimes(3);
    const frame = host.querySelector("iframe")!;
    expect(frame.srcdoc).toContain(stylesheet);
    expect(frame.srcdoc).toContain("style-src 'unsafe-inline' " + location.origin);
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    expect(window.open).not.toHaveBeenCalled();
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

import { SettingsFrame } from "../common/SettingsLayout";
import { getSettingsNavigation } from "../common/settings-groups";
import { SettingsHeader, SettingsSaveTarget } from "../../layout/settings-header";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { Link, MemoryRouter, NavigateFunction, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Grid } from "antd";
import { afterEach, beforeEach, expect, jest, test } from "@jest/globals";
import System from "./index";
import Version from "./Version";
import { markdownToHtmlSyncWithCallback } from "@zrlog/editor/dist/editor/utils/marked-utils";
import AdminSettingsLayout from "../common/AdminSettingsLayout";
import SettingsSubmitBar from "../common/SettingsSubmitBar";
import UserSettingsLayout from "../common/UserSettingsLayout";
import { SystemData } from "../../type";
import SliderMenu from "../../layout/slider";
import { SidebarExpanded, useSidebarPreference } from "../../layout/sidebar-state";
import UserInfo from "../../layout/user-info";
import { getSettingsPageTitle, getSettingsSection, isSettingsRoute } from "../../layout/admin-navigation-model";
import SystemSettingsRedirect from "../website/system-settings-redirect";

jest.mock("@zrlog/ui/icons/settings", () => () => null);
jest.mock("@zrlog/ui/icons/logout", () => () => null);
jest.mock("@zrlog/ui/icons/user", () => () => null);
jest.mock("../../common/BackendImage", () => ({ resolveBackendImageSrc: () => undefined }));
jest.mock("@zrlog/ui/icons/dashboard", () => () => null);
jest.mock("@zrlog/ui/icons/container", () => () => null);
jest.mock("@zrlog/ui/icons/info", () => () => null);
jest.mock("@zrlog/ui/icons/experiment", () => () => null);
jest.mock("@zrlog/ui/icons/link", () => () => null);
jest.mock("@zrlog/ui/icons/database", () => () => null);
jest.mock("@zrlog/ui/icons/arrow-right", () => () => null);
jest.mock("@zrlog/ui/icons/code", () => () => null);
jest.mock("@zrlog/ui/icons/disk", () => () => null);
jest.mock("@zrlog/ui/icons/globe", () => () => null);
jest.mock("@zrlog/ui/icons/partition", () => () => null);
jest.mock("@zrlog/ui/icons/server", () => () => null);
jest.mock("@zrlog/ui/icons/time", () => () => null);
jest.mock("@zrlog/ui/icons/cpu", () => () => null);
jest.mock("@zrlog/ui/icons/memory", () => () => null);
jest.mock("icons/ZrLogOutlined", () => () => null);
jest.mock("../admin-dashboard-routes", () => ({ renderAdminDashboardRouteIcon: () => null }));
jest.mock("@zrlog/editor/dist/editor/utils/marked-utils", () => ({
    markdownToHtmlSyncWithCallback: require("@jest/globals").jest.fn(),
}));
jest.mock("@zrlog/editor/core/editor/html-preview-panel", () => ({
    __esModule: true,
    default: ({ htmlContent }: { htmlContent: string }) => require("react").createElement("div", null, htmlContent),
}));
jest.mock("../../base/ConfigProviderApp", () => ({ getAppState: () => ({ dark: false, compactMode: false }) }));
jest.mock("../../utils/helpers", () => ({
    parseQueryParamsToMap: () => new Map(),
    tryBlock: () => undefined,
}));

const mockAxios = {};
const mockGetCsrData = jest.fn<Promise<any>, any[]>();
let mockDevMode = false;
let mockManage = true;
let mockConfigure = true;
let mockStatic = false;
let mockLang = "en_US";
jest.mock("../../base/AppBase", () => ({ useAxiosBaseInstance: () => mockAxios }));
jest.mock("../../api", () => ({
    getCsrData: (...args: any[]) => mockGetCsrData(...args),
    getTimeInfoBySearchStr: () => ({}),
}));
jest.mock("../../utils/module-capabilities", () => ({ isFeaturePathEnabled: () => true }));
jest.mock("../../utils/account-access", () => {
    const actual = require("@jest/globals").jest.requireActual(
        "../../utils/account-access"
    ) as typeof import("../../utils/account-access");
    return {
        hasAction: (action: string) => (action === "site.configure" ? mockConfigure : mockManage),
        actionForPath: actual.actionForPath,
        canAccessPage: (path: string) => (actual.actionForPath(path) === "site.configure" ? mockConfigure : mockManage),
    };
});
jest.mock("../../utils/constants", () => ({
    getRes: () => require("../../i18n/admin").getAdminI18n(mockLang),
    isServerDevelopmentMode: () => mockDevMode,
    isStaticPage: () => mockStatic,
    getBackendServerUrl: () => "/blog/",
    getRealRouteUrl: (path: string) => {
        const [pathname, query] = path.split("?");
        return `/blog/admin${pathname}${mockStatic ? ".html" : ""}${query ? `?${query}` : ""}`;
    },
}));

const entry = (key: string, name: string, value: string) => ({ key, name, value });
const data: SystemData = {
    dockerMode: true,
    nativeImageMode: true,
    serverInfos: [
        entry("programInfo", "Application version", "4.0.1"),
        entry("buildInfo", "Build information", "a1b2c3d"),
        entry("runtime", "Runtime", "GraalVM 25"),
        entry("webServer", "Web server", "simplewebserver/4.1.15"),
        entry("system", "Operating system", "Linux - amd64"),
        entry("runPath", "Runtime path", "/opt/zrlog/long-runtime-path/with-no-spaces"),
        entry("dbInfo", "Database", "SQLite 3.53"),
        entry("timezone", "Time zone", "Asia/Shanghai"),
        entry("locale", "Locale", "en/US"),
        entry("encoding", "Encoding", "UTF-8"),
        entry("cpuInfo", "Processor", "Test processor"),
    ],
    serverInfos2: [
        entry("cpuLoad", "CPU usage", "12.5%"),
        entry("usedMemorySpace", "Process Used Memory", "128M"),
        entry("totalMemorySpace", "System Memory", "2G"),
        entry("dbConnectSize", "Database connections", "2 / 8"),
        entry("uptime", "Uptime", "2 hours"),
        entry("systemLoad", "Load average", "0.10, 0.20, 0.30"),
        entry("usedDiskSpace", "Disk usage", "512M"),
        entry("usedCacheSpace", "Cache usage", "16M"),
    ],
};
const versionData = {
    version: "4.0.1",
    buildId: "a1b2c3d",
    changelog: "Current release changes",
    buildSystemInfo: "Package build environment",
};

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    (globalThis as any).ResizeObserver = class {
        observe = jest.fn();
        unobserve = jest.fn();
        disconnect = jest.fn();
    };
    (globalThis as any).MessageChannel = class {
        port1 = { onmessage: () => undefined };
        port2 = { postMessage: () => Promise.resolve().then(() => this.port1.onmessage()) };
    };
    window.matchMedia = (() => ({
        matches: false,
        addListener: jest.fn(),
        removeListener: jest.fn(),
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
    })) as any;
    const computedStyle = window.getComputedStyle;
    jest.spyOn(window, "getComputedStyle").mockImplementation((element) => computedStyle(element));
    jest.spyOn(Grid, "useBreakpoint").mockReturnValue({ md: true, sm: true });
    mockDevMode = false;
    mockManage = true;
    mockConfigure = true;
    mockStatic = false;
    mockLang = "en_US";
    mockGetCsrData.mockReset();
    jest.mocked(markdownToHtmlSyncWithCallback)
        .mockReset()
        .mockImplementation((markdown) => markdown);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.useRealTimers();
    jest.restoreAllMocks();
    delete (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    delete (globalThis as any).MessageChannel;
});

const renderSystem = async (value = data, offline = false) => {
    await act(async () =>
        root.render(
            <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
                <System data={value} offline={offline} />
            </MemoryRouter>
        )
    );
};

test("system information shows live readings, environment and resource details on one page", async () => {
    await renderSystem();
    const overview = container.querySelector('a[href="/blog/admin/system"]');
    expect(overview?.getAttribute("aria-current")).toBe("page");
    expect(container.querySelector('a[href="/blog/admin/system/proxy"]')).not.toBeNull();
    for (const value of ["13%", "128M", "2 / 8", "2 hours"]) expect(container.textContent).toContain(value);
    expect(container.querySelectorAll('[role="meter"]')).toHaveLength(2);
    expect(container.textContent).not.toContain("128M / 2G");
    for (const item of data.serverInfos) expect(container.textContent).toContain(item.value);
    for (const value of ["2G", "512M", "16M", "0.10", "0.20", "0.30"]) expect(container.textContent).toContain(value);
    const runtimeLink = container.querySelector('a[href="https://www.graalvm.org"]');
    expect(runtimeLink?.textContent).toContain("Runtime");
    expect(runtimeLink?.textContent).toContain("GraalVM 25");
    expect(runtimeLink?.getAttribute("target")).toBe("_blank");
    expect(runtimeLink?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(runtimeLink?.querySelector("a")).toBeNull();
    expect(container.querySelector('a[href="/blog/admin/website"]')).not.toBeNull();
    expect(container.querySelector('a[href="/blog/admin/system/upgrade"]')).not.toBeNull();
    expect(container.querySelector('a[href="/blog/admin/system/runtime"]')).toBeNull();
    expect(container.querySelector('a[href="/blog/admin/system/resources"]')).toBeNull();
    expect(container.querySelector('a[href="/blog/admin/dev"]')).toBeNull();
    const buildLink = container.querySelector('a[href="/blog/admin/system/version"]');
    for (const value of ["Build information", "a1b2c3d"]) {
        expect(buildLink?.textContent).toContain(value);
    }
    expect(buildLink?.getAttribute("aria-label")).toContain("View build details");
    expect(buildLink?.querySelector("a")).toBeNull();
    expect(container.querySelector('nav a[href="/blog/admin/system/version"]')).toBeNull();
});

test.each([
    { dockerMode: false, nativeImageMode: false, lang: "zh_CN", option: "-Duser.timezone=" },
    { dockerMode: false, nativeImageMode: true, lang: "en_US", option: "-Duser.timezone=" },
    { dockerMode: true, nativeImageMode: true, lang: "en_US", option: "TZ=" },
])("time zone guidance matches the deployment (Docker=$dockerMode, native=$nativeImageMode)", async (mode) => {
    mockLang = mode.lang;
    const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const serverZone = browserZone === "UTC" ? "Asia/Shanghai" : "UTC";
    await renderSystem({
        ...data,
        dockerMode: mode.dockerMode,
        nativeImageMode: mode.nativeImageMode,
        serverInfos: [entry("timezone", "Time zone", serverZone)],
    });
    const note = container.querySelector('[role="note"]');
    expect(note?.textContent).toContain(serverZone);
    expect(note?.textContent).toContain(browserZone);
    expect(note?.querySelector("details")?.open).toBe(false);
    expect(note?.querySelector("details")?.textContent).toContain(mode.option + browserZone);
    expect(note?.textContent?.includes("-jar")).toBe(!mode.dockerMode && !mode.nativeImageMode);
});

test("time zone guidance stays hidden for matching or unavailable time zones", async () => {
    const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    for (const zone of [localZone, "Unknown/Zone", ""]) {
        await renderSystem({ ...data, serverInfos: [entry("timezone", "Time zone", zone)] });
        expect(container.querySelector('[role="note"]')).toBeNull();
        expect(container.textContent).toContain(zone);
    }
});

test("developer tools appear only while server development mode is enabled", async () => {
    await renderSystem();
    expect(container.querySelector('a[href="/blog/admin/dev"]')).toBeNull();
    mockDevMode = true;
    await renderSystem();
    expect(container.querySelector('a[href="/blog/admin/dev"]')?.textContent).toBe("Developer tools");
    mockDevMode = false;
    await renderSystem();
    expect(container.querySelector('a[href="/blog/admin/dev"]')).toBeNull();
});

test.each([
    [false, "version"],
    [true, "version"],
    [false, "upgrade"],
    [true, "upgrade"],
] as const)(
    "existing settings links redirect with encoded queries and history preserved (static=%s, page=%s)",
    async (staticPage, page) => {
        mockStatic = staticPage;
        const suffix = staticPage ? ".html" : "";
        let navigate: NavigateFunction;
        const Location = () => {
            navigate = useNavigate();
            const location = useLocation();
            return <output>{location.pathname + location.search + location.hash}</output>;
        };
        await act(async () =>
            root.render(
                <MemoryRouter
                    initialEntries={["/blog/admin/system", `/blog/admin/website/${page}${suffix}?value=a%2Bb#build`]}
                    future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
                >
                    <Location />
                    <Routes>
                        <Route
                            path={`/blog/admin/website/${page}${suffix}`}
                            element={<SystemSettingsRedirect page={page} />}
                        />
                        <Route path="*" element={<div />} />
                    </Routes>
                </MemoryRouter>
            )
        );
        expect(container.querySelector("output")?.textContent).toBe(
            `/blog/admin/system/${page}${suffix}?value=a%2Bb#build`
        );
        await act(async () => navigate(-1));
        expect(container.querySelector("output")?.textContent).toBe("/blog/admin/system");
    }
);

test("navigation respects system and site permissions and selects the current page", async () => {
    mockManage = false;
    mockDevMode = true;
    await renderSystem();
    expect(container.querySelector('a[href="/blog/admin/system/proxy"]')).toBeNull();
    expect(container.querySelector('a[href="/blog/admin/dev"]')).toBeNull();
    expect(container.querySelector('a[href="/blog/admin/system/version"]')).not.toBeNull();
    mockManage = true;
    mockConfigure = false;
    mockLang = "zh_CN";
    await act(async () =>
        root.render(
            <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
                <AdminSettingsLayout activeKey="proxy">代理表单</AdminSettingsLayout>
            </MemoryRouter>
        )
    );
    expect(container.querySelector('a[href="/blog/admin/system/proxy"]')?.getAttribute("aria-current")).toBe("page");
    expect(container.querySelector('a[href="/blog/admin/system"]')?.textContent).toBe("系统信息");
    expect(container.querySelector('a[href="/blog/admin/system/version"]')).toBeNull();
    await renderSystem();
    expect(container.textContent).toContain("a1b2c3d");
    expect(container.querySelector('a[href="/blog/admin/system/version"]')).toBeNull();
});

test("unavailable metrics remain raw readings without invented percentages", async () => {
    await renderSystem({
        ...data,
        serverInfos2: [entry("cpuLoad", "CPU usage", "-"), entry("dbConnectSize", "Database connections", "0 / 0")],
    });
    expect(container.textContent).toContain("0 / 0");
    expect(container.querySelectorAll('[role="meter"]')).toHaveLength(0);
});

test("refreshes all system readings together and stops polling on unmount", async () => {
    jest.useFakeTimers();
    jest.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    mockGetCsrData.mockResolvedValue({
        data: {
            ...data,
            serverInfos2: [entry("uptime", "Uptime", "3 hours"), entry("usedDiskSpace", "Disk usage", "600M")],
        },
    });
    await renderSystem();
    expect(mockGetCsrData).not.toHaveBeenCalled();
    await act(async () => {
        jest.advanceTimersByTime(5000);
    });
    expect(mockGetCsrData).toHaveBeenCalledTimes(1);
    expect(mockGetCsrData.mock.calls[0][0]).toBe("/system");
    expect(container.textContent).toContain("3 hours");
    expect(container.textContent).toContain("600M");
    expect(container.textContent).toContain("GraalVM 25");
    await act(async () => root.render(<div />));
    await act(async () => {
        jest.advanceTimersByTime(10000);
    });
    expect(mockGetCsrData).toHaveBeenCalledTimes(1);
});

test("offline and hidden pages do not poll", async () => {
    jest.useFakeTimers();
    jest.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    await renderSystem(data, true);
    await act(async () => {
        jest.advanceTimersByTime(10000);
    });
    jest.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await renderSystem(data);
    await act(async () => {
        jest.advanceTimersByTime(10000);
    });
    expect(mockGetCsrData).not.toHaveBeenCalled();
});

test.each([
    [false, false],
    [false, true],
    [true, false],
    [true, true],
])("system deep links and browser history work (static=%s, mobile=%s)", async (staticPage, mobile) => {
    mockStatic = staticPage;
    mockDevMode = true;
    jest.mocked(Grid.useBreakpoint).mockReturnValue({ md: !mobile, sm: !mobile });
    const suffix = staticPage ? ".html" : "";
    let navigate: NavigateFunction;
    const Pages = () => {
        navigate = useNavigate();
        return (
            <Routes>
                <Route path={`/blog/admin/system${suffix}`} element={<System data={data} offline={false} />} />
                <Route
                    path={`/blog/admin/website${suffix}`}
                    element={<AdminSettingsLayout activeKey="basic">Site content</AdminSettingsLayout>}
                />
                <Route
                    path={`/blog/admin/system/upgrade${suffix}`}
                    element={<AdminSettingsLayout activeKey="upgrade">Update content</AdminSettingsLayout>}
                />
                <Route
                    path={`/blog/admin/upgrade${suffix}`}
                    element={
                        <AdminSettingsLayout
                            activeKey="upgrade"
                            title="Upgrade Wizard"
                            summary={null}
                            extra={<Link to={`/blog/admin/system/upgrade${suffix}`}>Back to Update Settings</Link>}
                        >
                            Update execution
                        </AdminSettingsLayout>
                    }
                />
                <Route
                    path={`/blog/admin/dev${suffix}`}
                    element={<AdminSettingsLayout activeKey="dev">Developer content</AdminSettingsLayout>}
                />
                <Route path={`/blog/admin/system/version${suffix}`} element={<Version data={versionData} />} />
            </Routes>
        );
    };
    await act(async () =>
        root.render(
            <MemoryRouter
                initialEntries={[`/blog/admin/system${suffix}`]}
                future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
            >
                <Pages />
            </MemoryRouter>
        )
    );
    const selected = () =>
        container.querySelector(mobile ? ".ant-select-content" : 'nav a[aria-current="page"]')?.textContent;
    const choose = async (label: string) => {
        if (mobile) {
            await act(async () =>
                container
                    .querySelector('[role="combobox"]')!
                    .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
            );
            await act(async () =>
                Array.from(container.querySelectorAll<HTMLElement>(".ant-select-item-option"))
                    .find((item) => item.textContent === label)!
                    .click()
            );
        } else {
            await act(async () =>
                Array.from(container.querySelectorAll<HTMLAnchorElement>("nav a"))
                    .find((item) => item.textContent === label)!
                    .click()
            );
        }
    };
    expect(selected()).toBe("System information");
    expect(container.textContent).toContain("GraalVM 25");
    expect(container.textContent).toContain("512M");
    await choose("Basic Settings");
    expect(selected()).toBe("Basic Settings");
    expect(container.textContent).toContain("Site content");
    await act(async () => navigate(-1));
    expect(selected()).toBe("System information");
    await act(async () => navigate(1));
    expect(selected()).toBe("Basic Settings");
    await choose("Developer tools");
    expect(selected()).toBe("Developer tools");
    expect(container.textContent).toContain("Developer content");
    await choose("System information");
    await act(async () =>
        container.querySelector<HTMLAnchorElement>(`a[href="/blog/admin/system/version${suffix}"]`)!.click()
    );
    expect(selected()).toBe("System information");
    expect(container.textContent).toContain("Build ID");
    expect(container.textContent).toContain("a1b2c3d");
    expect(container.textContent).toContain("Package build environment");
    expect(container.textContent).toContain("Current release changes");
    expect(container.querySelector(`nav a[href="/blog/admin/system/version${suffix}"]`)).toBeNull();
    expect(container.querySelector("h2")?.textContent).toBe("Build Information");
    await act(async () =>
        Array.from(container.querySelectorAll<HTMLAnchorElement>("a"))
            .find((item) => item.textContent === "Back to System Information")!
            .click()
    );
    expect(selected()).toBe("System information");
    expect(container.textContent).toContain("GraalVM 25");
    await choose("Update Settings");
    expect(selected()).toBe("Update Settings");
    await act(async () => navigate(`/blog/admin/upgrade${suffix}`));
    expect(selected()).toBe("Update Settings");
    expect(container.textContent).toContain("Update execution");
    expect(container.textContent).not.toContain(
        "Set the update check interval and whether preview versions are included"
    );
    expect(container.querySelector('nav a[href^="/blog/admin/upgrade"]')).toBeNull();
    expect(container.querySelector("h2")?.textContent).toBe("Upgrade Wizard");
    await act(async () =>
        Array.from(container.querySelectorAll<HTMLAnchorElement>("a"))
            .find((item) => item.textContent === "Back to Update Settings")!
            .click()
    );
    expect(selected()).toBe("Update Settings");
    expect(container.textContent).toContain("Update content");
});

test("build details keep a permitted return path for accounts without system access", async () => {
    mockManage = false;
    await act(async () =>
        root.render(
            <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
                <Version data={versionData} />
            </MemoryRouter>
        )
    );
    expect(container.querySelector('nav a[aria-current="page"]')?.textContent).toBe("Basic Settings");
    expect(container.querySelector('a[href="/blog/admin/system"]')).toBeNull();
    expect(
        Array.from(container.querySelectorAll("a"))
            .find((item) => item.textContent === "Back to Settings")
            ?.getAttribute("href")
    ).toBe("/blog/admin/website");
});

test("build details render markdown once per document and ignore replaced document callbacks", async () => {
    const callbacks: Array<(html: string) => void> = [];
    const renderMarkdown = jest.mocked(markdownToHtmlSyncWithCallback);
    renderMarkdown.mockImplementation((markdown, callback) => {
        callbacks.push(callback);
        return markdown;
    });
    const renderVersion = async (value: typeof versionData) => {
        await act(async () =>
            root.render(
                <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
                    <Version data={value} />
                </MemoryRouter>
            )
        );
    };
    await renderVersion(versionData);
    expect(renderMarkdown).toHaveBeenCalledTimes(2);
    await act(async () => callbacks[1]("Rendered build report"));
    expect(container.textContent).toContain("Rendered build report");
    expect(renderMarkdown).toHaveBeenCalledTimes(2);
    await renderVersion({ ...versionData });
    expect(renderMarkdown).toHaveBeenCalledTimes(2);
    await renderVersion({ ...versionData, buildSystemInfo: "New build report" });
    expect(renderMarkdown).toHaveBeenCalledTimes(3);
    await act(async () => callbacks[1]("Outdated report"));
    expect(container.textContent).toContain("New build report");
    expect(container.textContent).not.toContain("Outdated report");
});

test.each([false, true])(
    "primary navigation has no settings group and links directly to each page (expanded=%s)",
    async (expanded) => {
        await act(async () =>
            root.render(
                <MemoryRouter
                    initialEntries={["/template-config.html"]}
                    future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
                >
                    <SliderMenu expanded={expanded} />
                </MemoryRouter>
            )
        );
        expect(container.querySelector("nav a[aria-current=page]")?.getAttribute("href")).toBe("/blog/admin/template");
        for (const page of ["website", "system", "upgrade", "user"]) {
            expect(container.querySelector(`nav a[href^="/blog/admin/${page}"]`)).toBeNull();
        }
        for (const page of ["article", "article-type", "tag", "file-manager", "nav", "link", "plugin", "template"]) {
            expect(
                container.querySelector(`nav a[href="/blog/admin/${page}"]`)?.getAttribute("aria-label")
            ).toBeTruthy();
        }
        if (expanded) {
            const headings = container.querySelectorAll<HTMLButtonElement>("nav button");
            await act(async () => headings[0].click());
            expect(container.querySelector('nav a[href="/blog/admin/tag"]')).toBeNull();
            expect(container.querySelector('nav a[href="/blog/admin/nav"]')).not.toBeNull();
            expect(headings[0].getAttribute("aria-expanded")).toBe("false");
        }
    }
);

test.each([true, false])(
    "all three sidebars use the same menu icon size and labels (expanded=%s)",
    async (expanded) => {
        await act(async () =>
            root.render(
                <MemoryRouter
                    initialEntries={["/index"]}
                    future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
                >
                    <SidebarExpanded.Provider value={expanded}>
                        <SliderMenu expanded={expanded} />
                        <UserSettingsLayout activeKey="profile">Profile</UserSettingsLayout>
                        <AdminSettingsLayout activeKey="basic">Settings</AdminSettingsLayout>
                    </SidebarExpanded.Provider>
                </MemoryRouter>
            )
        );
        const menus = container.querySelectorAll("nav");
        expect(menus).toHaveLength(3);
        menus.forEach((menu) => {
            expect(menu.querySelectorAll('a[aria-current="page"]')).toHaveLength(1);
            expect(!!menu.querySelector("button.admin-nav-heading[aria-expanded=true]")).toBe(expanded);
            menu.querySelectorAll("a").forEach((link) => {
                const icon = link.querySelector<HTMLElement>(".admin-nav-icon");
                expect(icon?.style.fontSize).toBe(expanded ? "18px" : "20px");
                expect(link.getAttribute("aria-label")).toBeTruthy();
                expect(link.textContent).toBe(expanded ? link.getAttribute("aria-label") : "");
            });
        });
    }
);

test("only routes with secondary navigation replace the primary shell", () => {
    for (const path of [
        "/system",
        "/website/admin",
        "/system/upgrade.html",
        "/system/proxy",
        "/dev.html",
        "/system/version",
        "/upgrade",
        "/upgrade.html",
        "/user/security",
        "/user/preferences/session.html",
    ]) {
        expect(isSettingsRoute(path)).toBe(true);
    }
    for (const path of [
        "/user/applications/authorize.html",
        "/dev/ui",
        "/article",
        "/website/template",
        "/template-config",
    ]) {
        expect(isSettingsRoute(path)).toBe(false);
    }
});

test.each([
    { configure: true, manage: true, offline: false, expected: "/website" },
    { configure: false, manage: true, offline: true, expected: "/system" },
    { configure: false, manage: false, offline: false, expected: undefined },
])(
    "account menu selects the permitted settings entry and respects offline mode %j",
    async ({ configure, manage, offline, expected }) => {
        mockConfigure = configure;
        mockManage = manage;
        mockStatic = true;
        mockLang = "zh_CN";
        await act(async () =>
            root.render(
                <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
                    <UserInfo data={{ userName: "Demo", key: "demo", header: "" }} offline={offline} expanded={false} />
                </MemoryRouter>
            )
        );
        await act(async () => container.querySelector("button")!.click());
        const href = (text: string) =>
            Array.from(document.querySelectorAll("a"))
                .find((item) => item.textContent === text)
                ?.getAttribute("href");
        expect(href("个人中心")).toBe(manage ? "/blog/admin/user.html" : undefined);
        expect(href("系统设置")).toBe(expected ? "/blog/admin" + expected + ".html" : undefined);
        expect(href("退出")).toBe(offline ? undefined : "/blog/admin/logout?sp=true");
    }
);

test.each([false, true])(
    "secondary navigation preserves the entry URL and has a direct-visit fallback (static=%s)",
    async (staticPage) => {
        mockStatic = staticPage;
        const suffix = staticPage ? ".html" : "";
        const origin = `/article${suffix}?q=one%2Btwo&page=3#latest`;
        const settings = `/blog/admin/website${suffix}`;
        for (const from of [undefined, origin, "//other.example", "/system"]) {
            await act(async () =>
                root.render(
                    <MemoryRouter
                        key={String(from)}
                        initialEntries={[{ pathname: settings, state: { settingsReturnTo: from } }]}
                        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
                    >
                        <AdminSettingsLayout activeKey="basic">Content</AdminSettingsLayout>
                    </MemoryRouter>
                )
            );
            await act(async () =>
                container.querySelector<HTMLAnchorElement>(`nav a[href="/blog/admin/system${suffix}"]`)!.click()
            );
            expect(container.querySelector(".settings-back")?.getAttribute("href")).toBe(
                from === origin ? origin : "/blog/admin/index" + suffix
            );
        }
    }
);

test("the loading header already names the current settings page", () => {
    mockLang = "zh_CN";
    expect(getSettingsPageTitle("/website")).toBe("基础设置");
    expect(getSettingsPageTitle("/website.html?tab=basic")).toBe("基础设置");
    expect(getSettingsPageTitle("/website/blog")).toBe("博客设置");
    expect(getSettingsPageTitle("/user/preferences/writing")).toBe("文章编辑");
    expect(getSettingsPageTitle("/website/upgrade.html")).toBe("更新设置");
});

test("the global header identifies the section without repeating the settings page title", () => {
    mockLang = "zh_CN";
    expect(getSettingsSection("/user.html")).toBe("个人中心");
    expect(getSettingsSection("/user/security")).toBe("个人中心");
    for (const path of ["/website", "/website/members.html", "/system/upgrade", "/website/upgrade.html"]) {
        expect(getSettingsSection(path)).toBe("系统设置");
    }
});

test.each([true, false])("the header save button submits only its associated form (desktop=%s)", async (desktop) => {
    jest.mocked(Grid.useBreakpoint).mockReturnValue({ md: desktop, sm: desktop });
    const save = jest.fn();
    await act(async () =>
        root.render(
            <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
                <AdminSettingsLayout activeKey="basic">
                    <form id="unrelated" />
                    <form
                        id="settings"
                        onSubmit={(event) => {
                            event.preventDefault();
                            save();
                        }}
                    >
                        <SettingsSubmitBar formId="settings" />
                    </form>
                </AdminSettingsLayout>
            </MemoryRouter>
        )
    );
    const header = desktop ? ".settings-page-header" : ".settings-mobile-nav";
    const button = container.querySelector<HTMLButtonElement>(header + ' button[type="submit"]')!;
    expect(container.querySelectorAll('button[type="submit"]')).toHaveLength(1);
    expect(button.form?.id).toBe("settings");
    await act(async () => button.click());
    expect(save).toHaveBeenCalledTimes(1);
});

test("secondary navigation shares the saved sidebar state without remounting the form", async () => {
    const Shell = ({ user }: { user: number }) => {
        const { collapsed, toggleSidebar } = useSidebarPreference("/blog/", user);
        return (
            <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
                <button id="toggle" onClick={toggleSidebar} />
                <SidebarExpanded.Provider value={!collapsed}>
                    <AdminSettingsLayout activeKey="basic">
                        <input id="draft" />
                    </AdminSettingsLayout>
                </SidebarExpanded.Provider>
            </MemoryRouter>
        );
    };
    const renderShell = async (user: number, key: string) => {
        await act(async () => root.render(<Shell key={key} user={user} />));
    };
    const sidebar = () => container.querySelector(".settings-sidebar")!;
    const toggle = async () => {
        await act(async () => container.querySelector<HTMLButtonElement>("#toggle")!.click());
    };
    await renderShell(7, "initial");
    const links = Array.from(sidebar().querySelectorAll("a"), (a) => [a.getAttribute("href"), a.textContent]);
    const input = container.querySelector<HTMLInputElement>("#draft")!;
    input.value = "unsaved";
    await toggle();
    expect(sidebar().getAttribute("data-expanded")).toBe("false");
    expect(sidebar().textContent).toBe("");
    expect(
        Array.from(sidebar().querySelectorAll("a"), (a) => [a.getAttribute("href"), a.getAttribute("aria-label")])
    ).toEqual(links);
    expect(container.querySelector<HTMLInputElement>("#draft")!.value).toBe("unsaved");
    await renderShell(7, "reload");
    expect(sidebar().getAttribute("data-expanded")).toBe("false");
    await renderShell(8, "reload");
    expect(sidebar().getAttribute("data-expanded")).toBe("true");
    await renderShell(7, "reload");
    expect(sidebar().getAttribute("data-expanded")).toBe("false");
    await toggle();
    expect(sidebar().getAttribute("data-expanded")).toBe("true");
    localStorage.removeItem("zrlog:admin:sidebar-collapsed:/blog/:7");
});

test("independent actions stay in the top bar when save and undo appear", async () => {
    jest.mocked(Grid.useBreakpoint).mockReturnValue({ md: true, xl: true });
    const title = document.createElement("div");
    const saveTarget = document.createElement("div");
    const show = (dirty: boolean) =>
        act(async () =>
            root.render(
                <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
                    <SettingsHeader.Provider value={title}>
                        <SettingsSaveTarget.Provider value={saveTarget}>
                            <AdminSettingsLayout activeKey="basic" title="Site details">
                                <SettingsSubmitBar
                                    formId="settings"
                                    dirty={dirty}
                                    onUndo={jest.fn()}
                                    actions={<button>Test</button>}
                                />
                            </AdminSettingsLayout>
                        </SettingsSaveTarget.Provider>
                    </SettingsHeader.Provider>
                </MemoryRouter>
            )
        );
    await show(false);
    expect(title.textContent).toBe("Site details");
    expect(container.querySelector(".settings-page-header h2")).toBeNull();
    expect(saveTarget.textContent).toBe("Test");
    await show(true);
    expect(saveTarget.querySelectorAll("button")).toHaveLength(3);
    expect(container.querySelector(".settings-page-header button")).toBeNull();
    await show(false);
    expect(saveTarget.textContent).toBe("Test");
});

test.each(["/website", "/user"])("keeps navigation mounted while %s loads and changes pages", async (path) => {
    const renderPage = async (url: string, ready: boolean) => {
        const nav = getSettingsNavigation(url, "#1677ff")!;
        const page =
            url === "/user" ? (
                <UserSettingsLayout activeKey="profile">Profile</UserSettingsLayout>
            ) : url === "/user/security" ? (
                <UserSettingsLayout activeKey="security">Security</UserSettingsLayout>
            ) : (
                <AdminSettingsLayout activeKey={url === "/website" ? "basic" : "blog"}>Website</AdminSettingsLayout>
            );
        await act(async () => {
            root.render(
                <MemoryRouter initialEntries={[path]}>
                    <SettingsFrame activeKey={nav.activeKey} groups={nav.groups} title={getSettingsPageTitle(url)}>
                        {ready ? page : <div>Loading</div>}
                    </SettingsFrame>
                </MemoryRouter>
            );
        });
    };
    await renderPage(path, false);
    const sidebar = container.querySelector(".settings-sidebar nav");
    expect(sidebar).toBeTruthy();
    await renderPage(path, true);
    expect(container.querySelectorAll(".settings-sidebar")).toHaveLength(1);
    expect(container.querySelector(".settings-sidebar nav")).toBe(sidebar);
    const next = path === "/user" ? "/user/security" : "/website/blog";
    await renderPage(next, false);
    expect(container.querySelector(".settings-sidebar nav")).toBe(sidebar);
    await renderPage(next, true);
    expect(container.querySelector(".settings-sidebar nav")).toBe(sidebar);
    expect(sidebar?.querySelector('[aria-current="page"]')?.getAttribute("href")).toContain(next);
});

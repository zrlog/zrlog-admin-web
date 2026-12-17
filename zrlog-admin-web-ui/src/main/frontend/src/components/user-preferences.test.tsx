import { addToCache, getCacheByKey } from "../utils/cache";
import { getSsDate } from "../base/SsData";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { Simulate } from "react-dom/test-utils";
import { MemoryRouter, NavigateFunction, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import UserPreferencesForm from "./user-preferences";
import UserSettingsLayout from "./common/UserSettingsLayout";
import { Grid } from "antd";
import { USER_PREFERENCE_PAGES, USER_ROUTES } from "../utils/account-page-routes";
import { getRes } from "../utils/constants";
import { resolveUserPreferences, UserPreferences, UserPreferencesResponse } from "../utils/user-preferences";

const mockGet = jest.fn<Promise<any>, any[]>();
const mockPost = jest.fn<Promise<any>, any[]>();
const mockAxios = { get: mockGet, post: mockPost };
jest.mock("../base/AppBase", () => ({ useAxiosBaseInstance: () => mockAxios }));
const mockChangeAppState = jest.fn();
jest.mock("../base/ConfigProviderApp", () => ({
    changeAppState: (...args: any[]) => mockChangeAppState(...args),
    getAppState: () => ({ compactMode: false }),
}));
jest.mock("../base/AppInit", () => ({
    isSupportDarkMode: (theme: string) => ["default", "antd"].includes(theme),
    isDarkModeByRes: () => require("../utils/constants").getRes().admin_darkMode,
    getColorPrimaryByRes: () => require("../utils/constants").getRes().admin_color_primary,
}));

describe("personal preferences", () => {
    const previousEnv = process.env;
    let root: Root;
    let container: HTMLDivElement;
    let navigate: NavigateFunction;
    const updateCache = jest.fn();
    const Location = () => {
        navigate = useNavigate();
        const location = useLocation();
        return <output>{location.pathname + location.search + location.hash}</output>;
    };
    const defaults: UserPreferences = {
        language: "zh_CN",
        appearance: { theme: "default", darkMode: true, compactMode: false, colorPrimary: "#1677ff" },
        articlePageSize: 20,
        editor: {
            autoSaveInterval: 5,
            linkPreviewEnabled: true,
            publishCheckEnabled: true,
            autoDigestLength: 200,
            coverAspectRatio: "16:9",
        },
        session: { timeoutMinutes: 1440 },
        articleList: { sort: "id,DESC", status: "", columns: ["typeName", "click", "lastUpdateDate"] },
        assistant: { knowledgeScope: "own_public" },
    };
    const response = {
        overrides: { appearance: { darkMode: false, colorPrimary: "#123456" } },
        defaults,
        effective: resolveUserPreferences(defaults, { appearance: { darkMode: false, colorPrimary: "#123456" } }),
    };

    beforeEach(() => {
        process.env = { ...previousEnv, NODE_ENV: "production" };
        jest.spyOn(Grid, "useBreakpoint").mockReturnValue({ md: true });
        (globalThis as any).MessageChannel = class {
            port1 = { onmessage: () => undefined };
            port2 = { postMessage: () => Promise.resolve().then(() => this.port1.onmessage()) };
        };
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
        global.ResizeObserver = class {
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
        window.matchMedia = (() => ({
            matches: false,
            addListener: () => undefined,
            removeListener: () => undefined,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
            dispatchEvent: () => false,
        })) as any;
        const computedStyle = window.getComputedStyle;
        jest.spyOn(window, "getComputedStyle").mockImplementation((element) => computedStyle(element));
        window.__SS_DATA__ = {
            key: "preferences-test",
            pageBuildId: "test",
            systemNotification: "",
            user: {
                userId: 1,
                userName: "owner",
                key: "preferences-test",
                header: "",
                language: response.effective.language,
                appearance: response.effective.appearance,
            },
            resourceInfo: { lang: "zh_CN" },
        };
        localStorage.clear();
        addToCache("/user", getSsDate().user);
        mockGet.mockReset().mockImplementation(async (url: string) => ({
            data: {
                error: 0,
                data: url.startsWith("/api/admin/user/info")
                    ? { ...getSsDate().user, userName: "fresh-owner" }
                    : response,
            },
        }));
        mockPost.mockReset();
        mockChangeAppState.mockClear();
        updateCache.mockClear();
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });
    afterEach(() => {
        process.env = previousEnv;
        act(() => root.unmount());
        container.remove();
        jest.restoreAllMocks();
        delete (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
        delete (globalThis as any).MessageChannel;
    });
    const PreferencePages = ({
        data,
        offline,
        offlineData,
    }: {
        data: UserPreferencesResponse;
        offline: boolean;
        offlineData: boolean;
    }) => (
        <Routes>
            {USER_PREFERENCE_PAGES.flatMap((page) =>
                ["", ".html"].map((suffix) => (
                    <Route
                        key={page + suffix}
                        path={USER_ROUTES[page] + suffix}
                        element={
                            <UserSettingsLayout activeKey={page}>
                                <UserPreferencesForm
                                    key={page}
                                    activePage={page}
                                    data={data}
                                    offline={offline}
                                    offlineData={offlineData}
                                    updateCache={updateCache}
                                />
                            </UserSettingsLayout>
                        }
                    />
                ))
            )}
        </Routes>
    );
    const render = async (
        offline = false,
        entry = USER_ROUTES.appearance as string,
        data: UserPreferencesResponse = response,
        offlineData = false
    ) => {
        await act(async () =>
            root.render(
                <MemoryRouter initialEntries={[entry]}>
                    <Location />
                    <PreferencePages data={data} offline={offline} offlineData={offlineData} />
                </MemoryRouter>
            )
        );
    };
    const button = (text: string) =>
        Array.from(container.querySelectorAll("button")).find((item) => item.textContent === text)!;

    const toggle = (id: string) => act(() => container.querySelector<HTMLButtonElement>(`#${id}`)!.click());
    const submit = async () => {
        await act(async () => Simulate.submit(container.querySelector("form")!));
    };

    it("blocks editing, preview resets and saving until page data is ready", async () => {
        await render(false, USER_ROUTES.appearance, response, true);
        expect(container.querySelector<HTMLButtonElement>("#appearance_compactMode")!.disabled).toBe(true);
        expect(button(getRes().common.saveChanges).disabled).toBe(true);
        expect(button(getRes().user.preferences.reset).disabled).toBe(true);
        await submit();
        expect(mockPost).not.toHaveBeenCalled();

        await render();
        expect(container.querySelector<HTMLButtonElement>("#appearance_compactMode")!.disabled).toBe(false);
        expect(button(getRes().user.preferences.reset).disabled).toBe(false);
    });

    it.each(["", ".html"])(
        "opens independent preference pages and restores saved values after leaving (%s)",
        async (suffix) => {
            window.__SS_DATA__!.resourceInfo = { lang: "zh_CN", staticPage: suffix === ".html" };
            const url = (page: keyof typeof USER_ROUTES) => USER_ROUTES[page] + suffix + "?v=test";
            await render(false, url("writing"));
            const selected = () => container.querySelector('nav a[aria-current="page"]')?.textContent;
            const item = (title: string) =>
                Array.from(container.querySelectorAll<HTMLElement>("nav a")).find(
                    (link) => link.textContent === title
                )!;
            expect(selected()).toBe(getRes().user.preferences.writingTitle);
            expect(container.querySelector("#articlePageSize")).not.toBeNull();
            expect(container.querySelector("#appearance_compactMode")).toBeNull();
            expect(container.querySelector('[role="tablist"]')).toBeNull();
            await act(async () => item(getRes().user.preferences.appearanceTitle).click());
            toggle("appearance_compactMode");
            const confirm = jest.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
            await act(async () => item(getRes().user.preferences.assistantTitle).click());
            expect(confirm).toHaveBeenCalledWith(getRes().common.discardSettings);
            expect(selected()).toBe(getRes().user.preferences.appearanceTitle);
            expect(getRes().admin_compactMode).toBe(true);
            await act(async () => item(getRes().user.preferences.assistantTitle).click());
            expect(container.querySelector("output")?.textContent).toBe(url("assistant"));
            expect(container.querySelector("#assistant_knowledgeScope")).not.toBeNull();
            expect(container.querySelector("#appearance_compactMode")).toBeNull();
            expect(getRes().admin_compactMode).toBe(false);
            await act(async () => navigate(-1));
            expect(selected()).toBe(getRes().user.preferences.appearanceTitle);
            expect(container.querySelector("#appearance_compactMode")?.getAttribute("aria-checked")).toBe("false");
            await act(async () => navigate(1));
            expect(selected()).toBe(getRes().user.preferences.assistantTitle);
            expect(mockPost).not.toHaveBeenCalled();
        }
    );

    it("returns to a clean form when an inherited preference is toggled back", async () => {
        await render();
        toggle("appearance_compactMode");
        expect(button(getRes().common.saveChanges).disabled).toBe(false);
        toggle("appearance_compactMode");
        expect(button(getRes().common.saveChanges).disabled).toBe(true);
        expect(container.textContent).not.toContain(getRes().common.undoChanges);
    });

    it("shows effective values and previews edits without pinning untouched defaults", async () => {
        await render();
        expect(container.querySelector("#assistant_knowledgeScope")).toBeNull();
        expect(container.querySelector("#appearance_darkMode")?.getAttribute("aria-checked")).toBe("false");
        toggle("appearance_compactMode");
        expect(mockChangeAppState).toHaveBeenLastCalledWith(
            expect.objectContaining({ compactMode: true, dark: false, colorPrimary: "#123456" })
        );
        expect(getRes().admin_compactMode).toBe(true);
        expect(mockPost).not.toHaveBeenCalled();
        expect(getCacheByKey("/user").appearance.compactMode).toBe(false);
        mockPost.mockResolvedValue({ data: { error: 9012, message: "Invalid" } });
        await submit();
        expect(mockPost).toHaveBeenCalledWith("/api/admin/user/updatePreferences?section=appearance", {
            appearance: { darkMode: false, colorPrimary: "#123456", compactMode: true },
        });
        expect(container.querySelector("#appearance_compactMode")?.getAttribute("aria-checked")).toBe("true");
        expect(mockGet).not.toHaveBeenCalled();
        act(() => root.render(null));
        expect(getRes().admin_compactMode).toBe(false);
    });

    it("accepts refreshed page data but preserves unsaved edits until undo", async () => {
        await render();
        const refreshed = {
            overrides: {},
            defaults: { ...defaults, appearance: { ...defaults.appearance, colorPrimary: "#654321" } },
            effective: {},
        } as UserPreferencesResponse;
        refreshed.effective = resolveUserPreferences(refreshed.defaults, refreshed.overrides);
        await render(false, USER_ROUTES.appearance, refreshed);
        expect(container.querySelector("#appearance_darkMode")?.getAttribute("aria-checked")).toBe("true");
        toggle("appearance_compactMode");
        await render(false, USER_ROUTES.appearance, response);
        expect(container.querySelector("#appearance_compactMode")?.getAttribute("aria-checked")).toBe("true");
        expect(mockGet).not.toHaveBeenCalled();
        act(() => button(getRes().common.undoChanges).click());
        expect(container.querySelector("#appearance_compactMode")?.getAttribute("aria-checked")).toBe("false");
        expect(container.querySelector("#appearance_darkMode")?.getAttribute("aria-checked")).toBe("false");
    });

    it("previews reset, persists only on save, and uses the saved result for later undo", async () => {
        await render();
        act(() => button(getRes().user.preferences.reset).click());
        expect(getRes().admin_darkMode).toBe(true);
        expect(getRes().admin_color_primary).toBe("#1677ff");
        expect(mockPost).not.toHaveBeenCalled();
        mockPost.mockResolvedValue({ data: { error: 0, data: { overrides: {}, defaults, effective: defaults } } });
        await submit();
        expect(mockPost).toHaveBeenCalledWith("/api/admin/user/updatePreferences?section=appearance", {});
        expect(getCacheByKey("/user")).toMatchObject({ language: defaults.language, appearance: defaults.appearance });
        expect(getSsDate().user?.appearance).toEqual(defaults.appearance);
        expect(getSsDate().user?.userName).toBe("fresh-owner");
        expect(mockGet).toHaveBeenCalledWith(expect.stringMatching(/^\/api\/admin\/user\/info\?/));
        expect(updateCache).toHaveBeenCalledWith(
            { overrides: {}, defaults, effective: defaults },
            USER_ROUTES.appearance
        );
        toggle("appearance_darkMode");
        expect(getRes().admin_darkMode).toBe(false);
        expect(getCacheByKey("/user").appearance.darkMode).toBe(true);
        act(() => button(getRes().common.undoChanges).click());
        expect(getRes().admin_darkMode).toBe(true);
        expect(button(getRes().common.saveChanges).disabled).toBe(true);
    });

    it("resets only writing preferences and preserves refreshed values from other pages", async () => {
        const overrides: UserPreferences = {
            ...response.overrides,
            articlePageSize: 50,
            editor: { autoSaveInterval: 10 },
            assistant: { knowledgeScope: "off" },
        };
        const data = { overrides, defaults, effective: resolveUserPreferences(defaults, overrides) };
        await render(false, USER_ROUTES.writing, data);
        act(() => button(getRes().user.preferences.reset).click());
        const latestOverrides: UserPreferences = {
            ...overrides,
            appearance: { darkMode: true },
            assistant: { knowledgeScope: "own_all" },
        };
        await render(false, USER_ROUTES.writing, {
            overrides: latestOverrides,
            defaults,
            effective: resolveUserPreferences(defaults, latestOverrides),
        });
        mockPost.mockResolvedValue({ data: { error: 9012, message: "Invalid" } });
        await submit();
        expect(mockPost).toHaveBeenCalledWith("/api/admin/user/updatePreferences?section=writing", {
            appearance: { darkMode: true },
            assistant: { knowledgeScope: "own_all" },
        });
        expect(container.querySelector("#appearance_darkMode")).toBeNull();
        expect(container.querySelector("#assistant_knowledgeScope")).toBeNull();
    });

    it("previews language immediately and rolls back on leaving", async () => {
        await render();
        await act(async () => {
            Simulate.mouseDown(container.querySelector("#language")!);
        });
        await act(async () => {
            Array.from(document.querySelectorAll<HTMLElement>(".ant-select-item-option"))
                .find((item) => item.getAttribute("title") === getRes().websiteAdmin.language.english)!
                .click();
        });
        expect(document.documentElement.lang).toBe("en");
        expect(mockChangeAppState).toHaveBeenLastCalledWith(expect.objectContaining({ lang: "en_US" }));
        expect(container.textContent).toContain("Appearance");
        act(() => root.render(null));
        expect(document.documentElement.lang).toBe("zh");
    });

    it("uses one knowledge scope selector and saves it without exposing permission toggles", async () => {
        await render(false, USER_ROUTES.assistant);
        expect(container.querySelector("#assistant_allArticles")).toBeNull();
        await act(async () => Simulate.mouseDown(container.querySelector("#assistant_knowledgeScope")!));
        expect(document.body.textContent).not.toContain(getRes().user.preferences.scopeAccessibleAll);
        await act(async () => {
            Array.from(document.querySelectorAll<HTMLElement>(".ant-select-item-option"))
                .find((item) => item.getAttribute("title") === getRes().user.preferences.scopeOwnAll)!
                .click();
        });
        mockPost.mockResolvedValue({ data: { error: 9012, message: "Invalid" } });
        await submit();
        expect(mockPost).toHaveBeenCalledWith("/api/admin/user/updatePreferences?section=assistant", {
            appearance: response.overrides.appearance,
            assistant: { knowledgeScope: "own_all" },
        });
    });

    it("edits writing switches without copying inherited fields and keeps the session partition", async () => {
        const overrides: UserPreferences = { session: { timeoutMinutes: 60 } };
        await render(false, USER_ROUTES.writing, {
            overrides,
            defaults,
            effective: resolveUserPreferences(defaults, overrides),
        });
        toggle("editor_linkPreviewEnabled");
        mockPost.mockResolvedValue({ data: { error: 9012, message: "Invalid" } });
        await submit();
        expect(mockPost).toHaveBeenCalledWith("/api/admin/user/updatePreferences?section=writing", {
            session: { timeoutMinutes: 60 },
            editor: { linkPreviewEnabled: false },
        });
        expect(container.querySelector("#editor_linkPreviewEnabled")?.getAttribute("aria-checked")).toBe("false");
    });

    it("resets only session settings and displays the inherited duration", async () => {
        const overrides: UserPreferences = { session: { timeoutMinutes: 60 }, editor: { autoDigestLength: 0 } };
        await render(false, USER_ROUTES.session, {
            overrides,
            defaults,
            effective: resolveUserPreferences(defaults, overrides),
        });
        expect(container.textContent?.split(getRes().user.preferences.sessionHelp)).toHaveLength(2);
        expect((container.querySelector("#session_timeoutMinutes") as HTMLInputElement).value).toBe("60");
        act(() => button(getRes().user.preferences.reset).click());
        expect((container.querySelector("#session_timeoutMinutes") as HTMLInputElement).value).toBe("1440");
        mockPost.mockResolvedValue({ data: { error: 9012, message: "Invalid" } });
        await submit();
        expect(mockPost).toHaveBeenCalledWith("/api/admin/user/updatePreferences?section=session", {
            editor: { autoDigestLength: 0 },
        });
        expect(container.querySelector("#editor_autoDigestLength")).toBeNull();
    });

    it("displays the HTTP error explanation returned by the server", async () => {
        await render();
        mockPost.mockRejectedValue({
            response: { data: { error: 9012, message: "Server: preferences could not be persisted" } },
        });
        await submit();
        expect(document.body.textContent).toContain("Server: preferences could not be persisted");
    });

    it("supports English and prevents offline writes", async () => {
        window.__SS_DATA__!.resourceInfo = { lang: "en_US" };
        await render(true);
        expect(container.textContent).toContain("Connect to view and edit preferences");
        expect(container.textContent).toContain(getRes().user.preferences.offline);
        expect(mockGet).not.toHaveBeenCalled();
        expect(container.querySelector("form")).toBeNull();
    });
});

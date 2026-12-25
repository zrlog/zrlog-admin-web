import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { expect, it, jest } from "@jest/globals";
import type { AxiosInstance } from "axios";
import { BoardCard } from "./RecentContent";
import PluginSurfacePanels from "./PluginSurfacePanels";

jest.mock("antd-style", () => ({ useTheme: () => ({}) }));
jest.mock("./DashboardCardAction", () => () => null);
jest.mock("@zrlog/ui/feedback", () => ({
    useUiApp: () => ({ message: { warning: () => undefined } }),
}));
jest.mock("../../utils/constants", () => ({
    getRealRouteUrl: (value: string) => value,
    getBackendServerUrl: () => "https://example.test/",
    getRes: () => require("../../i18n/admin").getAdminI18n("en_US"),
}));
jest.mock("../../common/plugin-surface", () => ({
    InteractiveSurfaceView: ({ initialSurface }: { initialSurface: { title: string } }) => <h1>{initialSurface.title}</h1>,
}));
jest.mock("../../common/PluginFrame", () => ({
    __esModule: true,
    default: ({ title, src, height }: { title: string; src: string; height: number }) => (
        <iframe title={title} src={src} height={height} />
    ),
}));

it("renders built-in and both plugin panel types in the same dashboard card frame", () => {
    const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
    environment.IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
        act(() => root.render(
            <MemoryRouter future={{ v7_relativeSplatPath: true, v7_startTransition: true }}>
                <BoardCard title="Quick actions">Write an article</BoardCard>
                <PluginSurfacePanels axiosInstance={{} as AxiosInstance} panels={[
                    { id: "surface", type: "surface", sort: 1, surfaceUrl: "/surface", actionUrl: "/action",
                        title: "Fallback title", surfaceLoaded: true, data: { title: "Site check" } },
                    { id: "view", type: "view", sort: 2, title: "Plugin view", pluginName: "fixture",
                        viewUrl: "index", height: 240 },
                    { id: "hidden", type: "view", title: "Hidden", enabled: false },
                ]}/>
            </MemoryRouter>
        ));
        const cards = Array.from(container.querySelectorAll("section.board-card"));
        expect(cards).toHaveLength(3);
        expect(cards[0].querySelector("h2")?.textContent).toBe("Quick actions");
        expect(cards[1].querySelector("h1")?.textContent).toBe("Site check");
        expect(cards[1].querySelector(".board-heading")).toBeNull();
        expect(cards[2].querySelector("h2")?.textContent).toBe("Plugin view");
        const frame = cards[2].querySelector("iframe");
        expect(frame?.getAttribute("src")).toBe("https://example.test/admin/plugins/fixture/index");
        expect(frame?.getAttribute("height")).toBe("240");
        expect(cards[2].classList.contains("board-card-flush")).toBe(true);
        expect(container.textContent).not.toContain("Hidden");
    } finally {
        act(() => root.unmount());
        container.remove();
        environment.IS_REACT_ACT_ENVIRONMENT = false;
    }
});

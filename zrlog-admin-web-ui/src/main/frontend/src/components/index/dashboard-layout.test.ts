import { describe, expect, it, jest } from "@jest/globals";
import { fallbackConfig, normalizeConfig } from "./dashboard-layout";
import { generateCompleteData } from "./ActivityGraph";

jest.mock("antd", () => ({}));
jest.mock("./RecentContent", () => ({}));
jest.mock("../../utils/constants", () => ({}));

describe("dashboard preferences", () => {
    it("keeps plugin endpoints and card visibility but strips response content", () => {
        const result = normalizeConfig({
            cards: [
                { kind: "card", id: "recentComments", enabled: false, sort: 8, data: [{ excerpt: "private" }] },
                {
                    kind: "plugin",
                    id: "notes",
                    sort: 4,
                    surfaceUrl: "/admin/plugins/notes/surface",
                    actionUrl: "/admin/plugins/notes/action",
                    data: { title: "live data" },
                    error: "network",
                },
                { kind: "card", id: "welcome", enabled: false, sort: 1 },
                { kind: "card", id: "pluginPanels", enabled: true },
            ],
            autoRefreshEnabled: true,
            autoRefreshIntervalSeconds: 1,
        });
        expect(result.cards).toEqual([
            { kind: "card", id: "welcome", sort: 0, enabled: true },
            {
                kind: "plugin",
                id: "notes",
                sort: 10,
                surfaceUrl: "/admin/plugins/notes/surface",
                actionUrl: "/admin/plugins/notes/action",
            },
            { kind: "card", id: "recentComments", sort: 20, enabled: false },
        ]);
        expect(result.autoRefreshIntervalSeconds).toBe(10);
        expect(result.autoRefreshEnabled).toBe(true);
    });

    it("does not invent restricted content without an authorized dashboard response", () => {
        expect(fallbackConfig.cards.map((card) => card.id)).toEqual(["welcome", "localDraft", "quickAction"]);
    });
});

describe("writing activity", () => {
    it("ends on the server's date even when there are no posts today", () => {
        const days = generateCompleteData([
            { date: "2025-01-01", count: 0 },
            { date: "2024-12-31", count: 2 },
        ]);
        expect(days.slice(-2)).toEqual([
            { date: "2024-12-31", count: 2 },
            { date: "2025-01-01", count: 0 },
        ]);
    });

    it("keeps local calendar dates through leap day and fills missing dates", () => {
        const days = generateCompleteData([{ date: "2024-02-29", count: 3 }], new Date(2024, 2, 1, 0, 1));
        expect(days.slice(-3)).toEqual([
            { date: "2024-02-28", count: 0 },
            { date: "2024-02-29", count: 3 },
            { date: "2024-03-01", count: 0 },
        ]);
    });
});

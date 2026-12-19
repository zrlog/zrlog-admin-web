import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { useWelcomeTime } from "./use-welcome-time";

const actEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };

function WelcomeClock() {
    const { date, period, scene } = useWelcomeTime();
    return (
        <span>
            {date.getDate()} {period} {scene}
        </span>
    );
}

describe("welcome clock", () => {
    let container: HTMLDivElement;
    let root: Root;
    let visible: boolean;

    beforeEach(() => {
        actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
        jest.useFakeTimers();
        visible = true;
        jest.spyOn(document, "visibilityState", "get").mockImplementation(() => (visible ? "visible" : "hidden"));
        container = document.createElement("div");
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        jest.useRealTimers();
        jest.restoreAllMocks();
        actEnvironment.IS_REACT_ACT_ENVIRONMENT = false;
    });

    it.each([
        [6, "19 evening night", "19 morning dawn"],
        [8, "19 morning dawn", "19 morning morning"],
        [12, "19 morning morning", "19 afternoon afternoon"],
        [16, "19 afternoon afternoon", "19 afternoon sunset"],
        [18, "19 afternoon sunset", "19 evening dusk"],
        [20, "19 evening dusk", "19 evening night"],
        [24, "19 evening night", "20 evening night"],
    ] as const)("updates at local hour %i", (hour, before, after) => {
        jest.setSystemTime(new Date(2026, 11, 19, hour, 0, 0, -1));
        act(() => root.render(<WelcomeClock />));
        expect(container.textContent).toBe(before);
        act(() => jest.advanceTimersByTime(1));
        expect(container.textContent).toBe(after);
        expect(jest.getTimerCount()).toBe(1);
    });

    it("pauses while hidden and reschedules on return", () => {
        jest.setSystemTime(new Date(2026, 11, 19, 15));
        act(() => root.render(<WelcomeClock />));
        expect(container.textContent).toBe("19 afternoon afternoon");
        visible = false;
        act(() => {
            document.dispatchEvent(new Event("visibilitychange"));
        });
        expect(jest.getTimerCount()).toBe(0);
        jest.setSystemTime(new Date(2026, 11, 20, 3));
        visible = true;
        act(() => {
            document.dispatchEvent(new Event("visibilitychange"));
        });
        expect(container.textContent).toBe("20 evening night");
        act(() => jest.advanceTimersByTime(3 * 60 * 60 * 1000));
        expect(container.textContent).toBe("20 morning dawn");
        expect(jest.getTimerCount()).toBe(1);
    });
});

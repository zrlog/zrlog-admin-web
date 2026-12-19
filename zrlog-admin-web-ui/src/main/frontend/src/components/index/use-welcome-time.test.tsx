import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { useWelcomeTime } from "./use-welcome-time";

const actEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };

function WelcomeClock() {
    const { date, period } = useWelcomeTime();
    return (
        <span>
            {date.getDate()} {period}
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

    it("changes the greeting and calendar day at local six-hour boundaries", () => {
        jest.setSystemTime(new Date(2026, 11, 19, 5, 59, 59));
        act(() => root.render(<WelcomeClock />));
        expect(container.textContent).toBe("19 evening");
        act(() => jest.advanceTimersByTime(1000));
        expect(container.textContent).toBe("19 morning");
        for (const expected of ["19 afternoon", "19 evening", "20 evening"]) {
            act(() => jest.advanceTimersByTime(6 * 60 * 60 * 1000));
            expect(container.textContent).toBe(expected);
        }
    });

    it("pauses while hidden and reschedules on return", () => {
        jest.setSystemTime(new Date(2026, 11, 19, 15));
        act(() => root.render(<WelcomeClock />));
        expect(container.textContent).toBe("19 afternoon");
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
        expect(container.textContent).toBe("20 evening");
        act(() => jest.advanceTimersByTime(3 * 60 * 60 * 1000));
        expect(container.textContent).toBe("20 morning");
        expect(jest.getTimerCount()).toBe(1);
    });
});

import { useEffect, useState } from "react";

const periods = ["evening", "morning", "afternoon", "evening"] as const;

function localPeriodStart() {
    const now = new Date();
    return now.setHours(Math.floor(now.getHours() / 6) * 6, 0, 0, 0);
}

export function useWelcomeTime() {
    const [start, setStart] = useState(localPeriodStart);
    useEffect(() => {
        let timer: number | undefined;
        const sync = () => {
            window.clearTimeout(timer);
            if (document.visibilityState === "hidden") return;
            const current = localPeriodStart();
            setStart(current);
            // Schedule the next local boundary, even across a daylight saving time change.
            const next = new Date(current);
            next.setHours(next.getHours() + 6);
            timer = window.setTimeout(sync, next.getTime() - Date.now());
        };
        sync();
        document.addEventListener("visibilitychange", sync);
        window.addEventListener("pageshow", sync);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener("visibilitychange", sync);
            window.removeEventListener("pageshow", sync);
        };
    }, []);
    const date = new Date(start);
    return { date, period: periods[Math.floor(date.getHours() / 6)] };
}

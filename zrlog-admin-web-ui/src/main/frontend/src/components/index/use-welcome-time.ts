import { useEffect, useState } from "react";

const schedule = [
    { until: 6, period: "evening", scene: "night" },
    { until: 8, period: "morning", scene: "dawn" },
    { until: 12, period: "morning", scene: "morning" },
    { until: 16, period: "afternoon", scene: "afternoon" },
    { until: 18, period: "afternoon", scene: "sunset" },
    { until: 20, period: "evening", scene: "dusk" },
    { until: 24, period: "evening", scene: "night" },
] as const;

function localTime() {
    const date = new Date();
    const { until, period, scene } = schedule.find(({ until }) => date.getHours() < until)!;
    const next = new Date(date).setHours(until, 0, 0, 0);
    return { date, period, scene, next };
}

export function useWelcomeTime() {
    const [time, setTime] = useState(localTime);
    useEffect(() => {
        let timer: number | undefined;
        const sync = () => {
            window.clearTimeout(timer);
            if (document.visibilityState === "hidden") return;
            const current = localTime();
            setTime((previous) => (previous.next === current.next ? previous : current));
            timer = window.setTimeout(sync, current.next - Date.now());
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
    const { date, period, scene } = time;
    return { date, period, scene };
}

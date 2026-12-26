import { useState } from "react";
import { Select } from "antd";
import { getRes } from "../../utils/constants";
import { BoardCard } from "./RecentContent";

export interface ActivityDay {
    date: string;
    count: number;
}
const key = (date: Date) =>
    [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join(
        "-"
    );
// Treat the server's calendar day as a date, without shifting it to the browser's time zone.
const calendarDate = (day?: string) => (day ? new Date(day + "T12:00:00") : new Date());

export const generateCompleteData = (
    partialData: ActivityDay[],
    today = calendarDate(partialData[0]?.date)
): ActivityDay[] => {
    const start = new Date(today.getFullYear() - 1, today.getMonth(), 1);
    const counts = new Map(partialData.map((d) => [d.date, d.count]));
    const days: ActivityDay[] = [];
    for (const date = start; date <= today; date.setDate(date.getDate() + 1)) {
        const day = key(date);
        days.push({ date: day, count: counts.get(day) || 0 });
    }
    return days;
};
export default function ActivityGraph({ data }: { data: ActivityDay[] }) {
    const [months, setMonths] = useState(12);
    const r = getRes().index,
        g = r.activityGraph;
    const today = calendarDate(data[data.length - 1]?.date),
        start = new Date(today.getFullYear(), today.getMonth() - months + 1, 1);
    const days = data.filter((d) => d.date >= key(start));
    const offset = (start.getDay() + 6) % 7,
        weeks = Math.ceil((days.length + offset) / 7);
    const labels = Object.values(g.month);
    const total = days.reduce((n, d) => n + d.count, 0);
    const action = (
        <Select
            variant="borderless"
            size="small"
            aria-label={r.activity}
            value={months}
            onChange={setMonths}
            options={[12, 6, 3].map((n) => ({ value: n, label: r.board.months.replace("{months}", String(n)) }))}
        />
    );
    return (
        <BoardCard title={r.activity} action={action}>
            <div className="board-calendar">
                <div className="board-months">
                    {Array.from({ length: months }, (_, i) => (
                        <span key={i}>{labels[(start.getMonth() + i) % 12]}</span>
                    ))}
                </div>
                <div className="board-weekdays">
                    <span>{g.weekday.mon}</span>
                    <span>{g.weekday.wed}</span>
                    <span>{g.weekday.fri}</span>
                </div>
                <div className="board-days" style={{ gridTemplateColumns: "repeat(" + weeks + ",minmax(0,1fr))" }}>
                    {days.map(({ count, date }, i) => (
                        <i
                            key={date}
                            title={date + " · " + count}
                            style={{ gridColumn: Math.floor((i + offset) / 7) + 1, gridRow: ((i + offset) % 7) + 1 }}
                            data-count={count >= 8 ? 4 : count >= 4 ? 3 : count >= 2 ? 2 : count}
                        />
                    ))}
                </div>
            </div>
            <div className="board-legend">
                <small>
                    {r.board.active
                        .replace("{days}", String(days.filter((d) => d.count > 0).length))
                        .replace("{count}", String(total))}
                </small>
                <small>
                    {r.board.less}
                    {[0, 1, 2, 3, 4].map((n) => (
                        <i key={n} data-count={n} />
                    ))}
                    {r.board.more}
                </small>
            </div>
        </BoardCard>
    );
}

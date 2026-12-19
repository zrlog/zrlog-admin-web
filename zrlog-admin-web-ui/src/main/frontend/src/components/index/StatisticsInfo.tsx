import { Link } from "react-router-dom";
import { useId } from "react";
import { getRealRouteUrl, getRes } from "../../utils/constants";
import { StatisticsInfoState } from "../../type";
import { useTheme } from "antd-style";
import EyeIcon from "@zrlog/ui/icons/eye";
import CommentIcon from "@zrlog/ui/icons/comment";
import FileTextIcon from "@zrlog/ui/icons/file-text";
import MessageIcon from "@zrlog/ui/icons/message";
import { BoardCard } from "./RecentContent";
import DashboardCardAction from "./DashboardCardAction";
import { hasAction } from "../../utils/account-access";

function Spark({ points, color, description }: { points?: number[]; color: string; description: string }) {
    const id = useId().replace(/:/g, "");
    if (!points || points.length < 2 || !points.some((n) => n > 0)) return null;
    const max = Math.max(...points);
    const step = 112 / (points.length - 1);
    const y = (i: number) => 34 - (31 * points[i]) / max;
    const line = points
        .map((_, i) =>
            i ? "C" + [(i - 0.5) * step, y(i - 1), (i - 0.5) * step, y(i), i * step, y(i)].join(" ") : "M0 " + y(0)
        )
        .join(" ");
    return (
        <svg role="img" aria-label={description} className="board-trend" viewBox="-2 0 116 42">
            <title>{description}</title>
            <defs>
                <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                    <stop stopColor={color} stopOpacity=".18" />
                    <stop offset="1" stopColor={color} stopOpacity="0" />
                </linearGradient>
            </defs>
            <path d={line + " V42 H0Z"} fill={"url(#" + id + ")"} />
            <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />
        </svg>
    );
}

export const SystemInfo = ({ storage, version }: { storage?: Partial<StatisticsInfoState>; version?: string }) => {
    const res = getRes().index;
    return (
        <BoardCard
            title={res.dashboardConfig.cardName.systemInfo}
            action={<DashboardCardAction to={getRealRouteUrl("/system")}>{res.welcome.viewSystem}</DashboardCardAction>}
        >
            <dl className="board-system">
                {[
                    [res.welcome.currentVersion, version],
                    [res.storage.disk, storage?.usedDiskSpace],
                    [res.storage.cache, storage?.usedCacheSpace],
                ].map(([k, v]) => (
                    <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v ?? "—"}</dd>
                    </div>
                ))}
            </dl>
        </BoardCard>
    );
};

const StatisticsInfo = ({ data, articles }: { data: StatisticsInfoState; articles?: number[] }) => {
    const res = getRes(),
        t = useTheme(),
        labels = res.index.statisticsCard,
        b = res.index.board;
    const published = data.publishedCount || 0;
    const items = [
        {
            title: labels.totalArticleView,
            value: data.clickCount,
            icon: EyeIcon,
            color: t.colorPrimary,
            description: b.views,
            link: "/article",
        },
        {
            title: labels.totalArticle,
            value: data.articleCount,
            icon: FileTextIcon,
            color: t.colorSuccess,
            description:
                res.article.status.published +
                " " +
                published +
                " · " +
                res.article.status.private +
                " " +
                (data.privateCount || 0) +
                " · " +
                res.article.status.draft +
                " " +
                (data.draftCount || 0),
            link: "/article",
            points: articles,
            trend: b.releases,
        },
        {
            title: labels.totalComment,
            value: data.commCount,
            icon: CommentIcon,
            color: t.colorWarning,
            description: data.dailyComments
                ? b.lastDays.replace("{count}", String(data.dailyComments.reduce((n, v) => n + v, 0)))
                : undefined,
            link: "/comment",
            points: data.dailyComments,
            trend: b.daily,
        },
        {
            title: labels.todayComment,
            value: data.toDayCommCount,
            icon: MessageIcon,
            color: t.colorInfo,
            description: b.today,
            link: "/comment",
            points: data.hourlyComments,
            trend: b.today,
        },
    ];
    return (
        <section className="board-stats" aria-label={res.index.statistics}>
            {items.map(({ title, value, icon: Icon, color, description, link, points, trend }) => {
                const body = (
                    <>
                        <span>
                            <Icon style={{ color, fontSize: 18 }} />
                            {title}
                        </span>
                        <strong>{value == null || value < 0 ? "—" : value.toLocaleString()}</strong>
                        <small>{description}</small>
                        {trend && <Spark points={points} color={color} description={trend} />}
                    </>
                );
                return hasAction(link === "/comment" ? "comment.manage" : "article.read") ? (
                    <Link className="board-stat" key={title} to={getRealRouteUrl(link)}>
                        {body}
                    </Link>
                ) : (
                    <div key={title} className="board-stat">
                        {body}
                    </div>
                );
            })}
        </section>
    );
};
export default StatisticsInfo;

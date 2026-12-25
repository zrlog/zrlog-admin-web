import { Link } from "react-router-dom";
import { getRealRouteUrl, getRes } from "../../utils/constants";
import DashboardCardAction from "./DashboardCardAction";
import FileTextIcon from "@zrlog/ui/icons/file-text";
import { resolveApplicationServerUrl } from "../../utils/application-server-url";
import { ReactNode, useState } from "react";
import { useTheme } from "antd-style";

export type RecentArticle = {
    id: number;
    title: string;
    updated?: string;
    thumbnail?: string;
    typeName?: string;
    privacy: boolean;
    rubbish: boolean;
};
export type RecentComment = {
    id: number;
    userName?: string;
    posted?: string;
    title?: string;
    excerpt: string;
    readFlag: boolean;
};

export function BoardCard({ title, action, children, flushBody = false, className }: {
    title?: string;
    action?: ReactNode;
    children: ReactNode;
    flushBody?: boolean;
    className?: string;
}) {
    return (
        <section className={["board-card", flushBody && "board-card-flush", className].filter(Boolean).join(" ")}>
            {(title || action) && (
                <div className="board-heading">
                    {title && <h2>{title}</h2>}
                    {action}
                </div>
            )}
            {children}
        </section>
    );
}

function Cover({ path }: { path?: string }) {
    const [failed, setFailed] = useState<string>();
    const src = path?.trim() ? resolveApplicationServerUrl(path, "") : "";
    return (
        <span className="board-cover">
            {src && src !== failed ? (
                <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(src)} />
            ) : (
                <FileTextIcon />
            )}
        </span>
    );
}
function dateLabel(value?: string) {
    if (!value) return null;
    const date = new Date(value.replace(" ", "T"));
    if (Number.isNaN(date.getTime())) return null;
    const lang = getRes().lang === "zh_CN" ? "zh-CN" : "en-US";
    const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
    const formatter = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
    const label =
        minutes >= 0 && minutes < 1440
            ? minutes < 60
                ? formatter.format(-minutes, "minute")
                : formatter.format(-Math.floor(minutes / 60), "hour")
            : date.toLocaleDateString(lang, {
                  month: "short",
                  day: "numeric",
                  year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
              });
    return (
        <time dateTime={date.toISOString()} title={date.toLocaleString(lang)}>
            {label}
        </time>
    );
}
export function RecentArticles({ items }: { items?: RecentArticle[] }) {
    const res = getRes(),
        text = res.index.board;
    return (
        <BoardCard
            title={res.index.dashboardConfig.cardName.recentArticles}
            action={<DashboardCardAction to={getRealRouteUrl("/article")}>{text.all}</DashboardCardAction>}
        >
            {!items?.length ? (
                <p className="board-empty">{items ? text.noArticles : text.unavailable}</p>
            ) : (
                items.map((item) => (
                    <Link className="board-entry" key={item.id} to={getRealRouteUrl("/article-edit?id=" + item.id)}>
                        <Cover path={item.thumbnail} />
                        <span className="board-text">
                            <strong>{item.title || res.index.quickAction.localDraftUntitled}</strong>
                            <small>
                                {item.typeName}
                                {item.typeName && item.updated ? " · " : null}
                                {dateLabel(item.updated)}
                            </small>
                        </span>
                        <span className={"board-state " + (item.rubbish ? "draft" : item.privacy ? "private" : "")}>
                            {item.rubbish
                                ? res.article.status.draft
                                : item.privacy
                                ? res.article.status.private
                                : res.article.status.published}
                        </span>
                    </Link>
                ))
            )}
        </BoardCard>
    );
}
export function RecentComments({ items }: { items?: RecentComment[] }) {
    const res = getRes().index,
        text = res.board,
        theme = useTheme();
    return (
        <BoardCard
            title={res.dashboardConfig.cardName.recentComments}
            action={<DashboardCardAction to={getRealRouteUrl("/comment")}>{text.all}</DashboardCardAction>}
        >
            {!items?.length ? (
                <p className="board-empty">{items ? text.noComments : text.unavailable}</p>
            ) : (
                items.map((item, i) => {
                    const name = item.userName?.trim() || text.guest;
                    return (
                        <Link key={item.id} to={getRealRouteUrl("/comment")} className="board-entry board-comment">
                            <span
                                aria-hidden
                                className="board-avatar"
                                style={{
                                    color: ["var(--board-warn)", "var(--board-good)", "var(--board-primary)"][i % 3],
                                    background: [theme.colorWarningBg, theme.colorSuccessBg, theme.colorPrimaryBg][
                                        i % 3
                                    ],
                                }}
                            >
                                {Array.from(name)[0]}
                            </span>
                            <span className="board-text">
                                <span className="board-byline">
                                    <strong>{name}</strong>
                                    {item.readFlag === false && <i role="img" aria-label={text.unread} />}
                                    {dateLabel(item.posted)}
                                </span>
                                <span className="board-excerpt">{item.excerpt}</span>
                                {item.title && <small>{text.from.replace("{title}", item.title)}</small>}
                            </span>
                        </Link>
                    );
                })
            )}
        </BoardCard>
    );
}

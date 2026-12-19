import { useTheme } from "antd-style";
import { Link } from "react-router-dom";
import { getRealRouteUrl, getRes } from "../../utils/constants";
import { StatisticsInfoState } from "../../type";
import { BoardCard } from "./RecentContent";
import DashboardCardAction from "./DashboardCardAction";
import { hasAction } from "../../utils/account-access";

export default function DataInsights({ data }: { data?: Partial<Pick<StatisticsInfoState, "typeData" | "tagData">> }) {
    const t = useTheme(),
        r = getRes().index;
    const colors = [t.colorPrimary, t.colorSuccess, t.colorWarning, t.colorError, t.colorInfo, t.colorTextSecondary];
    const types = (data?.typeData || [])
        .filter((item) => item.typeamount > 0)
        .sort((a, b) => b.typeamount - a.typeamount);
    const tags = (data?.tagData || [])
        .filter((item) => item.count > 0)
        .sort((a, b) => b.count - a.count)
        .slice(0, 15);
    const total = types.reduce((n, item) => n + Number(item.typeamount), 0);
    let end = 0;
    const slices = types.map((item, i) => {
        const start = end;
        end += (item.typeamount / total) * 100;
        return colors[i % colors.length] + " " + start + "% " + end + "%";
    });
    return (
        <BoardCard
            title={r.insight.label}
            action={
                hasAction("taxonomy.manage") ? (
                    <DashboardCardAction to={getRealRouteUrl("/article-type")}>
                        {getRes().articleType.title}
                    </DashboardCardAction>
                ) : null
            }
        >
            {types.length ? (
                <div className="board-types" aria-label={r.insight.categoryDistribution}>
                    <div className="board-donut" style={{ background: "conic-gradient(" + slices.join(",") + ")" }}>
                        <div>
                            <strong>{total}</strong>
                            {r.board.byType}
                        </div>
                    </div>
                    <div className="board-categories">
                        {types.map((item, i) => (
                            <Link
                                key={item.alias}
                                to={getRealRouteUrl("/article?types=" + encodeURIComponent(item.alias))}
                            >
                                <i style={{ background: colors[i % colors.length] }} />
                                <span>{item.typeName}</span>
                                <b>{item.typeamount}</b>
                                <small>{Math.round((item.typeamount * 100) / total)}%</small>
                            </Link>
                        ))}
                    </div>
                </div>
            ) : (
                <p className="board-empty">{r.insight.empty.category}</p>
            )}
            <div className="board-tags">
                <small>{r.insight.hotTags}</small>
                {tags.length ? (
                    tags.map((tag) => (
                        <span key={tag.text} title={String(tag.count)}>
                            # {tag.text}
                        </span>
                    ))
                ) : (
                    <small>{r.insight.empty.tag}</small>
                )}
            </div>
        </BoardCard>
    );
}

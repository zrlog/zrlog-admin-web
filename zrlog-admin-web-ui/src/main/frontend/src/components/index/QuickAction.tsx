import AppsIcon from "@zrlog/ui/icons/apps";
import DatabaseIcon from "@zrlog/ui/icons/database";
import EditIcon from "@zrlog/ui/icons/edit";
import AddCircleIcon from "@zrlog/ui/icons/add-circle";
import { Badge } from "antd";
import { Link } from "react-router-dom";
import { getRealRouteUrl, getRes } from "../../utils/constants";
import { hasAction } from "../../utils/account-access";
import { BoardCard } from "./RecentContent";

export default function QuickActionCard({ data }: { data?: { draftCount?: number } }) {
    const r = getRes(),
        q = r.index.quickAction;
    const entries = [
        { action: "article.create", to: "/article-edit", icon: AddCircleIcon, label: q.writeArticle },
        {
            action: "article.read",
            to: "/article?status=draft",
            icon: EditIcon,
            label: r.article.status.draft,
            count: data?.draftCount,
        },
        { action: "taxonomy.manage", to: "/article-type", icon: AppsIcon, label: r.articleType.title },
        { action: "plugin.manage", to: "/plugin?page=backup-sql-file/files", icon: DatabaseIcon, label: q.backupFiles },
    ].filter((e) => hasAction(e.action));
    if (!entries.length) return null;
    return (
        <BoardCard title={q.label}>
            <div className="board-quick">
                {entries.map(({ to, icon: Icon, label, count }) => (
                    <Link key={to} to={getRealRouteUrl(to)}>
                        <Badge count={count} size="small">
                            <span className="board-shortcut">
                                <Icon />
                            </span>
                        </Badge>
                        {label}
                    </Link>
                ))}
            </div>
        </BoardCard>
    );
}

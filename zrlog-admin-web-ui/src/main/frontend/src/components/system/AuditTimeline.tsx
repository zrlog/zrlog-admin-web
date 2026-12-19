import IpAddress from "../common/IpAddress";
import Tag from "@zrlog/ui/antd/Tag";
import EditIcon from "@zrlog/ui/icons/edit";
import HistoryIcon from "@zrlog/ui/icons/history";
import LoadingIcon from "@zrlog/ui/icons/loading";
import LoginIcon from "@zrlog/ui/icons/login";
import SettingsIcon from "@zrlog/ui/icons/settings";
import TimeAgo from "@zrlog/editor/dist/editor/TimeAgo";
import type { CSSProperties } from "react";
import "./audit-timeline.css";
import { useTheme } from "antd-style";
import { Link } from "react-router-dom";
import { AdminAuditLogEntry } from "../../type";
import { getRealRouteUrl, getRes } from "../../utils/constants";
import { formatDateTime } from "../../utils/date-time";

export const auditSource = (log: AdminAuditLogEntry, includeIp = true) =>
    log.source === "assistant"
        ? log.sourceLabel
        : [
              includeIp && log.ip,
              log.os,
              log.source === "mcp" ? log.sourceLabel : log.browser,
              log.agentName && `${log.agentName}${log.agentVersion ? ` ${log.agentVersion}` : ""}`,
              log.source === "unknown" ? log.sourceLabel : undefined,
          ]
              .filter(Boolean)
              .join(" · ");

export default function AuditTimeline({
    logs,
    loading,
    fullDate = false,
    emptyText,
}: {
    logs: AdminAuditLogEntry[];
    loading?: boolean;
    fullDate?: boolean;
    emptyText?: string;
}) {
    const theme = useTheme();
    const text = getRes().system.audit;
    const style = {
        "--audit-text": theme.colorText,
        "--audit-secondary": theme.colorTextSecondary,
        "--audit-line": theme.colorSplit,
        "--audit-tint": theme.colorPrimaryBg,
        "--audit-accent": theme.colorPrimary,
    } as CSSProperties;
    if (!logs.length && !loading) {
        return (
            <div className="audit-empty" style={style}>
                {emptyText || text.empty}
            </div>
        );
    }
    return (
        <ol className="audit-list" style={style} aria-busy={!!loading}>
            {logs.map((log, index) => {
                const showIp = log.source !== "assistant" && !!log.ip;
                const source = auditSource(log, false);
                const Icon = actionIcon(log.type);
                const date = formatDateTime(log.timestamp);
                return (
                    <li className="audit-item" key={`${log.timestamp}-${index}`}>
                        <span className="audit-icon" aria-hidden>
                            <Icon />
                        </span>
                        <div className="audit-body">
                            <div className="audit-heading">
                                <strong>{log.action}</strong>
                                <time title={date}>{fullDate ? date : <TimeAgo timestamp={log.timestamp} />}</time>
                            </div>
                            {log.content && <div className="audit-detail">{log.content}</div>}
                            {(showIp || source || log.assistantRunId || log.crawler) && (
                                <div className="audit-source">
                                    {(showIp || source) && (
                                        <span>
                                            {showIp && <IpAddress key={log.ip} value={log.ip} />}
                                            {showIp && source && " · "}
                                            {source}
                                        </span>
                                    )}
                                    {log.assistantRunId && (
                                        <Link
                                            to={getRealRouteUrl(
                                                `/assistant/history?runId=${encodeURIComponent(log.assistantRunId)}`
                                            )}
                                        >
                                            {text.viewExecution}
                                        </Link>
                                    )}
                                    {log.crawler && <Tag color="gold">{text.crawler}</Tag>}
                                </div>
                            )}
                        </div>
                    </li>
                );
            })}
            {loading && (
                <li className="audit-empty">
                    <LoadingIcon />
                </li>
            )}
        </ol>
    );
}

function actionIcon(type: string) {
    switch (type?.toLowerCase()) {
        case "login":
            return LoginIcon;
        case "article":
            return EditIcon;
        case "setting":
            return SettingsIcon;
        default:
            return HistoryIcon;
    }
}

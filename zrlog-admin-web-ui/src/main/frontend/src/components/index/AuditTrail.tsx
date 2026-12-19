import { BoardCard } from "./RecentContent";
import { getRealRouteUrl, getRes } from "../../utils/constants";
import { AdminAuditLogEntry } from "../../type";
import DashboardCardAction from "./DashboardCardAction";
import AuditTimeline from "../system/AuditTimeline";

const AuditTrail = ({ data }: { data?: { auditLogs?: AdminAuditLogEntry[]; loading?: boolean } }) => (
    <BoardCard
        title={getRes().index.audit.label}
        action={
            <DashboardCardAction to={getRealRouteUrl("/system/audit")}>{getRes().index.board.all}</DashboardCardAction>
        }
    >
        <AuditTimeline logs={(data?.auditLogs || []).slice(0, 3)} loading={data?.loading} />
    </BoardCard>
);

export default AuditTrail;

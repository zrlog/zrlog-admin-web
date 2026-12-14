import { useEffect, useRef, useState } from "react";
import { Alert, Button, Space, Typography } from "antd";
import CloseIcon from "@zrlog/ui/icons/close";
import { Link } from "react-router-dom";
import type { AxiosInstance } from "axios";
import { getSsDate } from "../../base/SsData";
import { getRealRouteUrl, getRes } from "../../utils/constants";
import { hasAction } from "../../utils/account-access";
import { forgetPublication, pendingPublications, PendingPublication } from "./pending-publications";
import { checkPendingPublication, followStaticSync, Publication } from "./publication-recovery";

type Props = {
    api: AxiosInstance;
    offline?: boolean;
    articleId?: number;
    pendingId?: string;
    onChecked?: (row: Publication) => void;
};

function Notice({
    api,
    offline,
    pending,
    owner,
    session,
    onChecked,
    dismiss,
}: Props & {
    pending: PendingPublication;
    owner: number;
    session: string;
    dismiss: () => void;
}) {
    const res = getRes().articleEdit.publishStatus;
    const [row, setRow] = useState<Publication>();
    const [busy, setBusy] = useState(false);
    const generation = useRef(0);
    const latest = useRef({ api, onChecked });
    latest.current = { api, onChecked };
    const check = async (retry = false) => {
        const request = ++generation.current;
        const active = () =>
            generation.current === request && getSsDate().key === session && getSsDate().user?.userId === owner;
        setBusy(true);
        try {
            const client = latest.current.api;
            const found = await checkPendingPublication(client, pending, owner, session, active, retry);
            if (!active()) return;
            setRow(found);
            if (!found) return;
            latest.current.onChecked?.(found);
            if (found.current && found.staticStatus === "running" && !found.retryable) {
                const status = await followStaticSync(client, found, active);
                if (!active()) return;
                if (!status) {
                    setRow(undefined);
                    return;
                }
                const done = { ...found, staticStatus: status, retryable: status === "failed" };
                setRow(done);
                latest.current.onChecked?.(done);
            }
        } catch {
            if (active()) setRow(undefined);
        } finally {
            if (active()) setBusy(false);
        }
    };
    useEffect(() => {
        if (!offline) void check();
        else setBusy(false);
        return () => {
            generation.current++;
        };
    }, [offline, owner, session, pending.publishId]);

    const current = row?.current === true;
    const canRetry =
        current &&
        (row?.staticStatus === "failed" || row?.retryable) &&
        ["article.read", "article.update", "article.publish"].every(hasAction);
    const done = current && (row?.staticStatus === "success" || row?.staticStatus === "not-required");
    const text = done
        ? res.completed
        : row?.staticStatus === "rejected"
        ? res.failed
        : !row || row.staticStatus === "saving"
        ? res.unknown
        : !current
        ? res.superseded
        : row.staticStatus === "failed"
        ? res.staticFailed
        : row.retryable
        ? res.staticUnknown
        : res.syncing;
    return (
        <Alert
            showIcon
            type={done ? "success" : busy ? "info" : "warning"}
            title={
                <Space size="small" wrap>
                    <Typography.Text>{new Date(pending.startedAt).toLocaleString()}</Typography.Text>
                    <strong role="status">{text}</strong>
                    {current && row && (
                        <Link to={getRealRouteUrl("/article-edit?id=" + row.articleId)}>
                            {res.openArticle} #{row.articleId}
                        </Link>
                    )}
                    {!done && (
                        <Button size="small" disabled={offline} loading={busy} onClick={() => void check()}>
                            {res.recheck}
                        </Button>
                    )}
                    {canRetry && (
                        <Button size="small" type="primary" disabled={offline || busy} onClick={() => void check(true)}>
                            {res.retrySync}
                        </Button>
                    )}
                    <Button
                        type="text"
                        size="small"
                        disabled={busy}
                        onClick={dismiss}
                        icon={<CloseIcon />}
                        aria-label={res.dismiss}
                        title={res.dismiss}
                    />
                </Space>
            }
        />
    );
}

function Notices({ owner, session, ...props }: Props & { owner: number; session: string }) {
    const [items, setItems] = useState(() =>
        pendingPublications(owner).filter((item) => props.articleId === undefined || item.articleId === props.articleId)
    );
    useEffect(() => {
        if (!props.pendingId) return;
        const entry = pendingPublications(owner).find((item) => item.publishId === props.pendingId);
        if (entry)
            setItems((previous) =>
                previous.some((e) => e.publishId === entry.publishId) ? previous : [entry, ...previous]
            );
    }, [owner, props.pendingId]);
    if (!items.length) return null;
    return (
        <div style={{ flex: "none", maxHeight: "32vh", overflowY: "auto" }}>
            {items.slice(0, 5).map((item) => (
                <Notice
                    {...props}
                    key={item.publishId}
                    pending={item}
                    owner={owner}
                    session={session}
                    dismiss={() => {
                        forgetPublication(owner, item.publishId);
                        setItems((previous) => previous.filter((other) => other.publishId !== item.publishId));
                    }}
                />
            ))}
        </div>
    );
}

export default function PublicationNotices(props: Props) {
    const { user, key } = getSsDate();
    if (!user?.userId || !key) return null;
    return (
        <Notices
            {...props}
            key={JSON.stringify([user.userId, key, props.articleId])}
            owner={user.userId}
            session={key}
        />
    );
}

import { useState } from "react";
import { Button, Modal } from "antd";
import Popconfirm from "@zrlog/ui/antd/Popconfirm";
import ArrowRightIcon from "@zrlog/ui/icons/arrow-right";
import ClearIcon from "@zrlog/ui/icons/clear";
import { Link } from "react-router-dom";
import { getRealRouteUrl, getRes } from "../../utils/constants";
import { LocalArticleCacheEntry, removeLocalArticleCacheByKey } from "../../utils/article-cache";
import TimeAgo from "@zrlog/editor/dist/editor/TimeAgo";
import { hasAction } from "../../utils/account-access";

const path = (entry: LocalArticleCacheEntry) =>
    getRealRouteUrl(
        "/article-edit?" +
            (entry.article.logId && entry.article.logId > 0 ? "id=" + entry.article.logId + "&" : "") +
            "localDraft=" +
            encodeURIComponent(entry.key)
    );
export default function LocalDraftCard({
    localDrafts,
    onClear,
}: {
    localDrafts: LocalArticleCacheEntry[];
    onClear: () => void;
}) {
    const [open, setOpen] = useState(false);
    const r = getRes().index.quickAction;
    const first = localDrafts[0];
    const title = (entry: LocalArticleCacheEntry) =>
        entry.article.title?.trim() || (entry.draft ? r.localDraftUntitled : r.localEditUntitled);
    if (!first)
        return hasAction("article.create") ? (
            <Link className="board-cta" to={getRealRouteUrl("/article-edit")}>
                {r.writeArticle}
                <ArrowRightIcon />
            </Link>
        ) : null;
    return (
        <div className="board-resume">
            <Link className="board-cta" to={path(first)}>
                {r.continueWriting}
                <ArrowRightIcon />
            </Link>
            <Link className="board-title" to={path(first)} title={title(first)}>
                {title(first)}
            </Link>
            <Button type="text" onClick={() => setOpen(true)}>
                {localDrafts.some((d) => !d.draft) ? r.localEditTag : r.localDraftTag} · {localDrafts.length}
            </Button>
            <Modal title={getRes().index.board.drafts} open={open} onCancel={() => setOpen(false)} footer={null}>
                {localDrafts.map((d) => (
                    <div className="board-draft" key={d.key}>
                        <Link to={path(d)}>
                            <strong>{title(d)}</strong>
                            <small>
                                {d.draft ? r.localDraftTag : r.localEditTag} · <TimeAgo timestamp={d.updatedAt} />
                            </small>
                        </Link>
                        <Popconfirm
                            title={d.draft ? r.clearLocalDraftConfirm : r.clearLocalEditConfirm}
                            okText={getRes().yes}
                            cancelText={getRes().common.cancel}
                            onConfirm={() => {
                                removeLocalArticleCacheByKey(d.key);
                                if (localDrafts.length === 1) setOpen(false);
                                onClear();
                            }}
                        >
                            <Button icon={<ClearIcon />} aria-label={d.draft ? r.clearLocalDraft : r.clearLocalEdit} />
                        </Popconfirm>
                    </div>
                ))}
            </Modal>
        </div>
    );
}

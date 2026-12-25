import { ReactNode, useMemo } from "react";
import { useTheme } from "antd-style";
import SuccessIcon from "@zrlog/ui/icons/success";
import TimeAgo from "@zrlog/editor/dist/editor/TimeAgo";
import { toStatisticsByMarkdown } from "@zrlog/editor/dist/editor/utils/editor-utils";
import { getRes } from "../../utils/constants";
import { formatDateTime } from "../../utils/date-time";
import type { ArticleEditState } from "./index.types";
import "./article-editor-footer.css";

type Props = { state: Pick<ArticleEditState, "article" | "contentSource" | "contentSourceUpdatedAt" | "saving" | "contentConflict">; offline: boolean; children?: ReactNode; locked?: boolean };

function DraftStatus({ state, offline }: Omit<Props, "children">) {
    const theme = useTheme();
    const { articleEdit, offline: offlineLabels } = getRes();
    const { article, contentSource, contentSourceUpdatedAt, saving } = state;
    if (offline) return <>{offlineLabels.short}</>;
    if (state.contentConflict || saving.releaseSaving) return null;
    if (saving.rubbishSaving || saving.autoSaving) return <>{articleEdit.saving}</>;

    const local = contentSource !== "server";
    const updatedAt = (local ? contentSourceUpdatedAt : article.lastUpdateDate) ?? 0;
    const hasTime = updatedAt > 0 && Number.isFinite(new Date(updatedAt).getTime());
    const savedDraft = article.rubbish && (article.logId ?? 0) > 0 && hasTime;
    if (!local && !savedDraft) return null;
    return (
        <>
            {!local && <SuccessIcon style={{ color: theme.colorSuccess, fontSize: 16 }} />}
            <span title={hasTime ? formatDateTime(updatedAt) : undefined}>
                {local ? articleEdit.editor.unsynced : articleEdit.editor.draftSaved}
            </span>
            {hasTime && (
                <time dateTime={new Date(updatedAt).toISOString()}>
                    <TimeAgo timestamp={updatedAt} />
                </time>
            )}
        </>
    );
}

export default function ArticleEditorFooter({ state, offline, children, locked }: Props) {
    const theme = useTheme();
    const labels = getRes().articleEdit.editor;
    const { markdown } = state.article;
    const stats = useMemo(() => toStatisticsByMarkdown(locked ? "" : markdown), [locked, markdown]);
    return (
        <div
            className="article-editor-footer"
            style={{
                borderTop: `1px solid ${theme.colorSplit}`,
                color: theme.colorTextSecondary,
                fontSize: theme.fontSizeSM,
            }}
        >
            {!locked && <div className="article-editor-counts">
                <span>{labels.characters.replace("{count}", String(stats.contentWordsLength))}</span>
                <span>{labels.lines.replace("{count}", String(stats.contentLinesLength))}</span>
            </div>}
            {children}
            <div className="article-editor-sync" role="status">
                <DraftStatus state={state} offline={offline} />
            </div>
        </div>
    );
}

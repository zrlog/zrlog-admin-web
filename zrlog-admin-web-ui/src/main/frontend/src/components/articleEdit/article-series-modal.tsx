import { Alert, Button, Checkbox, Empty, Modal, Select, Spin, Tooltip, Typography } from "antd";
import ArrowDownIcon from "@zrlog/ui/icons/arrow-down";
import ArrowUpIcon from "@zrlog/ui/icons/arrow-up";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AxiosInstance } from "axios";
import type { EditorView } from "@uiw/react-codemirror";
import { getRes } from "../../utils/constants";
import { eligible, groupArticles, SeriesArticle, seriesInsertion, seriesMarkdown } from "./article-series";

type Props = {
    client: AxiosInstance;
    initial: { view: EditorView; doc: string; cursor: number; id: number };
    current: () => EditorView | null | undefined;
    close: () => void;
    container: () => HTMLElement;
};

export default function ArticleSeriesModal({ client, initial, current, close, container }: Props) {
    const res = getRes().articleEdit.series;
    const [articles, setArticles] = useState<SeriesArticle[]>();
    const [selected, setSelected] = useState<SeriesArticle[]>([]);
    const [filter, setFilter] = useState(0);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const running = useRef<AbortController>();
    const groups = useMemo(() => groupArticles(articles || []), [articles]);
    const visible = filter === 0 ? articles : groups[filter - 1]?.articles;
    const load = async (signal: AbortSignal) => {
        const { data } = await client.get("/api/admin/assistant/chat/references", {
            params: { purpose: "links" },
            signal,
        });
        if (data.error !== 0 || !Array.isArray(data.data?.articles)) throw new Error();
        return eligible(data.data.articles, initial.id);
    };
    useEffect(() => {
        const request = new AbortController();
        running.current = request;
        void load(request.signal)
            .then((rows) => {
                if (!request.signal.aborted) setArticles(rows);
            })
            .catch(() => {
                if (!request.signal.aborted) setError(res.failed);
            });
        return () => request.abort();
    }, [initial]);
    const move = (index: number, step: number) => {
        const rows = selected.slice();
        const [item] = rows.splice(index, 1);
        rows.splice(index + step, 0, item);
        setSelected(rows);
    };
    const insert = async () => {
        const signal = running.current?.signal;
        if (!signal || busy) return;
        setBusy(true);
        try {
            const fresh = await load(signal);
            if (signal.aborted) return;
            const view = current();
            const markdown = seriesMarkdown(selected, fresh);
            if (!markdown || view !== initial.view || view.state.doc.toString() !== initial.doc) {
                setError(res.changed);
                return;
            }
            const from = view.state.doc.lineAt(initial.cursor).to;
            const value = seriesInsertion(initial.doc, from, markdown);
            if (!value) {
                setError(res.position);
                return;
            }
            view.dispatch({
                changes: { from, insert: value },
                selection: { anchor: from + value.length },
                userEvent: "input",
            });
            close();
            view.focus();
        } catch {
            if (!signal.aborted) setError(res.failed);
        } finally {
            if (!signal.aborted) setBusy(false);
        }
    };
    return (
        <Modal
            open
            title={res.title}
            okText={res.insert}
            cancelText={getRes().common.cancel}
            okButtonProps={{ disabled: selected.length < 2 || !!error }}
            confirmLoading={busy}
            onOk={() => void insert()}
            onCancel={close}
            getContainer={container}
            width={650}
        >
            {error ? (
                <Alert type="warning" showIcon title={error} />
            ) : !articles ? (
                <Spin />
            ) : articles.length < 2 ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={res.empty} />
            ) : (
                <>
                    <Select
                        aria-label={res.group}
                        disabled={busy}
                        style={{ width: "100%" }}
                        value={filter}
                        showSearch
                        optionFilterProp="label"
                        onChange={setFilter}
                        options={[
                            { value: 0, label: res.all },
                            ...groups.map((group, index) => ({
                                value: index + 1,
                                label: res[group.kind] + " · " + group.label + " (" + group.articles.length + ")",
                            })),
                        ]}
                    />
                    <div style={{ overflowY: "auto", maxHeight: "24dvh", marginBlock: 10 }}>
                        {visible?.map((row) => (
                            <div key={row.id} style={{ paddingBlock: 6, overflowWrap: "anywhere" }}>
                                <Checkbox
                                    disabled={busy}
                                    checked={selected.includes(row)}
                                    onChange={(event) => {
                                        setSelected(
                                            event.target.checked
                                                ? [...selected, row]
                                                : selected.filter((item) => item !== row)
                                        );
                                    }}
                                >
                                    {row.title}
                                </Checkbox>{" "}
                                <Typography.Text type="secondary">
                                    {[row.category, row.publishedAt?.slice(0, 10)].filter(Boolean).join(" · ")}
                                </Typography.Text>
                            </div>
                        ))}
                    </div>
                    <Typography.Text strong>
                        {res.preview} ({selected.length})
                    </Typography.Text>
                    <ol style={{ maxHeight: "22dvh", overflowY: "auto", paddingInlineStart: 26 }}>
                        {selected.map((row, index) => (
                            <li key={row.id}>
                                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                    <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>{row.title}</span>
                                    {[-1, 1].map((step) => {
                                        const label = step < 0 ? res.up : res.down;
                                        return (
                                            <Tooltip key={step} title={label}>
                                                <Button
                                                    type="text"
                                                    aria-label={label + " " + row.title}
                                                    disabled={busy || !selected[index + step]}
                                                    icon={step < 0 ? <ArrowUpIcon /> : <ArrowDownIcon />}
                                                    onClick={() => move(index, step)}
                                                />
                                            </Tooltip>
                                        );
                                    })}
                                </div>
                            </li>
                        ))}
                    </ol>
                </>
            )}
        </Modal>
    );
}

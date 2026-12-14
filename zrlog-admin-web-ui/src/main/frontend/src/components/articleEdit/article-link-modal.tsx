import { Alert, Button, Empty, Modal, Spin, Typography } from "antd";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AxiosInstance } from "axios";
import type { EditorView } from "@uiw/react-codemirror";
import { getRes } from "../../utils/constants";
import { resolveApplicationServerUrl } from "../../utils/application-server-url";
import { onAccountChange } from "../../utils/account-change";
import { bestSuggestions, LinkSource, LinkSuggestion, linkMatcher } from "./article-link-suggestions";

type Props = {
    owner: number;
    client: AxiosInstance;
    initial: { view: EditorView; doc: string; cursor: number; id: number };
    current: () => EditorView | null | undefined;
    close: () => void;
    container: () => HTMLElement;
};

export default function ArticleLinkModal({ client, initial, current, close, container, owner }: Props) {
    const res = getRes().articleEdit.links;
    const [choices, setChoices] = useState<LinkSuggestion[]>();
    const [error, setError] = useState("");
    const [checking, setChecking] = useState<number>();
    const [before, setBefore] = useState<number>();
    const [loading, setLoading] = useState(false);
    const running = useRef<AbortController>();
    const match = useMemo(
        () => linkMatcher(initial.doc, initial.cursor, initial.id, resolveApplicationServerUrl(undefined, "") + "/"),
        [initial]
    );
    const search = async (signal: AbortSignal, target?: number, beforeId?: number) => {
        const { data } = await client.get("/api/admin/assistant/chat/references", {
            params: { purpose: "links", target, beforeId, linkOwner: owner },
            signal,
        });
        if (data.error !== 0 || !Array.isArray(data.data?.articles)) throw new Error(res.failed);
        const next: number | undefined = data.data.nextBeforeId ?? undefined;
        if (next !== undefined && (!Number.isSafeInteger(next) || next <= 0 || (beforeId && next >= beforeId)))
            throw new Error(res.failed);
        return { items: match(data.data.articles as LinkSource[]), next };
    };
    const more = async (signal: AbortSignal, start: number, earlier: LinkSuggestion[]) => {
        if (signal.aborted) return;
        setLoading(true);
        try {
            let cursor = start;
            // Bound each user action. Sparse paragraphs can look beyond the first page automatically.
            for (let page = 0; page < 4; page++) {
                const { items, next } = await search(signal, undefined, cursor);
                if (signal.aborted) return;
                if (items.length || next === undefined || page === 3) {
                    setChoices(bestSuggestions([...earlier, ...items]));
                    setBefore(next);
                    break;
                }
                cursor = next;
            }
        } catch {
            if (!signal.aborted) setError(res.failed);
        } finally {
            if (!signal.aborted) setLoading(false);
        }
    };
    useEffect(() => {
        const request = new AbortController();
        running.current = request;
        void more(request.signal, 0, []);
        return () => request.abort();
    }, [initial, owner]);
    useEffect(() => {
        const dismiss = () => {
            running.current?.abort();
            close();
        };
        const unsubscribe = onAccountChange(dismiss);
        window.addEventListener("pagehide", dismiss);
        return () => {
            unsubscribe();
            window.removeEventListener("pagehide", dismiss);
        };
    }, [close]);

    const insert = async (item: LinkSuggestion) => {
        const signal = running.current?.signal;
        if (!signal || signal.aborted || checking || loading) return;
        setChecking(item.source.id);
        try {
            const [fresh] = (await search(signal, item.source.id)).items;
            if (signal.aborted) return;
            const view = current();
            if (
                view !== initial.view ||
                view.state.doc.toString() !== initial.doc ||
                !fresh ||
                fresh.source.id !== item.source.id ||
                fresh.href !== item.href ||
                fresh.from !== item.from ||
                fresh.to !== item.to ||
                fresh.source.title !== item.source.title
            ) {
                setError(res.changed);
                return;
            }
            const value = "[" + item.label + "](" + item.href + ")";
            view.dispatch({
                changes: { from: item.from, to: item.to, insert: value },
                selection: { anchor: item.from + value.length },
                scrollIntoView: true,
                userEvent: "input",
            });
            close();
            view.focus();
        } catch {
            if (!signal.aborted) setError(res.failed);
        } finally {
            if (!signal.aborted) setChecking(undefined);
        }
    };
    return (
        <Modal open title={res.title} footer={null} onCancel={close} getContainer={container}>
            {error ? (
                <Alert type="warning" showIcon title={error} />
            ) : !choices ? (
                <Spin />
            ) : !choices.length ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={before ? res.partial : res.empty} />
            ) : (
                choices.map((item) => (
                    <div
                        key={item.source.id}
                        style={{ display: "flex", alignItems: "center", gap: 12, paddingBlock: 10 }}
                    >
                        <div style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
                            <Typography.Text strong>{item.source.title}</Typography.Text>
                            <div>
                                {initial.doc.slice(Math.max(0, item.from - 24), item.from)}
                                <mark>{item.label}</mark>
                                {initial.doc.slice(item.to, item.to + 24)}
                            </div>
                            <Typography.Text type="secondary">{item.href}</Typography.Text>
                        </div>
                        <Button
                            loading={checking === item.source.id}
                            disabled={!!checking || loading}
                            onClick={() => void insert(item)}
                        >
                            {res.insert}
                        </Button>
                    </div>
                ))
            )}
            {!error && before && choices && (
                <Button
                    block
                    loading={loading}
                    disabled={!!checking}
                    onClick={() => running.current && void more(running.current.signal, before, choices)}
                >
                    {res.older}
                </Button>
            )}
        </Modal>
    );
}

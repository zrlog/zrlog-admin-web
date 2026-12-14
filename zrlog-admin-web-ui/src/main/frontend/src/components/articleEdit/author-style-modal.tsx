import { Alert, Empty, Modal, Select, Spin, Typography } from "antd";
import type { AxiosInstance } from "axios";
import { useEffect, useMemo, useState } from "react";
import { getRes } from "../../utils/constants";
import { onAccountChange } from "../../utils/account-change";
import { compareStyles, enoughText, sampleProfile, writingStyle } from "./author-style";
import type { WritingStyle } from "./author-style";

type Source = { id: number; title: string; updatedAt: string; excerpt?: string };
type Sample = { id: number; title: string; metrics: WritingStyle };
const metrics = ["characters", "sentence", "paragraph", "headings"] as const;
const sampleRequest = (target: number, styleOwner: number, signal: AbortSignal) => ({
    params: { purpose: "style", target, styleOwner },
    signal,
    showError: false,
});
type Props = {
    owner: number;
    client: AxiosInstance;
    doc: string;
    id?: number;
    close: () => void;
    container: () => HTMLElement;
};

export default function AuthorStyleModal({ client, doc, id, owner, close, container }: Props) {
    const res = getRes().articleEdit.style;
    const [sources, setSources] = useState<Source[]>();
    const [selected, setSelected] = useState<number[]>([]);
    const [samples, setSamples] = useState<Sample[]>();
    const [open, setOpen] = useState(false);
    const [failed, setFailed] = useState(false);
    const current = useMemo(() => writingStyle(doc), [doc]);
    useEffect(() => {
        const unsubscribe = onAccountChange(close);
        window.addEventListener("pagehide", close);
        return () => {
            window.removeEventListener("pagehide", close);
            unsubscribe();
        };
    }, [close]);
    useEffect(() => {
        const abort = new AbortController();
        setFailed(false);
        setSources(undefined);
        setSelected([]);
        setSamples(undefined);
        client
            .get("/api/admin/assistant/chat/references", sampleRequest(0, owner, abort.signal))
            .then(({ data }) => {
                if (abort.signal.aborted) return;
                const rows: Source[] = data?.data?.articles;
                if (data?.error !== 0 || !Array.isArray(rows)) throw new Error();
                setSources(rows.filter((row) => row.id !== id));
            })
            .catch(() => {
                if (!abort.signal.aborted) setFailed(true);
            });
        return () => abort.abort();
    }, [client, id, owner]);

    useEffect(() => {
        if (!sources || !selected.length) return;
        const abort = new AbortController();
        const read = async (target: number): Promise<Sample> => {
            const original = sources.find((row) => row.id === target);
            if (!original || target === id) throw new Error();
            const { data } = await client.get(
                "/api/admin/assistant/chat/references",
                sampleRequest(target, owner, abort.signal)
            );
            const source: Source | undefined = data?.data?.articles?.[0];
            if (
                abort.signal.aborted ||
                data?.error !== 0 ||
                source?.id !== target ||
                source.title !== original.title ||
                source.updatedAt !== original.updatedAt ||
                typeof source.excerpt !== "string"
            )
                throw new Error();
            return { id: target, title: source.title, metrics: writingStyle(source.excerpt) };
        };
        Promise.all(selected.map(read))
            .then((result) => {
                if (!abort.signal.aborted) setSamples(result);
            })
            .catch(() => {
                if (abort.signal.aborted) return;
                abort.abort();
                setFailed(true);
            });
        return () => abort.abort();
    }, [client, id, owner, selected, sources]);

    const sample = samples && sampleProfile(samples.map((row) => row.metrics));
    const excluded = samples?.filter((row) => !enoughText(row.metrics)) ?? [];
    return (
        <Modal open title={res.title} footer={null} onCancel={close} getContainer={container}>
            {sources?.length === 0 ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={res.empty} />
            ) : (
                <Select<number[]>
                    mode="multiple"
                    maxCount={5}
                    maxTagTextLength={20}
                    open={open}
                    onOpenChange={setOpen}
                    showSearch={{ optionFilterProp: "label" }}
                    allowClear
                    value={selected}
                    loading={!sources && !failed}
                    aria-label={res.select}
                    placeholder={res.select}
                    style={{ width: "100%" }}
                    onChange={(value) => {
                        setOpen(false);
                        setSamples(undefined);
                        setFailed(false);
                        setSelected(value);
                    }}
                    options={sources?.map((row) => ({
                        value: row.id,
                        label: row.title + " · " + (row.updatedAt?.slice(0, 10) || "#" + row.id),
                    }))}
                />
            )}
            <div aria-live="polite" style={{ marginTop: 16 }}>
                {failed ? (
                    <Alert type="warning" showIcon title={res.failed} />
                ) : selected.length > 0 && !samples ? (
                    <Spin />
                ) : (
                    samples && (
                        <>
                            {sample && (
                                <table style={{ width: "100%", textAlign: "right", marginBottom: 12, lineHeight: 2 }}>
                                    <thead>
                                        <tr>
                                            <th />
                                            <th scope="col">{res.current}</th>
                                            <th scope="col">{samples.length > 1 ? res.typical : res.sample}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {metrics.map((metric) => (
                                            <tr key={metric}>
                                                <th scope="row" style={{ textAlign: "left", fontWeight: 400 }}>
                                                    {res[metric]}
                                                </th>
                                                <td>{current[metric]}</td>
                                                <td>{sample[metric]}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                            <Typography.Paragraph>
                                {sample ? res[compareStyles(current, sample)] : res.short}
                            </Typography.Paragraph>
                            {excluded.map((row) => (
                                <Typography.Paragraph key={row.id} type="secondary">
                                    {res.excluded} · {row.title}
                                </Typography.Paragraph>
                            ))}
                            <details style={{ marginBottom: 12 }}>
                                <summary style={{ cursor: "pointer" }}>
                                    {res.details} ({samples.length})
                                </summary>
                                {samples.map((row) => (
                                    <div key={row.id} style={{ marginBlock: 8, overflowWrap: "anywhere" }}>
                                        <Typography.Text strong>{row.title}</Typography.Text>
                                        <div>{metrics.map((key) => res[key] + " " + row.metrics[key]).join(" · ")}</div>
                                    </div>
                                ))}
                            </details>
                            <Typography.Text type="secondary">{res.limit}</Typography.Text>
                        </>
                    )
                )}
            </div>
        </Modal>
    );
}

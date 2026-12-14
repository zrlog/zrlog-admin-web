import { useEffect, useRef, useState } from "react";
import { Alert, Button, Input, Modal, Popconfirm, Space, Spin } from "antd";
import type { AxiosInstance } from "axios";
import { getRes } from "../../utils/constants";
import { getSsDate } from "../../base/SsData";
import {
    copyId,
    createCopy,
    deleteCopy,
    getCopy,
    isQuotaError,
    OpenCopy,
    SealedCopy,
    unlock,
    writerReady,
} from "../../offline/offline-copy";
import { ArticleEntry } from "./index.types";
import { buildArticleMerge, resolveArticleMerge } from "./version-sync/article-merge";
import { editingArticle, sameDraft } from "./draft-sync/published-article-draft";

type Props = {
    account: number;
    article: ArticleEntry;
    markdown: string;
    client: AxiosInstance;
    container: () => HTMLElement;
    close: () => void;
    apply: (markdown: string) => boolean;
};

export default function OfflineCopyModal({ account, article, markdown, client, container, close, apply }: Props) {
    const res = getRes().articleEdit.offlineCopy;
    const id = article.logId!;
    const key = copyId(account, id);
    const [record, setRecord] = useState<SealedCopy>();
    const [copy, setCopy] = useState<OpenCopy>();
    const [secret, setSecret] = useState("");
    const [busy, setBusy] = useState(true);
    const [ready, setReady] = useState(false);
    const [error, setError] = useState("");
    const [created, setCreated] = useState(false);
    const [conflict, setConflict] = useState(false);
    const [result, setResult] = useState(markdown);
    const active = useRef(false);
    useEffect(() => {
        active.current = true;
        const load = async () => {
            const local = await getCopy(key);
            const available = !!local || (await writerReady());
            if (!active.current) return;
            setRecord(local);
            setReady(available);
            if (!available) setError(res.unavailable);
        };
        void load()
            .catch((error) => setError(isQuotaError(error) ? res.full : res.unavailable))
            .finally(() => setBusy(false));
        return () => {
            active.current = false;
        };
    }, [key, res.full, res.unavailable]);

    const check = async () => {
        const user = (await client.get("/api/admin/user/info")).data;
        if (user.error !== 0 || user.data?.userId !== account || user.data.key !== getSsDate().key) return false;
        const remote = (await client.get("/api/admin/article-edit", { params: { id } })).data;
        if (remote.error !== 0 || remote.data?.article?.logId !== id) return false;
        const latest = editingArticle(remote.data);
        return active.current && latest.version === article.version && sameDraft(latest, article);
    };

    const run = async (operation: () => Promise<void>) => {
        if (busy) return;
        setError("");
        setBusy(true);
        try {
            if (!(await check())) return setError(res.changed);
            await operation();
        } catch (error) {
            setError(isQuotaError(error) ? res.full : res.failed);
        } finally {
            setBusy(false);
        }
    };

    const open = async () => {
        if (!record) {
            const fresh = await createCopy(
                {
                    article: id,
                    account,
                    title: article.title,
                    version: article.version,
                    draftId: article.draftId,
                    draftVersion: article.draftVersion,
                    base: markdown,
                    markdown,
                },
                secret
            );
            setRecord(fresh.record);
            setCreated(true);
            setSecret("");
            return;
        }
        const local = await unlock(record, secret).catch(() => undefined);
        setSecret("");
        if (!local) return setError(res.invalid);
        const base = { ...article, markdown: local.text.base };
        const plan = buildArticleMerge(base, { ...article, markdown: local.text.markdown }, { ...article, markdown });
        const resolved = resolveArticleMerge(plan, {});
        setConflict(!resolved);
        setResult(resolved?.markdown ?? markdown);
        setCopy(local);
    };

    const submit = async () => {
        if (!copy) return;
        const fresh = await getCopy(key);
        if (!active.current || !fresh || !fresh.iv.every((value, i) => value === copy.record.iv[i]) || !apply(result))
            setError(res.changed);
    };

    return (
        <Modal
            open
            title={res.title}
            onCancel={close}
            getContainer={container}
            width={620}
            footer={
                <Space wrap>
                    {copy && (
                        <Popconfirm
                            title={res.confirm}
                            onConfirm={() =>
                                run(async () => {
                                    await deleteCopy(copy);
                                    close();
                                })
                            }
                        >
                            <Button danger disabled={busy}>
                                {res.remove}
                            </Button>
                        </Popconfirm>
                    )}
                    <Button onClick={close}>{getRes().common.cancel}</Button>
                    {!created && ready && (
                        <Button
                            type="primary"
                            loading={busy}
                            disabled={copy ? result === markdown : secret.length < (record ? 1 : 10)}
                            onClick={() => void run(copy ? submit : open)}
                        >
                            {copy ? res.apply : record ? res.unlock : res.create}
                        </Button>
                    )}
                </Space>
            }
        >
            <div style={{ display: "grid", gap: 12, maxHeight: "62dvh", overflowY: "auto" }}>
                {error && <Alert type="error" showIcon title={error} />}
                {created ? (
                    <Alert type="success" showIcon title={res.created} />
                ) : copy ? (
                    <>
                        {conflict && <Alert type="warning" showIcon title={res.conflict} />}
                        {copy.text.markdown === markdown && <Alert type="info" title={res.unchanged} />}
                        <label>
                            {res.current}
                            <Input.TextArea readOnly rows={3} value={markdown} />
                        </label>
                        <label>
                            {res.copy}
                            <Input.TextArea readOnly rows={3} value={copy.text.markdown} />
                        </label>
                        <label>
                            {res.result}
                            <Input.TextArea
                                rows={5}
                                value={result}
                                onChange={(event) => setResult(event.target.value)}
                                disabled={busy}
                            />
                        </label>
                    </>
                ) : ready ? (
                    <>
                        <label>
                            {res.password}
                            <Input.Password
                                autoComplete="off"
                                value={secret}
                                disabled={busy}
                                onChange={(event) => setSecret(event.target.value)}
                            />
                        </label>
                        {!record && <span>{res.hint}</span>}
                    </>
                ) : (
                    busy && <Spin />
                )}
            </div>
        </Modal>
    );
}

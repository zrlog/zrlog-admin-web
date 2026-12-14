import { Alert, Button, Grid, Modal, Segmented, Space, Spin } from "antd";
import { useEffect, useState } from "react";
import EyeIcon from "@zrlog/ui/icons/eye";
import { useAxiosBaseInstance } from "../../base/AppBase";
import { resolveApplicationServerUrl } from "../../utils/application-server-url";
import { getRes } from "../../utils/constants";
import { PreviewFrame, previewDocument } from "../preview-frame";
import type { ConfigValues } from "./template-config-model";

export default function HomepagePreview({ values, disabled }: { values: ConfigValues; disabled: boolean }) {
    const client = useAxiosBaseInstance();
    const res = getRes().templateConfig;
    const [snapshot, setSnapshot] = useState<ConfigValues>();
    const [html, setHtml] = useState<string>();
    useEffect(() => {
        if (!snapshot) return;
        const abort = new AbortController();
        client
            .post("/api/admin/template/previewConfig", snapshot, {
                signal: abort.signal,
                timeout: 15000,
                showError: false,
            } as import("axios").AxiosRequestConfig)
            .then(({ data }) => {
                if (abort.signal.aborted) return;
                const result = data?.error === 0 && typeof data.data === "string" && data.data;
                setHtml(result || "");
            })
            .catch(() => {
                if (!abort.signal.aborted) setHtml("");
            });
        return () => abort.abort();
    }, [snapshot, client]);
    const open = () => {
        setHtml(undefined);
        setSnapshot({ ...values });
    };
    return (
        <>
            <Button disabled={disabled} icon={<EyeIcon />} onClick={open}>
                {res.preview}
            </Button>
            {snapshot && <HomepagePreviewDialog html={html} onClose={() => setSnapshot(undefined)} onRetry={open} />}
        </>
    );
}

export function HomepagePreviewDialog({
    html,
    onClose,
    onRetry,
}: {
    html?: string;
    onClose: () => void;
    onRetry: () => void;
}) {
    const res = getRes().templateConfig;
    const devices = getRes().articleEdit.publishReview;
    const screens = Grid.useBreakpoint();
    const [width, setWidth] = useState<number>();
    const viewport = width ?? (screens.md === false ? 390 : 1280);
    return (
        <Modal title={res.preview} width={1328} centered open destroyOnHidden onCancel={onClose} footer={null}>
            <Space style={{ marginBottom: 12 }}>
                <Segmented
                    value={viewport}
                    onChange={setWidth}
                    options={[
                        { value: 1280, label: devices.desktop },
                        { value: 390, label: devices.mobile },
                    ]}
                />
            </Space>
            <div style={{ height: "68dvh" }}>
                {html === undefined ? (
                    <Spin />
                ) : html ? (
                    <PreviewFrame
                        html={previewDocument(html, resolveApplicationServerUrl(undefined, ""))}
                        width={viewport}
                    />
                ) : (
                    <Alert
                        type="warning"
                        showIcon
                        title={res.previewFailed}
                        action={<Button onClick={onRetry}>{res.retry}</Button>}
                    />
                )}
            </div>
        </Modal>
    );
}

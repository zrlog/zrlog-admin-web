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
    const devices = getRes().articleEdit.publishReview;
    const [snapshot, setSnapshot] = useState<ConfigValues>();
    const [html, setHtml] = useState<string>();
    const [width, setWidth] = useState(1280);
    const screens = Grid.useBreakpoint();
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
                setHtml(result ? previewDocument(result, resolveApplicationServerUrl(undefined, "")) : "");
            })
            .catch(() => {
                if (!abort.signal.aborted) setHtml("");
            });
        return () => abort.abort();
    }, [snapshot, client]);
    const open = () => {
        setHtml(undefined);
        setWidth(screens.md === false ? 390 : 1280);
        setSnapshot({ ...values });
    };
    return (
        <>
            <Button disabled={disabled} icon={<EyeIcon />} onClick={open}>
                {res.preview}
            </Button>
            <Modal
                title={res.preview}
                width={1328}
                centered
                open={!!snapshot}
                destroyOnHidden
                onCancel={() => setSnapshot(undefined)}
                footer={null}
            >
                <Space style={{ marginBottom: 12 }}>
                    <Segmented
                        value={width}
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
                        <PreviewFrame html={html} width={width} />
                    ) : (
                        <Alert
                            type="warning"
                            showIcon
                            title={res.previewFailed}
                            action={<Button onClick={open}>{res.retry}</Button>}
                        />
                    )}
                </div>
            </Modal>
        </>
    );
}

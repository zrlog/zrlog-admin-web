import { useAdminScreens } from "../../common/useAdminScreens";
import { Alert, Button, Modal, Segmented, Space, Spin } from "antd";
import { useState } from "react";
import EyeIcon from "@zrlog/ui/icons/eye";
import { useAxiosBaseInstance } from "../../base/AppBase";
import { getRes } from "../../utils/constants";
import { PreviewFrame } from "../preview-frame";
import { useThemePreview } from "../use-theme-preview";
import type { ConfigValues } from "./template-config-model";

export default function HomepagePreview({ values, disabled }: { values: ConfigValues; disabled: boolean }) {
    const client = useAxiosBaseInstance();
    const res = getRes().templateConfig;
    const [snapshot, setSnapshot] = useState<ConfigValues>();
    const html = useThemePreview(client, "/api/admin/template/previewConfig", snapshot);
    const open = () => setSnapshot({ ...values });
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
    const screens = useAdminScreens();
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
                    <PreviewFrame themeHomepage html={html} width={viewport} />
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

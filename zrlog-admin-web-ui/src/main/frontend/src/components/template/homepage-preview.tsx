import { useAdminScreens } from "../../common/useAdminScreens";
import { Alert, Button, Modal, Segmented, Space, Spin } from "antd";
import { useState } from "react";
import EyeIcon from "@zrlog/ui/icons/eye";
import { useAxiosBaseInstance } from "../../base/AppBase";
import { getRes } from "../../utils/constants";
import { DESKTOP_PREVIEW_WIDTH, MOBILE_PREVIEW_WIDTH, PreviewFrame } from "../preview-frame";
import { useThemePreview } from "../use-theme-preview";
import type { ConfigValues } from "./template-config-model";

export default function HomepagePreview({
    values,
    disabled,
    onOpenChange,
}: {
    values: ConfigValues;
    disabled: boolean;
    onOpenChange?: (open: boolean) => void;
}) {
    const client = useAxiosBaseInstance();
    const res = getRes().templateConfig;
    const [snapshot, setSnapshot] = useState<ConfigValues>();
    const html = useThemePreview(client, "/api/admin/template/previewConfig", snapshot);
    const open = () => {
        setSnapshot({ ...values });
        onOpenChange?.(true);
    };
    const close = () => {
        setSnapshot(undefined);
        onOpenChange?.(false);
    };
    return (
        <>
            <Button disabled={disabled} icon={<EyeIcon />} onClick={open}>
                {res.preview}
            </Button>
            {snapshot && <HomepagePreviewDialog html={html} onClose={close} onRetry={open} />}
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
    const viewport = width ?? (screens.md === false ? MOBILE_PREVIEW_WIDTH : DESKTOP_PREVIEW_WIDTH);
    return (
        <Modal title={res.preview} width={DESKTOP_PREVIEW_WIDTH + 48} centered open destroyOnHidden onCancel={onClose} footer={null}>
            <Space style={{ marginBottom: 12 }}>
                <Segmented
                    value={viewport}
                    onChange={setWidth}
                    options={[
                        { value: DESKTOP_PREVIEW_WIDTH, label: devices.desktop },
                        { value: MOBILE_PREVIEW_WIDTH, label: devices.mobile },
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

import { useAdminScreens } from "../../common/useAdminScreens";
import { getErrorMessage } from "../../utils/error-message";
import { Alert, Button, Drawer, Modal, Spin } from "antd";
import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";

import type { AxiosRequestConfig } from "axios";
import { useTheme } from "antd-style";
import { useAxiosBaseInstance } from "../../base/AppBase";
import type { ApiResponse } from "../../type";
import { getRes } from "../../utils/constants";
import { hasConfigFields, isLargeConfig, TemplateConfigData } from "./template-config-model";
import type { TemplateEntry } from "./template-model";
import { useTemplateConfig } from "./use-template-config";
import HomepagePreview from "./homepage-preview";

const TemplateConfigForm = lazy(() => import("./template-config-form"));

const TemplateConfigDialog = ({
    template,
    offline,
    onClose,
}: {
    template: TemplateEntry;
    offline: boolean;
    onClose: () => void;
}) => {
    const [open, setOpen] = useState(true);
    const [data, setData] = useState<TemplateConfigData>();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string>();
    const [attempt, setAttempt] = useState(0);
    const [modal, modalContextHolder] = Modal.useModal();
    const confirming = useRef(false);
    const axiosInstance = useAxiosBaseInstance();
    const screens = useAdminScreens();
    // Swapping the parent while its footer owns an open preview would unmount the iframe and abort its request.
    const [previewInDrawer, setPreviewInDrawer] = useState<boolean>();
    const useDrawer = previewInDrawer ?? (screens.md === false);
    const theme = useTheme();
    const formId = useId();
    const editor = useTemplateConfig(data, offline);
    const res = getRes().templateConfig;

    useEffect(() => {
        if (!open || offline) return;
        const controller = new AbortController();
        setLoading(true);
        setError(undefined);
        axiosInstance
            .get<ApiResponse<TemplateConfigData>>(
                `/api/admin/template-config?shortTemplate=${encodeURIComponent(template.shortTemplate)}`,
                { signal: controller.signal, showError: false } as AxiosRequestConfig
            )
            .then(({ data: response }) => {
                if (controller.signal.aborted) return;
                if (response.error || !response.data?.config || !response.data.template) {
                    setError(response.message || getRes().templateConfig.loadFailed);
                    return;
                }
                setData(response.data);
            })
            .catch((error) => {
                if (!controller.signal.aborted) setError(getErrorMessage(error, getRes().templateConfig.loadFailed));
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });
        return () => controller.abort();
    }, [axiosInstance, template.shortTemplate, attempt, open, offline]);

    const close = async () => {
        if (editor.saving || confirming.current) return;
        if (editor.dirty) {
            confirming.current = true;
            try {
                const discard = await modal.confirm({
                    title: res.unsavedTitle,
                    content: res.unsavedDescription,
                    okText: res.discard,
                    cancelText: res.continueEditing,
                    okButtonProps: { danger: true },
                });
                if (!discard) return;
            } finally {
                confirming.current = false;
            }
        }
        setOpen(false);
    };

    const spinner = (
        <div style={{ padding: theme.paddingLG, textAlign: "center" }}>
            <Spin />
        </div>
    );
    const content = offline ? (
        <Alert type="warning" showIcon title={res.offline} />
    ) : error ? (
        <Alert
            type="error"
            showIcon
            title={res.loadFailed}
            description={error}
            action={<Button onClick={() => setAttempt((value) => value + 1)}>{res.retry}</Button>}
        />
    ) : loading || !data ? (
        spinner
    ) : (
        <Suspense fallback={spinner}>
            <TemplateConfigForm
                data={data}
                values={editor.values}
                onChange={editor.changeValues}
                onSubmit={editor.save}
                formId={formId}
            />
        </Suspense>
    );
    const footer = (
        <div className="theme-config-actions">
            <Button onClick={close} disabled={editor.saving}>
                {getRes().common.close}
            </Button>
            {(loading || (hasConfigFields(data) && !isLargeConfig(data))) && (
                <HomepagePreview
                    values={editor.values}
                    disabled={offline || loading || editor.saving}
                    onOpenChange={(visible) => setPreviewInDrawer(visible ? useDrawer : undefined)}
                />
            )}
            <Button
                type="primary"
                htmlType="submit"
                form={formId}
                loading={editor.saving}
                disabled={offline || loading || !hasConfigFields(data) || !editor.dirty}
            >
                {getRes().common.save}
            </Button>
        </div>
    );
    const title = `${res.title} · ${data?.name || template.name}`;
    const afterOpenChange = (visible: boolean) => {
        if (!visible && !open) onClose();
    };
    return (
        <>
            {modalContextHolder}
            {editor.contextHolder}
            {useDrawer ? (
                <Drawer
                    open={open}
                    title={title}
                    placement="right"
                    size="100%"
                    onClose={close}
                    footer={footer}
                    closable={editor.saving ? false : undefined}
                    keyboard={!editor.saving}
                    mask={{ closable: !editor.saving }}
                    afterOpenChange={afterOpenChange}
                >
                    {content}
                </Drawer>
            ) : (
                <Modal
                    open={open}
                    title={title}
                    centered
                    width={screens.xl ? 960 : 760}
                    onCancel={close}
                    footer={footer}
                    closable={!editor.saving}
                    keyboard={!editor.saving}
                    mask={{ closable: !editor.saving }}
                    afterOpenChange={afterOpenChange}
                    styles={{
                        body: {
                            height: "min(640px, 100dvh - 200px)",
                            overflowY: "auto",
                            paddingInlineEnd: theme.paddingSM,
                        },
                    }}
                >
                    {content}
                </Modal>
            )}
        </>
    );
};

export default TemplateConfigDialog;

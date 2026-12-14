import Popconfirm from "@zrlog/ui/antd/Popconfirm";
import { useUiMessage } from "@zrlog/ui/feedback";
import DeleteIcon from "@zrlog/ui/icons/delete";
import EyeIcon from "@zrlog/ui/icons/eye";
import LockIcon from "@zrlog/ui/icons/lock";
import SettingsIcon from "@zrlog/ui/icons/settings";
import { Button, Space, Tooltip } from "antd";
import { useEffect, useRef, useState } from "react";
import { useAxiosBaseInstance } from "../../base/AppBase";
import { getRes } from "../../utils/constants";
import { postRefreshCacheSse } from "../../utils/sse-utils";
import { HomepagePreviewDialog } from "./homepage-preview";
import type { TemplateEntry } from "./template-model";
import type { ApiResponse } from "../../type";

const TemplateActions = ({
    template,
    onUpdate,
    onConfigure,
}: {
    template: TemplateEntry;
    onUpdate: () => void;
    onConfigure: (template: TemplateEntry) => void;
}) => {
    const axiosInstance = useAxiosBaseInstance();
    const [applying, setApplying] = useState(false);
    const [previewing, setPreviewing] = useState(false);
    const [previewHtml, setPreviewHtml] = useState<string>();
    const previewRequest = useRef<AbortController | null>(null);
    const closePreview = () => {
        previewRequest.current?.abort();
        setPreviewing(false);
        setPreviewHtml(undefined);
    };
    useEffect(() => () => previewRequest.current?.abort(), []);
    const [messageApi, contextHolder] = useUiMessage({ maxCount: 3 });
    const res = getRes().websiteTemplate;
    const query = `shortTemplate=${encodeURIComponent(template.shortTemplate)}`;
    const preview = async () => {
        previewRequest.current?.abort();
        const request = new AbortController();
        previewRequest.current = request;
        setPreviewing(true);
        try {
            const { data } = await axiosInstance.post<ApiResponse<string | null>>(
                `/api/admin/template/preview?${query}`,
                undefined,
                { signal: request.signal, timeout: 15000, showError: false } as import("axios").AxiosRequestConfig
            );
            if (request.signal.aborted) return;
            if (data?.error !== 0) {
                void messageApi.error(data?.message || getRes().templateConfig.previewFailed);
                return;
            }
            if (typeof data.data === "string") {
                setPreviewHtml(data.data);
                return;
            }
            if (data.data != null) {
                setPreviewHtml("");
                return;
            }
            window.open(document.baseURI, "_blank");
            onUpdate();
        } catch {
            if (!request.signal.aborted) setPreviewHtml("");
        } finally {
            if (!request.signal.aborted) setPreviewing(false);
        }
    };
    const apply = () => {
        setApplying(true);
        postRefreshCacheSse<ApiResponse<void>>(`/api/admin/template/apply?${query}`, {
            messageApi,
            messageKey: "templateApplyRefreshCache",
            backgroundTaskTitle: getRes().backgroundTask.title + " · " + template.name,
        })
            .then((data) => {
                if (data.error) {
                    void messageApi.error(data.message);
                    return;
                }
                onUpdate();
            })
            .finally(() => setApplying(false));
    };
    const deleteTemplate = () =>
        axiosInstance.post(`/api/admin/template/delete?${query}`).then(({ data }) => {
            if (data.error) {
                void messageApi.error(data.message);
                return;
            }
            onUpdate();
        });

    return (
        <Space wrap size="small">
            {contextHolder}
            {!template.use && (
                <>
                    <Button icon={<EyeIcon />} loading={previewing} onClick={preview}>
                        {res.actions.preview}
                    </Button>
                    {previewHtml !== undefined && (
                        <HomepagePreviewDialog
                            html={previewing ? undefined : previewHtml}
                            onClose={closePreview}
                            onRetry={preview}
                        />
                    )}
                    <Button type="primary" loading={applying} onClick={apply}>
                        {res.actions.apply}
                    </Button>
                </>
            )}
            <Tooltip title={!template.use ? res.actions.config : undefined}>
                <Button
                    type={template.use ? "primary" : "text"}
                    icon={<SettingsIcon />}
                    aria-label={res.actions.config}
                    onClick={() => onConfigure(template)}
                >
                    {template.use ? res.actions.config : undefined}
                </Button>
            </Tooltip>
            {template.builtIn ? (
                <Tooltip title={res.builtInCannotDelete}>
                    <span>
                        <Button type="text" disabled icon={<LockIcon />} aria-label={res.builtInCannotDelete} />
                    </span>
                </Tooltip>
            ) : (
                template.deleteAble &&
                !template.use && (
                    <Popconfirm
                        title={getRes().deleteTips}
                        onConfirm={deleteTemplate}
                        okText={getRes().common.delete}
                        cancelText={getRes().common.cancel}
                        okButtonProps={{ danger: true }}
                    >
                        <Button type="text" danger icon={<DeleteIcon />} aria-label={getRes().common.delete} />
                    </Popconfirm>
                )
            )}
        </Space>
    );
};

export default TemplateActions;

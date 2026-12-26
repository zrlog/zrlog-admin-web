import { useLayoutEffect, useRef, useState, RefObject } from "react";
import { Checkbox, Modal, Progress, Space, Typography } from "antd";
import type { AxiosInstance } from "axios";
import type { EditorView } from "@uiw/react-codemirror";
import { getRes, tryAppendBackendServerUrl } from "../../utils/constants";
import { imageMarkdown, uploadArticleImages } from "./article-images";

export interface ImageSelection {
    files: File[];
    view: EditorView;
    document: EditorView["state"]["doc"];
    position: number;
}

type Props = {
    selection: ImageSelection;
    viewRef: RefObject<EditorView>;
    containerRef: RefObject<HTMLDivElement>;
    client: AxiosInstance;
    close: () => void;
};

export default function ArticleImageModal({ selection, viewRef, containerRef, client, close }: Props) {
    const { files, view, document, position } = selection;
    const labels = getRes().articleEdit.upload;
    const [compress, setCompress] = useState(false);
    const [progress, setProgress] = useState<number>();
    const [error, setError] = useState("");
    const [preview, setPreview] = useState<URL>();
    const uploaded = useRef<string[]>([]);
    const request = useRef<AbortController>();
    const pending = progress !== undefined;
    const current = viewRef.current === view && view.state.doc === document;

    useLayoutEffect(() => {
        const url = URL.createObjectURL(files[0]);
        setPreview(new URL(url));
        return () => {
            request.current?.abort();
            URL.revokeObjectURL(url);
        };
    }, [files]);

    const upload = async () => {
        if (request.current || !current) return;
        const controller = new AbortController();
        request.current = controller;
        setProgress(Math.round((uploaded.current.length / files.length) * 100));
        setError("");
        try {
            await uploadArticleImages(client, files, compress, uploaded.current, controller.signal, setProgress);
            if (controller.signal.aborted) return;
            if (viewRef.current !== view || view.state.doc !== document) {
                setError(labels.changed);
                setProgress(undefined);
                return;
            }
            const insert = imageMarkdown(uploaded.current.map(tryAppendBackendServerUrl));
            view.dispatch({
                changes: { from: position, insert },
                selection: { anchor: position + insert.length },
                userEvent: "input.paste",
                scrollIntoView: true,
            });
            close();
        } catch {
            if (controller.signal.aborted) return;
            request.current = undefined;
            setProgress(undefined);
            setError(labels.failed);
        }
    };

    return (
        <Modal
            open
            centered
            width={440}
            title={labels.insert}
            getContainer={() => containerRef.current as HTMLElement}
            okText={error ? getRes().common.retry : labels.confirm}
            okButtonProps={{ disabled: !current, loading: pending }}
            onOk={upload}
            onCancel={() => {
                request.current?.abort();
                close();
            }}
            cancelText={getRes().common.cancel}
        >
            <Space direction="vertical" style={{ width: "100%" }}>
                {preview?.protocol === "blob:" && preview.origin === window.location.origin && (
                    <img
                        src={preview.href}
                        alt={files[0].name}
                        style={{ width: "100%", maxHeight: "32dvh", objectFit: "contain" }}
                    />
                )}
                <Typography.Text style={{ overflowWrap: "anywhere" }}>
                    {files.length === 1 ? files[0].name : labels.count.replace("{count}", String(files.length))}
                </Typography.Text>
                {files.some((file) => /^image\/(png|jpeg)$/.test(file.type)) && (
                    <Checkbox
                        checked={compress}
                        disabled={pending || uploaded.current.length > 0}
                        onChange={(event) => setCompress(event.target.checked)}
                    >
                        {labels.compress}
                    </Checkbox>
                )}
                {pending && <Progress percent={progress} />}
                {(!current || error) && (
                    <Typography.Text role="alert" type="danger">
                        {current ? error : labels.changed}
                    </Typography.Text>
                )}
            </Space>
        </Modal>
    );
}

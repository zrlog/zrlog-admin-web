import { RefObject, useMemo, useRef, useState } from "react";
import { Button, Input, Modal, Typography } from "antd";
import { useUiApp } from "@zrlog/ui/feedback";
import { getRes } from "../../utils/constants";
import { getArticleOutline } from "./article-outline";

type Props = {
    containerRef: RefObject<HTMLDivElement>;
    getCurrentMarkdown: () => string;
    onJump: (offset: number) => void;
    onClose: () => void;
};

export default function ArticleOutlineModal({ containerRef, getCurrentMarkdown, onJump, onClose }: Props) {
    const labels = getRes().articleEdit.actions;
    const { message } = useUiApp();
    const [source, setSource] = useState(getCurrentMarkdown);
    const [open, setOpen] = useState(true);
    const [query, setQuery] = useState("");
    const selected = useRef<number>();
    const headings = useMemo(() => getArticleOutline(source), [source]);
    const search = query.trim().toLowerCase();
    const matches = search ? headings.filter(({ title }) => title.toLowerCase().includes(search)) : headings;

    const navigate = (offset: number) => {
        const current = getCurrentMarkdown();
        if (current !== source) {
            setSource(current);
            setQuery("");
            message.info(labels.outlineUpdated);
            return;
        }
        selected.current = offset;
        setOpen(false);
    };

    return (
        <Modal
            open={open}
            title={labels.outline}
            footer={null}
            getContainer={() => containerRef.current as HTMLElement}
            onCancel={() => setOpen(false)}
            afterClose={() => {
                if (selected.current !== undefined && source === getCurrentMarkdown()) onJump(selected.current);
                onClose();
            }}
            width={480}
            centered
        >
            <Input
                aria-label={labels.findHeading}
                placeholder={labels.findHeading}
                value={query}
                allowClear
                onChange={(event) => setQuery(event.target.value)}
                onPressEnter={(event) => {
                    if (!event.nativeEvent.isComposing && matches.length) navigate(matches[0].offset);
                }}
            />
            <nav aria-label={labels.outline} style={{ marginTop: 12, maxHeight: "52dvh", overflowY: "auto" }}>
                {!matches.length && (
                    <Typography.Text type="secondary">
                        {headings.length ? labels.noMatchingHeadings : labels.noHeadings}
                    </Typography.Text>
                )}
                {matches.map(({ title, level, line, offset }) => (
                    <Button
                        key={offset}
                        block
                        type="text"
                        title={title}
                        style={{ height: "auto", minHeight: 40, paddingInlineStart: 8 + (level - 1) * 12 }}
                        onClick={() => navigate(offset)}
                    >
                        <span
                            style={{
                                flex: 1,
                                minWidth: 0,
                                textAlign: "start",
                                whiteSpace: "normal",
                                overflowWrap: "anywhere",
                            }}
                        >
                            {title}
                        </span>
                        <Typography.Text type="secondary" style={{ fontVariantNumeric: "tabular-nums" }}>
                            {line}
                        </Typography.Text>
                    </Button>
                ))}
            </nav>
        </Modal>
    );
}

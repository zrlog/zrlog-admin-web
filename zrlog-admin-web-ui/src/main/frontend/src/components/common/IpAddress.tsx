import { useAxiosBaseInstance } from "../../base/AppBase";
import { Button, Descriptions, Modal, Typography, theme } from "antd";
import { useEffect, useRef, useState } from "react";
import { getRes } from "../../utils/constants";
import { IpDetails, lookupIp, parseIp } from "../../utils/ip-details";

function IpDialog({ value, close }: { value: string; close: () => void }) {
    const axios = useAxiosBaseInstance();
    const text = getRes().ipDetails;
    const address = parseIp(value)!;
    const [details, setDetails] = useState<IpDetails>();
    const [status, setStatus] = useState<"idle" | "loading" | "failed" | "quota">("idle");
    const request = useRef<AbortController>();
    useEffect(() => () => request.current?.abort(), []);
    const query = async () => {
        const controller = new AbortController();
        request.current = controller;
        const timer = window.setTimeout(() => controller.abort(), 6000);
        setStatus("loading");
        try {
            setDetails(
                await lookupIp(value, async (ip) => {
                    const { data } = await axios.post("/api/admin/ip/info", new URLSearchParams({ ip }), {
                        signal: controller.signal,
                        showError: false,
                    } as any);
                    return data.data;
                })
            );
            setStatus("idle");
        } catch (e) {
            setStatus(e instanceof Error && e.message === "quota" ? "quota" : "failed");
        } finally {
            window.clearTimeout(timer);
        }
    };
    return (
        <Modal open title={text.title} width={460} onCancel={close} footer={null}>
            <Typography.Paragraph copyable style={{ overflowWrap: "anywhere", fontSize: 17 }}>
                {value}
            </Typography.Paragraph>
            <Descriptions
                size="small"
                column={1}
                styles={{ content: { overflowWrap: "anywhere" } }}
                items={[
                    { key: "type", label: text.type, children: address.version + " · " + text[address.kind] },
                    ...(details
                        ? (Object.keys(details) as (keyof IpDetails)[])
                              .filter((k) => details[k])
                              .map((k) => ({ key: k, label: text[k], children: details[k] }))
                        : []),
                ]}
            />
            {address.kind === "public" && (
                <>
                    <Typography.Paragraph type="secondary" style={{ marginTop: 16 }}>
                        {details ? text.source : text.notice}
                    </Typography.Paragraph>
                    {(status === "quota" || status === "failed") && <p role="alert">{text[status]}</p>}
                    {!details && status !== "quota" && (
                        <Button type="primary" loading={status === "loading"} onClick={query}>
                            {status === "failed" ? getRes().common.retry : text.lookup}
                        </Button>
                    )}
                </>
            )}
        </Modal>
    );
}

export default function IpAddress({ value }: { value: string }) {
    const { token } = theme.useToken();
    const [open, setOpen] = useState(false);
    if (!parseIp(value)) return <>{value}</>;
    return (
        <>
            <button
                type="button"
                className="admin-ip-address"
                aria-haspopup="dialog"
                aria-label={getRes().ipDetails.title + " " + value}
                style={{
                    background: "none",
                    border: 0,
                    padding: 0,
                    font: "inherit",
                    color: token.colorLink,
                    cursor: "pointer",
                    overflowWrap: "anywhere",
                    maxWidth: "100%",
                    textAlign: "start",
                }}
                onClick={() => setOpen(true)}
            >
                {value}
            </button>
            {open && <IpDialog key={value} value={value} close={() => setOpen(false)} />}
        </>
    );
}

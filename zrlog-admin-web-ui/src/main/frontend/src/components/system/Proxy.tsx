import SettingItem from "../common/SettingItem";
import LinkIcon from "@zrlog/ui/icons/link";
import SettingsSubmitBar from "../common/SettingsSubmitBar";
import { useSettingsDraft } from "../common/use-settings-draft";
import { getErrorMessage } from "../../utils/error-message";
import { Alert, Button, Descriptions, Flex, Form, Grid, theme, Typography } from "antd";
import Input from "@zrlog/ui/antd/Input";
import { useUiApp } from "@zrlog/ui/feedback";
import { useId, useEffect, useRef, useState } from "react";
import { useAxiosBaseInstance } from "../../base/AppBase";
import { getRes } from "../../utils/constants";
import SettingsSection from "../common/SettingsSection";
import AdminSettingsLayout from "../common/AdminSettingsLayout";

export type ProxyData = {
    url: string;
    noProxy: string;
    source: "environment" | "file" | "default";
    httpsSource: "environment" | "file" | "default";
    noProxySource: "environment" | "file" | "default";
    httpVariable: string;
    httpsVariable: string;
    noProxyVariable: string;
    activeUrl: string;
    activeHttpsUrl: string;
    activeNoProxy: string;
    restartRequired: boolean;
    restartMessage?: string;
    writable: boolean;
};

export const validProxyUrl = (value: string) => {
    if (!value.trim()) return true;
    // Check the original syntax before URL normalizes paths, backslashes and empty credentials.
    const host = "(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)*[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.?";
    if (!new RegExp(`^http://(?:${host}|\\[[a-f0-9:.]+\\])(?::[0-9]+)?/?$`, "i").test(value.trim())) return false;
    try {
        const url = new URL(value.trim());
        return (
            url.protocol === "http:" &&
            Boolean(url.hostname) &&
            !url.username &&
            !url.password &&
            !url.search &&
            !url.hash &&
            url.pathname === "/" &&
            url.port !== "0"
        );
    } catch {
        return false;
    }
};

export const validNoProxy = (value: string) =>
    value.split(/[,|]/).every((part) => {
        const token = part.trim();
        if (!token) return true;
        if (!/^[A-Za-z0-9.*_:[\]-]+$/.test(token) || token.includes("..") || token === ".") return false;
        if (!token.includes(":")) return true;
        try {
            const address = token.startsWith("[") && token.endsWith("]") ? token : `[${token}]`;
            return Boolean(new URL(`http://${address}/`).hostname);
        } catch {
            return false;
        }
    });

const ProxySettings = ({
    data,
    offline,
    offlineData = false,
}: {
    data: ProxyData;
    offline: boolean;
    offlineData?: boolean;
}) => {
    const res = getRes();
    const text = res.system.proxy;
    const { token } = theme.useToken();
    const axios = useAxiosBaseInstance();
    const { message } = useUiApp();
    const [form] = Form.useForm();
    const [settings, setSettings] = useState(data);
    const [saving, setSaving] = useState(false);
    const [testing, setTesting] = useState(false);
    const [failure, setFailure] = useState("");
    const pending = useRef(false);
    const formId = useId();
    const draft = useSettingsDraft(form, settings, () => setFailure(""));
    const mounted = useRef(false);
    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);
    useEffect(() => {
        setSettings(data);
        if (!draft.dirty && !pending.current) form.setFieldsValue(data);
    }, [data, form]);
    const readOnly = offline || offlineData || !settings.writable;
    const busy = saving || testing;
    const compactTest = Grid.useBreakpoint().md === false && draft.dirty;
    const hint = (variable: string) => text.environmentHint.replace("{name}", variable);
    const proxyVariables = [settings.httpVariable, settings.httpsVariable].filter(Boolean);

    const save = async (values: { url: string; noProxy: string }) => {
        if (readOnly || pending.current) return;
        pending.current = true;
        setFailure("");
        setSaving(true);
        try {
            const response = await axios.post("/api/admin/system/proxy", values);
            if (!mounted.current) return;
            if (response.data.error || !response.data.data) throw response.data;
            setSettings(response.data.data);
            form.setFieldsValue(response.data.data);
            message.success(response.data.message || res.common.operationCompleted);
        } catch (error) {
            if (mounted.current) setFailure(getErrorMessage(error, res.error.requestFailed));
        } finally {
            pending.current = false;
            if (mounted.current) setSaving(false);
        }
    };

    const test = async () => {
        if (offline || offlineData || pending.current) return;
        pending.current = true;
        setTesting(true);
        try {
            const values = await form.validateFields();
            if (!mounted.current) return;
            setFailure("");
            try {
                const response = await axios.post("/api/admin/system/proxy/test", values, { timeout: 15000 });
                if (!mounted.current) return;
                if (response.data.error || !response.data.data) throw response.data;
                message.success(response.data.message || res.common.operationCompleted);
            } catch (error) {
                if (mounted.current) setFailure(getErrorMessage(error, res.error.requestFailed));
            }
        } finally {
            pending.current = false;
            if (mounted.current) setTesting(false);
        }
    };

    return (
        <AdminSettingsLayout activeKey="proxy">
            <Flex vertical gap={token.marginLG} style={{ maxWidth: 800, paddingBottom: token.paddingLG }}>
                {settings.restartRequired && settings.restartMessage && (
                    <Alert type="warning" showIcon title={settings.restartMessage} />
                )}
                <SettingsSection title={text.active}>
                    <Descriptions
                        column={1}
                        size="small"
                        styles={{ content: { overflowWrap: "anywhere", minWidth: 0 } }}
                        items={[
                            {
                                key: "http",
                                label: "HTTP",
                                children: settings.activeUrl ? (
                                    <Typography.Text style={{ overflowWrap: "anywhere" }}>
                                        {settings.activeUrl}
                                    </Typography.Text>
                                ) : (
                                    text.disabled
                                ),
                            },
                            {
                                key: "https",
                                label: "HTTPS",
                                children: settings.activeHttpsUrl ? (
                                    <Typography.Text style={{ overflowWrap: "anywhere" }}>
                                        {settings.activeHttpsUrl}
                                    </Typography.Text>
                                ) : (
                                    text.disabled
                                ),
                            },
                            {
                                key: "bypass",
                                label: text.noProxy,
                                children: settings.activeNoProxy || text.loopbackOnly,
                            },
                        ]}
                    />
                </SettingsSection>
                <SettingsSection title={text.configuration} divided>
                    <Flex vertical gap={token.margin}>
                        <Alert type="info" showIcon title={text.restartHint} />
                        {!settings.writable && <Alert type="warning" showIcon title={text.readOnly} />}
                        {failure && <Alert type="error" showIcon title={failure} role="alert" />}
                        <Form form={form} layout="vertical" id={formId} initialValues={settings} onFinish={save}>
                            <SettingItem
                                name="url"
                                label={text.url}
                                description={
                                    <>
                                        {text.urlHint}
                                        {proxyVariables.length > 0 && (
                                            <span style={{ display: "block" }}>{hint(proxyVariables.join(" / "))}</span>
                                        )}
                                    </>
                                }
                                rules={[
                                    {
                                        validator: (_, value) =>
                                            validProxyUrl(value || "")
                                                ? Promise.resolve()
                                                : Promise.reject(new Error(text.invalidUrl)),
                                    },
                                ]}
                            >
                                <Input
                                    disabled={readOnly || busy}
                                    maxLength={2048}
                                    placeholder="http://proxy.example.com:3128"
                                />
                            </SettingItem>
                            <SettingItem
                                name="noProxy"
                                label={text.noProxy}
                                description={
                                    <>
                                        {text.noProxyHint}
                                        {settings.noProxyVariable && (
                                            <span style={{ display: "block" }}>{hint(settings.noProxyVariable)}</span>
                                        )}
                                    </>
                                }
                                rules={[
                                    {
                                        validator: (_, value: string) => {
                                            const valid = validNoProxy(value || "");
                                            return valid
                                                ? Promise.resolve()
                                                : Promise.reject(new Error(text.invalidNoProxy));
                                        },
                                    },
                                ]}
                            >
                                <Input
                                    disabled={readOnly || busy}
                                    maxLength={4096}
                                    placeholder=".example.com,*.internal"
                                />
                            </SettingItem>
                            <SettingsSubmitBar
                                {...draft}
                                formId={formId}
                                loading={saving}
                                disabled={readOnly || busy}
                                actions={
                                    <Button
                                        onClick={() => {
                                            void test().catch(() => undefined);
                                        }}
                                        htmlType="button"
                                        aria-label={text.test}
                                        title={text.test}
                                        icon={compactTest ? <LinkIcon size={18} /> : undefined}
                                        loading={testing}
                                        disabled={offline || offlineData || busy}
                                    >
                                        {!compactTest && text.test}
                                    </Button>
                                }
                            />
                            <Typography.Paragraph
                                type="secondary"
                                style={{ marginTop: token.marginSM, marginBottom: 0 }}
                            >
                                {text.testHint}
                            </Typography.Paragraph>
                        </Form>
                    </Flex>
                </SettingsSection>
                <details>
                    <summary style={{ cursor: "pointer", color: token.colorLink }}>{text.manualSetup}</summary>
                    <div style={{ marginTop: token.marginSM }}>
                        <Typography.Paragraph type="secondary">{text.recoveryHint}</Typography.Paragraph>
                        <pre style={{ overflowX: "auto", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                            {
                                "network.proxy.url=http://proxy.example.com:3128\nnetwork.proxy.noProxy=.example.com,*.internal"
                            }
                        </pre>
                        <Typography.Paragraph type="secondary">{text.precedenceHint}</Typography.Paragraph>
                    </div>
                </details>
            </Flex>
        </AdminSettingsLayout>
    );
};

export default ProxySettings;

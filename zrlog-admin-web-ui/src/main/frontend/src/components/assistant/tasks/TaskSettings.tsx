import SettingItem from "../../common/SettingItem";
import SettingsSection from "../../common/SettingsSection";
import { Alert, Button, Collapse, Drawer, InputNumber, Space, Spin, Typography } from "antd";
import Popconfirm from "@zrlog/ui/antd/Popconfirm";
import { useAssistantSettingsStyles } from "./settings-styles";
import Switch from "@zrlog/ui/antd/Switch";
import CloseIcon from "@zrlog/ui/icons/close";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatLabelValue, getBackendServerUrl, getRes } from "../../../utils/constants";
import { formatDateTime } from "../../../utils/date-time";
import type { Request, Settings, SettingsPage } from "./types";
import ExternalTriggerGuide from "./ExternalTriggerGuide";

export default function TaskSettings({
    request,
    disabled,
    initialPage,
}: {
    request: Request;
    disabled: boolean;
    initialPage?: SettingsPage;
}) {
    const [page, setPage] = useState<SettingsPage | undefined>(initialPage);
    const [busy, setBusy] = useState(false);
    const [loadError, setLoadError] = useState<string>();
    const [secret, setSecret] = useState<string>();
    const [budget, setBudget] = useState<number | null>(null);
    const [examplesOpen, setExamplesOpen] = useState(false);
    const examplesTrigger = useRef<HTMLButtonElement>(null);
    const res = getRes().websiteAssistant;
    const { styles } = useAssistantSettingsStyles();
    const load = useCallback(async () => {
        setLoadError(undefined);
        try {
            setPage(await request<SettingsPage>("settings"));
        } catch (error) {
            setLoadError(error instanceof Error ? error.message : res.failedRequest);
            throw error;
        }
    }, [request, res.failedRequest]);
    useEffect(() => {
        if (initialPage) setPage(initialPage);
        else void load().catch(() => undefined);
    }, [load, initialPage]);
    const change = async (path: string, extra: Record<string, unknown> = {}) => {
        if (!page || busy || disabled) return false;
        setBusy(true);
        try {
            const result = await request<Settings | { token: string; settings: Settings }>(path, {
                revision: page.settings.revision,
                ...extra,
            });
            setSecret("token" in result ? result.token : undefined);
            await load();
            return true;
        } catch {
            /* The request boundary displays the error. */
            return false;
        } finally {
            setBusy(false);
        }
    };
    if (!page)
        return (
            <Space>
                {loadError ? <Alert type="error" showIcon title={loadError} /> : <Spin />}
                <Button onClick={() => void load().catch(() => undefined)}>{getRes().common.refresh}</Button>
            </Space>
        );
    const settings = page.settings;
    const endpoint = new URL(
        settings.triggerPath.replace(/^\//, ""),
        new URL(getBackendServerUrl(), window.location.origin)
    ).href;
    const example = `curl --request POST '${endpoint.replace(/'/g, "'\\''")}' \\\n  --header "Authorization: Bearer ${
        secret ?? "$ZRLOG_ASSISTANT_TASK_TOKEN"
    }"`;
    return (
        <SettingsSection title={res.execution}>
            {loadError && <Alert type="error" showIcon title={loadError} />}
            {settings.faas ? (
                <Alert type="info" showIcon title={res.faas} />
            ) : (
                <SettingItem
                    label={res.internalEnabled}
                    valuePropName="checked"
                    description={
                        <>
                            {res.internalHelp}
                            <span style={{ display: "block" }}>
                                {formatLabelValue(
                                    res.healthInternal,
                                    page.internal ? formatDateTime(page.internal.startedAt) : res.never
                                )}
                            </span>
                        </>
                    }
                >
                    <Switch
                        className={styles.toggle}
                        checked={settings.internalEnabled}
                        disabled={busy || disabled}
                        aria-label={res.internalEnabled}
                        onChange={(internalEnabled) => void change("settings/save", { ...settings, internalEnabled })}
                    />
                </SettingItem>
            )}
            {!!page.external?.result?.insufficientBudgetTaskIds?.length && (
                <Alert
                    type="warning"
                    showIcon
                    title={res.insufficientBudget.replace(
                        "{seconds}",
                        String(page.external.result.requiredBudgetSeconds)
                    )}
                />
            )}
            <Collapse
                ghost
                className={styles.disclosures}
                expandIconPlacement="end"
                defaultActiveKey={settings.faas || settings.externalEnabled ? ["external"] : []}
                items={[
                    {
                        key: "external",
                        label: (
                            <div className={styles.label}>
                                <Typography.Text style={{ fontWeight: 500 }}>{res.externalTrigger}</Typography.Text>
                                <p className={styles.help}>
                                    {!settings.tokenConfigured
                                        ? res.tokenMissingHelp
                                        : page.external
                                        ? formatLabelValue(res.healthExternal, formatDateTime(page.external.startedAt))
                                        : res.externalHelp}
                                </p>
                            </div>
                        ),
                        extra: (
                            <span
                                onClick={(event) => event.stopPropagation()}
                                onKeyDown={(event) => event.stopPropagation()}
                            >
                                <Switch
                                    className={styles.toggle}
                                    checked={settings.externalEnabled}
                                    disabled={busy || disabled || !settings.tokenConfigured}
                                    aria-label={res.externalTrigger}
                                    onChange={(externalEnabled) =>
                                        void change("settings/save", { ...settings, externalEnabled })
                                    }
                                />
                            </span>
                        ),
                        children: (
                            <div className={styles.externalFields}>
                                <SettingItem
                                    label={
                                        <Space wrap>
                                            {res.token}
                                            <Typography.Text type="secondary">
                                                {settings.tokenConfigured ? res.tokenConfigured : res.tokenMissing}
                                            </Typography.Text>
                                        </Space>
                                    }
                                    description={res.tokenHelp}
                                >
                                    <Space wrap>
                                        <Popconfirm
                                            title={res.rotateHelp}
                                            okText={res.rotate}
                                            cancelText={getRes().common.cancel}
                                            onConfirm={() => change("token/rotate")}
                                        >
                                            <Button disabled={disabled || busy}>{res.rotate}</Button>
                                        </Popconfirm>
                                        <Popconfirm
                                            title={res.revokeHelp}
                                            okText={res.revoke}
                                            cancelText={getRes().common.cancel}
                                            onConfirm={() => change("token/revoke")}
                                        >
                                            <Button danger disabled={disabled || busy || !settings.tokenConfigured}>
                                                {res.revoke}
                                            </Button>
                                        </Popconfirm>
                                    </Space>
                                </SettingItem>
                                {secret && (
                                    <Alert
                                        type="warning"
                                        showIcon
                                        title={res.tokenOnce}
                                        description={
                                            <Typography.Paragraph
                                                copyable
                                                style={{ overflowWrap: "anywhere", marginBottom: 0 }}
                                            >
                                                {secret}
                                            </Typography.Paragraph>
                                        }
                                        closable={{ closeIcon: true, "aria-label": getRes().common.close }}
                                        onClose={() => setSecret(undefined)}
                                    />
                                )}
                                <SettingItem
                                    stacked
                                    label={
                                        <Space wrap>
                                            {res.endpoint}
                                            <Button
                                                ref={examplesTrigger}
                                                type="link"
                                                size="small"
                                                onClick={() => setExamplesOpen(true)}
                                            >
                                                {res.example}
                                            </Button>
                                        </Space>
                                    }
                                >
                                    <Typography.Paragraph
                                        copyable
                                        style={{ overflowWrap: "anywhere", marginBottom: 0 }}
                                    >
                                        {endpoint}
                                    </Typography.Paragraph>
                                </SettingItem>
                                <SettingItem
                                    label={res.externalBudget}
                                    htmlFor="assistant-trigger-budget"
                                    description={
                                        <span id="assistant-trigger-budget-help">{res.externalBudgetHelp}</span>
                                    }
                                >
                                    <Space wrap>
                                        <InputNumber
                                            id="assistant-trigger-budget"
                                            aria-describedby="assistant-trigger-budget-help"
                                            min={10}
                                            max={660}
                                            precision={0}
                                            disabled={busy || disabled}
                                            value={budget ?? settings.externalBudgetSeconds}
                                            onChange={(value) => setBudget(value)}
                                        />
                                        <Button
                                            disabled={
                                                busy ||
                                                disabled ||
                                                budget === null ||
                                                budget === settings.externalBudgetSeconds
                                            }
                                            onClick={async () => {
                                                if (
                                                    await change("settings/save", {
                                                        ...settings,
                                                        externalBudgetSeconds: budget,
                                                    })
                                                )
                                                    setBudget(null);
                                            }}
                                        >
                                            {res.saveSettings}
                                        </Button>
                                    </Space>
                                </SettingItem>
                            </div>
                        ),
                    },
                ]}
            />
            <Drawer
                title={res.example}
                open={examplesOpen}
                onClose={() => {
                    setExamplesOpen(false);
                    // Restore focus after the closing drawer releases its focus trap.
                    requestAnimationFrame(() => examplesTrigger.current?.focus({ preventScroll: true }));
                }}
                focusable={{ focusTriggerAfterClose: false }}
                closable={{ placement: "end", closeIcon: <CloseIcon />, "aria-label": getRes().common.close }}
                size={800}
                destroyOnHidden
            >
                <ExternalTriggerGuide endpoint={endpoint} curlExample={example} />
            </Drawer>
        </SettingsSection>
    );
}

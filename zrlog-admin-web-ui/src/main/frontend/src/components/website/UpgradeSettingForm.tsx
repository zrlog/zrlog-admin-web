import SettingItem from "../common/SettingItem";
import { confirmSettingsLeave } from "../common/settings-leave";
import { useSettingsDraft } from "../common/use-settings-draft";
import Switch from "@zrlog/ui/antd/Switch";
import { useUiApp, useUiMessage } from "@zrlog/ui/feedback";
import RefreshIcon from "@zrlog/ui/icons/refresh";
import Button from "antd/es/button";
import { getRealRouteUrl, getRes } from "../../utils/constants";
import Form from "antd/es/form";
import Select from "antd/es/select";

import { theme } from "antd";
import { useId, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Upgrade } from "./index";
import { useAxiosBaseInstance } from "../../base/AppBase";
import { ApiResponse, UpgradeData } from "../../type";
import axios, { AxiosResponse, CancelTokenSource } from "axios";
import UpgradeContent from "../upgrade-content";
import { useResponsiveFormLayout } from "../../utils/responsive-form";
import UpgradeSourceSetting from "./UpgradeSourceSetting";
import { useSettingsRefresh } from "../common/SettingsSubmitBar";
import WebsiteSubmitBar from "./WebsiteSubmitBar";
import { hasAction } from "../../utils/account-access";

const layout = {
    labelCol: { span: 8 },
    wrapperCol: { span: 16 },
};

const UpgradeSettingForm = ({
    data,
    offlineData,
    offline,
    onSubmit,
    loading,
}: {
    data: Upgrade;
    offlineData: boolean;
    offline: boolean;
    loading?: boolean;
    onSubmit: (data: Upgrade) => void;
}) => {
    const { refreshing, disabled: actionsDisabled } = useSettingsRefresh(offline, offlineData);
    const canUpgrade = hasAction("system.manage");
    const [repositoryLoading, setRepositoryLoading] = useState(false);
    const [checking, setChecking] = useState<boolean>(false);
    const { modal } = useUiApp();
    const [messageApi, contextHolder] = useUiMessage({ maxCount: 3 });
    const { token } = theme.useToken();

    const [state, setState] = useState<Upgrade>(data);
    const [form] = Form.useForm();

    const navigate = useNavigate();
    const axiosInstance = useAxiosBaseInstance();
    const cancelTokenSource = useRef<CancelTokenSource | null>(null);
    const formId = useId();
    const draft = useSettingsDraft(
        form,
        data,
        () => setState(data),
        state.updateSource !== undefined && state.updateSource !== (data.updateSource ?? data.sourceSettings?.source)
    );
    const { formLayout, narrow, screens } = useResponsiveFormLayout(layout);
    const formItemStyle = narrow ? { marginBottom: token.marginMD } : undefined;

    const checkNewVersion = async () => {
        if (checking || loading || !canUpgrade || offline || offlineData) {
            return;
        }
        setChecking(true);
        try {
            const source = axios.CancelToken.source();
            cancelTokenSource.current = source;
            const { data }: AxiosResponse<ApiResponse<UpgradeData>> = await axiosInstance.get("/api/admin/upgrade", {
                params: { fetch: true },
                cancelToken: source.token,
            });
            if (data.data.upgrade && data.data.version) {
                modal.info({
                    width: narrow ? "calc(100vw - 32px)" : 682,
                    title: getRes().upgrade.detectedVersion,
                    content: (
                        <div
                            style={{
                                maxHeight: narrow ? "60vh" : "62vh",
                                overflowY: "auto",
                                paddingRight: narrow ? 0 : 4,
                            }}
                        >
                            <UpgradeContent data={data.data} />
                        </div>
                    ),
                    closable: true,
                    okText: getRes().upgrade.doUpgrade,
                    onOk: () => {
                        if (confirmSettingsLeave()) navigate(getRealRouteUrl("/upgrade"), { replace: true });
                    },
                });
            } else {
                if (data.error === 0) {
                    setChecking(false);
                    await messageApi.info(data.message);
                }
            }
        } catch {
            // The shared request interceptor reports failures; cancelled checks need no message.
        } finally {
            setChecking(false);
        }
    };

    useEffect(() => {
        setState(data);
        form.setFieldsValue(data);
    }, [data, form]);

    useEffect(() => {
        return () => {
            if (cancelTokenSource.current) {
                cancelTokenSource.current.cancel();
            }
        };
    }, []);

    if (screens.md === undefined) {
        return <></>;
    }

    return (
        <Form
            id={formId}
            form={form}
            {...formLayout}
            disabled={offline || offlineData || loading}
            initialValues={data}
            onValuesChange={(_k, v) => setState({ ...state, ...v })}
            onFinish={(nv) => {
                if (offline || offlineData || loading || repositoryLoading) return;
                onSubmit({
                    autoUpgradeVersion: data.scheduleManaged ? data.autoUpgradeVersion : nv.autoUpgradeVersion,
                    upgradePreview: nv.upgradePreview,
                    ...(state.updateSource === undefined ? {} : { updateSource: state.updateSource }),
                });
            }}
        >
            {contextHolder}
            {data.scheduleManaged ? (
                <SettingItem stacked label={getRes().websiteUpgrade.autoCheckCycle} style={formItemStyle}>
                    <Button
                        disabled={offline || offlineData}
                        block={narrow}
                        style={
                            narrow
                                ? {
                                      whiteSpace: "normal",
                                      height: "auto",
                                      minHeight: token.controlHeight,
                                      paddingBlock: token.paddingXS,
                                      lineHeight: token.lineHeight,
                                      textAlign: "left",
                                  }
                                : undefined
                        }
                        onClick={() => {
                            if (confirmSettingsLeave()) navigate(getRealRouteUrl("/assistant/system"));
                        }}
                    >
                        {getRes().websiteUpgrade.manageUpdates}
                    </Button>
                </SettingItem>
            ) : (
                <SettingItem
                    name="autoUpgradeVersion"
                    label={getRes().websiteUpgrade.autoCheckCycle}
                    style={formItemStyle}
                >
                    <Select
                        options={[
                            {
                                label: getRes().websiteUpgrade.cycle.oneDay,
                                value: 86400,
                            },
                            {
                                label: getRes().websiteUpgrade.cycle.oneWeek,
                                value: 604800,
                            },
                            {
                                label: getRes().websiteUpgrade.cycle.halfMonth,
                                value: 1296000,
                            },
                            {
                                label: getRes().websiteUpgrade.cycle.never,
                                value: -1,
                            },
                        ]}
                    ></Select>
                </SettingItem>
            )}
            <SettingItem
                valuePropName="checked"
                name="upgradePreview"
                label={getRes().websiteUpgrade.previewVersionCheck}
                style={formItemStyle}
            >
                <Switch />
            </SettingItem>

            <SettingItem
                label={data.sourceSettings?.label}
                description={data.sourceSettings?.description}
                style={formItemStyle}
            >
                <UpgradeSourceSetting
                    data={data}
                    value={state.updateSource}
                    onChange={(updateSource) => setState((current) => ({ ...current, updateSource }))}
                    onLoadingChange={setRepositoryLoading}
                    disabled={offline || offlineData || !!loading}
                    preview={!!state.upgradePreview}
                />
            </SettingItem>
            <WebsiteSubmitBar
                {...draft}
                formId={formId}
                loading={loading}
                refreshing={refreshing}
                disabled={actionsDisabled || repositoryLoading}
                actions={
                    canUpgrade && (
                        <Button
                            htmlType="button"
                            aria-label={getRes().upgrade.check}
                            title={narrow ? getRes().upgrade.check : undefined}
                            icon={<RefreshIcon />}
                            styles={{ icon: { fontSize: 18 } }}
                            disabled={actionsDisabled || !!loading}
                            loading={checking}
                            onClick={checkNewVersion}
                        >
                            {!narrow && getRes().upgrade.check}
                        </Button>
                    )
                }
            />
        </Form>
    );
};

export default UpgradeSettingForm;

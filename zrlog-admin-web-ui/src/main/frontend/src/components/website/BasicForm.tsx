import SettingItem from "../common/SettingItem";
import SettingsSection from "../common/SettingsSection";
import { useSettingsDraft } from "../common/use-settings-draft";
import Input from "@zrlog/ui/antd/Input";
import { useUiMessage } from "@zrlog/ui/feedback";
import AiWritingIcon from "@zrlog/ui/icons/ai-writing";
import { isModuleEnabled } from "../../utils/module-capabilities";
import Form from "antd/es/form";

import TextArea from "antd/es/input/TextArea";
import Button from "antd/es/button";
import { getRes } from "../../utils/constants";
import { useId, useEffect, useState } from "react";
import { Basic } from "./index";
import FaviconUpload from "./FaviconUpload";
import { useAxiosBaseInstance } from "../../base/AppBase";

import { getAppState } from "../../base/ConfigProviderApp";
import { useResponsiveFormLayout } from "../../utils/responsive-form";
import { useSettingsRefresh } from "../common/SettingsSubmitBar";
import WebsiteSubmitBar from "./WebsiteSubmitBar";

const layout = {
    labelCol: { span: 8 },
    wrapperCol: { span: 16 },
};

const BasicForm = ({
    data,
    offlineData,
    offline,
    onSubmit,
    loading,
}: {
    data: Basic;
    offlineData: boolean;
    offline: boolean;
    loading?: boolean;
    onSubmit: (data: Basic) => void;
}) => {
    const [state, setState] = useState<Basic>(data);
    const [optimizingDescription, setOptimizingDescription] = useState(false);
    const [form] = Form.useForm();
    const axiosInstance = useAxiosBaseInstance();
    const [messageApi, contextHolder] = useUiMessage({ maxCount: 3 });
    const formId = useId();
    const draft = useSettingsDraft(
        form,
        data,
        () => setState(data),
        (state.favicon_ico_base64 ?? "") !== (data.favicon_ico_base64 ?? "")
    );
    const actionState = useSettingsRefresh(offline, offlineData);
    const { formLayout } = useResponsiveFormLayout(layout);

    useEffect(() => {
        setState(data);
        form.setFieldsValue(data);
    }, [data]);

    const optimizeDescription = async () => {
        try {
            setOptimizingDescription(true);
            const values = {
                ...state,
                ...form.getFieldsValue(),
            };
            const { data } = await axiosInstance.post("/api/admin/website/description/optimize", values);
            if (data.error) {
                await messageApi.error(data.message);
                return;
            }
            const description = data.data.description;
            const nextState = {
                ...values,
                description,
            };
            setState(nextState);
            form.setFieldsValue({
                description,
            });
            await messageApi.success(getRes().website.descriptionOptimizeSuccess);
        } catch (e) {
            await messageApi.error(e instanceof Error ? e.message : getRes().error.unknown);
        } finally {
            setOptimizingDescription(false);
        }
    };

    return (
        <>
            {contextHolder}
            <Form
                id={formId}
                form={form}
                {...formLayout}
                disabled={offline || offlineData || loading}
                initialValues={data}
                onValuesChange={(_k, v) => setState((prevState) => ({ ...prevState, ...v }))}
                onFinish={(nv) => onSubmit({ ...state, ...nv })}
            >
                <SettingsSection title={getRes().website.identity}>
                    <SettingItem name="title" label={getRes().title} rules={[{ required: true }]}>
                        <Input placeholder="" showCount={true} maxLength={128} />
                    </SettingItem>
                    <SettingItem name="second_title" label={getRes().subTitle}>
                        <Input placeholder="" showCount={true} maxLength={128} />
                    </SettingItem>
                    <SettingItem name="author" label={getRes().author}>
                        <Input placeholder="" showCount={true} maxLength={128} />
                    </SettingItem>
                    <SettingItem
                        name="favicon_ico_base64"
                        label={`${getRes().favicon}`}
                        description={getRes().website.faviconTip}
                    >
                        <FaviconUpload
                            disabled={offline || offlineData || loading}
                            url={state.favicon_ico_base64}
                            onChange={(e) => {
                                setState({ ...state, favicon_ico_base64: e ? e : "" });
                            }}
                        />
                    </SettingItem>
                </SettingsSection>
                <SettingsSection divided title={getRes().website.discovery}>
                    <SettingItem
                        stacked
                        name="keywords"
                        label={getRes().keywords}
                        description={getRes().website.keywordsTip}
                    >
                        <TextArea showCount={true} rows={2} maxLength={160} />
                    </SettingItem>
                    <SettingItem
                        stacked
                        htmlFor="description"
                        label={getRes().website.description}
                        description={getRes().website.descriptionTip}
                    >
                        <Form.Item name="description" noStyle>
                            <TextArea showCount={true} rows={5} maxLength={160} />
                        </Form.Item>
                        {isModuleEnabled("ai") && (
                            <Button
                                type="link"
                                size="small"
                                icon={<AiWritingIcon />}
                                style={{ padding: 0, height: "auto", marginTop: 4, color: getAppState().colorPrimary }}
                                disabled={offline || offlineData || loading}
                                loading={optimizingDescription}
                                onClick={optimizeDescription}
                            >
                                {getRes().website.optimizeDescription}
                            </Button>
                        )}
                    </SettingItem>
                </SettingsSection>
                <WebsiteSubmitBar {...draft} formId={formId} loading={loading} {...actionState} />
            </Form>
        </>
    );
};

export default BasicForm;

import SettingItem from "../common/SettingItem";
import { useSettingsDraft } from "../common/use-settings-draft";
import { Alert, Space, theme } from "antd";
import Switch from "@zrlog/ui/antd/Switch";
import { isModuleEnabled } from "../../utils/module-capabilities";
import { Link } from "react-router-dom";
import { USER_ROUTES } from "../../utils/account-page-routes";
import Form from "antd/es/form";

import { useId, useEffect } from "react";
import { getRealRouteUrl, getRes } from "../../utils/constants";
import { FeatureLab } from "./index";
import { useResponsiveFormLayout } from "../../utils/responsive-form";
import WebsiteSubmitBar from "./WebsiteSubmitBar";

const layout = {
    labelCol: { span: 8 },
    wrapperCol: { span: 16 },
};

const FeatureLabForm = ({
    data,
    offlineData,
    offline,
    onSubmit,
    loading,
}: {
    data: FeatureLab;
    offlineData: boolean;
    offline: boolean;
    onSubmit: (data: FeatureLab) => void;
    loading?: boolean;
}) => {
    const [form] = Form.useForm();
    const formId = useId();
    const draft = useSettingsDraft(form, data);
    const { formLayout } = useResponsiveFormLayout(layout);
    const { token } = theme.useToken();

    useEffect(() => {
        form.setFieldsValue(data);
    }, [data, form]);

    return (
        <Form
            id={formId}
            {...formLayout}
            form={form}
            disabled={offline || offlineData || loading}
            initialValues={data}
            onFinish={(values) => onSubmit({ ...data, ...values })}
        >
            <Alert
                type="warning"
                showIcon
                message={getRes().websiteLab.notice}
                style={{ marginBottom: token.margin }}
            />
            <SettingItem
                valuePropName="checked"
                name="feature_resource_reference_enabled"
                label={getRes().websiteLab.resourceReference}
                description={getRes().websiteLab.resourceReferenceTip}
            >
                <Switch />
            </SettingItem>
            <SettingItem
                valuePropName="checked"
                name="feature_article_extension_filter_enabled"
                label={getRes().websiteLab.articleExtensionFilter}
                description={getRes().websiteLab.articleExtensionFilterTip}
            >
                <Switch />
            </SettingItem>
            <SettingItem
                valuePropName="checked"
                name="feature_article_arrangement_enabled"
                label={getRes().websiteLab.articleArrangement}
                htmlFor="lab-article-arrangement"
                description={getRes().websiteLab.articleArrangementTip}
            >
                <Switch id="lab-article-arrangement" />
            </SettingItem>
            {isModuleEnabled("access") && (
                <>
                    <SettingItem
                        valuePropName="checked"
                        name="feature_webhook_enabled"
                        label={getRes().websiteLab.webhook}
                        description={getRes().websiteLab.webhookTip}
                    >
                        <Switch />
                    </SettingItem>
                    <Space wrap>
                        <Link to={getRealRouteUrl(USER_ROUTES.tokens)}>{getRes().oauth.personalTokens.title}</Link>
                        <Link to={getRealRouteUrl("/website/webhook")}>{getRes().websiteWebhook.legacyTokens}</Link>
                    </Space>
                </>
            )}
            <SettingItem
                valuePropName="checked"
                name="feature_personal_data_enabled"
                label={getRes().websiteLab.personalData}
                description={getRes().websiteLab.personalDataTip}
            >
                <Switch />
            </SettingItem>

            <WebsiteSubmitBar {...draft} formId={formId} loading={loading} disabled={offline || offlineData} />
        </Form>
    );
};

export default FeatureLabForm;

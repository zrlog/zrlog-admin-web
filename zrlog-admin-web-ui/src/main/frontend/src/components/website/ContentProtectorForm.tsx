import SettingItem from "../common/SettingItem";
import { useSettingsDraft } from "../common/use-settings-draft";
import Switch from "@zrlog/ui/antd/Switch";
import Input from "@zrlog/ui/antd/Input";
import Form from "antd/es/form";

import { Select } from "antd";
import { useId, useEffect } from "react";
import { getRes } from "../../utils/constants";
import { ContentProtector } from "./index";
import { useResponsiveFormLayout } from "../../utils/responsive-form";
import WebsiteSubmitBar from "./WebsiteSubmitBar";

const layout = {
    labelCol: { span: 8 },
    wrapperCol: { span: 16 },
};

const LICENSE_TYPES = [
    "ALL_RIGHTS_RESERVED",
    "CC_BY_4_0",
    "CC_BY_SA_4_0",
    "CC_BY_ND_4_0",
    "CC_BY_NC_4_0",
    "CC_BY_NC_SA_4_0",
    "CC_BY_NC_ND_4_0",
] as const;

const ContentProtectorForm = ({
    data,
    offlineData,
    offline,
    onSubmit,
    loading,
}: {
    data: ContentProtector;
    offlineData: boolean;
    offline: boolean;
    onSubmit: (data: ContentProtector) => void;
    loading?: boolean;
}) => {
    const [form] = Form.useForm();
    const formId = useId();
    const draft = useSettingsDraft(form, data);
    const { formLayout } = useResponsiveFormLayout(layout);
    const licenseOptions = LICENSE_TYPES.map((licenseType) => ({
        label: getRes().websiteContentProtector.licenseTypes[licenseType],
        value: licenseType,
    }));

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
            <SettingItem
                valuePropName="checked"
                name="content_protector_enabled"
                label={getRes().websiteContentProtector.copyrightNotice}
            >
                <Switch />
            </SettingItem>
            <SettingItem
                wideControl
                name="content_protector_license_type"
                label={getRes().websiteContentProtector.licenseType}
            >
                <Select options={licenseOptions} />
            </SettingItem>
            <SettingItem
                stacked
                name="content_protector_template"
                label={getRes().websiteContentProtector.template}
                description={getRes().websiteContentProtector.templateTip}
            >
                <Input.TextArea rows={8} />
            </SettingItem>

            <WebsiteSubmitBar {...draft} formId={formId} loading={loading} disabled={offline || offlineData} />
        </Form>
    );
};

export default ContentProtectorForm;

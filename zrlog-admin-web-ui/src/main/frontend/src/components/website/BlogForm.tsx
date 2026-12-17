import SettingItem from "../common/SettingItem";
import { useSettingsDraft } from "../common/use-settings-draft";
import Switch from "@zrlog/ui/antd/Switch";
import Input from "@zrlog/ui/antd/Input";
import Form from "antd/es/form";

import { getRes } from "../../utils/constants";
import { useId, useEffect, useState } from "react";
import { Blog } from "./index";
import TextArea from "antd/es/input/TextArea";
import { useResponsiveFormLayout } from "../../utils/responsive-form";
import WebsiteSubmitBar from "./WebsiteSubmitBar";

const layout = {
    labelCol: { span: 8 },
    wrapperCol: { span: 16 },
};

const BlogForm = ({
    data,
    offlineData,
    offline,
    onSubmit,
    loading,
}: {
    data: Blog;
    offlineData: boolean;
    offline?: boolean;
    loading?: boolean;
    onSubmit: (data: Blog) => void;
}) => {
    const [state, setState] = useState<Blog>(data);
    const [form] = Form.useForm();
    const formId = useId();
    const draft = useSettingsDraft(form, data, () => setState(data));
    const { formLayout } = useResponsiveFormLayout(layout);

    useEffect(() => {
        setState(data);
        form.setFieldsValue(data);
    }, [data]);

    return (
        <Form
            id={formId}
            form={form}
            {...formLayout}
            initialValues={data}
            disabled={offline || offlineData || loading}
            onValuesChange={(_k, v) => setState({ ...state, ...v })}
            onFinish={(nv) => onSubmit({ ...state, ...nv })}
        >
            <SettingItem
                stacked
                name="host"
                label={getRes().websiteBlog.host}
                description={getRes().websiteBlog.hostTip}
            >
                <Input placeholder="" />
            </SettingItem>
            <SettingItem valuePropName="checked" name="generator_html_status" label={getRes().websiteBlog.staticPages}>
                <Switch />
            </SettingItem>
            <SettingItem
                valuePropName="checked"
                name="disable_comment_status"
                label={getRes().websiteBlog.commentDisabled}
                description={getRes().websiteBlog.commentDisabledTip}
            >
                <Switch />
            </SettingItem>
            <SettingItem valuePropName="checked" name="article_thumbnail_status" label={getRes().websiteBlog.cover}>
                <Switch />
            </SettingItem>
            <SettingItem
                stacked
                name="system_notification"
                label={getRes().websiteBlog.systemNotify}
                description={getRes().websiteBlog.systemNotifyTip}
            >
                <TextArea />
            </SettingItem>

            <WebsiteSubmitBar {...draft} formId={formId} loading={loading} disabled={offline || offlineData} />
        </Form>
    );
};

export default BlogForm;

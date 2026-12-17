import SettingItem from "../common/SettingItem";
import { useSettingsDraft } from "../common/use-settings-draft";
import Switch from "@zrlog/ui/antd/Switch";
import InputNumber from "@zrlog/ui/antd/InputNumber";
import { isModuleEnabled } from "../../utils/module-capabilities";
import Form from "antd/es/form";

import { Select } from "antd";
import { useId, useEffect } from "react";
import { getRes } from "../../utils/constants";
import { ArticleEditSetting } from "./index";
import { editorLang } from "@zrlog/editor/dist/editor/lang/editor-lang";
import { getAppState } from "../../base/ConfigProviderApp";
import { useResponsiveFormLayout } from "../../utils/responsive-form";
import WebsiteSubmitBar from "./WebsiteSubmitBar";

const layout = {
    labelCol: { span: 8 },
    wrapperCol: { span: 16 },
};

const ARTICLE_COVER_ASPECT_RATIO_OPTIONS = ["16:9", "4:3", "3:2", "1:1", "21:9"].map((ratio) => ({
    label: ratio,
    value: ratio,
}));

const ArticleEditForm = ({
    data,
    offlineData,
    offline,
    onSubmit,
    loading,
}: {
    data: ArticleEditSetting;
    offlineData: boolean;
    offline: boolean;
    onSubmit: (data: ArticleEditSetting) => void;
    loading?: boolean;
}) => {
    const [form] = Form.useForm();
    const formId = useId();
    const draft = useSettingsDraft(form, data);
    const { formLayout } = useResponsiveFormLayout(layout);
    const autoSaveIntervalOptions = [2, 5, 10].map((seconds) => ({
        label: getRes().websiteArticleEdit.autoSaveIntervalOption.replace("{seconds}", `${seconds}`),
        value: seconds,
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
                name="article_auto_digest_length"
                label={getRes().websiteArticleEdit.autoDigestLength}
                description={getRes().websiteArticleEdit.autoDigestLengthTip}
            >
                <InputNumber
                    suffix={editorLang[getAppState().lang].wordsCount}
                    max={99999}
                    type={"number"}
                    min={-1}
                    placeholder=""
                />
            </SettingItem>
            <SettingItem
                name="article_edit_auto_save_interval"
                label={getRes().websiteArticleEdit.autoSaveInterval}
                description={getRes().websiteArticleEdit.autoSaveIntervalTip}
            >
                <Select options={autoSaveIntervalOptions} />
            </SettingItem>
            <SettingItem
                name="article_cover_aspect_ratio"
                label={getRes().websiteArticleEdit.coverAspectRatio}
                description={getRes().websiteArticleEdit.coverAspectRatioTip}
            >
                <Select options={ARTICLE_COVER_ASPECT_RATIO_OPTIONS} />
            </SettingItem>
            <SettingItem
                valuePropName="checked"
                name="article_editor_link_preview_enabled"
                label={getRes().websiteArticleEdit.linkPreview}
                description={getRes().websiteArticleEdit.linkPreviewTip}
            >
                <Switch />
            </SettingItem>
            {isModuleEnabled("ai") && (
                <SettingItem
                    valuePropName="checked"
                    name="article_publish_check_enabled"
                    label={getRes().websiteArticleEdit.publishCheck}
                    description={getRes().websiteArticleEdit.publishCheckTip}
                >
                    <Switch />
                </SettingItem>
            )}

            <WebsiteSubmitBar {...draft} formId={formId} loading={loading} disabled={offline || offlineData} />
        </Form>
    );
};

export default ArticleEditForm;

import SettingItem from "./common/SettingItem";
import SettingsSection from "./common/SettingsSection";
import HistoryIcon from "@zrlog/ui/icons/history";
import { getErrorMessage } from "../utils/error-message";
import { Alert, Button, Form, Select, theme, Typography } from "antd";
import Switch from "@zrlog/ui/antd/Switch";
import InputNumber from "@zrlog/ui/antd/InputNumber";
import { useUiMessage } from "@zrlog/ui/feedback";
import { isModuleEnabled } from "../utils/module-capabilities";
import SettingsSubmitBar from "./common/SettingsSubmitBar";
import { useId, useEffect, useRef, useState } from "react";

import { useLocation } from "react-router-dom";
import { useAxiosBaseInstance } from "../base/AppBase";
import { getSsDate } from "../base/SsData";
import { getRes } from "../utils/constants";
import { getPageDataCacheKey, putCache } from "../utils/cache";
import { useResponsiveFormLayout } from "../utils/responsive-form";
import {
    applyUserPreferences,
    cacheUserAppearance,
    mergeUserPreferenceChanges,
    replaceUserPreferencePage,
    resolveUserPreferences,
    UserPreferences,
    UserPreferencesResponse,
} from "../utils/user-preferences";
import type { AdminCommonProps, ApiResponse } from "../type";
import AdminAppearanceFields from "./common/AdminAppearanceFields";
import type { UserPreferencePage } from "../utils/account-page-routes";
import { refreshUserInfo } from "../utils/user-info";

const UserPreferencesForm = ({
    data: initialData,
    offline,
    offlineData = false,
    updateCache,
    activePage = "appearance",
}: Pick<AdminCommonProps<UserPreferencesResponse>, "data" | "offline" | "updateCache"> & {
    activePage?: UserPreferencePage;
    offlineData?: boolean;
}) => {
    const axios = useAxiosBaseInstance();
    const location = useLocation();
    const [form] = Form.useForm<UserPreferences>();
    const [data, setData] = useState(initialData);
    const dataRef = useRef(initialData);
    const [draft, setDraft] = useState(initialData.overrides);
    const draftRef = useRef(initialData.overrides);
    const savedRef = useRef(initialData.effective);
    const previewing = useRef(false);
    const mounted = useRef(false);
    const session = useRef(getSsDate().key);
    const savingRef = useRef(false);
    const [saving, setSaving] = useState(false);
    const [messageApi, contextHolder] = useUiMessage();
    const formId = useId();
    const { formLayout, narrow } = useResponsiveFormLayout();
    const { token } = theme.useToken();
    const res = getRes().user.preferences;
    const dirty = !!data && JSON.stringify(draft) !== JSON.stringify(data.overrides);

    const restorePreview = () => {
        if (previewing.current && savedRef.current && session.current === getSsDate().key) {
            applyUserPreferences(savedRef.current);
        }
        previewing.current = false;
    };

    const acceptSaved = (result: UserPreferencesResponse) => {
        dataRef.current = result;
        savedRef.current = result.effective;
        draftRef.current = result.overrides;
        setDraft(result.overrides);
        setData(result);
        form.setFieldsValue(result.effective);
    };

    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
            restorePreview();
        };
    }, []);

    useEffect(() => {
        if (offline) restorePreview();
    }, [offline]);

    useEffect(() => {
        if (savingRef.current) return;
        const hasDraft = JSON.stringify(draftRef.current) !== JSON.stringify(dataRef.current.overrides);
        dataRef.current = initialData;
        savedRef.current = initialData.effective;
        setData(initialData);
        const nextDraft = hasDraft
            ? replaceUserPreferencePage(initialData.overrides, draftRef.current, activePage)
            : initialData.overrides;
        draftRef.current = nextDraft;
        setDraft(nextDraft);
        const effective = resolveUserPreferences(initialData.defaults, nextDraft);
        if (!offline) {
            form.setFieldsValue(effective);
            if (previewing.current) applyUserPreferences(effective);
        }
    }, [initialData, offline, form, activePage]);

    const preview = (overrides: UserPreferences, updateForm = false) => {
        if (!data || savingRef.current || offline || offlineData) return;
        // Reverting a field to its inherited value must not create a personal override.
        const nextDraft =
            !updateForm &&
            JSON.stringify(resolveUserPreferences(data.defaults, overrides)) ===
                JSON.stringify(resolveUserPreferences(data.defaults, data.overrides))
                ? data.overrides
                : replaceUserPreferencePage(data.overrides, overrides, activePage);
        draftRef.current = nextDraft;
        setDraft(nextDraft);
        const effective = resolveUserPreferences(data.defaults, nextDraft);
        if (updateForm) form.setFieldsValue(effective);
        previewing.current = true;
        applyUserPreferences(effective);
    };

    const save = async () => {
        if (savingRef.current || offline || offlineData || !data) return;
        savingRef.current = true;
        setSaving(true);
        try {
            const { data: response } = await axios.post<ApiResponse<UserPreferencesResponse>>(
                `/api/admin/user/updatePreferences?section=${activePage}`,
                draftRef.current
            );
            if (response.error !== 0) {
                if (mounted.current) messageApi.error(response.message);
                return;
            }
            // A request may finish after navigation; never apply it to another logged-in account.
            savedRef.current = response.data.effective;
            previewing.current = false;
            if (session.current === getSsDate().key) {
                putCache({});
                cacheUserAppearance(response.data.effective);
                updateCache?.(response.data, getPageDataCacheKey(location));
                applyUserPreferences(response.data.effective);
                // The save already succeeded. Revalidation failure must not report it as a failed save.
                void refreshUserInfo(axios).catch(() => undefined);
            }
            if (mounted.current) {
                acceptSaved(response.data);
                messageApi.success(response.message || getRes().common.operationCompleted);
            }
        } catch (error) {
            if (mounted.current) messageApi.error(getErrorMessage(error, getRes().error.requestFailed));
        } finally {
            savingRef.current = false;
            if (mounted.current) setSaving(false);
        }
    };

    const knowledgeScope = Form.useWatch(["assistant", "knowledgeScope"], form);
    const canReadOthers = ["owner", "admin", "editor"].includes(getSsDate().user?.role || "");
    const pageSize = Form.useWatch("articlePageSize", form);
    const pageSizes = Array.from(new Set([10, 20, 50, 100, ...(pageSize ? [pageSize] : [])])).sort((a, b) => a - b);

    return (
        <div style={{ maxWidth: 800, width: "100%" }}>
            {contextHolder}
            {offline ? (
                <Alert type="info" title={res.offline} />
            ) : (
                <Form
                    id={formId}
                    {...formLayout}
                    form={form}
                    initialValues={data.effective}
                    disabled={saving || offlineData}
                    onValuesChange={(changes) => preview(mergeUserPreferenceChanges(draftRef.current, changes))}
                    onFinish={() => void save()}
                >
                    {
                        [
                            {
                                key: "appearance",
                                label: res.appearanceTitle,
                                children: (
                                    <AdminAppearanceFields
                                        names={{
                                            language: "language",
                                            theme: ["appearance", "theme"],
                                            darkMode: ["appearance", "darkMode"],
                                            compactMode: ["appearance", "compactMode"],
                                            colorPrimary: ["appearance", "colorPrimary"],
                                        }}
                                    />
                                ),
                            },
                            {
                                key: "writing",
                                label: res.writingTitle,
                                children: (
                                    <>
                                        <SettingsSection title={res.listGroup}>
                                            <SettingItem
                                                wideControl
                                                name={["articleList", "sort"]}
                                                label={res.listSort}
                                            >
                                                <Select
                                                    options={[
                                                        ["id", res.listCreated],
                                                        ["lastUpdateDate", getRes().article.lastUpdateDate],
                                                        ["releaseTime", getRes().article.createTime],
                                                        ["click", getRes().article.viewCount],
                                                        ["commentSize", getRes().article.commentSize],
                                                    ].flatMap(([field, label]) =>
                                                        ["DESC", "ASC"].map((order) => ({
                                                            value: `${field},${order}`,
                                                            label: `${label} · ${
                                                                order === "DESC" ? res.descending : res.ascending
                                                            }`,
                                                        }))
                                                    )}
                                                />
                                            </SettingItem>
                                            <SettingItem name={["articleList", "status"]} label={res.listStatus}>
                                                <Select
                                                    options={[
                                                        { value: "", label: getRes().article.tag.all },
                                                        { value: "draft", label: getRes().article.status.draft },
                                                        {
                                                            value: "published",
                                                            label: getRes().article.status.published,
                                                        },
                                                        { value: "private", label: getRes().article.status.private },
                                                    ]}
                                                />
                                            </SettingItem>
                                            <SettingItem
                                                name={["articleList", "columns"]}
                                                label={res.listColumns}
                                                stacked
                                                description={res.listHelp}
                                            >
                                                <Select
                                                    mode="multiple"
                                                    style={{ width: "100%" }}
                                                    options={[
                                                        ["thumbnail", getRes().article.cover],
                                                        ["typeName", getRes().type],
                                                        ["click", getRes().article.viewCount],
                                                        ["canComment", getRes().article.commentStatus],
                                                        ["commentSize", getRes().article.commentSize],
                                                        ["releaseTime", getRes().article.createTime],
                                                        ["lastUpdateDate", getRes().article.lastUpdateDate],
                                                    ].map(([value, label]) => ({ value, label }))}
                                                />
                                            </SettingItem>
                                            <SettingItem name="articlePageSize" label={res.articlePageSize}>
                                                <Select
                                                    options={pageSizes.map((value) => ({
                                                        value,
                                                        label: res.articlesPerPage.replace("{count}", String(value)),
                                                    }))}
                                                />
                                            </SettingItem>
                                        </SettingsSection>
                                        <SettingsSection divided title={res.editorGroup}>
                                            <SettingItem
                                                name={["editor", "autoDigestLength"]}
                                                label={getRes().websiteArticleEdit.autoDigestLength}
                                                description={getRes().websiteArticleEdit.autoDigestLengthTip}
                                            >
                                                <InputNumber min={-1} max={99999} precision={0} />
                                            </SettingItem>
                                            <SettingItem
                                                name={["editor", "coverAspectRatio"]}
                                                label={getRes().websiteArticleEdit.coverAspectRatio}
                                            >
                                                <Select
                                                    options={["16:9", "4:3", "3:2", "1:1", "21:9"].map((value) => ({
                                                        value,
                                                        label: value,
                                                    }))}
                                                />
                                            </SettingItem>
                                            <SettingItem
                                                name={["editor", "linkPreviewEnabled"]}
                                                valuePropName="checked"
                                                label={getRes().websiteArticleEdit.linkPreview}
                                            >
                                                <Switch />
                                            </SettingItem>
                                            {isModuleEnabled("ai") && (
                                                <SettingItem
                                                    name={["editor", "publishCheckEnabled"]}
                                                    valuePropName="checked"
                                                    label={getRes().websiteArticleEdit.publishCheck}
                                                    description={getRes().websiteArticleEdit.publishCheckTip}
                                                >
                                                    <Switch />
                                                </SettingItem>
                                            )}
                                            <SettingItem
                                                name={["editor", "autoSaveInterval"]}
                                                label={res.autoSaveInterval}
                                            >
                                                <Select
                                                    options={[2, 5, 10].map((value) => ({
                                                        value,
                                                        label: res.seconds.replace("{seconds}", String(value)),
                                                    }))}
                                                />
                                            </SettingItem>
                                        </SettingsSection>
                                    </>
                                ),
                            },
                            {
                                key: "session",
                                label: res.sessionTitle,
                                children: (
                                    <SettingItem name={["session", "timeoutMinutes"]} label={res.sessionTimeout}>
                                        <InputNumber
                                            min={6}
                                            max={99999}
                                            precision={0}
                                            suffix={getRes().websiteAdmin.session.timeoutUnit}
                                        />
                                    </SettingItem>
                                ),
                            },
                            {
                                key: "assistant",
                                label: res.assistantTitle,
                                children: (
                                    <SettingItem
                                        wideControl
                                        name={["assistant", "knowledgeScope"]}
                                        label={res.knowledge}
                                        description={res.knowledgeHelp}
                                    >
                                        <Select
                                            options={[
                                                { value: "off", label: res.scopeOff },
                                                { value: "own_public", label: res.scopeOwnPublic },
                                                { value: "own_all", label: res.scopeOwnAll },
                                                ...[
                                                    {
                                                        value: "accessible_public",
                                                        label: res.scopeAccessiblePublic,
                                                        disabled: !canReadOthers,
                                                    },
                                                    {
                                                        value: "accessible_all",
                                                        label: res.scopeAccessibleAll,
                                                        disabled: !canReadOthers,
                                                    },
                                                ].filter((option) => canReadOthers || option.value === knowledgeScope),
                                            ]}
                                        />
                                    </SettingItem>
                                ),
                            },
                        ].find((item) => item.key === activePage)?.children
                    }
                    <SettingsSubmitBar
                        actions={
                            <Button
                                htmlType="button"
                                aria-label={res.reset}
                                title={res.reset}
                                icon={narrow && dirty ? <HistoryIcon size={18} /> : undefined}
                                disabled={saving || offlineData || offline}
                                onClick={() => preview({}, true)}
                            >
                                {!(narrow && dirty) && res.reset}
                            </Button>
                        }
                        formId={formId}
                        loading={saving}
                        disabled={offlineData || offline}
                        dirty={dirty}
                        onUndo={() => preview(data.overrides, true)}
                    >
                        {activePage === "appearance" && (
                            <Typography.Paragraph
                                type="secondary"
                                style={{ marginTop: token.marginSM, marginBottom: 0 }}
                            >
                                {res.previewHint}
                            </Typography.Paragraph>
                        )}
                    </SettingsSubmitBar>
                </Form>
            )}
        </div>
    );
};

export default UserPreferencesForm;

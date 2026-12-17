import SettingItem from "./common/SettingItem";
import { useSettingsDraft } from "./common/use-settings-draft";
import Input from "@zrlog/ui/antd/Input";
import { useUiMessage } from "@zrlog/ui/feedback";
import UserSettingsLayout from "./common/UserSettingsLayout";
import SettingsSubmitBar from "./common/SettingsSubmitBar";
import { UserApplications, UserApplicationsData } from "./oauth";
import type { UserApplicationPage, UserPreferencePage } from "../utils/account-page-routes";
import type { UserPreferencesResponse } from "../utils/user-preferences";
import type { AdminCommonProps } from "../type";
import UserPreferencesForm from "./user-preferences";
import { useId, useEffect, useState } from "react";
import Form from "antd/es/form";
import { theme } from "antd";
import Row from "antd/es/grid/row";
import Col from "antd/es/grid/col";
import Constants, { getRes } from "../utils/constants";
import { useAxiosBaseInstance } from "../base/AppBase";
import ResourceDragger, { DraggerUploadResponse } from "../common/ResourceDragger";
import { postRefreshCacheSse } from "../utils/sse-utils";
import ImageCropper from "../common/ImageCropper";
import { resolveBackendCropImageUrl } from "../utils/crop-image-url";
import BackendImage from "../common/BackendImage";
import { useResponsiveFormLayout } from "../utils/responsive-form";
import { refreshUserInfo } from "../utils/user-info";
import { getSsDate } from "../base/SsData";

const layout = {
    labelCol: { span: 8 },
    wrapperCol: { span: 16 },
};

type BasicUserInfo = {
    userName: string;
    header: string;
    email: string;
};

const UserProfile = ({
    data,
    offline,
    offlineData = false,
}: {
    data: BasicUserInfo;
    offline: boolean;
    offlineData?: boolean;
}) => {
    const [saved, setSaved] = useState(data);
    const [userInfo, setUserInfo] = useState<BasicUserInfo>(data);
    const [cropOpen, setCropOpen] = useState(false);
    const [cropImageUrl, setCropImageUrl] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const disabled = offline || offlineData || submitting;
    const [form] = Form.useForm();
    const [messageApi, contextHolder] = useUiMessage({ maxCount: 3 });
    const formId = useId();
    const draft = useSettingsDraft(form, saved, () => setUserInfo(saved), userInfo.header !== saved.header);
    const { formLayout } = useResponsiveFormLayout(layout);
    const { token } = theme.useToken();

    useEffect(() => {
        setSaved(data);
        setUserInfo(data);
        form.setFieldsValue(data);
    }, [data, form]);

    const avatarSide = 128;
    const surface = {
        card: {
            maxWidth: 800,
            width: "100%",
        },
        formColumn: {
            maxWidth: 800,
        },
        uploader: {
            overflow: "hidden",
        },
        avatarImage: {
            objectFit: "cover" as const,
            width: avatarSide,
            height: avatarSide,
            borderRadius: token.borderRadius,
        },
    };

    const setValue = (changedValues: BasicUserInfo) => {
        setUserInfo({ ...userInfo, ...changedValues });
    };

    const openCropper = (url: string) => {
        if (disabled) return;
        setCropImageUrl(url);
        setCropOpen(true);
    };

    const onUploadChange = (info: DraggerUploadResponse) => {
        openCropper(info.data.url);
    };

    const axiosInstance = useAxiosBaseInstance();

    const onFinish = () => {
        if (disabled) {
            return;
        }
        setSubmitting(true);
        const session = getSsDate().key;
        let streaming = false;
        const refreshAccount = () => {
            if (session === getSsDate().key) void refreshUserInfo(axiosInstance).catch(() => undefined);
        };
        postRefreshCacheSse<any>("/api/admin/user/update", {
            body: userInfo,
            messageApi,
            messageKey: "userRefreshCache",
            onEvent: (event) => {
                streaming = true;
                // The SSE response precedes the server identity-cache refresh.
                if (event.event === "refresh-complete" && event.data?.error === 0) refreshAccount();
            },
        })
            .then(async (data) => {
                if (data.error) {
                    await messageApi.error(data.message);
                } else if (data.error === 0) {
                    setSaved(userInfo);
                    if (!streaming) refreshAccount();
                    await messageApi.success(data.message);
                }
            })
            .finally(() => setSubmitting(false));
    };

    return (
        <>
            {contextHolder}
            <div style={surface.card}>
                <Row>
                    <Col style={surface.formColumn} xs={24}>
                        <Form
                            id={formId}
                            form={form}
                            disabled={disabled}
                            onFinish={() => onFinish()}
                            initialValues={saved}
                            onValuesChange={(_k, v) => setValue(v)}
                            {...formLayout}
                        >
                            <SettingItem label={getRes().user.userName} name="userName" rules={[{ required: true }]}>
                                <Input />
                            </SettingItem>

                            <SettingItem name="email" label={getRes().user.email}>
                                <Input type={"email"} />
                            </SettingItem>

                            <SettingItem label={getRes().user.headPortrait} rules={[{ required: true }]}>
                                <ResourceDragger
                                    disabled={disabled}
                                    axiosInstance={axiosInstance}
                                    cardStyle={{
                                        border: `${token.lineWidth}px ${token.lineType} ${token.colorBorder}`,
                                    }}
                                    style={surface.uploader}
                                    onSuccess={(e) => onUploadChange(e)}
                                    onError={(e) => {
                                        messageApi.error(e.message);
                                    }}
                                    type={"image"}
                                    bodyAspectRatio={1}
                                    resourcePicker={{
                                        onlyImage: true,
                                        onSelectFile: openCropper,
                                    }}
                                >
                                    <BackendImage
                                        fallback={Constants.getFillBackImg()}
                                        preview={false}
                                        height={avatarSide}
                                        width={avatarSide}
                                        style={surface.avatarImage}
                                        src={userInfo.header}
                                    />
                                </ResourceDragger>
                            </SettingItem>
                            <SettingsSubmitBar {...draft} formId={formId} disabled={disabled} loading={submitting} />
                        </Form>
                    </Col>
                </Row>
            </div>
            <ImageCropper
                open={cropOpen && !disabled}
                imageUrl={cropImageUrl}
                aspectRatio={1}
                resolveImageUrl={resolveBackendCropImageUrl}
                onCancel={() => setCropOpen(false)}
                onError={(errorMessage) => messageApi.error(errorMessage)}
                onOk={(dataUrl) => {
                    if (disabled) return;
                    setValue({ ...userInfo, header: dataUrl });
                    setCropOpen(false);
                }}
            />
        </>
    );
};

type UserProps =
    | (Pick<AdminCommonProps<BasicUserInfo>, "data" | "offline" | "updateCache"> & { activeKey?: "profile" })
    | (Pick<AdminCommonProps<UserPreferencesResponse>, "data" | "offline" | "updateCache"> & {
          activeKey: "preferences";
          activePage: UserPreferencePage;
      })
    | (Pick<AdminCommonProps<UserApplicationsData>, "data" | "offline" | "updateCache"> & {
          activeKey: "applications";
          activePage: UserApplicationPage;
      });

const User = (props: UserProps & { offlineData?: boolean }) => {
    const activeKey =
        props.activeKey === "preferences" || props.activeKey === "applications" ? props.activePage : "profile";
    return (
        <UserSettingsLayout
            activeKey={activeKey}
            administrator={props.activeKey === "applications" ? props.data.administrator : undefined}
        >
            {props.activeKey === "preferences" ? (
                <UserPreferencesForm key={props.activePage} {...props} />
            ) : props.activeKey === "applications" ? (
                <UserApplications {...props} />
            ) : (
                <UserProfile {...props} />
            )}
        </UserSettingsLayout>
    );
};

export default User;

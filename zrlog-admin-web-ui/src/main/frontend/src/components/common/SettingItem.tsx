import { adminType } from "../../base/admin-metrics";
import { Form, FormItemProps, theme } from "antd";
import type { ReactNode } from "react";

type SettingItemProps = FormItemProps & {
    description?: ReactNode;
    stacked?: boolean;
    wideControl?: boolean;
};

// Keep Ant's field registration, label association and validation together.
export default function SettingItem({ label, description, stacked, wideControl, ...props }: SettingItemProps) {
    const { token } = theme.useToken();
    const variant = stacked ? "stacked" : props.valuePropName === "checked" ? "toggle" : "inline";
    return (
        <Form.Item
            {...props}
            className={`setting-item setting-item-${variant}${wideControl ? " setting-item-wide" : ""}`}
            colon={false}
            labelCol={{ span: 24 }}
            wrapperCol={{ span: 24 }}
            label={
                <span>
                    <span style={{ fontWeight: 500, color: token.colorText, fontSize: adminType.body.fontSize }}>
                        {label}
                    </span>
                    {description && (
                        <span
                            style={{
                                display: "block",
                                marginTop: 4,
                                color: token.colorTextSecondary,
                                ...adminType.note,
                            }}
                        >
                            {description}
                        </span>
                    )}
                </span>
            }
        />
    );
}

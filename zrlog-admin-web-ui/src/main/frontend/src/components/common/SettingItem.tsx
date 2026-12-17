import { Form, FormItemProps, theme } from "antd";
import type { ReactNode } from "react";

type SettingItemProps = FormItemProps & {
    description?: ReactNode;
    stacked?: boolean;
};

// Keep Ant's field registration, label association and validation together.
export default function SettingItem({ label, description, stacked, ...props }: SettingItemProps) {
    const { token } = theme.useToken();
    const variant = stacked ? "stacked" : props.valuePropName === "checked" ? "toggle" : "inline";
    return (
        <Form.Item
            {...props}
            className={`setting-item setting-item-${variant}`}
            colon={false}
            labelCol={{ span: 24 }}
            wrapperCol={{ span: 24 }}
            label={
                <span>
                    <span style={{ fontWeight: 500 }}>{label}</span>
                    {description && (
                        <span
                            style={{
                                display: "block",
                                marginTop: 4,
                                color: token.colorTextSecondary,
                                fontSize: token.fontSizeSM,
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

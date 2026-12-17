import { Form, FormInstance } from "antd";

// Watch registered fields, including programmatic changes (AI suggestions and prompt edits).
export function useSettingsDraft<T extends object>(
    form: FormInstance,
    saved: T,
    restore?: () => void,
    extraDirty = false
) {
    const values = Form.useWatch([], form) as Partial<T> | undefined;
    const dirty = extraDirty || (Object.keys(values ?? {}) as (keyof T)[]).some((key) => {
        const value = values?.[key];
        return (value ?? "") !== (saved[key] ?? "");
    });
    const onUndo = () => {
        form.resetFields();
        form.setFieldsValue(saved);
        restore?.();
    };
    return { dirty, onUndo };
}

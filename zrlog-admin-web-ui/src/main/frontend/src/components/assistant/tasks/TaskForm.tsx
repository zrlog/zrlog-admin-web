import { Button, Drawer, Form, InputNumber, Select, Space, Typography } from "antd";
import Input from "@zrlog/ui/antd/Input";
import Switch from "@zrlog/ui/antd/Switch";
import { useEffect } from "react";
import { getRes } from "../../../utils/constants";
import TaskPermissions from "./TaskPermissions";
import ArticleChoice from "./ArticleChoice";
import type { Definition, Plan } from "./types";

export default function TaskForm({
    plan,
    definitions,
    busy,
    onClose,
    onSave,
}: {
    plan: Partial<Plan>;
    definitions: Definition[];
    busy: boolean;
    onClose: () => void;
    onSave: (plan: Plan) => Promise<void>;
}) {
    const [form] = Form.useForm<Plan>();
    const type = Form.useWatch("type", form);
    const articleTitle = Form.useWatch(["parameters", "title"], form);
    const articleVersion = Form.useWatch(["parameters", "version"], form);
    const draftVersion = Form.useWatch(["parameters", "draftVersion"], form);
    const kind = Form.useWatch(["schedule", "kind"], form);
    const definition = definitions.find((item) => item.type === type);
    const res = getRes().assistant;
    useEffect(() => {
        form.resetFields();
        const defaults = definitions.find((item) => item.type === plan.type)?.defaultParameters ?? {};
        form.setFieldsValue({
            ...plan,
            enabled: plan.enabled ?? true,
            parameters: { ...defaults, ...plan.parameters },
            schedule: {
                kind: "daily",
                time: "09:00",
                weekdays: [1],
                ...plan.schedule,
            },
        });
    }, [plan, form, definitions]);
    const save = async (values: Plan) => {
        if (!definition) return;
        await onSave({
            id: plan.id,
            revision: plan.revision,
            name: values.name,
            type: values.type,
            enabled: values.enabled,
            parameters: values.parameters ?? {},
            schedule: {
                ...values.schedule,
                at: ["once", "interval"].includes(values.schedule.kind) ? plan.schedule?.at : undefined,
                atLocal: ["once", "interval"].includes(values.schedule.kind) ? values.schedule.atLocal : undefined,
            },
        });
    };
    return (
        <Drawer
            title={definition?.systemTask ? definition.title : plan.id ? res.edit : res.create}
            open
            onClose={onClose}
            closable={{ placement: "end" }}
            destroyOnHidden
            size={480}
        >
            <Form form={form} layout="vertical" disabled={busy} onFinish={save}>
                <Form.Item
                    name="type"
                    label={res.capability}
                    hidden={!!definition?.systemTask}
                    rules={[{ required: true }]}
                >
                    <Select
                        disabled={!!plan.id}
                        options={definitions
                            .filter((item) => !!plan.id || !item.systemTask)
                            .map((item) => ({
                                value: item.type,
                                label: item.title,
                                disabled: !item.available,
                            }))}
                        onChange={(value) => {
                            const item = definitions.find((item) => item.type === value);
                            form.setFieldsValue({
                                name: item?.title,
                                parameters: item?.defaultParameters ?? {},
                            });
                            if (item?.defaultSchedule)
                                form.setFieldValue("schedule", {
                                    ...form.getFieldValue("schedule"),
                                    ...item.defaultSchedule,
                                });
                        }}
                    />
                </Form.Item>
                <Typography.Paragraph type="secondary">{definition?.description}</Typography.Paragraph>
                <Form.Item
                    name="name"
                    label={res.name}
                    hidden={!!definition?.systemTask}
                    rules={[{ required: true, whitespace: true }, { max: 160 }]}
                >
                    <Input maxLength={160} />
                </Form.Item>
                {definition?.fields.map((field) => (
                    <Form.Item
                        key={field.name}
                        name={["parameters", field.name]}
                        label={field.label}
                        extra={
                            definition.type === "system.auto-upgrade" && field.name === "channel"
                                ? res.upgradeChannelHelp
                                : undefined
                        }
                        valuePropName={field.type === "boolean" ? "checked" : "value"}
                        rules={[{ required: field.required }]}
                    >
                        {field.type === "article" ? (
                            <ArticleChoice
                                readOnly={!!plan.id}
                                title={typeof articleTitle === "string" ? articleTitle : undefined}
                                version={typeof articleVersion === "number" ? articleVersion : undefined}
                                draftVersion={typeof draftVersion === "number" ? draftVersion : undefined}
                                onConfirm={(title, version, draftId, draftVersion) => {
                                    form.setFieldsValue({
                                        parameters: {
                                            ...form.getFieldValue("parameters"),
                                            title,
                                            version,
                                            draftId,
                                            draftVersion,
                                        },
                                    });
                                }}
                            />
                        ) : field.type === "boolean" ? (
                            <Switch />
                        ) : field.type === "number" ? (
                            <InputNumber
                                min={field.minimum}
                                max={field.maximum}
                                precision={0}
                                style={{ width: "100%" }}
                            />
                        ) : field.type === "textarea" ? (
                            <Input.TextArea rows={4} maxLength={4000} />
                        ) : (
                            <Input maxLength={2000} readOnly={field.readOnly} />
                        )}
                    </Form.Item>
                ))}
                {definition?.fields.some((field) => field.type === "article") && (
                    <>
                        <Form.Item
                            name={["parameters", "version"]}
                            hidden
                            rules={[{ required: true, message: res.confirmDraft }]}
                        >
                            <InputNumber />
                        </Form.Item>
                        <Form.Item name={["parameters", "title"]} hidden>
                            <Input />
                        </Form.Item>
                        <Form.Item name={["parameters", "draftId"]} hidden>
                            <InputNumber />
                        </Form.Item>
                        <Form.Item name={["parameters", "draftVersion"]} hidden>
                            <InputNumber />
                        </Form.Item>
                    </>
                )}
                <Form.Item
                    name={["schedule", "kind"]}
                    label={res.kind}
                    rules={[{ required: true }]}
                    extra={definition?.type === "plugins.trigger-schedules" ? res.pluginScheduleHelp : undefined}
                >
                    <Select
                        options={(["once", "interval", "daily", "weekly"] as const)
                            .filter((value) => !definition?.systemTask || value !== "once")
                            .map((value) => ({
                                value,
                                label: res[value],
                            }))}
                    />
                </Form.Item>
                {["once", "interval"].includes(kind) && (
                    <Form.Item name={["schedule", "atLocal"]} label={res.at} rules={[{ required: true }]}>
                        <Input type="datetime-local" />
                    </Form.Item>
                )}
                {kind === "interval" && (
                    <Form.Item name={["schedule", "intervalMinutes"]} label={res.minutes} rules={[{ required: true }]}>
                        <InputNumber min={1} max={525600} precision={0} />
                    </Form.Item>
                )}
                {["daily", "weekly"].includes(kind) && (
                    <Form.Item name={["schedule", "time"]} label={res.time} rules={[{ required: true }]}>
                        <Input type="time" />
                    </Form.Item>
                )}
                {kind === "weekly" && (
                    <Form.Item name={["schedule", "weekdays"]} label={res.weekdays} rules={[{ required: true }]}>
                        <Select
                            mode="multiple"
                            options={res.weekLabels.map((label, index) => ({ label, value: index + 1 }))}
                        />
                    </Form.Item>
                )}
                <Typography.Paragraph type="secondary">{res.scheduleHelp}</Typography.Paragraph>
                <TaskPermissions actions={definition?.requiredActions ?? []} />
                <Form.Item name="enabled" label={res.enabled} valuePropName="checked">
                    <Switch />
                </Form.Item>
                <Space>
                    <Button type="primary" htmlType="submit" loading={busy} disabled={!definition?.available}>
                        {definition?.systemTask ? res.saveSettings : res.save}
                    </Button>
                    <Button onClick={onClose}>{getRes().common.close}</Button>
                </Space>
            </Form>
        </Drawer>
    );
}

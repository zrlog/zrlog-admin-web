import Tag from "@zrlog/ui/antd/Tag";
import Switch from "@zrlog/ui/antd/Switch";
import Table from "@zrlog/ui/antd/Table";
import { useUiMessage } from "@zrlog/ui/feedback";
import { FunctionComponent, useState } from "react";
import { AdminCommonProps } from "../type";
import { Button, Checkbox, Empty, Flex, Grid, Modal, Space, TableColumnsType, theme, Typography } from "antd";
import { useNavigate } from "react-router-dom";
import { useAxiosBaseInstance } from "../base/AppBase";
import { getLabelValueSeparator, getRealRouteUrl, getRes, setRes } from "../utils/constants";
import SettingsSection from "./common/SettingsSection";
import AdminSettingsLayout from "./common/AdminSettingsLayout";

type Lock = {
    name: string;
    remark: string;
    recoveryId?: string;
};

type CacheEntry = {
    key: string;
    size: number;
    value: string;
};

type DevResponse = {
    locks: Lock[];
    cacheEntries?: CacheEntry[];
    devMode: boolean;
};

const Dev: FunctionComponent<AdminCommonProps<DevResponse>> = ({ data }) => {
    const axiosInstance = useAxiosBaseInstance();
    const navigate = useNavigate();
    const screens = Grid.useBreakpoint();
    const { token } = theme.useToken();
    const res = getRes().dev;
    const [devMode, setDevMode] = useState(data.devMode);
    const [devModeUpdating, setDevModeUpdating] = useState(false);
    const [locks, setLocks] = useState(data.locks ?? []);
    const [selection, setSelection] = useState<Lock | "all">();
    const [confirmed, setConfirmed] = useState(false);
    const [releasing, setReleasing] = useState(false);
    const cacheEntries = data.cacheEntries ?? [];
    const renderEntryCount = (count: number) => res.entryCount.replace("{count}", `${count}`);

    const [messageApi, messageContextHolder] = useUiMessage({
        maxCount: 3,
    });

    const updateDevMode = async (checked: boolean) => {
        setDevModeUpdating(true);
        try {
            const { data } = await axiosInstance.get(`/api/admin/dev/mode?enabled=${checked ? "true" : "false"}`);
            if (data.error) {
                messageApi.error(data.message);
                return;
            }
            setRes({ ...getRes(), devMode: data.data });
            setDevMode(data.data);
            messageApi.success(data.message || getRes().common.operationCompleted);
        } finally {
            setDevModeUpdating(false);
        }
    };

    const articleId = (lock: Lock) => /^write_article_([1-9]\d*)$/.exec(lock.name)?.[1];
    const choose = (lock: Lock | "all") => {
        setConfirmed(false);
        setSelection(lock);
    };

    const releaseLocks = async () => {
        if (!selection || !confirmed || releasing) return;
        setReleasing(true);
        try {
            const { data } =
                selection === "all"
                    ? await axiosInstance.get("/api/admin/dev/releaseLocks")
                    : await axiosInstance.post(
                          "/api/admin/dev/releaseArticleLock?articleId=" +
                              articleId(selection) +
                              "&confirmedStopped=true",
                          {},
                          { headers: { "If-Match": JSON.stringify(selection.recoveryId) } }
                      );
            if (data.error) {
                messageApi.error(data.message);
                return;
            }
            setSelection(undefined);
            if (selection !== "all" && data.data !== true) {
                messageApi.warning(res.lockChanged);
                return;
            }
            setLocks((current) => (selection === "all" ? [] : current.filter((lock) => lock !== selection)));
            messageApi.success(data.message || getRes().common.operationCompleted);
        } finally {
            setReleasing(false);
        }
    };

    const releaseButton = (lock: Lock) =>
        lock.recoveryId && articleId(lock) ? (
            <Button size="small" onClick={() => choose(lock)}>
                {res.releaseWriteLock}
            </Button>
        ) : null;

    const cacheColumns: TableColumnsType<CacheEntry> = screens.md
        ? [
              {
                  title: res.cacheKey,
                  dataIndex: "key",
                  key: "key",
                  width: 260,
                  render: (value: string) => (
                      <Typography.Text ellipsis={{ tooltip: value }} style={{ width: "100%" }}>
                          {value}
                      </Typography.Text>
                  ),
              },
              {
                  title: res.size,
                  dataIndex: "size",
                  key: "size",
                  width: 100,
              },
              {
                  title: getRes().value,
                  dataIndex: "value",
                  key: "value",
                  render: (value: string) => (
                      <pre
                          style={{
                              margin: 0,
                              maxHeight: 160,
                              overflow: "auto",
                              whiteSpace: "pre-wrap",
                              wordBreak: "break-all",
                          }}
                      >
                          {value}
                      </pre>
                  ),
              },
          ]
        : [
              {
                  title: res.cacheEntries,
                  key: "cacheEntry",
                  render: (_, record) => (
                      <Space direction="vertical" size={4} style={{ width: "100%" }}>
                          <Typography.Text strong ellipsis={{ tooltip: record.key }}>
                              {record.key}
                          </Typography.Text>
                          <Typography.Text type="secondary">
                              {res.size}
                              {getLabelValueSeparator()}
                              {record.size}
                          </Typography.Text>
                          <pre
                              style={{
                                  margin: 0,
                                  maxHeight: 160,
                                  overflow: "auto",
                                  whiteSpace: "pre-wrap",
                                  wordBreak: "break-all",
                              }}
                          >
                              {record.value}
                          </pre>
                      </Space>
                  ),
              },
          ];

    const lockColumns: TableColumnsType<Lock> = screens.md
        ? [
              {
                  title: getRes().key,
                  dataIndex: "name",
                  key: "name",
              },
              {
                  title: getRes().value,
                  dataIndex: "remark",
                  key: "remark",
                  render: (text, record) => (
                      <Flex justify="space-between" wrap gap={8}>
                          {text}
                          {releaseButton(record)}
                      </Flex>
                  ),
              },
          ]
        : [
              {
                  title: res.locks,
                  key: "lock",
                  render: (_, record) => (
                      <Space direction="vertical" size={4} style={{ width: "100%" }}>
                          <Typography.Text strong>{record.name}</Typography.Text>
                          <Typography.Text type="secondary">{record.remark}</Typography.Text>
                          {releaseButton(record)}
                      </Space>
                  ),
              },
          ];

    return (
        <AdminSettingsLayout activeKey="dev">
            {messageContextHolder}
            <Modal
                title={
                    selection && selection !== "all"
                        ? res.unlockArticle.replace("{id}", articleId(selection) || "")
                        : res.releaseAllLocks
                }
                open={!!selection}
                confirmLoading={releasing}
                okButtonProps={{ danger: true, disabled: !confirmed }}
                okText={selection === "all" ? res.releaseAllLocks : res.releaseWriteLock}
                onOk={releaseLocks}
                onCancel={() => !releasing && setSelection(undefined)}
            >
                <Typography.Paragraph>{res.releaseWarning}</Typography.Paragraph>
                <Checkbox
                    checked={confirmed}
                    disabled={releasing}
                    onChange={(event) => setConfirmed(event.target.checked)}
                >
                    {selection === "all" ? res.confirmAllStopped : res.confirmArticleStopped}
                </Checkbox>
            </Modal>
            <Flex vertical gap={token.marginLG} style={{ paddingBottom: token.paddingLG }}>
                <SettingsSection
                    title={res.devMode}
                    extra={<Tag color={devMode ? "success" : "default"}>{devMode ? res.enabled : res.disabled}</Tag>}
                >
                    <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                        <Space direction={screens.sm ? "horizontal" : "vertical"} size="middle" wrap>
                            <Switch checked={devMode} loading={devModeUpdating} onChange={updateDevMode} />
                            <Typography.Text type="secondary">{res.devModeTip}</Typography.Text>
                        </Space>
                        <Space direction={screens.sm ? "horizontal" : "vertical"} wrap style={{ width: "100%" }}>
                            <Button
                                block={!screens.sm}
                                disabled={!devMode}
                                onClick={() => navigate(getRealRouteUrl("/file-manager?path=/admin/dev/file"))}
                            >
                                {res.viewProjectFiles}
                            </Button>
                        </Space>
                    </Space>
                </SettingsSection>
                <SettingsSection
                    divided
                    title={res.cacheTitle}
                    extra={<Typography.Text type="secondary">{renderEntryCount(cacheEntries.length)}</Typography.Text>}
                >
                    <Table
                        rowKey="key"
                        columns={cacheColumns}
                        dataSource={cacheEntries}
                        tableLayout="fixed"
                        pagination={screens.md ? undefined : false}
                        locale={{
                            emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={res.cacheEmpty} />,
                        }}
                    />
                </SettingsSection>
                <SettingsSection
                    divided
                    title={res.lockTitle}
                    extra={<Typography.Text type="secondary">{renderEntryCount(locks.length)}</Typography.Text>}
                >
                    <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                        <Space direction={screens.sm ? "horizontal" : "vertical"} wrap style={{ width: "100%" }}>
                            <Button
                                danger
                                block={!screens.sm}
                                disabled={locks.length === 0}
                                onClick={() => choose("all")}
                            >
                                {res.releaseAllLocks}
                            </Button>
                        </Space>
                        <Table
                            rowKey="name"
                            columns={lockColumns}
                            dataSource={locks}
                            tableLayout="fixed"
                            pagination={screens.md ? undefined : false}
                            locale={{
                                emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={res.lockEmpty} />,
                            }}
                        />
                    </Space>
                </SettingsSection>
            </Flex>
        </AdminSettingsLayout>
    );
};
export default Dev;

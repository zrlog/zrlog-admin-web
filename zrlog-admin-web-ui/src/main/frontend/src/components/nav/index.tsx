import EditIcon from "@zrlog/ui/icons/edit";
import BaseTable, { PageDataSource } from "../../common/BaseTable";
import { getLabelValueSeparator, getRes } from "../../utils/constants";
import CreateOrEditNav from "./create_or_edit_nav";

import { getAppState } from "../../base/ConfigProviderApp";
import { Button, Space, Typography } from "antd";

const { Text } = Typography;

const Nav = ({
    data,
    offline,
    offlineData = false,
}: {
    data: PageDataSource;
    offline: boolean;
    offlineData?: boolean;
}) => {
    const disabled = offline || offlineData;

    const renderNavUrl = (url: string, record: Record<string, any>) => {
        const link = (
            <a
                style={{ display: "inline", wordBreak: "break-all" }}
                rel="noopener noreferrer"
                target={"_blank"}
                href={record["jumpUrl"]}
            >
                {record.navName || url}
            </a>
        );
        return (
            <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
                {link}
                <Space size={[8, 4]} wrap>
                    {record.navName && <Text type="secondary">{url}</Text>}
                    {record.icon ? (
                        <Text type="secondary" style={{ wordBreak: "break-all" }}>
                            {getRes().icon}
                            {getLabelValueSeparator()}
                            {record.icon}
                        </Text>
                    ) : null}
                    <Text type="secondary">
                        {getRes().order}
                        {getLabelValueSeparator()}
                        {record.sort}
                    </Text>
                </Space>
            </div>
        );
    };

    return (
        <>
            <BaseTable
                defaultPageSize={10}
                offline={disabled}
                renderItem={(record) => renderNavUrl(record.url, record)}
                addBtnRender={(addSuccessCall) => {
                    return (
                        <CreateOrEditNav
                            record={{ id: -1, navName: "", url: "", icon: "" }}
                            offline={disabled}
                            editSuccessCall={addSuccessCall}
                        >
                            <Button type="primary" disabled={disabled} style={{ marginBottom: 8 }}>
                                {getRes().add}
                            </Button>
                        </CreateOrEditNav>
                    );
                }}
                editBtnRender={(_id, record, editSuccessCall) => (
                    <CreateOrEditNav offline={disabled} record={record} editSuccessCall={editSuccessCall}>
                        <Button
                            type="text"
                            disabled={disabled}
                            size="middle"
                            title={getRes().edit}
                            icon={<EditIcon style={{ color: getAppState().colorPrimary }} />}
                        />
                    </CreateOrEditNav>
                )}
                datasource={data}
                deleteApi={"/api/admin/nav/delete"}
            />
        </>
    );
};

export default Nav;

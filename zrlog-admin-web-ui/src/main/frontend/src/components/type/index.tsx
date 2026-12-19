import Tag from "@zrlog/ui/antd/Tag";
import EditIcon from "@zrlog/ui/icons/edit";
import { getLabelValueSeparator, getRes } from "../../utils/constants";
import BaseTable, { PageDataSource } from "../../common/BaseTable";

import { Button, Space, theme, Typography } from "antd";
import CreateOrEditType from "./create_or_edit_type";

const { Text } = Typography;

const Type = ({
    data,
    offline,
    offlineData = false,
}: {
    data: PageDataSource;
    offline: boolean;
    offlineData?: boolean;
}) => {
    const disabled = offline || offlineData;
    const { token } = theme.useToken();
    const surface = {
        compactWrap: {
            display: "flex",
            flexDirection: "column" as const,
            gap: token.marginXXS,
            minWidth: 0,
        },
        compactMetaSpace: {
            h: token.marginSM,
            v: token.marginXXS,
        },
        compactTypeTag: {
            marginInlineEnd: 0,
        },
        addButton: {
            marginBottom: token.marginSM,
        },
        editIcon: {
            color: token.colorPrimary,
        },
    };

    const renderTypeName = (name: string, record: Record<string, any>) => {
        const title = (
            <a rel="noopener noreferrer" target={"_blank"} href={record.url}>
                {name}
            </a>
        );
        return (
            <div style={surface.compactWrap}>
                {title}
                <Space size={[surface.compactMetaSpace.h, surface.compactMetaSpace.v]} wrap>
                    {record.alias ? <Tag style={surface.compactTypeTag}>{record.alias}</Tag> : null}
                    <Text type="secondary">
                        {getRes().articleType.size}
                        {getLabelValueSeparator()}
                        {record.amount}
                    </Text>
                    {record.remark ? (
                        <Text type="secondary">
                            {getRes().introduction}
                            {getLabelValueSeparator()}
                            <span dangerouslySetInnerHTML={{ __html: record.remark }} />
                        </Text>
                    ) : null}
                </Space>
            </div>
        );
    };

    const getArticleCount = (record: Record<string, any>) => {
        const amount = Number(record.amount ?? record.typeamount ?? 0);
        return Number.isFinite(amount) ? amount : 0;
    };

    const getDeleteDisabledTip = (record: Record<string, any>) => {
        const amount = getArticleCount(record);
        if (amount <= 0) {
            return undefined;
        }
        return getRes().articleType.deleteBlocked.replace("{count}", `${amount}`);
    };

    return (
        <>
            <BaseTable
                defaultPageSize={10}
                offline={disabled}
                renderItem={(record) => renderTypeName(record.typeName, record)}
                addBtnRender={(addSuccessCall) => {
                    return (
                        <CreateOrEditType
                            record={{ id: 0, typeName: "", alias: "" }}
                            offline={disabled}
                            editSuccessCall={addSuccessCall}
                        >
                            <Button type="primary" disabled={disabled} style={surface.addButton}>
                                {getRes().add}
                            </Button>
                        </CreateOrEditType>
                    );
                }}
                editBtnRender={(_id, record, editSuccessCall) => (
                    <CreateOrEditType offline={disabled} record={record} editSuccessCall={editSuccessCall}>
                        <Button
                            type="text"
                            disabled={disabled}
                            size="middle"
                            title={getRes().edit}
                            icon={<EditIcon style={surface.editIcon} />}
                        />
                    </CreateOrEditType>
                )}
                deleteDisabledTip={getDeleteDisabledTip}
                datasource={data}
                deleteApi={"/api/admin/type/delete"}
            />
        </>
    );
};

export default Type;

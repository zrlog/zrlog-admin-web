import EditIcon from "@zrlog/ui/icons/edit";
import BaseTable, { PageDataSource } from "../../common/BaseTable";
import { getLabelValueSeparator, getRes } from "../../utils/constants";
import { Button, Space, theme, Typography } from "antd";

import CreateOrEditLink from "./create_or_edit_link";

const { Text } = Typography;

const BLink = ({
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
        linkText: {
            wordBreak: "break-all" as const,
        },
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
        iconText: {
            wordBreak: "break-all" as const,
        },
        addButton: {
            marginBottom: token.marginSM,
        },
        editIcon: {
            color: token.colorPrimary,
        },
    };

    const renderLink = (url: string, record: Record<string, any>) => {
        const link = (
            <a style={surface.linkText} rel="noopener noreferrer" target={"_blank"} href={url}>
                {record.linkName || url}
            </a>
        );
        return (
            <div style={surface.compactWrap}>
                {link}
                <Space size={[surface.compactMetaSpace.h, surface.compactMetaSpace.v]} wrap>
                    {record.linkName && <Text type="secondary">{url}</Text>}
                    {record.alt ? (
                        <Text type="secondary">
                            {getRes().introduction}
                            {getLabelValueSeparator()}
                            {record.alt}
                        </Text>
                    ) : null}
                    {record.icon ? (
                        <Text type="secondary" style={surface.iconText}>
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
                renderItem={(record) => renderLink(record.url, record)}
                addBtnRender={(addSuccessCall) => {
                    return (
                        <CreateOrEditLink
                            record={{ id: 0, url: "", linkName: "" }}
                            offline={disabled}
                            editSuccessCall={addSuccessCall}
                        >
                            <Button type="primary" disabled={disabled} style={surface.addButton}>
                                {getRes().add}
                            </Button>
                        </CreateOrEditLink>
                    );
                }}
                datasource={data}
                editBtnRender={(_id, record, editSuccessCall) => (
                    <CreateOrEditLink offline={disabled} record={record} editSuccessCall={editSuccessCall}>
                        <Button
                            type="text"
                            disabled={disabled}
                            size="middle"
                            title={getRes().edit}
                            icon={<EditIcon style={surface.editIcon} />}
                        />
                    </CreateOrEditLink>
                )}
                deleteApi={"/api/admin/link/delete"}
            />
        </>
    );
};

export default BLink;

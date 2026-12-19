import ItemIcon from "@zrlog/ui/icons/folder";
import ManagementPage from "../../common/ManagementPage";
import { ManagementEntry, AddAction, EditAction } from "../../common/ManagementEntry";
import BaseTable, { PageDataSource } from "../../common/BaseTable";
import { getRes } from "../../utils/constants";
import CreateOrEditType from "./create_or_edit_type";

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
    const res = getRes();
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
        <ManagementPage>
            <BaseTable
                showTotal
                defaultPageSize={10}
                offline={disabled}
                renderItem={(record) => (
                    <ManagementEntry
                        icon={<ItemIcon />}
                        name={record.typeName}
                        url={record.url}
                        metric={res.articleType.size}
                        value={getArticleCount(record)}
                    >
                        {record.alias && <span>{record.alias}</span>}
                        {record.remark && <span>{record.remark}</span>}
                    </ManagementEntry>
                )}
                addBtnRender={(addSuccessCall) => {
                    return (
                        <CreateOrEditType
                            record={{ id: 0, typeName: "", alias: "" }}
                            offline={disabled}
                            editSuccessCall={addSuccessCall}
                        >
                            <AddAction disabled={disabled} label={res.articleType.add} />
                        </CreateOrEditType>
                    );
                }}
                editBtnRender={(_id, record, editSuccessCall) => (
                    <CreateOrEditType offline={disabled} record={record} editSuccessCall={editSuccessCall}>
                        <EditAction disabled={disabled} />
                    </CreateOrEditType>
                )}
                deleteDisabledTip={getDeleteDisabledTip}
                datasource={data}
                deleteApi={"/api/admin/type/delete"}
            />
        </ManagementPage>
    );
};

export default Type;

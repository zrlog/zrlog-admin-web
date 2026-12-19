import ItemIcon from "@zrlog/ui/icons/link";
import ManagementPage from "../../common/ManagementPage";
import { ManagementEntry, AddAction, EditAction } from "../../common/ManagementEntry";
import BaseTable, { PageDataSource } from "../../common/BaseTable";
import { getRes, getLabelValueSeparator } from "../../utils/constants";
import CreateOrEditLink from "./create_or_edit_link";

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
    const res = getRes();
    return (
        <ManagementPage>
            <BaseTable
                showTotal
                defaultPageSize={10}
                offline={disabled}
                renderItem={(record) => (
                    <ManagementEntry
                        icon={<ItemIcon />}
                        name={record.linkName || record.url}
                        url={record.url}
                        metric={res.order}
                        value={record.sort}
                    >
                        {record.linkName && <span>{record.url}</span>}
                        {record.alt && <span>{record.alt}</span>}
                        {record.icon && (
                            <span>
                                {res.icon}
                                {getLabelValueSeparator()}
                                {record.icon}
                            </span>
                        )}
                    </ManagementEntry>
                )}
                addBtnRender={(addSuccessCall) => {
                    return (
                        <CreateOrEditLink
                            record={{ id: 0, url: "", linkName: "" }}
                            offline={disabled}
                            editSuccessCall={addSuccessCall}
                        >
                            <AddAction disabled={disabled} label={res.link.add} />
                        </CreateOrEditLink>
                    );
                }}
                datasource={data}
                editBtnRender={(_id, record, editSuccessCall) => (
                    <CreateOrEditLink offline={disabled} record={record} editSuccessCall={editSuccessCall}>
                        <EditAction disabled={disabled} />
                    </CreateOrEditLink>
                )}
                deleteApi={"/api/admin/link/delete"}
            />
        </ManagementPage>
    );
};

export default BLink;

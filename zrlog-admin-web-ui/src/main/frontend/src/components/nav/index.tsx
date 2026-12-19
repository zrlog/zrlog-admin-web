import ItemIcon from "@zrlog/ui/icons/list";
import ManagementPage from "../../common/ManagementPage";
import { ManagementEntry, AddAction, EditAction } from "../../common/ManagementEntry";
import BaseTable, { PageDataSource } from "../../common/BaseTable";
import { getRes, getLabelValueSeparator } from "../../utils/constants";
import CreateOrEditNav from "./create_or_edit_nav";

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
                        name={record.navName || record.url}
                        url={record.jumpUrl}
                        metric={res.order}
                        value={record.sort}
                    >
                        {record.navName && <span>{record.url}</span>}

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
                        <CreateOrEditNav
                            record={{ id: -1, navName: "", url: "", icon: "" }}
                            offline={disabled}
                            editSuccessCall={addSuccessCall}
                        >
                            <AddAction disabled={disabled} label={res.nav.add} />
                        </CreateOrEditNav>
                    );
                }}
                editBtnRender={(_id, record, editSuccessCall) => (
                    <CreateOrEditNav offline={disabled} record={record} editSuccessCall={editSuccessCall}>
                        <EditAction disabled={disabled} />
                    </CreateOrEditNav>
                )}
                datasource={data}
                deleteApi={"/api/admin/nav/delete"}
            />
        </ManagementPage>
    );
};

export default Nav;

import CloseIcon from "@zrlog/ui/icons/close";
import { Drawer } from "antd";
import { ReactNode } from "react";
import { getRes } from "../utils/constants";

type AdminNavigationDrawerProps = {
    open: boolean;
    width: number;
    onClose: () => void;
    children: ReactNode;
};

const AdminNavigationDrawer = ({ open, width, onClose, children }: AdminNavigationDrawerProps) => (
    <Drawer
        placement="left"
        open={open}
        onClose={onClose}
        closeIcon={<CloseIcon style={{ fontSize: 18 }} />}
        closable={{ placement: "end", "aria-label": getRes().common.close }}
        getContainer={false}
        size={width}
        title={getRes().common.management}
        rootStyle={{ position: "fixed", height: "100dvh" }}
        styles={{ body: { padding: 0, overflow: "hidden" } }}
    >
        {children}
    </Drawer>
);

export default AdminNavigationDrawer;

import ChevronsLeftIcon from "@zrlog/ui/icons/chevrons-left";
import ChevronsRightIcon from "@zrlog/ui/icons/chevrons-right";
import MenuIcon from "@zrlog/ui/icons/menu";
import { Button } from "antd";
import { getRes } from "../utils/constants";

type NavigationTriggerButtonProps = {
    expanded: boolean;
    drawerMode: boolean;
    onClick: () => void;
};

const NavigationTriggerButton = ({ expanded, drawerMode, onClick }: NavigationTriggerButtonProps) => {
    const Icon = drawerMode ? MenuIcon : expanded ? ChevronsLeftIcon : ChevronsRightIcon;
    const label = expanded ? getRes().common.collapseNavigation : getRes().common.expandNavigation;
    return (
        <Button
            className="admin-navigation-trigger"
            aria-label={label}
            title={label}
            aria-expanded={expanded}
            type="text"
            onClick={onClick}
            icon={<Icon size={drawerMode ? 18 : 20} />}
        />
    );
};

export default NavigationTriggerButton;

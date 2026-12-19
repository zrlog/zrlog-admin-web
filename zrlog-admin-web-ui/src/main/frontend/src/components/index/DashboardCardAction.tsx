import ChevronRightIcon from "@zrlog/ui/icons/chevron-right";
import { Button } from "antd";
import { useTheme } from "antd-style";
import { CSSProperties, ReactNode } from "react";
import { Link } from "react-router-dom";

type DashboardCardActionProps =
    | {
          children: ReactNode;
          to: string;
          onClick?: never;
      }
    | {
          children: ReactNode;
          to?: never;
          onClick: () => void;
      };

const DashboardCardAction = (props: DashboardCardActionProps) => {
    const theme = useTheme();
    const actionStyle: CSSProperties = {
        display: "flex",
        alignItems: "center",
        color: theme.colorTextSecondary,
        fontSize: 13,
        gap: 4,
        whiteSpace: "nowrap",
    };
    const content = (
        <>
            <span>{props.children}</span>
            <ChevronRightIcon />
        </>
    );

    if (props.to !== undefined) {
        return (
            <Link to={props.to} style={actionStyle}>
                {content}
            </Link>
        );
    }

    return (
        <Button
            type="link"
            onClick={props.onClick}
            style={{
                ...actionStyle,
                border: 0,
                height: "auto",
                padding: 0,
                fontFamily: "inherit",
                fontSize: "inherit",
                fontWeight: "inherit",
                lineHeight: "inherit",
            }}
        >
            {content}
        </Button>
    );
};

export default DashboardCardAction;

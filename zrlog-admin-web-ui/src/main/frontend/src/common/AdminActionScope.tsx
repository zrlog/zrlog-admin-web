import { ConfigProvider, ConfigProviderProps } from "antd";
import { PropsWithChildren, useContext, useMemo } from "react";
import "./admin-actions.css";

// Preserve the active theme's semantic classes and loading icon, including inside portals.
export default function AdminActionScope({ children }: PropsWithChildren) {
    const { button } = useContext(ConfigProvider.ConfigContext);
    const actions = useMemo<ConfigProviderProps["button"]>(
        () => ({
            ...button,
            classNames: (context) => {
                const base = typeof button?.classNames === "function" ? button.classNames(context) : button?.classNames;
                const { icon, children: label } = context.props;
                if (icon || typeof label !== "string") return base || {};
                return { ...base, root: [base?.root, "admin-text-action"].filter(Boolean).join(" ") };
            },
        }),
        [button]
    );
    return <ConfigProvider button={actions}>{children}</ConfigProvider>;
}

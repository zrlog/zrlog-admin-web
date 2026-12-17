import { SettingsSaveTarget } from "../../layout/settings-header";
import { useSettingsLeave } from "./settings-leave";
import { Button, Space, theme as antdTheme } from "antd";
import { createContext, MouseEvent, ReactNode, useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { getRes } from "../../utils/constants";
import { useResponsiveFormLayout } from "../../utils/responsive-form";

export const SettingsSubmitTarget = createContext<HTMLDivElement | null>(null);

// Block interaction immediately, but skip the grey flash on fast cache refreshes.
export function useSettingsRefresh(offline: boolean, offlineData: boolean) {
    const refreshing = offlineData && !offline;
    const [slow, setSlow] = useState(false);
    useEffect(() => {
        if (!refreshing) {
            setSlow(false);
            return;
        }
        const timer = window.setTimeout(() => setSlow(true), 200);
        return () => window.clearTimeout(timer);
    }, [refreshing]);
    return { refreshing: refreshing && !slow, disabled: offline || (offlineData && slow) };
}

function blockRefreshClick(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
}

type SettingsSubmitBarProps = {
    dirty?: boolean;
    onUndo?: () => void;
    refreshing?: boolean;
    formId?: string;
    disabled?: boolean;
    loading?: boolean;
    label?: string;
    actions?: ReactNode;
    children?: ReactNode;
};

const SettingsSubmitBar = ({
    dirty,
    onUndo,
    refreshing,
    formId,
    disabled,
    loading,
    label,
    actions,
    children,
}: SettingsSubmitBarProps) => {
    const { token: theme } = antdTheme.useToken();
    const { narrow } = useResponsiveFormLayout();
    const target = useContext(SettingsSubmitTarget);
    const saveTarget = useContext(SettingsSaveTarget);
    const guard = refreshing ? { "aria-disabled": true, onClickCapture: blockRefreshClick } : undefined;
    const destination = saveTarget ?? target;
    useSettingsLeave(!!dirty);
    const undo = dirty && onUndo && (
        <Button
            type="text"
            htmlType="button"
            disabled={!!disabled || !!loading}
            onClick={onUndo}
            style={narrow ? { paddingInline: 8 } : undefined}
        >
            {narrow ? getRes().common.undoShort : getRes().common.undoChanges}
        </Button>
    );
    const saveDisabled = !!disabled || dirty === false;
    if (destination && formId) {
        // Keep independent actions mounted while the form changes.
        const showSave = !saveTarget || dirty !== false;
        return (
            <>
                {(actions || showSave) &&
                    createPortal(
                        <Space size={narrow ? 4 : 8} {...guard}>
                            {actions}
                            {undo}
                            {showSave && (
                                <Button
                                    type="primary"
                                    htmlType="submit"
                                    form={formId}
                                    loading={loading}
                                    disabled={saveDisabled}
                                    data-settings-dirty={dirty || undefined}
                                    style={narrow ? { paddingInline: 10 } : undefined}
                                >
                                    {narrow ? getRes().common.save : label ?? getRes().common.saveChanges}
                                </Button>
                            )}
                        </Space>,
                        destination
                    )}
                {children}
            </>
        );
    }
    const spacing = narrow ? theme.paddingSM : theme.padding;
    return (
        <div
            style={{
                position: "sticky",
                bottom: 0,
                paddingTop: spacing,
                paddingBottom: `calc(${spacing}px + env(safe-area-inset-bottom))`,
                background: theme.colorBgContainer,
                zIndex: 10,
                marginTop: narrow ? theme.marginSM : theme.marginLG,
                borderTop: `${theme.lineWidth}px ${theme.lineType} ${theme.colorBorderSecondary}`,
            }}
        >
            <Space wrap size={narrow ? 4 : 8} {...guard}>
                {actions}
                {undo}
                <Button
                    enterKeyHint="enter"
                    loading={loading}
                    disabled={saveDisabled}
                    data-settings-dirty={dirty || undefined}
                    type="primary"
                    htmlType="submit"
                >
                    {label ?? (formId ? getRes().common.saveChanges : getRes().submit)}
                </Button>
            </Space>
            {children}
        </div>
    );
};

export default SettingsSubmitBar;

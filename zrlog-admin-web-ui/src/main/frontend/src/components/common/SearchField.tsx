import Input from "@zrlog/ui/antd/Input";
import SearchIcon from "@zrlog/ui/icons/search";
import { theme, InputProps, InputRef } from "antd";
import { forwardRef } from "react";

const SearchField = forwardRef<InputRef, InputProps>(({ style, ...props }, ref) => {
    const { token } = theme.useToken();
    const isMac = /macintosh|mac os x/i.test(navigator.userAgent);
    return (
        <Input
            {...props}
            ref={ref}
            prefix={<SearchIcon style={{ fontSize: 20, color: token.colorTextTertiary }} />}
            suffix={
                <span
                    style={{
                        fontSize: 12,
                        border: `${token.lineWidth}px ${token.lineType} ${token.colorBorder}`,
                        borderRadius: token.borderRadiusSM,
                        padding: "0 4px",
                        backgroundColor: token.colorFillQuaternary,
                        color: token.colorTextTertiary,
                        lineHeight: "18px",
                        userSelect: "none",
                        whiteSpace: "nowrap",
                    }}
                >
                    {isMac ? "⌘ K" : "Ctrl K"}
                </span>
            }
            style={{ borderRadius: token.borderRadiusLG, ...style }}
        />
    );
});
SearchField.displayName = "SearchField";
export default SearchField;

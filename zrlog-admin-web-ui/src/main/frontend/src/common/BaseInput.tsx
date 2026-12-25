import Input from "@zrlog/ui/antd/Input";
import {InputRef} from "antd";
import React, {forwardRef, ReactElement, ReactNode, RefObject, useState} from "react";
import {InputStatus} from "antd/es/_util/statusUtils";
import {Variant} from "antd/es/config-provider/context";
import {SizeType} from "antd/es/config-provider/SizeContext";

type BaseInputProps = {
    addonBefore?: ReactElement | string;
    placeholder?: string;
    defaultValue?: string;
    name?: string;
    status?: InputStatus;
    onChange: (value: string) => void;
    required?: boolean;
    hidden?: boolean;
    maxLength?: number;
    readOnly?: boolean;
    variant?: Variant;
    size?: SizeType;
    ref?: RefObject<InputRef>;
    style?: React.CSSProperties;
    prefix?: ReactNode;
    suffix?: ReactNode;
};
const BaseInput = forwardRef<InputRef, BaseInputProps>(
    (
        {
            hidden,
            onChange,
            addonBefore,
            status,
            defaultValue,
            placeholder,
            style,
            variant,
            size,
            maxLength,
            readOnly,
            prefix,
            suffix,
        },
        ref
    ) => {
        const [inputValue, setInputValue] = useState<string>(defaultValue || "");
        const [isComposing, setIsComposing] = useState<boolean>(false);

        const handleInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
            setInputValue(e.target.value);
            if (!isComposing) {
                onChange(e.target.value);
            }
        };

        return (
            <Input
                style={{
                    ...style,
                    display: hidden ? "none" : "flex",
                }}
                prefix={prefix}
                suffix={suffix}
                defaultValue={defaultValue}
                ref={ref}
                variant={variant}
                status={status}
                maxLength={maxLength}
                readOnly={readOnly}
                addonBefore={addonBefore}
                size={size}
                onChange={handleInputChange}
                onCompositionStart={() => setIsComposing(true)}
                onCompositionUpdate={() => setIsComposing(true)}
                onCompositionEnd={async () => {
                    setIsComposing(false);
                    onChange(inputValue);
                }}
                placeholder={placeholder}
            />
        );
    }
);
export default BaseInput;

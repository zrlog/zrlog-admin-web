import styled from "styled-components";

// Modal and drawer portals live outside the main layout.
export const SettingsFields = styled.div<{ $borderColor: string }>`
    container-type: inline-size;

    && .setting-item {
        margin: 0;
        padding: 16px 0;
    }

    .setting-item + .setting-item {
        border-top: 1px solid ${(props) => props.$borderColor};
    }

    .setting-item > .ant-form-item-row {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 46%);
        align-items: center;
        gap: 10px 28px;
    }

    .setting-item .ant-form-item-label {
        text-align: start;
        white-space: normal;
        padding: 0;
    }

    .setting-item .ant-form-item-label > label {
        height: auto;
        line-height: 1.55;
        white-space: normal;
        overflow-wrap: anywhere;
    }

    .setting-item:not(.setting-item-stacked)
        > .ant-form-item-row
        > .ant-form-item-control
        .ant-form-item-control-input-content {
        text-align: end;
    }

    .setting-item
        .ant-form-item-control-input-content
        > :is(.ant-select, .ant-input-number, .ant-input-number-affix-wrapper, .ant-input-affix-wrapper, .ant-input) {
        width: 100%;
        min-width: 0;
    }

    .setting-item .ant-select,
    .setting-item .ant-form-item-explain {
        text-align: start;
    }

    /* Direct numeric and single-choice controls share a compact column.
       Long options opt out. Compound fields keep their own layout. */
    .setting-item-inline:where(:not(.setting-item-wide):has(.ant-form-item-control-input-content
                > :is(.ant-input-number, .ant-input-number-affix-wrapper, .ant-select-single)))
        > .ant-form-item-row {
        grid-template-columns: minmax(0, 1fr) minmax(0, 180px);
    }

    .setting-item-inline:has(.ant-color-picker-trigger) > .ant-form-item-row,
    .setting-item-toggle > .ant-form-item-row {
        grid-template-columns: minmax(0, 1fr) auto;
    }

    .setting-item-stacked > .ant-form-item-row {
        grid-template-columns: minmax(0, 1fr);
    }

    @container (max-width: 560px) {
        .setting-item-inline > .ant-form-item-row {
            grid-template-columns: minmax(0, 1fr);
        }
    }
`;

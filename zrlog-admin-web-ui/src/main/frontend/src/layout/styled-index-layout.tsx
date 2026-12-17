import styled from "styled-components";
import { colorToRgba } from "./slider";

type StyledIndexLayoutProps = {
    compactMode: boolean;
    colorPrimary: string;
    borderRadius: number;
    borderRadiusLG: number;
    lineWidth: number;
    lineType: string;
    colorBgContainer: string;
    colorBorderSecondary: string;
    colorError: string;
    colorFillQuaternary: string;
    colorFillSecondary: string;
    textColor: string;
    textSecondaryColor: string;
};

const StyledIndexLayout = styled.div<StyledIndexLayoutProps>`
    position: relative;

    .settings-select-popup,
    .settings-select-popup-list {
        overscroll-behavior-x: none;
        overscroll-behavior-y: contain;
        -webkit-overflow-scrolling: touch;
        touch-action: pan-y;
    }

    .settings-select-popup-list {
        max-height: min(320px, calc(100dvh - 168px));
        overflow-y: auto;
    }

    .admin-header-icon-entry {
        position: relative;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 40px;
        height: 40px;
        min-width: 40px;
        padding: 0;
        flex-shrink: 0;
        border-radius: ${(props) => props.borderRadiusLG}px;
        color: ${(props) => props.textColor};
    }

    .admin-header-icon-entry:not(:disabled):hover,
    .admin-header-icon-entry[aria-current="page"] {
        color: ${(props) => props.colorPrimary};
        background: ${(props) => props.colorFillSecondary};
    }

    .admin-header-icon-entry:focus-visible {
        outline: ${(props) => props.lineWidth * 2}px ${(props) => props.lineType} ${(props) => props.colorPrimary};
        outline-offset: 2px;
    }

    @media (pointer: coarse) {
        .admin-header-icon-entry::after {
            content: "";
            position: absolute;
            top: 50%;
            left: 50%;
            width: 44px;
            height: 44px;
            transform: translate(-50%, -50%);
        }
    }

    /* Menu styling */

    .ant-menu-inline,
    .ant-menu-vertical,
    .ant-menu-vertical-left {
        border: 0;
    }

    /* Vertical menu items with stacked icon+text */

    .ant-menu-title-content > a {
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        height: 100%;
        width: 100%;
        gap: 4px;
        background: transparent !important;
    }

    .ant-menu-item a {
        background: transparent !important;
    }

    .ant-menu-item > a > span,
    .ant-menu-submenu-title > span {
    }

    /* Custom heights for top-level menu items */

    .ant-menu-vertical > .ant-menu-item,
    .ant-menu-vertical-left > .ant-menu-item,
    .ant-menu-vertical-right > .ant-menu-item,
    .ant-menu-inline > .ant-menu-item,
    .ant-menu-vertical > .ant-menu-submenu > .ant-menu-submenu-title,
    .ant-menu-vertical-left > .ant-menu-submenu > .ant-menu-submenu-title,
    .ant-menu-vertical-right > .ant-menu-submenu > .ant-menu-submenu-title,
    .ant-menu-inline > .ant-menu-submenu > .ant-menu-submenu-title {
        height: ${(props) => (props.compactMode ? 54 : 68)}px;
        line-height: 1.5;
        padding: 0;
        margin-bottom: 6px;
        position: relative;
        overflow: hidden;
    }

    /* Submenu items - Second level */

    .ant-menu-sub {
        background: transparent !important;
    }

    .ant-menu-submenu {
        display: flex !important;
        justify-content: center !important;
    }

    .ant-menu-sub > .ant-menu-item {
        margin-bottom: 4px;
        margin-left: 0 !important;
        padding-left: 0 !important;
        display: flex !important;
        justify-content: center !important;

        a {
            display: flex !important;
            flex-direction: column !important;
            justify-content: center !important;
            align-items: center !important;
            text-align: center !important;
            width: 100%;
            padding: 0 !important;
        }

        .menu-title {
            text-align: center !important;
            margin-left: 0 !important;
            display: block !important;
            font-weight: 500;
        }

        &:hover {
            background: ${(props) => colorToRgba(props.colorPrimary, 0.08)} !important;
        }
    }

    .ant-menu-sub .ant-menu-item-selected {
        background: ${(props) => colorToRgba(props.colorPrimary, 0.16)} !important;
        .menu-title {
            color: ${(props) => props.colorPrimary};
            font-weight: 600;
        }
    }

    /* Menu item shape */

    .ant-menu .ant-menu-item,
    .ant-menu-submenu-title {
        margin-inline: 12px;
        width: calc(100% - 24px);
    }

    .ant-menu .ant-menu-item {
        position: relative;
    }

    /* Submenu Title */

    .ant-menu-submenu-title > i {
        display: none;
    }

    .ant-menu-submenu-title {
        margin: 0;
    }

    .ant-menu-submenu-title:hover {
        color: inherit;
    }

    .userAvatarImg {
        border: ${(props) => `${props.lineWidth}px ${props.lineType} ${props.colorBorderSecondary}`};
        background: transparent;
    }

    /* Menu hover/focus states */

    .ant-menu-item:hover,
    .ant-menu-submenu-title:hover {
        background: ${(props) => colorToRgba(props.colorPrimary, 0.08)} !important;
        color: ${(props) => props.colorPrimary} !important;
        box-shadow: none;
    }

    .ant-menu-item-selected {
        background: ${(props) => colorToRgba(props.colorPrimary, 0.12)} !important;
        color: ${(props) => props.colorPrimary} !important;
        font-weight: 600;
        box-shadow: none;

        a {
            background: transparent !important;
        }
    }

    .ant-menu-item-selected a {
        color: ${(props) => props.colorPrimary} !important;
        font-weight: 600;
        background: transparent !important;
    }

    /* Card baseline styling */

    .ant-card {
        border: ${(props) => `${props.lineWidth}px ${props.lineType} ${props.colorBorderSecondary}`};
        background: ${(props) => props.colorBgContainer};
        box-shadow: none;

        &:hover {
            box-shadow: none;
        }
    }

    .ant-card-head {
        border-bottom: ${(props) => `${props.lineWidth}px ${props.lineType} ${props.colorBorderSecondary}`};
        font-weight: 600;
    }

    /* Table baseline styling */

    .ant-table {
        background: ${(props) => props.colorBgContainer};

        /* Elegant table header */

        thead > tr > th {
            background: ${(props) => props.colorFillQuaternary};
            font-weight: 600;
            color: ${(props) => props.textSecondaryColor};
            border-bottom: ${(props) => `${props.lineWidth * 2}px ${props.lineType} ${props.colorBorderSecondary}`};
            padding: 16px;

            &::before {
                display: none;
            }
        }

        /* Table rows with elegant spacing */

        tbody > tr {
            border-bottom: ${(props) => `${props.lineWidth}px ${props.lineType} ${props.colorBorderSecondary}`};

            > td {
                padding: 16px;
                border-bottom: ${(props) => `${props.lineWidth}px ${props.lineType} ${props.colorBorderSecondary}`};
            }

            &:hover {
                background: ${(props) => props.colorFillQuaternary};
            }

            &:last-child > td {
                border-bottom: none;
            }
        }
    }

    /* Refined Buttons */
    /* Upload list hidden as per original */

    .ant-upload-list {
        display: none;
    }

    ul {
        margin-bottom: 0;
    }

    /* Typography Overrides */

    .ant-typography h3,
    h3.ant-typography {
        margin-bottom: 0.5em;
        font-weight: 700;
        line-height: 1.35;
    }

    .ant-typography h4,
    h4.ant-typography {
        margin-bottom: 0.5em;
        font-weight: 600;
        line-height: 1.4;
    }

    .ant-menu {
        text-align: center;
        box-shadow: none;
    }

    .ant-menu .menu-title {
        margin-left: 0 !important;
        line-height: 1.2;
        display: block;
        margin-top: 4px;
        font-weight: 500;
    }

    .ant-form-item-explain-error {
        color: ${(props) => props.colorError};
    }

    .ant-form-item-has-error .ant-radio-group {
        border: ${(props) => `${props.lineWidth}px ${props.lineType} ${props.colorError}`};
    }

    .ant-upload {
        padding: 0 !important;
        box-sizing: content-box;
    }

    /* Refined Input Fields */

    /* The default theme supplies field states through component tokens. */
    &:not(.admin-material-shell) {
        .ant-input,
        .ant-input-number,
        .ant-select-selector {
            &:hover {
                border-color: ${(props) => props.colorPrimary}80;
            }

            &:focus,
            &:focus-within {
                border-color: ${(props) => props.colorPrimary};
                box-shadow: 0 0 0 3px ${(props) => props.colorPrimary}15;
            }
        }
    }

    .ant-typography {
        line-height: 1.65;
    }

    h1.ant-typography,
    .ant-typography h1 {
        font-weight: 700;
        letter-spacing: -0.02em;
    }

    h2.ant-typography,
    .ant-typography h2 {
        font-weight: 600;
        letter-spacing: -0.01em;
    }

    h3.ant-typography,
    .ant-typography h3 {
        font-weight: 600;
    }

    /* Form spacing improvements */

    .ant-form-item {
        margin-bottom: 24px;
    }

    .ant-form-item-label > label {
        font-weight: 500;
        color: ${(props) => props.textSecondaryColor};
    }

    /* Floating button */
    .ant-float-btn-body {
        border-radius: 50% !important;
        background: ${(props) => props.colorFillSecondary} !important;
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .ant-float-btn {
        border-radius: 50% !important;
        box-shadow: none;

        &:hover .ant-float-btn-body {
            background: ${(props) => props.colorFillQuaternary} !important;
        }
    }

    .ant-float-btn-group {
        border-radius: ${(props) => props.borderRadiusLG}px !important;
        .ant-float-btn-body {
            border-radius: ${(props) => props.borderRadiusLG}px !important;
        }
    }

    .admin-header-start,
    .admin-site,
    .admin-site-link,
    .admin-nav-item,
    .admin-nav-heading,
    .admin-account-button,
    .settings-back,
    .settings-mobile-nav {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
        color: ${(props) => props.textColor};
        line-height: 1.5;
    }

    .admin-site {
        box-sizing: border-box;
        justify-content: space-between;
        padding: 0 10px 0 16px;
    }

    .admin-site[data-expanded="false"] {
        padding: 0;
        gap: 12px;
    }

    .admin-site[data-expanded="false"] .admin-site-link {
        width: var(--admin-navigation-size);
        justify-content: center;
    }

    .admin-site-link {
        font-size: 16px;
        font-weight: 600;
    }

    .admin-site-icon {
        display: grid;
        place-items: center;
        flex: 0 0 36px;
        height: 36px;
        font-size: 20px;
        border-radius: ${(props) => props.borderRadius}px;
        background: ${(props) => props.colorPrimary};
        color: white;
    }

    .admin-site-name,
    .admin-breadcrumb,
    .admin-account-info strong,
    .admin-account-info small {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
    }

    .admin-navigation-trigger.ant-btn {
        flex: none;
        width: 36px;
        height: 36px;
        color: ${(props) => props.textSecondaryColor};
    }

    .admin-site[data-expanded="false"] + .admin-breadcrumb {
        padding-inline-start: 4px;
    }

    .admin-breadcrumb {
        padding-inline-start: 14px;
        font-size: 14px;
    }

    .admin-breadcrumb span {
        color: ${(props) => props.textSecondaryColor};
        margin-right: 6px;
    }

    .admin-breadcrumb strong {
        font-size: 18px;
        font-weight: 600;
    }

    @media (max-width: 991px) {
        .admin-site {
            padding-inline-start: 0;
            gap: 4px;
        }
        .admin-site-link {
            font-size: 15px;
        }
    }

    .sidebar-shell {
        display: flex;
        flex-direction: column;
        min-height: 0;
        height: 100%;
        background: ${(props) => props.colorBgContainer};
    }

    .admin-nav {
        flex: 1;
        min-height: 0;
        overflow-x: hidden;
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
        padding: 16px 10px;
    }

    :where(button).admin-nav-heading,
    .admin-account-button {
        background: transparent;
        font: inherit;
        text-align: left;
        cursor: pointer;
        border: 0;
        width: 100%;
    }

    .admin-nav-item,
    .admin-nav-heading,
    .admin-account-button,
    .settings-back {
        border-radius: ${(props) => Math.min(10, props.borderRadiusLG)}px;
        padding: 0 14px;
        min-height: ${(props) => (props.compactMode ? 36 : 42)}px;
        font-weight: 500;
    }

    .admin-nav-group:not(:first-child) {
        margin-top: 14px;
    }

    .admin-nav-item {
        font-weight: 400;
    }

    /* Labels appear before the sidebar finishes expanding. Keep row heights stable. */
    .admin-nav-item,
    .settings-back,
    .admin-nav-heading {
        white-space: nowrap;
        overflow: clip;
    }

    .admin-nav-icon {
        display: inline-flex;
        flex-shrink: 0;
    }

    .admin-nav-heading {
        justify-content: space-between;
        min-height: 32px;
        font-size: 12px;
        color: ${(props) => props.textSecondaryColor};
    }

    button.admin-nav-heading::after {
        content: "";
        width: 6px;
        height: 6px;
        border: solid currentColor;
        border-width: 0 1px 1px 0;
        transform: rotate(45deg);
    }

    .admin-nav-heading[aria-expanded="false"]::after {
        transform: rotate(-45deg);
    }

    .admin-nav-item:hover,
    button.admin-nav-heading:hover,
    .admin-account-button:hover,
    .admin-account-button.ant-dropdown-open,
    .settings-back:hover {
        color: ${(props) => props.textColor};
        background: ${(props) => props.colorFillQuaternary};
    }

    .admin-nav-item[aria-current="page"] {
        background: ${(props) => colorToRgba(props.colorPrimary, 0.11)};
        color: ${(props) => props.colorPrimary};
        font-weight: 600;
    }

    .admin-nav .admin-nav-write {
        justify-content: center;
        background: ${(props) => props.colorPrimary};
        color: white;
        font-weight: 600;
        margin-bottom: 14px;
    }

    .admin-nav-write:hover {
        filter: brightness(1.08);
    }

    .admin-nav[data-expanded="false"] .admin-nav-item,
    .settings-sidebar[data-expanded="false"] .settings-back {
        padding: 0;
        justify-content: center;
    }

    .admin-nav[data-expanded="false"] .admin-nav-group:not(:first-child) {
        margin-top: 8px;
        padding-top: 8px;
        border-top: ${(props) => `${props.lineWidth}px ${props.lineType} ${props.colorBorderSecondary}`};
    }

    .admin-account {
        margin: 0 8px;
        border-top: ${(props) => `${props.lineWidth}px ${props.lineType} ${props.colorBorderSecondary}`};
        display: flex;
        align-items: center;
        flex-shrink: 0;
        box-sizing: border-box;
        height: calc(var(--admin-navigation-size) + env(safe-area-inset-bottom));
        padding-bottom: env(safe-area-inset-bottom);
    }

    .admin-account-button {
        justify-content: center;
        min-height: 44px;
        padding: 0 8px;
        line-height: 1.3;
    }

    .admin-nav[data-expanded="false"] + .admin-account .admin-account-button {
        padding: 0;
    }

    .admin-account-info {
        display: flex;
        flex: 1;
        flex-direction: column;
        min-width: 0;
    }

    .admin-account-info small {
        color: ${(props) => props.textSecondaryColor};
        font-size: 12px;
    }

    .settings-sidebar {
        width: var(--admin-panel-width);
        transition: width var(--admin-sidebar-duration);
        overflow: hidden;
        box-sizing: border-box;
        flex: none;
        border-right: ${(props) => `${props.lineWidth}px ${props.lineType} ${props.colorBorderSecondary}`};
    }

    @media (prefers-reduced-motion: reduce) {
        .settings-sidebar {
            transition: none;
        }
    }

    .settings-search {
        display: flex;
        flex: none;
        justify-content: center;
        padding: 0 10px;
        overflow: hidden;
    }

    .settings-return {
        margin: 0 10px;
        min-height: 64px;
        display: grid;
        align-items: center;
    }

    /* Responsive settings fields */
    .settings-page-body {
        container-type: inline-size;
    }

    .settings-page-body .setting-item {
        margin: 0;
        padding: 16px 0;
    }

    .setting-item + .setting-item {
        border-top: 1px solid ${(props) => props.colorBorderSecondary};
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

    .settings-page-header {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 12px;
        flex: none;
    }

    .settings-header-title:not(:empty) + strong,
    .settings-header-title:empty,
    .settings-submit-slot:empty {
        display: none;
    }

    @media (max-width: 359px) {
        .settings-mobile-nav.settings-mobile-nav {
            padding-inline: 2px 8px;
            gap: 4px;
        }

        .settings-mobile-nav .ant-select {
            padding-inline: 6px;
        }
    }

    .settings-mobile-nav .settings-back {
        flex: none;
        padding-inline: 8px;
    }

    .settings-mobile-nav {
        gap: 6px;
        flex-shrink: 0;
        padding: 8px 16px 8px 4px;
    }
`;

export default StyledIndexLayout;

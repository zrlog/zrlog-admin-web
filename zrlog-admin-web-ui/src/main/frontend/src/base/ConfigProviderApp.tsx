import { adminTheme } from "./admin-metrics";
import AdminEditorIconProvider from "../components/editor/AdminEditorIconProvider";
import { App, ConfigProvider, theme as antdTheme } from "antd";
import { useEffect, useState } from "react";
import { isOffline } from "../utils/env-utils";
import { observeConnectivity } from "../utils/backend-connectivity";
import { getBackendServerUrl } from "../utils/constants";
import { API_VERSION_PATH } from "../api";
import { getContextPath } from "../utils/helpers";
import zh_CN from "antd/es/locale/zh_CN";
import en_US from "antd/es/locale/en_US";
import { legacyLogicalPropertiesTransformer, StyleProvider } from "@ant-design/cssinjs";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import AppInit, {
    getColorPrimaryByRes,
    getLangByRes,
    getThemeByRes,
    isCompactModeByRes,
    isDarkModeByRes,
} from "./AppInit";
import {
    AppColorPrimaryState,
    AppCompactModeState,
    AppDarkState,
    AppLangState,
    AppState,
    AppThemeState,
} from "../type";
import { useThemeConfig } from "../utils/theme-utils";
import ThemeGlobalStyle from "./theme/ThemeGlobalStyle";
import { getAdminThemeDefinition } from "../utils/admin-themes";
import { UiIconProvider } from "@zrlog/ui/icons";
import { setEditorLang } from "@zrlog/editor/dist/editor/lang/editor-lang";

type ChangeAbleState = AppCompactModeState | AppColorPrimaryState | AppDarkState | AppLangState | AppThemeState;

declare global {
    interface Window {
        changeAppState?: (appState: ChangeAbleState | AppState) => void;
    }
}

export const changeAppState = (appState: ChangeAbleState | AppState) => {
    window.changeAppState?.(appState);
};

const getDefaultAppState = (): AppState => {
    return {
        lang: getLangByRes(),
        dark: isDarkModeByRes(),
        colorPrimary: getColorPrimaryByRes(),
        offline: isOffline(),
        theme: getThemeByRes(),
        compactMode: isCompactModeByRes(),
    };
};

let gAppState = getDefaultAppState();

export const getAppState = (): AppState => {
    return gAppState;
};

type ConfiguredAppContentProps = {
    appState: AppState;
    basePath: string;
    onInit: (newState: ChangeAbleState) => void;
};

const ConfiguredAppContent = ({ appState, basePath, onInit }: ConfiguredAppContentProps) => {
    const { token } = antdTheme.useToken();

    return (
        <ConfigProvider
            dropdown={{ styles: { itemIcon: { fontSize: 16, marginInlineEnd: 8 } } }}
            avatar={{
                style: {
                    borderRadius: token.borderRadiusLG,
                },
            }}
        >
            <App>
                <StyleProvider transformers={[legacyLogicalPropertiesTransformer]}>
                    <ThemeGlobalStyle theme={appState.theme} />
                    <BrowserRouter
                        basename={basePath}
                        future={{
                            v7_relativeSplatPath: true,
                            v7_startTransition: true,
                        }}
                    >
                        <Routes>
                            <Route
                                path={"/*"}
                                element={<AppInit lang={appState.lang} offline={appState.offline} onInit={onInit} />}
                            />
                        </Routes>
                    </BrowserRouter>
                </StyleProvider>
            </App>
        </ConfigProvider>
    );
};

const ConfigProviderApp = () => {
    const [appState, setState] = useState<AppState>(() => {
        // SsData has read the server payload before this render, but not at module import time.
        gAppState = getDefaultAppState();
        return gAppState;
    });
    // Shared editor components also appear in messages and lists before the editor is opened.
    setEditorLang(appState.lang === "en_US" ? "en_US" : "zh_CN");

    window.changeAppState = (newAppState: ChangeAbleState) => {
        setState((prevState) => {
            gAppState = {
                ...prevState,
                ...newAppState,
            };
            gAppState.theme = getAdminThemeDefinition(gAppState.theme).id;
            return gAppState;
        });
    };

    useEffect(
        () =>
            observeConnectivity(
                () => getBackendServerUrl() + API_VERSION_PATH.slice(1),
                (offline) =>
                    setState((previous) => {
                        if (previous.offline === offline) return previous;
                        gAppState = { ...previous, offline };
                        return gAppState;
                    })
            ),
        []
    );

    const basePath = getContextPath() + "admin";

    useEffect(() => {
        window.document.body.setAttribute("class", appState.dark ? "dark" : "light");
    }, [appState.dark]);

    const configProviderProps = useThemeConfig(appState);

    return (
        <UiIconProvider theme={appState.theme}>
            <ConfigProvider
                table={{
                    style: {
                        whiteSpace: "nowrap",
                    },
                }}
                drawer={{
                    closable: {
                        placement: "end",
                    },
                }}
                divider={{
                    style: {
                        margin: "16px 0",
                    },
                }}
                {...configProviderProps}
                theme={adminTheme(configProviderProps.theme, appState.compactMode)}
                locale={appState.lang.startsWith("en") ? en_US : zh_CN}
                // Keep SizeContext mounted when density changes so local page state survives.
                componentSize={appState.compactMode ? "small" : "medium"}
            >
                <AdminEditorIconProvider>
                    <ConfiguredAppContent
                        appState={appState}
                        basePath={basePath}
                        onInit={(newState) => {
                            setState((prevState) => {
                                return {
                                    ...prevState,
                                    ...newState,
                                };
                            });
                        }}
                    />
                </AdminEditorIconProvider>
            </ConfigProvider>
        </UiIconProvider>
    );
};

export default ConfigProviderApp;

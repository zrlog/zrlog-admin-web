import { getBackendServerUrl, getRes } from "../utils/constants";
import { FunctionComponent, useEffect, useState } from "react";
import { AdminCommonProps } from "../type";
import Offline from "../common/Offline";
import { Button, Grid, Result, Spin } from "antd";
import PluginFrame from "../common/PluginFrame";

type PluginData = {
    includePagePath: string;
};

const Plugin: FunctionComponent<AdminCommonProps<PluginData>> = ({ data, offline }) => {
    const pluginUrl = getBackendServerUrl() + data.includePagePath;
    const screens = Grid.useBreakpoint();
    const iframeHeight = screens.xl ? 1200 : "calc(100vh - 112px)";
    const iframeMinHeight = screens.md ? 720 : 520;
    const [attempt, setAttempt] = useState(0);
    const [state, setState] = useState<"loading" | "ready" | "error">("loading");
    useEffect(() => {
        if (offline) return;
        // A failed iframe still fires load. Check the plugin service without replaying a plugin action.
        const controller = new AbortController();
        let active = true;
        const timer = window.setTimeout(() => controller.abort(), 10000);
        setState("loading");
        fetch(getBackendServerUrl() + "admin/plugins/api/plugins", {
            signal: controller.signal,
            credentials: "include",
            cache: "no-store",
        })
            .then((response) => {
                if (active) setState(response.ok ? "ready" : "error");
            })
            .catch(() => {
                if (active) setState("error");
            })
            .finally(() => window.clearTimeout(timer));
        return () => {
            active = false;
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [offline, attempt, pluginUrl]);
    if (offline) {
        return <Offline />;
    }
    if (state === "loading") return <Spin style={{ display: "block", marginBlock: 48 }} />;
    if (state === "error")
        return (
            <Result
                status="warning"
                title={getRes().plugin.unavailable}
                extra={<Button onClick={() => setAttempt((v) => v + 1)}>{getRes().common.retry}</Button>}
            />
        );
    return (
        <div style={{ width: "100%", overflowX: "auto" }}>
            <PluginFrame
                title={getRes().plugin.title}
                height={iframeHeight}
                minHeight={iframeMinHeight}
                src={pluginUrl}
            />
        </div>
    );
};

export default Plugin;

import { useLayoutEffect, useRef, useState } from "react";
import { resolveApplicationServerUrl } from "../utils/application-server-url";
import { getRes } from "../utils/constants";

export const DESKTOP_PREVIEW_WIDTH = 1280;
export const MOBILE_PREVIEW_WIDTH = 390;

const previewDocument = (html: string, themeHomepage: boolean) => {
    const backend = resolveApplicationServerUrl(undefined, "");
    const base = new URL(backend || "/", location.origin);
    base.pathname = base.pathname.replace(/\/*$/, "/");
    const policy = [
        "default-src 'none'",
        // Script elements may run only in the opaque-origin homepage sandbox.
        ...(themeHomepage ? ["script-src-elem 'unsafe-inline' " + new URL("include/templates/", base).href] : []),
        "form-action 'none'",
        "base-uri " + base.origin,
        "style-src 'unsafe-inline' " + base.origin,
        "img-src data: " + base.origin,
        "font-src data: " + base.origin,
    ].join("; ");
    return (
        '<!doctype html><meta http-equiv="Content-Security-Policy" content="' +
        policy +
        '"><meta name="referrer" content="no-referrer"><base href="' +
        base.href +
        '">' +
        html
    );
};

export function PreviewFrame({
    html,
    width,
    themeHomepage = false,
}: {
    html: string;
    width: number;
    themeHomepage?: boolean;
}) {
    const host = useRef<HTMLDivElement>(null);
    const [scale, setScale] = useState(1);
    useLayoutEffect(() => {
        const node = host.current!;
        const fit = () => setScale(Math.min(1, Math.max(1, node.clientWidth) / width));
        fit();
        const observer = new ResizeObserver(fit);
        observer.observe(node);
        return () => observer.disconnect();
    }, [width]);

    return (
        <div
            ref={host}
            style={{ width: "100%", maxWidth: width, height: "100%", overflow: "hidden", marginInline: "auto" }}
        >
            <iframe
                sandbox={themeHomepage ? "allow-scripts" : ""}
                referrerPolicy="no-referrer"
                srcDoc={previewDocument(html, themeHomepage)}
                title={getRes().articleEdit.publishReview.siteTheme}
                style={{
                    border: 0,
                    width,
                    height: 100 / scale + "%",
                    background: "white",
                    transform: "scale(" + scale + ")",
                    transformOrigin: "top left",
                    display: "block",
                }}
            />
        </div>
    );
}

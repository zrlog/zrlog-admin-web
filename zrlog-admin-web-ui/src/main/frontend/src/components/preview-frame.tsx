import { useLayoutEffect, useRef, useState } from "react";
import { getRes } from "../utils/constants";

export const previewDocument = (html: string, backend: string) => {
    const base = new URL(backend || "/", location.origin);
    base.pathname = base.pathname.replace(/\/*$/, "/");
    const policy = [
        "default-src 'none'",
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

export function PreviewFrame({ html, width }: { html: string; width: number }) {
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
        <div ref={host} style={{ height: "100%", overflow: "hidden", maxWidth: width, marginInline: "auto" }}>
            <iframe
                sandbox=""
                referrerPolicy="no-referrer"
                srcDoc={html}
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

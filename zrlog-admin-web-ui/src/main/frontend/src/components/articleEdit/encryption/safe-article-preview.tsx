import {Empty} from "antd";
import HtmlPreviewPanel from "@zrlog/editor/core/editor/html-preview-panel";
import {getAppState} from "../../../base/ConfigProviderApp";
import {getRes} from "../../../utils/constants";

// A preview must not send URLs, embedded scripts, images or secret-bearing attributes to a host.
// Parse in an inert template, then rebuild only formatting elements, text and local code-highlight classes.
export function safePreview(html: string) {
    const template = document.createElement("template");
    template.innerHTML = html;
    const output = document.createElement("div");
    const allowed = new Set(["P", "DIV", "SPAN", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI",
        "PRE", "CODE", "BLOCKQUOTE", "STRONG", "EM", "B", "I", "BR", "HR", "TABLE", "THEAD", "TBODY",
        "TR", "TH", "TD", "DEL", "INS", "SUP", "SUB"]);
    const copy = (node: Node, parent: Node) => {
        if (node.nodeType === Node.TEXT_NODE) {
            parent.appendChild(document.createTextNode(node.textContent || ""));
            return;
        }
        if (!(node instanceof Element)) return;
        const tag = node.tagName.toUpperCase();
        if (["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "META", "LINK", "BASE", "SVG", "MATH", "TEMPLATE"].includes(tag)) return;
        const target = allowed.has(tag) ? document.createElement(tag.toLowerCase()) : parent;
        if (target !== parent) {
            if (["CODE", "SPAN"].includes(tag)) {
                const highlight = Array.from(node.classList).filter(name => /^hljs(?:-[a-z0-9_-]+)?$/.test(name));
                if (highlight.length) (target as Element).setAttribute("class", highlight.join(" "));
            }
            parent.appendChild(target);
        }
        node.childNodes.forEach(child => copy(child, target));
    };
    template.content.childNodes.forEach(node => copy(node, output));
    return output.innerHTML;
}

// Reuse the normal preview container, but never insert unfiltered decrypted HTML.
export default function SafeArticlePreview({html}: {html: string}) {
    const content = safePreview(html);
    return content.trim() ? <div data-encrypted-body="unlocked">
        <HtmlPreviewPanel htmlContent={content} dark={getAppState().dark} style={{width: "100%"}}/>
    </div>
        : <Empty description={getRes().article.previewSnapshot.empty}/>;
}

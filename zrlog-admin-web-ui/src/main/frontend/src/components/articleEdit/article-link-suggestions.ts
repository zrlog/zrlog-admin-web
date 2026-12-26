import { parser } from "@lezer/markdown";

export type LinkSource = {
    id: number;
    title: string;
    keywords?: string;
    url: string;
    draft: boolean;
    privateArticle: boolean;
};

export type LinkSuggestion = {
    source: LinkSource;
    from: number;
    to: number;
    label: string;
    href: string;
    score: number;
};

const address = (url: string, base: string) => {
    try {
        const parsed = new URL(url, base);
        if (!/^https?:$/.test(parsed.protocol) || parsed.username || parsed.password) return;
        return parsed;
    } catch {
        return;
    }
};

const pathKey = (url: URL) => url.pathname.replace(/\.html$/, "").replace(/%[\da-f]{2}/gi, v => v.toUpperCase());

export function suggestLinks(doc: string, cursor: number, current: number, sources: LinkSource[], base: string) {
    return linkMatcher(doc, cursor, current, base)(sources);
}

export function linkMatcher(doc: string, cursor: number, current: number, base: string) {
    const paragraphs: Array<{ from: number; to: number }> = [];
    const linked = new Set<string>();
    const blocked: Array<{ from: number; to: number }> = [];
    const remember = (value: string) => {
        const parsed = address(value, base);
        if (parsed) linked.add(parsed.host + pathKey(parsed));
    };
    parser.parse(doc).iterate({
        enter(node) {
            const {name, from, to} = node;
            if (name === "Paragraph" && from <= cursor && cursor <= to) paragraphs.push({from, to});
            if (["Link", "Image", "Autolink", "InlineCode", "Escape", "HTMLTag"].includes(name)) {
                blocked.push({from, to});
            }
            if (name === "URL" && node.node.parent?.name !== "Image") {
                remember(doc.slice(from, to).replace(/^<|>$/g, ""));
            }
            if (name === "HTMLTag" || name === "HTMLBlock") {
                const anchors = /<a(?=\s)[^<>]*?\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
                const html = doc.slice(from, to);
                let anchor;
                while ((anchor = anchors.exec(html)) !== null) remember(anchor[1] || anchor[2] || anchor[3] || "");
            }
        },
    });
    const paragraph = paragraphs[0];
    if (!paragraph) return () => [] as LinkSuggestion[];
    const from = Math.max(paragraph.from, cursor - 2000);
    const to = Math.min(paragraph.to, cursor + 2000);
    const text = doc.slice(from, to);
    const excluded = blocked.filter(span => span.from < to && span.to > from);
    if (/<\/?[a-z][^>]*>/i.test(text)) return () => [] as LinkSuggestion[];
    const site = new URL(base);
    return (sources: LinkSource[]) => {
        const matches: LinkSuggestion[] = [];
        for (const source of sources) {
            if (source.id === current || source.draft !== false || source.privateArticle !== false || !source.url) continue;
            const url = address(source.url, base);
            if (!url || url.search || url.hash || /[()<>\\]/.test(url.pathname)) continue;
            const byId = new URL(String(source.id), url);
            if ([url, byId].some(target => linked.has(target.host + pathKey(target)) ||
                linked.has(site.host + pathKey(target)))) continue;

            const terms = new Set([source.title, ...(source.keywords || "").split(/[,，]/),
                ...source.title.split(new RegExp("[^\\p{L}\\p{N}]+", "u"))]);
            let best: LinkSuggestion | undefined;
            for (const value of Array.from(terms)) {
                const term = value.trim();
                if (term.length < 2 || term.length > 80 || !validLabel.test(term)) continue;
                const pattern = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu");
                let match;
                while ((match = pattern.exec(text)) !== null) {
                    const start = match.index;
                    const end = start + match[0].length;
                    if (/[a-z0-9]/i.test(term[0]) && /[a-z0-9_]/i.test(text[start - 1] || "")) continue;
                    if (/[a-z0-9]/i.test(term[term.length - 1]) && /[a-z0-9_]/i.test(text[end] || "")) continue;
                    if (excluded.some(span => span.from < from + end && span.to > from + start)) continue;
                    if (/(?:https?:\/\/|www\.)[^\s]*$/i.test(text.slice(0, start))) continue;
                    const score = term.length + (term === source.title ? 100 : 0);
                    if (!best || score > best.score) {
                        best = {source, from: from + start, to: from + end, label: match[0], href: url.pathname, score};
                    }
                    break;
                }
            }
            if (best) matches.push(best);
        }
        return bestSuggestions(matches);
    };
}

export function bestSuggestions(items: LinkSuggestion[]) {
    const paths = new Set<string>();
    return items.sort((a, b) => b.score - a.score).filter(item => {
        const path = item.href.replace(/\.html$/, "");
        if (paths.has(path)) return false;
        paths.add(path);
        return true;
    }).slice(0, 6);
}

const validLabel = new RegExp("^[\\p{L}\\p{N} ./+#-]+$", "u");

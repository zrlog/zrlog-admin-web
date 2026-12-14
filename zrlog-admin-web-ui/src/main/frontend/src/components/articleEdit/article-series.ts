import { parser } from "@lezer/markdown";
import type { LinkSource } from "./article-link-suggestions";

export type SeriesArticle = LinkSource & { category?: string; publishedAt?: string; updatedAt?: string };
export type SeriesGroup = { kind: "tag" | "category" | "similar" | "mixed"; label: string; articles: SeriesArticle[] };

const key = (title: string) => title.normalize("NFKC").trim().toLowerCase();
const punctuation = new RegExp("[^\\p{L}\\p{N}]", "gu");
const order = (a: SeriesArticle, b: SeriesArticle) =>
    (a.publishedAt || "").localeCompare(b.publishedAt || "") || a.id - b.id;

function destination(row: SeriesArticle) {
    try {
        const url = new URL(row.url, location.origin);
        if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.hash || url.search ||
            url.pathname.startsWith("//") || !row.url.trim()) return;
        return url.pathname.replace(/\(/g, "%28").replace(/\)/g, "%29");
    } catch {
        return;
    }
}

export function eligible(rows: SeriesArticle[], currentId: number) {
    const ids = new Set<number>();
    const paths = new Set<string>();
    return rows.filter(row => {
        if (row.draft !== false || row.privateArticle !== false || row.id === currentId ||
            !row.title?.trim() || !row.url || ids.has(row.id)) return false;
        const path = destination(row);
        if (!path || paths.has(path)) return false;
        paths.add(path);
        ids.add(row.id);
        return true;
    }).sort(order);
}

export function groupArticles(articles: SeriesArticle[]) {
    const topics = new Map<string, SeriesGroup>();
    const add = (kind: "tag" | "category", label: string, row: SeriesArticle) => {
        if (!label.trim()) return;
        const id = kind + "-" + key(label);
        const group = topics.get(id) ?? { kind, label: label.trim(), articles: [] as SeriesArticle[] };
        if (!group.articles.includes(row)) group.articles.push(row);
        topics.set(id, group);
    };
    for (const row of articles) {
        add("category", row.category || "", row);
        for (const tag of (row.keywords || "").split(/[,，]/)) add("tag", tag, row);
    }
    const groups = Array.from(topics.values()).filter(group => group.articles.length > 1);
    for (const group of groups) {
        if (group.kind === "tag" && new Set(group.articles.map(a => a.category)).size > 1) group.kind = "mixed";
    }
    // Compare only titles sharing bigrams. Results are review candidates, never merge instructions.
    const postings = new Map<string, number[]>();
    const sizes: number[] = [];
    articles.forEach((article, i) => {
        const chars = Array.from(key(article.title).replace(punctuation, "")).slice(0, 160);
        const grams = new Set(chars.slice(1).map((ch, pos) => chars[pos] + ch));
        const matches = new Map<number, number>();
        for (const gram of Array.from(grams)) {
            const indexes = postings.get(gram) || [];
            for (const j of indexes) matches.set(j, (matches.get(j) || 0) + 1);
            indexes.push(i);
            postings.set(gram, indexes);
        }
        sizes.push(grams.size);
        let best = -1;
        let score = 0;
        for (const [j, common] of Array.from(matches)) {
            const overlap = 2 * common / (sizes[i] + sizes[j]);
            if (overlap > score && (common >= 4 || key(article.title) === key(articles[j].title))) {
                score = overlap;
                best = j;
            }
        }
        if (best >= 0 && score >= 0.76) {
            groups.push({ kind: "similar", label: article.title, articles: [articles[best], article] });
        }
    });
    const priority = { similar: 0, mixed: 1, tag: 2, category: 3 };
    return groups.sort((a,b) => priority[a.kind] - priority[b.kind] || b.articles.length - a.articles.length);
}

const label = (title: string) => title.replace(/[\r\n]+/g, " ").trim().replace(/[\\[\]*_`<>~&]/g, "\\$&");

export function seriesMarkdown(selected: SeriesArticle[], fresh: SeriesArticle[]) {
    if (selected.length < 2 || new Set(selected.map(row => row.id)).size !== selected.length) return;
    const latest = new Map(fresh.map(row => [row.id, row]));
    const lines = [];
    for (const row of selected) {
        const updated = latest.get(row.id);
        const href = destination(row);
        if (!updated || !href || updated.title !== row.title || row.url !== updated.url ||
            row.updatedAt !== updated.updatedAt || updated.draft !== false || updated.privateArticle !== false) return;
        lines.push((lines.length + 1) + ". [" + label(row.title) + "](" + href + ")");
    }
    return lines.join("\n");
}

export function seriesInsertion(doc: string, from: number, markdown: string) {
    const prefix = from ? "\n\n" : "";
    const insert = prefix + markdown + "\n";
    const start = from + prefix.length;
    const combined = doc.slice(0, from) + insert + doc.slice(from);
    const parsed = parser.parse(combined);
    // Fences and raw HTML can silently consume the new list.
    const lists = parsed.topNode.getChildren("OrderedList");
    const list = lists.find(node => node.from === start);
    if (!list || list.to !== start + markdown.length) return;
    const paths = new Set<string>();
    list.toTree().iterate({enter(node) {
        if (node.name === "URL") paths.add(markdown.slice(node.from, node.to));
    }});
    if (paths.size !== list.getChildren("ListItem").length) return;
    for (const other of lists) {
        if (other === list) continue;
        const matches = new Set<string>();
        other.toTree().iterate({enter(node) {
            if (node.name === "URL") {
                const path = combined.slice(other.from + node.from, other.from + node.to);
                if (paths.has(path)) matches.add(path);
            }
        }});
        if (matches.size === paths.size) return;
    }
    return insert;
}

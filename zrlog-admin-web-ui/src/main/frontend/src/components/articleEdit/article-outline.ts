import { parser } from "@lezer/markdown";

export type OutlineHeading = {
    title: string;
    level: number;
    line: number;
    offset: number;
};

export const getArticleOutline = (markdown: string): OutlineHeading[] => {
    const result: OutlineHeading[] = [];
    let line = 1;
    let scanned = 0;
    // Walk only top-level blocks. Nested headings in quotes and lists aren't sections.
    for (let block = parser.parse(markdown).topNode.firstChild; block; block = block.nextSibling) {
        const match = /^(ATX|Setext)Heading([1-6])$/.exec(block.name);
        if (!match) continue;
        const marker = block.getChild("HeaderMark");
        if (!marker) continue;
        const atx = match[1] === "ATX";
        const start = atx ? marker.to : block.from;
        const end = block.lastChild?.name === "HeaderMark" && block.lastChild.from !== block.from
            ? block.lastChild.from : block.to;
        const title = markdown.slice(start, end).trim().replace(/\s+/g, " ");
        if (!title) continue;
        for (; scanned < block.from; scanned++) {
            if (markdown[scanned] === "\n" || (markdown[scanned] === "\r" && markdown[scanned + 1] !== "\n")) line++;
        }
        result.push({ title, level: Number(match[2]), line, offset: block.from });
    }
    return result;
};

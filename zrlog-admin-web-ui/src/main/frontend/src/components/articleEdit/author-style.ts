import { parser } from "@lezer/markdown";

function median(values: number[]) {
    const sorted = values.sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length ? Math.round((sorted[middle] + sorted[(sorted.length - 1) >> 1]) / 2) : 0;
}

export function writingStyle(markdown: string) {
    const paragraphs: number[] = [];
    const sentences: number[] = [];
    let headings = 0;
    let characters = 0;
    const text = Array.from(markdown).slice(0, 12000).join("");
    const length = (s: string) => Array.from(s.replace(/\s/g, "")).length;
    parser.parse(text).iterate({
        enter(node) {
            if (["Blockquote", "CodeBlock", "FencedCode", "HTMLBlock"].includes(node.name)) return false;
            if (/^(ATX|Setext)Heading/.test(node.name)) headings++;
            if (node.name !== "Paragraph") return;
            let plain = "";
            let start = node.from;
            node.node.toTree().iterate({
                enter(child) {
                    if (!["InlineCode","Image","URL","HTMLTag","Autolink","LinkMark","EmphasisMark"].includes(child.name)) return;
                    plain += text.slice(start, node.from + child.from);
                    start = node.from + child.to;
                    return false;
                },
            });
            plain += text.slice(start, node.to);
            const size = length(plain);
            if (size) {
                paragraphs.push(size);
                characters += size;
                for (const part of plain.split(/[。！？!?]+|\.(?:\s+|$)/)) {
                    const count = length(part);
                    if (count) sentences.push(count);
                }
            }
            return false;
        },
    });
    return { characters, paragraphs: paragraphs.length, sentence: median(sentences), paragraph: median(paragraphs),
        headings: characters ? Math.round(headings * 10000 / characters) / 10 : 0 };
}

export type WritingStyle = ReturnType<typeof writingStyle>;

export function enoughText(style: WritingStyle) {
    return style.characters >= 120 && style.paragraphs >= 3;
}

// Weight each article equally, including when one article has far more sentences.
export function sampleProfile(samples: WritingStyle[]): WritingStyle | undefined {
    const eligible = samples.filter(enoughText);
    if (!eligible.length) return;
    const typical = (key: keyof WritingStyle, scale = 1) =>
        median(eligible.map(style => style[key] * scale)) / scale;
    return {
        characters: typical("characters"),
        paragraphs: typical("paragraphs"),
        sentence: typical("sentence"),
        paragraph: typical("paragraph"),
        headings: typical("headings", 10),
    };
}

export function compareStyles(current: WritingStyle, sample: WritingStyle) {
    if (!enoughText(current) || !enoughText(sample)) return "short";
    if (current.sentence > sample.sentence * 1.4 + 4) return "split";
    if (current.paragraph > sample.paragraph * 1.5 + 12) return "breaks";
    if (current.headings + 1 < sample.headings && current.characters >= 500) return "sections";
    if (current.sentence * 1.4 + 4 < sample.sentence) return "combine";
    return "similar";
}

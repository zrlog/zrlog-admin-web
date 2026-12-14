import type { ArticleProofreadItem } from "../../writing-assistant.types";

export function correctionTarget(markdown: string, item: Pick<ArticleProofreadItem, "original" | "suggestion">) {
    const { original, suggestion } = item;
    if (typeof original !== "string" || typeof suggestion !== "string" || !original.trim() || !suggestion.trim()) return;
    const offset = markdown.indexOf(original);
    if (offset < 0 || markdown.indexOf(original, offset + 1) >= 0) return;
    // A longer replacement can still contain the exact old text after it was accepted.
    const inside = suggestion.indexOf(original);
    if (inside >= 0 && offset >= inside && markdown.startsWith(suggestion, offset - inside)) return;
    const line = 1 + (markdown.slice(0, offset).match(/\n/g)?.length ?? 0);
    return {
        line,
        apply: () => markdown.slice(0, offset) + suggestion + markdown.slice(offset + original.length),
    };
}

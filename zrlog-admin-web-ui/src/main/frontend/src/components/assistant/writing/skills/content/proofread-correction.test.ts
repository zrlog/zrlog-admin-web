import { describe, expect, it } from "@jest/globals";
import { correctionTarget } from "./proofread-correction";

describe("proofreading a draft", () => {
    it("keeps surrounding text and line endings, treating replacement syntax literally", () => {
        const text = "第一段\r\n原文\n结尾";
        const target = correctionTarget(text, { original: "原文", suggestion: "$& $1 修订" });
        expect(target?.line).toBe(2);
        expect(target?.apply()).toBe("第一段\r\n$& $1 修订\n结尾");
    });

    it("declines missing, ambiguous, overlapping and empty edits", () => {
        for (const original of ["", " ", "aa", "aaa", "changed"]) {
            expect(correctionTarget("aaaa", { original, suggestion: "b" })).toBeUndefined();
        }
        expect(correctionTarget("正文", {original:"正文",suggestion:" "})).toBeUndefined();
    });

    it("does not apply the same edit twice, even if the old text is inside its replacement", () => {
        for (const suggestion of ["修正", "新原文", "原文内容", "新原文内容"]) {
            const item = { original: "原文", suggestion };
            const changed = correctionTarget("其他 原文 后文", item)!.apply();
            expect(changed).toBe("其他 " + suggestion + " 后文");
            expect(correctionTarget(changed, item)).toBeUndefined();
        }
    });
});

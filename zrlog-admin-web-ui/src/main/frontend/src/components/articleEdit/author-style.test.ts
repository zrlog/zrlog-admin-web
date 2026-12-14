import { describe, expect, it } from "@jest/globals";
import { writingStyle, compareStyles, sampleProfile } from "./author-style";

describe("author style", () => {
    it("counts paragraphs and sentences without quoted prose, code or media", () => {
        const text = "短句。短句！\n\n> 外部引文\n\n```\ncode\n```\n\n[短句](https://example.org)。`code`\n\n![photo](file)";
        expect(writingStyle(text)).toEqual({characters:9, paragraphs:2, sentence:2, paragraph:5, headings:0});
    });
    it("requires enough evidence and compares the same units", () => {
        const compact = writingStyle(("短句。".repeat(20) + "\n\n").repeat(3));
        const expanded = writingStyle(("长".repeat(60) + "。\n\n").repeat(3));
        expect(compareStyles(expanded, compact)).toBe("split");
        expect(compareStyles(compact, expanded)).toBe("combine");
        expect(compareStyles(expanded, writingStyle("两个字"))).toBe("short");
        expect(compareStyles(compact, compact)).toBe("similar");
    });
    it("limits the measured excerpt and counts a supplementary character once", () => {
        expect(writingStyle("𠮷".repeat(13000)).characters).toBe(12000);
    });
    it("weights documents equally and skips insufficient text", () => {
        const short = writingStyle("一段文字。".repeat(40));
        const compact = writingStyle(("短句。".repeat(20) + "\n\n").repeat(3));
        const typical = writingStyle(("写作样文。".repeat(15) + "\n\n").repeat(4));
        const long = writingStyle(("长".repeat(80) + "。\n\n").repeat(120));
        expect(sampleProfile([long, typical, short, compact])).toEqual(typical);
        expect(sampleProfile([short])).toBeUndefined();
        expect(sampleProfile([])).toBeUndefined();
        expect(sampleProfile([short, compact])).toEqual(compact);
    });
    it("retains tenths for heading density and rounds text counts", () => {
        const first = { characters: 150, paragraphs: 3, sentence: 12, paragraph: 45, headings: 1.1 };
        const second = { ...first, sentence: 15, headings: 2.1 };
        expect(sampleProfile([first, second])).toEqual({...first, sentence:14, headings:1.6});
    });
});

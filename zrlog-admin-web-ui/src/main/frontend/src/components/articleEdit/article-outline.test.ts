import { describe, expect, it } from "@jest/globals";
import { getArticleOutline } from "./article-outline";

describe("article outline", () => {
    it("keeps duplicate headings and UTF-16 offsets across line endings", () => {
        const source = "## 同名 ##\r\n\r\n𠮷\n\n   ## 同名\n\n第三章\n===\n\n第四章\n---";
        expect(getArticleOutline(source)).toEqual([
            { title: "同名", level: 2, line: 1, offset: 0 },
            { title: "同名", level: 2, line: 5, offset: source.lastIndexOf("##") },
            { title: "第三章", level: 1, line: 7, offset: source.indexOf("第三章") },
            { title: "第四章", level: 2, line: 10, offset: source.indexOf("第四章") },
        ]);
    });

    it("skips code, quoted text, nested lists, empty headings and ordinary hashes", () => {
        const source = [
            "    # indented", "", "~~~md", "## fenced", "~~~", "",
            "> # quote", "", "- # list", "", "##", "", "###not-a-title", "",
            "###### actual", "", "```", "## unfinished",
        ].join("\n");
        expect(getArticleOutline(source).map((item) => item.title)).toEqual(["actual"]);
        expect(getArticleOutline("")).toEqual([]);
    });

    it("locates the last chapter after edits to a long mixed document", () => {
        const chapter = "## 章节\n\n" + "正文".repeat(500) + "\n\n![图](a.png)\n\n- 一级\n  - 二级\n\n```js\n# hidden\n```\n\n";
        const source = chapter.repeat(100) + "## 末章";
        expect(source.length).toBeGreaterThan(100000);
        const outline = getArticleOutline(source);
        expect(outline).toHaveLength(101);
        expect(outline[100].offset).toEqual(source.indexOf("## 末章"));
        const edited = "# 开头\n\n" + source.replace("## 末章", "## 总结");
        expect(getArticleOutline(edited)[101]).toMatchObject({ title: "总结", offset: edited.indexOf("## 总结") });
    });
});

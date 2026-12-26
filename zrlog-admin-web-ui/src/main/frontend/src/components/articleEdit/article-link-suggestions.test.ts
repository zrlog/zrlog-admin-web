import { expect, it } from "@jest/globals";
import { bestSuggestions, linkMatcher, suggestLinks } from "./article-link-suggestions";

const site = "https://blog.example/sub/";
const source = {
    id: 17, title: "SQLite 使用手册", keywords: "SQLite,数据库,C++",
    url: site + "sqlite.html", privateArticle: false, draft: false,
};
const find = (text: string, cursor = text.length) => suggestLinks(text, cursor, 1, [source], site);

it("links the original spelling in the active paragraph and skips code and links", () => {
    const text = "数据库\n\n`SQLite` [数据库](other) sqlite 配置";
    const [match] = find(text);
    expect(match.href).toBe("/sub/sqlite.html");
    expect(match.label).toBe("sqlite");
    expect(text.slice(match.from, match.to)).toBe("sqlite");
    expect(match.from).toBe(text.lastIndexOf("sqlite"));
    expect(find("SQLite\n\n无关段落")).toEqual([]);
    expect(find("C++ 示例")[0].label).toBe("C++");
});

it("matches keyword punctuation literally and preserves the original text range", () => {
    const text = "C++ 2x0 与 c++ 2.0";
    const candidate = { ...source, keywords: "C++ 2.0" };
    const [match] = suggestLinks(text, text.length, 1, [candidate], site);
    expect(match.label).toBe("c++ 2.0");
    expect(match.from).toBe(text.indexOf("c++"));
    expect(match.to).toBe(text.length);
});

it("skips existing links by ID and alias across paragraphs, including static URLs", () => {
    for (const target of ["17", "sqlite", "/sub/17.html", "/sub/sqlite.html?x=1", site + "sqlite#top"]) {
        expect(find("[已引用](" + target + ")\n\n数据库")).toEqual([]);
    }
    expect(find("[站外](https://other.example/sub/17)\n\n数据库")).toHaveLength(1);
});

it("rejects self, inaccessible and unsafe addresses and ignores non-text contexts", () => {
    const candidates = [{ id: 1 }, {privateArticle:true}, {draft:true}, {url:"javascript:void(0)"}];
    expect(suggestLinks("SQLite", 2, 1, candidates.map(item => ({...source, ...item})), site)).toEqual([]);
    for (const text of ["~~~\nSQLite\n~~~", "SQLite3", "https://example.com/SQLite", "<a>SQLite</a>", "![数据库](img)"]) {
        expect(find(text, text.indexOf("SQLite") + 3)).toEqual([]);
    }
});

it("remembers reference definitions and HTML anchors when searching older pages", () => {
    for (const prefix of ["[old][db]\n\n[db]: <sqlite.html#top>", "[old][]\n\n[old]: 17",
        '<a class="sample" href="/sub/sqlite">old</a>', "<a href='17.html'>old</a>"]) {
        const doc = prefix + "\n\nSQLite";
        const match = linkMatcher(doc, doc.length, 1, site);
        expect(match([])).toEqual([]);
        expect(match([source])).toEqual([]);
    }
});

it("combines independent pages by score and keeps only one suggestion per path", () => {
    const doc = "SQLite 使用手册";
    const match = linkMatcher(doc, doc.length, 1, site);
    const first = match([{...source, title:"旧手册", url:site+"sqlite"}]);
    const older = match([source]);
    expect(bestSuggestions([...first, ...older])).toEqual(older);
});

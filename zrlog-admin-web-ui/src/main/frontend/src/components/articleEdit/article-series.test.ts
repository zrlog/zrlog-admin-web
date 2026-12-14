import { describe, expect, it } from "@jest/globals";
import { eligible, groupArticles, seriesInsertion, seriesMarkdown, SeriesArticle } from "./article-series";

const post = (id: number, title: string): SeriesArticle => ({
    id, title, draft: false, privateArticle: false, category: "Notes", keywords: "Notes, notes",
    publishedAt: "2024-01-0" + id, url: "https://site.example/sub/" + id + ".html",
});
const one = post(1, "How to publish your blog");
const two = { ...post(2, "How to publish a blog"), category: "Writing" };

describe("organizing a series", () => {
    it("excludes the current article, hidden articles and duplicate paths before suggesting groups", () => {
        const rows = eligible([two, one, post(3, "self"), { ...one, id:4 }, { ...post(5,"hidden"), privateArticle:true },
            { ...post(6,"draft"), draft:true }, { ...post(7,"invalid"), url:"javascript:void(0)" }],3);
        expect(rows).toEqual([one,two]);
        const groups = groupArticles(rows);
        expect(groups.map(item=>item.kind)).toEqual(["similar","mixed"]);
        expect(groups[1].articles).toEqual(rows);
    });
    it("preserves chosen order, context path, suffix and literal labels", () => {
        const other = post(3,"[sample] (v1)\n*test*");
        expect(seriesMarkdown([other,one],[one,other])).toBe(
            "1. [\\[sample\\] (v1) \\*test\\*](/sub/3.html)\n2. [How to publish your blog](/sub/1.html)");
    });
    it("keeps existing references but rejects a duplicate reading list in any order", () => {
        const list = seriesMarkdown([one,two],[one,two])!;
        const other = seriesMarkdown([two,one],[one,two])!;
        const doc = "[Read more](/sub/1.html)";
        expect(seriesInsertion(doc, doc.length, list)).toBe("\n\n"+list+"\n");
        expect(seriesInsertion(other + "\n\nend", other.length+5, list)).toBeUndefined();
        expect(seriesInsertion("start\n\n" + other, 5, list)).toBeUndefined();
        expect(seriesMarkdown([two,two],[one,two])).toBeUndefined();
    });
    it("does not insert inside a fenced code block or raw HTML", () => {
        const list = seriesMarkdown([one,two],[one,two])!;
        expect(seriesInsertion("~~~\ncode\n~~~",8,list)).toBeUndefined();
        expect(seriesInsertion("<pre>\ncode\n</pre>",10,list)).toBeUndefined();
        expect(seriesInsertion("",0,list)).toBe(list+"\n");
    });
    it("declines partial lists if any source changed or became invisible", () => {
        expect(seriesMarkdown([one,two],[one,{...two,updatedAt:"2025-01-01"}])).toBeUndefined();
        for (const rows of [[one], [one,{...two,privateArticle:true}], [one,{...two,title:"new"}], [one,{...two,url:"/moved"}]]) {
            expect(seriesMarkdown([one,two],rows)).toBeUndefined();
        }
    });
});

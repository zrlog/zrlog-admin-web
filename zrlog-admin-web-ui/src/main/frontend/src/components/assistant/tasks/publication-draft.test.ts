import { describe, expect, it } from "@jest/globals";
import type { ArticleEditInfo } from "../../articleEdit/index.types";
import { publicationDraft } from "./publication-draft";

describe("publication task article selection", () => {
    const article = { logId: 8, version: 3, title: "Published", rubbish: false };
    const draft = { ...article, title: "Reviewed", draftVersion: 0, draftId: 9, rubbish: true };
    const page = { article, editingDraft: { article: draft, publishedVersion: 3 } } as ArticleEditInfo;

    it("retains the original unsent article flow and confirms independent revisions at version zero", () => {
        const ordinary = { ...article, rubbish: true };
        expect(publicationDraft({ ...page, article: ordinary }, 8)).toBe(ordinary);
        expect(publicationDraft(page, 8)).toBe(draft);
    });

    it("does not silently switch from a missing draft to the live article", () => {
        expect(publicationDraft({ ...page, editingDraft: undefined }, 8)).toBeUndefined();
        expect(publicationDraft(page, 7)).toBeUndefined();
        expect(publicationDraft({ ...page, article: { ...article, version: 4 } }, 8)).toBeUndefined();
    });

    it.each([{ privacy: true }, { logId: 2 }, { version: 2 }, { draftId: 0 }, { draftVersion: -1 }])(
        "rejects an ineligible revision %p",
        (fields) => {
            const editingDraft = { article: { ...draft, ...fields }, publishedVersion: 3 };
            expect(publicationDraft({ ...page, editingDraft }, 8)).toBeUndefined();
        }
    );
});

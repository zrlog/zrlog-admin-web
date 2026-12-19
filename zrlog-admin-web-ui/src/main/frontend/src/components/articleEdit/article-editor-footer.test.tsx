import { describe, expect, it, jest } from "@jest/globals";
import { renderToStaticMarkup } from "react-dom/server";
import ArticleEditorFooter from "./article-editor-footer";
import type { ArticleEditState } from "./index.types";

jest.mock("antd-style", () => ({ useTheme: () => ({}) }));
jest.mock("../../utils/constants", () => ({
    getRes: () => require("../../i18n/admin").getAdminI18n("zh_CN"),
}));
jest.mock("@zrlog/editor/dist/editor/TimeAgo", () => () => <span>刚刚</span>);
jest.mock("@zrlog/editor/dist/editor/utils/editor-utils", () => ({
    toStatisticsByMarkdown: () => ({ contentWordsLength: 9, contentLinesLength: 2 }),
}));

const draft = { rubbish: true, logId: 5, title: "Title", version: 1, lastUpdateDate: 1700000000000 };
const saving = { autoSaving: false, previewIng: false, releaseSaving: false, rubbishSaving: false };
const render = (patch: Partial<ArticleEditState> = {}, offline = false) => {
    const state = { article: draft, saving, contentSource: "server", ...patch } as ArticleEditState;
    const div = document.createElement("div");
    div.innerHTML = renderToStaticMarkup(
        <ArticleEditorFooter state={state} offline={offline}>
            <button>发布状态</button>
        </ArticleEditorFooter>
    );
    return div;
};

describe("ArticleEditorFooter", () => {
    it("shows the confirmed draft, counts, timestamp and publication control", () => {
        const footer = render();
        expect(footer.textContent).toContain("9 字");
        expect(footer.textContent).toContain("2 行");
        expect(footer.querySelector("button")?.textContent).toBe("发布状态");
        expect(footer.querySelector("[role=status]")?.textContent).toBe("草稿已保存刚刚");
    });

    it("does not use an old server timestamp as a new save receipt", () => {
        for (const contentSource of ["localEdit", "localDraft"] as const) {
            const footer = render({ contentSource });
            expect(footer.querySelector("[role=status]")?.textContent).toBe("尚未同步");
        }
        expect(render({ saving: { ...saving, rubbishSaving: true } }).textContent).toContain("保存中");
        expect(render({}, true).querySelector("[role=status]")?.textContent).toBe("已离线");
    });

    it("suppresses draft confirmation during conflicts and publication or without a confirmed draft", () => {
        const conflict = { source: "localEdit", localArticle: draft, localVersion: 1, serverVersion: 2 } as const;
        const states: Partial<ArticleEditState>[] = [
            { contentConflict: conflict },
            { saving: { ...saving, releaseSaving: true } },
            { article: { ...draft, logId: undefined } },
            { article: { ...draft, lastUpdateDate: undefined } },
            { article: { ...draft, lastUpdateDate: Number.MAX_VALUE } },
            { article: { ...draft, rubbish: false } },
        ];
        for (const state of states) expect(render(state).textContent).not.toContain("草稿已保存");
    });
});

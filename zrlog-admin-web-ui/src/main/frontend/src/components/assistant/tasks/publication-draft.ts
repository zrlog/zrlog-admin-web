import type { ArticleEditInfo } from "../../articleEdit/index.types";

export const publicationDraft = (data: ArticleEditInfo, id: number) => {
    const live = data.article;
    if (live.logId !== id || !Number.isSafeInteger(live.version) || live.version < 0) return;
    if (live.rubbish) return live;
    const draft = data.editingDraft?.article;
    if (
        !draft ||
        live.privacy ||
        draft.privacy ||
        !draft.rubbish ||
        draft.logId !== id ||
        draft.version !== live.version ||
        data.editingDraft?.publishedVersion !== live.version ||
        !draft.draftId ||
        !Number.isSafeInteger(draft.draftId) ||
        draft.draftId < 1 ||
        draft.draftVersion == null ||
        !Number.isSafeInteger(draft.draftVersion) ||
        draft.draftVersion < 0
    )
        return;
    return draft;
};

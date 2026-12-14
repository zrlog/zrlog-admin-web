import type {ArticleEditInfo, ArticleEntry} from "../index.types";

export const publishedArticle = (article: ArticleEntry) =>
    Boolean(article.logId && article.logId > 0 && article.rubbish === false && !article.privacy);

export const sameDraft = (left: ArticleEntry, right: ArticleEntry) =>
    left.draftId === right.draftId && left.draftVersion === right.draftVersion;

export const editingArticle = (data: ArticleEditInfo): ArticleEntry => {
    const live = data.article;
    const draft = data.editingDraft?.article;
    if (!draft || draft.logId !== live.logId || draft.version !== live.version || !publishedArticle(live)) {
        return live;
    }
    // A missing field in a draft (for example a cleared thumbnail) must stay cleared.
    return {
        ...draft,
        previewUrl: live.previewUrl,
        canonicalUrl: live.canonicalUrl,
        socialPreview: live.socialPreview,
        lastUpdateDate: data.editingDraft?.updatedAt,
        rubbish: true,
    };
};

export const outdatedDraft = (data: ArticleEditInfo) => {
    const draft = data.editingDraft?.article;
    if (draft && draft.logId === data.article.logId && draft.version !== data.article.version && publishedArticle(data.article)) {
        return draft;
    }
    return undefined;
};

import type { WritingSkill } from "../writing/writing-assistant.types";
import type { AiMention } from "./assistant-mentions";

// Local unsent input only. Never send another conversation's draft or attachments to a model.
export const assistantComposerDrafts = new Map<
    string,
    { input: string; files: File[]; selectedTool?: WritingSkill; mentions: AiMention[] }
>();

export const assistantComposerScope = (
    accountKey: string,
    context: { sessionId?: string; articleId?: number; taskId?: string }
) =>
    `${accountKey}/${
        context.sessionId
            ? `session/${context.sessionId}`
            : context.articleId !== undefined
            ? context.articleId || "draft"
            : context.taskId
            ? `task/${context.taskId}`
            : "general"
    }`;

export const writingComposerKey = (accountKey: string, routeKey: string, articleId: number, sessionId?: string) =>
    articleId || sessionId
        ? assistantComposerScope(accountKey, { articleId, sessionId })
        : `${accountKey}/draft/${routeKey}`;

// Keep a running turn mounted only when the server assigned an identity to this page's draft.
export function createWritingScope() {
    let transition: { from: string; to: string } | undefined;
    return {
        migrate(account: string, route: string, id: number, sessionId?: string) {
            if (!sessionId && (!Number.isSafeInteger(id) || id <= 0)) return;
            const from = writingComposerKey(account, route, 0);
            const to = writingComposerKey(account, route, id, sessionId);
            transition = { from, to };
            const draft = assistantComposerDrafts.get(from);
            if (!draft) return;
            assistantComposerDrafts.set(to, draft);
            assistantComposerDrafts.delete(from);
        },
        queueKey(composerKey: string) {
            return transition?.to === composerKey ? transition.from : composerKey;
        },
    };
}

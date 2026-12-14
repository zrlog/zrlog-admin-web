import { afterEach, expect, it } from "@jest/globals";
import { assistantComposerDrafts, createWritingScope, writingComposerKey } from "./assistant-composer-drafts";

afterEach(() => assistantComposerDrafts.clear());

const input = { input: "continue", files: [new File(["image"], "photo.jpg")], mentions: [] };

it("moves local input to the confirmed article while keeping the current queue mounted", () => {
    const scope = createWritingScope();
    const draftKey = writingComposerKey("owner", "page", 0);
    assistantComposerDrafts.set(draftKey, input);
    scope.migrate("owner", "page", 42);
    const saved = writingComposerKey("owner", "other-route", 42);
    expect(scope.queueKey(saved)).toBe(draftKey);
    expect(assistantComposerDrafts.get(saved)).toBe(input);
    expect(assistantComposerDrafts.has(draftKey)).toBe(false);
    expect(createWritingScope().queueKey(saved)).toBe(saved);
    expect(scope.queueKey("owner/43")).toBe("owner/43");
});

it("retains the composer after allocating a session before the first save", () => {
    const scope = createWritingScope();
    const draft = writingComposerKey("owner", "page", 0);
    assistantComposerDrafts.set(draft, input);
    scope.migrate("owner", "page", 0, "session-id");
    const key = writingComposerKey("owner", "page", 0, "session-id");
    expect(assistantComposerDrafts.get(key)).toBe(input);
    expect(scope.queueKey(key)).toBe(draft);
    scope.migrate("owner", "page", 14, "session-id");
    expect(writingComposerKey("owner", "next", 14, "session-id")).toBe(key);
    expect(assistantComposerDrafts.get(key)).toBe(input);
    expect(assistantComposerDrafts.has("owner/14")).toBe(false);
});

it("isolates accounts, new routes, existing conversations and the legacy shared key", () => {
    const scope = createWritingScope();
    const first = writingComposerKey("owner", "a", 0);
    const second = writingComposerKey("owner", "b", 0);
    const other = writingComposerKey("other", "a", 0);
    assistantComposerDrafts.set("owner/draft", input);
    expect(assistantComposerDrafts.has(first)).toBe(false);
    assistantComposerDrafts.set(first, input);
    scope.migrate("owner", "a", 0);
    expect(assistantComposerDrafts.get(first)).toBe(input);
    expect(assistantComposerDrafts.has(second)).toBe(false);
    expect(assistantComposerDrafts.has(other)).toBe(false);
    scope.migrate("owner", "a", 1);
    expect(scope.queueKey(other)).toBe(other);
    expect(scope.queueKey(second)).toBe(second);
    expect(scope.queueKey("owner/session/another")).toBe("owner/session/another");
});

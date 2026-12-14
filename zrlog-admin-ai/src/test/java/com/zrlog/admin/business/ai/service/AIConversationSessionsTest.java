package com.zrlog.admin.business.ai.service;

import static org.junit.Assert.*;

import com.zrlog.admin.business.ai.model.AIChatModels;
import com.zrlog.admin.business.exception.PermissionErrorException;
import com.zrlog.admin.business.rest.response.AIResponseEntry.AIContentEntry;
import com.zrlog.admin.support.InMemoryZrLogDatabase;
import com.zrlog.common.exception.ArgsException;
import java.util.List;
import java.util.UUID;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.junit.runners.Parameterized;

@RunWith(Parameterized.class)
public class AIConversationSessionsTest {
    @Parameterized.Parameters(name = "{0}")
    public static Object[] databases() {
        return new Object[] {"h2", "sqlite", "webapi"};
    }

    private final String database;

    public AIConversationSessionsTest(String database) {
        this.database = database;
    }

    private InMemoryZrLogDatabase open() throws Exception {
        return "sqlite".equals(database)
                ? InMemoryZrLogDatabase.openSqlite()
                : "webapi".equals(database)
                        ? InMemoryZrLogDatabase.openWebApi()
                        : InMemoryZrLogDatabase.open();
    }

    @Test
    public void rejectionFollowsOnlyItsSavedCandidateAcrossSessions() throws Exception {
        try (var db = open()) {
            var service = AIServiceDependencies.conversations(db.dataSource());
            var id = UUID.randomUUID().toString();
            var conversation = service.captureAccount(1).captureSession(id);
            var suggestion = new AIContentEntry("assistant", "Suggestion");
            suggestion.setMessageId("candidate");
            suggestion.setTool("rewrite");
            suggestion.setPayload(
                    java.util.Map.of("markdown", "Original candidate", "summary", "Reason"));
            var question = new AIContentEntry("user", "Question");
            question.setMessageId("question");
            question.setTool("rewrite");
            conversation.appendAIMessageEntries(List.of(question, suggestion), 7L);
            var decision = java.util.Map.of("discarded", true, "markdown", "Untrusted replacement");
            assertFalse(conversation.updateAIMessagePayload(7L, "question", "rewrite", decision));
            assertFalse(conversation.updateAIMessagePayload(7L, "unknown", "rewrite", decision));
            assertFalse(
                    service.captureAccount(2)
                            .captureSession(id)
                            .updateAIMessagePayload(7L, "candidate", "rewrite", decision));
            assertTrue(conversation.updateAIMessagePayload(7L, "candidate", "rewrite", decision));
            assertTrue(conversation.updateAIMessagePayload(7L, "candidate", "rewrite", decision));
            var reopened =
                    AIServiceDependencies.conversations(db.dataSource())
                            .captureAccount(1)
                            .captureSession(id);
            var history = reopened.exportAIMessage(7L).getMessages();
            assertEquals(2, history.size());
            assertEquals("Question", history.get(0).getContent());
            assertEquals(
                    java.util.Map.of(
                            "markdown",
                            "Original candidate",
                            "summary",
                            "Reason",
                            "discarded",
                            true),
                    history.get(1).getPayload());
            assertTrue(reopened.clearAIMessage(7L));
            assertTrue(reopened.exportAIMessage(7L).getMessages().isEmpty());
        }
    }

    @Test
    public void conversationsAndCheckpointsAreIsolatedBySessionAndAccount() throws Exception {
        try (var db = open()) {
            var conversations =
                    AIServiceDependencies.conversations(db.dataSource()).captureAccount(1);
            String firstId = UUID.randomUUID().toString(), secondId = UUID.randomUUID().toString();
            var first = conversations.captureSession(firstId);
            var second = conversations.captureSession(secondId);
            first.appendAIMessageEntries(
                    List.of(new AIContentEntry("user", "First subject")), null);
            second.appendAIMessageEntries(
                    List.of(new AIContentEntry("user", "Second subject")), null);
            assertEquals(
                    "First subject", first.exportAIMessage(null).getMessages().get(0).getContent());
            assertEquals(
                    "Second subject",
                    second.exportAIMessage(null).getMessages().get(0).getContent());
            assertTrue(first.captureAccount(2).exportAIMessage(null).getMessages().isEmpty());
            assertTrue(first.exportAIMessage(7L).getMessages().isEmpty());
            assertTrue(conversations.exportAIMessage(null).getMessages().isEmpty());
            var run = new AIChatModels.Run();
            run.userId = 1;
            run.sessionId = firstId;
            var checkpoints = AIServiceDependencies.approvals(db.dataSource());
            checkpoints.begin(run);
            assertEquals(run.id, checkpoints.read(1, null, null, firstId).id);
            assertNull(checkpoints.read(1, null, null, secondId));
            assertNull(checkpoints.read(2, null, null, firstId));
            assertFalse(first.clearAIMessage(null));
            assertTrue(second.clearAIMessage(null));
            assertEquals(1, first.exportAIMessage(null).getMessageCount());
        }
    }

    @Test
    public void directoryIsBoundedSearchableAndDeletionDoesNotResurrectMessages() throws Exception {
        try (var db = open()) {
            var conversations =
                    AIServiceDependencies.conversations(db.dataSource()).captureAccount(1);
            var index = conversations.index();
            String firstId = UUID.randomUUID().toString();
            var first = conversations.captureSession(firstId);
            first.appendAIMessageEntries(
                    List.of(new AIContentEntry("user", "Initial title")), null);
            var rename = new AIChatModels.SessionChange();
            rename.sessionId = firstId;
            rename.title = "Renamed subject";
            index.rename(1, rename);
            first.appendAIMessageEntries(List.of(new AIContentEntry("assistant", "Reply")), null);
            assertEquals(
                    "Renamed subject",
                    index.list(1, null, false, "renamed", null, null).items.get(0).title);
            assertTrue(index.list(2, null, false, "", null, null).items.isEmpty());
            for (int i = 0; i < 23; i++)
                index.touch(1, null, null, UUID.randomUUID().toString(), "Other " + i, false);
            var page = index.list(1, null, false, "", null, null);
            assertEquals(20, page.items.size());
            assertTrue(page.hasMore);
            var older = index.list(1, null, false, "", page.before, page.beforeKey);
            assertEquals(4, older.items.size());
            assertFalse(older.hasMore);
            assertTrue(first.clearAIMessage(null));
            index.remove(1, null, null, firstId);
            assertTrue(index.list(1, null, false, "renamed", null, null).items.isEmpty());
            assertThrows(
                    PermissionErrorException.class,
                    () ->
                            first.appendAIMessageEntries(
                                    List.of(new AIContentEntry("assistant", "Late reply")), null));
            assertEquals(0, first.exportAIMessage(null).getMessageCount());
        }
    }

    @Test
    public void pageDraftsBindIndependentlyAndPreserveLegacySlot() throws Exception {
        try (var db = open()) {
            var service = AIServiceDependencies.conversations(db.dataSource());
            var owner = service.captureAccount(1);
            var other = service.captureAccount(2);
            String legacy = owner.openDraftConversation();
            String page = UUID.randomUUID().toString();
            String first = owner.openDraftConversation(page);
            String second = owner.openDraftConversation(UUID.randomUUID().toString());
            assertNotEquals(legacy, first);
            assertNotEquals(first, second);
            assertEquals(first, owner.openDraftConversation(page));
            assertNotEquals(first, other.openDraftConversation(page));
            assertThrows(
                    ArgsException.class, () -> other.prepareDraftConversationBinding(first, null));
            assertThrows(ArgsException.class, () -> owner.openDraftConversation("bad"));
            owner.captureSession(first)
                    .appendAIMessageEntries(List.of(new AIContentEntry("user", "A")), -1L);
            owner.captureSession(second)
                    .appendAIMessageEntries(List.of(new AIContentEntry("user", "B")), -1L);
            owner.index().touch(1, 0L, null, first, "A", true);
            owner.index().touch(1, 0L, null, second, "B", true);
            var pageDrafts = owner.index().list(1, 0L, true, null, null, null);
            assertEquals(2, pageDrafts.items.size());
            assertTrue(
                    pageDrafts.items.stream()
                            .allMatch(item -> Boolean.TRUE.equals(item.temporaryDraft)));
            assertFalse(other.isCurrentNamedDraft(first));
            try (var binding = owner.prepareDraftConversationBinding(first, null)) {
                binding.bind(7L);
            }
            assertThrows(ArgsException.class, () -> owner.openDraftConversation(page));
            assertThrows(
                    ArgsException.class, () -> owner.prepareDraftConversationBinding(first, null));
            assertEquals(0, owner.captureSession(second).exportAIMessage(7L).getMessageCount());
            assertTrue(owner.isCurrentNamedDraft(second));
            assertFalse(owner.isCurrentNamedDraft(first));
            var remaining = owner.index().list(1, 0L, true, null, null, null);
            assertEquals(1, remaining.items.size());
            assertEquals(second, remaining.items.get(0).sessionId);
            try (var binding = owner.prepareDraftConversationBinding(second, null)) {
                binding.bind(8L);
            }
            assertEquals(
                    "A",
                    owner.captureSession(first)
                            .exportAIMessage(7L)
                            .getMessages()
                            .get(0)
                            .getContent());
            assertEquals(
                    "B",
                    owner.captureSession(second)
                            .exportAIMessage(8L)
                            .getMessages()
                            .get(0)
                            .getContent());
            assertEquals(legacy, owner.openDraftConversation());
        }
    }

    @Test
    public void bindingOnlyMovesTheCurrentAccountWritingDraft() throws Exception {
        try (var db = open()) {
            var conversations =
                    AIServiceDependencies.conversations(db.dataSource()).captureAccount(1);
            String firstId = conversations.openDraftConversation();
            String secondId = UUID.randomUUID().toString();
            var otherAccount =
                    AIServiceDependencies.conversations(db.dataSource()).captureAccount(2);
            assertEquals(firstId, conversations.openDraftConversation());
            assertNotEquals(firstId, otherAccount.openDraftConversation());
            conversations
                    .captureSession(firstId)
                    .appendAIMessageEntries(
                            List.of(new AIContentEntry("user", "First writing")), -1L);
            conversations
                    .captureSession(secondId)
                    .appendAIMessageEntries(
                            List.of(new AIContentEntry("user", "Second writing")), -1L);
            assertThrows(
                    ArgsException.class,
                    () -> otherAccount.prepareDraftConversationBinding(firstId, null));
            try (var binding = conversations.prepareDraftConversationBinding(firstId, null)) {
                binding.bind(7L);
                binding.bind(7L);
            }
            assertEquals(
                    "First writing",
                    conversations
                            .captureSession(firstId)
                            .exportAIMessage(7L)
                            .getMessages()
                            .get(0)
                            .getContent());
            assertEquals(
                    "Second writing",
                    conversations
                            .captureSession(secondId)
                            .exportAIMessage(-1L)
                            .getMessages()
                            .get(0)
                            .getContent());
            assertEquals(1, conversations.index().list(1, 7L, true, "", null, null).items.size());
            assertEquals(
                    secondId,
                    conversations.index().list(1, 0L, true, "", null, null).items.get(0).sessionId);
            assertThrows(
                    ArgsException.class,
                    () -> conversations.prepareDraftConversationBinding(firstId, null));
            assertNull(conversations.draftConversationId());
            assertNotEquals(firstId, conversations.openDraftConversation());
            assertEquals(
                    1, conversations.captureSession(firstId).exportAIMessage(7L).getMessageCount());
        }
    }

    @Test
    public void savingDuringFirstTurnMovesTheDirectoryAndPreservesItsTitle() throws Exception {
        try (var db = open()) {
            var conversations =
                    AIServiceDependencies.conversations(db.dataSource()).captureAccount(1);
            String id = conversations.openDraftConversation();
            conversations.index().touch(1, 0L, null, id, "Create a draft", true);
            var rename = new AIChatModels.SessionChange();
            rename.articleId = 0L;
            rename.sessionId = id;
            rename.title = "My writing project";
            conversations.index().rename(1, rename);
            var run = new AIChatModels.Run();
            run.userId = 1;
            run.articleId = 0L;
            run.sessionId = id;
            conversations.beginDraftRun(run);
            assertThrows(
                    ArgsException.class,
                    () -> conversations.prepareDraftConversationBinding(id, null));
            var approvals = AIServiceDependencies.approvals(db.dataSource());
            approvals.save(run, "executing");
            assertThrows(
                    ArgsException.class,
                    () ->
                            conversations.prepareDraftConversationBinding(
                                    id, UUID.randomUUID().toString()));
            try (var binding = conversations.prepareDraftConversationBinding(id, run.id)) {
                binding.bind(7L);
            }
            conversations
                    .captureSession(id)
                    .appendAIMessageEntries(
                            List.of(new AIContentEntry("user", "Create a draft")), 7L);
            assertTrue(conversations.index().list(1, 0L, true, "", null, null).items.isEmpty());
            assertEquals(
                    "My writing project",
                    conversations.index().list(1, 7L, true, "", null, null).items.get(0).title);
        }
    }

    @Test
    public void interruptedDraftBindingResumesToTheOriginalArticleBeforeOpeningAnother()
            throws Exception {
        try (var db = open()) {
            var conversations =
                    AIServiceDependencies.conversations(db.dataSource()).captureAccount(1);
            String id = conversations.openDraftConversation();
            var draft = conversations.captureSession(id);
            draft.appendAIMessageEntries(
                    List.of(new AIContentEntry("user", "Original writing")), -1L);
            assertTrue(conversations.index().claimDraftBinding(1, id, 7L));
            assertThrows(
                    ArgsException.class,
                    () -> conversations.prepareDraftConversationBinding(id, null));
            assertNotEquals(id, conversations.openDraftConversation());
            assertEquals(
                    "Original writing",
                    draft.exportAIMessage(7L).getMessages().get(0).getContent());
            assertEquals(0, draft.exportAIMessage(-1L).getMessageCount());
        }
    }

    @Test
    public void articleDeletionRemovesAllItsSessionsButKeepsOtherContexts() throws Exception {
        try (var db = open()) {
            var conversations =
                    AIServiceDependencies.conversations(db.dataSource()).captureAccount(1);
            String id = UUID.randomUUID().toString();
            var session = conversations.captureSession(id);
            session.appendAIMessageEntries(List.of(new AIContentEntry("user", "Delete this")), 7L);
            session.captureAccount(2)
                    .appendAIMessageEntries(List.of(new AIContentEntry("user", "Also delete")), 7L);
            session.appendAIMessageEntries(List.of(new AIContentEntry("user", "Keep this")), 17L);
            session.appendAIMessageEntries(List.of(new AIContentEntry("user", "General")), null);
            conversations.removeAIMessage(7L);
            assertTrue(session.exportAIMessage(7L).getMessages().isEmpty());
            assertTrue(session.captureAccount(2).exportAIMessage(7L).getMessages().isEmpty());
            assertTrue(conversations.index().list(1, 7L, true, "", null, null).items.isEmpty());
            assertEquals(1, session.exportAIMessage(17L).getMessageCount());
            assertEquals(1, session.exportAIMessage(null).getMessageCount());
        }
    }

    @Test
    public void openingAnEmptySessionDoesNotCreateAHistoryEntry() throws Exception {
        try (var db = open()) {
            var conversations =
                    AIServiceDependencies.conversations(db.dataSource()).captureAccount(1);
            var empty = conversations.captureSession(UUID.randomUUID().toString());
            assertTrue(empty.getAiMessageInfoByArticleId(null).getAiMessages().isEmpty());
            assertTrue(conversations.index().list(1, null, false, "", null, null).items.isEmpty());
            assertThrows(
                    com.zrlog.common.exception.ArgsException.class,
                    () ->
                            conversations
                                    .captureTask("task-1")
                                    .captureSession(UUID.randomUUID().toString()));
        }
    }
}

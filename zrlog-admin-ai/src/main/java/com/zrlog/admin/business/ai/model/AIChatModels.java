package com.zrlog.admin.business.ai.model;

import com.zrlog.admin.business.knowledge.KnowledgeModels.Source;
import com.zrlog.common.Validator;
import com.zrlog.common.exception.ArgsException;
import java.util.*;

public final class AIChatModels {
    private AIChatModels() {}

    public static class ChatRequest implements Validator {
        public String input;
        public Long articleId;
        public String taskId;
        public String sessionId;
        public com.zrlog.admin.business.rest.request.GenerateArticleFieldRequest editorContext;
        public String contextRevision;
        public List<AIFileModels.Input> files = new ArrayList<>();
        public List<Reference> references = new ArrayList<>();
        public List<ChatMessage> history = new ArrayList<>();

        public void doValid() {
            com.zrlog.admin.business.ai.service.AIConversationScope.key(
                    articleId, taskId, sessionId);
            if (articleId == null && (editorContext != null || contextRevision != null))
                throw new ArgsException();
            com.zrlog.admin.business.ai.service.AIFileService.validateInputs(files);
            if (references == null || references.size() > 8) throw new ArgsException();
            Set<String> referenceKeys = new HashSet<>();
            for (Reference reference : references) {
                if (reference == null) throw new ArgsException();
                String key;
                if ("article".equals(reference.type)) {
                    if (reference.articleId == null
                            || reference.articleId <= 0
                            || reference.articleId > Integer.MAX_VALUE
                            || reference.fileIndex != null) throw new ArgsException();
                    key = "article:" + reference.articleId;
                } else if ("file".equals(reference.type)) {
                    if (reference.fileIndex == null
                            || reference.fileIndex < 0
                            || reference.fileIndex >= files.size()
                            || reference.articleId != null) throw new ArgsException();
                    key = "file:" + reference.fileIndex;
                } else throw new ArgsException();
                if (!referenceKeys.add(key)) throw new ArgsException();
            }
            com.zrlog.admin.business.ai.service.AIWritingSkillCatalog.validateSnapshot(
                    editorContext);
            if (editorContext != null
                    && (contextRevision == null || !contextRevision.matches("[a-f0-9]{32}")))
                throw new ArgsException();
            if (input == null
                    || input.trim().isEmpty()
                    || input.length() > 8000
                    || history == null
                    || history.size() > 12) throw new ArgsException();
            int size = 0;
            for (ChatMessage m : history) {
                if (m == null
                        || !("user".equals(m.role) || "assistant".equals(m.role))
                        || m.content == null) throw new ArgsException();
                size += m.content.length();
            }
            if (size > 32000) throw new ArgsException();
        }
    }

    public static class Reference {
        public String type;
        public Long articleId;
        public Integer fileIndex;
    }

    public static class Session {
        public String sessionId;
        public Long articleId;
        public String taskId;
        public Boolean temporaryDraft;
        public String title;
        public long updatedAt;
        public long createdAt;
    }

    public static class SessionPage {
        public List<Session> items = new ArrayList<>();
        public boolean hasMore;
        public Long before;
        public String beforeKey;
    }

    public static class SessionChange implements Validator {
        public String sessionId;
        public Long articleId;
        public String taskId;
        public String title;

        public void doValid() {
            com.zrlog.admin.business.ai.service.AIConversationScope.key(
                    articleId, taskId, sessionId);
            if (title != null && (title.isBlank() || title.length() > 120))
                throw new ArgsException();
        }
    }

    public static class ConversationView {
        public Boolean temporaryDraft;
        public boolean hasEarlierFeedback;
        public com.zrlog.admin.business.ai.model.AIProviderType aiProvider;
        public String aiModel;
        public AIFileModels.Capabilities aiFileInput;
        public boolean aiConfigured;
        public List<com.zrlog.admin.business.rest.response.AIResponseEntry.AIContentEntry>
                aiMessages;
    }

    public static class DraftConversation {
        public String conversationId;

        public DraftConversation(String conversationId) {
            this.conversationId = conversationId;
        }
    }

    public static class ResolvedReference {
        public String type;
        public com.zrlog.admin.business.knowledge.KnowledgeModels.ArticleResult article;
        public Integer fileIndex;
        public String fileName;
        public String attachmentId;
    }

    public static class ChatMessage {
        public String role;
        public String content;
        public List<AIFileModels.Attachment> attachments;
    }

    public static class ApprovalRequest implements Validator {
        public Long articleId;
        public String taskId;
        public String sessionId;
        public String runId;
        public String approvalId;
        public String decision;

        private static boolean uuid(String value) {
            return value != null
                    && value.matches(
                            "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}");
        }

        public void doValid() {
            com.zrlog.admin.business.ai.service.AIConversationScope.key(
                    articleId, taskId, sessionId);
            if (!uuid(runId)
                    || !uuid(approvalId)
                    || !("approve".equals(decision) || "reject".equals(decision)))
                throw new ArgsException();
        }
    }

    public static class Approval {
        public String id;
        public String tool;
        public Long articleId;
        public Integer version;
        public String title;
        public boolean publicImpact;
        public long expiresAt;
        public List<ApprovalChange> changes = new ArrayList<>();
    }

    public static class ApprovalChange {
        public String field;
        public String before;
        public String after;
        public boolean truncated;
    }

    public static class SkillContract {
        public int version = 1;
        public String contextRevision;
        public List<String> applicableFields = new ArrayList<>();
    }

    public static class Interaction {
        public String id = UUID.randomUUID().toString();
        public String question;
        public String kind;
        public List<String> options = new ArrayList<>();
        public String resultId;
        public String contextRevision;
        public long expiresAt;
    }

    public static class InputRequest implements Validator {
        public Long articleId;
        public String taskId;
        public String sessionId;
        public String runId;
        public String interactionId;
        public String decision;
        public String value;
        public String contextRevision;

        public void doValid() {
            com.zrlog.admin.business.ai.service.AIConversationScope.key(
                    articleId, taskId, sessionId);
            if (!ApprovalRequest.uuid(runId)
                    || !ApprovalRequest.uuid(interactionId)
                    || !Set.of("submit", "cancel").contains(Objects.toString(decision, ""))
                    || value != null && value.length() > 8000
                    || contextRevision == null
                    || !contextRevision.matches("[a-f0-9]{32}")) throw new ArgsException();
        }
    }

    /** Durable execution checkpoint. Never sent to the browser or stored in public settings. */
    public static class Run {
        public long createdAt;
        public String id = UUID.randomUUID().toString();
        public int userId;
        public int authVersion;
        public Long articleId;
        public String taskId;
        public String sessionId;
        public String input;
        public List<AIFileModels.Attachment> attachments;
        public String language;
        public String preferences;
        public String provider;
        public String model;
        public String revision;
        public String status;
        public long updatedAt;
        public int metadataIndex;
        public int round;
        public int calls;
        public int nextTool;
        public List<String> allowedTools = new ArrayList<>();
        public List<AIProviderRequests.Message> messages = new ArrayList<>();
        public List<AIProviderRequests.ToolCall> toolCalls = new ArrayList<>();
        public List<Source> sources = new ArrayList<>();
        public String reasoning = "";
        public Approval approval;
        public Interaction interaction;
        public com.zrlog.admin.business.rest.request.GenerateArticleFieldRequest editorContext;
        public String contextRevision;
        public List<com.zrlog.admin.business.rest.response.AIResponseEntry.AIContentEntry>
                skillMessages = new ArrayList<>();
        public List<Event> articleUpdates = new ArrayList<>();
        public Event answer;
        public String error;
    }

    public static class RunView {
        public long createdAt;
        public String runId;
        public Long articleId;
        public String taskId;
        public String sessionId;
        public String input;
        public List<AIFileModels.Attachment> attachments;
        public String status;
        public Approval approval;
        public Interaction interaction;
        public List<com.zrlog.admin.business.rest.response.AIResponseEntry.AIContentEntry>
                skillMessages;
        public String error;
        public String message;
        public Event answer;
        public List<Event> articleUpdates;
    }

    public static class CurrentArticleContext {
        public long articleId;
        public String title;
        public String status;
        public Integer version;
        public Long typeId;
    }

    public static class Event {
        public String type;
        public String runId;
        public RunView run;
        public String tool;
        public String content;
        public String reasoningContent;
        public String error;
        public String message;
        public Long articleId;
        public Integer version;
        public Boolean created;
        public List<com.zrlog.admin.business.rest.response.AIResponseEntry.AIContentEntry> messages;
        public List<Source> sources;

        public Event(String type) {
            this.type = type;
        }
    }
}

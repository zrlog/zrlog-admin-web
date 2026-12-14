package com.zrlog.admin.business.ai.service;

import com.hibegin.common.util.StringUtils;
import com.zrlog.admin.business.ai.dto.AIStreamPayloads;
import com.zrlog.admin.business.ai.dto.AIStreamResponse;
import com.zrlog.admin.business.ai.exception.*;
import com.zrlog.admin.business.ai.model.AIChatModels.SkillContract;
import com.zrlog.admin.business.exception.PermissionErrorException;
import com.zrlog.admin.business.rest.base.AIWebSiteInfoWithAIMessages;
import com.zrlog.admin.business.rest.request.GenerateArticleFieldRequest;
import com.zrlog.admin.business.rest.request.GenerateArticleTitleRequest;
import com.zrlog.admin.business.rest.request.ScoreArticleRequest;
import com.zrlog.admin.business.rest.response.*;
import com.zrlog.admin.business.service.AccountIdentityService;
import com.zrlog.admin.business.service.AccountPermissionService;
import com.zrlog.common.exception.ArgsException;
import com.zrlog.data.security.AccountAccess;
import com.zrlog.data.security.AccountAction;
import com.zrlog.util.I18nUtil;
import dagger.assisted.Assisted;
import dagger.assisted.AssistedFactory;
import dagger.assisted.AssistedInject;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.sql.SQLException;
import java.util.List;
import java.util.Objects;

public class AIWritingSkillService extends AIService {
    private final AIToolService toolService;
    private final AccountAccess actor;
    private final AccountIdentityService identities;
    private final AccountPermissionService permissions;
    private final AIImageService imageService;

    private final AIConversationService conversationStore;

    @AssistedInject
    public AIWritingSkillService(
            @Assisted AccountAccess actor,
            @Assisted AIConversationService conversationStore,
            AIToolService toolService,
            AIImageService imageService,
            AccountIdentityService identities,
            AccountPermissionService permissions) {
        this.actor = actor;
        this.identities = identities;
        this.permissions = permissions;
        this.toolService = toolService;
        this.imageService = imageService;
        this.conversationStore = conversationStore;
    }

    public AIStreamResponse startStreamResponse(
            String input, Long articleId, String tool, GenerateArticleFieldRequest articleContext)
            throws IOException, InterruptedException, SQLException {
        return startToolStreamResponse(input, articleId, tool, articleContext);
    }

    public List<AIResponseEntry.AIContentEntry> runToolResponse(
            String input, Long articleId, String tool, GenerateArticleFieldRequest articleContext)
            throws SQLException, IOException, InterruptedException {
        List<AIResponseEntry.AIContentEntry> generatedMessages =
                runToolResponseWithoutPersistence(input, articleId, tool, articleContext);
        authorize(articleId);
        if (!conversationStore.appendAIMessageEntries(generatedMessages, articleId)) {
            throw new AIMessageSaveException();
        }
        return generatedMessages;
    }

    public List<AIResponseEntry.AIContentEntry> runToolResponseWithoutPersistence(
            String input, Long articleId, String tool, GenerateArticleFieldRequest articleContext)
            throws SQLException, IOException, InterruptedException {
        if (articleContext == null) {
            throw new ArgsException("articleContext");
        }
        authorize(articleId);
        AIWebSiteInfoWithAIMessages info = conversationStore.getAiMessageInfoByArticleId(articleId);
        List<AIResponseEntry.AIContentEntry> messages = prepareMessages(input, info, tool);
        AIResponseEntry.AIContentEntry userMessage = messages.get(messages.size() - 1);
        ToolResult toolResult =
                runTool(tool, articleContext, buildToolConversationContext(tool, messages));
        return List.of(userMessage, buildToolMessage(tool, toolResult, info, articleContext));
    }

    private AIStreamResponse startToolStreamResponse(
            String input, Long articleId, String tool, GenerateArticleFieldRequest articleContext)
            throws SQLException, IOException, InterruptedException {
        if (articleContext == null) {
            throw new ArgsException("articleContext");
        }
        authorize(articleId);
        AIWebSiteInfoWithAIMessages info = conversationStore.getAiMessageInfoByArticleId(articleId);
        List<AIResponseEntry.AIContentEntry> messages = prepareMessages(input, info, tool);
        try {
            ToolResult toolResult =
                    runTool(tool, articleContext, buildToolConversationContext(tool, messages));
            AIResponseEntry.AIContentEntry savedMessage =
                    saveToolMessage(messages, articleId, tool, toolResult, info, articleContext);
            var chunk =
                    AIStreamPayloads.Chunk.tool(
                            tool, toolResult.payload, savedMessage.getMessageId());
            chunk.setSkillContract(savedMessage.getSkillContract());
            String payload =
                    "data: "
                            + gson.toJson(chunk)
                            + "\n\n"
                            + "data: "
                            + gson.toJson(AIStreamPayloads.Chunk.content(toolResult.content))
                            + "\n\n";
            return new AIStreamResponse(
                    200, "", new ByteArrayInputStream(payload.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            return buildStreamErrorResponse(e, info, tool);
        }
    }

    private void authorize(Long articleId) throws SQLException {
        identities.revalidate(actor);
        permissions.require(actor, AccountAction.ARTICLE_ASSIST);
        if (articleId == null || articleId < 0 && articleId != -(long) actor.getUserId())
            throw new PermissionErrorException();
        if (articleId > 0) permissions.article(actor, articleId, false);
    }

    private ToolResult runTool(
            String tool, GenerateArticleFieldRequest articleContext, String conversationContext)
            throws IOException, InterruptedException, SQLException {
        AIWritingSkillCatalog.validateSnapshot(articleContext);
        articleContext.doValid();
        AIWritingSkillCatalog.instructions(tool);
        // SKILL.md guides the orchestrating model. Each generator keeps its existing task/output
        // prompt.
        ToolResult result = executeTool(tool, articleContext, conversationContext);
        AIWritingSkillCatalog.validateResult(tool, result.payload);
        return result;
    }

    /** Shared generator; chat owns its own message/checkpoint persistence. */
    AIResponseEntry.AIContentEntry generate(
            String tool, GenerateArticleFieldRequest context, String instruction)
            throws IOException, InterruptedException, SQLException {
        ToolResult result = runTool(tool, context, instruction);
        AIResponseEntry.AIContentEntry entry =
                new AIResponseEntry.AIContentEntry("assistant", result.content);
        entry.setTool(tool);
        entry.setPayload(result.payload);
        return entry;
    }

    private ToolResult executeTool(
            String tool, GenerateArticleFieldRequest articleContext, String conversationContext)
            throws IOException, InterruptedException, SQLException {
        AIToolService toolService = this.toolService;
        switch (tool) {
            case "title":
                {
                    GenerateArticleTitleRequest request = toTitleRequest(articleContext);
                    GenerateArticleTitleResponse response =
                            toolService.generateArticleTitles(request, conversationContext);
                    return new ToolResult(formatTitles(response), response);
                }
            case "alias":
                {
                    GenerateArticleAliasResponse response =
                            toolService.generateArticleAlias(articleContext, conversationContext);
                    return new ToolResult("`" + response.getAlias() + "`", response);
                }
            case "digest":
                {
                    GenerateArticleDigestResponse response =
                            toolService.generateArticleDigest(articleContext, conversationContext);
                    return new ToolResult(response.getDigest(), response);
                }
            case "tags":
                {
                    GenerateArticleTagsResponse response =
                            toolService.generateArticleTags(articleContext, conversationContext);
                    return new ToolResult(formatTags(response), response);
                }
            case "rewrite":
                {
                    GenerateArticleMarkdownResponse response =
                            toolService.rewriteArticleMarkdown(articleContext, conversationContext);
                    return new ToolResult(formatMarkdownRewrite(response), response);
                }
            case "score":
                {
                    ScoreArticleRequest request = toScoreRequest(articleContext);
                    ScoreArticleResponse response =
                            toolService.scoreArticle(request, conversationContext);
                    return new ToolResult(formatScore(response), response);
                }
            case "publishCheck":
                {
                    ScoreArticleResponse response =
                            toolService.publishCheckArticle(articleContext, conversationContext);
                    return new ToolResult(formatScore(response), response);
                }
            case "seo":
                {
                    ArticleSeoCheckResponse response =
                            toolService.checkArticleSeo(articleContext, conversationContext);
                    return new ToolResult(formatSeo(response), response);
                }
            case "proofread":
                {
                    ArticleProofreadResponse response =
                            toolService.proofreadArticle(articleContext, conversationContext);
                    return new ToolResult(formatProofread(response), response);
                }
            case "structure":
                {
                    ArticleStructureAdviceResponse response =
                            toolService.adviseArticleStructure(articleContext, conversationContext);
                    return new ToolResult(formatStructure(response), response);
                }
            case "questions":
                {
                    ArticleReaderQuestionsResponse response =
                            toolService.generateReaderQuestions(
                                    articleContext, conversationContext);
                    return new ToolResult(formatReaderQuestions(response), response);
                }
            case "cover":
                {
                    GenerateArticleCoverResponse response =
                            this.imageService.generateArticleCover(
                                    actor, articleContext, conversationContext);
                    return new ToolResult(
                            I18nUtil.getAdminBackendStringFromRes("admin.ai.cover.success"),
                            new AIStreamPayloads.CoverPayload(response.getUrl()));
                }
            default:
                throw new UnsupportedAIToolException(tool);
        }
    }

    private GenerateArticleTitleRequest toTitleRequest(GenerateArticleFieldRequest context) {
        GenerateArticleTitleRequest request = new GenerateArticleTitleRequest();
        request.setTitle(context.getTitle());
        request.setMarkdown(context.getMarkdown());
        request.setDigest(context.getDigest());
        request.setKeywords(context.getKeywords());
        request.setSelectedText(context.getSelectedText());
        return request;
    }

    private String buildToolConversationContext(
            String tool, List<AIResponseEntry.AIContentEntry> messages) {
        ToolContextPolicy policy = getToolContextPolicy(tool);
        if (policy == ToolContextPolicy.NONE) {
            return "";
        }
        StringBuilder sb = new StringBuilder();
        int start = Math.max(0, messages.size() - 8);
        for (int i = start; i < messages.size(); i++) {
            AIResponseEntry.AIContentEntry entry = messages.get(i);
            if (Objects.equals(entry.getRole(), "system")
                    || StringUtils.isEmpty(entry.getContent())
                    || isArticleContextMessage(entry)
                    || !shouldUseToolConversationEntry(policy, entry)) {
                continue;
            }
            if (sb.length() == 0) {
                sb.append("Conversation context:\n");
            }
            sb.append(entry.getRole())
                    .append(": ")
                    .append(truncateContext(entry.getContent()))
                    .append("\n");
        }
        return sb.toString().trim();
    }

    private boolean shouldUseToolConversationEntry(
            ToolContextPolicy policy, AIResponseEntry.AIContentEntry entry) {
        if (policy == ToolContextPolicy.CHAT_ONLY) {
            return StringUtils.isEmpty(entry.getTool());
        }
        return true;
    }

    private boolean isArticleContextMessage(AIResponseEntry.AIContentEntry entry) {
        return Objects.equals(entry.getMessageType(), "articleContext");
    }

    /*
     * Tool context policy rules:
     * - FULL_CONVERSATION: use for text-generation tools that may refine previous assistant output.
     * - CHAT_ONLY: use for evaluation or artifact-generation tools. Keep ordinary user/assistant chat intent,
     *   but exclude tool outputs so scores, SEO checks, covers, and other payloads do not bias the next run.
     * - NONE: reserve for deterministic, strict-format, privacy-sensitive, or batch-isolated tools where any
     *   conversation history can reduce stability or leak irrelevant context.
     *
     * When adding a new article AI tool, classify it here first. Prefer CHAT_ONLY unless the tool clearly needs
     * previous tool results to iterate on text.
     */
    ToolContextPolicy getToolContextPolicy(String tool) {
        if (Objects.equals(tool, "publishCheck")
                || Objects.equals(tool, "score")
                || Objects.equals(tool, "seo")
                || Objects.equals(tool, "proofread")
                || Objects.equals(tool, "structure")
                || Objects.equals(tool, "questions")
                || Objects.equals(tool, "tags")
                || Objects.equals(tool, "cover")) {
            return ToolContextPolicy.CHAT_ONLY;
        }
        return ToolContextPolicy.FULL_CONVERSATION;
    }

    String truncateContext(String content) {
        if (content.length() <= 500) {
            return content;
        }
        return content.substring(0, 500);
    }

    private ScoreArticleRequest toScoreRequest(GenerateArticleFieldRequest context) {
        ScoreArticleRequest request = new ScoreArticleRequest();
        request.setTitle(context.getTitle());
        request.setMarkdown(context.getMarkdown());
        request.setDigest(context.getDigest());
        request.setKeywords(context.getKeywords());
        request.setSelectedText(context.getSelectedText());
        return request;
    }

    private String formatTitles(GenerateArticleTitleResponse response) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < response.getTitles().size(); i++) {
            sb.append(i + 1).append(". ").append(response.getTitles().get(i)).append("\n");
        }
        return sb.toString().trim();
    }

    private String formatTags(GenerateArticleTagsResponse response) {
        return String.join(", ", response.getTags());
    }

    private String formatMarkdownRewrite(GenerateArticleMarkdownResponse response) {
        if (StringUtils.isNotEmpty(response.getSummary())) {
            return response.getSummary();
        }
        return response.getMarkdown();
    }

    private String formatScore(ScoreArticleResponse response) {
        StringBuilder sb = new StringBuilder();
        sb.append(I18nUtil.getAdminBackendStringFromRes("admin.ai.score.label"))
                .append(": ")
                .append(response.getScore())
                .append("\n\n");
        sb.append(response.getSummary()).append("\n\n");
        for (ScoreArticleResponse.ScoreItem item : response.getItems()) {
            sb.append("- ")
                    .append(item.getName())
                    .append(" ")
                    .append(item.getScore())
                    .append(": ")
                    .append(item.getSuggestion())
                    .append("\n");
        }
        return sb.toString().trim();
    }

    private String formatSeo(ArticleSeoCheckResponse response) {
        StringBuilder sb = new StringBuilder();
        sb.append("SEO: ").append(response.getScore()).append("\n\n");
        sb.append(response.getSummary()).append("\n\n");
        for (ArticleSeoCheckResponse.SeoItem item : response.getItems()) {
            sb.append("- ")
                    .append(item.getName())
                    .append(" ")
                    .append(item.getStatus())
                    .append(": ")
                    .append(item.getSuggestion())
                    .append("\n");
        }
        return sb.toString().trim();
    }

    private String formatProofread(ArticleProofreadResponse response) {
        StringBuilder sb = new StringBuilder();
        sb.append(response.getSummary());
        for (ArticleProofreadResponse.ProofreadItem item : response.getItems()) {
            sb.append("\n- ")
                    .append(item.getOriginal())
                    .append(": ")
                    .append(item.getIssue())
                    .append(" -> ")
                    .append(item.getSuggestion());
        }
        return sb.toString().trim();
    }

    private String formatStructure(ArticleStructureAdviceResponse response) {
        StringBuilder sb = new StringBuilder();
        sb.append(response.getSummary());
        for (ArticleStructureAdviceResponse.StructureItem item : response.getItems()) {
            sb.append("\n- ")
                    .append(item.getName())
                    .append(" ")
                    .append(item.getStatus())
                    .append(": ")
                    .append(item.getSuggestion());
        }
        return sb.toString().trim();
    }

    private String formatReaderQuestions(ArticleReaderQuestionsResponse response) {
        StringBuilder sb = new StringBuilder();
        sb.append(response.getSummary());
        for (ArticleReaderQuestionsResponse.ReaderQuestionItem item : response.getItems()) {
            sb.append("\n- ").append(item.getQuestion()).append(": ").append(item.getSuggestion());
        }
        return sb.toString().trim();
    }

    private List<AIResponseEntry.AIContentEntry> prepareMessages(
            String input, AIWebSiteInfoWithAIMessages info, String tool) {
        List<AIResponseEntry.AIContentEntry> messages = info.getAiMessages();
        conversationStore.ensureSystemMessage(messages, info.getAi_prompt());
        AIResponseEntry.AIContentEntry userEntry =
                new AIResponseEntry.AIContentEntry("user", input);
        if (StringUtils.isNotEmpty(tool)) {
            userEntry.setTool(tool);
        }
        messages.add(userEntry);
        return messages;
    }

    private AIStreamResponse buildStreamErrorResponse(
            Exception e, AIWebSiteInfoWithAIMessages info, String tool) {
        String payload =
                "event: ai-error\n"
                        + "data: "
                        + gson.toJson(buildStreamErrorPayload(e, info, tool))
                        + "\n\n";
        return new AIStreamResponse(
                200, "", new ByteArrayInputStream(payload.getBytes(StandardCharsets.UTF_8)));
    }

    AIStreamPayloads.ErrorPayload buildStreamErrorPayload(
            Exception e, AIWebSiteInfoWithAIMessages info) {
        return buildStreamErrorPayload(e, info, null);
    }

    AIStreamPayloads.ErrorPayload buildStreamErrorPayload(
            Exception e, AIWebSiteInfoWithAIMessages info, String tool) {
        AIStreamPayloads.ErrorPayload payload = new AIStreamPayloads.ErrorPayload();
        payload.setMessage(AIErrorMessages.message(e, "admin.ai.error.request"));
        payload.setErrorType(getStreamErrorType(e));
        payload.setSuggestion(AIErrorMessages.suggestion(payload.getErrorType()));
        payload.setErrorTypeLabel(AIErrorMessages.typeLabel(payload.getErrorType()));
        if (e instanceof AIIncompleteResponseException) {
            AIIncompleteResponseException incomplete = (AIIncompleteResponseException) e;
            if (StringUtils.isNotEmpty(incomplete.getFinishReason())) {
                payload.setFinishReason(incomplete.getFinishReason());
            }
            if (incomplete.getContinuationRounds() != null) {
                payload.setContinuationRounds(incomplete.getContinuationRounds());
            }
        }
        if (info != null) {
            fillStreamErrorProvider(payload, info, tool);
        }
        return payload;
    }

    private void fillStreamErrorProvider(
            AIStreamPayloads.ErrorPayload payload, AIWebSiteInfoWithAIMessages info, String tool) {
        if (Objects.equals(tool, "cover")) {
            if (info.getAi_image_provider() != null) {
                payload.setProvider(info.getAi_image_provider().name());
            }
            if (StringUtils.isNotEmpty(info.getAi_image_model())) {
                payload.setModel(info.getAi_image_model());
            }
            return;
        }
        if (info.getAi_provider() != null) {
            payload.setProvider(info.getAi_provider().name());
        }
        if (StringUtils.isNotEmpty(info.getAi_model())) {
            payload.setModel(info.getAi_model());
        }
    }

    private String getStreamErrorType(Exception e) {
        if (e instanceof AIIncompleteResponseException) {
            return "incomplete_response";
        }
        if (e instanceof AIRequestException) {
            return "provider_request";
        }
        if (e instanceof AIResponseException) {
            return "provider_response";
        }
        if (e instanceof UnsupportedAIToolException) {
            return "unsupported_tool";
        }
        if (e instanceof UnsupportedAIImageGenerationException) {
            return "unsupported_image_generation";
        }
        if (e instanceof ArgsException) {
            return "configuration_required";
        }
        return "unknown";
    }

    private AIResponseEntry.AIContentEntry saveToolMessage(
            List<AIResponseEntry.AIContentEntry> messages,
            Long articleId,
            String tool,
            ToolResult toolResult,
            AIWebSiteInfoWithAIMessages info,
            GenerateArticleFieldRequest articleContext)
            throws SQLException {
        authorize(articleId);
        AIResponseEntry.AIContentEntry entry =
                buildToolMessage(tool, toolResult, info, articleContext);
        AIResponseEntry.AIContentEntry userMessage = messages.get(messages.size() - 1);
        if (!conversationStore.appendAIMessageEntries(List.of(userMessage, entry), articleId)) {
            throw new AIMessageSaveException();
        }
        return entry;
    }

    private AIResponseEntry.AIContentEntry buildToolMessage(
            String tool,
            ToolResult toolResult,
            AIWebSiteInfoWithAIMessages info,
            GenerateArticleFieldRequest articleContext) {
        AIResponseEntry.AIContentEntry entry =
                new AIResponseEntry.AIContentEntry("assistant", toolResult.content);
        entry.setTool(tool);
        entry.setPayload(toolResult.payload);
        // Older editors did not send a revision. Their results stay read-only.
        if ("proofread".equals(tool) && articleContext.getContextRevision() != null) {
            SkillContract contract = new SkillContract();
            contract.contextRevision = articleContext.getContextRevision();
            contract.applicableFields = AIWritingSkillCatalog.applicableFields(tool);
            entry.setMessageType("writingSkill");
            entry.setSkillContract(contract);
        }
        fillModelTrace(entry, info);
        return entry;
    }

    private void fillModelTrace(
            AIResponseEntry.AIContentEntry entry, AIWebSiteInfoWithAIMessages info) {
        if (info.getAi_provider() != null) {
            entry.setProvider(info.getAi_provider().name());
        }
        entry.setModel(info.getAi_model());
    }

    enum ToolContextPolicy {
        FULL_CONVERSATION,
        CHAT_ONLY,
        NONE
    }

    @AssistedFactory
    public interface Factory {
        AIWritingSkillService create(AccountAccess actor, AIConversationService conversationStore);
    }

    private static class ToolResult {
        private final String content;
        private final Object payload;

        private ToolResult(String content, Object payload) {
            this.content = content;
            this.payload = payload;
        }
    }
}

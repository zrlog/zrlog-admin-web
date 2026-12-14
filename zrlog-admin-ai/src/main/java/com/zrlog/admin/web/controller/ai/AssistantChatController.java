package com.zrlog.admin.web.controller.ai;

import com.google.gson.Gson;
import com.hibegin.common.util.StringUtils;
import com.hibegin.http.HttpMethod;
import com.hibegin.http.annotation.RequestMethod;
import com.hibegin.http.annotation.ResponseBody;
import com.zrlog.admin.business.ai.dto.AIStreamResponse;
import com.zrlog.admin.business.ai.exception.AIMessageSaveException;
import com.zrlog.admin.business.ai.model.AIChatModels;
import com.zrlog.admin.business.ai.service.*;
import com.zrlog.admin.business.exception.PermissionErrorException;
import com.zrlog.admin.business.knowledge.KnowledgeModels;
import com.zrlog.admin.business.rest.request.ApplyArticleCoverRequest;
import com.zrlog.admin.business.rest.request.GenerateArticleFieldRequest;
import com.zrlog.admin.business.rest.request.UpdateAIMessageRequest;
import com.zrlog.admin.business.rest.response.AdminSsePayloads;
import com.zrlog.admin.business.rest.response.ArticleAIMessageExportResponse;
import com.zrlog.admin.business.rest.response.UploadFileResponse;
import com.zrlog.admin.business.service.UploadService;
import com.zrlog.admin.util.AdminSseEmitter;
import com.zrlog.admin.web.annotation.RequiresAction;
import com.zrlog.admin.web.audit.AdminAuditContexts;
import com.zrlog.admin.web.security.AdminRequestIdentity;
import com.zrlog.admin.web.token.AdminTokenThreadLocal;
import com.zrlog.common.controller.BaseController;
import com.zrlog.common.exception.ArgsException;
import com.zrlog.common.rest.response.ApiStandardResponse;
import com.zrlog.data.security.AccountAction;
import com.zrlog.util.I18nUtil;
import jakarta.inject.Inject;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.sql.SQLException;
import java.util.Objects;

public class AssistantChatController extends BaseController {
    private final AIConversationService conversations;

    private final AIFileService aIFileService;
    private final AIImageService aIImageService;

    private final AdminRequestIdentity requestIdentity;

    private final UploadService uploadService;
    private final AIChatService chat;
    private final AIReferenceService references;
    private final AIPublishCheckService publishingService;

    @Inject
    public AssistantChatController(
            UploadService uploadService,
            AIChatService chat,
            AIReferenceService references,
            AdminRequestIdentity requestIdentity,
            AIFileService aIFileService,
            AIPublishCheckService publishingService,
            AIImageService aIImageService,
            AIConversationService conversations) {
        this.conversations = conversations;

        this.aIFileService = aIFileService;
        this.publishingService = publishingService;
        this.aIImageService = aIImageService;

        this.requestIdentity = requestIdentity;

        this.references = references;
        this.chat = chat;
        this.uploadService = uploadService;
    }

    @RequiresAction(value = AccountAction.ARTICLE_ASSIST, descriptionKey = "assistant.chat")
    @RequestMethod(method = HttpMethod.POST)
    public void ai() throws IOException, InterruptedException, SQLException {
        String tool = request.getParaToStr("tool", "");
        AIStreamResponse streamResponse;
        if (StringUtils.isEmpty(tool) && StringUtils.isEmpty(request.getParaToStr("input", ""))) {
            java.nio.ByteBuffer body = request.getRequestBodyByteBuffer();
            if (body == null || body.remaining() > AIFileService.MAX_REQUEST_BYTES)
                throw new ArgsException();
            streamResponse =
                    chat.start(
                            requestIdentity.current(),
                            getRequestBodyWithNullCheck(AIChatModels.ChatRequest.class),
                            AdminAuditContexts.from(request, requestIdentity.current().getUserId()),
                            AdminTokenThreadLocal.getUser());
        } else {
            GenerateArticleFieldRequest articleContext =
                    StringUtils.isNotEmpty(tool)
                            ? getRequestBodyWithNullCheck(GenerateArticleFieldRequest.class)
                            : null;
            if (Objects.equals(tool, "publishCheck")) {
                publishingService.fillPublishCheckContext(articleContext);
            }
            streamResponse =
                    chat.startStreamResponse(
                            requestIdentity.current(),
                            getParamWithEmptyCheck("input"),
                            aiContextId(),
                            tool,
                            articleContext,
                            AdminAuditContexts.from(request, requestIdentity.current().getUserId()),
                            AdminTokenThreadLocal.getUser(),
                            sessionId());
        }
        writeStream(streamResponse);
    }

    @RequiresAction(value = AccountAction.ARTICLE_ASSIST, descriptionKey = "assistant.chat")
    @RequestMethod(method = HttpMethod.POST)
    public void approveAiOperation() throws IOException, SQLException {
        java.nio.ByteBuffer body = request.getRequestBodyByteBuffer();
        if (body == null || body.remaining() > 4096) throw new ArgsException();
        writeStream(
                chat.resume(
                        requestIdentity.current(),
                        getRequestBodyWithNullCheck(AIChatModels.ApprovalRequest.class),
                        AdminAuditContexts.from(request, requestIdentity.current().getUserId()),
                        AdminTokenThreadLocal.getUser()));
    }

    @RequiresAction(value = AccountAction.ARTICLE_ASSIST, descriptionKey = "assistant.chat")
    @RequestMethod(method = HttpMethod.POST)
    public void submitAiInput() throws IOException, SQLException {
        java.nio.ByteBuffer body = request.getRequestBodyByteBuffer();
        if (body == null || body.remaining() > 64 * 1024) throw new ArgsException();
        writeStream(
                chat.resumeInput(
                        requestIdentity.current(),
                        getRequestBodyWithNullCheck(AIChatModels.InputRequest.class),
                        AdminAuditContexts.from(request, requestIdentity.current().getUserId()),
                        AdminTokenThreadLocal.getUser()));
    }

    @ResponseBody
    @RequiresAction(value = AccountAction.ARTICLE_ASSIST, descriptionKey = "assistant.chat")
    @RequestMethod(method = HttpMethod.GET)
    public ApiStandardResponse<AIChatModels.RunView> aiRun() throws SQLException {
        response.addHeader("Cache-Control", "no-store");
        return new ApiStandardResponse<>(
                chat.getRun(requestIdentity.current(), articleId(), taskId(), sessionId()));
    }

    @RequiresAction(value = AccountAction.ARTICLE_ASSIST, descriptionKey = "assistant.chat")
    @RequestMethod(method = HttpMethod.GET)
    public void aiFile() throws SQLException, IOException {
        response.addHeader("Cache-Control", "private, no-store");
        response.addHeader("X-Content-Type-Options", "nosniff");
        var file =
                chat.imageAttachment(
                        requestIdentity.current(),
                        articleId(),
                        taskId(),
                        getParamWithEmptyCheck("fileId"),
                        sessionId());
        byte[] bytes = this.aIFileService.read(requestIdentity.current().getUserId(), file);
        response.setContentType(file.mimeType);
        response.write(new ByteArrayInputStream(bytes));
    }

    private void writeStream(AIStreamResponse streamResponse) throws IOException {
        AdminSseEmitter.setHeaders(response);
        response.addHeader("Cache-Control", "no-store, no-transform");
        if (streamResponse.getInputStream() == null) {
            String errorPayload =
                    new Gson()
                            .toJson(
                                    AdminSsePayloads.error(
                                            1,
                                            Objects.requireNonNullElse(
                                                    streamResponse.getErrorBody(), "")));
            response.write(
                    new ByteArrayInputStream(errorPayload.getBytes(StandardCharsets.UTF_8)),
                    streamResponse.getStatusCode());
            return;
        }
        response.write(streamResponse.getInputStream(), streamResponse.getStatusCode());
    }

    private Long articleId() {
        String id = request.getParaToStr("id");
        try {
            return id == null || id.isBlank() ? null : Long.valueOf(id);
        } catch (NumberFormatException error) {
            throw new ArgsException();
        }
    }

    private String sessionId() {
        return request.getParaToStr("sessionId");
    }

    private String taskId() {
        return request.getParaToStr("taskId");
    }

    @ResponseBody
    @RequiresAction(value = AccountAction.ARTICLE_ASSIST, descriptionKey = "assistant.chat")
    @RequestMethod(method = HttpMethod.POST)
    public ApiStandardResponse<AIChatModels.DraftConversation> openDraftConversation()
            throws SQLException {
        response.addHeader("Cache-Control", "private, no-store");
        String conversationId =
                conversations
                        .captureAccount(requestIdentity.current().getUserId())
                        .openDraftConversation(request.getParaToStr("draftKey"));
        return new ApiStandardResponse<>(new AIChatModels.DraftConversation(conversationId));
    }

    @ResponseBody
    @RequiresAction(value = AccountAction.ARTICLE_ASSIST, descriptionKey = "assistant.chat")
    @RequestMethod(method = HttpMethod.GET)
    public ApiStandardResponse<AIChatModels.ConversationView> conversation() throws SQLException {
        response.addHeader("Cache-Control", "private, no-store");
        var info =
                chat.conversationInfo(
                        requestIdentity.current(),
                        articleId(),
                        taskId(),
                        "1".equals(request.getParaToStr("earlier")),
                        sessionId());
        var view = new AIChatModels.ConversationView();
        if (Long.valueOf(0).equals(articleId()) && sessionId() != null) {
            view.temporaryDraft =
                    conversations
                            .captureAccount(requestIdentity.current().getUserId())
                            .isCurrentNamedDraft(sessionId());
        }
        view.hasEarlierFeedback =
                info.getAiMessages().stream()
                        .map(
                                com.zrlog.admin.business.rest.response.AIResponseEntry
                                                .AIContentEntry
                                        ::getTaskFeedbackState)
                        .filter(Objects::nonNull)
                        .anyMatch(state -> state.hasMore);
        view.aiProvider = info.getAi_provider();
        view.aiModel = info.getAi_model();
        view.aiFileInput = AIFileService.capabilities(info);
        view.aiConfigured =
                info.getAi_provider() != null
                        && StringUtils.isNotEmpty(info.getAi_model())
                        && (StringUtils.isNotEmpty(info.getAi_api_key())
                                || StringUtils.isNotEmpty(info.getAi_base_url()));
        view.aiMessages =
                info.getAiMessages().stream()
                        .filter(entry -> !"system".equals(entry.getRole()))
                        .collect(java.util.stream.Collectors.toList());
        return new ApiStandardResponse<>(view);
    }

    @ResponseBody
    @RequiresAction(value = AccountAction.ARTICLE_ASSIST, descriptionKey = "assistant.chat")
    @RequestMethod(method = HttpMethod.GET)
    public ApiStandardResponse<AIChatModels.SessionPage> sessions() throws SQLException {
        response.addHeader("Cache-Control", "private, no-store");
        String before = request.getParaToStr("before");
        Long cursor;
        try {
            cursor = before == null ? null : Long.valueOf(before);
        } catch (NumberFormatException error) {
            throw new ArgsException();
        }
        return new ApiStandardResponse<>(
                chat.sessions(
                        requestIdentity.current(),
                        articleId(),
                        request.getParaToStr("id") != null,
                        request.getParaToStr("query"),
                        cursor,
                        request.getParaToStr("beforeKey")));
    }

    @ResponseBody
    @RequiresAction(value = AccountAction.ARTICLE_ASSIST, descriptionKey = "assistant.chat")
    @RequestMethod(method = HttpMethod.POST)
    public ApiStandardResponse<Boolean> renameSession() throws SQLException {
        return new ApiStandardResponse<>(
                chat.renameSession(
                        requestIdentity.current(),
                        getRequestBodyWithNullCheck(AIChatModels.SessionChange.class)));
    }

    @ResponseBody
    @RequiresAction(
            value = AccountAction.ARTICLE_ASSIST,
            descriptionKey = "assistant.clearMessages")
    @RequestMethod(method = HttpMethod.POST)
    public ApiStandardResponse<Boolean> deleteSession() throws SQLException {
        return new ApiStandardResponse<>(
                chat.deleteSession(
                        requestIdentity.current(),
                        getRequestBodyWithNullCheck(AIChatModels.SessionChange.class)));
    }

    private long aiContextId() {
        Long id = articleId();
        if (id == null || taskId() != null) throw new ArgsException();
        AIConversationScope.key(id, null);
        return id == 0 ? -(long) requestIdentity.current().getUserId() : id;
    }

    @ResponseBody
    @RequiresAction(value = AccountAction.ARTICLE_ASSIST, descriptionKey = "assistant.chat")
    @RequestMethod(method = HttpMethod.GET)
    public ApiStandardResponse<KnowledgeModels.SearchResult> aiReferences() throws SQLException {
        response.addHeader("Cache-Control", "private, no-store");
        String purpose = request.getParaToStr("purpose", "");
        boolean style = "style".equals(purpose);
        var actor = requestIdentity.current();
        boolean links = "links".equals(purpose);
        if (style || links) {
            String owner = String.valueOf(actor.getUserId());
            if (!owner.equals(request.getParaToStr(style ? "styleOwner" : "linkOwner", owner))) {
                throw new PermissionErrorException();
            }
        }
        Integer beforeId = null;
        if (links && !request.getParaToStr("beforeId", "").isEmpty()) {
            beforeId = request.getParaToInt("beforeId", -1);
        }
        return new ApiStandardResponse<>(
                references.references(
                        actor,
                        request.getParaToStr("query", ""),
                        style || links ? request.getParaToInt("target", 0) : null,
                        style,
                        beforeId));
    }

    @ResponseBody
    @RequiresAction(value = AccountAction.ARTICLE_ASSIST, descriptionKey = "assistant.message")
    @RequestMethod(method = HttpMethod.POST)
    public ApiStandardResponse<Boolean> updateAiMessage() throws SQLException {
        UpdateAIMessageRequest updateRequest =
                getRequestBodyWithNullCheck(UpdateAIMessageRequest.class);
        boolean updated =
                chat.updateMessage(
                        requestIdentity.current(),
                        articleId(),
                        taskId(),
                        updateRequest,
                        sessionId());
        return new ApiStandardResponse<>(updated);
    }

    @ResponseBody
    @RequiresAction(
            value = AccountAction.ARTICLE_ASSIST,
            descriptionKey = "assistant.clearMessages")
    @RequestMethod(method = HttpMethod.POST)
    public ApiStandardResponse<Boolean> clearAiMessages() throws SQLException {
        boolean cleared =
                chat.clearConversation(
                        requestIdentity.current(), articleId(), taskId(), sessionId());
        if (!cleared) throw new AIMessageSaveException();
        return new ApiStandardResponse<>(
                cleared, I18nUtil.getAdminBackendStringFromRes("admin.ai.messages.clear.success"));
    }

    @ResponseBody
    @RequiresAction(
            value = AccountAction.ARTICLE_ASSIST,
            descriptionKey = "assistant.exportMessages")
    @RequestMethod(method = HttpMethod.GET)
    public ApiStandardResponse<ArticleAIMessageExportResponse> exportAiMessages()
            throws SQLException {
        return new ApiStandardResponse<>(
                chat.exportConversation(
                        requestIdentity.current(), articleId(), taskId(), sessionId()));
    }

    @ResponseBody
    @RequiresAction(
            value = AccountAction.ARTICLE_ASSIST,
            articleQuery = true,
            descriptionKey = "article.applyCover")
    public ApiStandardResponse<UploadFileResponse> applyCover() throws SQLException {
        ApplyArticleCoverRequest coverRequest =
                getRequestBodyWithNullCheck(ApplyArticleCoverRequest.class);
        UploadFileResponse uploadFileResponse =
                this.aIImageService.applyArticleCover(
                        requestIdentity.current(),
                        AdminTokenThreadLocal.getUser(),
                        coverRequest,
                        getRequest(),
                        aiContextId(),
                        sessionId(),
                        uploadService);
        return new ApiStandardResponse<>(uploadFileResponse);
    }
}

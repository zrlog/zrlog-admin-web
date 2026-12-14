import {SetStateAction, useCallback, useRef} from "react";
import type { AxiosInstance } from "axios";
import { newAssistantSessionId } from "../../utils/assistant-session";
import { followStaticSync, Publication, recoverPublication } from "./publication-recovery";
import { forgetPublication, rememberPublication } from "./pending-publications";
import {MessageInstance} from "antd/es/message/interface";
import {AIContent} from "@zrlog/editor/core/ai/AIContentItem";
import {getRes} from "../../utils/constants";
import {getStaticProgressText, postRefreshCacheSse} from "../../utils/sse-utils";
import {ArticleEntry, PublishStatusPopoverState} from "./index.types";
import {AssistantMessage} from "../assistant/chat/assistant-chat.types";

const CONFIRMATION_TIMEOUT_MS = 30_000;

type UseTransparentPublishOptions = {
    owner?: number;
    api?: AxiosInstance;
    messageApi: MessageInstance;
    onAiMessagesChange: (action: SetStateAction<AIContent[]>, articleId?: number) => void;
    updatePublishStatus: (
        action: PublishStatusPopoverState | ((previousState: PublishStatusPopoverState) => PublishStatusPopoverState)
    ) => void;
};

const appendUniqueAiMessages = (current: AIContent[], incoming: AIContent[]) => {
    const messageIds = new Set(
        current
            .map((message) => (message as AssistantMessage).messageId)
            .filter((messageId): messageId is string => Boolean(messageId))
    );
    const additions = incoming.filter((message) => {
        const messageId = (message as AssistantMessage).messageId;
        if (!messageId) {
            return true;
        }
        if (messageIds.has(messageId)) {
            return false;
        }
        messageIds.add(messageId);
        return true;
    });
    return additions.length === 0 ? current : [...current, ...additions];
};

const useTransparentPublish = ({api, owner, messageApi, onAiMessagesChange, updatePublishStatus}: UseTransparentPublishOptions) => {
    const latest = useRef<string>();
    return useCallback(
        async (uri: string, article: ArticleEntry) => {
            const publishId = api ? newAssistantSessionId() : undefined;
            if (owner && publishId) rememberPublication(owner, publishId, article.logId || 0);
            const forget = () => {
                if (owner && publishId) forgetPublication(owner, publishId);
            };
            latest.current = publishId;
            const active = () => latest.current === publishId;
            const follow = (receipt?: Publication) => {
                if (!api || !receipt || receipt.publishId !== publishId || !active()) return;
                updatePublishStatus(previous => ({
                    ...previous, staticStatus: "running", staticError: undefined,
                    checkStatus: previous.checkStatus === "running" ? "idle" : previous.checkStatus,
                }));
                void followStaticSync(api, receipt, active).then(status => {
                    if (status === "not-required" || status === "success") forget();
                    if (!active()) return;
                    updatePublishStatus(previous => ({
                        ...previous, updatedAt: Date.now(), staticStatus: status || "unknown", staticText: undefined,
                        staticError: status === "failed" ? getRes().staticSite.syncFailed : undefined,
                    }));
                });
            };
            updatePublishStatus({
                publishId,
                open: true,
                visible: true,
                updatedAt: Date.now(),
                publishState: "running",
                publishText: getRes().staticSite.publishStart,
                publishError: undefined,
                publicUrl: undefined,
                canonicalUrl: undefined,
                staticStatus: "idle",
                staticText: undefined,
                staticError: undefined,
                checkStatus: "idle",
            });
            let refreshResponse: any;
            let articleResponse: any;
            let businessFailure: { error: number; message: string } | undefined;
            // Bound the wait for the article, leaving post-save sync and checks alone.
            const confirmation = publishId ? new AbortController() : undefined;
            const deadline = confirmation && setTimeout(() => confirmation.abort(), CONFIRMATION_TIMEOUT_MS);
            const updatePostPublishFailure = (message: string) => {
                updatePublishStatus((previousState) => {
                    const staticStatusKnown =
                        previousState.staticStatus === "success" || previousState.staticStatus === "not-required";
                    return {
                        ...previousState,
                        visible: true,
                        updatedAt: Date.now(),
                        staticStatus: staticStatusKnown ? previousState.staticStatus : "failed",
                        staticText: undefined,
                        staticError: staticStatusKnown ? undefined : message,
                        checkStatus: previousState.checkStatus === "running" ? "idle" : previousState.checkStatus,
                    };
                });
            };
            try {
                const response = await postRefreshCacheSse(uri, {
                    signal: confirmation?.signal,
                    abortWarning: confirmation ? getRes().articleEdit.publishStatus.unconfirmed : undefined,
                    body: { ...article, ...(publishId ? { publishId } : {}),
                        ...(getRes().supportSse === false ? { transparentPublish: false } : {}) },
                    messageApi,
                    messageKey: "transparentPublish",
                    responseEvents: ["article"],
                    requiredCompletionEvent: "publish-complete",
                    backgroundTaskTitle: getRes().backgroundTask.title + " · " + getRes().articleEdit.actions.release,
                    showErrorMessage: false,
                    onResponse: (data) => {
                        if (confirmation?.signal.aborted) return;
                        clearTimeout(deadline);
                        refreshResponse = data;
                    },
                    onBackgroundError: (error) => {
                        if (!active()) return;
                        if (articleResponse?.data?.publication) {
                            follow(articleResponse.data.publication);
                            return;
                        }
                        updatePostPublishFailure(error.message || getRes().staticSite.syncFailed);
                    },
                    onEvent: (event) => {
                        if (!active() || confirmation?.signal.aborted) return;
                        if (event.event === "article") {
                            clearTimeout(deadline);
                            articleResponse = event.data;
                            const previewUrl = event.data?.data?.article?.previewUrl;
                            const canonicalUrl = event.data?.data?.article?.canonicalUrl;
                            updatePublishStatus((previousState) => ({
                                ...previousState,
                                visible: true,
                                updatedAt: Date.now(),
                                publishState: "success",
                                publishText: event.data?.message || getRes().staticSite.publishComplete,
                                publicUrl: typeof previewUrl === "string" ? previewUrl : undefined,
                                canonicalUrl: typeof canonicalUrl === "string" ? canonicalUrl : undefined,
                            }));
                        }
                        if (event.event === "publish-start") {
                            updatePublishStatus((previousState) => ({
                                ...previousState,
                                visible: true,
                                updatedAt: Date.now(),
                                publishText: event.data?.message || getRes().staticSite.publishStart,
                            }));
                        }
                        if (event.event === "static-sync-start" || event.event === "static-progress") {
                            updatePublishStatus((previousState) => ({
                                ...previousState,
                                visible: true,
                                updatedAt: Date.now(),
                                staticStatus: "running",
                                staticText: getStaticProgressText(event.data),
                                staticError: undefined,
                            }));
                        }
                        if (event.event === "static-sync-complete") {
                            forget();
                            updatePublishStatus((previousState) => ({
                                ...previousState,
                                visible: true,
                                updatedAt: Date.now(),
                                staticStatus: "success",
                                staticText: undefined,
                                staticError: undefined,
                            }));
                        }
                        if (event.event === "static-sync-skipped") {
                            forget();
                            updatePublishStatus((previousState) => ({
                                ...previousState,
                                visible: true,
                                updatedAt: Date.now(),
                                staticStatus: "not-required",
                                staticText: undefined,
                                staticError: undefined,
                            }));
                        }
                        if (event.event === "static-error") {
                            updatePublishStatus((previousState) => ({
                                ...previousState,
                                visible: true,
                                updatedAt: Date.now(),
                                staticStatus: "failed",
                                staticText: undefined,
                                staticError: event.data?.message || getRes().staticSite.syncFailed,
                                checkStatus:
                                    previousState.checkStatus === "running" ? "idle" : previousState.checkStatus,
                            }));
                        }
                        if (event.event === "publish-complete") {
                            updatePublishStatus((previousState) => ({
                                ...previousState,
                                visible: true,
                                updatedAt: Date.now(),
                                publishState: "success",
                                publishText: event.data?.message || getRes().staticSite.publishComplete,
                            }));
                        }
                        if (event.event === "publish-check-start") {
                            updatePublishStatus((previousState) => ({
                                ...previousState,
                                visible: true,
                                updatedAt: Date.now(),
                                checkStatus: "running",
                            }));
                        }
                        if (event.event === "publish-check-complete") {
                            if (event.data?.aiMessages) {
                                onAiMessagesChange(
                                    (current) => appendUniqueAiMessages(current, event.data.aiMessages),
                                    articleResponse?.data?.article?.logId
                                );
                            }
                            updatePublishStatus((previousState) => ({
                                ...previousState,
                                visible: true,
                                updatedAt: Date.now(),
                                checkStatus: "success",
                                checkPayload: event.data?.toolPayload,
                            }));
                        }
                        if (event.event === "publish-check-error") {
                            updatePublishStatus((previousState) => ({
                                ...previousState,
                                visible: true,
                                updatedAt: Date.now(),
                                checkStatus: "error",
                                checkError: event.data?.message || getRes().articleEdit.publishCheck.failed,
                            }));
                        }
                        if (event.event === "publish-error") {
                            if (!articleResponse && typeof event.data?.error === "number") businessFailure = event.data;
                            const message = event.data?.message || getRes().articleEdit.saveFailed;
                            if (articleResponse) {
                                updatePostPublishFailure(message);
                            } else {
                                updatePublishStatus((previousState) => ({
                                    ...previousState,
                                    open: true,
                                    visible: true,
                                    updatedAt: Date.now(),
                                    publishState: "failed",
                                    publishError: message,
                                }));
                            }
                        }
                    },
                });
                if (confirmation?.signal.aborted) throw new Error(getRes().articleEdit.publishStatus.unconfirmed);
                const result = articleResponse || refreshResponse || response;
                if (!articleResponse && result?.error === 0) {
                    if (!result.data?.publication) forget();
                    const previewUrl = result.data?.article?.previewUrl;
                    const canonicalUrl = result.data?.article?.canonicalUrl;
                    updatePublishStatus((previousState) => ({
                        ...previousState,
                        visible: true,
                        updatedAt: Date.now(),
                        publishState: "success",
                        publishText: result.message || getRes().staticSite.publishComplete,
                        publicUrl: typeof previewUrl === "string" ? previewUrl : undefined,
                        canonicalUrl: typeof canonicalUrl === "string" ? canonicalUrl : undefined,
                    }));
                    follow(result.data?.publication);
                } else if (!articleResponse && result?.error) {
                    forget();
                    updatePublishStatus((previousState) => ({
                        ...previousState,
                        open: true,
                        visible: true,
                        updatedAt: Date.now(),
                        publishState: "failed",
                        publishError: result.message || getRes().articleEdit.saveFailed,
                    }));
                }
                return result;
            } catch (error) {
                if (api && publishId && !businessFailure && !articleResponse) {
                    const recovered = await recoverPublication(api, publishId, article.logId, confirmation?.signal)
                        .catch(() => undefined);
                    if (recovered && active() && !confirmation?.signal.aborted) {
                        const saved = recovered.data.article;
                        updatePublishStatus(previous => ({
                            ...previous, publishState: "success", publishError: undefined, updatedAt: Date.now(),
                            publishText: getRes().staticSite.publishComplete, publicUrl: saved.previewUrl,
                            canonicalUrl: saved.canonicalUrl,
                        }));
                        follow(recovered.data.publication);
                        return recovered;
                    }
                    const message = getRes().articleEdit.publishStatus.unconfirmed;
                    if (active()) updatePublishStatus(previous => ({
                        ...previous, publishState: "unknown", publishError: message, updatedAt: Date.now(),
                    }));
                    throw new Error(message);
                }
                if (articleResponse?.data?.publication) {
                    follow(articleResponse.data.publication);
                    return articleResponse;
                }
                if (!articleResponse) {
                    updatePublishStatus((previousState) => ({
                        ...previousState,
                        open: true,
                        visible: true,
                        updatedAt: Date.now(),
                        publishState: "failed",
                        publishError: error instanceof Error ? error.message : getRes().articleEdit.saveFailed,
                    }));
                }
                if (!articleResponse && businessFailure) {
                    forget();
                    return businessFailure;
                }
                throw error;
            } finally {
                clearTimeout(deadline);
            }
        },
        [api, owner, messageApi, onAiMessagesChange, updatePublishStatus]
    );
};

export default useTransparentPublish;

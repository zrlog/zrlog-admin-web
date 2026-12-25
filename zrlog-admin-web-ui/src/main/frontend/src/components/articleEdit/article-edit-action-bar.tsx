import SaveIcon from "@zrlog/ui/icons/save";
import SendIcon from "@zrlog/ui/icons/send";
import { isModuleEnabled } from "../../utils/module-capabilities";
import { hasAction } from "../../utils/account-access";
import { Button } from "antd";
import { isAxiosError } from "axios";

import { getRes } from "../../utils/constants";
import { ArticleEditState, ArticleEntry } from "./index.types";
import { FunctionComponent, useEffect, useRef } from "react";
import { AIStateCache } from "@zrlog/editor/dist/ai/AIStateCache";
import { getAiDrawerOpen } from "@zrlog/editor/core/ai/AIDrawer";
import { getShortcutTitle, isMacLikeDevice, isTouchLikeDevice } from "./shortcut-utils";
import WritingAssistantButton, {
    getWritingAssistantDrawerOpen,
    WritingAssistantState,
} from "../assistant/writing/writing-assistant-button";

type ArticleEditActionBarProps = {
    data: Pick<ArticleEditState, "article" | "saving">;
    encryptedSave?: { disabled: boolean; allowed: boolean };
    draftAiPending: boolean;
    writingAssistant?: WritingAssistantState;
    fullScreen: boolean;
    offline: boolean;
    shortcutsDisabled?: boolean;
    onSubmit: (article: ArticleEntry, release: boolean, preview: boolean, autoSave: boolean) => Promise<boolean>;
    onRequestPublish?: () => void;
    onPreview?: () => Promise<void>;
    onOpenSettings?: () => void;
    onOpenVersionHistory?: () => void;
    canOpenVersionHistory?: boolean;
    getContainer?: () => HTMLElement;
    onAiDrawerSizeChange?: (newSize: number) => void;
    aiDrawerOpen?: boolean;
    onAiDrawerOpenChange?: (open: boolean) => void;
    aiDrawerWidth?: number | "default" | "large";
    aiStateCache?: AIStateCache;
};

const ArticleEditActionBar: FunctionComponent<ArticleEditActionBarProps> = ({
    data,
    encryptedSave,
    draftAiPending,
    writingAssistant,
    offline,
    shortcutsDisabled = false,
    onSubmit,
    onRequestPublish,
    onPreview,
    onOpenSettings,
    onOpenVersionHistory,
    canOpenVersionHistory,
    getContainer,
    onAiDrawerSizeChange,
    aiDrawerOpen,
    onAiDrawerOpenChange,
    aiDrawerWidth,
    aiStateCache,
}) => {
    const enterBtnRef = useRef<HTMLAnchorElement | HTMLButtonElement>(null);
    const saveDraftBtnRef = useRef<HTMLButtonElement>(null);

    const publishLabel = data.article.privacy ? getRes().common.save : getRes().articleEdit.actions.release;

    const save = async (release: boolean) => {
        try {
            await onSubmit(data.article, release, false, false);
        } catch (error) {
            // The shared HTTP handler has already shown the request error.
            // Leave the unsynced draft in place for the next manual save.
            if (!isAxiosError(error)) throw error;
        }
    };

    useEffect(() => {
        const handleKeyPress = (event: KeyboardEvent) => {
            if (shortcutsDisabled) {
                return;
            }
            const isMac = isMacLikeDevice();
            const metaPressed = isMac ? event.metaKey : event.ctrlKey;
            const key = event.key.toLowerCase();

            if (getAiDrawerOpen() || getWritingAssistantDrawerOpen() || isTouchLikeDevice()) {
                return;
            }

            if (metaPressed && key === "s") {
                event.preventDefault();
                if (encryptedSave) {
                    enterBtnRef.current?.click();
                    return;
                }
                if (
                    saveDraftBtnRef.current &&
                    !offline &&
                    !draftAiPending &&
                    !(data.saving.rubbishSaving && !data.saving.autoSaving)
                ) {
                    saveDraftBtnRef.current.click();
                }
                return;
            }

            if (metaPressed && event.shiftKey && event.key === "Enter") {
                event.preventDefault();
                if (onPreview && !offline && !(data.saving.previewIng && !data.saving.autoSaving)) {
                    void onPreview();
                }
                return;
            }

            if (metaPressed && event.key === "Enter") {
                event.preventDefault();
                if (enterBtnRef.current && !draftAiPending && !getAiDrawerOpen()) {
                    enterBtnRef.current.click();
                }
                return;
            }

            if (event.altKey && event.shiftKey && key === "s") {
                event.preventDefault();
                onOpenSettings?.();
                return;
            }

            if (event.altKey && event.shiftKey && key === "v" && canOpenVersionHistory) {
                event.preventDefault();
                onOpenVersionHistory?.();
            }
        };

        // 绑定键盘事件
        window.addEventListener("keydown", handleKeyPress);

        // 在组件卸载时移除事件监听
        return () => {
            window.removeEventListener("keydown", handleKeyPress);
        };
    }, [
        canOpenVersionHistory,
        data.article,
        data.saving.autoSaving,
        data.saving.rubbishSaving,
        draftAiPending,
        offline,
        onPreview,
        onOpenSettings,
        onOpenVersionHistory,
        shortcutsDisabled,
        encryptedSave,
    ]);

    return (
        <>
            {!encryptedSave && <Button
                ref={saveDraftBtnRef}
                className="article-edit-save"
                type="text"
                aria-label={getRes().articleEdit.actions.saveAsDraft}
                title={getShortcutTitle(getRes().articleEdit.actions.saveAsDraft, {
                    ctrlOrCmd: true,
                    key: "S",
                })}
                icon={<SaveIcon size={20} />}
                loading={data.saving.rubbishSaving && !data.saving.autoSaving}
                disabled={
                    offline ||
                    (!hasAction("article.publish") && Boolean(data.article.logId) && !data.article.rubbish) ||
                    draftAiPending ||
                    (data.saving.rubbishSaving && !data.saving.autoSaving)
                }
                onClick={() => save(false)}
            />}
            {!encryptedSave && isModuleEnabled("ai") && writingAssistant && (
                <WritingAssistantButton
                    {...writingAssistant}
                    getContainer={getContainer}
                    onAiDrawerSizeChange={onAiDrawerSizeChange}
                    open={aiDrawerOpen}
                    onOpenChange={onAiDrawerOpenChange}
                    aiDrawerWidth={aiDrawerWidth}
                    stateCache={aiStateCache}
                />
            )}
            {(encryptedSave ? encryptedSave.allowed : hasAction("article.publish")) && (
                <Button
                    ref={enterBtnRef}
                    type="primary"
                    className="article-edit-publish"
                    title={getShortcutTitle(publishLabel, { ctrlOrCmd: true, key: "Enter" })}
                    loading={encryptedSave ? data.saving.releaseSaving : undefined}
                    disabled={offline || draftAiPending || data.saving.releaseSaving || encryptedSave?.disabled}
                    icon={<SendIcon size={20} />}
                    onClick={async () => {
                        if (encryptedSave || data.article.privacy === true) {
                            await save(true);
                            return;
                        }
                        onRequestPublish?.();
                    }}
                >
                    <span>{publishLabel}</span>
                </Button>
            )}
        </>
    );
};
export default ArticleEditActionBar;

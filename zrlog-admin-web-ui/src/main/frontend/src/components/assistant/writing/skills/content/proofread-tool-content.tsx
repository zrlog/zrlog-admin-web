import Typography from "@zrlog/ui/antd/Typography";
import { Button } from "antd";
import { correctionTarget } from "./proofread-correction";
import { FunctionComponent } from "react";
import { getRes } from "../../../../../utils/constants";
import { WritingSkillPayload } from "../../writing-assistant.types";
import WritingSkillRefineActions from "../writing-skill-refine-actions";
import WritingSkillResultCard from "../writing-skill-result-card";
import { ToolReportDetail, ToolReportItem, ToolReportList, ToolReportSummary } from "../writing-skill-report";
import { SpecificToolContentProps } from "../writing-skill-content.types";

type ProofreadToolPayload = Extract<WritingSkillPayload, { tool: "proofread" }>;

const ProofreadToolContent: FunctionComponent<SpecificToolContentProps<ProofreadToolPayload>> = ({
    offline,
    loadingKey,
    applyDisabled,
    canApplyCorrection,
    currentMarkdown,
    onApplyValues,
    toolPayload,
    onRefine,
}) => {
    const proofreadResult = toolPayload.payload;
    const items = proofreadResult.items || [];
    const res = getRes().articleEdit.assistant;
    return (
        <WritingSkillResultCard tool={toolPayload.tool}>
            <ToolReportSummary summary={proofreadResult.summary} />
            {items.length === 0 ? (
                <Typography.Paragraph type="secondary">
                    {getRes().articleEdit.assistant.noProofreadIssues}
                </Typography.Paragraph>
            ) : (
                <ToolReportList>
                    {items.map((item, index) => {
                        const target = canApplyCorrection ? correctionTarget(currentMarkdown, item) : undefined;
                        return (
                            <ToolReportItem key={index} title={item.issue}>
                                <ToolReportDetail
                                    label={
                                        target
                                            ? res.correctionLine.replace("{line}", String(target.line))
                                            : res.reportOriginal
                                    }
                                    secondary
                                >
                                    {item.original}
                                </ToolReportDetail>
                                <ToolReportDetail label={getRes().articleEdit.assistant.reportSuggestion} copyable>
                                    {item.suggestion}
                                </ToolReportDetail>
                                {target ? (
                                    <Button
                                        size="small"
                                        disabled={applyDisabled || !!loadingKey}
                                        onClick={() => onApplyValues({ markdown: target.apply() })}
                                    >
                                        {res.applyCorrection}
                                    </Button>
                                ) : (
                                    canApplyCorrection && (
                                        <Typography.Text type="secondary">{res.correctionUnavailable}</Typography.Text>
                                    )
                                )}
                            </ToolReportItem>
                        );
                    })}
                </ToolReportList>
            )}
            <WritingSkillRefineActions
                tool={toolPayload.tool}
                offline={offline}
                loadingKey={loadingKey}
                onRefine={onRefine}
            />
        </WritingSkillResultCard>
    );
};

export default ProofreadToolContent;

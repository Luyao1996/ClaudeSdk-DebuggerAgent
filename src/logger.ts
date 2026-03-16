import fs from "node:fs";
import path from "node:path";
import type {
  AgentTokenUsage,
  AnalystOutput,
  ChallengerOutput,
  FinalResult,
  JudgeOutput,
  TotalTokenUsage,
} from "./types.js";

/** 创建本次分析的输出目录，返回路径 */
export function createOutputDir(baseDir: string): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-").substring(0, 19);
  const outputPath = path.join(baseDir, `analysis-${timestamp}`);
  fs.mkdirSync(outputPath, { recursive: true });
  return outputPath;
}

/** 保存单轮某角色的输出 */
export function saveRoundFile(
  outputPath: string,
  round: number,
  role: string,
  data: unknown,
): void {
  const roundDir = path.join(outputPath, `round-${round}`);
  fs.mkdirSync(roundDir, { recursive: true });
  const filePath = path.join(roundDir, `${role}.json`);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8");
  console.log(`  [保存] ${filePath}`);
}

/** 保存最终结果 */
export function saveFinalResult(outputPath: string, result: FinalResult): void {
  const filePath = path.join(outputPath, "final-result.json");
  fs.writeFileSync(filePath, JSON.stringify(result, null, 2), "utf-8");
  console.log(`  [保存] ${filePath}`);
}

// ========== 控制台打印 ==========

export function printAnalystSummary(output: AnalystOutput): void {
  const primary = output.hypotheses.find((h) => h.id === output.primaryHypothesisId);
  console.log("\n┌─────────────────────────────────────────┐");
  console.log("│           Analyst 分析结果               │");
  console.log("├─────────────────────────────────────────┤");
  console.log(`│ 候选假设数量: ${output.hypotheses.length}`);
  if (primary) {
    console.log(`│ 主假设: ${primary.description}`);
    console.log(`│ 置信度: ${primary.confidence}%`);
    console.log(`│ 证据数量: ${primary.evidenceChain.length}`);
    console.log(`│ 方案: ${primary.solution}`);
  }
  console.log(`│ 下一步验证: ${output.nextVerificationAction}`);
  if (output.revisionsFromFeedback) {
    console.log(`│ 修正说明: ${output.revisionsFromFeedback}`);
  }
  console.log("└─────────────────────────────────────────┘\n");
}

export function printChallengerSummary(output: ChallengerOutput): void {
  console.log("\n┌─────────────────────────────────────────┐");
  console.log("│         Challenger 质疑结果              │");
  console.log("├─────────────────────────────────────────┤");
  console.log(`│ 整体评级: ${output.overallAssessment}`);
  console.log(`│ 质疑数量: ${output.challengesToPrimary.length}`);
  for (const c of output.challengesToPrimary) {
    console.log(`│   - [${c.type}] ${c.description}`);
  }
  const impact = output.impactAnalysis;
  console.log(`│ 方案影响分析: 整体风险 ${impact.overallRisk}`);
  for (const m of impact.affectedModules) {
    console.log(`│   - [${m.riskLevel}] ${m.affectedModule}: ${m.description}`);
  }
  if (impact.sideEffects.length > 0) {
    console.log(`│ 副作用:`);
    for (const s of impact.sideEffects) {
      console.log(`│   - ${s}`);
    }
  }
  if (impact.regressionRisks.length > 0) {
    console.log(`│ 回归风险:`);
    for (const r of impact.regressionRisks) {
      console.log(`│   - ${r}`);
    }
  }
  console.log(`│ 替代假设: ${output.alternativeHypotheses.length} 个`);
  for (const a of output.alternativeHypotheses) {
    console.log(`│   - ${a.description}`);
  }
  console.log(`│ 最快验证: ${output.fastestDiscriminator}`);
  console.log("└─────────────────────────────────────────┘\n");
}

export function printJudgeSummary(output: JudgeOutput): void {
  const e = output.evaluation;
  const passCount = [e.hypothesisClear, e.evidenceSufficient, e.challengesAddressed, e.alternativesRuledOut, e.hasActionableVerification].filter(Boolean).length;

  console.log("\n┌─────────────────────────────────────────┐");
  console.log("│            Judge 裁决结果                │");
  console.log("├─────────────────────────────────────────┤");
  console.log(`│ 裁决: ${output.verdict === "PASS" ? "PASS ✓" : "REJECT ✗"}`);
  console.log(`│ 评估通过项: ${passCount}/5`);
  console.log(`│   假设清晰: ${e.hypothesisClear ? "✓" : "✗"}`);
  console.log(`│   证据充分: ${e.evidenceSufficient ? "✓" : "✗"}`);
  console.log(`│   回应质疑: ${e.challengesAddressed ? "✓" : "✗"}`);
  console.log(`│   排除替代: ${e.alternativesRuledOut ? "✓" : "✗"}`);
  console.log(`│   可执行验证: ${e.hasActionableVerification ? "✓" : "✗"}`);
  console.log(`│ 理由: ${output.reasoning}`);

  if (output.verdict === "PASS" && output.conclusion) {
    console.log(`│ 结论: ${output.conclusion.summary}`);
  }
  if (output.verdict === "REJECT" && output.feedback) {
    console.log(`│ 驳回原因: ${output.feedback.reason}`);
    console.log(`│ 最大问题: ${output.feedback.biggestIssue}`);
    console.log(`│ 修正要求:`);
    for (const r of output.feedback.requiredCorrections) {
      console.log(`│   - ${r}`);
    }
  }
  console.log("└─────────────────────────────────────────┘\n");
}

export function printFinalResult(result: FinalResult): void {
  console.log("\n╔═════════════════════════════════════════╗");
  console.log("║             最 终 结 论                  ║");
  console.log("╠═════════════════════════════════════════╣");
  console.log(`║ 状态: ${result.passed ? "PASS ✓" : "未通过（阶段性结论）"}`);
  console.log(`║ 总轮次: ${result.totalRounds}`);
  console.log(`║ 结论: ${result.conclusion.summary}`);
  console.log(`║ 主假设: ${result.conclusion.primaryHypothesis.description}`);
  console.log(`║ 置信度: ${result.conclusion.primaryHypothesis.confidence}%`);
  console.log(`║ 方案: ${result.conclusion.primaryHypothesis.solution}`);
  if (result.conclusion.remainingUncertainties.length > 0) {
    console.log(`║ 剩余不确定性:`);
    for (const u of result.conclusion.remainingUncertainties) {
      console.log(`║   - ${u}`);
    }
  }
  console.log(`║ 优先验证: ${result.conclusion.priorityVerification}`);
  console.log("╚═════════════════════════════════════════╝\n");
}

// ========== Token 用量打印 ==========

/** 格式化美元金额 */
function formatUSD(usd: number): string {
  return `$${usd.toFixed(4)}`;
}

/** 格式化耗时 */
function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const seconds = (ms / 1000).toFixed(1);
  return `${seconds}s`;
}

/** 打印单次 agent 调用的 token 用量（每次 agent 调用后显示） */
export function printAgentTokenUsage(usage: AgentTokenUsage): void {
  console.log(
    `  [Token] ${usage.agentName}: ` +
    `in=${usage.inputTokens} out=${usage.outputTokens} ` +
    `cache_read=${usage.cacheReadInputTokens} cache_create=${usage.cacheCreationInputTokens} | ` +
    `${formatUSD(usage.costUSD)} | ${formatDuration(usage.durationMs)}`,
  );
}

/** 打印全局累计 token 用量（分析结束后显示） */
export function printTotalTokenUsage(total: TotalTokenUsage): void {
  console.log("\n┌─────────────────────────────────────────┐");
  console.log("│          Token 用量汇总                  │");
  console.log("├─────────────────────────────────────────┤");
  console.log(`│ 总输入 tokens: ${total.inputTokens.toLocaleString()}`);
  console.log(`│ 总输出 tokens: ${total.outputTokens.toLocaleString()}`);
  console.log(`│ 缓存读取: ${total.cacheReadInputTokens.toLocaleString()}`);
  console.log(`│ 缓存创建: ${total.cacheCreationInputTokens.toLocaleString()}`);
  console.log(`│ 总费用: ${formatUSD(total.totalCostUSD)}`);
  console.log(`│ 总耗时: ${formatDuration(total.totalDurationMs)}`);
  console.log("├─────────────────────────────────────────┤");
  console.log("│ 各 Agent 明细:");
  for (const d of total.details) {
    console.log(
      `│   ${d.agentName}: in=${d.inputTokens} out=${d.outputTokens} | ` +
      `${formatUSD(d.costUSD)} | ${formatDuration(d.durationMs)}`,
    );
  }
  console.log("└─────────────────────────────────────────┘\n");
}

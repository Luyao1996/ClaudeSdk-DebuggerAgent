import * as readline from "readline";
import { callAgent } from "./agentCaller.js";
import {
  createOutputDir,
  saveFinalResult,
  saveRoundFile,
  printAnalystSummary,
  printChallengerSummary,
  printJudgeSummary,
  printFinalResult,
  printAgentTokenUsage,
  printTotalTokenUsage,
} from "./logger.js";
import { StatusBar } from "./statusBar.js";
import type {
  AgentTokenUsage,
  AnalystOutput,
  ChallengerOutput,
  DebuggerConfig,
  FinalResult,
  JudgeOutput,
  JudgeFeedback,
  RefinerAskOutput,
  RefinerEnhanceOutput,
  RefinerQuestion,
  RoundResult,
  TotalTokenUsage,
} from "./types.js";

// ========== Token 用量累计 ==========

function createEmptyTotalUsage(): TotalTokenUsage {
  return {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadInputTokens: 0,
    cacheCreationInputTokens: 0,
    totalCostUSD: 0,
    totalDurationMs: 0,
    details: [],
  };
}

function accumulateUsage(total: TotalTokenUsage, usage: AgentTokenUsage): void {
  total.inputTokens += usage.inputTokens;
  total.outputTokens += usage.outputTokens;
  total.cacheReadInputTokens += usage.cacheReadInputTokens;
  total.cacheCreationInputTokens += usage.cacheCreationInputTokens;
  total.totalCostUSD += usage.costUSD;
  total.totalDurationMs += usage.durationMs;
  total.details.push(usage);
}

// ========== Refiner（问题精炼器） ==========

function buildRefinerAskPrompt(problem: string, config: DebuggerConfig): string {
  let prompt = `## 任务：探索代码库并生成问题列表\n\n`;
  prompt += `## 用户原始问题\n\n${problem}\n\n`;

  const logHint = buildLogSourcesHint(config);
  if (logHint) {
    prompt += logHint;
  }

  prompt += `请执行以下步骤：
1. 通过 Gatherer 探索代码库，了解项目结构和与问题相关的模块
2. 重点关注用户问题中提到的关键词，搜索相关代码和配置
3. 在 codebaseContext 中总结你对项目和相关模块的理解
4. 基于探索结果，生成 3~6 个能帮助你更准确分析问题的针对性问题
`;
  return prompt;
}

function buildRefinerEnhancePrompt(
  problem: string,
  codebaseContext: string,
  questions: RefinerQuestion[],
  answers: Record<string, string>,
  config: DebuggerConfig,
): string {
  let prompt = `## 任务：生成增强版问题描述\n\n`;
  prompt += `## 用户原始问题\n\n${problem}\n\n`;
  prompt += `## 代码库探索结果\n\n${codebaseContext}\n\n`;
  prompt += `## 用户回答\n\n`;

  for (const q of questions) {
    const answer = answers[q.id];
    prompt += `**${q.id}: ${q.question}**\n`;
    prompt += `回答：${answer || "（未回答）"}\n\n`;
  }

  const logHint = buildLogSourcesHint(config);
  if (logHint) {
    prompt += logHint;
  }

  prompt += `请基于以上所有信息，生成一份增强版的问题描述。
这份描述将直接传递给后续的分析 agent，需要包含足够的上下文让分析师快速理解问题。
如果用户的回答提供了新的线索，可以通过 Gatherer 做补充探索。
`;
  return prompt;
}

async function collectUserAnswers(questions: RefinerQuestion[]): Promise<Record<string, string>> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const ask = (prompt: string): Promise<string> =>
    new Promise((resolve) => rl.question(prompt, (answer) => resolve(answer.trim())));

  const answers: Record<string, string> = {};

  for (const q of questions) {
    console.log(`\n  [${q.id}] ${q.question}`);
    console.log(`       (${q.reason})`);
    const answer = await ask("  > ");
    answers[q.id] = answer;
  }

  rl.close();
  return answers;
}

async function runRefinement(
  problem: string,
  config: DebuggerConfig,
): Promise<{ enhancedProblem: string; tokenUsages: AgentTokenUsage[] }> {
  console.log("\n╔═════════════════════════════════════════╗");
  console.log("║       问题精炼器 - Refiner              ║");
  console.log("╠═════════════════════════════════════════╣");
  console.log("║ 正在探索代码库并生成问题...              ║");
  console.log("╚═════════════════════════════════════════╝\n");

  const tokenUsages: AgentTokenUsage[] = [];

  // Phase 1: 探索代码库并生成问题
  const askPrompt = buildRefinerAskPrompt(problem, config);
  const askResult = await callAgent<RefinerAskOutput>("refiner", askPrompt, config, undefined, "refiner-ask");
  tokenUsages.push(askResult.tokenUsage);
  printAgentTokenUsage(askResult.tokenUsage);

  console.log(`\n[代码库概况] ${askResult.output.codebaseContext}\n`);
  console.log("━".repeat(50));
  console.log("  为了更准确地分析你的问题，请回答以下问题：");
  console.log("  （直接回车跳过该问题）");
  console.log("━".repeat(50));

  // 收集用户回答
  const answers = await collectUserAnswers(askResult.output.questions);

  // Phase 2: 生成增强版问题描述
  console.log("\n[Refiner] 正在生成增强版问题描述...\n");
  const enhancePrompt = buildRefinerEnhancePrompt(
    problem,
    askResult.output.codebaseContext,
    askResult.output.questions,
    answers,
    config,
  );
  const enhanceResult = await callAgent<RefinerEnhanceOutput>("refiner", enhancePrompt, config, undefined, "refiner-enhance");
  tokenUsages.push(enhanceResult.tokenUsage);
  printAgentTokenUsage(enhanceResult.tokenUsage);

  console.log("\n[Refiner] 问题描述优化完成\n");

  return { enhancedProblem: enhanceResult.output.enhancedProblem, tokenUsages };
}

// ========== 日志来源提示词构建 ==========

function buildLogSourcesHint(config: DebuggerConfig): string {
  if (!config.logSources || config.logSources.length === 0) return "";

  const lines = ["## 可用日志来源\n"];
  lines.push("以下日志来源已配置，你可以在分析过程中使用它们来搜集证据：\n");

  for (const source of config.logSources) {
    if (source.type === "file") {
      lines.push(`- **${source.name}**（文件日志）`);
      for (const p of source.paths) {
        lines.push(`  - 路径: \`${p}\``);
      }
      lines.push("  - 使用 Read/Grep 工具读取和搜索这些日志文件");
    } else if (source.type === "api") {
      lines.push(`- **${source.name}**（API 日志）`);
      lines.push(`  - URL: \`${source.url}\``);
      if (source.hint) {
        lines.push(`  - 提示: ${source.hint}`);
      }
      lines.push("  - 使用 Bash 工具通过 curl 命令获取日志");
    }
  }

  lines.push("");
  return lines.join("\n");
}

// ========== Prompt 构建 ==========

function buildAnalystPrompt(
  problem: string,
  judgeFeedback: JudgeFeedback | null,
  previousChallenger: ChallengerOutput | null,
  round: number,
  config: DebuggerConfig,
): string {
  let prompt = `## 待分析问题\n\n${problem}\n\n## 当前轮次\n\n第 ${round} 轮分析\n`;

  if (judgeFeedback) {
    prompt += `
## 上一轮 Judge 驳回反馈（你必须正面回应每一条）

- **驳回原因**：${judgeFeedback.reason}
- **最大问题**：${judgeFeedback.biggestIssue}
- **必须修正的点**：
${judgeFeedback.requiredCorrections.map((c, i) => `  ${i + 1}. ${c}`).join("\n")}
`;
  }

  if (previousChallenger) {
    prompt += `
## 上一轮 Challenger 的质疑（你必须针对性回应关键质疑）

### 质疑点
${previousChallenger.challengesToPrimary.map((c) => `- [${c.type}] ${c.description}`).join("\n")}

### Challenger 提出的替代假设
${previousChallenger.alternativeHypotheses.map((a) => `- ${a.description}：${a.reasoning}`).join("\n")}

### Challenger 评级：${previousChallenger.overallAssessment}

### 关键缺失证据
${previousChallenger.criticalMissingEvidence.map((e) => `- ${e}`).join("\n")}

### 最快验证方法
${previousChallenger.fastestDiscriminator}
`;
  }

  if (judgeFeedback || previousChallenger) {
    prompt += `
请基于以上反馈修正你的分析。不要简单重复上一轮结论，必须有实质性改进。
如果 Challenger 的替代假设有更强的证据支撑，应考虑更换主假设。
在 revisionsFromFeedback 字段中详细说明你做了哪些修正。
`;
  }

  // Git 关键词检测：如果用户问题中涉及 git 相关内容，注入 git 提示
  const gitKeywords = ["git", "commit", "branch", "merge", "rebase", "diff", "版本", "提交", "分支", "合并"];
  const lowerProblem = problem.toLowerCase();
  if (gitKeywords.some((kw) => lowerProblem.includes(kw))) {
    prompt += `
## Git 相关提示

用户的问题涉及 Git 相关内容，你可以使用以下命令搜集 Git 证据：
- \`git log --oneline -20\` 查看最近提交
- \`git diff\` 查看未暂存更改
- \`git diff --cached\` 查看已暂存更改
- \`git status\` 查看工作区状态
- \`git log --all --graph --oneline -20\` 查看分支拓扑
- \`git blame <file>\` 追溯某文件的修改记录
`;
  }

  // 日志来源注入
  const logHint = buildLogSourcesHint(config);
  if (logHint) {
    prompt += logHint;
  }

  prompt += `
## 你的任务

请按照假设驱动方法论进行分析：
1. 先提出 3~5 个候选假设
2. 使用工具搜集证据求证每个假设
3. 如果证据不支持，推翻假设并生成替代假设
4. 选出证据最充分的主假设
5. 输出结构化 JSON 结果
`;

  return prompt;
}

function buildChallengerPrompt(
  problem: string,
  analystOutput: AnalystOutput,
  config: DebuggerConfig,
): string {
  let prompt = `## 原始问题

${problem}

## Analyst 的分析结果

\`\`\`json
${JSON.stringify(analystOutput, null, 2)}
\`\`\`

`;

  // 日志来源注入
  const logHint = buildLogSourcesHint(config);
  if (logHint) {
    prompt += logHint;
  }

  prompt += `## 你的任务

请对以上分析结果进行全方位质疑：
1. 找出逻辑漏洞、证据不足、单点押注等问题
2. 检查是否混淆了"现象"和"根因"
3. 如有必要，使用工具寻找反证
4. 提出至少 2 个替代假设
5. 指出最缺的关键证据和最快验证方法
6. 给出整体评级
7. 输出结构化 JSON 结果
`;

  return prompt;
}

function buildJudgePrompt(
  analystOutput: AnalystOutput,
  challengerOutput: ChallengerOutput,
  round: number,
  maxRounds: number,
): string {
  const isLastRound = round === maxRounds;

  return `## Analyst 分析结果

\`\`\`json
${JSON.stringify(analystOutput, null, 2)}
\`\`\`

## Challenger 质疑结果

\`\`\`json
${JSON.stringify(challengerOutput, null, 2)}
\`\`\`

## 当前状态

第 ${round} 轮 / 最大 ${maxRounds} 轮
${round === 1 ? "\n**注意：这是第一轮。** Analyst 尚未有机会回应 Challenger 的质疑，评估 challengesAddressed 时应设为 true。" : ""}
${isLastRound ? "\n**注意：这是最后一轮。** 无论你的裁决是 PASS 还是 REJECT，都必须在 conclusion 字段中输出当前阶段性最佳结论。如果分析质量已经过多轮提升，应适当降低通过门槛。" : ""}

## 你的任务

请综合双方内容，逐项评估后做出裁决：
1. 评估 5 项判断标准（hypothesisClear / evidenceSufficient / challengesAddressed / alternativesRuledOut / hasActionableVerification）
2. 做出 PASS 或 REJECT 裁决
3. PASS → 输出结论和建议验证
4. REJECT → 输出驳回原因和具体修正要求
5. 输出结构化 JSON 结果
`;
}

// ========== 结果构建 ==========

function buildFinalResult(
  problem: string,
  passed: boolean,
  rounds: RoundResult[],
  config: DebuggerConfig,
): FinalResult {
  const lastRound = rounds[rounds.length - 1]!;
  const lastJudge = lastRound.judge;
  const lastAnalyst = lastRound.analyst;
  const primaryHypothesis = lastAnalyst.hypotheses.find(
    (h) => h.id === lastAnalyst.primaryHypothesisId,
  ) ?? lastAnalyst.hypotheses[0]!;

  let summary: string;
  let remainingUncertainties: string[];
  let priorityVerification: string;

  if (passed && lastJudge.conclusion) {
    summary = lastJudge.conclusion.summary;
    remainingUncertainties = lastJudge.conclusion.remainingUncertainties;
    priorityVerification = lastJudge.conclusion.priorityVerification;
  } else {
    summary = `阶段性结论（未通过裁决）：${primaryHypothesis.description}`;
    remainingUncertainties = primaryHypothesis.missingEvidence;
    priorityVerification = lastAnalyst.nextVerificationAction;
  }

  return {
    problem,
    passed,
    totalRounds: rounds.length,
    conclusion: {
      summary,
      primaryHypothesis,
      remainingUncertainties,
      priorityVerification,
    },
    rounds,
    timestamp: new Date().toISOString(),
    model: config.model,
  };
}

// ========== 主循环 ==========

export async function runAnalysis(
  problem: string,
  config: DebuggerConfig,
): Promise<FinalResult> {
  // Phase 0: 问题精炼（交互式，在状态栏启动之前）
  const { enhancedProblem, tokenUsages: refinerUsages } = await runRefinement(problem, config);

  console.log("\n╔═════════════════════════════════════════╗");
  console.log("║       多角色协作 Bug 分析系统           ║");
  console.log("╠═════════════════════════════════════════╣");
  console.log(`║ 问题: ${problem.substring(0, 50)}${problem.length > 50 ? "..." : ""}`);
  console.log(`║ 目标目录: ${config.targetDir}`);
  console.log(`║ 模型: ${config.model}`);
  console.log(`║ 最大轮次: ${config.maxRounds}`);
  if (config.logSources && config.logSources.length > 0) {
    console.log(`║ 日志来源: ${config.logSources.map((s) => s.name).join(", ")}`);
  }
  if (config.mcpServers && Object.keys(config.mcpServers).length > 0) {
    console.log(`║ MCP 服务器: ${Object.keys(config.mcpServers).join(", ")}`);
  }
  console.log("╚═════════════════════════════════════════╝\n");

  const outputPath = createOutputDir(config.outputDir);
  const rounds: RoundResult[] = [];
  let judgeFeedback: JudgeFeedback | null = null;
  let previousChallenger: ChallengerOutput | null = null;
  const totalUsage = createEmptyTotalUsage();

  // 累计 Refiner 的 token 用量
  for (const usage of refinerUsages) {
    accumulateUsage(totalUsage, usage);
  }

  // 启动状态栏
  const statusBar = new StatusBar(config.maxRounds, config.model);
  statusBar.start();

  try {
    for (let round = 1; round <= config.maxRounds; round++) {
      statusBar.setRound(round);

      console.log(`\n${"=".repeat(50)}`);
      console.log(`  第 ${round} / ${config.maxRounds} 轮分析`);
      console.log(`${"=".repeat(50)}\n`);

      // 1. 调用 Analyst（使用 opus + gatherer(sonnet)）
      console.log("[1/3] 调用 Analyst 进行假设驱动分析...\n");
      statusBar.setAgent("Analyst", 1, "opus+sonnet");
      const analystPrompt = buildAnalystPrompt(enhancedProblem, judgeFeedback, previousChallenger, round, config);
      const analystResult = await callAgent<AnalystOutput>("analyst", analystPrompt, config, statusBar);
      statusBar.agentDone();
      accumulateUsage(totalUsage, analystResult.tokenUsage);
      statusBar.addTokenUsage(analystResult.tokenUsage);
      printAgentTokenUsage(analystResult.tokenUsage);
      saveRoundFile(outputPath, round, "analyst", analystResult.output);
      printAnalystSummary(analystResult.output);

      // 2. 调用 Challenger（使用 opus + gatherer(sonnet)）
      console.log("[2/3] 调用 Challenger 质疑分析结果...\n");
      statusBar.setAgent("Challenger", 2, "opus+sonnet");
      const challengerPrompt = buildChallengerPrompt(enhancedProblem, analystResult.output, config);
      const challengerResult = await callAgent<ChallengerOutput>("challenger", challengerPrompt, config, statusBar);
      statusBar.agentDone();
      accumulateUsage(totalUsage, challengerResult.tokenUsage);
      statusBar.addTokenUsage(challengerResult.tokenUsage);
      printAgentTokenUsage(challengerResult.tokenUsage);
      saveRoundFile(outputPath, round, "challenger", challengerResult.output);
      printChallengerSummary(challengerResult.output);

      // 3. 调用 Judge（仅 opus，无 Gatherer）
      console.log("[3/3] 调用 Judge 进行裁决...\n");
      statusBar.setAgent("Judge", 3, "opus");
      const judgePrompt = buildJudgePrompt(analystResult.output, challengerResult.output, round, config.maxRounds);
      const judgeResult = await callAgent<JudgeOutput>("judge", judgePrompt, config, statusBar);
      statusBar.agentDone();
      accumulateUsage(totalUsage, judgeResult.tokenUsage);
      statusBar.addTokenUsage(judgeResult.tokenUsage);
      printAgentTokenUsage(judgeResult.tokenUsage);
      saveRoundFile(outputPath, round, "judge", judgeResult.output);
      printJudgeSummary(judgeResult.output);

      rounds.push({
        roundNumber: round,
        analyst: analystResult.output,
        challenger: challengerResult.output,
        judge: judgeResult.output,
      });

      // 4. 判断裁决
      if (judgeResult.output.verdict === "PASS") {
        console.log(`\n[PASS] 第 ${round} 轮通过裁决！\n`);
        statusBar.stop();
        const finalResult = buildFinalResult(enhancedProblem, true, rounds, config);
        saveFinalResult(outputPath, finalResult);
        printFinalResult(finalResult);
        printTotalTokenUsage(totalUsage);
        return finalResult;
      }

      // REJECT：保存反馈供下一轮使用
      judgeFeedback = judgeResult.output.feedback ?? {
        reason: judgeResult.output.reasoning,
        biggestIssue: "未提供具体反馈",
        requiredCorrections: ["请补充更多证据并排除替代假设"],
      };
      previousChallenger = challengerResult.output;

      if (round < config.maxRounds) {
        console.log(`[REJECT] 第 ${round} 轮被驳回，进入第 ${round + 1} 轮修正...\n`);
      }
    }

    // 达到最大轮次
    console.log(`\n[MAX ROUNDS] 已达最大轮次 ${config.maxRounds}，输出阶段性结论\n`);
    statusBar.stop();
    const finalResult = buildFinalResult(enhancedProblem, false, rounds, config);
    saveFinalResult(outputPath, finalResult);
    printFinalResult(finalResult);
    printTotalTokenUsage(totalUsage);
    return finalResult;
  } catch (err) {
    statusBar.stop();
    throw err;
  }
}

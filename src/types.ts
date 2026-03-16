/** 证据项 */
export interface Evidence {
  type: "code" | "log" | "config" | "reasoning";
  source: string;
  content: string;
  direction: "support" | "contradict";
}

/** 候选假设 */
export interface Hypothesis {
  id: string;
  description: string;
  evidenceChain: Evidence[];
  solution: string;
  confidence: number;
  feasibility: string;
  missingEvidence: string[];
  verificationMethod: string;
}

/** Analyst 输出 */
export interface AnalystOutput {
  hypotheses: Hypothesis[];
  primaryHypothesisId: string;
  nextVerificationAction: string;
  revisionsFromFeedback?: string;
}

/** Challenger 质疑项 */
export interface Challenge {
  type: "logic_gap" | "insufficient_evidence" | "single_bet" | "symptom_vs_root" | "unfalsifiable";
  description: string;
  counterEvidence?: string;
}

/** 替代假设 */
export interface AlternativeHypothesis {
  description: string;
  reasoning: string;
}

/** 方案影响点 */
export interface ImpactItem {
  affectedModule: string;
  riskLevel: "high" | "medium" | "low";
  description: string;
}

/** Challenger 输出 */
export interface ChallengerOutput {
  challengesToPrimary: Challenge[];
  impactAnalysis: {
    affectedModules: ImpactItem[];
    sideEffects: string[];
    regressionRisks: string[];
    overallRisk: "high" | "medium" | "low";
  };
  alternativeHypotheses: AlternativeHypothesis[];
  criticalMissingEvidence: string[];
  fastestDiscriminator: string;
  overallAssessment: "strong" | "moderate" | "weak";
}

/** Judge 评估项 */
export interface JudgeEvaluation {
  hypothesisClear: boolean;
  evidenceSufficient: boolean;
  challengesAddressed: boolean;
  alternativesRuledOut: boolean;
  hasActionableVerification: boolean;
}

/** Judge 通过结论 */
export interface JudgeConclusion {
  summary: string;
  remainingUncertainties: string[];
  priorityVerification: string;
}

/** Judge 驳回反馈 */
export interface JudgeFeedback {
  reason: string;
  biggestIssue: string;
  requiredCorrections: string[];
}

/** Judge 输出 */
export interface JudgeOutput {
  verdict: "PASS" | "REJECT";
  evaluation: JudgeEvaluation;
  reasoning: string;
  conclusion?: JudgeConclusion;
  feedback?: JudgeFeedback;
}

/** 单轮结果 */
export interface RoundResult {
  roundNumber: number;
  analyst: AnalystOutput;
  challenger: ChallengerOutput;
  judge: JudgeOutput;
}

/** 最终结果 */
export interface FinalResult {
  problem: string;
  passed: boolean;
  totalRounds: number;
  conclusion: {
    summary: string;
    primaryHypothesis: Hypothesis;
    remainingUncertainties: string[];
    priorityVerification: string;
  };
  rounds: RoundResult[];
  timestamp: string;
  model: string;
}

/** 日志来源 */
export type LogSource =
  | { type: "file"; name: string; paths: string[] }
  | { type: "api"; name: string; url: string; headers?: Record<string, string>; hint?: string };

/** MCP 服务器配置（stdio 类型） */
export interface McpServerEntry {
  command: string;
  args?: string[];
  env?: Record<string, string>;
}

/** 单次 agent 调用的 token 用量 */
export interface AgentTokenUsage {
  agentName: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadInputTokens: number;
  cacheCreationInputTokens: number;
  costUSD: number;
  durationMs: number;
}

/** 全局累计 token 用量 */
export interface TotalTokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadInputTokens: number;
  cacheCreationInputTokens: number;
  totalCostUSD: number;
  totalDurationMs: number;
  details: AgentTokenUsage[];
}

/** Refiner 问题项 */
export interface RefinerQuestion {
  id: string;
  question: string;
  reason: string;
}

/** Refiner 第一阶段输出：问题列表 */
export interface RefinerAskOutput {
  codebaseContext: string;
  questions: RefinerQuestion[];
}

/** Refiner 第二阶段输出：增强版问题描述 */
export interface RefinerEnhanceOutput {
  enhancedProblem: string;
}

/** 配置 */
export interface DebuggerConfig {
  targetDir: string;
  maxRounds: number;
  model: string;
  outputDir: string;
  systemPrompt: string;
  logSources?: LogSource[];
  mcpServers?: Record<string, McpServerEntry>;
}

/** Analyst 输出的 JSON Schema */
export const analystSchema = {
  type: "object" as const,
  properties: {
    hypotheses: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string", description: "假设编号，如 H1, H2, H3" },
          description: { type: "string", description: "假设描述" },
          evidenceChain: {
            type: "array",
            items: {
              type: "object",
              properties: {
                type: { type: "string", enum: ["code", "log", "config", "reasoning"], description: "证据类型" },
                source: { type: "string", description: "证据来源（文件路径、命令等）" },
                content: { type: "string", description: "证据内容" },
                direction: { type: "string", enum: ["support", "contradict"], description: "支持或反驳" },
              },
              required: ["type", "source", "content", "direction"],
              additionalProperties: false,
            },
            description: "证据链",
          },
          solution: { type: "string", description: "处理方案" },
          confidence: { type: "number", description: "可信度 0-100" },
          feasibility: { type: "string", description: "可行性分析" },
          missingEvidence: {
            type: "array",
            items: { type: "string" },
            description: "缺失的关键证据",
          },
          verificationMethod: { type: "string", description: "验证方法" },
        },
        required: ["id", "description", "evidenceChain", "solution", "confidence", "feasibility", "missingEvidence", "verificationMethod"],
        additionalProperties: false,
      },
      description: "候选假设列表（3-5个）",
    },
    primaryHypothesisId: { type: "string", description: "当前主假设的 id" },
    nextVerificationAction: { type: "string", description: "下一步最值得执行的验证动作" },
    revisionsFromFeedback: { type: "string", description: "针对 Judge 驳回反馈做了哪些修正（第2轮起）" },
  },
  required: ["hypotheses", "primaryHypothesisId", "nextVerificationAction"],
  additionalProperties: false,
};

/** Challenger 输出的 JSON Schema */
export const challengerSchema = {
  type: "object" as const,
  properties: {
    challengesToPrimary: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: {
            type: "string",
            enum: ["logic_gap", "insufficient_evidence", "single_bet", "symptom_vs_root", "unfalsifiable"],
            description: "质疑类型",
          },
          description: { type: "string", description: "质疑描述" },
          counterEvidence: { type: "string", description: "反驳论据或反证" },
        },
        required: ["type", "description"],
        additionalProperties: false,
      },
      description: "对主假设的质疑",
    },
    impactAnalysis: {
      type: "object",
      properties: {
        affectedModules: {
          type: "array",
          items: {
            type: "object",
            properties: {
              affectedModule: { type: "string", description: "受影响的模块名称" },
              riskLevel: { type: "string", enum: ["high", "medium", "low"], description: "风险等级" },
              description: { type: "string", description: "影响说明" },
            },
            required: ["affectedModule", "riskLevel", "description"],
            additionalProperties: false,
          },
          description: "受影响的模块列表",
        },
        sideEffects: {
          type: "array",
          items: { type: "string" },
          description: "可能的副作用",
        },
        regressionRisks: {
          type: "array",
          items: { type: "string" },
          description: "回归风险点",
        },
        overallRisk: {
          type: "string",
          enum: ["high", "medium", "low"],
          description: "整体风险等级",
        },
      },
      required: ["affectedModules", "sideEffects", "regressionRisks", "overallRisk"],
      additionalProperties: false,
      description: "方案影响点分析",
    },
    alternativeHypotheses: {
      type: "array",
      items: {
        type: "object",
        properties: {
          description: { type: "string", description: "替代假设描述" },
          reasoning: { type: "string", description: "为什么该替代可能更合理" },
        },
        required: ["description", "reasoning"],
        additionalProperties: false,
      },
      description: "替代假设（至少2个）",
    },
    criticalMissingEvidence: {
      type: "array",
      items: { type: "string" },
      description: "当前最缺的关键证据",
    },
    fastestDiscriminator: { type: "string", description: "最快区分多个假设的验证方法" },
    overallAssessment: {
      type: "string",
      enum: ["strong", "moderate", "weak"],
      description: "对 Analyst 分析的整体评级",
    },
  },
  required: ["challengesToPrimary", "impactAnalysis", "alternativeHypotheses", "criticalMissingEvidence", "fastestDiscriminator", "overallAssessment"],
  additionalProperties: false,
};

/** Judge 输出的 JSON Schema */
export const judgeSchema = {
  type: "object" as const,
  properties: {
    verdict: { type: "string", enum: ["PASS", "REJECT"], description: "裁决结果" },
    evaluation: {
      type: "object",
      properties: {
        hypothesisClear: { type: "boolean", description: "主假设是否清晰" },
        evidenceSufficient: { type: "boolean", description: "证据是否充分" },
        challengesAddressed: { type: "boolean", description: "是否回应了 Challenger 的关键质疑" },
        alternativesRuledOut: { type: "boolean", description: "替代解释是否被合理排除" },
        hasActionableVerification: { type: "boolean", description: "是否有可执行的验证动作" },
      },
      required: ["hypothesisClear", "evidenceSufficient", "challengesAddressed", "alternativesRuledOut", "hasActionableVerification"],
      additionalProperties: false,
      description: "逐项评估",
    },
    reasoning: { type: "string", description: "裁决理由" },
    conclusion: {
      type: "object",
      properties: {
        summary: { type: "string", description: "当前最可信结论" },
        remainingUncertainties: {
          type: "array",
          items: { type: "string" },
          description: "剩余不确定性",
        },
        priorityVerification: { type: "string", description: "建议优先验证的内容" },
      },
      required: ["summary", "remainingUncertainties", "priorityVerification"],
      additionalProperties: false,
      description: "PASS 时的结论",
    },
    feedback: {
      type: "object",
      properties: {
        reason: { type: "string", description: "驳回主要原因" },
        biggestIssue: { type: "string", description: "当前最大问题" },
        requiredCorrections: {
          type: "array",
          items: { type: "string" },
          description: "下一轮必须修正的点",
        },
      },
      required: ["reason", "biggestIssue", "requiredCorrections"],
      additionalProperties: false,
      description: "REJECT 时的驳回反馈",
    },
  },
  required: ["verdict", "evaluation", "reasoning"],
  additionalProperties: false,
};

/** Refiner 第一阶段：问题列表 */
export const refinerAskSchema = {
  type: "object" as const,
  properties: {
    codebaseContext: { type: "string", description: "通过代码探索了解到的项目概况和相关模块信息" },
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string", description: "问题编号，如 Q1, Q2" },
          question: { type: "string", description: "问题内容" },
          reason: { type: "string", description: "为什么需要知道这个信息" },
        },
        required: ["id", "question", "reason"],
        additionalProperties: false,
      },
      description: "针对性问题列表（3~6个）",
    },
  },
  required: ["codebaseContext", "questions"],
  additionalProperties: false,
};

/** Refiner 第二阶段：增强版问题描述 */
export const refinerEnhanceSchema = {
  type: "object" as const,
  properties: {
    enhancedProblem: { type: "string", description: "增强后的完整问题描述，包含项目背景、问题详情、相关代码路径等" },
  },
  required: ["enhancedProblem"],
  additionalProperties: false,
};

/** 根据 agent 名称获取对应的 JSON Schema */
export function getSchemaForAgent(agentName: string): Record<string, unknown> {
  switch (agentName) {
    case "analyst": return analystSchema;
    case "challenger": return challengerSchema;
    case "judge": return judgeSchema;
    case "refiner-ask": return refinerAskSchema;
    case "refiner-enhance": return refinerEnhanceSchema;
    default: throw new Error(`Unknown agent: ${agentName}`);
  }
}

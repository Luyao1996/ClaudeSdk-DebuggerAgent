# 多角色协作 Bug 分析系统 — 详细设计方案

## 1. 系统概述

### 1.1 目标

构建一个"假设驱动 + 反证 + 裁决"的多角色循环分析系统，用于提高问题分析的可靠性，避免 AI 单轮拍脑袋下结论。

### 1.2 核心思想

- **假设驱动**：先猜后验，而非先全量调研再分析
- **对抗机制**：Challenger 专门攻击 Analyst 的结论
- **裁决机制**：Judge 做二选一裁决（PASS / REJECT）
- **有限修正**：最多 3 轮循环，防止无限迭代

### 1.3 适用场景

代码 bug、架构问题、线上故障、性能问题等均适用。

---

## 2. 系统架构

### 2.1 角色定义

| 角色 | 职责 | 是否使用工具 | 实现方式 |
|------|------|-------------|---------|
| **Orchestrator** | 流程控制、轮次管理、上下文传递、结果持久化 | 否 | **TS 代码**（非 agent） |
| **Analyst** | 提出候选假设、求证、输出带证据链的结构化分析 | 是（Read/Grep/Glob/Bash） | SDK agent |
| **Challenger** | 质疑 Analyst、找漏洞、提替代假设、指出缺失证据 | 是（Read/Grep/Glob/Bash） | SDK agent |
| **Judge** | 综合双方裁决 PASS/REJECT，输出裁决原因和修正要求 | 是（Read/Grep/Glob/Bash） | SDK agent |

### 2.2 关键设计决策

| 决策 | 选择 | 理由 |
|------|------|------|
| 循环控制层 | TS 代码 | 可观测、可持久化、可精确重试 |
| Analyst 内部自纠正 | 单次 query 内自动完成 | 上下文连贯，推理-验证-修正是一个自然连续过程 |
| 权限模式 | bypassPermissions | 完全自治，无需人工确认 |
| 结构化输出 | SDK outputFormat (JSON Schema) | 强制 agent 输出可解析的 JSON |
| 配置管理 | 本地 JSON 配置 + 命令行参数覆盖 | 灵活，支持不同项目不同配置 |
| 命令行解析 | commander | 轻量、类型支持好、社区成熟 |

---

## 3. 流程设计

### 3.1 总体流程

```
用户输入问题
     │
     ▼
┌─────────────────────────────────────────────────┐
│              Orchestrator (TS 代码)              │
│                                                  │
│  round = 1                                       │
│  previousJudgeFeedback = null                    │
│                                                  │
│  while (round <= maxRounds) {                    │
│    ┌──────────────────────────────────────┐      │
│    │ 1. 调用 Analyst                      │      │
│    │    输入: 问题 + previousJudgeFeedback │      │
│    │    输出: AnalystOutput (JSON)         │      │
│    └──────────────┬───────────────────────┘      │
│                   ▼                              │
│    ┌──────────────────────────────────────┐      │
│    │ 2. 调用 Challenger                   │      │
│    │    输入: 问题 + AnalystOutput         │      │
│    │    输出: ChallengerOutput (JSON)      │      │
│    └──────────────┬───────────────────────┘      │
│                   ▼                              │
│    ┌──────────────────────────────────────┐      │
│    │ 3. 调用 Judge                        │      │
│    │    输入: AnalystOutput +              │      │
│    │          ChallengerOutput             │      │
│    │    输出: JudgeOutput (JSON)           │      │
│    └──────────────┬───────────────────────┘      │
│                   ▼                              │
│    ┌──────────────────────────────────────┐      │
│    │ 4. 判断裁决结果                       │      │
│    │    PASS  → 输出最终结论，退出循环      │      │
│    │    REJECT → previousJudgeFeedback =   │      │
│    │             JudgeOutput.feedback       │      │
│    │             round++                    │      │
│    └──────────────────────────────────────┘      │
│  }                                               │
│                                                  │
│  if (round > maxRounds && 未PASS) {              │
│    输出阶段性最佳结论                             │
│  }                                               │
│                                                  │
│  持久化所有轮次结果到文件                          │
└─────────────────────────────────────────────────┘
```

### 3.2 Analyst 内部工作流（单次 query 内自动完成）

```
接收问题 + Judge反馈(如有)
     │
     ▼
提出 3~5 个候选假设
     │
     ▼
┌─────────────────────────────────┐
│ 对每个假设:                      │
│   分析支持点                     │
│   使用工具(Read/Grep/Bash)找证据 │
│   ├─ 找到证据 → 记录证据链       │
│   └─ 找不到/反证 → 推翻该假设    │
│        └─ 生成新的替代假设       │
│           └─ 继续求证...         │
└─────────────────────────────────┘
     │
     ▼
选出当前主假设(证据最充分的)
     │
     ▼
输出结构化 JSON
```

### 3.3 各角色调用方式

每个角色的调用都是一次独立的 `query()` 调用：

```typescript
// 伪代码
const analystResult = await callAgent("analyst", {
  prompt: buildAnalystPrompt(problem, judgeFeedback),
  outputFormat: analystJsonSchema,
});

const challengerResult = await callAgent("challenger", {
  prompt: buildChallengerPrompt(problem, analystResult),
  outputFormat: challengerJsonSchema,
});

const judgeResult = await callAgent("judge", {
  prompt: buildJudgePrompt(analystResult, challengerResult),
  outputFormat: judgeJsonSchema,
});
```

> **注意**：这里每个角色不再作为 `options.agents` 中的子代理由主 agent 调度，而是由 TS 代码直接调用 `query()`，每次调用使用该角色的 systemPrompt 和 outputFormat。这样 Orchestrator 完全在 TS 层控制，不依赖 prompt 来驱动流程。

---

## 4. 数据结构定义

### 4.1 配置文件 (`debugger.config.json`)

```json
{
  "targetDir": "/path/to/target/project",
  "maxRounds": 3,
  "model": "claude-sonnet-4-6",
  "outputDir": "./logs",
  "systemPrompt": ""
}
```

配置文件查找顺序：
1. 命令行 `--config <path>` 指定的路径
2. 当前工作目录下的 `debugger.config.json`
3. 内置默认值

### 4.2 命令行参数

```
npm run dev -- [options] <problem-description>

Options:
  --target <dir>       目标项目路径（覆盖配置文件的 targetDir）
  --max-rounds <n>     最大循环轮次（覆盖配置文件的 maxRounds）
  --model <model>      使用的模型（覆盖配置文件的 model）
  --output <dir>       输出目录（覆盖配置文件的 outputDir）
  --config <path>      指定配置文件路径
```

### 4.3 Analyst 输出结构 (`AnalystOutput`)

```typescript
interface AnalystOutput {
  /** 候选假设列表 */
  hypotheses: Array<{
    /** 假设编号 */
    id: string;
    /** 假设描述 */
    description: string;
    /** 证据链 */
    evidenceChain: Array<{
      /** 证据类型：代码、日志、配置、推理 */
      type: "code" | "log" | "config" | "reasoning";
      /** 证据来源（文件路径、命令等） */
      source: string;
      /** 证据内容 */
      content: string;
      /** 该证据支持还是反驳假设 */
      direction: "support" | "contradict";
    }>;
    /** 处理方案 */
    solution: string;
    /** 可信度 0-100 */
    confidence: number;
    /** 可行性分析 */
    feasibility: string;
    /** 当前缺失的关键证据 */
    missingEvidence: string[];
    /** 建议的验证方法 */
    verificationMethod: string;
  }>;
  /** 当前主假设的 id */
  primaryHypothesisId: string;
  /** 下一步最值得执行的验证动作 */
  nextVerificationAction: string;
  /** 如果是第 2+ 轮，说明针对 Judge 驳回反馈做了哪些修正 */
  revisionsFromFeedback?: string;
}
```

### 4.4 Challenger 输出结构 (`ChallengerOutput`)

```typescript
interface ChallengerOutput {
  /** 针对 Analyst 主假设的质疑 */
  challengesToPrimary: Array<{
    /** 质疑类型 */
    type: "logic_gap" | "insufficient_evidence" | "single_bet" | "symptom_vs_root" | "unfalsifiable";
    /** 质疑描述 */
    description: string;
    /** 具体的反驳论据或反证（如有，来自工具调用） */
    counterEvidence?: string;
  }>;
  /** 替代假设（至少 2 个） */
  alternativeHypotheses: Array<{
    /** 假设描述 */
    description: string;
    /** 为什么该替代可能比主假设更合理 */
    reasoning: string;
  }>;
  /** 当前最缺的关键证据 */
  criticalMissingEvidence: string[];
  /** 能最快区分多个假设的验证方法 */
  fastestDiscriminator: string;
  /** 对 Analyst 分析的整体评级 */
  overallAssessment: "strong" | "moderate" | "weak";
}
```

### 4.5 Judge 输出结构 (`JudgeOutput`)

```typescript
interface JudgeOutput {
  /** 裁决结果 */
  verdict: "PASS" | "REJECT";

  /** 裁决依据（逐项评估） */
  evaluation: {
    /** 主假设是否清晰 */
    hypothesisClear: boolean;
    /** 证据是否充分 */
    evidenceSufficient: boolean;
    /** 是否回应了 Challenger 的关键质疑 */
    challengesAddressed: boolean;
    /** 替代解释是否被合理排除 */
    alternativesRuledOut: boolean;
    /** 是否有可执行的验证动作 */
    hasActionableVerification: boolean;
  };

  /** 裁决理由 */
  reasoning: string;

  /** PASS 时：当前最可信结论 */
  conclusion?: {
    /** 最终结论 */
    summary: string;
    /** 剩余不确定性 */
    remainingUncertainties: string[];
    /** 建议优先验证的内容 */
    priorityVerification: string;
  };

  /** REJECT 时：驳回反馈（直接回灌给 Analyst） */
  feedback?: {
    /** 驳回主要原因 */
    reason: string;
    /** 当前最大问题 */
    biggestIssue: string;
    /** 下一轮 Analyst 必须修正的具体点 */
    requiredCorrections: string[];
  };
}
```

### 4.6 最终结果结构 (`FinalResult`)

```typescript
interface FinalResult {
  /** 原始问题 */
  problem: string;
  /** 是否通过裁决 */
  passed: boolean;
  /** 总共进行了几轮 */
  totalRounds: number;
  /** 最终结论（取自最后一轮 Judge 的 conclusion 或最后一轮 Analyst 的主假设） */
  conclusion: {
    summary: string;
    primaryHypothesis: AnalystOutput["hypotheses"][0];
    remainingUncertainties: string[];
    priorityVerification: string;
  };
  /** 每轮的详细记录 */
  rounds: Array<{
    roundNumber: number;
    analyst: AnalystOutput;
    challenger: ChallengerOutput;
    judge: JudgeOutput;
  }>;
  /** 时间戳 */
  timestamp: string;
  /** 使用的模型 */
  model: string;
}
```

---

## 5. 项目结构

```
DebuggerAgent/
├── debugger.config.json          # 默认配置文件
├── package.json
├── tsconfig.json
├── docs/
│   └── multi-agent-debugger-design.md
├── logs/                          # 分析结果输出（运行时生成）
│   └── analysis-2026-03-13T12-00-00/
│       ├── round-1/
│       │   ├── analyst.json
│       │   ├── challenger.json
│       │   └── judge.json
│       ├── round-2/
│       │   └── ...
│       └── final-result.json
└── src/
    ├── index.ts                   # 入口：解析命令行、加载配置、启动 Orchestrator
    ├── config.ts                  # 配置加载与合并（文件 + 命令行）
    ├── orchestrator.ts            # Orchestrator：主循环控制逻辑
    ├── agentCaller.ts             # 封装 query() 调用，提取结构化输出
    ├── logger.ts                  # 控制台输出 + 文件持久化
    ├── types.ts                   # 所有数据结构类型定义
    ├── schemas.ts                 # JSON Schema 定义（用于 SDK outputFormat）
    └── agentPool/
        ├── IAgent.ts              # Agent 接口（保留现有）
        ├── AgentProvider.ts       # Agent 注册中心（保留现有，扩展）
        ├── demoAgent.ts           # Demo agent（保留现有）
        ├── teacherAgent.ts        # Teacher agent（保留现有）
        ├── studentAgent.ts        # Student agent（保留现有）
        ├── analystAgent.ts        # Analyst agent（新增）
        ├── challengerAgent.ts     # Challenger agent（新增）
        └── judgeAgent.ts          # Judge agent（新增）
```

---

## 6. 模块职责说明

### 6.1 `index.ts` — 入口

```
解析命令行参数 (commander)
     │
     ▼
加载配置文件 (config.ts)
     │
     ▼
合并配置（命令行覆盖文件配置）
     │
     ▼
判断运行模式：
  ├─ 普通模式 → 走现有 AgentProvider 逻辑
  └─ 分析模式 (--analyze) → 启动 Orchestrator
```

命令行用法：

```bash
# 普通模式（保留现有功能）
npm run dev -- 你好，帮我介绍一下

# 分析模式
npm run dev -- --analyze "我的 API 接口在高并发下偶尔返回 500"
npm run dev -- --analyze --target /path/to/project "鼠标无法移动"
npm run dev -- --analyze --max-rounds 5 --model claude-opus-4-6 "内存泄漏"
```

### 6.2 `config.ts` — 配置管理

```typescript
interface DebuggerConfig {
  targetDir: string;      // 默认: process.cwd()
  maxRounds: number;      // 默认: 3
  model: string;          // 默认: "claude-sonnet-4-6"
  outputDir: string;      // 默认: "./logs"
  systemPrompt: string;   // 默认: ""
}

function loadConfig(cliOptions: Partial<DebuggerConfig>): DebuggerConfig;
```

加载优先级：内置默认值 → 配置文件 → 命令行参数（后者覆盖前者）。

### 6.3 `orchestrator.ts` — 主循环

这是系统核心。伪代码：

```typescript
async function runAnalysis(problem: string, config: DebuggerConfig): Promise<FinalResult> {
  const outputPath = createOutputDir(config.outputDir);
  const rounds: RoundResult[] = [];
  let judgeFeedback: JudgeOutput["feedback"] | null = null;

  for (let round = 1; round <= config.maxRounds; round++) {
    console.log(`\n========== 第 ${round} 轮分析 ==========\n`);

    // 1. 调用 Analyst
    const analystPrompt = buildAnalystPrompt(problem, judgeFeedback, round);
    const analystOutput = await callAgent<AnalystOutput>("analyst", analystPrompt, config);
    saveRoundFile(outputPath, round, "analyst", analystOutput);
    printAnalystSummary(analystOutput);

    // 2. 调用 Challenger
    const challengerPrompt = buildChallengerPrompt(problem, analystOutput);
    const challengerOutput = await callAgent<ChallengerOutput>("challenger", challengerPrompt, config);
    saveRoundFile(outputPath, round, "challenger", challengerOutput);
    printChallengerSummary(challengerOutput);

    // 3. 调用 Judge
    const judgePrompt = buildJudgePrompt(analystOutput, challengerOutput, round, config.maxRounds);
    const judgeOutput = await callAgent<JudgeOutput>("judge", judgePrompt, config);
    saveRoundFile(outputPath, round, "judge", judgeOutput);
    printJudgeSummary(judgeOutput);

    rounds.push({ roundNumber: round, analyst: analystOutput, challenger: challengerOutput, judge: judgeOutput });

    // 4. 判断裁决
    if (judgeOutput.verdict === "PASS") {
      const finalResult = buildFinalResult(problem, true, rounds, config);
      saveFinalResult(outputPath, finalResult);
      return finalResult;
    }

    // REJECT：保存反馈供下一轮使用
    judgeFeedback = judgeOutput.feedback!;
    console.log(`\n[REJECT] 进入第 ${round + 1} 轮修正...\n`);
  }

  // 达到最大轮次，输出阶段性最佳结论
  console.log(`\n[MAX ROUNDS] 已达最大轮次 ${config.maxRounds}，输出阶段性结论\n`);
  const finalResult = buildFinalResult(problem, false, rounds, config);
  saveFinalResult(outputPath, finalResult);
  return finalResult;
}
```

### 6.4 `agentCaller.ts` — Agent 调用封装

封装对 `query()` 的调用，负责：
- 从 AgentProvider 获取对应 agent 的定义
- 构建 `query()` 参数（systemPrompt、tools、outputFormat 等）
- 遍历 `SDKMessage` 流，实时打印思考过程和工具调用
- 提取最终的结构化 JSON 输出
- 错误处理（超时、格式错误等）

```typescript
async function callAgent<T>(
  agentName: string,
  prompt: string,
  config: DebuggerConfig
): Promise<T> {
  const agentDef = getAgentDefinition(agentName);

  const conversation = query({
    prompt,
    options: {
      systemPrompt: agentDef.prompt,
      model: config.model,
      cwd: config.targetDir,
      thinking: { type: "adaptive" },
      permissionMode: "bypassPermissions",
      allowDangerouslySkipPermissions: true,
      outputFormat: {
        type: "json_schema",
        schema: getSchemaForAgent(agentName),
      },
      env: { ...process.env, CLAUDECODE: undefined },
      stderr: (data: string) => process.stderr.write(data),
    },
  });

  let resultJson: T | null = null;

  for await (const message of conversation) {
    switch (message.type) {
      case "assistant":
        // 打印思考过程和文本到控制台
        for (const block of message.message.content) {
          if (block.type === "thinking") {
            console.log(`  [思考] ${block.thinking.substring(0, 200)}...`);
          } else if (block.type === "text") {
            process.stdout.write(block.text);
          }
        }
        break;
      case "result":
        if (message.subtype === "success" && message.structured_output) {
          resultJson = message.structured_output as T;
        }
        break;
    }
  }

  if (!resultJson) {
    throw new Error(`Agent ${agentName} 未返回有效的结构化输出`);
  }

  return resultJson;
}
```

### 6.5 `logger.ts` — 日志与持久化

```typescript
/** 创建本次分析的输出目录 */
function createOutputDir(baseDir: string): string;

/** 保存单轮某角色的输出 */
function saveRoundFile(outputPath: string, round: number, role: string, data: unknown): void;

/** 保存最终结果 */
function saveFinalResult(outputPath: string, result: FinalResult): void;

/** 打印各角色摘要到控制台 */
function printAnalystSummary(output: AnalystOutput): void;
function printChallengerSummary(output: ChallengerOutput): void;
function printJudgeSummary(output: JudgeOutput): void;
function printFinalResult(result: FinalResult): void;
```

### 6.6 `schemas.ts` — JSON Schema

为 SDK 的 `outputFormat` 选项提供每个角色的 JSON Schema，确保 agent 输出严格符合数据结构定义。

### 6.7 `types.ts` — 类型定义

集中定义 `AnalystOutput`、`ChallengerOutput`、`JudgeOutput`、`FinalResult`、`DebuggerConfig` 等所有 TypeScript 类型。

---

## 7. Agent Prompt 设计

### 7.1 Analyst Prompt 构建逻辑

```typescript
function buildAnalystPrompt(
  problem: string,
  judgeFeedback: JudgeOutput["feedback"] | null,
  round: number
): string {
  let prompt = `## 待分析问题\n${problem}\n\n## 当前轮次\n第 ${round} 轮\n`;

  if (judgeFeedback) {
    prompt += `
## 上一轮 Judge 驳回反馈（你必须正面回应）
- 驳回原因：${judgeFeedback.reason}
- 最大问题：${judgeFeedback.biggestIssue}
- 必须修正的点：
${judgeFeedback.requiredCorrections.map((c, i) => `  ${i + 1}. ${c}`).join("\n")}

请基于以上反馈修正你的分析，不要简单重复上一轮结论。
`;
  }

  prompt += `
## 你的任务
请按照你的职责进行假设驱动分析，使用工具搜集证据，输出结构化 JSON 结果。
`;

  return prompt;
}
```

### 7.2 Challenger Prompt 构建逻辑

```typescript
function buildChallengerPrompt(
  problem: string,
  analystOutput: AnalystOutput
): string {
  return `
## 原始问题
${problem}

## Analyst 的分析结果
${JSON.stringify(analystOutput, null, 2)}

## 你的任务
请对以上分析结果进行全方位质疑，使用工具寻找反证（如有必要），输出结构化 JSON 结果。
`;
}
```

### 7.3 Judge Prompt 构建逻辑

```typescript
function buildJudgePrompt(
  analystOutput: AnalystOutput,
  challengerOutput: ChallengerOutput,
  round: number,
  maxRounds: number
): string {
  const isLastRound = round === maxRounds;
  return `
## Analyst 分析结果
${JSON.stringify(analystOutput, null, 2)}

## Challenger 质疑结果
${JSON.stringify(challengerOutput, null, 2)}

## 当前状态
第 ${round} 轮 / 最大 ${maxRounds} 轮
${isLastRound ? "\n⚠️ 这是最后一轮。即使你认为结论不够完善，也请做出最终裁决（PASS 或 REJECT），并输出当前阶段性最佳结论。" : ""}

## 你的任务
请综合双方内容做出裁决，输出结构化 JSON 结果。
`;
}
```

---

## 8. 与现有架构的关系

### 8.1 保留现有功能

- `IAgent` 接口不变
- `AgentProvider` 保留，新增 3 个 agent 的注册
- 现有的 demo/teacher/student agent 保留
- 普通模式（不带 `--analyze`）走现有逻辑

### 8.2 新增部分

| 新增文件 | 说明 |
|---------|------|
| `src/config.ts` | 配置加载 |
| `src/orchestrator.ts` | 主循环 |
| `src/agentCaller.ts` | Agent 调用封装 |
| `src/logger.ts` | 日志与持久化 |
| `src/types.ts` | 类型定义 |
| `src/schemas.ts` | JSON Schema |
| `src/agentPool/analystAgent.ts` | Analyst agent |
| `src/agentPool/challengerAgent.ts` | Challenger agent |
| `src/agentPool/judgeAgent.ts` | Judge agent |
| `debugger.config.json` | 默认配置文件 |

### 8.3 修改部分

| 修改文件 | 变更内容 |
|---------|---------|
| `src/index.ts` | 增加命令行解析，区分普通模式和分析模式 |
| `src/agentPool/AgentProvider.ts` | 注册 3 个新 agent |
| `package.json` | 新增 `commander` 依赖，新增 `analyze` script |

---

## 9. 依赖变更

```json
{
  "dependencies": {
    "@anthropic-ai/claude-agent-sdk": "^0.2.74",
    "commander": "^13.x"
  }
}
```

---

## 10. 运行示例

### 10.1 启动分析

```bash
# 基本用法
npm run dev -- --analyze "API 在高并发下偶尔返回 500"

# 指定目标项目
npm run dev -- --analyze --target /mnt/e/myproject "登录功能偶尔失败"

# 使用更强模型 + 更多轮次
npm run dev -- --analyze --model claude-opus-4-6 --max-rounds 5 "内存泄漏"
```

### 10.2 控制台输出预期

```
========== 第 1 轮分析 ==========

[Analyst] 正在分析问题...
  [思考] 用户报告 API 在高并发下偶尔返回 500...
  [工具调用] Grep: 搜索 500 状态码相关代码...
  [工具调用] Read: 读取 error handler...

[Analyst 结果]
  主假设: 数据库连接池耗尽 (置信度: 65%)
  候选假设: 3 个
  下一步验证: 检查连接池配置和监控

[Challenger] 正在质疑分析结果...
  整体评级: moderate
  主要质疑: 2 个逻辑缺口
  替代假设: 2 个
  最快验证: 检查并发请求时的连接池 metrics

[Judge] 正在裁决...
  裁决: REJECT
  原因: 证据不足，未排除 race condition 的可能性
  修正要求: 3 项

[REJECT] 进入第 2 轮修正...

========== 第 2 轮分析 ==========
...

========== 最终结论 ==========
  状态: PASS (第 2 轮)
  结论: 数据库连接池配置过小，在并发 > 100 时耗尽
  置信度: 82%
  建议验证: 增大连接池后压测
  报告已保存: logs/analysis-2026-03-13T14-30-00/final-result.json
```

### 10.3 输出文件结构

```
logs/analysis-2026-03-13T14-30-00/
├── round-1/
│   ├── analyst.json       # AnalystOutput
│   ├── challenger.json    # ChallengerOutput
│   └── judge.json         # JudgeOutput
├── round-2/
│   ├── analyst.json
│   ├── challenger.json
│   └── judge.json
└── final-result.json      # FinalResult（包含所有轮次 + 最终结论）
```

---

## 11. 错误处理

| 场景 | 处理方式 |
|------|---------|
| Agent 未返回有效 JSON | 重试 1 次，仍失败则记录错误并跳过该轮 |
| Agent 调用超时 | 使用 AbortController 设置超时，超时后标记该轮失败 |
| 配置文件不存在 | 使用内置默认值，不报错 |
| 目标目录不存在 | 启动时检查，不存在则报错退出 |
| 所有轮次都 REJECT | 输出最后一轮的 Analyst 主假设作为阶段性结论 |

---

## 12. 实施步骤（建议顺序）

1. **安装依赖**：`commander`
2. **创建类型定义**：`types.ts`
3. **创建 JSON Schema**：`schemas.ts`
4. **创建配置模块**：`config.ts` + `debugger.config.json`
5. **创建 3 个 Agent**：`analystAgent.ts`、`challengerAgent.ts`、`judgeAgent.ts`
6. **更新 AgentProvider**：注册新 agent
7. **创建 Agent 调用封装**：`agentCaller.ts`
8. **创建日志模块**：`logger.ts`
9. **创建 Orchestrator**：`orchestrator.ts`
10. **改造入口**：`index.ts`（命令行解析 + 模式分发）
11. **端到端测试**

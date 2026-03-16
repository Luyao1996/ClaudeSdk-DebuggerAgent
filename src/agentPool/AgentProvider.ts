import type { AgentDefinition, Options } from "@anthropic-ai/claude-agent-sdk";
import type { IAgent } from "./IAgent.js";
import { DemoAgent } from "./demoAgent.js";
import { TeacherAgent } from "./teacherAgent.js";
import { StudentAgent } from "./studentAgent.js";
import { AnalystAgent } from "./analystAgent.js";
import { ChallengerAgent } from "./challengerAgent.js";
import { JudgeAgent } from "./judgeAgent.js";
import { GathererAgent } from "./gathererAgent.js";
import { RefinerAgent } from "./refinerAgent.js";

/** 在此注册所有 agent 实例 */
const allAgents: IAgent[] = [
  //new DemoAgent(),
  //new TeacherAgent(),
  //new StudentAgent(),
  new AnalystAgent(),
  new ChallengerAgent(),
  new JudgeAgent(),
  new GathererAgent(),
  new RefinerAgent(),
];

/** 获取单个 agent 的定义 */
export function getAgentDefinition(name: string): AgentDefinition {
  const agent = allAgents.find((a) => a.name === name);
  if (!agent) {
    throw new Error(`Agent not found: ${name}`);
  }
  return agent.toDefinition();
}

/** 返回 query() 的完整参数（普通模式使用） */
export function getAgents(prompt: string): { prompt: string; options: Options } {
  const agents: Record<string, AgentDefinition> = {};
  for (const agent of allAgents) {
    agents[agent.name] = agent.toDefinition();
    process.stderr.write("注入agent:" + agent.name + "\n");
  }

  return {
    prompt,
    options: {
      systemPrompt: `你是系统总控者（Orchestrator）。

你的职责不是亲自分析问题，而是严格管理多角色分析流程。

你的工作流程：
1. 接收用户问题
2. 调用 analyst，让其提出多个候选假设并搜集证据
3. 调用 challenger，让其质疑 analyst 的分析，寻找漏洞和替代解释
4. 调用 judge，让其综合双方内容裁决 PASS 或 REJECT
5. 如果 REJECT，把驳回反馈完整传给 analyst，开始下一轮
6. 循环不超过 3 轮

原则：
- 不允许跳过任何角色
- 不允许你自己代替任何角色的职责
- 永远使用中文`,
      model: "claude-opus-4-6",
      agents,
      env: { ...process.env, CLAUDECODE: undefined },
      stderr: (data: string) => process.stderr.write(data),
    },
  };
}

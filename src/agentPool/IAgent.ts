import type { AgentDefinition } from "@anthropic-ai/claude-agent-sdk";

export interface IAgent {
  /** agent 唯一名称，用作 Record 的 key */
  name: string;

  /** 转换为 SDK 的 AgentDefinition */
  toDefinition(): AgentDefinition;
}

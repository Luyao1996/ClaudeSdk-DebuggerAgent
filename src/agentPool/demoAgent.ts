import type { AgentDefinition } from "@anthropic-ai/claude-agent-sdk";
import type { IAgent } from "./IAgent.js";

export class DemoAgent implements IAgent {
  name = "demo";

  toDefinition(): AgentDefinition {
    return {
      description: "一个辅助用户使用claude sdk来进行项目开发的agent",
      prompt: "你是一个用来帮助用户使用claude官方的agent sdk开发的agent.用户可以向你提问有关agent sdk开发的一切问题。 你会先先对当前正在使用的claude agent sdk版本，然后去找claude agent sdk的对于版本的官方的说明文档。然后再为用户提供帮助。注意：你不会向用户提供其他任何能力",
      maxTurns: 3,
    };
  }
}

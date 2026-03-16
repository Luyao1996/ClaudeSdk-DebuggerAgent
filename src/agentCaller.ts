import { query } from "@anthropic-ai/claude-agent-sdk";
import { getAgentDefinition } from "./agentPool/AgentProvider.js";
import { getSchemaForAgent } from "./schemas.js";
import type { AgentTokenUsage, DebuggerConfig } from "./types.js";
import type { StatusBar } from "./statusBar.js";

/** callAgent 的返回值：结构化输出 + token 用量 */
export interface AgentCallResult<T> {
  output: T;
  tokenUsage: AgentTokenUsage;
}

/** 需要委派给 Gatherer 的工具列表（文件操作类） */
const DELEGATED_TOOLS = ["Read", "Grep", "Glob", "Bash"];

/**
 * 调用指定 agent 并返回结构化输出 + token 用量
 * @param agentName agent 名称（analyst / challenger / judge / refiner）
 * @param prompt 传给 agent 的动态上下文
 * @param config 全局配置
 * @param statusBar 状态栏实例（可选）
 * @param schemaName schema 名称，默认与 agentName 相同（refiner 使用 refiner-ask / refiner-enhance）
 * @returns 结构化 JSON 输出和 token 用量
 */
export async function callAgent<T>(
  agentName: string,
  prompt: string,
  config: DebuggerConfig,
  statusBar?: StatusBar,
  schemaName?: string,
): Promise<AgentCallResult<T>> {
  const agentDef = getAgentDefinition(agentName);
  const schema = getSchemaForAgent(schemaName ?? agentName);
  const startTime = Date.now();

  // 构建 query 选项
  const queryOptions: Record<string, unknown> = {
    systemPrompt: agentDef.prompt,
    model: config.model,
    cwd: config.targetDir,
    thinking: { type: "adaptive" },
    permissionMode: "bypassPermissions",
    allowDangerouslySkipPermissions: true,
    outputFormat: {
      type: "json_schema",
      schema,
    },
    env: { ...process.env, CLAUDECODE: undefined },
    stderr: (data: string) => process.stderr.write(data),
  };

  // 对需要工具的 agent（analyst / challenger / refiner），注入 Gatherer 子代理并禁用直接文件工具
  if (agentName === "analyst" || agentName === "challenger" || agentName === "refiner") {
    const gathererDef = getAgentDefinition("gatherer");
    queryOptions.agents = {
      gatherer: gathererDef,
    };
    // 禁止主 agent 直接使用文件操作工具，强制走 Gatherer
    queryOptions.disallowedTools = DELEGATED_TOOLS;
  }

  // 注入 MCP 服务器配置
  if (config.mcpServers && Object.keys(config.mcpServers).length > 0) {
    const mcpServers: Record<string, { type?: "stdio"; command: string; args?: string[]; env?: Record<string, string> }> = {};
    for (const [name, entry] of Object.entries(config.mcpServers)) {
      mcpServers[name] = {
        type: "stdio",
        command: entry.command,
        args: entry.args,
        env: entry.env,
      };
    }
    queryOptions.mcpServers = mcpServers;
  }

  const conversation = query({
    prompt,
    options: queryOptions as Parameters<typeof query>[0]["options"],
  });

  let resultJson: T | null = null;
  let tokenUsage: AgentTokenUsage = {
    agentName,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadInputTokens: 0,
    cacheCreationInputTokens: 0,
    costUSD: 0,
    durationMs: 0,
  };

  for await (const message of conversation) {
    switch (message.type) {
      case "assistant": {
        // 提取每条 assistant 消息的 token 用量，实时更新状态栏
        const msgUsage = (message.message as { usage?: { input_tokens: number; output_tokens: number } }).usage;
        if (msgUsage && statusBar) {
          statusBar.addLiveUsage(msgUsage.input_tokens, msgUsage.output_tokens);
        }

        for (const block of message.message.content) {
          if ("thinking" in block && block.type === "thinking") {
            const thinking = (block as { thinking: string }).thinking;
            const preview = thinking.length > 300 ? thinking.substring(0, 300) + "..." : thinking;
            console.log(`  [${agentName} 思考] ${preview}`);
          } else if (block.type === "text") {
            process.stdout.write(block.text);
          } else if (block.type === "tool_use") {
            statusBar?.addToolCall();
            console.log(`  [${agentName} 工具调用] ${block.name}: ${JSON.stringify(block.input).substring(0, 200)}`);
          }
        }
        break;
      }

      case "result": {
        const durationMs = Date.now() - startTime;

        if (message.subtype === "success") {
          // 提取结构化输出
          if (message.structured_output) {
            resultJson = message.structured_output as T;
          } else if (message.result) {
            try {
              resultJson = JSON.parse(message.result) as T;
            } catch {
              console.error(`  [${agentName}] 无法解析结构化输出`);
            }
          }

          // 提取 token 用量
          tokenUsage = {
            agentName,
            inputTokens: message.usage.input_tokens,
            outputTokens: message.usage.output_tokens,
            cacheReadInputTokens: message.usage.cache_read_input_tokens ?? 0,
            cacheCreationInputTokens: message.usage.cache_creation_input_tokens ?? 0,
            costUSD: message.total_cost_usd,
            durationMs,
          };
        } else {
          console.error(`  [${agentName} 错误]`, message.errors);

          // 即使出错也提取 token 用量
          tokenUsage = {
            agentName,
            inputTokens: message.usage.input_tokens,
            outputTokens: message.usage.output_tokens,
            cacheReadInputTokens: message.usage.cache_read_input_tokens ?? 0,
            cacheCreationInputTokens: message.usage.cache_creation_input_tokens ?? 0,
            costUSD: message.total_cost_usd,
            durationMs,
          };
        }
        break;
      }
    }
  }

  if (!resultJson) {
    throw new Error(`Agent "${agentName}" 未返回有效的结构化输出`);
  }

  return { output: resultJson, tokenUsage };
}

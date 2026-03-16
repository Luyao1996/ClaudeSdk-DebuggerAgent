import { Command } from "commander";
import { query } from "@anthropic-ai/claude-agent-sdk";
import { getAgents } from "./agentPool/AgentProvider.js";
import { loadConfig } from "./config.js";
import { runAnalysis } from "./orchestrator.js";

const program = new Command();

program
  .name("debugger-agent")
  .description("多角色协作 Bug 分析系统")
  .argument("[prompt...]", "提示词或问题描述")
  .option("--analyze", "启动分析模式（假设驱动 + 反证 + 裁决循环）")
  .option("--target <dir>", "目标项目路径")
  .option("--max-rounds <n>", "最大循环轮次")
  .option("--model <model>", "使用的模型")
  .option("--output <dir>", "输出目录")
  .option("--config <path>", "指定配置文件路径")
  .parse();

const opts = program.opts();
const promptParts = program.args;
const prompt = promptParts.join(" ");

if (!prompt) {
  console.error("Usage:");
  console.error("  普通模式: npm run dev -- <prompt>");
  console.error('  分析模式: npm run dev -- --analyze "问题描述"');
  console.error('  指定目标: npm run dev -- --analyze --target /path/to/project "问题描述"');
  process.exit(1);
}

async function main() {
  if (opts.analyze) {
    // 分析模式：启动 Orchestrator 多角色循环
    const config = loadConfig({
      target: opts.target,
      maxRounds: opts.maxRounds,
      model: opts.model,
      output: opts.output,
      config: opts.config,
    });
    await runAnalysis(prompt, config);
  } else {
    // 普通模式：走现有 AgentProvider 逻辑
    const conversation = query(getAgents(prompt));

    for await (const message of conversation) {
      switch (message.type) {
        case "assistant":
          for (const block of message.message.content) {
            if (block.type === "text") {
              process.stdout.write(block.text);
            }
          }
          console.log();
          break;
        case "result":
          if (message.subtype === "success") {
            console.log("\n[Done] Result:", message.result);
          } else {
            console.error("\n[Error]", message.errors);
          }
          break;
      }
    }
  }
}

main().catch(console.error);

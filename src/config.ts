import fs from "node:fs";
import path from "node:path";
import type { DebuggerConfig, LogSource } from "./types.js";

const DEFAULT_CONFIG: DebuggerConfig = {
  targetDir: process.cwd(),
  maxRounds: 3,
  model: "claude-sonnet-4-6",
  outputDir: "./logs",
  systemPrompt: "",
};

/** 从文件加载配置 */
function loadConfigFile(configPath: string): Partial<DebuggerConfig> {
  try {
    const content = fs.readFileSync(configPath, "utf-8");
    return JSON.parse(content) as Partial<DebuggerConfig>;
  } catch {
    return {};
  }
}

/** 校验并过滤 logSources，跳过格式错误的条目 */
function validateLogSources(raw: unknown): LogSource[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;

  const valid: LogSource[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null || !("type" in item) || !("name" in item)) {
      console.warn(`[配置警告] logSources 中存在无效条目，已跳过:`, JSON.stringify(item));
      continue;
    }
    valid.push(item as LogSource);
  }
  return valid.length > 0 ? valid : undefined;
}

/** 加载并合并配置：默认值 → 配置文件 → CLI 参数 */
export function loadConfig(cliOptions: {
  target?: string;
  maxRounds?: string;
  model?: string;
  output?: string;
  config?: string;
}): DebuggerConfig {
  // 确定配置文件路径
  const configPath = cliOptions.config
    ?? path.join(process.cwd(), "debugger.config.json");

  // 加载配置文件
  const fileConfig = loadConfigFile(configPath);

  // 合并：默认值 → 文件 → CLI
  const targetDir = cliOptions.target
    ?? (fileConfig.targetDir || undefined)
    ?? DEFAULT_CONFIG.targetDir;

  const config: DebuggerConfig = {
    targetDir,
    maxRounds: cliOptions.maxRounds
      ? parseInt(cliOptions.maxRounds, 10)
      : fileConfig.maxRounds ?? DEFAULT_CONFIG.maxRounds,
    model: cliOptions.model
      ?? fileConfig.model
      ?? DEFAULT_CONFIG.model,
    outputDir: cliOptions.output
      ?? (fileConfig.outputDir || undefined)
      ?? path.join(targetDir, "debuggerAgent"),
    systemPrompt: fileConfig.systemPrompt ?? DEFAULT_CONFIG.systemPrompt,
    logSources: validateLogSources(fileConfig.logSources),
    mcpServers: fileConfig.mcpServers,
  };

  // 验证 targetDir 存在
  if (!fs.existsSync(config.targetDir)) {
    console.error(`目标目录不存在: ${config.targetDir}`);
    process.exit(1);
  }

  // 确保 outputDir 存在
  if (!fs.existsSync(config.outputDir)) {
    fs.mkdirSync(config.outputDir, { recursive: true });
  }

  return config;
}

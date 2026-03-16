import type { AgentTokenUsage } from "./types.js";

export class StatusBar {
  private startTime: number;
  private currentRound = 0;
  private maxRounds: number;
  private currentAgent = "";
  private currentStep = 0; // 1=Analyst 2=Challenger 3=Judge
  private agentRunning = false;
  private agentStartTime = 0;
  private toolCallCount = 0;
  private globalModel: string;
  private currentModel = "";
  private timer: ReturnType<typeof setInterval> | null = null;

  // 已完成 agent 的累计用量（精确值，来自 result 消息）
  private completedInputTokens = 0;
  private completedOutputTokens = 0;
  private completedCacheRead = 0;
  private completedCostUSD = 0;

  // 当前 agent 执行中的实时用量（来自 assistant 消息的逐条累加）
  private liveInputTokens = 0;
  private liveOutputTokens = 0;

  constructor(maxRounds: number, model: string) {
    this.maxRounds = maxRounds;
    this.globalModel = model;
    this.currentModel = model;
    this.startTime = Date.now();
  }

  start(): void {
    const rows = process.stdout.rows || 24;
    process.stdout.write(`\x1B[1;${rows - 1}r`);
    process.stdout.write(`\x1B[H`);

    process.stdout.on("resize", () => {
      const newRows = process.stdout.rows || 24;
      process.stdout.write(`\x1B[1;${newRows - 1}r`);
      this.render();
    });

    this.timer = setInterval(() => this.render(), 500);

    const cleanup = () => this.stop();
    process.on("exit", cleanup);
    process.on("SIGINT", () => { cleanup(); process.exit(); });

    this.render();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    process.stdout.write(`\x1B[r`);
    const rows = process.stdout.rows || 24;
    process.stdout.write(`\x1B[${rows};1H\x1B[2K`);
  }

  setRound(round: number): void {
    this.currentRound = round;
  }

  /** 设置当前 agent，model 表示当前实际使用的模型组合 */
  setAgent(name: string, step: number, model: string): void {
    this.currentAgent = name;
    this.currentStep = step;
    this.currentModel = model;
    this.agentRunning = true;
    this.agentStartTime = Date.now();
    // 重置当前 agent 的实时计数
    this.liveInputTokens = 0;
    this.liveOutputTokens = 0;
  }

  agentDone(): void {
    this.agentRunning = false;
    this.render();
  }

  addToolCall(): void {
    this.toolCallCount++;
    this.render();
  }

  /** agent 执行中，每收到一条 assistant 消息时调用，实时更新 token 计数 */
  addLiveUsage(inputTokens: number, outputTokens: number): void {
    this.liveInputTokens += inputTokens;
    this.liveOutputTokens += outputTokens;
  }

  /** agent 完成后调用，用精确的 result 数据替换实时估算 */
  addTokenUsage(usage: AgentTokenUsage): void {
    this.completedInputTokens += usage.inputTokens;
    this.completedOutputTokens += usage.outputTokens;
    this.completedCacheRead += usage.cacheReadInputTokens;
    this.completedCostUSD += usage.costUSD;
    // 清零实时计数（已并入 completed）
    this.liveInputTokens = 0;
    this.liveOutputTokens = 0;
  }

  private formatTime(ms: number): string {
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  private formatTokens(n: number): string {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
    return String(n);
  }

  private shortModel(model: string): string {
    const m = model.match(/claude-(\w+)-/);
    return m ? m[1] : model;
  }

  private cacheHitRate(): string {
    const totalInput = this.completedInputTokens + this.liveInputTokens;
    if (totalInput === 0) return "0%";
    const rate = Math.round((this.completedCacheRead / totalInput) * 100);
    return `${rate}%`;
  }

  private render(): void {
    const rows = process.stdout.rows || 24;
    const cols = process.stdout.columns || 80;

    const elapsed = this.formatTime(Date.now() - this.startTime);

    const roundStr = this.currentRound > 0
      ? `R${this.currentRound}/${this.maxRounds}`
      : "---";

    let agentStr: string;
    if (this.currentAgent) {
      const status = this.agentRunning ? "..." : " OK";
      agentStr = `[${this.currentStep}/3] ${this.currentAgent}${status}`;
    } else {
      agentStr = "idle";
    }

    const agentTime = this.agentRunning
      ? ` (${this.formatTime(Date.now() - this.agentStartTime)})`
      : "";

    // Token：已完成 + 实时
    const totalIn = this.completedInputTokens + this.liveInputTokens;
    const totalOut = this.completedOutputTokens + this.liveOutputTokens;
    const tokenStr = `${this.formatTokens(totalIn)} in / ${this.formatTokens(totalOut)} out`;

    const cacheStr = `cache ${this.cacheHitRate()}`;
    const costStr = `$${this.completedCostUSD.toFixed(4)}`;
    const toolStr = `${this.toolCallCount} tools`;
    const modelStr = this.shortModel(this.currentModel);

    const content = ` ${roundStr} ${agentStr}${agentTime} | ${elapsed} | ${tokenStr} | ${cacheStr} | ${costStr} | ${toolStr} | ${modelStr} `;

    let bar: string;
    if (content.length >= cols) {
      bar = content.substring(0, cols);
    } else {
      bar = content + " ".repeat(cols - content.length);
    }

    process.stdout.write(
      `\x1B[s` +
      `\x1B[${rows};1H` +
      `\x1B[7m${bar}\x1B[0m` +
      `\x1B[u`,
    );
  }
}

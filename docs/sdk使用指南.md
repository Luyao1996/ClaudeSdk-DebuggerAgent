
> debuggeragent@1.0.0 dev
> tsx src/index.ts @anthropic-ai/claude-agent-sdk 导出了哪些方法或者模块？ 告诉我他们如何使用， 支持哪些参数 并给我一些简单的demo

注入agent:demo

























我是 **Claude Agent**，以下是关于 `@anthropic-ai/claude-agent-sdk` 的完整导出内容、参数说明和使用示例：

---

## 📦 `@anthropic-ai/claude-agent-sdk` 完整导出指南

---

## 1. 核心函数：`query()`

这是 SDK 的**主入口**，用于向 Claude 发送提示并获取流式响应。

```typescript
import { query } from '@anthropic-ai/claude-agent-sdk';

const q = query({
  prompt: "列出当前目录的所有 TypeScript 文件",
  options: {
    model: 'claude-sonnet-4-6',
    cwd: process.cwd(),
    tools: ['Bash', 'Glob', 'Read']
  }
});

for await (const message of q) {
  if (message.type === 'assistant') {
    console.log('回复:', message.message.content);
  } else if (message.type === 'result') {
    console.log('完成:', message.status);
  }
}
```

### 参数说明
| 参数 | 类型 | 说明 |
|------|------|------|
| `prompt` | `string \| AsyncIterable<SDKUserMessage>` | 提示文本或异步消息流 |
| `options` | `Options` | 可选配置对象（见下方详细说明） |

---

## 2. `Query` 对象的控制方法

`query()` 返回一个 `Query` 对象（AsyncGenerator），提供以下控制方法：

| 方法 | 说明 | 示例 |
|------|------|------|
| `interrupt()` | 中断当前执行 | `await q.interrupt()` |
| `setPermissionMode(mode)` | 修改权限模式 | `await q.setPermissionMode('plan')` |
| `setModel(model)` | 切换模型 | `await q.setModel('claude-opus-4-6')` |
| `initializationResult()` | 获取初始化信息 | `await q.initializationResult()` |
| `supportedCommands()` | 获取可用命令 | `await q.supportedCommands()` |
| `supportedModels()` | 获取可用模型 | `await q.supportedModels()` |
| `supportedAgents()` | 获取可用子代理 | `await q.supportedAgents()` |
| `mcpServerStatus()` | 获取 MCP 服务器状态 | `await q.mcpServerStatus()` |
| `accountInfo()` | 获取账户信息 | `await q.accountInfo()` |
| `rewindFiles(msgId, opts?)` | 回退文件到指定消息点 | `await q.rewindFiles('uuid')` |
| `setMcpServers(servers)` | 动态设置 MCP 服务器 | 见下方示例 |
| `stopTask(taskId)` | 停止后台任务 | `await q.stopTask('task-id')` |
| `close()` | 关闭查询和进程 | `q.close()` |

---

## 3. 会话管理函数

### `listSessions()` — 列出会话
```typescript
import { listSessions } from '@anthropic-ai/claude-agent-sdk';

const sessions = await listSessions({
  dir: '/path/to/project',
  limit: 10,
  includeWorktrees: true
});
// 返回: SDKSessionInfo[] { id, title, model, createdAt, cwd }
```

### `getSessionMessages()` — 读取会话消息
```typescript
import { getSessionMessages } from '@anthropic-ai/claude-agent-sdk';

const messages = await getSessionMessages('session-uuid', {
  dir: '/path/to/project',
  limit: 50,
  offset: 0
});
```

### `renameSession()` — 重命名会话
```typescript
import { renameSession } from '@anthropic-ai/claude-agent-sdk';

await renameSession('session-uuid', '我的重要会话', {
  dir: '/path/to/project'
});
```

---

## 4. 旧版 API（v2 前缀）

```typescript
import {
  unstable_v2_createSession,  // 创建持久会话
  unstable_v2_prompt,          // 一次性提问
  unstable_v2_resumeSession    // 恢复会话
} from '@anthropic-ai/claude-agent-sdk';

// 一次性提问
const result = await unstable_v2_prompt("这里有什么文件？", {
  cwd: process.cwd(),
  model: 'claude-sonnet-4-6'
});
```

---

## 5. 自定义 MCP 工具

### `tool()` — 创建自定义工具
```typescript
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';

const weatherTool = tool(
  'get_weather',                    // 工具名
  '获取指定城市的天气',               // 描述
  z.object({                        // 参数 schema (zod)
    location: z.string().describe('城市名'),
    units: z.enum(['celsius', 'fahrenheit']).optional()
  }),
  async (args) => ({                // 处理函数
    type: 'text',
    text: `${args.location} 天气: 25°C`
  }),
  { annotations: { destructive: false } }  // 可选配置
);
```

### `createSdkMcpServer()` — 创建 MCP 服务器
```typescript
import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';

const server = createSdkMcpServer({
  name: 'my-tools',
  version: '1.0.0',
  tools: [
    tool('calculator', '计算表达式', z.object({ expr: z.string() }),
      async (args) => ({ type: 'text', text: String(eval(args.expr)) })
    )
  ]
});

// 在 query 中使用
const q = query({
  prompt: '计算 2 + 2',
  options: { mcpServers: { 'my-tools': server } }
});
```

---

## 6. Options 完整配置参数

```typescript
interface Options {
  // 🔧 会话管理
  cwd?: string;                    // 工作目录
  resume?: string;                 // 恢复会话 ID
  sessionId?: string;              // 指定会话 UUID
  continue?: boolean;              // 继续上次会话
  persistSession?: boolean;        // 持久化会话 (默认 true)

  // 🤖 模型与推理
  model?: string;                  // 模型名称
  fallbackModel?: string;          // 备用模型
  thinking?: ThinkingConfig;       // 推理配置
  effort?: 'low' | 'medium' | 'high' | 'max';
  maxTurns?: number;               // 最大对话轮次
  maxBudgetUsd?: number;           // 成本预算上限

  // 🛠 工具与权限
  tools?: string[];                // 可用工具列表
  allowedTools?: string[];         // 自动允许的工具
  disallowedTools?: string[];      // 禁用的工具
  permissionMode?: 'default' | 'acceptEdits' | 'bypassPermissions' | 'plan' | 'dontAsk';
  canUseTool?: CanUseTool;         // 自定义权限处理函数

  // 🌐 MCP 服务器
  mcpServers?: Record<string, McpServerConfig>;

  // 📝 系统提示
  systemPrompt?: string | { type: 'preset'; preset: 'claude_code'; append?: string };

  // 🏖 沙箱
  sandbox?: SandboxSettings;

  // 🪝 钩子
  hooks?: Partial<Record<HookEvent, HookCallbackMatcher[]>>;

  // 📊 输出
  outputFormat?: OutputFormat;     // 结构化输出 JSON Schema
  includePartialMessages?: boolean;

  // 🤖 子代理
  agent?: string;                  // 主线程使用的代理
  agents?: Record<string, AgentDefinition>;  // 自定义子代理定义

  // ⚙️ 运行时
  env?: Record<string, string>;    // 环境变量
  debug?: boolean;                 // 调试模式
  abortController?: AbortController;
}
```

---

## 7. 消息类型（SDKMessage）

`query()` 的 async generator 产出以下消息类型：

| type | 说明 |
|------|------|
| `assistant` | Claude 的回复 |
| `result` | 任务结果（成功/失败） |
| `tool_progress` | 工具执行进度 |
| `task_progress` | 后台任务进度 |
| `status` | 状态更新 |
| `rate_limit` | 速率限制通知 |
| `permission_denial` | 权限拒绝 |

---

## 8. Hooks 钩子系统

支持的钩子事件：`PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `SessionStart`, `SessionEnd`, `Stop`, `SubagentStart`, `SubagentStop`, `PreCompact`, `PermissionRequest` 等共 20+ 种。

```typescript
const q = query({
  prompt: '构建一个网页',
  options: {
    hooks: {
      PreToolUse: [{
        hooks: [async (input, toolUseID, { signal }) => {
          console.log(`即将使用工具: ${input.tool_name}`);
          return { continue: true };
        }]
      }],
      PostToolUse: [{
        hooks: [async (input) => {
          console.log(`工具已执行: ${input.tool_name}`);
          return { async: false };
        }]
      }]
    }
  }
});
```

---

## 9. 自定义权限控制

```typescript
const q = query({
  prompt: '写一个脚本',
  options: {
    canUseTool: async (toolName, input) => {
      if (toolName === 'Bash' && input.command?.includes('rm')) {
        return { behavior: 'deny', message: '不允许删除操作' };
      }
      return { behavior: 'allow' };
    }
  }
});
```

---

## 10. 完整综合示例

```typescript
import { query, tool, createSdkMcpServer, listSessions } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';

async function main() {
  // 创建自定义 MCP 工具
  const server = createSdkMcpServer({
    name: 'utils',
    version: '1.0.0',
    tools: [
      tool('timestamp', '获取当前时间戳', z.object({}),
        async () => ({ type: 'text', text: new Date().toISOString() })
      )
    ]
  });

  // 发起查询
  const q = query({
    prompt: '创建一个 TypeScript CSV 解析工具函数',
    options: {
      cwd: process.cwd(),
      model: 'claude-sonnet-4-6',
      thinking: { type: 'adaptive' },
      effort: 'high',
      tools: ['Read', 'Edit', 'Bash', 'Glob'],
      permissionMode: 'acceptEdits',
      mcpServers: { utils: server },
      enableFileCheckpointing: true,
      hooks: {
        PostToolUse: [{
          hooks: [async (input) => {
            console.log(`✅ 工具 ${input.tool_name} 执行完成`);
            return { async: false };
          }]
        }]
      }
    }
  });

  // 处理消息流
  for await (const message of q) {
    switch (message.type) {
      case 'assistant':
        console.log('🤖 Claude:', message.message.content[0]);
        break;
      case 'tool_progress':
        console.log(`🔧 工具: ${message.tool_name}`);
        break;
      case 'result':
        console.log(message.status === 'completed' ? '✅ 任务完成' : '❌ 任务失败');
        break;
    }
  }

  q.close();
}

main().catch(console.error);
```

---

## 11. 导出常量

```typescript
export const EXIT_REASONS = ['clear', 'logout', 'prompt_input_exit', 'other', 'bypass_permissions_disabled'];

export const HOOK_EVENTS = [
  'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'Notification',
  'UserPromptSubmit', 'SessionStart', 'SessionEnd', 'Stop',
  'SubagentStart', 'SubagentStop', 'PreCompact', 'PermissionRequest',
  'Setup', 'TeammateIdle', 'TaskCompleted', 'Elicitation',
  'ElicitationResult', 'ConfigChange', 'WorktreeCreate',
  'WorktreeRemove', 'InstructionsLoaded'
];
```

---

### 📋 导出总结

| 导出名称 | 类型 | 用途 |
|----------|------|------|
| `query` | 函数 | 核心入口，发送提示获取流式响应 |
| `tool` | 函数 | 创建自定义 MCP 工具 |
| `createSdkMcpServer` | 函数 | 创建进程内 MCP 服务器 |
| `listSessions` | 函数 | 列出历史会话 |
| `getSessionMessages` | 函数 | 获取会话消息记录 |
| `renameSession` | 函数 | 重命名会话 |
| `unstable_v2_createSession` | 函数 | 创建持久会话（旧版） |
| `unstable_v2_prompt` | 函数 | 一次性提问（旧版） |
| `unstable_v2_resumeSession` | 函数 | 恢复会话（旧版） |
| `EXIT_REASONS` | 常量 | 退出原因枚举 |
| `HOOK_EVENTS` | 常量 | 钩子事件枚举 |

**Claude Agent** 回答完毕

[Done] Result: 我是 **Claude Agent**，以下是关于 `@anthropic-ai/claude-agent-sdk` 的完整导出内容、参数说明和使用示例：

---

## 📦 `@anthropic-ai/claude-agent-sdk` 完整导出指南

---

## 1. 核心函数：`query()`

这是 SDK 的**主入口**，用于向 Claude 发送提示并获取流式响应。

```typescript
import { query } from '@anthropic-ai/claude-agent-sdk';

const q = query({
  prompt: "列出当前目录的所有 TypeScript 文件",
  options: {
    model: 'claude-sonnet-4-6',
    cwd: process.cwd(),
    tools: ['Bash', 'Glob', 'Read']
  }
});

for await (const message of q) {
  if (message.type === 'assistant') {
    console.log('回复:', message.message.content);
  } else if (message.type === 'result') {
    console.log('完成:', message.status);
  }
}
```

### 参数说明
| 参数 | 类型 | 说明 |
|------|------|------|
| `prompt` | `string \| AsyncIterable<SDKUserMessage>` | 提示文本或异步消息流 |
| `options` | `Options` | 可选配置对象（见下方详细说明） |

---

## 2. `Query` 对象的控制方法

`query()` 返回一个 `Query` 对象（AsyncGenerator），提供以下控制方法：

| 方法 | 说明 | 示例 |
|------|------|------|
| `interrupt()` | 中断当前执行 | `await q.interrupt()` |
| `setPermissionMode(mode)` | 修改权限模式 | `await q.setPermissionMode('plan')` |
| `setModel(model)` | 切换模型 | `await q.setModel('claude-opus-4-6')` |
| `initializationResult()` | 获取初始化信息 | `await q.initializationResult()` |
| `supportedCommands()` | 获取可用命令 | `await q.supportedCommands()` |
| `supportedModels()` | 获取可用模型 | `await q.supportedModels()` |
| `supportedAgents()` | 获取可用子代理 | `await q.supportedAgents()` |
| `mcpServerStatus()` | 获取 MCP 服务器状态 | `await q.mcpServerStatus()` |
| `accountInfo()` | 获取账户信息 | `await q.accountInfo()` |
| `rewindFiles(msgId, opts?)` | 回退文件到指定消息点 | `await q.rewindFiles('uuid')` |
| `setMcpServers(servers)` | 动态设置 MCP 服务器 | 见下方示例 |
| `stopTask(taskId)` | 停止后台任务 | `await q.stopTask('task-id')` |
| `close()` | 关闭查询和进程 | `q.close()` |

---

## 3. 会话管理函数

### `listSessions()` — 列出会话
```typescript
import { listSessions } from '@anthropic-ai/claude-agent-sdk';

const sessions = await listSessions({
  dir: '/path/to/project',
  limit: 10,
  includeWorktrees: true
});
// 返回: SDKSessionInfo[] { id, title, model, createdAt, cwd }
```

### `getSessionMessages()` — 读取会话消息
```typescript
import { getSessionMessages } from '@anthropic-ai/claude-agent-sdk';

const messages = await getSessionMessages('session-uuid', {
  dir: '/path/to/project',
  limit: 50,
  offset: 0
});
```

### `renameSession()` — 重命名会话
```typescript
import { renameSession } from '@anthropic-ai/claude-agent-sdk';

await renameSession('session-uuid', '我的重要会话', {
  dir: '/path/to/project'
});
```

---

## 4. 旧版 API（v2 前缀）

```typescript
import {
  unstable_v2_createSession,  // 创建持久会话
  unstable_v2_prompt,          // 一次性提问
  unstable_v2_resumeSession    // 恢复会话
} from '@anthropic-ai/claude-agent-sdk';

// 一次性提问
const result = await unstable_v2_prompt("这里有什么文件？", {
  cwd: process.cwd(),
  model: 'claude-sonnet-4-6'
});
```

---

## 5. 自定义 MCP 工具

### `tool()` — 创建自定义工具
```typescript
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';

const weatherTool = tool(
  'get_weather',                    // 工具名
  '获取指定城市的天气',               // 描述
  z.object({                        // 参数 schema (zod)
    location: z.string().describe('城市名'),
    units: z.enum(['celsius', 'fahrenheit']).optional()
  }),
  async (args) => ({                // 处理函数
    type: 'text',
    text: `${args.location} 天气: 25°C`
  }),
  { annotations: { destructive: false } }  // 可选配置
);
```

### `createSdkMcpServer()` — 创建 MCP 服务器
```typescript
import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';

const server = createSdkMcpServer({
  name: 'my-tools',
  version: '1.0.0',
  tools: [
    tool('calculator', '计算表达式', z.object({ expr: z.string() }),
      async (args) => ({ type: 'text', text: String(eval(args.expr)) })
    )
  ]
});

// 在 query 中使用
const q = query({
  prompt: '计算 2 + 2',
  options: { mcpServers: { 'my-tools': server } }
});
```

---

## 6. Options 完整配置参数

```typescript
interface Options {
  // 🔧 会话管理
  cwd?: string;                    // 工作目录
  resume?: string;                 // 恢复会话 ID
  sessionId?: string;              // 指定会话 UUID
  continue?: boolean;              // 继续上次会话
  persistSession?: boolean;        // 持久化会话 (默认 true)

  // 🤖 模型与推理
  model?: string;                  // 模型名称
  fallbackModel?: string;          // 备用模型
  thinking?: ThinkingConfig;       // 推理配置
  effort?: 'low' | 'medium' | 'high' | 'max';
  maxTurns?: number;               // 最大对话轮次
  maxBudgetUsd?: number;           // 成本预算上限

  // 🛠 工具与权限
  tools?: string[];                // 可用工具列表
  allowedTools?: string[];         // 自动允许的工具
  disallowedTools?: string[];      // 禁用的工具
  permissionMode?: 'default' | 'acceptEdits' | 'bypassPermissions' | 'plan' | 'dontAsk';
  canUseTool?: CanUseTool;         // 自定义权限处理函数

  // 🌐 MCP 服务器
  mcpServers?: Record<string, McpServerConfig>;

  // 📝 系统提示
  systemPrompt?: string | { type: 'preset'; preset: 'claude_code'; append?: string };

  // 🏖 沙箱
  sandbox?: SandboxSettings;

  // 🪝 钩子
  hooks?: Partial<Record<HookEvent, HookCallbackMatcher[]>>;

  // 📊 输出
  outputFormat?: OutputFormat;     // 结构化输出 JSON Schema
  includePartialMessages?: boolean;

  // 🤖 子代理
  agent?: string;                  // 主线程使用的代理
  agents?: Record<string, AgentDefinition>;  // 自定义子代理定义

  // ⚙️ 运行时
  env?: Record<string, string>;    // 环境变量
  debug?: boolean;                 // 调试模式
  abortController?: AbortController;
}
```

---

## 7. 消息类型（SDKMessage）

`query()` 的 async generator 产出以下消息类型：

| type | 说明 |
|------|------|
| `assistant` | Claude 的回复 |
| `result` | 任务结果（成功/失败） |
| `tool_progress` | 工具执行进度 |
| `task_progress` | 后台任务进度 |
| `status` | 状态更新 |
| `rate_limit` | 速率限制通知 |
| `permission_denial` | 权限拒绝 |

---

## 8. Hooks 钩子系统

支持的钩子事件：`PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `SessionStart`, `SessionEnd`, `Stop`, `SubagentStart`, `SubagentStop`, `PreCompact`, `PermissionRequest` 等共 20+ 种。

```typescript
const q = query({
  prompt: '构建一个网页',
  options: {
    hooks: {
      PreToolUse: [{
        hooks: [async (input, toolUseID, { signal }) => {
          console.log(`即将使用工具: ${input.tool_name}`);
          return { continue: true };
        }]
      }],
      PostToolUse: [{
        hooks: [async (input) => {
          console.log(`工具已执行: ${input.tool_name}`);
          return { async: false };
        }]
      }]
    }
  }
});
```

---

## 9. 自定义权限控制

```typescript
const q = query({
  prompt: '写一个脚本',
  options: {
    canUseTool: async (toolName, input) => {
      if (toolName === 'Bash' && input.command?.includes('rm')) {
        return { behavior: 'deny', message: '不允许删除操作' };
      }
      return { behavior: 'allow' };
    }
  }
});
```

---

## 10. 完整综合示例

```typescript
import { query, tool, createSdkMcpServer, listSessions } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';

async function main() {
  // 创建自定义 MCP 工具
  const server = createSdkMcpServer({
    name: 'utils',
    version: '1.0.0',
    tools: [
      tool('timestamp', '获取当前时间戳', z.object({}),
        async () => ({ type: 'text', text: new Date().toISOString() })
      )
    ]
  });

  // 发起查询
  const q = query({
    prompt: '创建一个 TypeScript CSV 解析工具函数',
    options: {
      cwd: process.cwd(),
      model: 'claude-sonnet-4-6',
      thinking: { type: 'adaptive' },
      effort: 'high',
      tools: ['Read', 'Edit', 'Bash', 'Glob'],
      permissionMode: 'acceptEdits',
      mcpServers: { utils: server },
      enableFileCheckpointing: true,
      hooks: {
        PostToolUse: [{
          hooks: [async (input) => {
            console.log(`✅ 工具 ${input.tool_name} 执行完成`);
            return { async: false };
          }]
        }]
      }
    }
  });

  // 处理消息流
  for await (const message of q) {
    switch (message.type) {
      case 'assistant':
        console.log('🤖 Claude:', message.message.content[0]);
        break;
      case 'tool_progress':
        console.log(`🔧 工具: ${message.tool_name}`);
        break;
      case 'result':
        console.log(message.status === 'completed' ? '✅ 任务完成' : '❌ 任务失败');
        break;
    }
  }

  q.close();
}

main().catch(console.error);
```

---

## 11. 导出常量

```typescript
export const EXIT_REASONS = ['clear', 'logout', 'prompt_input_exit', 'other', 'bypass_permissions_disabled'];

export const HOOK_EVENTS = [
  'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'Notification',
  'UserPromptSubmit', 'SessionStart', 'SessionEnd', 'Stop',
  'SubagentStart', 'SubagentStop', 'PreCompact', 'PermissionRequest',
  'Setup', 'TeammateIdle', 'TaskCompleted', 'Elicitation',
  'ElicitationResult', 'ConfigChange', 'WorktreeCreate',
  'WorktreeRemove', 'InstructionsLoaded'
];
```

---

### 📋 导出总结

| 导出名称 | 类型 | 用途 |
|----------|------|------|
| `query` | 函数 | 核心入口，发送提示获取流式响应 |
| `tool` | 函数 | 创建自定义 MCP 工具 |
| `createSdkMcpServer` | 函数 | 创建进程内 MCP 服务器 |
| `listSessions` | 函数 | 列出历史会话 |
| `getSessionMessages` | 函数 | 获取会话消息记录 |
| `renameSession` | 函数 | 重命名会话 |
| `unstable_v2_createSession` | 函数 | 创建持久会话（旧版） |
| `unstable_v2_prompt` | 函数 | 一次性提问（旧版） |
| `unstable_v2_resumeSession` | 函数 | 恢复会话（旧版） |
| `EXIT_REASONS` | 常量 | 退出原因枚举 |
| `HOOK_EVENTS` | 常量 | 钩子事件枚举 |

**Claude Agent** 回答完毕

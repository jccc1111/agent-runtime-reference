# Agent Runtime Reference

一个可运行、零依赖、**不含任何 LLM API/密钥/模型端点**的 Agent Runtime 参考实现。它用确定性模块演示 Agent 在真实模型接入之前就应解决的系统问题：上下文预算、记忆召回、长程任务恢复、异步工具和 session 并发仲裁。

> 这不是聊天产品，也不是模型能力的模拟器。它是模型无关的编排层；生产环境仅需在边界处替换 Provider Adapter，且 Adapter 与凭证应部署在服务端密钥系统中，不应提交进仓库。

## 快速运行

前置条件：Node.js 20+。

```bash
npm test
npm run demo
```

无需 `npm install`，也无需 `.env`。`demo` 输出组装后的上下文、异步完成事件和可恢复任务简报。

## 设计概览

```mermaid
flowchart LR
  U[User message] --> Q[Session event queue]
  T[Async tool completion] --> Q
  Q --> R[Session Runtime]
  R --> C[Context manager]
  M[Memory store] --> C
  K[Task checkpoints] --> C
  C --> P[Provider adapter boundary]
  R --> N[Notification inbox]
  R --> J[Tool registry]
  J --> T
```

| 模块 | 职责 | 关键约束 |
| --- | --- | --- |
| `src/context.js` | 分层上下文、滚动摘要、token 预算 | 近期原文优先于旧历史；不能只保留摘要 |
| `src/memory.js` | 记忆写入、候选召回、重排 | 召回是候选，不等于事实；保留置信度和来源轮次 |
| `src/tasks.js` | 目标、成功标准、checkpoint、每日复盘 | 目标不可变，计划可变；恢复不能依赖模型记忆 |
| `src/tools.js` | 同步/异步工具与 durable job | 异步结果必须可查询、可重试、可通知 |
| `src/runtime.js` | session 状态机和事件队列 | busy 时不丢用户输入，不把工具结果插入生成中间 |

详细设计与题目逐项回答见 [docs/architecture.md](docs/architecture.md)。协议与状态机比较见 [docs/protocol-comparison.md](docs/protocol-comparison.md)。可复用 Prompt 和人工复核记录见 [docs/ai-prompts.md](docs/ai-prompts.md)。

## Memory：何时召回，放在哪里

### 召回时机

1. 每个新用户意图进入规划前，以当前问题和实体生成检索 query。
2. 每个任务恢复、工具失败重试或用户问“之前/上次/还记得吗”时，额外提高历史任务和决定类记忆的权重。
3. 写入只发生在经过抽取后的稳定信息：用户偏好、确认事实、决策、任务结果。闲聊、猜测和未确认信息不直接写入长期记忆。

### 放置方式

Prompt 从高到低分为：系统约束、当前任务简报、**已重排且有置信度的 memory**、历史摘要、最近原文对话。Memory 放在任务简报之后，原因是它应补充当前任务而不能重定义任务；最近原文保留在末尾，保证即时指令拥有最高的局部注意力。

每条 memory 必须携带 `kind`、`confidence`、`sourceTurn`。低置信度项目只能作为“待核实线索”，不能作为指令。生产实现还应加入权限域、TTL、删除权、PII 脱敏和跨用户硬隔离。

## 验收路径

1. 运行 `npm test`，应通过 5 个测试：200 轮后的早期稳定偏好保留、相关记忆召回、busy session 事件仲裁、异步 job、定时复盘幂等性。
2. 运行 `npm run demo`，确认输出包含 `history-summary`、`memory`、`nextEvent` 和 `task`。
3. 阅读 `src/runtime.js`：busy 状态下 `next()` 返回 `defer`，用户消息保存在 inbox；工具完成同时写入通知与队列，避免丢失或打断流式响应。
4. 阅读 [docs/decision-records.md](docs/decision-records.md)：每个核心选择都记录了替代方案、拒绝原因、可观测指标和失效条件。
5. 检查 Git history：提交按骨架、核心 Runtime、Context/Memory、Task/Tool、文档与测试分层，便于逐提交审查。

## 安全边界

- 仓库没有模型 API、access token、URL、SDK 或 `.env` 示例。
- `.gitignore` 忽略 `.env*`；CI/部署系统应从 Secret Manager 注入短期凭证。
- 真正的 Provider Adapter 应是服务端私有模块，执行前实施用户授权、工具 allowlist、参数校验、审计日志和速率限制。

## 目录

- `src/`：Runtime implementation
- `test/`：Executable behavior tests
- `docs/architecture.md`：Architecture answers and operational choices
- `docs/protocol-comparison.md`：Claude/OpenAI-compatible/OpenHands comparison
- `docs/decision-records.md`：Trade-offs, prompts, and problem-solving record
- `docs/ai-prompts.md`：Prompt templates and human review record
- `PROGRESS.md`：Cross-task implementation handoff

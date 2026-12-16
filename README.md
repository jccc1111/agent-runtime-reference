# Minimal Agent Core

一个从零实现、可在本地运行的最小 Agent Runtime。主流程没有使用 LangGraph、OpenHands、OpenClaw 或其他 Agent 框架；核心 loop、工具协议、参数校验、步骤预算与本地工具均在 `src/` 内实现。

仓库**不包含 LLM API、SDK、endpoint、token 或 `.env` 示例**。真实模型由运行者在仓库外提供一个很小的 Provider Adapter，避免凭证进入 Git 历史。

## 它实际能做什么

- 接收用户请求，驱动 `provider -> tool call -> tool result -> provider` 多步循环。
- 执行内置安全计算器和受限于 `agent-data/notes/` 的读写笔记工具。
- 对工具名、必填参数和类型校验；工具错误返回给模型而不是令整个 Agent 崩溃。
- 强制最大工具步数，阻止模型/tool 无限循环。
- 提供确定性 Demo Provider，因此没有模型密钥也能完整验收 Agent loop。

## 运行

要求 Node.js 20+，无第三方依赖。

```bash
npm test
npm run demo
npm run agent -- "write note plan: ship a reviewable minimal agent"
npm run workbench
```

预期 demo 输出：

```text
Result: 42
steps=2 toolCalls=1
```

笔记会落在被 Git 忽略的 `agent-data/notes/plan.md`，不能通过 `../` 跳出该目录。

## Visual Workbench

运行 `npm run workbench` 后，在 Chrome 打开 [http://localhost:4173](http://localhost:4173)。本地界面不是静态 mock：提交消息会请求 `/api/run`，服务端再调用同一个 `Agent`、`ToolRegistry` 和本地工具。界面展示：

- 对话中的用户请求与最终回答；
- 本轮实际步骤数与工具调用数；
- 每个工具调用的名称、参数和结果状态；
- 可直接点击的计算与写笔记示例。

此工作台默认使用无密钥的确定性 Demo Provider，因此所有评审者都能复现。真实 Provider 仍须作为仓库外的私有 Adapter 注入。

## Agent Loop

```mermaid
sequenceDiagram
  participant U as User
  participant A as Agent
  participant P as Provider Adapter
  participant T as Tool Registry
  U->>A: request
  loop maximum N steps
    A->>P: messages + tool schemas
    alt final message
      P-->>A: answer
      A-->>U: answer
    else tool calls
      P-->>A: name + validated input
      A->>T: execute tool
      T-->>A: result or structured error
      A->>P: tool result
    end
  end
```

`src/agent.js` 是 loop；`src/tools.js` 管理 schema 与调用；`src/local-tools.js` 只暴露受控能力；`src/mock-provider.js` 是确定性替身，不是伪造的模型调用。

## 接入真实模型但不泄漏 API

真实 Adapter 放在仓库外，导出一个 `complete` 函数：

```js
module.exports = {
  async complete({ messages, tools }) {
    // 在你自己的私有服务/本地文件中调用模型。
    // 返回 { type: 'message', content }，或
    // { type: 'tool_calls', calls: [{ id, name, input }] }。
  },
};
```

运行时传入外部文件路径：

```bash
npm run agent -- --provider /absolute/path/to/private-adapter.js "your request"
```

Adapter 负责供应商协议转换与凭证读取；Agent Core 只依赖上述稳定契约。不要把 Adapter、API key 或 endpoint 提交到本仓库。

## 验收

1. `npm test`：应通过 9 个测试，覆盖工具多轮闭环、工具校验错误、循环预算、表达式/路径安全、200 轮上下文压缩、Memory 召回、busy session、异步 job、定时复盘幂等性。
2. `npm run demo`：确认 Agent 自主请求 `calculator` 并在第二步消费工具结果得到 `42`。
3. `npm run agent -- "write note plan: ..."`：确认 Agent 调用 `write_note`，且产物只出现在 `agent-data/notes/`。
4. `npm run workbench`：在浏览器运行计算示例，确认右侧 trace 显示 `calculator`、表达式参数及 `ok` 状态。
5. 查看 `test/agent.test.js`：不是 mock 直接返回答案，而是验证 Agent loop 对成功、错误和无限循环的行为。
6. 查看 `git log --oneline`：提交按骨架、Runtime、Memory、Tool/Task、Agent loop、文档拆分，便于审查。

## 架构题与思考记录

- [架构设计答案：每模块选一道](docs/architecture.md)
- [决策记录与反例](docs/decision-records.md)
- [Prompt 模板与人工复核点](docs/ai-prompts.md)

## 非目标

本作业不是一个生产级模型网关或聊天 UI。持久化 event store、鉴权、队列、真实 Provider、分布式 scheduler 应部署在服务端边界；本仓库的目标是把最小 Agent 的核心控制流和安全约束做成可读、可运行、可测的代码。

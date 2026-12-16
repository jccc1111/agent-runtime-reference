# Tool Protocol and Runtime Comparison

## Claude-style tool blocks vs OpenAI-compatible function calling

先区分两件事：Claude Code 的完整运行时和内部工具编排不是一个稳定公开协议；下面的“Claude-style”指公开 Anthropic Messages tool-use 的内容块模型。GLM、豆包等产品提供的 OpenAI-compatible surface 通常采用 `tool_calls` + `role: tool` 的消息约定，但各供应商的流式字段、并行调用、strict schema 与错误返回仍可能不同，接入前必须做 contract test。

| 维度 | Claude-style content blocks | OpenAI-compatible tool calls |
| --- | --- | --- |
| 模型请求工具 | assistant content 内的 `tool_use` block，带 id/name/input | assistant message 的 `tool_calls[]`，函数参数常为 JSON string |
| 客户端回传结果 | 下一条 user message 中的 `tool_result` content block，可含文本或多段内容 | 独立 `role: tool` message，用 `tool_call_id` 关联 |
| 多模态/富结果 | block 天然可组合文本、图像、文档等内容 | 兼容层通常以文本 JSON 为主，富媒体常需供应商扩展 |
| 编排感受 | 模型输出与工具结果同属有类型的 content stream | 更接近 chat message + function-call envelope |
| 可移植性 | 对该模型族语义贴合，但适配面较窄 | SDK/供应商覆盖广，最易迁移 |

Claude-style 的优势是 typed content 可自然交错、工具结果能是丰富 block，适合多模态与复杂 agent loop；缺点是客户端状态机必须理解 block 顺序、id 关联和结果格式，跨供应商转换容易丢能力。OpenAI-compatible 的优势是行业工具链广、数据形状简单、接入成本低；缺点是“兼容”只保证表面字段，流式 delta 拼接、JSON 完整性、parallel call、tool error 和 schema enforcement 常有差异，复杂结果往往被压成字符串。

因此 Runtime 不应把任一协议泄漏到业务层。建议内部统一为：

```text
ToolRequest { callId, name, validatedInput, turnId }
ToolResult  { callId, status, content[], artifactRefs[], error? }
```

Provider adapter 负责协议翻译、JSON schema 校验、流式组装和 vendor-specific retry；Runtime 只消费统一事件。这样切换 Claude、GLM、豆包或本地模型时不改 session 状态机。公开协议背景见 [Anthropic tool use](https://docs.anthropic.com/en/docs/agents-and-tools/tool-use/overview) 与 [OpenAI function calling](https://platform.openai.com/docs/guides/function-calling)。

## OpenHands 状态机

OpenHands 类系统的优点是把 agent loop 的状态显式化：用户输入、模型 action、工具 observation、错误、终止和恢复都有可观察事件，因此适合沙箱执行、回放、评测和人工介入。代价是状态与 action 类型会随工具生态增长，状态机可能变得庞大；如果把所有业务策略写进 transition，测试组合数迅速膨胀，插件也容易与核心耦合。

更优雅的实现不是取消状态机，而是将其拆成三层：

1. **Event-sourced core**：持久化 append-only event log，状态是 event 的纯投影；事件必须有 id、causation id、session version 和 idempotency key。
2. **Reducer state machine**：只验证合法转移和计算下一状态，例如 `idle -> thinking -> waiting-tool -> idle`，不调用网络也不拼 prompt。
3. **Effect handlers / policies**：模型调用、工具执行、通知、重试、审批和预算策略由 effect handler 消费 command，再把结果作为新事件写回。

这种结构的收益是 deterministic replay、故障恢复、并发冲突检测、单元测试容易，且可为不同产品替换 policy。代价是 event schema 和存储设计更严谨，初期代码更多。`src/runtime.js` 是这一方向的最小实现：状态转换受白名单约束，外部完成事件先进 inbox/notification，真正生产化时应把 Map 替换为事务性 event store 与 queue。

参考：OpenHands 的公开文档和源码入口可从 [OpenHands documentation](https://docs.all-hands.dev/) 与 [OpenHands GitHub repository](https://github.com/All-Hands-AI/OpenHands) 查阅；其具体内部实现会演进，本仓库刻意只依赖稳定的事件驱动原则，不绑定私有状态名称。

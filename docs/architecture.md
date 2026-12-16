# Architecture Notes

本文逐项回答系统设计题。数值是设计目标，实际收益取决于模型、网络、缓存命中率和输入分布，必须以线上 tracing 验证。

## 1. Context / Performance

### 首 token：从 5-10 秒到约 2 秒

关键是减少首轮关键路径的工作，而不是粗暴截断输入。

1. **分层和预计算**：系统提示、静态知识和已确认任务摘要做版本化缓存；大附件在上传时异步 OCR、解析、分块和索引。首轮只读取摘要、命中片段和文件定位符。
2. **两阶段上下文**：先交付意图确认、短计划或阶段进度；深检索和多模态分析并行，第二阶段通过事件补充，不等待全部慢路径。
3. **上下文预算**：首包仅注入系统约束、当前任务、高分 memory 与最近原文，用 rerank 代替全量拼接。
4. **缓存与连接**：复用连接；对稳定 prompt prefix 使用模型供应商支持的 cache；对附件 hash、检索 query 和工具结果做带失效策略的缓存。
5. **诚实降级**：缓存未命中或附件未就绪时，展示正在执行的阶段，不能假称分析完成。

同时观察 TTFT p50/p95、首轮 token、缓存命中率、附件排队时间、用户取消率和任务成功率。只优化 TTFT 而降低答案质量是失败。

### 200 轮后的压缩

采用五层而非一段全文总结：固定约束、任务状态、近期原文、滚动结构化摘要、可检索长期记忆。旧原文淘汰时只抽取事实、决定和未闭环事项；每项保留来源 turn。最近原文始终保留，关键 artifact 可回读。`src/context.js` 体现预算、窗口和摘要，生产版须替换为模型 tokenizer 和事实一致性检查。

## 2. Memory

### 半个月后用户问以前问题

流程：识别历史相关意图 -> 混合检索（语义、关键词、时间、实体）-> 权限过滤 -> 按相关性/重要性/置信度/新鲜度重排 -> 去重和 token 裁剪 -> 带来源与置信度注入。回答时区分“历史记录显示”与“当前事实”，必要时询问是否沿用旧结论。

不能把“我可能下月迁移”视为永久偏好。临时信息有 TTL；与新信息冲突时降权；用户可查看、纠正和删除记忆。

### 经典框架与趋势

经典划分：working memory（当前上下文）、episodic memory（经历）、semantic memory（稳定知识）、procedural memory（工作流/技能）。工程还需区分 task state 和 external artifact，它们是可恢复状态与证据，不是模糊的“回忆”。

趋势正从“向量库 + 全量 RAG”走向有 provenance 的分层 memory：写入门控、混合检索、实体关联、时间衰减、用户控制、评测集和 lifecycle。领先系统的共同点不是无限保存，而是权限、编辑/删除、可追溯和预算控制。背景可参阅 [MemGPT](https://arxiv.org/abs/2310.08560) 与 [Generative Agents](https://arxiv.org/abs/2304.03442)。

## 3. Task

长程任务采用不可变 goal + success criteria、可变 plan、checkpoint、artifact 索引、周期 critic 与外部 verifier 的组合。前两项保证抗漂移，checkpoint 支持中断恢复，verifier 给出最可靠但有限的真值。每个行动前读取 task brief；里程碑后写 checkpoint；高风险动作或若干步后运行 goal-criterion checker；最终以 artifact/test 验收。`TaskStore.resumeBrief()` 不依赖上下文窗口。

每天 9 点复盘由持久化 scheduler 发送带 `userId:date` 的 idempotency key。worker 查询昨天的事件元数据、checkpoint 和经用户许可的摘要，生成完成项、阻塞项、待办、风险和统计，存成 artifact 后经通知中心投递。处理时区、补跑、重复投递、失败重试和静默时段；默认不回放完整私密聊天。`DailyReviewScheduler` 展示幂等语义。

## 4. Tool / Session Runtime

同步工具可在当前 turn 等待，但有 timeout/circuit breaker；超过阈值转异步 job。异步 job 立即给用户 job id 与状态，结果保存为 durable artifact。完成后通过通知中心推送、下一相关 turn 注入摘要、任务面板查看三种渠道送达。结果不能只存在内存或 websocket。

busy session 下，用户输入与工具完成都成为事件：用户消息按到达顺序进 inbox，完成事件先成为 durable notification。运行中的模型回合不被任意工具结果改写，只在 token/工具调用/回合结束等安全边界处理。因此输入不丢、结果不丢，也避免生成中途前后矛盾。生产系统需要 cancellation token、session version、幂等 event id 和 durable queue。

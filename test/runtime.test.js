const test = require('node:test');
const assert = require('node:assert/strict');
const { ContextManager } = require('../src/context');
const { MemoryStore } = require('../src/memory');
const { SessionRuntime } = require('../src/runtime');
const { TaskStore, DailyReviewScheduler } = require('../src/tasks');
const { ToolRegistry } = require('../src/tools');

test('context preserves an early stable preference through 200 turns and keeps recent dialogue', () => {
  const manager = new ContextManager({ maxTokens: 320, recentTurns: 2 });
  const messages = Array.from({ length: 200 }, (_, index) => ({
    role: index % 2 ? 'assistant' : 'user',
    content: index === 0 ? 'My preferred database is PostgreSQL.' : `Turn ${index}: discuss migration task.`,
  }));
  const result = manager.build({ system: 'Be accurate.', task: 'Plan the migration.', messages });
  const summary = result.sections.find((section) => section.name === 'history-summary');
  const recent = result.sections.find((section) => section.name === 'recent-dialogue');
  assert.ok(summary.content.includes('PostgreSQL'));
  assert.ok(recent.content.includes('Turn 199'));
  assert.ok(result.estimatedTokens <= 320);
});

test('memory retrieval prefers semantically relevant high-confidence facts', () => {
  const store = new MemoryStore();
  store.remember({ text: 'User prefers PostgreSQL for production services.', tags: ['database', 'postgres'], importance: 0.9, confidence: 0.95 });
  store.remember({ text: 'User likes hiking in autumn.', tags: ['hobby'], importance: 0.4, confidence: 0.8 });
  const result = store.retrieve('Which database should we use for the production service?');
  assert.equal(result[0].text, 'User prefers PostgreSQL for production services.');
});

test('busy sessions retain user messages and async completions without interrupting a turn', () => {
  const runtime = new SessionRuntime();
  const session = runtime.createSession('user-1');
  runtime.enqueue(session.id, { type: 'user-message', content: 'start research' });
  assert.equal(runtime.next(session.id).action, 'respond');
  runtime.enqueue(session.id, { type: 'user-message', content: 'also compare cost' });
  runtime.enqueue(session.id, { type: 'tool-completed', jobId: 'job_1', result: 'report ready' });
  assert.equal(runtime.next(session.id).action, 'defer');
  runtime.finishTurn(session.id);
  assert.equal(runtime.next(session.id).action, 'notify');
  assert.equal(runtime.next(session.id).action, 'respond');
});

test('async tool completion becomes an explicit durable event', () => {
  const tools = new ToolRegistry();
  tools.register('research', { mode: 'async', execute: () => undefined });
  const started = tools.invoke('research', { topic: 'runtime' }, 'session-1');
  assert.equal(started.mode, 'async');
  const done = tools.complete(started.job.id, { url: 'artifact://report' });
  assert.equal(done.status, 'completed');
  assert.equal(done.result.url, 'artifact://report');
});

test('task checkpoints restore goals and daily review is idempotent', () => {
  const tasks = new TaskStore();
  const task = tasks.create({ goal: 'Ship a runtime', successCriteria: ['tests pass'], plan: ['write modules'] });
  tasks.checkpoint(task.id, { completed: ['runtime created'], nextStep: 'write tests', risks: ['context drift'] });
  assert.equal(tasks.resumeBrief(task.id).nextStep, 'write tests');

  const scheduler = new DailyReviewScheduler({ taskStore: tasks });
  const events = [{ type: 'assistant-message', at: '2026-12-15T09:00:00.000Z' }, { type: 'tool-started', at: '2026-12-15T09:01:00.000Z' }];
  assert.equal(scheduler.run({ userId: 'u1', date: '2026-12-15', events }).status, 'completed');
  assert.equal(scheduler.run({ userId: 'u1', date: '2026-12-15', events }).status, 'already-completed');
});

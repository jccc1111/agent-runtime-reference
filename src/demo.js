const { ContextManager } = require('./context');
const { MemoryStore } = require('./memory');
const { SessionRuntime } = require('./runtime');
const { ToolRegistry } = require('./tools');
const { TaskStore } = require('./tasks');

const memory = new MemoryStore();
memory.remember({ text: 'User prefers concise architecture reviews.', kind: 'preference', importance: 0.9, confidence: 0.9, tags: ['review', 'preference'] });
const runtime = new SessionRuntime();
const session = runtime.createSession('demo-user');
const tasks = new TaskStore();
const task = tasks.create({ goal: 'Prepare an architecture review', successCriteria: ['recommendations are traceable'], plan: ['collect facts', 'write review'] });
tasks.checkpoint(task.id, { completed: ['collected requirements'], nextStep: 'write review', risks: ['stale memory'] });

const tools = new ToolRegistry();
tools.register('deep-research', { mode: 'async', execute: () => undefined });
const job = tools.invoke('deep-research', { topic: 'agent runtimes' }, session.id).job;

runtime.enqueue(session.id, { type: 'user-message', content: 'Please review our agent runtime design.' });
const turn = runtime.next(session.id);
const prompt = new ContextManager({ maxTokens: 500 }).build({
  system: 'You are an architecture assistant. Cite uncertainty.',
  task: JSON.stringify(tasks.resumeBrief(task.id)),
  messages: [{ role: 'user', content: turn.event.content }],
  memories: memory.retrieve(turn.event.content),
});
runtime.finishTurn(session.id);
const completed = tools.complete(job.id, { artifact: 'report-ready' });
runtime.enqueue(session.id, { type: 'tool-completed', jobId: completed.id, result: completed.result });

console.log(JSON.stringify({ prompt, nextEvent: runtime.next(session.id), task: tasks.resumeBrief(task.id) }, null, 2));

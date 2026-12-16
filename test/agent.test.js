const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { Agent } = require('../src/agent');
const { DemoProvider } = require('../src/mock-provider');
const { ToolRegistry } = require('../src/tools');
const { calculate, registerLocalTools } = require('../src/local-tools');

function testTools() {
  const tools = new ToolRegistry();
  tools.register('echo', {
    description: 'Echo text.',
    inputSchema: { type: 'object', required: ['text'], properties: { text: { type: 'string' } } },
    execute: ({ text }) => ({ text }),
  });
  return tools;
}

test('agent completes a multi-step tool call loop', async () => {
  const registry = new ToolRegistry();
  registerLocalTools(registry, { notesDir: await fs.mkdtemp(path.join(os.tmpdir(), 'agent-notes-')) });
  const result = await new Agent({ provider: new DemoProvider(), tools: registry }).run('calculate (19 + 2) * 2');
  assert.equal(result.status, 'completed');
  assert.equal(result.answer, 'Result: 42');
  assert.equal(result.trace[0].name, 'calculator');
  assert.equal(result.steps, 2);
});

test('agent returns a tool error to provider instead of crashing the loop', async () => {
  const provider = {
    calls: 0,
    async complete() {
      this.calls += 1;
      return this.calls === 1
        ? { type: 'tool_calls', calls: [{ name: 'echo', input: {} }] }
        : { type: 'message', content: 'I received the tool validation failure.' };
    },
  };
  const result = await new Agent({ provider, tools: testTools() }).run('cause a validation error');
  assert.equal(result.answer, 'I received the tool validation failure.');
  assert.equal(result.trace[0].status, 'error');
  assert.match(result.trace[0].error, /missing required field/);
});

test('agent stops when provider exceeds tool-step budget', async () => {
  const provider = { async complete() { return { type: 'tool_calls', calls: [{ name: 'echo', input: { text: 'again' } }] }; } };
  const result = await new Agent({ provider, tools: testTools(), maxSteps: 2 }).run('loop');
  assert.equal(result.status, 'stopped');
  assert.equal(result.trace.length, 2);
});

test('calculator rejects code-like input and notes reject traversal', async () => {
  assert.throws(() => calculate('1 + process.exit()'), /unsupported characters/);
  const registry = new ToolRegistry();
  registerLocalTools(registry, { notesDir: await fs.mkdtemp(path.join(os.tmpdir(), 'agent-notes-')) });
  await assert.rejects(registry.call('write_note', { name: '../escape', content: 'x' }), /invalid note name/);
});

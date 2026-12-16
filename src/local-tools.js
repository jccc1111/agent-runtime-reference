const fs = require('node:fs/promises');
const path = require('node:path');
const { assert } = require('./core');

function calculate(expression) {
  const tokens = expression.match(/\d+(?:\.\d+)?|[()+\-*/]/g);
  assert(tokens && tokens.join('') === expression.replace(/\s+/g, ''), 'calculator: expression contains unsupported characters');
  const output = [];
  const operators = [];
  const precedence = { '+': 1, '-': 1, '*': 2, '/': 2 };
  for (const token of tokens) {
    if (/^\d/.test(token)) output.push(Number(token));
    else if (token in precedence) {
      while (operators.length && precedence[operators.at(-1)] >= precedence[token]) output.push(operators.pop());
      operators.push(token);
    } else if (token === '(') operators.push(token);
    else {
      while (operators.length && operators.at(-1) !== '(') output.push(operators.pop());
      assert(operators.pop() === '(', 'calculator: mismatched parentheses');
    }
  }
  while (operators.length) {
    const operator = operators.pop();
    assert(operator !== '(', 'calculator: mismatched parentheses');
    output.push(operator);
  }
  const stack = [];
  for (const token of output) {
    if (typeof token === 'number') stack.push(token);
    else {
      const right = stack.pop(); const left = stack.pop();
      assert(Number.isFinite(left) && Number.isFinite(right), 'calculator: invalid expression');
      assert(!(token === '/' && right === 0), 'calculator: division by zero');
      stack.push({ '+': left + right, '-': left - right, '*': left * right, '/': left / right }[token]);
    }
  }
  assert(stack.length === 1, 'calculator: invalid expression');
  return { expression, value: stack[0] };
}

function safeName(name) {
  assert(/^[a-zA-Z0-9_-]{1,64}$/.test(name), 'notes: invalid note name');
  return `${name}.md`;
}

function registerLocalTools(registry, { notesDir }) {
  registry.register('calculator', {
    description: 'Evaluate a basic arithmetic expression using +, -, *, / and parentheses.',
    inputSchema: { type: 'object', required: ['expression'], properties: { expression: { type: 'string' } } },
    execute: ({ expression }) => calculate(expression),
  });
  registry.register('write_note', {
    description: 'Write a UTF-8 markdown note in the agent sandbox.',
    inputSchema: { type: 'object', required: ['name', 'content'], properties: { name: { type: 'string' }, content: { type: 'string' } } },
    execute: async ({ name, content }) => {
      const file = path.join(notesDir, safeName(name));
      await fs.mkdir(notesDir, { recursive: true });
      await fs.writeFile(file, content, 'utf8');
      return { saved: path.basename(file), bytes: Buffer.byteLength(content) };
    },
  });
  registry.register('read_note', {
    description: 'Read a markdown note from the agent sandbox.',
    inputSchema: { type: 'object', required: ['name'], properties: { name: { type: 'string' } } },
    execute: async ({ name }) => ({ name: safeName(name), content: await fs.readFile(path.join(notesDir, safeName(name)), 'utf8') }),
  });
}

module.exports = { calculate, registerLocalTools };

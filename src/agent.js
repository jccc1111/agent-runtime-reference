const { id } = require('./core');

class Agent {
  constructor({ provider, tools, systemPrompt = 'Use tools when needed. Be concise and state uncertainty.', maxSteps = 6 }) {
    if (!provider || typeof provider.complete !== 'function') throw new Error('Agent requires a provider with complete(request)');
    this.provider = provider;
    this.tools = tools;
    this.systemPrompt = systemPrompt;
    this.maxSteps = maxSteps;
  }

  async run(userInput, { history = [] } = {}) {
    const messages = [{ role: 'system', content: this.systemPrompt }, ...history, { role: 'user', content: userInput }];
    const trace = [];
    for (let step = 1; step <= this.maxSteps; step += 1) {
      const response = await this.provider.complete({ messages, tools: this.tools.describe() });
      if (response.type === 'message') {
        messages.push({ role: 'assistant', content: response.content });
        return { status: 'completed', answer: response.content, steps: step, messages, trace };
      }
      if (response.type !== 'tool_calls' || !Array.isArray(response.calls) || response.calls.length === 0) {
        throw new Error('Provider returned an invalid response shape');
      }
      messages.push({ role: 'assistant', toolCalls: response.calls });
      for (const call of response.calls) {
        const callId = call.id || id('call');
        try {
          const result = await this.tools.call(call.name, call.input);
          trace.push({ step, callId, name: call.name, input: call.input, status: 'ok' });
          messages.push({ role: 'tool', toolCallId: callId, name: call.name, content: JSON.stringify({ ok: true, result }) });
        } catch (error) {
          trace.push({ step, callId, name: call.name, input: call.input, status: 'error', error: error.message });
          messages.push({ role: 'tool', toolCallId: callId, name: call.name, content: JSON.stringify({ ok: false, error: error.message }) });
        }
      }
    }
    return { status: 'stopped', answer: 'Stopped because the tool-step budget was exhausted.', steps: this.maxSteps, messages, trace };
  }
}

module.exports = { Agent };

// Deterministic provider for local demos. It implements the same narrow contract
// as a production adapter without embedding an SDK, endpoint, or credential.
class DemoProvider {
  async complete({ messages }) {
    const user = messages.findLast((message) => message.role === 'user')?.content || '';
    const latestTool = messages.findLast((message) => message.role === 'tool');
    if (!latestTool) {
      const expression = user.match(/(?:calculate|计算)\s+([0-9+\-*/().\s]+)/i)?.[1]?.trim();
      if (expression) return { type: 'tool_calls', calls: [{ name: 'calculator', input: { expression } }] };
      const note = user.match(/(?:write|保存)\s+(?:a\s+)?note\s+([a-zA-Z0-9_-]+)\s*:\s*(.+)/i);
      if (note) return { type: 'tool_calls', calls: [{ name: 'write_note', input: { name: note[1], content: note[2] } }] };
      return { type: 'message', content: 'Demo provider supports: "calculate 21 * 2" or "write note plan: ship the agent".' };
    }
    const outcome = JSON.parse(latestTool.content);
    if (!outcome.ok) return { type: 'message', content: `Tool failed: ${outcome.error}` };
    if (latestTool.name === 'calculator') return { type: 'message', content: `Result: ${outcome.result.value}` };
    if (latestTool.name === 'write_note') return { type: 'message', content: `Saved ${outcome.result.saved} (${outcome.result.bytes} bytes).` };
    return { type: 'message', content: 'Tool completed.' };
  }
}

module.exports = { DemoProvider };

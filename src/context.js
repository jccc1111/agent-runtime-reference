const { estimateTokens } = require('./core');

function compactMessages(messages, prior = {}) {
  const facts = [...(prior.facts || [])];
  const keyFacts = [...(prior.keyFacts || [])];
  const decisions = [...(prior.decisions || [])];
  const openLoops = [...(prior.openLoops || [])];
  for (const message of messages) {
    const text = message.content.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    if (message.role === 'user') facts.push(`User said: ${text.slice(0, 180)}`);
    if (/prefer|preference|偏好|喜欢|习惯/.test(text.toLowerCase())) keyFacts.push(text.slice(0, 180));
    if (/decide|use |选择|决定|采用/.test(text.toLowerCase())) decisions.push(text.slice(0, 180));
    if (/todo|next|later|待|下一步|未完成/.test(text.toLowerCase())) openLoops.push(text.slice(0, 180));
  }
  return {
    facts: [...new Set(facts)].slice(-8),
    // Stable preferences survive rolling compression instead of being displaced by chat volume.
    keyFacts: [...new Set(keyFacts)].slice(-12),
    decisions: [...new Set(decisions)].slice(-6),
    openLoops: [...new Set(openLoops)].slice(-6),
    compressedTurns: (prior.compressedTurns || 0) + messages.length,
  };
}

function renderSummary(summary) {
  const groups = [
    ['Key facts', summary.keyFacts || []], ['Facts', summary.facts], ['Decisions', summary.decisions], ['Open loops', summary.openLoops],
  ].filter(([, values]) => values.length);
  return groups.map(([name, values]) => `${name}: ${values.join(' | ')}`).join('\n');
}

class ContextManager {
  constructor({ maxTokens = 900, recentTurns = 8 } = {}) {
    this.maxTokens = maxTokens;
    this.recentTurns = recentTurns;
    this.summary = { facts: [], keyFacts: [], decisions: [], openLoops: [], compressedTurns: 0 };
  }

  build({ system = '', task = '', messages = [], memories = [] }) {
    const recent = messages.slice(-this.recentTurns);
    const earlier = messages.slice(0, -this.recentTurns);
    if (earlier.length) this.summary = compactMessages(earlier, this.summary);

    const sections = [
      { name: 'system', content: system, priority: 5 },
      { name: 'task', content: task, priority: 5 },
      { name: 'memory', content: memories.map((m) => `- [${m.kind}, confidence ${m.confidence}] ${m.text}`).join('\n'), priority: 4 },
      { name: 'history-summary', content: renderSummary(this.summary), priority: 3 },
      { name: 'recent-dialogue', content: recent.map((m) => `${m.role}: ${m.content}`).join('\n'), priority: 5 },
    ].filter((section) => section.content);

    let budget = this.maxTokens;
    const selected = [];
    for (const section of sections.sort((a, b) => b.priority - a.priority)) {
      const tokens = estimateTokens(section.content);
      if (tokens <= budget) {
        selected.push(section);
        budget -= tokens;
      } else if (section.name === 'recent-dialogue' && budget > 40) {
        selected.push({ ...section, content: section.content.slice(-budget * 3) });
        budget = 0;
      }
    }
    return { sections: selected, estimatedTokens: this.maxTokens - budget, summary: this.summary };
  }

  toMessages(summary) {
    return renderSummary(summary) ? [{ role: 'system', content: renderSummary(summary) }] : [];
  }
}

module.exports = { ContextManager, compactMessages, renderSummary };

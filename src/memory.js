const { id, now } = require('./core');

const STOP_WORDS = new Set(['the', 'a', 'an', 'is', 'are', 'and', 'or', 'to', 'of', 'in', 'on', 'for', 'with', '我', '你', '的', '了', '是', '在', '和', '一个']);

function terms(text) {
  return new Set(String(text).toLowerCase().match(/[a-z0-9_]+|[\u4e00-\u9fff]{2,}/g)?.filter((term) => !STOP_WORDS.has(term)) || []);
}

function overlap(left, right) {
  const a = terms(left);
  const b = terms(right);
  if (!a.size || !b.size) return 0;
  let matches = 0;
  for (const term of a) if (b.has(term)) matches += 1;
  return matches / Math.sqrt(a.size * b.size);
}

class MemoryStore {
  constructor({ clock = () => new Date() } = {}) {
    this.clock = clock;
    this.items = [];
  }

  remember({ text, kind = 'fact', importance = 0.5, confidence = 0.8, sourceTurn, tags = [] }) {
    const item = {
      id: id('mem'), text, kind, importance, confidence, sourceTurn,
      tags, createdAt: now(this.clock), accessedAt: null, accessCount: 0,
    };
    this.items.push(item);
    return item;
  }

  retrieve(query, { limit = 4, minScore = 0.18 } = {}) {
    const retrieved = this.items
      .map((item) => {
        const semantic = overlap(query, `${item.text} ${item.tags.join(' ')}`);
        const accesses = Math.min(item.accessCount / 10, 1);
        const score = semantic * 0.62 + item.importance * 0.2 + item.confidence * 0.13 + accesses * 0.05;
        return { ...item, score };
      })
      .filter((item) => item.score >= minScore)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    for (const item of retrieved) {
      const stored = this.items.find((candidate) => candidate.id === item.id);
      stored.accessedAt = now(this.clock);
      stored.accessCount += 1;
    }
    return retrieved;
  }
}

module.exports = { MemoryStore, overlap };

const crypto = require('node:crypto');

function id(prefix) {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

function now(clock = () => new Date()) {
  return clock().toISOString();
}

function estimateTokens(value) {
  // Conservative approximation suitable for budget decisions before model tokenization.
  return Math.ceil(String(value).length / 3);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

module.exports = { id, now, estimateTokens, assert };

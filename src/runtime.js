const { id, now, assert } = require('./core');

const TRANSITIONS = {
  idle: new Set(['thinking', 'paused']),
  thinking: new Set(['waiting-tool', 'streaming', 'idle', 'paused', 'failed']),
  'waiting-tool': new Set(['thinking', 'idle', 'paused', 'failed']),
  streaming: new Set(['idle', 'paused', 'failed']),
  paused: new Set(['idle']),
  failed: new Set(['idle']),
};

class SessionRuntime {
  constructor({ clock = () => new Date() } = {}) {
    this.clock = clock;
    this.sessions = new Map();
  }

  createSession(userId) {
    const session = { id: id('session'), userId, state: 'idle', version: 0, events: [], inbox: [], notifications: [] };
    this.sessions.set(session.id, session);
    return session;
  }

  enqueue(sessionId, event) {
    const session = this.get(sessionId);
    const normalized = { id: id('event'), at: now(this.clock), ...event };
    if (normalized.type === 'user-message') {
      // A new user request is never dropped. It waits for a safe model boundary.
      session.inbox.push(normalized);
    } else if (normalized.type === 'tool-completed') {
      // Durable notification first; it can be injected into the next relevant turn.
      session.notifications.push(normalized);
      session.inbox.unshift(normalized);
    } else {
      session.inbox.push(normalized);
    }
    session.events.push(normalized);
    return normalized;
  }

  next(sessionId) {
    const session = this.get(sessionId);
    if (session.state !== 'idle') return { action: 'defer', reason: `session-${session.state}`, queued: session.inbox.length };
    const event = session.inbox.shift();
    if (!event) return { action: 'none' };
    if (event.type === 'tool-completed') {
      return { action: 'notify', event, message: `Background task ${event.jobId} completed.` };
    }
    if (event.type === 'user-message') {
      this.transition(session, 'thinking');
      return { action: 'respond', event, notifications: session.notifications.splice(0) };
    }
    return { action: 'ignore', event };
  }

  transition(sessionOrId, nextState) {
    const session = typeof sessionOrId === 'string' ? this.get(sessionOrId) : sessionOrId;
    assert(TRANSITIONS[session.state]?.has(nextState), `Illegal transition ${session.state} -> ${nextState}`);
    session.state = nextState;
    session.version += 1;
    return session;
  }

  finishTurn(sessionId) {
    const session = this.get(sessionId);
    if (session.state === 'thinking' || session.state === 'streaming' || session.state === 'waiting-tool') this.transition(session, 'idle');
    return session;
  }

  get(sessionId) {
    const session = this.sessions.get(sessionId);
    assert(session, `Unknown session ${sessionId}`);
    return session;
  }
}

module.exports = { SessionRuntime, TRANSITIONS };

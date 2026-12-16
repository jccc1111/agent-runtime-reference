const { id, now, assert } = require('./core');

class ToolRegistry {
  constructor({ clock = () => new Date() } = {}) {
    this.clock = clock;
    this.tools = new Map();
    this.jobs = new Map();
  }

  register(name, { mode = 'sync', execute }) {
    assert(['sync', 'async'].includes(mode), 'Tool mode must be sync or async');
    this.tools.set(name, { mode, execute });
  }

  invoke(name, input, sessionId) {
    const tool = this.tools.get(name);
    assert(tool, `Unknown tool ${name}`);
    if (tool.mode === 'sync') return { mode: 'sync', result: tool.execute(input) };
    const job = { id: id('job'), sessionId, name, input, status: 'running', createdAt: now(this.clock), result: null };
    this.jobs.set(job.id, job);
    return { mode: 'async', job };
  }

  complete(jobId, result) {
    const job = this.jobs.get(jobId);
    assert(job, `Unknown job ${jobId}`);
    assert(job.status === 'running', `Job ${jobId} is not running`);
    job.status = 'completed';
    job.result = result;
    job.completedAt = now(this.clock);
    return job;
  }
}

module.exports = { ToolRegistry };

const { id, now, assert } = require('./core');

class ToolRegistry {
  constructor({ clock = () => new Date() } = {}) {
    this.clock = clock;
    this.tools = new Map();
    this.jobs = new Map();
  }

  register(name, { mode = 'sync', execute, description = '', inputSchema = { type: 'object' } }) {
    assert(['sync', 'async'].includes(mode), 'Tool mode must be sync or async');
    assert(typeof execute === 'function', 'Tool must provide an execute function');
    this.tools.set(name, { mode, execute, description, inputSchema });
  }

  describe() {
    return [...this.tools.entries()].map(([name, tool]) => ({ name, description: tool.description, inputSchema: tool.inputSchema, mode: tool.mode }));
  }

  validate(name, input) {
    const tool = this.tools.get(name);
    assert(tool, `Unknown tool ${name}`);
    const schema = tool.inputSchema;
    assert(input && typeof input === 'object' && !Array.isArray(input), `${name}: input must be an object`);
    for (const field of schema.required || []) assert(Object.hasOwn(input, field), `${name}: missing required field '${field}'`);
    for (const [field, definition] of Object.entries(schema.properties || {})) {
      if (!Object.hasOwn(input, field)) continue;
      assert(typeof input[field] === definition.type, `${name}: '${field}' must be ${definition.type}`);
      if (definition.enum) assert(definition.enum.includes(input[field]), `${name}: '${field}' is not allowed`);
    }
    return true;
  }

  async call(name, input) {
    const tool = this.tools.get(name);
    this.validate(name, input);
    assert(tool.mode === 'sync', `${name}: async tools must be scheduled by SessionRuntime`);
    return tool.execute(input);
  }

  invoke(name, input, sessionId) {
    const tool = this.tools.get(name);
    assert(tool, `Unknown tool ${name}`);
    this.validate(name, input);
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

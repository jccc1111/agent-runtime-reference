const { id, now, assert } = require('./core');

class TaskStore {
  constructor({ clock = () => new Date() } = {}) {
    this.clock = clock;
    this.tasks = new Map();
  }

  create({ goal, successCriteria = [], plan = [] }) {
    const task = {
      id: id('task'), goal, successCriteria, plan,
      status: 'active', checkpoints: [], artifacts: [], createdAt: now(this.clock), updatedAt: now(this.clock),
    };
    this.tasks.set(task.id, task);
    return task;
  }

  checkpoint(taskId, { completed = [], nextStep, risks = [], artifacts = [] }) {
    const task = this.get(taskId);
    assert(task.status === 'active', 'Cannot checkpoint an inactive task');
    const checkpoint = { id: id('checkpoint'), completed, nextStep, risks, artifacts, at: now(this.clock) };
    task.checkpoints.push(checkpoint);
    task.artifacts.push(...artifacts);
    task.updatedAt = checkpoint.at;
    return checkpoint;
  }

  complete(taskId) {
    const task = this.get(taskId);
    task.status = 'completed';
    task.updatedAt = now(this.clock);
    return task;
  }

  resumeBrief(taskId) {
    const task = this.get(taskId);
    const latest = task.checkpoints.at(-1);
    return {
      goal: task.goal, successCriteria: task.successCriteria,
      completed: latest?.completed || [], nextStep: latest?.nextStep || task.plan[0] || 'Plan next action',
      risks: latest?.risks || [], artifacts: task.artifacts,
    };
  }

  get(taskId) {
    const task = this.tasks.get(taskId);
    assert(task, `Unknown task ${taskId}`);
    return task;
  }
}

class DailyReviewScheduler {
  constructor({ taskStore, clock = () => new Date() } = {}) {
    this.taskStore = taskStore;
    this.clock = clock;
    this.runs = new Set();
  }

  run({ userId, date, events }) {
    const key = `${userId}:${date}`;
    if (this.runs.has(key)) return { status: 'already-completed', key };
    const yesterdayEvents = events.filter((event) => event.at.startsWith(date));
    const completed = yesterdayEvents.filter((event) => event.type === 'assistant-message').length;
    const pendingTools = yesterdayEvents.filter((event) => event.type === 'tool-started').length - yesterdayEvents.filter((event) => event.type === 'tool-completed').length;
    const review = {
      key, generatedAt: now(this.clock), date,
      summary: `Reviewed ${yesterdayEvents.length} session events.`,
      completedTurns: completed, pendingTools: Math.max(0, pendingTools),
      privacy: 'Uses event metadata and approved summaries; does not replay all raw chat content.',
    };
    this.runs.add(key);
    return { status: 'completed', review };
  }
}

module.exports = { TaskStore, DailyReviewScheduler };

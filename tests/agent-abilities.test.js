// Each ability of the agent host against the app scripts and a stand-in backend.
const test = require('node:test');
const assert = require('node:assert/strict');
const { page, backend, storage, plain, day, data, task } = require('./helpers');

const registry = require('../agent/registry');
const { agentCtx } = require('./helpers');
const run = require('../agent/run');
require('../agent/abilities');

const def = (extra) => Object.assign({ name: 'x_one', page: 'tasks', access: 'read', description: 'd', handler: async () => 1 }, extra);

test('the registry lists only what is on for these settings', () => {
  registry._reset();
  registry.register(def({ name: 'sys', page: null }));
  registry.register(def({ name: 'r_tasks' }));
  registry.register(def({ name: 'w_tasks', access: 'write' }));
  registry.register(def({ name: 'r_notes', page: 'notes' }));
  const names = (s) => registry.list(s).map((d) => d.name);
  const all = { enabled: true, level: 'write', pages: {} };
  assert.deepEqual(names(all), ['sys', 'r_tasks', 'w_tasks', 'r_notes']);
  assert.deepEqual(names({ ...all, level: 'read' }), ['sys', 'r_tasks', 'r_notes']);
  assert.deepEqual(names({ ...all, pages: { tasks: false } }), ['sys', 'r_notes']);
  assert.deepEqual(names({ enabled: false, level: 'write', pages: {} }), ['sys']);
});

test('a bad ability is refused when it is registered', () => {
  registry._reset();
  assert.throws(() => registry.register(def({ name: 'Bad Name' })), /lower-case/);
  assert.throws(() => registry.register(def({ page: 'nowhere' })), /unknown page/);
  assert.throws(() => registry.register(def({ access: 'admin' })), /read or write/);
  registry.register(def());
  assert.throws(() => registry.register(def()), /Two abilities/);
});

test('input is checked in plain words', () => {
  const s = { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: '^TASK-\\d+$' }, n: { type: 'integer', minimum: 1, maximum: 5 }, tags: { type: 'array', maxItems: 2, items: { type: 'string', maxLength: 3 } }, kind: { type: 'string', enum: ['a', 'b'] } } };
  const c = (v) => registry.check(v, s);
  assert.equal(c({ id: 'TASK-1' }), null);
  assert.match(c({}), /needs "id"/);
  assert.match(c({ id: 'x' }), /not in the expected form/);
  assert.match(c({ id: 'TASK-1', n: 1.5 }), /whole number/);
  assert.match(c({ id: 'TASK-1', n: 9 }), /at most 5/);
  assert.match(c({ id: 'TASK-1', tags: ['a', 'b', 'c'] }), /too many/);
  assert.match(c({ id: 'TASK-1', tags: ['abcd'] }), /too long/);
  assert.match(c({ id: 'TASK-1', kind: 'z' }), /one of: a, b/);
  assert.match(c({ id: 'TASK-1', other: 1 }), /not an input/);
  assert.match(c('x'), /must be a object|must be an? object/);
});

test('human-only actions are named and are never abilities', () => {
  const names = registry.HUMAN_ONLY.map((h) => h.name);
  for (const n of ['delete_note', 'delete_collection', 'link_task_to_note', 'unlink_task_from_note', 'change_agent_settings', 'restore_backup', 'delete_everything']) assert.ok(names.includes(n), n);
  assert.ok(registry.HUMAN_ONLY.every((h) => h.what));
});

test('list_abilities and get_status answer against a throwaway folder', async () => {
  registry._reset();
  delete require.cache[require.resolve('../agent/abilities/system')];
  require('../agent/abilities/system');
  const { ctx, disk } = agentCtx({ settings: { level: 'read', pages: { notes: false } } });
  const l = await run.call(ctx, 'list_abilities', {});
  assert.deepEqual(l.data.abilities.map((a) => a.name), ['list_abilities', 'get_status']);
  assert.ok(l.data.humanOnly.length >= 10);
  assert.equal(l.notice, registry.NOTICE);
  const s = await run.call(ctx, 'get_status', {});
  assert.equal(s.data.level, 'read');
  assert.equal(s.data.pages.notes, false);
  assert.equal(s.data.pages.tasks, true);
  assert.match(s.data.today, /^\d{4}-\d\d-\d\d$/);
  assert.equal(s.data.lastAgentChange, null);
  assert.equal(disk.writes, 0);
});

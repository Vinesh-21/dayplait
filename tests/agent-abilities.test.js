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

/* ---------- Canvas: drawing a diagram ---------- */
const fsx = require('fs'), pathx = require('path');
const canvasCtx = (opts) => {
  registry._reset();
  for (const f of ['system', 'canvas']) { delete require.cache[require.resolve('../agent/abilities/' + f)]; require('../agent/abilities/' + f); }
  return agentCtx(opts);
};
const flow = JSON.parse(fsx.readFileSync(pathx.join(__dirname, 'fixtures', 'diagrams', '01-flow-with-decision.json'), 'utf8'));

test('diagram_create puts a marked board in Agent diagrams with arrows bound to their parts', async () => {
  const { ctx, disk } = canvasCtx();
  const r = await run.call(ctx, 'diagram_create', flow);
  assert.equal(r.isError, false, JSON.stringify(r.error));
  assert.equal(r.data.collection, 'agent-diagrams');
  assert.deepEqual(plain(r.data.problems), []);
  assert.equal(r.data.graph.parts.length, 10);
  const saved = JSON.parse(disk.file);
  const board = saved.boards.find((b) => b.id === r.data.boardId);
  assert.equal(board.name, 'Checkout flow');
  assert.equal(board.origin, 'agent');
  assert.equal(board.collection, 'agent-diagrams');
  assert.deepEqual(plain(saved.collections.map((c) => [c.id, c.name])), [['agent-diagrams', 'Agent diagrams']]);
  const ids = new Set(board.els.map((e) => e.id));
  const arrows = board.els.filter((e) => e.type === 'arrow');
  assert.equal(arrows.length, 11);
  assert.ok(arrows.every((a) => ids.has(a.b0.id) && ids.has(a.b1.id)));
  assert.equal(board.els.filter((e) => e.dk).length, 10);
  assert.equal(disk.writes, 1, 'one write for the whole drawing');
  assert.equal(JSON.parse(disk.activity[0]).ability, 'diagram_create');
});

test('a bad description changes nothing and says where the fault is', async () => {
  const { ctx, disk } = canvasCtx();
  const before = disk.file;
  const r = await run.call(ctx, 'diagram_create', { parts: [{ key: 'api', label: 'API' }], connections: [{ from: 'api', to: 'apj' }] });
  assert.equal(r.isError, true);
  assert.match(r.error.error, /nothing was drawn/);
  assert.equal(r.error.faults[0].path, 'connections[0].to');
  assert.equal(r.error.faults[0].hint, 'did you mean "api"?');
  assert.equal(disk.file, before);
  assert.equal(disk.writes, 0);
  assert.deepEqual(Object.keys(disk.backups), []);
  assert.match((await run.call(ctx, 'diagram_create', { parts: 'x' })).error.error, /must be a array|must be an? array/);
  assert.match((await run.call(ctx, 'diagram_create', {})).error.error, /needs "parts"/);
});

test('the same description twice makes two boards', async () => {
  const { ctx, disk } = canvasCtx();
  const a = await run.call(ctx, 'diagram_create', flow), b = await run.call(ctx, 'diagram_create', flow);
  assert.notEqual(a.data.boardId, b.data.boardId);
  const saved = JSON.parse(disk.file);
  assert.equal(saved.boards.length, 2);
  assert.equal(saved.collections.length, 1);
  assert.deepEqual(plain(saved.boards[0].els.map((e) => [e.dk, e.x, e.y])), plain(saved.boards[1].els.map((e) => [e.dk, e.x, e.y])));
});

test('read only refuses diagram_create and the Canvas page switch hides the Canvas abilities', async () => {
  const ro = canvasCtx({ settings: { level: 'read' } });
  const r = await run.call(ro.ctx, 'diagram_create', flow);
  assert.match(r.error.refused, /read only/);
  assert.equal(ro.disk.writes, 0);
  assert.ok((await run.call(ro.ctx, 'boards_list', {})).data);
  const off = canvasCtx({ settings: { pages: { canvas: false } } });
  assert.match((await run.call(off.ctx, 'boards_list', {})).error.refused, /canvas page is switched off/);
  assert.equal((await run.call(off.ctx, 'list_abilities', {})).data.abilities.some((a) => a.page === 'canvas'), false);
});

test('boards_list, board_check and board_render read what was drawn', async () => {
  const { ctx } = canvasCtx();
  const made = await run.call(ctx, 'diagram_create', flow);
  const id = made.data.boardId;
  const list = (await run.call(ctx, 'boards_list', {})).data;
  assert.deepEqual(plain(list.boards.map((b) => [b.id, b.origin, b.collectionName])), [[id, 'agent', 'Agent diagrams']]);
  assert.deepEqual(plain((await run.call(ctx, 'boards_list', { collection: 'nope' })).data.boards), []);
  assert.deepEqual(plain((await run.call(ctx, 'board_check', { id })).data.problems), []);
  const svg = (await run.call(ctx, 'board_render', { id })).data;
  assert.match(svg.svg, /^<svg xmlns=/);
  assert.match(svg.svg, /Logged in\?/);
  assert.equal(svg.dark, false);
  assert.doesNotMatch(svg.svg, /<(script|image|foreignObject)\b/i);
  assert.match((await run.call(ctx, 'board_check', { id: 'nope' })).error.error, /no board with the id/);
});

test('text that looks like markup is drawn as plain text, never as markup', async () => {
  const { ctx } = canvasCtx();
  const made = await run.call(ctx, 'diagram_create', JSON.parse(fsx.readFileSync(pathx.join(__dirname, 'fixtures', 'diagrams', '08-markup-text.json'), 'utf8')));
  const svg = (await run.call(ctx, 'board_render', { id: made.data.boardId })).data.svg;
  assert.doesNotMatch(svg, /<(image|script|foreignObject|a|img|iframe)\b/i);
  assert.doesNotMatch(svg, /<[^>]*\son[a-z]+\s*=\s*["']/i);
  assert.match(svg, /&lt;script&gt;/);
});

test('the Canvas is dark in a render only when the person chose dark', async () => {
  const light = canvasCtx({ data: { dark: null } });
  const id1 = (await run.call(light.ctx, 'diagram_create', flow)).data.boardId;
  assert.equal((await run.call(light.ctx, 'board_render', { id: id1 })).data.dark, false);
  const dark = canvasCtx({ data: { dark: true } });
  const id2 = (await run.call(dark.ctx, 'diagram_create', flow)).data.boardId;
  const r = (await run.call(dark.ctx, 'board_render', { id: id2 })).data;
  assert.equal(r.dark, true);
  assert.notEqual(r.svg, (await run.call(light.ctx, 'board_render', { id: id1 })).data.svg);
});

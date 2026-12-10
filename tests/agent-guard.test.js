// The agent host gate: key, level, page switches, restore points, activity record, recently deleted.
const test = require('node:test');
const assert = require('node:assert/strict');
const { page, backend, storage, plain, day, data, task } = require('./helpers');

const open = (extra) => { const p = page({ cache: storage({ 'dayplait-store-v1': JSON.stringify(data(extra)) }) }); return { WD: p.WD, d: p.WD.load() }; };

test('a deleted task is kept, its links come back with it, and its number is never reused', () => {
  const { WD, d } = open({ tasks: [task(101), task(102)], doubts: [{ id: 'q1', text: 'Why', task: 'TASK-101' }], plan: [{ id: 'p1', title: 'x', task: 'TASK-101', done: false, date: day(1) }] });
  const refs = WD.taskRefs(d, 'TASK-101');
  const entry = WD.trashItem(d, 'task', d.tasks[0], refs);
  WD.removeTask(d, 'TASK-101');
  assert.equal(d.tasks.length, 1);
  assert.equal(d.doubts[0].task, '');
  assert.equal(d.plan.length, 0);
  assert.equal(WD.nextTaskId(d), 'TASK-103');
  assert.equal(WD.restoreItem(d, entry.id), '');
  assert.deepEqual(plain(d.tasks.map((t) => t.id)).sort(), ['TASK-101', 'TASK-102']);
  assert.equal(d.doubts[0].task, 'TASK-101');
  assert.equal(d.plan[0].task, 'TASK-101');
  assert.equal(d.trash.length, 0);
});

test('restoring tells the person when a name or id was taken', () => {
  const { WD, d } = open({ boards: [{ id: 'b1', name: 'Flow', els: [], collection: 'gone' }] });
  const entry = WD.trashItem(d, 'board', { id: 'b1', name: 'Flow', els: [], collection: 'gone' }, {});
  const said = WD.restoreItem(d, entry.id);
  assert.match(said, /new one/);
  assert.match(said, /\(restored\)/);
  assert.equal(d.boards.length, 2);
  assert.notEqual(d.boards[0].id, d.boards[1].id);
  assert.equal(d.boards[1].name, 'Flow (restored)');
  assert.equal(d.boards[1].collection, '');
  assert.equal(WD.restoreItem(d, 'nope'), null);
});

test('only tasks, plan items, doubts and boards can be put in Recently deleted', () => {
  const { WD, d } = open();
  assert.throws(() => WD.trashItem(d, 'note', { id: 'n1' }, {}), /Only a task/);
  assert.throws(() => WD.trashItem(d, 'collection', { id: 'c1' }, {}), /Only a task/);
});

test('items older than 30 days are forgotten', () => {
  const { WD, d } = open();
  const old = WD.trashItem(d, 'doubt', { id: 'q1' }, {}); old.deletedAt = new Date(Date.now() - 31 * 86400000).toISOString();
  const fresh = WD.trashItem(d, 'doubt', { id: 'q2' }, {});
  assert.equal(WD.purgeTrash(d, Date.now()), 1);
  assert.deepEqual(plain(d.trash.map((t) => t.id)), [fresh.id]);
});

test('a trashed board keeps its pictures in the picture list', () => {
  const { WD, d } = open();
  const name = 'a'.repeat(64) + '.png';
  WD.trashItem(d, 'board', { id: 'b9', name: 'X', els: [{ type: 'image', asset: name }] }, {});
  assert.deepEqual(plain(WD.images.names(d)), [name]);
});

test('the Agent diagrams collection is made once and keeps its id when renamed or deleted', () => {
  const { WD, d } = open();
  const a = WD.agentCollection(d);
  assert.deepEqual(plain(a), { id: 'agent-diagrams', name: 'Agent diagrams' });
  a.name = 'My drawings';
  assert.equal(WD.agentCollection(d).name, 'My drawings');
  assert.equal(d.collections.length, 1);
  d.collections = [];
  assert.equal(WD.agentCollection(d).id, 'agent-diagrams');
  assert.equal(d.collections.length, 1);
});

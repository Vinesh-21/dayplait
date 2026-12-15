const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { page, storage, plain, day, data, task } = require('./helpers');

const open = (extra) => {
  const cache = storage({ 'dayplait-store-v1': JSON.stringify(data(extra)) });
  const p = page({ cache });
  return { ...p, d: p.WD.load() };
};
const note = (id, extra) => Object.assign({ id, title: id, tags: [], task: '', tasks: [], pinned: false, parent: '', collection: '', body: '', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }, extra);
const doubt = (id, extra) => Object.assign({ id, text: 'Why ' + id, askedTo: [], status: 'open', askedAt: '2026-01-01T00:00:00.000Z', task: '' }, extra);
const board = (id, extra) => Object.assign({ id, name: id, task: '', els: [], links: [] }, extra);

test('archiving moves an item out of its list and keeps it whole', () => {
  const { WD, d } = open({ tasks: [task(101, { title: 'Write spec' })], doubts: [doubt('q1', { answer: 'later' })] });
  assert.equal(WD.archive(d, 'task', 'TASK-101').ok, true);
  assert.equal(WD.archive(d, 'doubt', 'q1').ok, true);
  assert.equal(d.tasks.some((t) => t.id === 'TASK-101'), false);
  assert.equal(d.doubts.some((x) => x.id === 'q1'), false);
  assert.equal(d.archive.length, 2);
  assert.equal(d.archive.find((a) => a.kind === 'doubt').item.answer, 'later');
});

test('restoring puts the item back unchanged', () => {
  const { WD, d } = open({ boards: [board('b1', { name: 'Flow', els: [{ id: 'e1', type: 'rect', x: 5, y: 6, w: 10, h: 10 }] })] });
  const before = JSON.stringify(d.boards.find((b) => b.id === 'b1'));
  WD.archive(d, 'board', 'b1');
  const told = WD.unarchive(d, d.archive[0].id);
  assert.equal(told, '');
  assert.equal(JSON.stringify(d.boards.find((b) => b.id === 'b1')), before);
  assert.equal(d.archive.length, 0);
});

test('a note is archived with its sub pages and comes back with them', () => {
  const { WD, d } = open({ notes: [note('n1'), note('n2', { parent: 'n1' }), note('n3', { parent: 'n2' }), note('n4')] });
  assert.equal(WD.archive(d, 'note', 'n1').count, 3);
  assert.deepEqual(plain(d.notes.map((n) => n.id)), ['n4']);
  WD.unarchive(d, d.archive.find((a) => a.item.id === 'n1').id);
  assert.deepEqual(plain(d.notes.map((n) => n.id).sort()), ['n1', 'n2', 'n3', 'n4']);
  assert.equal(d.notes.find((n) => n.id === 'n3').parent, 'n2');
});

test('restoring a sub page whose parent is gone makes it a main page, and says so', () => {
  const { WD, d } = open({ notes: [note('n1'), note('n2', { parent: 'n1' })] });
  WD.archive(d, 'note', 'n2');
  d.notes = d.notes.filter((n) => n.id !== 'n1');
  const told = WD.unarchive(d, d.archive[0].id);
  assert.match(told, /main page/);
  assert.equal(d.notes[0].parent, '');
});

test('a note whose collection is gone goes to Unsorted', () => {
  const { WD, d } = open({ collections: [{ id: 'c1', name: 'Work' }], notes: [note('n1', { collection: 'c1' })] });
  WD.archive(d, 'note', 'n1');
  d.collections = [];
  assert.match(WD.unarchive(d, d.archive[0].id), /Unsorted/);
  assert.equal(d.notes[0].collection, '');
});

test('archiving a task does not touch what refers to it', () => {
  const { WD, d } = open({ tasks: [task(101)], doubts: [doubt('q1', { task: 'TASK-101' })], plan: [{ id: 'p1', title: 'x', task: 'TASK-101', done: false, date: day(0) }] });
  WD.archive(d, 'task', 'TASK-101');
  assert.equal(d.doubts[0].task, 'TASK-101');
  assert.equal(d.plan.find((p) => p.id === 'p1').task, 'TASK-101');
  assert.equal(WD.archivedTask(d, 'TASK-101').kind, 'task');
});

test('an archived task number is not given out again', () => {
  const { WD, d } = open({ tasks: [task(150)] });
  WD.archive(d, 'task', 'TASK-150');
  assert.ok(+WD.nextTaskId(d).replace('TASK-', '') > 150);
});

test('the Archive lists items by type and can be searched', () => {
  const { WD, d } = open({ tasks: [task(101, { title: 'Write spec' })], notes: [note('n1', { title: 'Ideas', body: 'purple elephants' })], doubts: [doubt('q1')] });
  WD.archive(d, 'task', 'TASK-101'); WD.archive(d, 'note', 'n1'); WD.archive(d, 'doubt', 'q1');
  assert.deepEqual(plain(WD.archivedItems(d).map((g) => g.kind)), ['task', 'doubt', 'note']);
  assert.equal(WD.archivedItems(d, 'ELEPHANT').length, 1);
  assert.equal(WD.archivedItems(d, 'ELEPHANT')[0].items[0].title, 'Ideas');
  assert.equal(WD.archivedItems(d, 'zzz').length, 0);
});

test('archive entries survive saving and loading, and bad ones are cleaned', () => {
  const { WD, d, cache } = open({ tasks: [task(101)] });
  WD.archive(d, 'task', 'TASK-101');
  WD.save();
  const again = page({ cache }).WD.load();
  assert.equal(again.archive.length, 1);
  const bad = open({ archive: [{ id: 'a1', kind: 'nope', item: {}, archivedAt: '2026-01-01T00:00:00.000Z' }, { id: 'a2', kind: 'task', item: { id: 'TASK-9', title: 'x' }, archivedAt: 'not a date' }, { id: 'a3', kind: 'task', item: { id: 'TASK-8', title: 'y' }, archivedAt: '2026-01-01T00:00:00.000Z', archivedBy: 'robot' }] });
  assert.deepEqual(plain(bad.d.archive.map((a) => a.id)), ['a3']);
  assert.equal(bad.d.archive[0].archivedBy, 'user');
});

test('data without an archive opens as before', () => {
  const { d } = open({});
  assert.deepEqual(plain(d.archive), []);
});

test('100 archive and restore cycles lose nothing', () => {
  const { WD, d } = open({ tasks: [task(101, { title: 'Keep me' })], notes: [note('n1', { body: 'text' }), note('n2', { parent: 'n1' })] });
  const start = JSON.stringify([d.tasks, d.notes]);
  for (let i = 0; i < 100; i++) {
    WD.archive(d, 'task', 'TASK-101'); WD.archive(d, 'note', 'n1');
    d.archive.map((a) => a.id).forEach((id) => WD.unarchive(d, id));
  }
  assert.equal(d.archive.length, 0);
  const byId = (l) => plain(l.slice().sort((a, b) => a.id.localeCompare(b.id)));
  assert.deepEqual(byId(d.tasks), byId(JSON.parse(start)[0]));
  assert.deepEqual(byId(d.notes), byId(JSON.parse(start)[1]));
});

test('every page shows the Archive in the sidebar, and the page exists', () => {
  const root = path.join(__dirname, '..');
  assert.ok(fs.existsSync(path.join(root, 'Archive.dc.html')));
  const { WD } = open({});
  assert.ok(WD.nav('Archive.dc.html', WD.theme(false)).some((n) => n.href === 'Archive.dc.html' && n.label === 'Archive'));
});

test('an archived task is named "(archived)" where it is still referred to', () => {
  const { WD, d } = open({ tasks: [task(101), task(102)] });
  WD.archive(d, 'task', 'TASK-101');
  assert.equal(WD.taskRef(d, 'TASK-101'), 'TASK-101 (archived)');
  assert.equal(WD.taskRef(d, 'TASK-102'), 'TASK-102');
  assert.equal(WD.taskRef(d, 'TASK-999'), 'TASK-999');
  assert.equal(WD.taskRef(d, ''), '');
});

test('an archived item can be deleted for good, and the entry given back for Undo', () => {
  const { WD, d } = open({ doubts: [doubt('q1')] });
  WD.archive(d, 'doubt', 'q1');
  const entry = WD.purgeArchived(d, d.archive[0].id);
  assert.equal(entry.item.id, 'q1');
  assert.equal(d.archive.length, 0);
  assert.equal(WD.purgeArchived(d, 'nope'), null);
  d.archive.push(entry);
  assert.equal(WD.unarchive(d, entry.id), '');
  assert.equal(d.doubts.length, 1);
});

test('reminders are reserved: they are listed and kept when present', () => {
  const { WD, d } = open({ archive: [{ id: 'a1', kind: 'reminder', item: { id: 'r1', title: 'Call Ravi' }, archivedAt: '2026-01-01T00:00:00.000Z' }] });
  assert.equal(d.archive.length, 1);
  const g = WD.archivedItems(d);
  assert.equal(g[0].label, 'Reminders');
  assert.equal(g[0].items[0].title, 'Call Ravi');
});

test('searching 1,000 archived items is fast', () => {
  const notes = Array.from({ length: 1000 }, (_, i) => note('n' + i, { title: 'Note ' + i, body: 'body text ' + i }));
  const { WD, d } = open({ notes });
  notes.forEach((n) => WD.archive(d, 'note', n.id));
  const t0 = Date.now();
  assert.equal(WD.archivedItems(d, 'body text 999')[0].items.length, 1);
  assert.ok(Date.now() - t0 < 1000);
});

test('an item archived by auto or an assistant is recorded and restores like any other', () => {
  const { WD, d } = open({ tasks: [task(101, { status: 'done' })] });
  WD.archive(d, 'task', 'TASK-101', 'auto');
  assert.equal(d.archive[0].archivedBy, 'auto');
  WD.unarchive(d, d.archive[0].id);
  assert.equal(d.tasks[0].status, 'done');
});

test('a collection is archived with what is in it and comes back with it', () => {
  const { WD, d } = open({ collections: [{ id: 'c1', name: 'Work' }, { id: 'c2', name: 'Home' }], notes: [note('n1', { collection: 'c1' }), note('n2', { collection: 'c1' }), note('n3', { collection: 'c2' })] });
  const r = WD.archive(d, 'noteCollection', 'c1');
  assert.equal(r.count, 3);
  assert.deepEqual(plain(d.collections.map((c) => c.id)), ['c2']);
  assert.deepEqual(plain(d.notes.map((n) => n.id)), ['n3']);
  const g = WD.archivedItems(d);
  assert.deepEqual(plain(g.map((x) => x.kind)), ['note', 'noteCollection']);
  WD.unarchive(d, d.archive.find((a) => a.kind === 'noteCollection').id);
  assert.deepEqual(plain(d.collections.map((c) => c.id).sort()), ['c1', 'c2']);
  assert.equal(d.notes.find((n) => n.id === 'n1').collection, 'c1');
  assert.equal(d.archive.length, 0);
});

test('an item archived earlier on its own is not pulled back with its collection', () => {
  const { WD, d } = open({ boardCollections: [{ id: 'c1', name: 'Sprint' }], boards: [board('b1', { collection: 'c1' }), board('b2', { collection: 'c1' })] });
  WD.archive(d, 'board', 'b1');
  WD.archive(d, 'boardCollection', 'c1');
  WD.unarchive(d, d.archive.find((a) => a.kind === 'boardCollection').id);
  assert.deepEqual(plain(d.boards.map((b) => b.id)), ['b2']);
  assert.equal(d.archive.length, 1);
  assert.equal(WD.unarchive(d, d.archive[0].id), '');
  assert.equal(d.boards.find((b) => b.id === 'b1').collection, 'c1');
});

test('restoring one item of an archived collection brings back the whole group', () => {
  const { WD, d } = open({ collections: [{ id: 'c1', name: 'Work' }], notes: [note('n1', { collection: 'c1' })] });
  WD.archive(d, 'noteCollection', 'c1');
  WD.unarchive(d, d.archive.find((a) => a.kind === 'note').id);
  assert.equal(d.collections.length, 1);
  assert.equal(d.notes[0].collection, 'c1');
});

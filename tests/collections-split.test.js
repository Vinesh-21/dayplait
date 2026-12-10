// Spec 006, story 2: Notes and Canvas collections are separate; earlier data is split once, by content.
const test = require('node:test');
const assert = require('node:assert/strict');
const { page, backend, storage, plain, data } = require('./helpers');

const KEY = 'dayplait-store-v1';
const note = (id, collection) => ({ id, title: id, tags: [], task: '', tasks: [], parent: '', collection, pinned: false, body: '', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' });
const board = (id, collection) => ({ id, name: id, task: '', collection, els: [], links: [] });
const before = () => ({
  collections: [{ id: 'cn', name: 'Notes only' }, { id: 'cb', name: 'Boards only' }, { id: 'cm', name: 'Mixed' }, { id: 'ce', name: 'Empty' }, { id: 'agent-diagrams', name: 'Agent diagrams' }],
  notes: [note('n1', 'cn'), note('n2', 'cm'), note('n3', '')],
  boards: [board('b1', 'cb'), board('b2', 'cm'), board('b3', 'agent-diagrams'), board('b4', '')],
});
const raw = (extra) => { const d = data(extra); delete d.collSplit; delete d.boardCollections; delete d.urgentBackfill; return d; };
const open = (extra) => { const p = page({ cache: storage({ [KEY]: JSON.stringify(raw(extra)) }) }); return { ...p, d: p.WD.load() }; };
const names = (list) => plain(list.map((c) => c.id)).sort();

test('collections are split by what they hold, and ids never change', () => {
  const { d } = open(before());
  assert.deepEqual(names(d.collections), ['ce', 'cm', 'cn']);
  assert.deepEqual(names(d.boardCollections), ['agent-diagrams', 'cb', 'cm']);
  assert.equal(d.collSplit, 1);
  assert.deepEqual(plain(d.notes.map((n) => [n.id, n.collection])), [['n1', 'cn'], ['n2', 'cm'], ['n3', '']]);
  assert.deepEqual(plain(d.boards.map((b) => [b.id, b.collection])), [['b1', 'cb'], ['b2', 'cm'], ['b3', 'agent-diagrams'], ['b4', '']]);
});

test('an empty collection stays on Notes; a mixed one is on both pages with the same name', () => {
  const { d } = open(before());
  assert.ok(d.collections.some((c) => c.id === 'ce'));
  assert.ok(!d.boardCollections.some((c) => c.id === 'ce'));
  assert.equal(d.collections.find((c) => c.id === 'cm').name, 'Mixed');
  assert.equal(d.boardCollections.find((c) => c.id === 'cm').name, 'Mixed');
});

test('data with no collections, and with only one kind, is split without loss', () => {
  const none = open({ notes: [note('n1', '')], boards: [board('b1', '')] }).d;
  assert.deepEqual([none.collections.length, none.boardCollections.length], [0, 0]);
  const onlyBoards = open({ collections: [{ id: 'c1', name: 'A' }], boards: [board('b1', 'c1')] }).d;
  assert.deepEqual([onlyBoards.collections.length, onlyBoards.boardCollections.length], [0, 1]);
});

test('a reference to an unknown id, or to the other page\'s collection, ends as Unsorted', () => {
  const d = open({ collections: [{ id: 'cn', name: 'N' }], notes: [note('n1', 'cn'), note('n2', 'gone')], boards: [board('b1', 'cn'), board('b2', 'nope')] }).d;
  // b1 used cn, so cn is a mixed-use collection and b1 keeps it; n2 and b2 point at nothing
  assert.equal(d.notes.find((n) => n.id === 'n2').collection, '');
  assert.equal(d.boards.find((b) => b.id === 'b2').collection, '');
  assert.equal(d.boards.find((b) => b.id === 'b1').collection, 'cn');
  const again = page({ cache: storage({ [KEY]: JSON.stringify(Object.assign(JSON.parse(JSON.stringify(d)), { boardCollections: [] })) }) }).WD.load();
  assert.equal(again.boards.find((b) => b.id === 'b1').collection, '');
});

test('splitting twice changes nothing', () => {
  const first = open(before());
  first.WD.save();
  const saved = JSON.parse(first.cache.getItem(KEY));
  const again = page({ cache: first.cache }).WD.load();
  assert.deepEqual(plain(again.collections), plain(saved.collections));
  assert.deepEqual(plain(again.boardCollections), plain(saved.boardCollections));
});

test('a backup written before the split restores to the same state as opening the live file', async () => {
  const p = page({ cache: storage() });
  const live = open(before()).d;
  await p.WD.replaceAll(raw(before()));
  const d = p.WD.load();
  assert.deepEqual(names(d.collections), names(live.collections));
  assert.deepEqual(names(d.boardCollections), names(live.boardCollections));
});

test('deleting a collection on one page leaves the same id, and its items, on the other', () => {
  const { WD, d } = open(before());
  assert.deepEqual(plain(WD.collectionUse('notes', 'cm')), { boards: 0, notes: 1 });
  assert.deepEqual(plain(WD.collectionUse('boards', 'cm')), { boards: 1, notes: 0 });
  WD.deleteCollection('boards', 'cm');
  const now = WD.load();
  assert.ok(!now.boardCollections.some((c) => c.id === 'cm'));
  assert.ok(now.collections.some((c) => c.id === 'cm'));
  assert.equal(now.notes.find((n) => n.id === 'n2').collection, 'cm');
  assert.equal(now.boards.find((b) => b.id === 'b2').collection, '');
  WD.deleteCollection('notes', 'cn');
  const after = WD.load();
  assert.equal(after.notes.find((n) => n.id === 'n1').collection, '');
  assert.equal(after.notes.length, 3);
  assert.equal(after.boards.length, 4);
});

test('the agent collection lives with the boards', () => {
  const { WD, d } = open({});
  const c = WD.agentCollection(d);
  assert.equal(c.id, 'agent-diagrams');
  assert.ok(d.boardCollections.some((x) => x.id === 'agent-diagrams'));
  assert.ok(!d.collections.some((x) => x.id === 'agent-diagrams'));
});

test('a new install is already split and has no backfill to do', () => {
  const p = page({ cache: storage() });
  const d = p.WD.load();
  assert.equal(d.collSplit, 1);
  assert.equal(d.urgentBackfill, 1);
  assert.deepEqual(plain(d.boardCollections), []);
});

test('a copy of the unsplit file is kept once before the first change, and not again', async () => {
  const file = JSON.stringify(Object.assign(raw(before()), { rev: 'r1', savedAt: 1000 }));
  const disk = backend({ file });
  const cache = storage();
  const p = page({ disk, cache });
  await p.settle();
  const copies = () => Object.keys(disk.backups).filter((n) => n.startsWith('pre-collection-split-'));
  assert.equal(copies().length, 1);
  assert.equal(disk.backups[copies()[0]], file);
  p.WD.save(); await p.settle();
  const saved = JSON.parse(disk.file);
  assert.equal(saved.collSplit, 1);
  // a second start reads the migrated file: no new copy
  const q = page({ disk, cache });
  await q.settle();
  assert.equal(copies().length, 1);
});

test('a data file that cannot be read is not written', async () => {
  const disk = backend({ file: 'not json at all' });
  const p = page({ disk, cache: storage() });
  await p.settle();
  p.WD.save(); await p.settle();
  assert.equal(disk.file, 'not json at all');
  assert.equal(Object.keys(disk.backups).filter((n) => n.startsWith('pre-collection-split-')).length, 0);
});

test('the fixture files split and backfill as the contract says', () => {
  const { splitData, urgentData } = require('./helpers');
  const strip = (d) => { delete d.collSplit; delete d.boardCollections; delete d.urgentBackfill; return d; };
  const s = page({ cache: storage({ [KEY]: JSON.stringify(strip(splitData())) }) }).WD.load();
  assert.deepEqual(names(s.boardCollections), ['agent-diagrams', 'cb', 'cm']);
  const u = page({ cache: storage({ [KEY]: JSON.stringify(strip(urgentData())) }) }).WD.load();
  assert.equal(u.tasks.filter((t) => t.title === 'Fix login').length, 2);
  assert.equal(u.tasks.filter((t) => t.unplanned).length, 3);
  assert.ok(u.plan.every((p) => p.task));
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { page, backend, storage, plain, day, data, task } = require('./helpers');

const open = (extra) => {
  const cache = storage({ 'dayplait-store-v1': JSON.stringify(data(extra)) });
  const p = page({ cache });
  return { ...p, d: p.WD.load() };
};
const item = (id, date, extra) => Object.assign({ id, title: id, task: '', done: false, date }, extra);

test('unfinished plan items are carried over and stay in history', () => {
  const { d } = open({ plan: [item('a', day(-1)), item('b', day(-1), { done: true })] });
  assert.deepEqual(plain(d.plan.filter((p) => p.date === day(-1)).map((p) => p.id)), ['a', 'b']);
  const today = d.plan.filter((p) => p.date === day(0));
  assert.equal(today.length, 1);
  assert.equal(today[0].title, 'a');
  assert.equal(today[0].carried, true);
});

test('carrying over happens once', () => {
  const first = open({ plan: [item('a', day(-3))] });
  first.WD.save();
  const again = page({ cache: first.cache }).WD.load();
  assert.equal(again.plan.length, 2);
});

test('a task already planned today is not added twice', () => {
  const { d } = open({ tasks: [task(101)], plan: [item('a', day(-1), { task: 'TASK-101' }), item('b', day(0), { task: 'TASK-101' })] });
  assert.equal(d.plan.filter((p) => p.date === day(0)).length, 1);
});

test('weekly numbers count carried work once and keep unfinished days', () => {
  const start = '2020-01-06';
  const { WD, d } = open({ plan: [
    item('a', '2020-01-06', { carriedOn: '2020-01-07' }), item('a~2020-01-07', '2020-01-07', { done: true, carried: true }),
    item('u', '2020-01-06', { unplanned: true, reason: 'Meeting', done: true }),
    item('late', '2020-01-12', { carriedOn: '2020-01-13' }),
  ] });
  const w = WD.weekStats(d, start);
  assert.equal(w.total, 3);
  assert.equal(w.done, 2);
  assert.equal(w.unplanned, 1);
  assert.equal(w.days[0].items.length, 2);
  assert.equal(w.days[0].done, 1);
});

test('changing a task status leaves past days alone', () => {
  const { WD, d } = open({ tasks: [task(101)], plan: [item('old', day(-1), { task: 'TASK-101', carriedOn: day(0) }), item('now', day(0), { task: 'TASK-101' })] });
  WD.setTaskStatus(d, d.tasks[0], 'done');
  assert.deepEqual(plain(d.plan.map((p) => p.done)), [false, true]);
});

test('deleting a task keeps its finished history and unlinks references', () => {
  const { WD, d } = open({ tasks: [task(101)], plan: [item('old', day(-1), { task: 'TASK-101', done: true }), item('now', day(0), { task: 'TASK-101' })], notes: [{ id: 'n', title: 'n', body: '', tags: [], task: 'TASK-101' }] });
  WD.removeTask(d, 'TASK-101');
  assert.equal(d.tasks.length, 0);
  assert.deepEqual(plain(d.plan.map((p) => [p.id, p.task])), [['old', '']]);
  assert.equal(d.notes[0].task, '');
});

test('task numbers are never reused', () => {
  const { WD, d } = open({ tasks: [task(101), task(102)] });
  WD.removeTask(d, 'TASK-102');
  assert.equal(WD.nextTaskId(d), 'TASK-103');
});

test('upgraded data does not reuse a number that is still mentioned', () => {
  const { WD, d } = open({ tasks: [task(101)], notes: [{ id: 'n', title: 'n', body: 'see #TASK-107', tags: [] }] });
  assert.equal(WD.nextTaskId(d), 'TASK-108');
});

test('ages count calendar days', () => {
  const { WD } = open();
  const lateYesterday = new Date();
  lateYesterday.setDate(lateYesterday.getDate() - 1);
  lateYesterday.setHours(23, 59, 0, 0);
  assert.equal(WD.ageLabel(lateYesterday.toISOString()), 'yesterday');
});

test('names are trimmed and listed once, whatever their capitals', () => {
  const { WD, d } = open({ doubts: [{ id: 'a', text: 'a', askedTo: ['Ravi'], status: 'open' }, { id: 'b', text: 'b', askedTo: [' ravi ', 'RAVI'], status: 'open' }] });
  assert.deepEqual(plain(WD.people('Priya, priya ,, Meera')), ['Priya', 'Meera']);
  const groups = WD.groupOpenByPerson(d);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].items.length, 2);
});

test('malformed data is repaired instead of crashing the app', () => {
  const { WD, d } = open({
    tasks: [null, 5, { title: 7 }, { id: 'TASK-101', status: 'nonsense', logs: [null, { text: 3 }] }, { id: 'TASK-101' }],
    plan: [{}, 'x'], doubts: [{ askedTo: 'Ravi' }], notes: [{ tags: [1, null, 'a'], body: 4 }],
    boards: [{ els: [null, 3], links: [null, ['a']] }], dayLogs: [], collections: [null],
  });
  assert.equal(d.tasks.length, 3);
  assert.equal(new Set(d.tasks.map((t) => t.id)).size, 3);
  assert.ok(d.tasks.every((t) => /^TASK-\d+$/.test(t.id) && typeof t.title === 'string' && ['todo', 'in-progress', 'blocked', 'done'].includes(t.status)));
  assert.equal(d.plan.length, 0);
  assert.deepEqual(plain(d.notes[0].tags), ['1', 'a']);
  assert.equal(d.boards[0].els.length, 0);
  assert.equal(d.boards[0].links.length, 0);
  assert.doesNotThrow(() => { WD.standup(d); WD.exportMarkdown(d); WD.groupOpenByPerson(d); });
});

test('only Dayplait backups are accepted', () => {
  const { WD } = open();
  assert.equal(WD.isBackup(data()), true);
  for (const bad of [null, [], {}, { tasks: [] }, { tasks: {}, notes: [] }, { tasks: [], notes: [], plan: 1 }]) assert.equal(WD.isBackup(bad), false);
});

test('the collapsed sidebar is remembered without touching the data', async () => {
  const disk = backend({ file: JSON.stringify(data()) });
  const cache = storage();
  await page({ disk, cache }).settle();
  const writes = disk.writes;
  const first = page({ disk, cache });
  await first.settle();
  const shell = () => first.WD.captureVals({ state: {}, setState() {}, forceUpdate() {} }, first.WD.load(), first.WD.theme(false));
  assert.equal(shell().navExpanded, true);
  assert.equal(shell().navToggleLabel, 'Collapse sidebar');
  shell().toggleNav();
  await first.settle();
  assert.equal(shell().navExpanded, false);
  assert.equal(shell().navToggleLabel, 'Expand sidebar');
  const next = page({ disk, cache });
  await next.settle();
  assert.equal(next.WD.navCollapsed(), true);
  assert.equal(disk.writes, writes);
  assert.doesNotMatch(disk.file, /dayplait-nav|collapsed/);
});

test('the Markdown export includes the day logs, oldest first', () => {
  const { WD } = open();
  const text = WD.exportMarkdown(Object.assign(data(), { dayLogs: { '2026-01-07': 'Shipped it.', '2026-01-05': 'Started.\nAsk Ravi.', '2026-01-06': '  ' } }));
  const part = text.slice(text.indexOf('## Day logs'), text.indexOf('## Tasks'));
  assert.ok(part.startsWith('## Day logs'), 'section missing');
  assert.ok(part.indexOf('Started.\nAsk Ravi.') < part.indexOf('Shipped it.'));
  assert.equal((part.match(/^### /gm) || []).length, 2);
  assert.doesNotMatch(WD.exportMarkdown(data()), /## Day logs/);
});

/* ---------- before the note editor changes anything for the first time (FR-023) ---------- */
const note = (body) => ({ id: 'n1', title: 'A note', tags: [], task: '', pinned: false, body, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' });
const firstUse = (disk) => Object.keys(disk.backups).filter((name) => name.startsWith('before-new-editor-'));

test('a copy of everything is kept once, before the note editor is first used', async () => {
  const disk = backend({ file: JSON.stringify(data({ notes: [note('# kept')] })) });
  const p = page({ disk });
  await p.settle();
  await Promise.all([p.WD.noteEditorReady(), p.WD.noteEditorReady()]);
  await p.WD.noteEditorReady();
  assert.equal(firstUse(disk).length, 1);
  const copy = JSON.parse(disk.backups[firstUse(disk)[0]]);
  assert.equal(copy.notes[0].body, '# kept');
  assert.equal(copy.noteEditor, undefined);
  await p.WD.flush();
  assert.equal(JSON.parse(disk.file).noteEditor, 1);
  const again = page({ disk, cache: p.cache });
  await again.settle();
  await again.WD.noteEditorReady();
  assert.equal(firstUse(disk).length, 1);
});

test('the copy holds the data file, even when asked for while the page is still reading it', async () => {
  const disk = backend({ file: JSON.stringify(data({ rev: 'new', savedAt: 2000, notes: [note('from the file')] })) });
  const cache = storage({ 'dayplait-store-v1': JSON.stringify(data({ rev: 'old', savedAt: 1000, notes: [note('old page copy')] })), 'dayplait-sync-v1': JSON.stringify({ base: 'old', sent: [], pending: false }) });
  const p = page({ disk, cache });
  await p.WD.noteEditorReady();
  assert.equal(JSON.parse(disk.backups[firstUse(disk)[0]]).notes[0].body, 'from the file');
  await p.WD.flush();
  assert.equal(JSON.parse(disk.file).notes[0].body, 'from the file');
});

test('if the copy cannot be made, the note editor is not ready and nothing changes', async () => {
  const disk = backend({ file: JSON.stringify(data({ notes: [note('x')] })) });
  disk.failBackups = 'The disk is full';
  const p = page({ disk });
  await p.settle();
  await assert.rejects(p.WD.noteEditorReady(), /disk is full/);
  await p.WD.flush();
  assert.equal(p.WD.load().noteEditor, undefined);
  assert.equal(disk.writes, 0);
  disk.failBackups = null;
  await p.WD.noteEditorReady();
  assert.equal(firstUse(disk).length, 1);
});

test('a data file that cannot be read keeps the note editor from being ready', async () => {
  const disk = backend({ readError: 'The folder is not available' });
  const p = page({ disk });
  await assert.rejects(p.WD.noteEditorReady());
  assert.equal(firstUse(disk).length, 0);
  assert.equal(disk.writes, 0);
});

test('in a browser only the mark is set', async () => {
  const { WD, cache } = open({ notes: [note('b')] });
  await WD.noteEditorReady();
  assert.equal(WD.load().noteEditor, 1);
  assert.equal(page({ cache }).WD.load().noteEditor, 1);
});

test('the mark survives loading, and anything else in its place is dropped', () => {
  assert.equal(open({ noteEditor: 1 }).d.noteEditor, 1);
  assert.equal('noteEditor' in open({ noteEditor: 'yes' }).d, false);
  assert.equal('noteEditor' in open({}).d, false);
});

/* ---------- search finds what a person sees (FR-025) ---------- */
const searchNotes = async (body, q) => {
  const { WD, window, d } = open({ notes: [note(body)] });
  window.WDNotes = { plain: (await import('../note-editor/markdown.mjs')).plain };
  const self = { state: { cap: { open: true, tab: 'search', kind: 'doubt', text: '', to: '', task: '', learning: false, msg: '', q } }, setState() {} };
  return WD.captureVals(self, d, WD.theme(false)).results.filter((r) => r.kind === 'Note').length;
};

test('search finds a phrase with formatting inside it', async () => {
  assert.equal(await searchNotes('the **quick** `brown` [fox](https://example.com) jumps', 'quick brown fox jumps'), 1);
  assert.equal(await searchNotes('- [ ] water [[Seed list]] today', 'water seed list today'), 1);
  assert.equal(await searchNotes('| a | **big** deal |\n|---|---|', 'big deal'), 1);
});

test('search does not match formatting symbols', async () => {
  assert.equal(await searchNotes('# Title\n- [x] done **now**', '**'), 0);
  assert.equal(await searchNotes('# Title\n- [x] done', '[x]'), 0);
  assert.equal(await searchNotes('[page](https://example.com/zebra)', 'zebra'), 0);
  assert.equal(await searchNotes('a literal \\*star\\* here', 'literal *star* here'), 1);
});


/* ---------- notes: parent and collection (specs/002-lite-notion-note-page/data-model.md) ---------- */
const mk = (id, extra) => Object.assign({ id, title: id, body: '', task: '', tags: ['t'], pinned: false, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z' }, extra);
const byId = (d, id) => d.notes.find((n) => n.id === id);

test('every old note gets an empty parent and collection, and keeps everything else', () => {
  const { d } = open({ notes: [mk('a', { body: 'text\n', tags: ['x', 'y'], task: 'TASK-1', pinned: true }), mk('b')] });
  assert.equal(d.notes.length, 2);
  for (const n of d.notes) { assert.equal(n.parent, ''); assert.equal(n.collection, ''); }
  const a = byId(d, 'a');
  assert.deepEqual(plain({ body: a.body, tags: a.tags, task: a.task, pinned: a.pinned, updatedAt: a.updatedAt }),
    { body: 'text\n', tags: ['x', 'y'], task: 'TASK-1', pinned: true, updatedAt: '2026-01-02T00:00:00.000Z' });
});

test('a bad parent or collection is emptied; a good one is kept', () => {
  const { d } = open({ collections: [{ id: 'c1', name: 'One' }], notes: [
    mk('p', { body: '::page[k]\n', collection: 'c1' }), mk('k', { parent: 'p', collection: 'c1' }),
    mk('self', { parent: 'self' }), mk('gone', { parent: 'nope', collection: 'nope' }), mk('num', { parent: 7, collection: 3 }),
  ] });
  assert.equal(byId(d, 'k').parent, 'p');
  assert.equal(byId(d, 'k').collection, 'c1');
  for (const id of ['self', 'gone', 'num']) { assert.equal(byId(d, id).parent, '', id); assert.equal(byId(d, id).collection, '', id); }
});

test('a loop of parents is cut, and no note is lost', () => {
  const { d } = open({ notes: [mk('a', { parent: 'b' }), mk('b', { parent: 'a' }), mk('c', { parent: 'b' })] });
  assert.equal(d.notes.length, 3);
  for (const n of d.notes) { const seen = new Set([n.id]); for (let p = n.parent; p; p = byId(d, p).parent) { assert.ok(!seen.has(p), n.id); seen.add(p); } }
});

test('a child without a row gets one at the end of its parent, and rows already there are not doubled', () => {
  const { d } = open({ notes: [mk('p', { body: 'intro\n::page[a]\n' }), mk('a', { parent: 'p' }), mk('b', { parent: 'p' }), mk('t', { body: 'x' })] });
  assert.equal(byId(d, 'p').body, 'intro\n::page[a]\n::page[b]\n');
  assert.equal(byId(d, 't').body, 'x');
});

test('a marker inside a code block does not count as a row', () => {
  const { d } = open({ notes: [mk('p', { body: '```\n::page[a]\n```\n' }), mk('a', { parent: 'p' })] });
  assert.equal(byId(d, 'p').body, '```\n::page[a]\n```\n::page[a]\n');
});

test('migrating twice changes nothing and keeps the edit time', () => {
  const first = open({ notes: [mk('p', { body: 'x' }), mk('a', { parent: 'p' })] });
  const once = JSON.stringify(first.d.notes);
  first.WD.save();
  const again = page({ cache: first.cache }).WD.load();
  assert.equal(JSON.stringify(again.notes), once);
  assert.equal(byId(again, 'p').updatedAt, '2026-01-02T00:00:00.000Z');
});

test('the store and the tree module repair a note set the same way', async () => {
  const tree = await import('../note-editor/tree.mjs');
  let seed = 7;
  const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const ids = ['a', 'b', 'c', 'd', 'e'];
  for (let round = 0; round < 300; round++) {
    const notes = ids.slice(0, 2 + rnd(4)).map((id) => mk(id, {
      parent: ['', '', 'a', 'b', 'c', 'zz', id][rnd(7)],
      body: ['', 'x\n', '::page[a]\n', '```\n::page[b]\n```\n', '::page[c]\n::page[a]', '~~~js\n::page[d]\n~~~\n'][rnd(6)],
    }));
    const viaStore = plain(open({ notes: JSON.parse(JSON.stringify(notes)) }).d.notes.map((n) => [n.id, n.parent, n.body]));
    const viaTree = tree.reconcile(JSON.parse(JSON.stringify(notes))).map((n) => [n.id, n.parent, n.body]);
    assert.deepEqual(viaStore, viaTree, JSON.stringify(notes));
  }
});

test('a note linked to tasks keeps `task` as the first of `tasks`, and old notes get a list', () => {
  const { d } = open({ notes: [mk('old', { task: 'TASK-1' }), mk('many', { task: 'TASK-2', tasks: ['TASK-3', 'TASK-2', 'TASK-3', ''] }), mk('none'), mk('listOnly', { task: '', tasks: ['TASK-9'] })] });
  assert.deepEqual(plain(byId(d, 'old').tasks), ['TASK-1']);
  assert.deepEqual(plain(byId(d, 'many').tasks), ['TASK-2', 'TASK-3']);
  assert.equal(byId(d, 'many').task, 'TASK-2');
  assert.deepEqual(plain(byId(d, 'none').tasks), []);
  assert.equal(byId(d, 'listOnly').task, 'TASK-9');
});

test('deleting a task unlinks it from every note that lists it, and the first remaining task becomes `task`', () => {
  const { WD, d } = open({ tasks: [task(101), task(102)], notes: [mk('a', { task: 'TASK-101', tasks: ['TASK-101', 'TASK-102'] }), mk('b', { task: 'TASK-102', tasks: ['TASK-102'] })] });
  WD.removeTask(d, 'TASK-101');
  assert.deepEqual(plain(byId(d, 'a').tasks), ['TASK-102']);
  assert.equal(byId(d, 'a').task, 'TASK-102');
  WD.removeTask(d, 'TASK-102');
  assert.deepEqual(plain(byId(d, 'b').tasks), []);
  assert.equal(byId(d, 'b').task, '');
});

test('an older file with no trash or board origin opens unchanged and round-trips', () => {
  const older = { boards: [{ id: 'b1', name: 'Flow', els: [] }], tasks: [task(7)] };
  const { d, WD } = open(older);
  assert.deepEqual(plain(d.trash), []);
  assert.equal(d.boards[0].origin, '');
  assert.equal(d.tasks[0].title, 'Task 7');
  const again = page({ cache: storage({ 'dayplait-store-v1': JSON.stringify(d) }) }).WD.load();
  assert.deepEqual(plain(again.trash), []);
  assert.equal(again.boards[0].origin, '');
});

test('bad trash entries are dropped and a board keeps only origin agent', () => {
  const good = { id: 't1', kind: 'doubt', item: { id: 'q1' }, refs: {}, deletedAt: new Date().toISOString(), by: 'someone' };
  const { d } = open({
    trash: [good, { id: 't2', kind: 'note', item: {}, deletedAt: new Date().toISOString() }, { id: 't3', kind: 'task', item: {}, deletedAt: 'never' }, { id: 't1', kind: 'task', item: {}, deletedAt: new Date().toISOString() }, 'x', null],
    boards: [{ id: 'b1', name: 'A', origin: 'agent', els: [] }, { id: 'b2', name: 'B', origin: 'me', els: [] }],
  });
  assert.deepEqual(plain(d.trash.map((t) => t.id)), ['t1']);
  assert.equal(d.trash[0].by, 'agent');
  assert.deepEqual(plain(d.boards.map((b) => b.origin)), ['agent', '']);
});

// ---- spec 006: display settings, urgent tasks, older tasks ----
test('pref gives the fallback for a missing, wrongly typed, out of range or unreadable value', () => {
  const cache = storage({ a: '300', b: '"x"', c: '9999', d: '{bad', e: 'true' });
  const { WD } = page({ cache });
  assert.equal(WD.pref('a', 288, 220, 520), 300);
  assert.equal(WD.pref('b', 288), 288);
  assert.equal(WD.pref('c', 288, 220, 520), 288);
  assert.equal(WD.pref('d', 288), 288);
  assert.equal(WD.pref('missing', 1), 1);
  assert.equal(WD.pref('e', false), true);
  WD.setPref('f', 0.5); assert.equal(WD.pref('f', 1, 0.25, 3), 0.5);
  const broken = page({ cache: { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() {} } });
  assert.equal(broken.WD.pref('a', 7), 7);
  broken.WD.setPref('a', 1);
});

test('adding urgent work makes one task and one plan item, and the plan item keeps its mark', () => {
  const { WD, d } = open();
  const p = WD.addUnplanned(d, 'Fix login', 'Urgent', day(0));
  assert.equal(d.tasks.length, 1);
  const t = d.tasks[0];
  assert.deepEqual(plain({ title: t.title, status: t.status, unplanned: t.unplanned, reason: t.reason }), { title: 'Fix login', status: 'todo', unplanned: true, reason: 'Urgent' });
  assert.equal(p.task, t.id);
  assert.equal(p.unplanned, true);
  assert.equal(p.reason, 'Urgent');
  WD.setTaskStatus(d, t, 'done');
  assert.equal(p.done, true);
  assert.equal(WD.addUnplanned(d, 'No reason', '', day(0)).reason, 'Unplanned');
});

test('the urgent backfill makes one task per old urgent item, once, and never again for a deleted one', () => {
  const old = { v: 2, sampleRemoved: true, tasks: [task(101)], plan: [
    item('u1', day(-3), { unplanned: true, reason: 'Meeting' }), item('u2', day(-2), { unplanned: true, reason: 'Urgent', done: true }),
    item('u3', day(-2), { unplanned: true, title: 'u1' }), item('c1', day(-1), { carried: true, unplanned: true }), item('n1', day(0), { task: 'TASK-101' }),
    item('u4', day(-5), { unplanned: true, task: 'TASK-101' }),
  ] };
  delete old.urgentBackfill;
  const cache = storage({ 'dayplait-store-v1': JSON.stringify(data(old)) });
  const d = page({ cache }).WD.load();
  const urgent = d.tasks.filter((t) => t.unplanned);
  assert.equal(urgent.length, 4, 'u1, u2, u3 and the already linked TASK-101');
  assert.deepEqual(plain(d.tasks.filter((t) => t.id !== 'TASK-101').map((t) => [t.title, t.status, t.reason])), [['u1', 'todo', 'Meeting'], ['u2', 'done', 'Urgent'], ['u1', 'todo', 'Unplanned']]);
  assert.deepEqual(plain(d.tasks.map((t) => t.id)), ['TASK-101', 'TASK-102', 'TASK-103', 'TASK-104'], 'numbered in date order');
  assert.ok(d.plan.filter((p) => p.unplanned && !p.carried).every((p) => p.task), 'every urgent plan item is linked');
  assert.equal(d.plan.filter((p) => p.carried && p.id === 'c1')[0].task, '', 'a carried copy gets no task of its own');
  assert.equal(d.urgentBackfill, 1);
  // delete a backfilled task, then open again: it stays deleted
  const WD = page({ cache }).WD;
  const mem = WD.load();
  const gone = mem.tasks.find((t) => t.title === 'u2');
  mem.tasks = mem.tasks.filter((t) => t.id !== gone.id);
  WD.save();
  const again = page({ cache }).WD.load();
  assert.equal(again.tasks.some((t) => t.title === 'u2'), false);
  assert.equal(again.tasks.length, 3);
});

test('olderTasks hides finished tasks and the open ones beyond the 20 most recent, by latest activity', () => {
  const open = (n, at, logs) => task(n, { createdAt: at, logs: logs || [] });
  const many = [];
  for (let i = 1; i <= 21; i++) many.push(open(100 + i, `2026-01-${String(i).padStart(2, '0')}T00:00:00.000Z`));
  const { WD } = page({ cache: storage() });
  assert.deepEqual(plain(WD.olderTasks(many.slice(0, 19), 20)), []);
  assert.deepEqual(plain(WD.olderTasks(many.slice(0, 20), 20)), []);
  assert.deepEqual(plain(WD.olderTasks(many, 20)), ['TASK-101']);
  // the oldest task has the newest log entry, so it stays and the next-oldest goes
  many[0].logs = [{ id: 'l', text: 'x', at: '2026-03-01T00:00:00.000Z' }];
  assert.deepEqual(plain(WD.olderTasks(many, 20)), ['TASK-102']);
  const withDone = many.concat([task(300, { status: 'done' })]);
  assert.deepEqual(plain(WD.olderTasks(withDone, 20).sort()), ['TASK-102', 'TASK-300']);
  const before = JSON.stringify(withDone); WD.olderTasks(withDone, 20); assert.equal(JSON.stringify(withDone), before);
  assert.deepEqual(plain(WD.olderTasks([task(1), task(2)], 20)), []);
});

// Spec 007: ratings and backups
test('a backup made before ratings restores like the live file, and one with ratings restores them', async () => {
  const before = data({ tasks: [task(1), task(2)] });
  const live = page({ cache: storage({ 'dayplait-store-v1': JSON.stringify(before) }) }).WD.load();
  const p = page({ cache: storage() });
  await p.WD.replaceAll(JSON.parse(JSON.stringify(before)));
  assert.deepEqual(plain(p.WD.load().tasks.map((t) => [t.id, t.effort, t.impact])), plain(live.tasks.map((t) => [t.id, t.effort, t.impact])));
  const rated = data({ tasks: [task(1, { effort: 'low', impact: 'high' })] });
  const q = page({ cache: storage() });
  await q.WD.replaceAll(rated);
  const t = q.WD.load().tasks[0];
  assert.deepEqual(plain([t.effort, t.impact]), ['low', 'high']);
});

test('a deleted task restored from Recently deleted keeps its ratings', () => {
  const { WD, d } = open({ tasks: [task(1, { effort: 'high', impact: 'low' })] });
  const t = WD.trashItem(d, 'task', d.tasks[0], {});
  d.tasks = [];
  WD.restoreItem(d, t.id);
  assert.deepEqual(plain([d.tasks[0].effort, d.tasks[0].impact]), ['high', 'low']);
});

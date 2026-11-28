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


// Spec 007: Effort and Impact ratings, the four groups, and counting what was finished in a week.
const test = require('node:test');
const assert = require('node:assert/strict');
const { page, storage, plain, ratedData, data, task } = require('./helpers');

const KEY = 'dayplait-store-v1';
const open = (extra) => { const p = page({ cache: storage({ [KEY]: JSON.stringify(ratedData(extra)) }) }); return { ...p, d: p.WD.load() }; };
const byId = (d, n) => d.tasks.find((t) => t.id === 'TASK-' + n);

test('an older file opens unchanged and unrated', () => {
  const p = page({ cache: storage({ [KEY]: JSON.stringify(data({ tasks: [task(1), task(2, { status: 'done' })] })) }) });
  const d = p.WD.load();
  assert.equal(d.tasks.length, 2);
  assert.ok(d.tasks.every((t) => t.effort === undefined && t.impact === undefined));
  assert.ok(d.tasks.every((t) => p.WD.priorityGroup(t) === ''));
});

test('ratings are kept in any letter case, and anything else is dropped without losing the task', () => {
  const { d } = open();
  assert.deepEqual(plain([byId(d, 107).effort, byId(d, 107).impact]), ['high', 'low']);
  assert.equal(byId(d, 106).effort, undefined);
  assert.equal(byId(d, 106).impact, undefined);
  assert.equal(byId(d, 106).title, 'Task 106');
  assert.equal(d.tasks.length, 12);
});

test('odd values are dropped: array, object, null, empty, number, a very long string', () => {
  const odd = [['x'], { a: 1 }, null, '', 0, 'x'.repeat(100000), true, 'medium'];
  const tasks = odd.map((v, i) => task(i + 1, { effort: v, impact: v }));
  const d = page({ cache: storage({ [KEY]: JSON.stringify(data({ tasks })) }) }).WD.load();
  assert.ok(d.tasks.every((t) => t.effort === undefined && t.impact === undefined));
  assert.equal(d.tasks.length, odd.length);
});

test('the group comes from the two ratings only, and swapping them gives the other group', () => {
  const { WD, d } = open();
  assert.equal(WD.priorityGroup(byId(d, 101)), 'quick');
  assert.equal(WD.priorityGroup(byId(d, 102)), 'major');
  assert.equal(WD.priorityGroup(byId(d, 103)), 'fill');
  assert.equal(WD.priorityGroup(byId(d, 104)), 'thankless');
  assert.equal(WD.priorityGroup(byId(d, 105)), '', 'half rated has no group');
  assert.equal(WD.priorityGroup(byId(d, 112)), '');
  const t = { effort: 'low', impact: 'high' };
  assert.equal(WD.priorityGroup(t), 'quick');
  assert.equal(WD.priorityGroup({ effort: 'high', impact: 'low' }), 'thankless');
  assert.deepEqual(plain(WD.PRIORITY.map((g) => g.label)), ['Quick Wins', 'Major Projects', 'Fill Ins', 'Thankless Tasks']);
  assert.deepEqual(plain(WD.PRIORITY.map((g) => g.agent)), ['quick-wins', 'major-projects', 'fill-ins', 'thankless-tasks']);
});

test('setRatings reports a change, ignores a repeat and clears with an empty value', () => {
  const { WD } = open();
  const t = {};
  assert.equal(WD.setRatings(t, 'low', 'high'), true);
  assert.deepEqual(plain(t), { effort: 'low', impact: 'high' });
  assert.equal(WD.setRatings(t, 'LOW', 'high'), false);
  assert.equal(WD.setRatings(t, 'high', 'high'), true);
  assert.equal(WD.setRatings(t, '', null), true);
  assert.deepEqual(plain(t), {});
  assert.equal('effort' in t, false);
  assert.equal(WD.setRatings(t, 'medium', 3), false);
});

test('opening a file twice changes nothing more', () => {
  const p = page({ cache: storage({ [KEY]: JSON.stringify(ratedData()) }) });
  const once = p.WD.load();
  const again = p.WD.migrate(JSON.parse(JSON.stringify(once)));
  assert.deepEqual(plain(again.tasks), plain(once.tasks));
});

test('groupCounts adds up to the number of tasks', () => {
  const { WD, d } = open();
  const c = WD.groupCounts(d.tasks);
  assert.equal(c.quick + c.major + c.fill + c.thankless + c.none, d.tasks.length);
  assert.equal(c.none, 3);
});

test('doneInWeek counts what was finished in the week and is still done', () => {
  const { WD, d } = open();
  const week = WD.doneInWeek(d, '2026-12-07');
  assert.deepEqual(plain(week), { quick: 1, major: 0, fill: 0, thankless: 0, none: 0 });
  const last = WD.doneInWeek(d, '2026-11-30');
  assert.equal(last.major, 1);
  assert.equal(WD.doneInWeek(d, '2026-12-14').quick, 0);
});

test('a task finished and reopened is not counted, and counts again when finished again', () => {
  const { WD, d } = open();
  assert.equal(byId(d, 110).status, 'in-progress');
  assert.equal(WD.doneInWeek(d, '2026-12-07').quick, 1);
  const t = byId(d, 110);
  t.status = 'done'; t.logs.unshift({ id: 'lx', at: '2026-12-11T09:00:00', text: 'Done', tag: 'Done' });
  assert.equal(WD.doneInWeek(d, '2026-12-07').quick, 2);
});

test('a task done with no Done entry, and the week edge at local midnight', () => {
  const { WD, d } = open();
  assert.equal(WD.doneInWeek(d, '2026-12-07').thankless, 0, 'TASK-111 has no Done entry');
  byId(d, 111).logs = [{ id: 'a', at: '2026-12-13T23:59:00', text: 'Done', tag: 'Done' }];
  assert.equal(WD.doneInWeek(d, '2026-12-07').thankless, 1);
  byId(d, 111).logs = [{ id: 'a', at: '2026-12-14T00:00:00', text: 'Done', tag: 'Done' }];
  assert.equal(WD.doneInWeek(d, '2026-12-07').thankless, 0);
});

// colours: group text is readable on its pill and on its box, in light and dark
const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
test('every group colour has 4.5:1 text contrast on its pill and on its box, in light and dark', () => {
  const { WD } = open();
  WD.PRIORITY.forEach((g) => {
    assert.ok(ratio('#0c0a09', g.pill) >= 4.5, g.label + ' pill');
    assert.ok(ratio('#0c0a09', g.tint) >= 4.5, g.label + ' light box');
    assert.ok(ratio('#fafaf9', g.tintDark) >= 4.5, g.label + ' dark box');
    assert.ok(ratio('#a8a29e', g.tintDark) >= 4.5, g.label + ' dark box, muted text');
    assert.ok(ratio('#6b655e', g.tint) >= 4.5, g.label + ' light box, muted text');
  });
  assert.equal(new Set(WD.PRIORITY.map((g) => g.pill)).size, 4);
});

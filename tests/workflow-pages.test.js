// Today, Tasks, Doubts and Review (specs/004-workflow-pages-redesign): migration, tags, carried-over start day, staleness.
const test = require('node:test');
const assert = require('node:assert/strict');
const { page, storage, plain, day, data, task } = require('./helpers');

const open = (extra) => {
  const cache = storage({ 'dayplait-store-v1': JSON.stringify(data(extra)) });
  const p = page({ cache });
  return { ...p, d: p.WD.load() };
};
const item = (id, date, extra) => Object.assign({ id, title: id, task: '', done: false, date }, extra);

test('older data opens unchanged and gets empty defaults', () => {
  const { WD, d } = open({ tasks: [task(101, { logs: [{ id: 'l1', at: '2026-01-02T00:00:00.000Z', text: 'old' }] })], doubts: [{ id: 'd1', text: 'q', task: '', askedTo: ['Ravi'], status: 'open', askedAt: '2026-01-01T00:00:00.000Z' }] });
  assert.deepEqual(plain(d.tasks[0].subs), []);
  assert.equal(d.tasks[0].logs[0].tag, undefined);
  assert.equal(d.tasks[0].logs[0].text, 'old');
  assert.equal(d.doubts[0].nudgedAt, undefined);
  assert.equal(d.doubts[0].keptNote, '');
  assert.equal(d.doubts[0].keptLog, '');
  WD.save();
  assert.deepEqual(plain(WD.load().tasks[0].subs), []);
});

test('bad subtasks, tags and dates are cleaned without dropping the entry', () => {
  const { d } = open({
    tasks: [task(101, { subs: [null, { text: 5, done: 'yes' }, { id: 'a', text: 'one' }, { id: 'a', text: 'two', done: true }], logs: [{ text: 'x', tag: 7 }, { text: 'y', tag: 'Whatever' }] })],
    doubts: [{ id: 'd1', text: 'q', askedTo: [], status: 'answered', askedAt: '2026-01-01T00:00:00.000Z', nudgedAt: 'nonsense', answeredAt: '2026-01-03T00:00:00.000Z', keptNote: 4 }],
  });
  const subs = plain(d.tasks[0].subs);
  assert.equal(subs.length, 3);
  assert.deepEqual(subs.map((q) => q.text), ['5', 'one', 'two']);
  assert.deepEqual(subs.map((q) => q.done), [true, false, true]);
  assert.equal(new Set(subs.map((q) => q.id)).size, 3);
  assert.equal(d.tasks[0].logs[1].tag, 'Whatever');
  assert.equal(d.doubts[0].nudgedAt, undefined);
  assert.equal(d.doubts[0].answeredAt, '2026-01-03T00:00:00.000Z');
  assert.equal(d.doubts[0].keptNote, '4');
});

test('each status change writes one tagged log entry', () => {
  const { WD, d } = open({ tasks: [task(101)] });
  const t = d.tasks[0];
  const tags = [];
  const go = (status, reason) => { WD.setTaskStatus(d, t, status, reason); tags.push(t.logs[0].tag); };
  go('in-progress'); go('blocked', 'waiting on Ravi'); go('in-progress'); go('done'); go('in-progress');
  assert.deepEqual(tags, ['Started', 'Blocked', 'Unblocked', 'Done', 'Reopened']);
  assert.equal(t.logs.length, 5);
  assert.equal(t.logs[3].text, 'waiting on Ravi');
  WD.setTaskStatus(d, t, 'in-progress');
  assert.equal(t.logs.length, 5, 'no change, no entry');
});

test('the start day of a carried-over item follows the chain back', () => {
  const { WD, d } = open({ plan: [item('a', day(-3)), item('a', day(-1), { carried: true }), item('b', day(-3), { done: true })] });
  const today = d.plan.filter((p) => p.date === day(0) && p.title === 'a')[0];
  assert.equal(WD.carriedFrom(d.plan, today), day(-3));
  assert.equal(WD.carriedFrom(d.plan, d.plan.filter((p) => p.title === 'b')[0]), '');
});

test('a doubt goes stale 2 days after it was last asked or nudged', () => {
  const { WD } = open();
  const ago = (n) => new Date(Date.now() - n * 86400000 - 60000).toISOString();
  const doubt = { askedAt: ago(3) };
  assert.ok(WD.ageDays(WD.lastAsk(doubt)) >= 2);
  doubt.nudgedAt = ago(0.5);
  assert.equal(WD.lastAsk(doubt), doubt.nudgedAt);
  assert.ok(WD.ageDays(WD.lastAsk(doubt)) < 2);
});

test('keeping an answer as a note or in the task log sets where it was kept', () => {
  const { WD, d } = open({ tasks: [task(101)], doubts: [{ id: 'd1', text: 'Which seeds? #TASK-101', task: 'TASK-101', askedTo: ['Ravi'], status: 'answered', answer: 'Basil', askedAt: '2026-01-01T00:00:00.000Z' }] });
  const x = d.doubts[0];
  const note = WD.keepAnswerAsNote(d, x);
  assert.equal(x.keptNote, note.id);
  assert.deepEqual(plain(d.notes[0].tasks), ['TASK-101']);
  assert.equal(d.notes[0].parent, '');
  assert.equal(d.notes[0].pinned, false);
  assert.match(d.notes[0].body, /\*\*Answer:\*\* Basil/);
  assert.ok(!/#TASK-101/.test(d.notes[0].title));
  WD.keepAnswerInLog(d, x);
  assert.equal(x.keptLog, 'TASK-101');
  assert.equal(d.tasks[0].logs[0].tag, 'Progress');
  WD.save();
  const again = WD.load().doubts[0];
  assert.equal(again.keptNote, note.id);
  assert.equal(again.keptLog, 'TASK-101');
});

test('week totals and interruptions equal the plan rows and the tagged log entries', () => {
  const { WD, d } = open({
    tasks: [task(101, { logs: [
      { id: 'l1', at: new Date().toISOString(), text: 'x', tag: 'Blocked' },
      { id: 'l2', at: new Date().toISOString(), text: 'y', tag: 'Moved out of today' },
      { id: 'l3', at: new Date().toISOString(), text: 'z', tag: 'Moved out of today' },
      { id: 'l4', at: '2020-01-01T00:00:00.000Z', text: 'old', tag: 'Blocked' },
    ] })],
    plan: [item('a', day(0), { done: true }), item('b', day(0), { unplanned: true, reason: 'Urgent' }), item('c', day(0), { carriedOn: day(0) })],
  });
  const ws = WD.weekStart(day(0));
  const w = WD.weekStats(d, ws);
  assert.equal(w.blocked, 1);
  assert.equal(w.movedOut, 2);
  assert.equal(w.done, 1);
  assert.deepEqual(plain(w.interruptions).map((r) => [r.label, r.count]).sort(), [['Taken out of today', 2], ['Urgent', 1]]);
  const empty = WD.weekStats(open().d, ws);
  assert.deepEqual([empty.done, empty.carried, empty.blocked, empty.interruptions.length], [0, 0, 0, 0]);
});

test('the standup is the same text whole or in parts', () => {
  const { WD, d } = open({ tasks: [task(101, { status: 'blocked', logs: [{ id: 'l1', at: new Date().toISOString(), text: 'waiting', tag: 'Blocked' }] })], plan: [item('a', day(0), { title: 'Write' })] });
  const parts = WD.standupParts(d);
  assert.deepEqual(plain(parts).map((p) => p.title), ['Yesterday', 'Today', 'Blockers']);
  assert.equal(parts.map((p) => p.text).join('\n\n'), WD.standup(d));
  assert.match(parts[2].text, /TASK-101 is blocked/);
});

test('the nudge message, staleness and age bucket are the ones the Doubts page used before', () => {
  const { WD } = open();
  const asked = new Date(Date.now() - 3 * 86400000).toISOString();
  const x = { id: 'd1', text: 'Which queue?', task: 'TASK-101', askedTo: ['Ravi', 'Mei'], status: 'open', askedAt: asked };
  assert.equal(WD.nudgeText(x), 'Hi Ravi and Mei, a quick nudge on this: Which queue? (TASK-101). I asked 3 days ago. Could you take a look when you get a minute? Thanks!');
  assert.equal(WD.nudgeText({ ...x, task: '', askedTo: ['Ravi'] }), 'Hi Ravi, a quick nudge on this: Which queue?. I asked 3 days ago. Could you take a look when you get a minute? Thanks!');
  assert.equal(WD.doubtStale(x), true);
  assert.equal(WD.doubtStale({ ...x, askedTo: [] }), false);
  assert.equal(WD.doubtStale({ ...x, status: 'answered' }), false);
  assert.equal(WD.doubtStale({ ...x, nudgedAt: new Date().toISOString() }), false);
  assert.deepEqual(plain(WD.doubtBucket(x)), [2, '2 to 6 days']);
  assert.deepEqual(plain(WD.doubtBucket({ ...x, askedAt: new Date().toISOString() })), [0, 'Today']);
  assert.deepEqual(plain(WD.doubtBucket({ ...x, askedAt: new Date(Date.now() - 9 * 86400000).toISOString() })), [3, 'A week or more']);
});

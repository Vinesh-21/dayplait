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
  assert.equal(d.boardCollections.length, 1);
  assert.equal(d.collections.length, 0);
  d.boardCollections = [];
  assert.equal(WD.agentCollection(d).id, 'agent-diagrams');
  assert.equal(d.boardCollections.length, 1);
});

const { agentSettings, agentCtx } = require('./helpers');
const run = require('../agent/run');
const registry = require('../agent/registry');
const guard = require('../agent/guard');
require('../agent/abilities/system');

const probe = (name, access, page, fn) => {
  if (!registry.get(name)) registry.register({ name, page, access, description: 'test', input: { properties: { n: { type: 'string' } } }, handler: fn });
};
probe('probe_read', 'read', 'tasks', async () => 'read ok');
probe('probe_add', 'write', 'tasks', async (input, api) => (await api.write((d) => { d.tasks.push({ id: 'TASK-900', title: input.n || 'x', status: 'todo', logs: [], createdAt: '2026-12-10T10:00:00.000Z' }); return { result: 'added', summary: 'Added a task', ids: ['TASK-900'] }; })).result);

test('a call with access off, no settings, or damaged settings is refused with what to do', async () => {
  for (const agent of [null, '{ nope', '[]', agentSettings({ enabled: false })]) {
    const { ctx, disk } = agentCtx({ agent });
    const r = await run.call(ctx, 'probe_read', {});
    assert.equal(r.refused, true, String(agent));
    assert.match(r.error.refused, /access is off|could not read/i);
    assert.ok(r.error.fix);
    assert.equal(disk.writes, 0);
  }
});

test('the wrong key, no key, and an old key after a new one are refused', async () => {
  for (const key of ['wrong', '', undefined]) {
    const { ctx } = agentCtx({ key: key === undefined ? '' : key });
    const r = await run.call(ctx, 'probe_read', {});
    assert.equal(r.refused, true);
    assert.match(r.error.refused, /key/);
  }
  const { ctx, disk } = agentCtx();
  assert.equal((await run.call(ctx, 'probe_read', {})).data, 'read ok');
  disk.agent = agentSettings({}, 'k2');   // the person made a new key
  const r = await run.call(ctx, 'probe_read', {});
  assert.equal(r.refused, true);
  assert.match(r.error.fix, /new key stops the old one/);
});

test('read-only blocks a change and a switched-off page blocks everything on it', async () => {
  const ro = agentCtx({ settings: { level: 'read' } });
  assert.equal((await run.call(ro.ctx, 'probe_read', {})).data, 'read ok');
  const r = await run.call(ro.ctx, 'probe_add', {});
  assert.match(r.error.refused, /read only/);
  assert.equal(ro.disk.writes, 0);
  const off = agentCtx({ settings: { pages: { tasks: false } } });
  assert.match((await run.call(off.ctx, 'probe_read', {})).error.refused, /tasks page is switched off/);
});

test('system abilities work with the page switches off but still need the key', async () => {
  const { ctx } = agentCtx({ settings: { pages: { today: false, tasks: false } } });
  const r = await run.call(ctx, 'get_status', {});
  assert.equal(r.isError, false);
  assert.equal(r.data.pages.tasks, false);
  const bad = agentCtx({ key: 'nope' });
  assert.equal((await run.call(bad.ctx, 'get_status', {})).refused, true);
});

test('a change is one file write, and the first of a burst makes a restore point', async () => {
  const { ctx, disk, clock } = agentCtx();
  assert.equal((await run.call(ctx, 'probe_add', { n: 'A' })).data, 'added');
  assert.equal(disk.writes, 1);
  assert.deepEqual(Object.keys(disk.backups), ['agent-2026-12-10-100000.json']);
  assert.equal(JSON.parse(disk.file).tasks.length, 1);
  clock.t += 10 * 60000;
  await run.call(ctx, 'probe_add', { n: 'B' });
  assert.equal(Object.keys(disk.backups).length, 1, 'same burst: no new restore point');
  clock.t += 31 * 60000;
  await run.call(ctx, 'probe_add', { n: 'C' });
  assert.equal(Object.keys(disk.backups).length, 2, 'a new burst after 30 quiet minutes');
  assert.equal(disk.activity.length, 3);
  const line = JSON.parse(disk.activity[0]);
  assert.deepEqual(Object.keys(line).sort(), ['ability', 'at', 'burst', 'ids', 'level', 'page', 'summary']);
  assert.doesNotMatch(disk.activity.join(''), /k1/);
  assert.equal(JSON.parse(disk.activity[1]).burst, JSON.parse(disk.activity[2]).burst);
  assert.notEqual(line.burst, JSON.parse(disk.activity[1]).burst);
});

test('a conflict starts again from the new file, up to three times, then changes nothing', async () => {
  const one = agentCtx();
  one.disk.conflicts = 2;
  assert.equal((await run.call(one.ctx, 'probe_add', {})).data, 'added');
  assert.equal(JSON.parse(one.disk.file).tasks.length, 1);
  const none = agentCtx();
  none.disk.conflicts = 3;
  const r = await run.call(none.ctx, 'probe_add', {});
  assert.equal(r.isError, true);
  assert.match(r.error.error, /nothing was changed/);
  assert.equal(JSON.parse(none.disk.file).tasks.length, 0);
  assert.equal(none.disk.writes, 0);
});

test('a missing folder, a missing file and a damaged file are explained and nothing is written', async () => {
  const none = agentCtx(); none.disk.configured = false;
  assert.match((await run.call(none.ctx, 'probe_add', {})).error.error, /Open Dayplait once and choose a data folder/);
  const empty = agentCtx(); empty.disk.file = null;
  assert.match((await run.call(empty.ctx, 'probe_add', {})).error.error, /no data yet/);
  const bad = agentCtx(); bad.disk.file = '{ nope';
  assert.match((await run.call(bad.ctx, 'probe_add', {})).error.error, /damaged/);
  for (const c of [none, empty, bad]) { assert.equal(c.disk.writes, 0); assert.deepEqual(Object.keys(c.disk.backups), []); }
});

test('no restore point means no change: a failing backup stops the write', async () => {
  const { ctx, disk } = agentCtx();
  disk.failBackups = new Error('disk full');
  const r = await run.call(ctx, 'probe_add', {});
  assert.equal(r.isError, true);
  assert.equal(disk.writes, 0);
});

test('the key is checked as a salted SHA-256 hash and never appears in results or the record', async () => {
  assert.equal(guard.hashKey('ab', 'cd'), require('crypto').createHash('sha256').update('abcd').digest('hex'));
  const { ctx, disk } = agentCtx();
  const r = await run.call(ctx, 'get_status', {});
  assert.doesNotMatch(JSON.stringify(r), /k1|keyHash/);
  await run.call(ctx, 'probe_add', {});
  assert.doesNotMatch(disk.activity.join(''), /k1|keyHash/);
});

test('input that does not match the ability is refused in plain words before anything else', async () => {
  const { ctx, disk } = agentCtx();
  disk.agent = null;
  const r = await run.call(ctx, 'probe_add', { n: 5 });
  assert.match(r.error.error, /must be a string/);
  assert.match((await run.call(ctx, 'probe_add', { extra: 1 })).error.error, /not an input/);
  assert.match((await run.call(ctx, 'nothing_here', {})).error.error, /no ability called/);
});

test('nothing under agent/ can open a network connection', () => {
  const fs = require('fs'), path = require('path');
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  const files = walk(path.join(__dirname, '..', 'agent')).filter((f) => f.endsWith('.js'));
  assert.ok(files.length > 5);
  const banned = /\brequire\(\s*['"](?:node:)?(?:net|http|https|http2|dgram|dns|tls|dns\/promises)['"]\s*\)|\bfrom\s+['"](?:node:)?(?:net|http|https|http2|dgram|dns|tls)['"]|\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b/;
  for (const f of files) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), banned, f);
});

/* ---------- the key and settings made by the app ---------- */
const nodeCrypto = require('node:crypto');
const desk = async (file) => { const disk = backend({ file: JSON.stringify(data()) }); const p = page({ disk }); await p.settle(); return { disk, p, WD: p.WD }; };

test('a new key is 32 random bytes in base64url, shown once, and its hash matches the host\'s check', async () => {
  const { WD } = await desk();
  const a = WD.agent.makeKey(), b = WD.agent.makeKey();
  assert.match(a, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(a, b);
  const made = await WD.agent.newKey(WD.agent.defaults());
  const guard = require('../agent/guard');
  assert.equal(made.settings.keyHash, guard.hashKey(made.settings.keySalt, made.key));
  assert.equal(JSON.stringify(made.settings).includes(made.key), false);
  assert.match(made.settings.keySalt, /^[0-9a-f]{32}$/);
  const again = await WD.agent.newKey(made.settings);
  assert.notEqual(again.settings.keyHash, made.settings.keyHash);
  assert.equal(await WD.agent.hashKey('k', 'abc'), nodeCrypto.createHash('sha256').update('abck').digest('hex'));
});

test('settings are off by default, cannot be on without a key, and keep to the allowed shape', async () => {
  const { WD, disk } = await desk();
  assert.equal((await WD.agent.read()).settings.enabled, false);
  assert.equal((await WD.agent.read()).problem, '');
  const c = WD.agent.clean({ enabled: true, level: 'root', pages: { notes: false, bogus: false } });
  assert.deepEqual([c.enabled, c.level, c.pages.notes, c.pages.today, 'bogus' in c.pages], [false, 'read', false, true, false]);
  disk.agent = '{ not json';
  const r = await WD.agent.read();
  assert.equal(r.settings.enabled, false);
  assert.match(r.problem, /off/);
  const made = await WD.agent.newKey(WD.agent.defaults());
  await WD.agent.write(Object.assign(made.settings, { enabled: true, level: 'write' }));
  const back = (await WD.agent.read()).settings;
  assert.deepEqual([back.enabled, back.level], [true, 'write']);
  assert.equal(disk.agent.includes(made.key), false);
});

test('a settings file made by the app lets the host in with that key, and a new key shuts the old one out', async () => {
  const { WD, disk } = await desk();
  const first = await WD.agent.newKey(WD.agent.defaults());
  await WD.agent.write(Object.assign(first.settings, { enabled: true }));
  const guard = require('../agent/guard');
  const ctx = (key) => ({ invoke: disk.invoke, key });
  const def = { name: 'get_status', page: null, access: 'read' };
  assert.ok(await guard.gate(ctx(first.key), def));
  const second = await WD.agent.newKey((await WD.agent.read()).settings);
  await WD.agent.write(Object.assign(second.settings, { enabled: true }));
  await assert.rejects(guard.gate(ctx(first.key), def), (e) => e instanceof guard.Refusal);
  assert.ok(await guard.gate(ctx(second.key), def));
});

/* ---------- the open app notices a change made from outside ---------- */
test('a changed stamp reads the file again; an unchanged one stays quiet', async () => {
  const { WD, disk } = await desk();
  assert.equal(await WD.checkExternal(), false);       // first look only remembers the stamp
  assert.equal(await WD.checkExternal(), false);       // unchanged
  const reads = () => disk.log.filter((c) => c === 'read_data').length, before = reads();
  const o = JSON.parse(disk.file); o.rev = 'agent1'; o.tasks = [task(101, { title: 'From an agent' })];
  disk.file = JSON.stringify(o); disk.stamp = (disk.stamp || 0) + 1;
  assert.equal(await WD.checkExternal(), true);
  assert.equal(reads(), before + 1);
  assert.equal(WD.load().tasks[0].title, 'From an agent');
  assert.equal(await WD.checkExternal(), false);
});

test('while a save is waiting the check does not read, so typing is never overwritten', async () => {
  const { WD, disk } = await desk();
  await WD.checkExternal();
  const d = WD.load(); d.tasks.push(task(105, { title: 'Typing' })); WD.save();
  disk.stamp = (disk.stamp || 0) + 5;
  const before = disk.log.filter((c) => c === 'read_data').length;
  await WD.flush();
  assert.equal(disk.log.filter((c) => c === 'read_data').length, before);
  assert.equal(JSON.parse(disk.file).tasks.some((t) => t.title === 'Typing'), true);
});

test('a hidden page is not checked, and checking resumes when it shows again', async () => {
  const doc = { hidden: true };
  const disk = backend({ file: JSON.stringify(data()) }), p = page({ disk, document: doc });
  await p.settle();
  assert.equal(await p.WD.checkExternal(), false);
  assert.equal(disk.log.includes('data_stamp'), false);
  doc.hidden = false;
  await p.WD.checkExternal();
  assert.equal(disk.log.includes('data_stamp'), true);
});

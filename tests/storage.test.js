const test = require('node:test');
const assert = require('node:assert/strict');
const { page, backend, storage, data, task } = require('./helpers');

const json = (extra) => JSON.stringify(data(extra));
const titles = (text) => JSON.parse(text).tasks.map((t) => t.title);
const withTask = (title, extra) => json(Object.assign({ tasks: [task(101, { title })] }, extra));
/** A computer that has already synced once with `disk`. */
async function synced(disk) {
  const cache = storage();
  await page({ disk, cache }).settle();
  return cache;
}
function edit(p, title) { p.WD.load().tasks[0].title = title; p.WD.save(); }

for (const [name, options] of [
  ['a file that is not valid JSON', { file: '{"v":2,"tasks":[{"id"' }],
  ['an empty file', { file: '' }],
  ['a file holding null', { file: 'null' }],
  ['JSON that is not Dayplait data', { file: '{"hello":1}' }],
  ['a read that fails', { file: withTask('keep me'), readError: 'Operation timed out' }],
]) {
  test(`${name} is never overwritten`, async () => {
    const disk = backend(options);
    const p = page({ disk });
    await p.settle();
    p.WD.save();
    await p.settle();
    assert.equal(disk.writes, 0);
    assert.equal(disk.file, options.file);
    assert.equal(p.WD.status().state, 'error');
  });
}

test('a first run creates the data file', async () => {
  const disk = backend();
  await page({ disk }).settle();
  assert.equal(disk.writes, 1);
  assert.deepEqual(titles(disk.file), []);
});

test('an edit is saved to the file', async () => {
  const disk = backend({ file: withTask('old') });
  const p = page({ disk });
  await p.settle();
  edit(p, 'new');
  await p.settle();
  assert.deepEqual(titles(disk.file), ['new']);
  assert.deepEqual(disk.backups, {});
});

test('rapid edits end with the latest one saved', async () => {
  const disk = backend({ file: withTask('0') });
  const p = page({ disk });
  await p.settle();
  for (const t of ['1', '2', '3', '4']) edit(p, t);
  await p.settle();
  assert.deepEqual(titles(disk.file), ['4']);
  assert.deepEqual(disk.backups, {});
});

test('a change made elsewhere is loaded when nothing is unsaved here', async () => {
  const disk = backend({ file: withTask('mine') });
  const cache = await synced(disk);
  disk.file = withTask('theirs', { rev: 'other', savedAt: 5 });
  const p = page({ disk, cache });
  await p.settle();
  assert.equal(p.WD.load().tasks[0].title, 'theirs');
  assert.equal(disk.writes, 0);
});

test('unsaved edits are written after a restart if the file has not changed', async () => {
  const disk = backend({ file: withTask('old') });
  const cache = await synced(disk);
  disk.failWrites = 'disk full';
  const first = page({ disk, cache });
  await first.settle();
  edit(first, 'unsaved');
  await first.settle();
  assert.match(first.WD.status().saveError, /disk full/);
  disk.failWrites = null;
  await page({ disk, cache }).settle();
  assert.deepEqual(titles(disk.file), ['unsaved']);
});

test('a conflicting change keeps both versions', async () => {
  const disk = backend({ file: withTask('old') });
  const cache = await synced(disk);
  const p = page({ disk, cache });
  await p.settle();
  disk.file = withTask('theirs', { rev: 'other' });
  edit(p, 'mine');
  await p.settle();
  assert.deepEqual(titles(disk.file), ['theirs']);
  assert.equal(p.WD.load().tasks[0].title, 'theirs');
  const copies = Object.entries(disk.backups);
  assert.equal(copies.length, 1);
  assert.match(copies[0][0], /^conflict-/);
  assert.deepEqual(titles(copies[0][1]), ['mine']);
});

test('upgrading keeps the newer copy and backs up the other', async () => {
  for (const [cachedAt, winner, loser] of [[9000, 'cached', 'on disk'], [10, 'on disk', 'cached']]) {
    const disk = backend({ file: withTask('on disk', { rev: undefined, savedAt: 500 }) });
    const cache = storage({ 'dayplait-store-v1': withTask('cached', { rev: undefined, savedAt: cachedAt }) });
    const p = page({ disk, cache });
    await p.settle();
    assert.equal(p.WD.load().tasks[0].title, winner);
    assert.deepEqual(titles(disk.file), [winner]);
    assert.deepEqual(Object.values(disk.backups).map((t) => titles(t)[0]), [loser]);
  }
});

test('an edit made on a new computer before the file is read does not replace the file', async () => {
  const disk = backend({ file: withTask('real data') });
  const p = page({ disk });
  p.WD.load().notes.push({ id: 'n1', title: 'typed early', body: '', tags: [] });
  p.WD.save();
  await p.settle();
  assert.deepEqual(titles(disk.file), ['real data']);
  assert.equal(Object.keys(disk.backups).length, 1);
});

test('a missing file is recreated from the local copy', async () => {
  const disk = backend({ file: withTask('keep') });
  const cache = await synced(disk);
  disk.file = null;
  await page({ disk, cache }).settle();
  assert.deepEqual(titles(disk.file), ['keep']);
});

test('a damaged file can be set aside and replaced with the local copy', async () => {
  const disk = backend({ file: withTask('good') });
  const cache = await synced(disk);
  disk.file = 'garbage';
  const p = page({ disk, cache });
  await p.settle();
  await p.WD.recover('local');
  await p.settle();
  assert.deepEqual(titles(disk.file), ['good']);
  assert.deepEqual(Object.values(disk.backups), ['garbage']);
  assert.equal(p.WD.status().state, 'ready');
});

test('replacing or deleting everything keeps a backup first', async () => {
  const disk = backend({ file: withTask('precious') });
  const p = page({ disk });
  await p.settle();
  await p.WD.resetAll();
  await p.settle();
  assert.deepEqual(titles(disk.file), []);
  assert.deepEqual(Object.values(disk.backups).map((t) => titles(t)[0]), ['precious']);
});

test('nothing is replaced if the backup cannot be written', async () => {
  const disk = backend({ file: withTask('precious') });
  const p = page({ disk });
  await p.settle();
  const invoke = disk.invoke;
  p.window.TauriBridge.saveBackup = async () => { throw new Error('read only'); };
  await assert.rejects(p.WD.replaceAll(data()));
  assert.equal(p.WD.load().tasks[0].title, 'precious');
  assert.equal(disk.invoke, invoke);
});

test('moving between pages does not mark anything unsaved', async () => {
  const disk = backend({ file: withTask('same') });
  const cache = await synced(disk);
  const p = page({ disk, cache });
  p.WD.setFocus('task', 'TASK-101');
  assert.equal(p.WD.takeFocus('task').id, 'TASK-101');
  await p.settle();
  assert.equal(disk.writes, 0);
});

test('in a browser, data persists in local storage', () => {
  const cache = storage();
  const first = page({ cache });
  first.WD.load().tasks.push(task(101));
  first.WD.save();
  assert.equal(page({ cache }).WD.load().tasks.length, 1);
});

test('re-reading an unchanged file leaves the open data alone', async () => {
  const disk = backend({ file: withTask('same') });
  const cache = await synced(disk);
  const p = page({ disk, cache });
  let changes = 0;
  p.WD.onChange(() => changes++);
  await p.settle();
  const before = p.WD.load();
  await p.WD.reloadFromStorage();
  assert.equal(p.WD.load(), before);
  assert.equal(changes, 0);
});

for (const bad of ['{"half', 'null', '{}', '[1]']) {
  test(`a broken local copy (${bad}) never replaces the file, even with unsaved changes noted`, async () => {
    const disk = backend({ file: withTask('real', { rev: 'known' }) });
    const cache = storage({ 'dayplait-store-v1': bad, 'dayplait-sync-v1': JSON.stringify({ base: 'known', sent: [], pending: true }) });
    const p = page({ disk, cache });
    await p.settle();
    assert.deepEqual(titles(disk.file), ['real']);
    assert.equal(p.WD.load().tasks[0].title, 'real');
  });
}

test('browser data saved under the previous name is carried over', () => {
  const old = withTask('from before');
  const cache = storage({ 'workday-store-v1': old, 'workday-libs-v1': '{"Mine":"x"}' });
  const p = page({ cache });
  assert.equal(p.WD.load().tasks[0].title, 'from before');
  assert.equal(cache.getItem('dayplait-libs-v1'), '{"Mine":"x"}');
});

test('data saved under the new name wins over the previous one', () => {
  const cache = storage({ 'workday-store-v1': withTask('old'), 'dayplait-store-v1': withTask('new') });
  assert.equal(page({ cache }).WD.load().tasks[0].title, 'new');
});

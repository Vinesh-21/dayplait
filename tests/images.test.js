const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('vm');
const { page, backend, data, plain, source } = require('./helpers');

const window = {};
vm.runInContext(source('canvas-editor.js'), vm.createContext({ window, document: { createElement: () => ({ getContext: () => null }) } }));
const c = window.WDCanvas._t;
const T = c.theme({ ink: '#000', cardBg: '#fff' });
const NAME = 'a'.repeat(64) + '.png';
const image = (extra) => Object.assign({ id: 'i1', type: 'image', x: 10, y: 20, w: 200, h: 100, asset: NAME }, extra);
const render = (e, href) => c.renderEl(e, T, null, {}, href);

test('a picture is drawn at its size, or as a placeholder while unavailable', () => {
  assert.match(render(image(), () => 'blob:abc'), /<image href="blob:abc" x="10" y="20" width="200" height="100" preserveAspectRatio="none"/);
  assert.doesNotMatch(render(image(), () => ''), /<image/);
  assert.match(render(image(), () => false), /Image not found/);
});

test('only well-formed picture names are accepted', () => {
  assert.ok(c.cleanEl(image()));
  for (const asset of [undefined, '', 'x.png', '../' + NAME, NAME + '/..', NAME.replace('.png', '.exe'), '"/><script>' ]) assert.equal(c.cleanEl(image({ asset })), null, String(asset));
});

test('a picture is clickable anywhere inside it', () => {
  assert.equal(c.hitTest(image(), 100, 60, 2, T), true);
  assert.equal(c.hitTest(image(), 400, 60, 2, T), false);
});

test('export resolution keeps picture detail without exceeding what a canvas can hold', () => {
  assert.equal(c.exportScale(800, 600, 0), 2);
  assert.equal(c.exportScale(800, 600, 4), 4);
  assert.equal(c.exportScale(800, 600, 20), 6);
  assert.ok(c.exportScale(20000, 100, 0) * 20000 <= 16384);
  const s = c.exportScale(12000, 12000, 0);
  assert.ok(12000 * 12000 * s * s <= 64e6 + 1);
});

test('dragging a text handle scales its size, within limits', () => {
  assert.equal(c.textSize(20, 'se', 2, 1.1), 40);
  assert.equal(c.textSize(20, 'se', 1.05, 0.5), 10);
  assert.equal(c.textSize(20, 'e', 1.5, 9), 30);
  assert.equal(c.textSize(20, 's', 9, 0.75), 15);
  assert.equal(c.textSize(20, 'se', 0.001, 0.001), 6);
  assert.equal(c.textSize(20, 'se', 999, 999), 600);
});

const board = (els) => ({ id: 'b1', name: 'B', els, links: [] });
const png = new Blob([new Uint8Array([137, 80, 78, 71, 1, 2, 3])], { type: 'image/png' });

test('pictures are stored once, named by their content', async () => {
  const disk = backend({ file: JSON.stringify(data()) });
  const p = page({ disk });
  await p.settle();
  const a = await p.WD.images.put(png, 'png');
  const b = await p.WD.images.put(png, 'png');
  assert.equal(a, b);
  assert.match(a, /^[a-f0-9]{64}\.png$/);
  assert.equal(Object.keys(disk.images).length, 1);
  const back = await p.WD.images.get(a);
  assert.equal(back.type, 'image/png');
  assert.equal(back.size, 7);
  assert.equal(await p.WD.images.get('b'.repeat(64) + '.png'), null);
  assert.equal(await p.WD.images.get('../secret'), null);
});

test('a backup carries the pictures, and restoring puts them back', async () => {
  const disk = backend({ file: JSON.stringify(data()) });
  const p = page({ disk });
  await p.settle();
  const name = await p.WD.images.put(png, 'png');
  p.WD.load().boards.push(board([{ id: 'i', type: 'image', x: 0, y: 0, w: 5, h: 5, asset: name }]));
  const packed = await p.WD.images.pack(p.WD.load());
  assert.deepEqual(Object.keys(plain(packed)), [name]);
  const other = backend({ file: JSON.stringify(data()) });
  const q = page({ disk: other });
  await q.settle();
  await q.WD.replaceAll(Object.assign(data({ boards: [board([{ id: 'i', type: 'image', asset: name }])] }), { images: Object.assign({ '../evil': 'AAAA' }, packed) }));
  await q.settle();
  assert.deepEqual(Object.keys(other.images), [name]);
  assert.equal(JSON.parse(other.file).images, undefined);
  assert.equal((await q.WD.images.get(name)).size, 7);
});

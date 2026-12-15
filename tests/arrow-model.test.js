// Arrow ends and bends (spec 011): old boards convert without a visible change, bad data is repaired, the two forms stay in step.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { source, plain } = require('./helpers');

const window = {};
vm.runInContext(source('canvas-editor.js'), vm.createContext({ window, document: { createElement: () => ({ getContext: () => null }) } }));
const c = window.WDCanvas._t;
const T = c.theme({ ink: '#000', cardBg: '#fff' });
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'arrows-old.json'), 'utf8'));
const eq = (a, b, m) => assert.deepEqual(a === undefined ? a : plain(a), b === undefined ? b : plain(b), m);
const copy = (x) => JSON.parse(JSON.stringify(x));
const render = (e) => { const defs = {}; return c.renderEl(e, T, null, defs) + Object.values(defs).join(''); };
const open = (board) => { const b = copy(board); c.cleanBoard(b); c.settle(b.els); return b; };
const get = (b, id) => b.els.find((e) => e.id === id);
const arrows = (b) => b.els.filter((e) => e.type === 'arrow');

test('every fixture arrow is drawn as the old code drew it (SC-001)', () => {
  const b = open(fixture.board);
  eq(b.els.map((e) => e.id), fixture.board.els.map((e) => e.id));
  for (const e of b.els) assert.equal(render(e), fixture.drawn[e.id], e.id);
  const by = Object.fromEntries(b.els.map((e) => [e.id, e]));
  b.links.forEach((l, i) => eq(c.linkGeom(by[l[0]], by[l[1]], l[2]), fixture.links[i]));
  assert.equal(b.links.length, fixture.board.links.length);
});

test('every arrow gets its ends, bends and fingerprint, of the right kinds', () => {
  const b = open(fixture.board);
  assert.equal(arrows(b).length, 7);
  arrows(b).forEach((a) => { assert.equal(a.ends.length, 2); assert.ok(Array.isArray(a.bends)); assert.equal(typeof a.lf, 'string'); });
  const f = get(b, 'a-float');
  eq(f.ends.map((d) => [d.to, d.kind, d.face]), [['r1', 'edge', true], ['r2', 'edge', true]]);
  eq(get(b, 'a-spot').ends.map((d) => [d.to, d.kind, d.u, d.v]), [['r1', 'spot', 1, 0.5], ['r2', 'spot', 0, 0.5]]);
  eq(get(b, 'a-free').ends.map((d) => d.kind), ['free', 'free']);
  assert.equal(get(b, 'a-bent').bends.length, 3);
  eq(get(b, 'a-bent').bends.map((p) => p[0]), [100, 200, 250]);
  eq(get(b, 'a-damaged').ends.map((d) => d.kind), ['free', 'free']);
  assert.equal(get(b, 'a-curved').cp.length, 2);
});

test('opening and saving again changes nothing (SC-002, FR-004)', () => {
  const once = open(fixture.board), twice = open(JSON.parse(JSON.stringify(once)));
  assert.equal(JSON.stringify(twice), JSON.stringify(once));
  const thrice = open(twice);
  assert.equal(JSON.stringify(thrice), JSON.stringify(once));
});

test('the older fields are kept as they were', () => {
  const b = open(fixture.board);
  for (const old of fixture.board.els) {
    const e = get(b, old.id);
    for (const k of ['pts', 'b0', 'b1', 'cp', 'bow', 'x', 'y', 'w', 'h', 'text', 'ah0', 'ah1', 'dash', 'sw']) eq(e[k], old[k], old.id + ' ' + k);
  }
});

test('a backup written and read back converts the same way', () => {
  const b = open(fixture.board);
  const viaFile = open(JSON.parse(JSON.stringify({ id: 'x', name: 'x', els: fixture.board.els, links: fixture.board.links })));
  assert.equal(JSON.stringify(viaFile.els), JSON.stringify(b.els));
});

test('an imported Excalidraw arrow converts and is drawn the same', () => {
  const els = c.fromExcalidraw([{ type: 'arrow', id: 'x1', x: 10, y: 10, width: 100, height: 40, points: [[0, 0], [50, 10], [100, 40]], endArrowhead: 'arrow' }]).els;
  const board = { els: copy(els), links: [] };
  const before = render(board.els[0]);
  c.cleanBoard(board);
  assert.equal(board.els[0].ends.length, 2);
  assert.equal(board.els[0].bends.length, 1);
  assert.equal(render(board.els[0]), before);
});

test('a damaged arrow is repaired, kept and drawn where it was (FR-009, SC-006)', () => {
  const a = (extra) => Object.assign({ id: 'z', type: 'arrow', x: 0, y: 0, w: 10, h: 10, pts: [[0, 0], [10, 10]], text: '', color: 'none', stroke: '' }, extra);
  const r = { id: 'r', type: 'rect', x: 0, y: 0, w: 50, h: 50, text: '' };
  const cases = [
    { ends: 'nope' }, { ends: [{}, {}] }, { ends: [{ to: 'ghost', kind: 'edge', u: 0.5, v: 0.5 }, { to: 'z', kind: 'spot', u: 0, v: 0 }] },
    { ends: [{ to: 'r', kind: 'wobbly', u: 0.5, v: 0.5 }, { to: 'r', kind: 'spot', u: 5, v: -3 }] },
    { bends: 'x' }, { bends: [['a', 1], [1], null, [2, 3]] }, { bends: Array.from({ length: 60 }, (_, i) => [i, i]) }, { lf: 7 },
    { ends: [{ to: 'r', kind: 'spot', u: NaN, v: 1 }, { kind: 'free', x: 'a', y: 2 }] },
  ];
  for (const extra of cases) {
    const b = { els: [copy(r), a(extra)], links: [] };
    assert.doesNotThrow(() => { c.cleanBoard(b); c.settle(b.els); }, JSON.stringify(extra));
    const z = get(b, 'z');
    assert.equal(b.els.length, 2);
    eq(z.pts, [[0, 0], [10, 10]]);
    assert.ok(z.bends.length <= 50);
    z.ends.forEach((d) => { assert.ok(['edge', 'spot', 'free'].includes(d.kind)); if (d.kind === 'free') assert.ok(Number.isFinite(d.x) && Number.isFinite(d.y)); else { assert.ok(d.u >= 0 && d.u <= 1 && d.v >= 0 && d.v <= 1); assert.equal(d.to, 'r'); } });
  }
});

test('with the ends edited in the older fields, they win and the new ones follow', () => {
  const b = open(fixture.board), a = get(b, 'a-free');
  a.pts = [[0, 0], [40, 40], [150, 100]];
  c.settle(b.els);
  assert.equal(a.bends.length, 1);
  eq(a.bends[0], [40, 40]);
  a.b1 = { id: 'r2', u: 0.5, v: 0.5 };
  c.settle(b.els);
  eq([a.ends[1].to, a.ends[1].kind], ['r2', 'spot']);
});

test('with the new fields edited, they are carried into the older ones', () => {
  const b = open(fixture.board), a = get(b, 'a-free');
  a.bends = [[30, 80]];
  a.ends[1] = { to: null, kind: 'free', x: 200, y: 120 };
  assert.equal(c.settle(b.els), true);
  eq(a.pts, [[0, 0], [30, 80], [200, 120]]);
  assert.equal(c.settle(b.els), false);
  const s = get(b, 'a-spot');
  s.ends[0] = { to: 'r1', kind: 'spot', u: 0, v: 0 };
  c.settle(b.els);
  eq(s.b0, { id: 'r1', u: 0, v: 0 });
  eq([s.x + s.pts[0][0], s.y + s.pts[0][1]], [0, 0]);
});

test('with both forms edited, the older fields win', () => {
  const b = open(fixture.board), a = get(b, 'a-free');
  a.pts = [[0, 0], [60, 60], [150, 100]];
  a.bends = [[1, 1], [2, 2]];
  c.settle(b.els);
  eq(a.bends, [[60, 60]]);
  eq(a.pts, [[0, 0], [60, 60], [150, 100]]);
});

test('an end whose object is deleted becomes free where it was drawn (FR-006)', () => {
  const b = open(fixture.board), a = get(b, 'a-spot');
  const tip = [a.x + a.pts[1][0], a.y + a.pts[1][1]];
  b.els = b.els.filter((e) => e.id !== 'r2');
  c.settle(b.els);
  eq(a.ends[1].kind, 'free');
  eq([a.x + a.pts[1][0], a.y + a.pts[1][1]], tip);
  assert.equal(a.b1, undefined);
  eq([a.x + a.ends[1].x, a.y + a.ends[1].y], tip);
});

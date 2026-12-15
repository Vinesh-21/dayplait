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

/* ---------- arrows follow their objects (spec 011, user story 2) ---------- */
const rect = (id, x, y, w, h, extra) => Object.assign({ id, type: 'rect', x, y, w, h, text: '', color: 'sky', stroke: '', fillStyle: 'solid', sw: 2, dash: 'solid' }, extra);
const arrowWith = (id, x, y, pts, ends, bends, extra) => Object.assign({ id, type: 'arrow', x, y, w: 10, h: 10, pts, text: '', color: 'none', stroke: '', ends, bends }, extra);
/* a board whose arrow is written in the older form, then given the wanted ends and bends the way a later editor would (the new fields edited) */
function world(ends, bends, tips, objs) {
  const els = (objs || [rect('r', 0, 0, 100, 60), rect('q', 300, 0, 100, 60)]).map(copy);
  const pts = [tips[0]].concat(bends || [], [tips[1]]);
  const old = arrowWith('a', 0, 0, pts, undefined, undefined);
  delete old.ends; delete old.bends;
  ends.forEach((d, n) => { if (d.kind !== 'free') old[n ? 'b1' : 'b0'] = d.face ? { id: d.to } : { id: d.to, u: d.u, v: d.v }; });
  els.push(old);
  const b = { els, links: [] };
  c.cleanBoard(b); c.settle(b.els);
  const a = get(b, 'a');
  a.ends = copy(ends); a.bends = copy(bends || []);
  c.settle(b.els);
  return b;
}
const tip = (a, n) => { const p = a.pts[n ? a.pts.length - 1 : 0]; return [a.x + p[0], a.y + p[1]]; };
const near = (p, q, m) => assert.ok(Math.abs(p[0] - q[0]) < 0.01 && Math.abs(p[1] - q[1]) < 0.01, (m || '') + ' ' + JSON.stringify(p) + ' vs ' + JSON.stringify(q));
const E_EDGE = { to: 'r', kind: 'edge', u: 1, v: 0.5 }, E_SPOT = { to: 'r', kind: 'spot', u: 0.25, v: 0.75 }, E_FREE = { to: null, kind: 'free', x: 200, y: 150 };

test('an edge end stays on the same side when the object moves', () => {
  const b = world([E_EDGE, E_FREE], [], [[100, 30], [200, 150]]), a = get(b, 'a'), r = get(b, 'r');
  near(tip(a, 0), [100, 30]);
  r.x = 40; r.y = 20; c.settle(b.els);
  near(tip(a, 0), [140, 50]);
  assert.equal(a.ends[0].kind, 'edge');
  assert.equal(a.ends[0].face, undefined);
});

test('an edge end stays on the edge when the object is resized', () => {
  const b = world([E_EDGE, E_FREE], [], [[100, 30], [200, 150]]), a = get(b, 'a'), r = get(b, 'r');
  r.w = 220; r.h = 100; c.settle(b.els);
  near(tip(a, 0), [220, 50]);
  assert.equal(a.ends[0].kind, 'edge');
});

test('an edge end follows a rotated object', () => {
  const b = world([E_EDGE, E_FREE], [], [[100, 30], [200, 150]]), a = get(b, 'a'), r = get(b, 'r');
  r.a = Math.PI / 2; c.settle(b.els);
  near(tip(a, 0), [50, 80], 'a right edge turned a quarter lands at the bottom');
  r.a = 0; c.settle(b.els);
  near(tip(a, 0), [100, 30]);
});

test('an inside spot keeps its place on the object when it moves, resizes and turns', () => {
  const b = world([E_SPOT, E_FREE], [], [[25, 45], [200, 150]]), a = get(b, 'a'), r = get(b, 'r');
  near(tip(a, 0), [25, 45]);
  r.x = 100; r.y = 100; c.settle(b.els);
  near(tip(a, 0), [125, 145]);
  r.w = 200; r.h = 200; c.settle(b.els);
  near(tip(a, 0), [150, 250]);
  assert.equal(a.ends[0].kind, 'spot');
  r.a = Math.PI; c.settle(b.els);
  near(tip(a, 0), [100 + 200 * 0.75, 100 + 200 * 0.25]);
});

test('a floating end turns to face the other end as that moves', () => {
  const FL = { to: 'r', kind: 'edge', u: 1, v: 0.5, face: true }, FQ = { to: 'q', kind: 'edge', u: 0, v: 0.5, face: true };
  const b = world([FL, FQ], [], [[100, 30], [300, 30]]), a = get(b, 'a'), q = get(b, 'q');
  near(tip(a, 1), [300, 30]);
  q.y = 300; c.settle(b.els);
  assert.ok(tip(a, 1)[1] > 30, 'the end slid down');
  assert.equal(a.ends[1].face, true);
  assert.equal(a.ends[1].kind, 'edge');
});

test('a free end never moves when objects do', () => {
  const b = world([E_EDGE, E_FREE], [], [[100, 30], [200, 150]]), a = get(b, 'a');
  const r = get(b, 'r'), q = get(b, 'q');
  r.x = 500; q.x = 0; q.y = 0; q.w = 999; c.settle(b.els);
  near(tip(a, 1), [200, 150]);
  eq(plain(a.ends[1]), plain(E_FREE));
});

test('bends stay where they were drawn when only an object moves', () => {
  const bends = [[120, 30], [120, 150]];
  const b = world([E_EDGE, E_SPOT.to ? { to: 'q', kind: 'spot', u: 0, v: 0.5 } : E_FREE], bends, [[100, 30], [300, 30]]), a = get(b, 'a'), r = get(b, 'r'), q = get(b, 'q');
  r.x += 50; q.y += 80; q.w = 40; c.settle(b.els);
  eq(plain(a.bends), bends);
  eq(plain(a.pts.slice(1, -1)), bends);
  near(tip(a, 0), [150, 30]);
  near(tip(a, 1), [300, 110]);
});

test('deleting the object frees the end where it was, and it is not attached again later (FR-006)', () => {
  const b = world([E_EDGE, E_SPOT], [], [[100, 30], [25, 45]]);
  const a = get(b, 'a'), r = copy(get(b, 'r')), where = tip(a, 0);
  b.els = b.els.filter((e) => e.id !== 'r'); c.settle(b.els);
  assert.equal(a.ends[0].kind, 'free'); assert.equal(a.ends[1].kind, 'free');
  near(tip(a, 0), where);
  assert.equal(a.b0, undefined); assert.equal(a.b1, undefined);
  b.els.unshift(r); c.settle(b.els);
  assert.equal(a.ends[0].kind, 'free', 'restoring the object attaches nothing');
});

test('archiving and restoring a board brings every arrow back unchanged', () => {
  const b = world([E_EDGE, E_SPOT], [[110, 90]], [[100, 30], [25, 45]]);
  const kept = JSON.stringify(b);
  const back = JSON.parse(kept);
  c.cleanBoard(back); c.settle(back.els);
  assert.equal(JSON.stringify(back), kept);
});

test('moving an arrow alone lets its ends go; moving it with its objects keeps them', () => {
  const b = world([E_EDGE, { to: 'q', kind: 'spot', u: 0, v: 0.5 }], [], [[100, 30], [300, 30]]), a = get(b, 'a');
  c.loosen(b.els, ['a']); c.settle(b.els);
  eq(a.ends.map((d) => d.kind), ['free', 'free']);
  const k = world([E_EDGE, { to: 'q', kind: 'spot', u: 0, v: 0.5 }], [], [[100, 30], [300, 30]]);
  c.loosen(k.els, ['a', 'r', 'q']); c.settle(k.els);
  eq(get(k, 'a').ends.map((d) => d.kind), ['edge', 'spot']);
  const half = world([E_EDGE, { to: 'q', kind: 'spot', u: 0, v: 0.5 }], [], [[100, 30], [300, 30]]);
  c.loosen(half.els, ['a', 'r']); c.settle(half.els);
  assert.equal(get(half, 'a').ends[0].kind, 'edge', 'one end held by something moving too stays held');
});

test('a copy keeps an end attached only when its object was copied too (FR-008)', () => {
  const b = world([E_EDGE, { to: 'q', kind: 'spot', u: 0, v: 0.5 }], [[110, 20]], [[100, 30], [300, 30]]);
  const withBoth = copy(b.els.filter((e) => e.id !== 'q')), map = { r: 'r2', a: 'a2' };
  withBoth.forEach((e) => { e.id = map[e.id]; });
  c.rebind(withBoth, map);
  const a2 = withBoth.find((e) => e.id === 'a2');
  eq(plain(a2.ends[0]), { to: 'r2', kind: 'edge', u: 1, v: 0.5 });
  assert.equal(a2.ends[1].kind, 'free');
  eq(plain(a2.bends), [[110, 20]]);
  const alone = copy([get(b, 'a')]); alone[0].id = 'a3';
  c.rebind(alone, { a: 'a3' });
  eq(alone[0].ends.map((d) => d.kind), ['free', 'free']);
  const board = { els: b.els.concat(withBoth, alone), links: [] };
  board.els.forEach((e) => { if (e.id === 'r2') { e.x += 500; } });
  c.cleanBoard(board); c.settle(board.els);
  assert.equal(board.els.length, 6);
  near(tip(get(board, 'a2'), 0), [600, 30]);
  near(tip(get(board, 'a'), 0), [100, 30]);
});

test('pasting a board with clashing ids keeps arrows pointed at their own objects', () => {
  const b = world([E_EDGE, E_FREE], [], [[100, 30], [200, 150]]);
  const dup = copy(b.els.filter((e) => e.id !== 'q'));
  const board = { els: b.els.concat(dup), links: [] };
  c.cleanBoard(board); c.settle(board.els);
  assert.equal(new Set(board.els.map((e) => e.id)).size, board.els.length);
  board.els.filter((e) => e.type === 'arrow').forEach((a) => assert.ok(board.els.some((o) => o.id === a.ends[0].to)));
});

test('undo and redo give back the same arrows', () => {
  const b = world([E_EDGE, E_SPOT], [[110, 90]], [[100, 30], [25, 45]]), before = JSON.stringify(b);
  get(b, 'r').x = 70; get(b, 'r').w = 150; c.settle(b.els);
  const moved = JSON.stringify(b);
  assert.notEqual(moved, before);
  const undone = JSON.parse(before); c.cleanBoard(undone); c.settle(undone.els);
  assert.equal(JSON.stringify(undone), before);
  const redone = JSON.parse(moved); c.cleanBoard(redone); c.settle(redone.els);
  assert.equal(JSON.stringify(redone), moved);
});

/* ---------- unusual boards (T016) ---------- */
test('an arrow with both ends on the same object works and survives', () => {
  const b = world([E_EDGE, { to: 'r', kind: 'spot', u: 0, v: 0 }], [[150, 90]], [[100, 30], [0, 0]]);
  const r = get(b, 'r'); r.x = 30; r.w = 140; c.settle(b.els);
  const a = get(b, 'a');
  near(tip(a, 0), [170, 30]); near(tip(a, 1), [30, 0]);
});

test('an arrow to an object inside another keeps both ends', () => {
  const objs = [rect('r', 0, 0, 400, 300), rect('q', 100, 100, 60, 40)];
  const b = world([{ to: 'r', kind: 'edge', u: 0, v: 0.5 }, { to: 'q', kind: 'spot', u: 0.5, v: 0.5 }], [], [[0, 150], [130, 120]], objs);
  get(b, 'r').x = 50; c.settle(b.els);
  near(tip(get(b, 'a'), 0), [50, 150]);
  assert.equal(get(b, 'a').ends[1].to, 'q');
});

test('an arrow on a group member and on a note-like object holds as for any object', () => {
  const objs = [rect('r', 0, 0, 100, 60, { g: 'grp' }), rect('q', 300, 0, 100, 60, { g: 'grp', type: 'sticky' })];
  const b = world([E_EDGE, { to: 'q', kind: 'spot', u: 0.5, v: 0.5 }], [], [[100, 30], [350, 30]], objs);
  objs.forEach((o) => { const e = get(b, o.id); e.x += 25; });
  c.settle(b.els);
  near(tip(get(b, 'a'), 0), [125, 30]); near(tip(get(b, 'a'), 1), [375, 30]);
});

test('an object resized to nothing or sent far away leaves finite numbers', () => {
  const b = world([E_EDGE, E_SPOT], [[110, 90]], [[100, 30], [25, 45]]), r = get(b, 'r');
  r.w = 0; r.h = 0; c.settle(b.els);
  get(b, 'a').pts.forEach((p) => p.forEach((n) => assert.ok(Number.isFinite(n))));
  r.x = 1e7; r.y = -1e7; r.w = 100; r.h = 60; c.settle(b.els);
  get(b, 'a').pts.forEach((p) => p.forEach((n) => assert.ok(Number.isFinite(n))));
  assert.equal(get(b, 'a').bends.length, 1);
});

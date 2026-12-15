/* lines and arrows that hold on to objects, arrowheads, and writing on lines */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('vm');
const { source, plain } = require('./helpers');

const window = {};
vm.runInContext(source('canvas-editor.js'), vm.createContext({ window, document: { createElement: () => ({ getContext: () => null }) } }));
const c = window.WDCanvas._t;
const T = c.theme({ ink: '#000', cardBg: '#fff' });

const box = (id, x, y, w, h, extra) => Object.assign({ id, type: 'rect', x, y, w: w || 100, h: h || 60, text: '', color: 'none', stroke: '' }, extra);
const arrow = (id, x0, y0, x1, y1, extra) => Object.assign({ id, type: 'arrow', x: x0, y: y0, w: Math.abs(x1 - x0), h: Math.abs(y1 - y0), pts: [[0, 0], [x1 - x0, y1 - y0]], text: '', color: 'none', stroke: '' }, extra);
/* where the two ends are drawn */
const ends = (e) => { const a = e.pts[0], b = e.pts[e.pts.length - 1]; return [e.x + a[0], e.y + a[1], e.x + b[0], e.y + b[1]].map((n) => Math.round(n * 10) / 10 + 0).join(); };
const bind = (els, x, y, ox, oy) => plain(c.bindingAt(els, x, y, ox, oy, 12));

test('a tip near the side of an object is pinned there, drawn to the middle of the side', () => {
  const els = [box('a', 0, 0)];
  assert.deepEqual(bind(els, 106, 33, 400, 30), { id: 'a', u: 1, v: 0.5 });
  assert.deepEqual(bind(els, 98, 8, 400, 30), { id: 'a', u: 1, v: 8 / 60 });
  assert.deepEqual(bind(els, 52, -9, 400, 30), { id: 'a', u: 0.5, v: 0 });
});

test('a tip well inside an object floats, and one far from everything holds nothing', () => {
  const els = [box('a', 0, 0, 200, 200)];
  assert.deepEqual(bind(els, 90, 110, 400, 100), { id: 'a' });
  assert.equal(bind(els, 240, 100, 400, 100), null);
});

test('every kind of object can be held, but not lines or drawings', () => {
  for (const type of ['rect', 'ellipse', 'diamond', 'sticky', 'text', 'image', 'code']) assert.equal(bind([box('a', 0, 0, 100, 60, { type })], 100, 30, 400, 30).id, 'a', type);
  assert.equal(bind([arrow('l', 0, 0, 100, 0), arrow('p', 0, 0, 100, 0, { type: 'pen' })], 50, 0, 400, 0), null);
});

test('the pinned spot lies on the outline of round and pointed shapes', () => {
  for (const [type, x, y] of [['ellipse', 84, 16], ['diamond', 76, 24]]) {
    const a = box('a', 0, 0, 100, 100, { type }), b = bind([a], x, y, 400, 0);
    const p = c.pinPoint(a, b), q = c.edgePoint(a, p[0], p[1]);
    assert.ok(Math.hypot(p[0] - q.x, p[1] - q.y) < 0.5, type);
  }
});

test('a shape that the whole line lies within is not held, so drawing inside a frame works', () => {
  const frame = box('frame', 0, 0, 600, 400), inner = box('in', 300, 100);
  assert.equal(bind([frame, inner], 50, 50, 200, 200), null);
  assert.equal(bind([frame, inner], 300, 130, 50, 130).id, 'in');
  assert.equal(bind([frame, inner], 50, 130, 300, 130), null);
});

test('the topmost object wins', () => {
  assert.equal(bind([box('under', 0, 0), box('over', 0, 0)], 100, 30, 400, 30).id, 'over');
});

test('both ends follow the objects they hold', () => {
  const a = box('a', 0, 0), b = box('b', 300, 0), l = arrow('l', 100, 30, 300, 30, { b0: { id: 'a', u: 1, v: 0.5 }, b1: { id: 'b', u: 0, v: 0.5 } });
  const els = [a, b, l];
  assert.equal(c.settle(els), false);
  b.y = 200;
  assert.equal(c.settle(els), true);
  assert.equal(ends(l), '100,30,300,230');
  a.x = -50; a.y = 10;
  c.settle(els);
  assert.equal(ends(l), '50,40,300,230');
  assert.equal(c.settle(els), false);
});

test('a floating end stays on the side facing the other end', () => {
  const a = box('a', 0, 0), b = box('b', 300, 0), l = arrow('l', 50, 30, 350, 30, { b0: { id: 'a' }, b1: { id: 'b' } });
  const els = [a, b, l];
  c.settle(els);
  assert.equal(ends(l), '100,30,300,30');
  b.x = 0; b.y = 300;
  c.settle(els);
  assert.equal(ends(l), '50,60,50,300');
});

test('a free end stays where it is, and a line follows like an arrow', () => {
  const a = box('a', 0, 0), l = arrow('l', 100, 30, 250, 90, { type: 'line', b0: { id: 'a', u: 1, v: 0.5 } });
  a.y = 100;
  c.settle([a, l]);
  assert.equal(ends(l), '100,130,250,90');
});

test('a held spot keeps its place when the object is resized or turned', () => {
  const a = box('a', 0, 0), l = arrow('l', 100, 30, 300, 30, { b0: { id: 'a', u: 1, v: 0.5 } });
  a.w = 200; a.h = 100;
  c.settle([a, l]);
  assert.equal(ends(l), '200,50,300,30');
  a.a = Math.PI;
  c.settle([a, l]);
  assert.equal(ends(l), '0,50,300,30');
});

test('a curved arrow keeps its curve while its objects move', () => {
  const a = box('a', 0, 0), b = box('b', 300, 0), l = arrow('l', 100, 30, 300, 30, { cp: [100, -80], b0: { id: 'a', u: 1, v: 0.5 }, b1: { id: 'b', u: 0, v: 0.5 } });
  c.settle([a, b, l]);
  assert.equal(c.settle([a, b, l]), false);
  a.y += 100; b.y += 100;
  c.settle([a, b, l]);
  assert.deepEqual(plain([l.x + l.cp[0], l.y + l.cp[1]]), [200, 50]);
});

test('deleting a held object lets go of it and leaves the arrow where it was', () => {
  const l = arrow('l', 100, 30, 300, 30, { b0: { id: 'gone' } });
  assert.equal(c.settle([l]), true);
  assert.equal(l.b0, undefined);
  assert.equal(ends(l), '100,30,300,30');
});

test('moving an arrow away on its own lets go; moving it with an object does not', () => {
  const make = () => arrow('l', 100, 30, 300, 30, { b0: { id: 'a' }, b1: { id: 'b' } });
  const alone = make(); c.loosen([alone], ['l']);
  assert.deepEqual([alone.b0, alone.b1], [undefined, undefined]);
  const together = make(); c.loosen([together], ['l', 'a']);
  assert.deepEqual(plain([together.b0, together.b1]), [{ id: 'a' }, { id: 'b' }]);
  const untouched = make(); c.loosen([untouched], ['a']);
  assert.equal(untouched.b0.id, 'a');
});

test('copies hold the copies; a copied arrow on its own holds nothing', () => {
  const els = [arrow('l2', 0, 0, 1, 1, { b0: { id: 'a', u: 1, v: 0 }, b1: { id: 'b' } })];
  c.rebind(els, { a: 'a2' });
  assert.deepEqual(plain(els[0].b0), { id: 'a2', u: 1, v: 0 });
  assert.equal(els[0].b1, undefined);
});

test('only lines and arrows may hold things, and only things that exist', () => {
  const el = (extra) => c.cleanEl(Object.assign({ id: 'x', type: 'arrow', x: 0, y: 0, w: 1, h: 1 }, extra));
  assert.deepEqual(plain(el({ b0: { id: 'a', u: 7, v: -1, other: 1 } }).b0), { id: 'a', u: 1, v: 0 });
  assert.deepEqual(plain(el({ b1: { id: 'a', u: 'no' } }).b1), { id: 'a' });
  for (const bad of [null, 'a', {}, { id: 5 }, { id: '"><x' }, { id: 'x' }]) assert.equal(el({ b0: bad }).b0, undefined, JSON.stringify(bad));
  assert.equal(el({ type: 'rect', b0: { id: 'a' } }).b0, undefined);
  assert.equal(el({ bow: 'wide' }).bow, undefined);
  const board = c.cleanBoard({ els: [box('a', 0, 0), box('a', 5, 5), arrow('l', 0, 0, 1, 1, { b0: { id: 'a' }, b1: { id: 'nobody' } })], links: [] });
  assert.equal(board.els[2].b0.id, 'a');
  assert.equal(board.els[2].b1, undefined);
});

test('an older connector becomes an arrow drawn in the same place', () => {
  const a = box('a', 0, 0), b = box('b', 300, 200);
  for (const link of [['a', 'b'], ['a', 'b', [40, -30]]]) {
    const g = c.linkGeom(a, b, link[2]), e = c.adoptLink(link, a, b);
    const want = g.slice(0, 4).map((n) => Math.round(n * 10) / 10).join();
    assert.equal(ends(e), want);
    c.settle([a, b, e]);
    assert.equal(ends(e), want);
    assert.equal(e.type, 'arrow');
    if (link[2]) assert.deepEqual(plain([e.x + e.cp[0], e.y + e.cp[1]].map(Math.round)), plain([g[4], g[5]].map(Math.round)));
  }
});

const draw = (e, editing) => { const defs = {}; return { svg: c.renderEl(e, T, editing, defs), defs: Object.values(defs).join('') }; };
const heads = (svg) => (svg.match(/<path /g) || []).length - 1;

test('an arrow can have a head at one end or both', () => {
  assert.equal(heads(draw(arrow('l', 0, 0, 200, 0)).svg), 1);
  const both = draw(arrow('l', 0, 0, 200, 0, { ah0: 'arrow' })).svg;
  assert.equal(heads(both), 2);
  assert.match(both, /L0 0L/);
  assert.match(both, /L200 0L/);
});

test('text on a line is centred on it, and the line breaks around it', () => {
  for (const type of ['line', 'arrow']) {
    const { svg, defs } = draw(arrow('l', 0, 0, 200, 100, { type, text: 'sends <events>', fs: 20 }));
    assert.match(svg, /text-anchor="middle"/);
    assert.match(svg, /<tspan x="100"/);
    assert.match(svg, /sends &lt;events&gt;/);
    assert.match(svg, /mask="url\(#cvlbll\)"/);
    assert.match(defs, /<mask id="cvlbll"/);
  }
  assert.doesNotMatch(draw(arrow('l', 0, 0, 200, 100, { text: 'x' }), 'l').svg, /<text|mask/);
  assert.doesNotMatch(draw(arrow('l', 0, 0, 200, 100, { type: 'pen', text: 'x' })).svg, /<text/);
});

test('the words on a line can be clicked and are kept in exports', () => {
  const e = arrow('l', 0, 0, 200, 0, { text: 'a rather wide label', fs: 20 });
  assert.equal(c.hitTest(e, 100, 10, 2, T), true);
  assert.equal(c.hitTest(arrow('l', 0, 0, 200, 0), 100, 10, 2, T), false);
  assert.ok(c.drawnBounds([e]).h >= 25);
});

test('text bound to an imported arrow is written on it', () => {
  const r = c.fromExcalidraw([{ id: 'l', type: 'arrow', x: 0, y: 0, width: 100, height: 0, points: [[0, 0], [100, 0]] }, { id: 't', type: 'text', containerId: 'l', text: 'calls', x: 0, y: 0, width: 10, height: 10 }]);
  assert.equal(r.els.length, 1);
  assert.equal(r.els[0].text, 'calls');
});

test('an arrowhead points along the last piece that has a length, also with bends stacked on the end (spec 012)', () => {
  const T2 = c.theme({ ink: '#000', cardBg: '#fff' });
  const head = (pts) => { const e = arrow('h', 0, 0, 200, 0, { pts, ah1: 'arrow' }); const defs = {}; return c.renderEl(e, T2, null, defs); };
  const plainHead = head([[0, 0], [100, 0], [200, 0]]);
  const stacked = head([[0, 0], [100, 0], [200, 0], [200, 0], [200, 0]]);
  assert.ok(!/NaN/.test(stacked), 'no NaN in the drawing');
  const strip = (h) => h.replace(/<path d="M[^"]*"[^>]*stroke-dasharray[^>]*>/g, '');
  assert.equal((stacked.match(/<path/g) || []).length, (plainHead.match(/<path/g) || []).length);
  /* the head's wings sit at the same place as for the plain arrow */
  const wings = (h) => (h.match(/d="(M[^"]*)"/g) || []).pop();
  assert.equal(wings(stacked), wings(plainHead));
});

test('a held end follows its object and the bends stay where they were drawn (spec 012)', () => {
  const els = [box('a', 0, 0), box('b', 400, 0), arrow('x', 100, 30, 400, 30, { b0: { id: 'a' }, b1: { id: 'b' }, pts: [[0, 0], [100, -60], [300, 0]] })];
  c.syncArrow(els[2], () => ({ '~a': els[0], '~b': els[1] }));
  const bend = [els[2].x + els[2].pts[1][0], els[2].y + els[2].pts[1][1]];
  els[1].y += 120;
  c.settle(els);
  const x = els[2];
  assert.deepEqual([x.x + x.pts[1][0], x.y + x.pts[1][1]], bend);
  assert.deepEqual(plain(x.bends), plain(x.pts.slice(1, -1)));
});

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('vm');
const { source, plain } = require('./helpers');

const window = {};
vm.runInContext(source('canvas-editor.js'), vm.createContext({ window, document: { createElement: () => ({ getContext: () => null }) } }));
const c = window.WDCanvas._t;
const T = c.theme({ ink: '#000', cardBg: '#fff' });
const render = (els) => { const defs = {}; return els.map((e) => c.renderEl(e, T, null, defs)).join('') + Object.values(defs).join(''); };
const BAD = '"/><image href="x" onerror="alert(1)"/><path d="';
/** Only ever the tags the editor itself draws. */
function assertSafe(svg) {
  assert.doesNotMatch(svg, /<(image|script|foreignObject|a|img|iframe)\b/i);
  assert.doesNotMatch(svg, /\son[a-z]+\s*=/i);
  assert.doesNotMatch(svg, /url\((?!#)/i);
}

const FIELDS = ['strokeColor', 'backgroundColor', 'fillStyle', 'strokeWidth', 'strokeStyle', 'opacity', 'roughness', 'seed', 'angle', 'x', 'y', 'width', 'height', 'fontSize', 'fontFamily', 'startArrowhead', 'endArrowhead', 'text', 'points', 'id', 'groupIds'];
for (const type of ['rectangle', 'ellipse', 'diamond', 'arrow', 'line', 'freedraw', 'text']) {
  test(`an imported ${type} cannot add markup`, () => {
    for (const field of FIELDS) {
      const x = { type, id: 'a', x: 1, y: 1, width: 40, height: 40, points: [[0, 0], [10, 10]], backgroundColor: '#fff', fillStyle: 'hachure' };
      x[field] = field === 'points' ? [[BAD, BAD], [BAD, 1]] : field === 'groupIds' ? [BAD] : BAD;
      const els = c.fromExcalidraw([x]).els;
      const svg = render(els);
      assertSafe(field === 'text' ? svg.replace(/>[^<]*</g, '><') : svg);
    }
  });
}

test('a board file or backup cannot add markup', () => {
  for (const field of ['id', 'color', 'stroke', 'fillStyle', 'sw', 'dash', 'op', 'rough', 'seed', 'ff', 'fs', 'a', 'x', 'y', 'w', 'h', 'lang', 'cfs', 'cth', 'ah0', 'ah1', 'cp', 'pts', 'g']) {
    for (const type of ['rect', 'sticky', 'text', 'arrow', 'line', 'pen', 'code']) {
      const e = { id: 'e1', type, x: 0, y: 0, w: 100, h: 80, text: 'hi', color: 'sky', fillStyle: 'dots', pts: [[0, 0], [50, 50]] };
      e[field] = field === 'pts' ? [[BAD, 0], [1, BAD]] : field === 'cp' ? [BAD, BAD] : BAD;
      const board = { els: [e, null, { type: BAD }], links: [['e1', 'e1', [BAD, 1]], null, [BAD]] };
      c.cleanBoard(board);
      assert.equal(board.els.length, 1);
      assertSafe(render(board.els));
    }
  }
});

test('names borrowed from JavaScript objects are not treated as colours or themes', () => {
  const board = { els: [{ id: 'a', type: 'code', x: 0, y: 0, w: 200, h: 100, text: 'x', cth: 'constructor', color: 'constructor', ff: 'toString' }], links: [] };
  c.cleanBoard(board);
  assert.doesNotMatch(render(board.els), /function|undefined|NaN/);
});

test('cleaning keeps a normal board unchanged', () => {
  const els = [
    { id: 'eab12', type: 'rect', x: 10.5, y: -3, w: 160, h: 90, text: 'Hello', color: '#7950f288', stroke: '#e03131', fillStyle: 'cross', sw: 2, dash: 'dashed', op: 80, rough: 1, seed: 99, ff: 'hand', fs: 20, g: 'gab12', a: 0.5 },
    { id: 'eab13', type: 'arrow', x: 0, y: 0, w: 5, h: 5, text: '', color: 'none', stroke: '', pts: [[0, 0], [5, 5]], cp: [2, 1], ah0: '', ah1: 'triangle', smooth: true },
    { id: 'eab14', type: 'code', x: 0, y: 0, w: 300, h: 200, text: 'a\n b', lang: 'py', cfs: 15, cth: 'nord', color: 'none', stroke: '' },
  ];
  const board = { els: JSON.parse(JSON.stringify(els)), links: [['eab12', 'eab14'], ['eab12', 'eab13', [4, -2]]] };
  c.cleanBoard(board);
  /* an arrow also gets its ends, bends and fingerprint (spec 011); everything else is as it was */
  const arrow = board.els.find((e) => e.type === 'arrow');
  assert.equal(arrow.ends.length, 2);
  delete arrow.ends; delete arrow.bends; delete arrow.lf;
  assert.deepEqual(plain(board), { els, links: [['eab12', 'eab14'], ['eab12', 'eab13', [4, -2]]] });
});

test('rotated shapes are hit and measured where they are drawn', () => {
  // a long thin bar turned a quarter turn: drawn upright around (100, 5)
  const bar = { id: 'a', type: 'rect', x: 0, y: 0, w: 200, h: 10, a: Math.PI / 2, color: 'sky', text: '' };
  assert.equal(c.hitTest(bar, 100, 90, 2, T), true);
  assert.equal(c.hitTest(bar, 10, 5, 2, T), false);
  const box = c.drawnBounds([bar]);
  assert.deepEqual([box.x, box.y, box.w, box.h].map(Math.round), [95, -95, 10, 200]);
  const line = { id: 'b', type: 'line', x: 0, y: 0, w: 200, h: 0, pts: [[0, 0], [200, 0]], a: Math.PI / 2 };
  assert.equal(c.hitTest(line, 100, 90, 2, T), true);
});

/* ---------- layers. Elements are listed bottom first, as they are drawn. "b:g" is element b in group g. ---------- */
const make = (spec) => spec.split(' ').map((s) => { const [id, g] = s.split(':'); return Object.assign({ id, type: 'rect', x: 0, y: 0, w: 10, h: 10 }, g ? { g } : {}); });
const show = (els) => (els ? els.map((e) => e.id + (e.g ? ':' + e.g : '')).join(' ') : els);

test('a group is listed together, where its topmost member is', () => {
  assert.equal(show(c.arrange(make('a:g b c:g d'))), 'b a:g c:g d');
});

test('forward and backward step over a whole group', () => {
  assert.equal(show(c.stepLayers(make('a b:g c:g d'), ['a'], 'forward')), 'b:g c:g a d');
  assert.equal(show(c.stepLayers(make('a b:g c:g d'), ['d'], 'backward')), 'a d b:g c:g');
  assert.equal(show(c.stepLayers(make('a b:g c:g d'), ['b', 'c'], 'forward')), 'a d b:g c:g');
});

test('one member of a group moves only inside it', () => {
  assert.equal(show(c.stepLayers(make('a b:g c:g d:g e'), ['b'], 'front')), 'a c:g d:g b:g e');
  assert.equal(show(c.stepLayers(make('a b:g c:g e'), ['c'], 'forward')), 'a b:g c:g e');
});

test('to front, to back, and several at once', () => {
  assert.equal(show(c.stepLayers(make('a b c d'), ['a', 'c'], 'front')), 'b d a c');
  assert.equal(show(c.stepLayers(make('a b c d'), ['b', 'd'], 'back')), 'b d a c');
  assert.equal(show(c.stepLayers(make('a b c d'), ['a', 'b'], 'forward')), 'c a b d');
});

test('dragging places layers above or below another', () => {
  assert.equal(show(c.moveLayers(make('a b c'), ['a'], { id: 'c', place: 'above' })), 'b c a');
  assert.equal(show(c.moveLayers(make('a b c'), ['c'], { id: 'a', place: 'below' })), 'c a b');
  assert.equal(show(c.moveLayers(make('a b c d'), ['d', 'b'], { id: 'a', place: 'below' })), 'b d a c');
  assert.equal(show(c.moveLayers(make('a b c'), ['c'], { end: true })), 'c a b');
});

test('dragging into a group joins it, and out of it leaves it', () => {
  assert.equal(show(c.moveLayers(make('a b:g c:g d'), ['d'], { group: 'g', place: 'into' })), 'a b:g c:g d:g');
  assert.equal(show(c.moveLayers(make('a b:g c:g d'), ['a'], { id: 'b', place: 'above' })), 'b:g a:g c:g d');
  assert.equal(show(c.moveLayers(make('a:g b:g c:g d'), ['b'], { id: 'd', place: 'above' })), 'a:g c:g d b');
});

test('a group left with one member is no longer a group', () => {
  assert.equal(show(c.moveLayers(make('a b:g c:g'), ['c'], { id: 'a', place: 'below' })), 'c a b');
});

test('a whole group moves together and stays a group', () => {
  assert.equal(show(c.moveLayers(make('a b:g c:g d'), ['b', 'c'], { id: 'd', place: 'above' })), 'a d b:g c:g');
  assert.equal(show(c.moveLayers(make('a b:g c:g d'), ['b', 'c'], { id: 'a', place: 'below' })), 'b:g c:g a d');
});

test('a drag that changes nothing says so, and never alters the original', () => {
  const els = make('a b:g c:g d');
  assert.equal(c.moveLayers(els, ['a'], { id: 'a', place: 'above' }), null);
  assert.equal(c.moveLayers(els, ['d'], { id: 'c', place: 'above' }) !== null, true);
  assert.equal(c.moveLayers(els, ['a'], { group: 'g', place: 'below' }), null);
  assert.equal(c.moveLayers(els, ['b', 'c'], { group: 'g', place: 'into' }), null);
  c.moveLayers(els, ['d'], { group: 'g', place: 'into' });
  assert.equal(show(els), 'a b:g c:g d');
});

/* a group's name is kept on its members, so it travels with them */
const named = () => make('a b:g c:g d:h e:h').map((e) => Object.assign(e, e.g ? { gn: e.g === 'g' ? 'Header' : 'Footer' } : {}));
const withNames = (els) => els.map((e) => e.id + (e.gn ? '=' + e.gn : '')).join(' ');

test('a layer takes the name of the group it joins, and drops it on leaving', () => {
  assert.equal(withNames(c.moveLayers(named(), ['a'], { group: 'g', place: 'into' })), 'b=Header c=Header a=Header d=Footer e=Footer');
  assert.equal(withNames(c.moveLayers(named(), ['d'], { id: 'b', place: 'above' })), 'a b=Header d=Header c=Header e');
  assert.equal(withNames(c.moveLayers(named(), ['c'], { id: 'a', place: 'below' })), 'c a b d=Footer e=Footer');
});

test('moving a whole group keeps its name', () => {
  assert.equal(withNames(c.moveLayers(named(), ['b', 'c'], { id: 'a', place: 'below' })), 'b=Header c=Header a d=Footer e=Footer');
});

test('group names are kept only on grouped elements, as short text', () => {
  const el = (extra) => c.cleanEl(Object.assign({ id: 'x', type: 'rect', x: 0, y: 0, w: 1, h: 1 }, extra));
  assert.equal(el({ g: 'g1', gn: 'Title' }).gn, 'Title');
  assert.equal(el({ gn: 'Title' }).gn, undefined);
  assert.equal(el({ g: 'g1', gn: { a: 1 } }).gn, undefined);
  assert.equal(el({ g: 'g1', gn: '   ' }).gn, undefined);
  assert.equal(el({ g: 'g1', gn: 'x'.repeat(500) }).gn.length, 80);
});

const el = (extra) => c.cleanEl(Object.assign({ id: 'x', type: 'rect', x: 0, y: 0, w: 1, h: 1 }, extra));

test('a part name (dk) is kept when it is short and plain, and dropped otherwise', () => {
  assert.equal(el({ dk: 'svc.api-1_a' }).dk, 'svc.api-1_a');
  for (const bad of ['', 'has space', 'a'.repeat(61), '<b>', 5, null, {}]) assert.equal(el({ dk: bad }).dk, undefined, JSON.stringify(bad));
  assert.equal(el({ dk: 'a'.repeat(60) }).dk.length, 60);
});

test('a copy of a named part gets a new name; unnamed parts stay unnamed', () => {
  const [a, b] = c.copyEls([el({ id: 'a', dk: 'api' }), el({ id: 'b' })]);
  assert.match(a.dk, c.SAFE_DK);
  assert.notEqual(a.dk, 'api');
  assert.equal(b.dk, undefined);
});

test('a library group keeps its mark only while it is a group; ungrouped parts lose it', () => {
  const { cleanEl } = c;
  const base = { id: 'a', type: 'rect', x: 0, y: 0, w: 10, h: 10 };
  assert.equal(cleanEl(Object.assign({}, base, { g: 'g1', gn: 'Server', gs: 'library' })).gs, 'library');
  assert.equal(cleanEl(Object.assign({}, base, { gs: 'library' })).gs, undefined);
  assert.equal(cleanEl(Object.assign({}, base, { g: 'g1', gs: 'other' })).gs, undefined);
});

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

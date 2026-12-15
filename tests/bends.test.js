// Bends on lines and arrows (spec 012): the helpers that add, move, remove and snap them, and what they leave in step.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { source, plain } = require('./helpers');

const window = {};
vm.runInContext(source('canvas-editor.js'), vm.createContext({ window, document: { createElement: () => ({ getContext: () => null }) } }));
const c = window.WDCanvas._t;
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'bent-boards.json'), 'utf8'));
const copy = (x) => JSON.parse(JSON.stringify(x));
const open = () => { const b = copy(fixture); c.cleanBoard(b); c.settle(b.els); return b; };
const get = (b, id) => b.els.find((e) => e.id === id);
const straight = (extra) => Object.assign({ id: 'a', type: 'arrow', x: 100, y: 100, w: 200, h: 0, pts: [[0, 0], [200, 0]], text: '', color: 'none', stroke: '', sw: 2 }, extra);
const abs = (e) => e.pts.map((p) => [e.x + p[0], e.y + p[1]]);

test('a click on the line finds the nearest piece and its place', () => {
  const e = straight({ pts: [[0, 0], [100, 0], [100, 100]], h: 100, w: 100 });
  const first = c.lineHit(e, 150, 103, 6);
  assert.equal(first.seg, 0); assert.equal(first.x, 150); assert.equal(first.y, 100);
  const second = c.lineHit(e, 203, 150, 6);
  assert.equal(second.seg, 1); assert.equal(second.x, 200); assert.equal(second.y, 150);
  assert.equal(c.lineHit(e, 150, 140, 6), null, 'beside the line');
});

test('a bend is added on the piece that was clicked, in order, and the arrow stays in step', () => {
  const b = open(), e = get(b, 'free2');
  const i = c.bendInsert(e, 200, 382, b.els);
  assert.equal(i, 3, 'between the third and fourth points');
  assert.deepEqual(plain(e.pts[3]), [150, 82]);
  assert.equal(e.pts.length, 5);
  assert.deepEqual(plain(e.bends), plain(e.pts.slice(1, -1)), 'bends follow pts');
  assert.equal(e.lf.split(String.fromCharCode(30)).length >= 1, true);
});

test('adding a bend to a curved arrow takes the curve away and puts the bend between its two ends', () => {
  const e = get(open(), 'curved');
  assert.ok(e.cp);
  const i = c.bendInsert(e, 50 + 100, 550 - 30, []);
  assert.equal(i, 1);
  assert.equal(e.cp, undefined); assert.equal(e.bow, undefined);
  assert.deepEqual(plain(e.pts.map((p) => p.length)), [2, 2, 2]);
});

test('an arrow smoothed by an import becomes sharp when it gets a bend', () => {
  const e = get(open(), 'smooth4');
  assert.equal(e.smooth, true);
  c.bendInsert(e, 50 + 30, 650 + 20, []);
  assert.equal(e.smooth, undefined);
});

test('no more than 50 bends are added (FR-018)', () => {
  const e = straight({ pts: [[0, 0], [200, 0]] });
  let added = 0;
  for (let n = 0; n < 60; n++) if (c.bendInsert(e, 100 + (n % 190) + 1, 100, []) >= 0) added++;
  assert.equal(added, 50);
  assert.equal(e.pts.length, 52);
  assert.equal(c.bendInsert(e, 150, 100, []), -1);
});

test('a bend can be found near a point, the last of two stacked ones first', () => {
  const e = straight({ pts: [[0, 0], [100, 0], [100, 0], [200, 0]] });
  assert.equal(c.bendNear(e, 200, 100, 5), 2);
  assert.equal(c.bendNear(e, 250, 100, 5), -1);
});

test('a bend is moved and the box follows', () => {
  const e = straight({ pts: [[0, 0], [100, 0], [200, 0]] });
  assert.equal(c.bendMove(e, 1, 200, 160, []), true);
  assert.deepEqual(plain(e.pts[1]), [100, 60]);
  assert.equal(e.h, 60);
  assert.equal(c.bendMove(e, 0, 0, 0, []), false, 'the ends are not bends');
  assert.equal(c.bendMove(e, 2, 0, 0, []), false);
});

test('a bend is removed, the last one leaves a single straight arrow, the ends stay', () => {
  const e = straight({ pts: [[0, 0], [100, 40], [200, 0]] });
  assert.equal(c.bendRemove(e, 0, []), false);
  assert.equal(c.bendRemove(e, 2, []), false);
  assert.equal(c.bendRemove(e, 1, []), true);
  assert.deepEqual(plain(e.pts), [[0, 0], [200, 0]]);
  assert.equal(e.h, 0);
});

test('a plain line takes bends just like an arrow', () => {
  const e = get(open(), 'line1');
  assert.equal(c.bendInsert(e, 50 + 140, 450 + 60, []), 2);
  assert.equal(e.pts.length, 4);
});

test('a pen stroke is not bent', () => {
  const e = get(open(), 'pen1');
  assert.equal(c.canBend(e), false);
  assert.equal(c.bendInsert(e, 5, 905, []), -1);
});

test('Shift lines a bend up with its neighbours when it is near, and leaves it alone when it is not', () => {
  const e = straight({ pts: [[0, 0], [100, 50], [200, 0]] }); /* neighbours at x 100 and 300, y 100 */
  assert.deepEqual(plain(c.bendSnap(e, 1, 297, 187, 8)), [300, 187], 'x lines up with the far end');
  assert.deepEqual(plain(c.bendSnap(e, 1, 250, 103, 8)), [250, 100], 'y lines up with both neighbours');
  assert.deepEqual(plain(c.bendSnap(e, 1, 250, 187, 8)), [250, 187], 'nothing near');
  assert.deepEqual(plain(c.bendSnap(e, 1, 298, 103, 8)), [300, 100], 'both at once gives an exact corner');
});

test('moving a bend keeps older and newer forms in step, and an end held by an object keeps floating towards it', () => {
  const b = open(), e = get(b, 'tied1');
  assert.equal(c.bendMove(e, 1, 100 + 300, 30 + 0, b.els), true);
  assert.deepEqual(plain(e.bends), plain(e.pts.slice(1, -1)));
  assert.ok(e.b0 && e.b1, 'still tied at both ends');
  assert.equal(c.settle(b.els) || true, true);
  assert.deepEqual(plain(e.bends), plain(e.pts.slice(1, -1)), 'settle changes nothing in the bends');
});

test('editing leaves other arrows and every other field alone', () => {
  const b = open(), before = copy(get(b, 'many60'));
  c.bendInsert(get(b, 'free2'), 200, 382, b.els);
  assert.deepEqual(plain(get(b, 'many60')), plain(before));
});

test('a board with bends comes through cleanBoard with every arrow as drawn (spec 011 repair holds for editing)', () => {
  const b = open();
  assert.equal(get(b, 'free2').pts.length, 4);
  assert.equal(get(b, 'tied1').pts.length, 4);
  assert.equal(get(b, 'line1').pts.length, 3);
  assert.ok(get(b, 'curved').cp, 'a curve is left as it was on load');
  assert.equal(get(b, 'smooth4').smooth, true, 'a smooth import is left as it was on load');
  assert.equal(get(b, 'many60').pts.length, 60, 'pts are not cut on load');
  assert.ok(get(b, 'many60').bends.length <= 50, 'bends are capped at 50 by spec 011');
});

test('a copy of an arrow keeps its bends and is not tied to the original', () => {
  const b = open();
  const copy2 = c.copyEls([get(b, 'free2')])[0];
  assert.deepEqual(plain(copy2.pts), plain(get(b, 'free2').pts));
  copy2.pts[1][0] += 50;
  assert.notDeepEqual(plain(copy2.pts), plain(get(b, 'free2').pts));
});

test('a bend survives the board being written and read again', () => {
  const b = open();
  c.bendInsert(get(b, 'free2'), 200, 382, b.els);
  const again = copy(b); c.cleanBoard(again);
  assert.deepEqual(plain(get(again, 'free2').pts), plain(get(b, 'free2').pts));
  assert.deepEqual(plain(get(again, 'free2').bends), plain(get(b, 'free2').bends));
});

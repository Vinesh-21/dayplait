// Diagrams from a description: checking, layout, elements and the board check.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { source, plain } = require('./helpers');

const window = {};
const ctx = vm.createContext({ window, document: { createElement: () => ({ getContext: () => null }) } });
vm.runInContext(source('canvas-editor.js'), ctx);
vm.runInContext(source('diagram.js'), ctx);
const D = window.WDDiagram, cv = window.WDCanvas._t;
const dir = path.join(__dirname, 'fixtures', 'diagrams');
const fixtures = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => ({ name: f.replace('.json', ''), desc: JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) }));
const P = (key, label, extra) => Object.assign({ key, label }, extra);
const ok = (d) => D.validate(JSON.parse(JSON.stringify(d)));

test('there are twenty sample descriptions', () => { assert.equal(fixtures.length, 20); });

test('a good description is accepted and cleaned', () => {
  const r = ok({ title: ' Flow ', parts: [P('a', ' A '), P('b', 'B', { kind: 'decision' })], connections: [{ from: 'a', to: 'b', label: 'yes', style: 'dashed' }] });
  assert.equal(r.ok, true);
  assert.equal(r.description.title, 'Flow');
  assert.equal(r.description.direction, 'right');
  assert.deepEqual(plain(r.description.parts.map((p) => [p.label, p.kind])), [['A', 'step'], ['B', 'decision']]);
  assert.equal(r.description.connections[0].style, 'dashed');
});

const fault = (d, path, re) => {
  const r = ok(d);
  assert.equal(r.ok, false, JSON.stringify(d).slice(0, 80));
  const f = r.faults.find((x) => x.path === path);
  assert.ok(f, 'no fault at ' + path + ' in ' + JSON.stringify(r.faults));
  assert.match(f.problem, re);
  assert.ok(!('description' in r), 'nothing is built on a fault');
  return f;
};

test('each fault is reported with its position, the problem and a hint', () => {
  const base = () => ({ parts: [P('api', 'API'), P('db', 'DB')], connections: [] });
  fault('x', '', /must be an object/);
  fault({ parts: [] }, 'parts', /at least one part/);
  fault({}, 'parts', /must be a list/);
  fault({ parts: [P('a b', 'A')] }, 'parts[0].key', /1 to 60 letters/);
  fault({ parts: [P('a', 'A'), P('a', 'B')] }, 'parts[1].key', /two parts have the key "a"/);
  fault({ parts: [P('a', '')] }, 'parts[0].label', /needs a label/);
  fault({ parts: [P('a', 'x'.repeat(201))] }, 'parts[0].label', /at most 200/);
  fault({ parts: [P('a', 'A', { kind: 'blob' })] }, 'parts[0].kind', /not known/).hint.includes('step');
  const typo = fault({ parts: base().parts, connections: [{ from: 'api', to: 'dbb' }] }, 'connections[0].to', /no part with key "dbb"/);
  assert.equal(typo.hint, 'did you mean "db"?');
  assert.equal(fault({ parts: base().parts, connections: [{ from: 'xyz', to: 'db' }] }, 'connections[0].from', /no part/).hint, undefined);
  fault({ parts: [P('a', 'A', { group: 'nope' })], groups: [{ key: 'ops', label: 'Ops' }] }, 'parts[0].group', /no group with key "nope"/);
  assert.equal(fault({ parts: [P('a', 'A', { group: 'opz' })], groups: [{ key: 'ops', label: 'Ops' }] }, 'parts[0].group', /no group/).hint, 'did you mean "ops"?');
  fault({ parts: base().parts, connections: [{ from: 'api', to: 'db', label: 'x'.repeat(81) }] }, 'connections[0].label', /at most 80/);
  fault({ parts: base().parts, connections: [{ from: 'api', to: 'db', style: 'wavy' }] }, 'connections[0].style', /solid/);
  fault({ parts: base().parts, direction: 'up' }, 'direction', /right/);
  fault({ parts: base().parts, title: 'x'.repeat(81) }, 'title', /1 to 80/);
  fault({ parts: base().parts, groups: [{ key: 'g', label: 'G' }, { key: 'g', label: 'H' }] }, 'groups[1].key', /two groups/);
});

test('text that looks like markup is accepted as plain text', () => {
  const r = ok({ title: '<b>x</b>', parts: [P('a', '<script>alert(1)</script>')], connections: [{ from: 'a', to: 'a', label: '"/><svg onload=1>' }] });
  assert.equal(r.ok, true);
});

test('the limits are 300 parts, 600 connections and 20 groups', () => {
  const parts = (n) => Array.from({ length: n }, (_, i) => P('p' + i, 'P'));
  assert.equal(ok({ parts: parts(300) }).ok, true);
  fault({ parts: parts(301) }, 'parts', /at most 300/);
  const conns = (n) => Array.from({ length: n }, () => ({ from: 'p0', to: 'p1' }));
  assert.equal(ok({ parts: parts(2), connections: conns(600) }).ok, true);
  fault({ parts: parts(2), connections: conns(601) }, 'connections', /at most 600/);
  const groups = (n) => Array.from({ length: n }, (_, i) => ({ key: 'g' + i, label: 'G' }));
  assert.equal(ok({ parts: parts(1), groups: groups(20) }).ok, true);
  fault({ parts: parts(1), groups: groups(21) }, 'groups', /at most 20/);
});

const MIN_GAP = 24;
for (const { name, desc } of fixtures) {
  test(`fixture ${name}: drawn, readable and well formed`, () => {
    const r = D.draw(JSON.parse(JSON.stringify(desc)));
    assert.equal(r.ok, true, JSON.stringify(r.faults));
    const els = r.els, parts = els.filter((e) => e.dk && !/^gl?\./.test(e.dk));
    assert.equal(parts.length, desc.parts.length);
    assert.deepEqual(plain(parts.map((p) => p.dk).sort()), desc.parts.map((p) => p.key).sort());

    /* no overlap, and room between neighbours (FR-019) */
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
      const a = parts[i], b = parts[j];
      const apart = a.x + a.w + MIN_GAP <= b.x || b.x + b.w + MIN_GAP <= a.x || a.y + a.h + MIN_GAP <= b.y || b.y + b.h + MIN_GAP <= a.y;
      assert.ok(apart, `${a.dk} and ${b.dk} are closer than ${MIN_GAP}px`);
    }

    /* every label fits its shape, by the renderer's own wrapping */
    for (const e of parts) {
      if (e.type === 'code') continue;
      const L = cv.layoutText(e, cv.styleOf(e, { ink: '#000', card: '#fff' }));
      const usable = e.type === 'diamond' ? e.h * 0.5 : e.type === 'ellipse' ? e.h * 0.7 : e.h - (e.type === 'sticky' ? 24 : 20);
      assert.ok(L.lines.length * L.lh <= usable, `${e.dk}: ${L.lines.length} lines need ${L.lines.length * L.lh}px of ${usable}px`);
      for (const line of L.lines) assert.ok(line.length <= 31 || line.includes(' '), `${e.dk}: an unbreakable run of ${line.length} characters`);
    }

    /* every connection is bound to two existing parts, with the ends on the faces that look at each other */
    const byId = new Map(els.map((e) => [e.id, e]));
    const arrows = els.filter((e) => e.type === 'arrow');
    assert.equal(arrows.length, desc.connections ? desc.connections.length : 0);
    arrows.forEach((a) => { assert.ok(a.b0 && a.b1 && byId.has(a.b0.id) && byId.has(a.b1.id)); assert.ok(a.ah1 === 'arrow'); });
    const pairs = arrows.map((a) => byId.get(a.b0.id).dk + '>' + byId.get(a.b1.id).dk).sort();
    assert.deepEqual(plain(pairs), (desc.connections || []).map((c) => c.from + '>' + c.to).sort());

    /* ranks run in the chosen direction: a forward link ends further along than it starts */
    const horizontal = desc.direction !== 'down';
    const lay = r.layout;
    r.description.connections.forEach((c, i) => {
      const route = lay.routes[i];
      if (c.from === c.to || route.back) return;
      const A = lay.parts[c.from], B = lay.parts[c.to];
      if (A === undefined || B === undefined) return;
      const inSame = r.description.parts.find((p) => p.key === c.from).group && r.description.parts.find((p) => p.key === c.from).group === r.description.parts.find((p) => p.key === c.to).group;
      const a = horizontal ? A.x + A.w / 2 : A.y + A.h / 2, b = horizontal ? B.x + B.w / 2 : B.y + B.h / 2;
      assert.ok(b > a - 0.5 || inSame === '' , `${c.from} to ${c.to} runs against the flow`);
      if (!r.description.parts.find((p) => p.key === c.from).group || !inSame) assert.ok(b > a, `${c.from} to ${c.to} does not advance`);
    });

    /* groups hold exactly their parts */
    (desc.groups || []).forEach((g) => {
      const box = els.find((e) => e.dk === 'g.' + g.key);
      assert.ok(box && box.dash === 'dashed');
      for (const p of parts) {
        const inside = p.x >= box.x && p.y >= box.y && p.x + p.w <= box.x + box.w && p.y + p.h <= box.y + box.h;
        const touches = p.x < box.x + box.w && box.x < p.x + p.w && p.y < box.y + box.h && box.y < p.y + p.h;
        const member = desc.parts.find((q) => q.key === p.dk).group === g.key;
        assert.equal(inside, member, `${p.dk} and group ${g.key}`);
        if (!member) assert.equal(touches, false, `${p.dk} touches group ${g.key}`);
      }
      assert.ok(els.some((e) => e.dk === 'gl.' + g.key && e.text === g.label));
    });

    /* the board check finds no overlap and no label too tall */
    assert.deepEqual(plain(r.problems.filter((p) => p.kind === 'overlap' || p.kind === 'label-too-tall')), []);

    /* the same input gives the same drawing */
    const again = D.draw(JSON.parse(JSON.stringify(desc)));
    assert.deepEqual(plain(again.els), plain(els));

    /* what comes out is already clean for the editor */
    const copy = JSON.parse(JSON.stringify({ els, links: [] }));
    cv.cleanBoard(copy);
    assert.deepEqual(plain(copy.els), plain(els));
  });
}

test('only two sample drawings may have a connection that passes through a part', () => {
  const crossing = fixtures.filter(({ desc }) => D.draw(JSON.parse(JSON.stringify(desc))).problems.some((p) => p.kind === 'crosses-part')).map((f) => f.name);
  assert.deepEqual(crossing, ['03-three-group-architecture', '15-cross-group-both-ways']);
});

test('check reports overlap, a label too tall, a connection through a part and a loose part', () => {
  const el = (id, x, y, w, h, extra) => cv.cleanEl(Object.assign({ id, type: 'rect', x, y, w, h, text: id, dk: id }, extra));
  const a = el('a', 0, 0, 120, 60), b = el('b', 60, 20, 120, 60), c = el('c', 400, 0, 120, 60), mid = el('mid', 200, -10, 80, 80), loose = el('loose', 0, 300, 120, 60);
  const tall = el('tall', 0, 500, 60, 30, { text: 'many words that will not fit inside this small box at all' });
  const arrow = cv.cleanEl({ id: 'ar', type: 'arrow', x: 120, y: 30, w: 280, h: 0, pts: [[0, 0], [280, 0]], b0: { id: 'a' }, b1: { id: 'c' } });
  const kinds = D.check({ els: [a, b, c, mid, loose, tall, arrow] }).map((p) => p.kind).sort();
  /* the arrow runs through both b and mid; b, mid, loose and tall have no connection */
  assert.deepEqual(plain(kinds), ['crosses-part', 'crosses-part', 'label-too-tall', 'loose-part', 'loose-part', 'loose-part', 'loose-part', 'overlap']);
  assert.deepEqual(plain(D.check({ els: [a, c, arrow] })), []);
  assert.deepEqual(plain(D.check({ els: [a] })), []);
});

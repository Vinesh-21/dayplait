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

test('no sample drawing has a connection that passes through a part, and each says what it could not route', () => {
  const crossing = fixtures.filter(({ desc }) => D.draw(JSON.parse(JSON.stringify(desc))).problems.some((p) => p.kind === 'crosses-part')).map((f) => f.name);
  assert.deepEqual(crossing, []);
  for (const { desc } of fixtures) assert.ok(Array.isArray(D.draw(JSON.parse(JSON.stringify(desc))).routing));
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

/* ---------- reading and changing a board that exists ---------- */
const boardOf = (name, prefix) => { const f = fixtures.find((x) => x.name === name).desc; const r = D.draw(JSON.parse(JSON.stringify(f)), { prefix: prefix || 'd' }); return { name: f.title, els: plain(r.els), links: [] }; };
const spots = (b) => Object.fromEntries(b.els.map((e) => [e.id, [e.x, e.y, e.w, e.h]]));
const FLOW = '01-flow-with-decision';

test('read gives back the description a board was drawn from, with nothing moved', () => {
  const f = fixtures.find((x) => x.name === FLOW).desc, g = D.read(boardOf(FLOW));
  assert.equal(g.title, f.title);
  assert.deepEqual(plain(g.parts.map((p) => p.key)), f.parts.map((p) => p.key));
  assert.equal(g.connections.length, f.connections.length);
  assert.deepEqual(plain(g.moved), []);
  assert.deepEqual(plain(g.other), []);
  assert.ok(g.parts.every((p) => !p.hand && !p.moved));
  const kinds = Object.fromEntries(g.parts.map((p) => [p.key, p.kind]));
  f.parts.forEach((p) => assert.equal(kinds[p.key], p.kind || 'step', p.key));
});

test('groups come back with their members', () => {
  const g = D.read(boardOf('03-three-group-architecture'));
  assert.ok(g.groups.length >= 2);
  assert.ok(g.parts.some((p) => p.group));
  assert.ok(g.groups.every((x) => x.key && x.label));
});

test('a hand-drawn board gets keys from its element ids, they do not change when a label does, and loose shapes are listed under other', () => {
  const els = [
    { id: 'ea1', type: 'rect', x: 0, y: 0, w: 120, h: 60, text: 'Front', color: 'sky' },
    { id: 'eb2', type: 'ellipse', x: 300, y: 0, w: 120, h: 60, text: 'Back' },
    { id: 'ec3', type: 'arrow', x: 120, y: 30, w: 180, h: 0, pts: [[0, 0], [180, 0]], text: 'calls', b0: { id: 'ea1' }, b1: { id: 'eb2' } },
    { id: 'ed4', type: 'text', x: 0, y: 200, w: 100, h: 24, text: 'A free note' },
    { id: 'ee5', type: 'pen', x: 10, y: 300, w: 50, h: 50, pts: [[0, 0], [50, 50]] },
  ];
  const board = { name: 'Mine', els: plain(els), links: [] }, g = D.read(board);
  assert.deepEqual(plain(g.parts.map((p) => [p.key, p.hand])), [['ea1', true], ['eb2', true]]);
  assert.deepEqual(plain(g.connections), [{ from: 'ea1', to: 'eb2', label: 'calls' }]);
  assert.deepEqual(plain(g.other.map((o) => [o.kind, o.x, o.y])), [['text', 0, 200], ['pen', 10, 300]]);
  board.els[0].text = 'Front end';
  assert.equal(D.read(board).parts[0].key, 'ea1');
});

test('a copied part that repeats a key gets a number, and the same number each time', () => {
  const b = boardOf(FLOW), dup = JSON.parse(JSON.stringify(b.els.find((e) => e.dk === 'items'))); dup.id = 'copy1'; b.els.push(dup);
  const keys = D.read(b).parts.map((p) => p.key);
  assert.ok(keys.includes('items') && keys.includes('items-2'));
  assert.deepEqual(plain(D.read(b).parts.map((p) => p.key)), plain(keys));
});

test('update adds one part beside the part it joins and changes nothing else (SC-004)', () => {
  const b = boardOf(FLOW), before = spots(b), n = b.els.length;
  const r = D.update(b, { add: { parts: [{ key: 'cache', label: 'Cache' }], connections: [{ from: 'items', to: 'cache' }] }, rename: [{ key: 'items', label: 'Check the cart' }] });
  assert.equal(r.ok, true, JSON.stringify(r.faults));
  assert.equal(b.els.length, n + 2);
  b.els.slice(0, n).forEach((e) => { if (e.type !== 'arrow') assert.deepEqual([e.x, e.y, e.w, e.h], before[e.id], e.id); });
  const items = b.els.find((e) => e.dk === 'items'), cache = b.els.find((e) => e.dk === 'cache');
  assert.equal(items.text, 'Check the cart');
  assert.ok(cache.x > items.x, 'placed after the part it follows');
  assert.deepEqual(plain(r.problems.filter((p) => p.kind === 'overlap')), []);
  assert.ok(r.graph.connections.some((c) => c.from === 'items' && c.to === 'cache'));
  assert.ok(b.els.filter((e) => e.type === 'arrow').every((a) => a.b0 && a.b1));
});

test('update can connect, disconnect and remove; removing a part removes its connections', () => {
  const b = boardOf(FLOW), g0 = D.read(b), c0 = g0.connections[0];
  let r = D.update(b, { disconnect: [{ from: c0.from, to: c0.to }] });
  assert.equal(r.ok, true);
  assert.equal(r.graph.connections.length, g0.connections.length - 1);
  r = D.update(b, { connect: [{ from: c0.from, to: c0.to, label: 'again' }] });
  assert.equal(r.graph.connections.length, g0.connections.length);
  const key = g0.parts[2].key, touching = r.graph.connections.filter((c) => c.from === key || c.to === key).length;
  r = D.update(b, { remove: [key] });
  assert.equal(r.graph.parts.length, g0.parts.length - 1);
  assert.equal(r.graph.connections.length, g0.connections.length - touching);
  assert.ok(!b.els.some((e) => e.dk === key));
});

test('update says what is wrong and changes nothing when a request is faulty', () => {
  const b = boardOf(FLOW), before = JSON.stringify(b);
  const r = D.update(b, { add: { parts: [{ key: 'items', label: 'x' }, { key: 'ok', label: 'fine', group: 'nope' }], connections: [{ from: 'ok', to: 'itmes' }] }, rename: [{ key: 'ghost', label: 'x' }], remove: ['gone'], disconnect: [{ from: 'start', to: 'done' }] });
  assert.equal(r.ok, false);
  const paths = r.faults.map((f) => f.path);
  for (const p of ['add.parts[0].key', 'add.parts[1].group', 'add.connections[0].to', 'rename[0].key', 'remove[0]', 'disconnect[0]']) assert.ok(paths.includes(p), p + ' in ' + paths.join());
  assert.equal(r.faults.find((f) => f.path === 'add.connections[0].to').hint, 'did you mean "items"?');
  assert.equal(JSON.stringify(b), before);
});

test('relayout is refused after parts were moved unless force is given', () => {
  const b = boardOf(FLOW);
  assert.equal(D.update(b, { relayout: true }).ok, true);
  const part = b.els.find((e) => e.dk === 'pay'); part.x += 200; part.y += 90;
  assert.deepEqual(plain(D.read(b).moved), ['pay']);
  const r = D.update(b, { relayout: true });
  assert.equal(r.ok, false);
  assert.match(r.faults[0].problem, /pay/);
  assert.match(r.faults[0].hint, /force/);
  const f = D.update(b, { relayout: true, force: true });
  assert.equal(f.ok, true);
  assert.deepEqual(plain(f.graph.moved), []);
});

test('a part added to a group grows the group and joins it', () => {
  const b = boardOf('03-three-group-architecture'), g = D.read(b), grp = g.groups[0].key, member = g.parts.find((p) => p.group === grp).key;
  const r = D.update(b, { add: { parts: [{ key: 'extra', label: 'Extra', group: grp }], connections: [{ from: member, to: 'extra' }] } });
  assert.equal(r.ok, true, JSON.stringify(r.faults));
  assert.equal(r.graph.parts.find((p) => p.key === 'extra').group, grp);
  const rect = b.els.find((e) => e.dk === 'g.' + grp), e = b.els.find((x) => x.dk === 'extra');
  assert.ok(e.x >= rect.x && e.y >= rect.y && e.x + e.w <= rect.x + rect.w && e.y + e.h <= rect.y + rect.h, 'inside the group');
});

/* ---------- sequence diagrams and data models ---------- */
const SEQ = {
  type: 'sequence', title: 'Login',
  participants: [{ key: 'u', label: 'User' }, { key: 'w', label: 'Web app' }, { key: 'a', label: 'Auth API' }, { key: 'db', label: 'Database' }],
  messages: [{ from: 'u', to: 'w', label: 'open' }, { from: 'w', to: 'a', label: 'POST /login' }, { note: 'checks the hash', over: 'a' }, { from: 'a', to: 'db', label: 'query' }, { from: 'db', to: 'a', label: 'row', style: 'dashed' }, { from: 'a', to: 'a', label: 'verify' }, { from: 'a', to: 'w', label: 'token', style: 'dashed' }, { from: 'w', to: 'u', label: 'page', style: 'dashed' }],
};
const MODEL = {
  type: 'data-model', title: 'Shop',
  records: [{ key: 'user', label: 'User', fields: [{ name: 'id', type: 'int', key: 'pk' }, 'email'] }, { key: 'order', label: 'Order', fields: [{ name: 'id', key: 'pk' }, { name: 'user_id', key: 'fk' }] }, { key: 'item', label: 'Item', fields: ['sku'] }],
  relations: [{ from: 'user', to: 'order' }, { from: 'order', to: 'item', kind: 'many-to-many' }],
};
const drawAny = (d) => D.draw(JSON.parse(JSON.stringify(d)), { prefix: 'd' });

test('a sequence draws every participant, line and message, in the order given, with nothing overlapping', () => {
  const r = drawAny(SEQ);
  assert.equal(r.ok, true, JSON.stringify(r.faults));
  const els = plain(r.els);
  assert.equal(els.filter((e) => e.type === 'rect').length, 4);
  assert.equal(els.filter((e) => e.type === 'line').length, 4);
  assert.equal(els.filter((e) => e.type === 'arrow').length, 7);
  assert.equal(els.filter((e) => e.type === 'sticky').length, 1);
  const ys = els.filter((e) => e.type === 'arrow').map((e) => e.y);
  assert.deepEqual(ys, [...ys].sort((a, b) => a - b), 'top to bottom in the stated order');
  assert.deepEqual(plain(r.problems), []);
  const x = Object.fromEntries(els.filter((e) => e.type === 'rect').map((e) => [e.dk, e.x]));
  assert.ok(x.u < x.w && x.w < x.a && x.a < x.db);
  const open = els.find((e) => e.text === 'open'), reply = els.find((e) => e.text === 'row');
  assert.ok(open.pts[1][0] > 0 && reply.pts[1][0] < 0, 'a reply points back');
});

test('a sequence with eight messages and four participants fits the limits, and more is refused', () => {
  const big = { type: 'sequence', participants: Array.from({ length: 21 }, (_, i) => P('p' + i, 'P' + i)), messages: [] };
  assert.match(drawAny(big).faults[0].problem, /at most 20/);
  const many = { type: 'sequence', participants: [P('a', 'A'), P('b', 'B')], messages: Array.from({ length: 201 }, () => ({ from: 'a', to: 'b' })) };
  assert.match(drawAny(many).faults[0].problem, /at most 200/);
  assert.equal(drawAny({ type: 'sequence', participants: [P('a', 'A'), P('b', 'B')], messages: Array.from({ length: 200 }, () => ({ from: 'a', to: 'b' })) }).ok, true);
});

test('a bad sequence draws nothing and names the fault', () => {
  const r = drawAny({ type: 'sequence', participants: [P('a', 'A'), P('a', 'Again')], messages: [{ from: 'a', to: 'b' }, { note: '', over: 'a' }, { note: 'x', over: ['a', 'zz', 'a'] }, { from: 'a', to: 'a', style: 'wavy' }] });
  assert.equal(r.ok, false);
  const p = r.faults.map((f) => f.path);
  for (const e of ['participants[1].key', 'messages[0].to', 'messages[1].note', 'messages[2].over', 'messages[3].style']) assert.ok(p.includes(e), e + ' in ' + p.join());
  assert.equal(drawAny({ type: 'sequence', messages: [] }).faults[0].path, 'participants');
});

test('a data model draws a box per record with its fields and a bound arrow per relation', () => {
  const r = drawAny(MODEL);
  assert.equal(r.ok, true, JSON.stringify(r.faults));
  const els = plain(r.els), boxes = els.filter((e) => e.type === 'rect');
  assert.equal(boxes.length, 3);
  assert.match(boxes.find((e) => e.dk === 'user').text, /User\n.*\nPK  id: int\nemail/);
  assert.match(boxes.find((e) => e.dk === 'order').text, /FK  user_id/);
  const arrows = els.filter((e) => e.type === 'arrow');
  assert.equal(arrows.length, 2);
  assert.ok(arrows.every((a) => a.b0 && a.b1));
  assert.deepEqual(arrows.map((a) => a.text), ['1 to many', 'many to many']);
  assert.deepEqual(plain(r.problems), []);
  const ids = new Set(boxes.map((b) => b.id));
  assert.ok(arrows.every((a) => ids.has(a.b0.id) && ids.has(a.b1.id)));
});

test('a model board reads back as a graph, and a bad model draws nothing', () => {
  const b = { name: 'Shop', els: plain(drawAny(MODEL).els), links: [] }, g = D.read(b);
  assert.equal(g.parts.length, 3);
  assert.equal(g.connections.length, 2);
  const r = drawAny({ type: 'data-model', records: [{ key: 'a', label: 'A', fields: [{ name: 'x', key: 'primary' }, 7] }, { key: 'a', label: 'B' }], relations: [{ from: 'a', to: 'nope', kind: 'sideways' }] });
  assert.equal(r.ok, false);
  const p = r.faults.map((f) => f.path);
  for (const e of ['records[0].fields[0]', 'records[0].fields[1]', 'records[1].key', 'relations[0].to', 'relations[0].kind']) assert.ok(p.includes(e), e + ' in ' + p.join());
  assert.match(drawAny({ type: 'weird' }).faults[0].problem, /not known/);
  assert.equal(drawAny({ type: 'flow', parts: [P('a', 'A')] }).ok, true);
});

test('record and participant text that looks like markup is only ever text', () => {
  const evil = '<img src=x onerror=alert(1)>';
  const r = drawAny({ type: 'data-model', records: [{ key: 'a', label: evil, fields: [evil] }] });
  const T = cv.theme({ ink: '#000', card: '#fff', muted: '#777', line: '#ddd', hair: '#eee', bg: '#fff', btn: '#000', btnInk: '#fff', dark: false });
  const svg = r.els.map((e) => cv.renderEl(e, T, null, {}, () => false)).join('');
  assert.equal(/<img\b/i.test(svg), false);
});

/* ---------- routing the arrows (spec 006) ---------- */
const box = (x, y, w, h) => ({ x, y, w: w || 120, h: h || 60 });
const goesThrough = (pts, bx) => { for (let k = 1; k < pts.length; k++) { const [p, q] = [pts[k - 1], pts[k]]; if (Math.max(p.x, q.x) > bx.x && Math.min(p.x, q.x) < bx.x + bx.w && Math.max(p.y, q.y) > bx.y && Math.min(p.y, q.y) < bx.y + bx.h) return true; } return false; };
const full = (b, r, from, to) => [{ x: b[from].x + r.u0 * b[from].w, y: b[from].y + r.v0 * b[from].h }].concat(r.via, [{ x: b[to].x + r.u1 * b[to].w, y: b[to].y + r.v1 * b[to].h }]);

test('an arrow goes round a part that is in the way, in horizontal and vertical runs only', () => {
  const b = { a: box(0, 0), wall: box(200, -40, 120, 140), c: box(400, 0) };
  const r = D.routeConnectors(b, [{ from: 'a', to: 'c' }], { direction: 'right' });
  assert.equal(r.report.length, 0);
  const pts = full(b, r.routes[0], 'a', 'c');
  assert.equal(goesThrough(pts, b.wall), false);
  for (let k = 1; k < pts.length; k++) assert.ok(pts[k].x === pts[k - 1].x || pts[k].y === pts[k - 1].y, 'run ' + k + ' is straight');
});

test('arrows that share a side leave from different spots', () => {
  const b = { a: box(0, 100), t1: box(300, 0), t2: box(300, 100), t3: box(300, 200) };
  const r = D.routeConnectors(b, ['t1', 't2', 't3'].map((t) => ({ from: 'a', to: t })), { direction: 'right' });
  const vs = r.routes.map((x) => x.v0);
  assert.equal(new Set(vs).size, 3);
});

test('a part walled in on every side is reported, and the arrow is still drawn', () => {
  const b = { a: box(100, 100), w1: box(60, 60, 200, 10), w2: box(60, 170, 200, 10), w3: box(60, 60, 10, 120), w4: box(250, 60, 10, 120), far: box(600, 100) };
  const r = D.routeConnectors(b, [{ from: 'a', to: 'far' }], { direction: 'right' });
  assert.equal(r.routes.length, 1);
  assert.equal(r.report.length, 1);
  assert.equal(r.report[0].connection, 'a>far');
});

test('draw lists nothing to report for a clear diagram and keeps every sample free of crossings', () => {
  const res = D.draw({ parts: [P('a', 'A'), P('b', 'B'), P('c', 'C')], connections: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'a' }] });
  assert.deepEqual(plain(res.routing), []);
  assert.equal(res.problems.some((p) => p.kind === 'crosses-part'), false);
});

test('300 parts and 600 connections are routed in a few seconds', () => {
  const parts = [], connections = [];
  for (let i = 0; i < 300; i++) parts.push(P('p' + i, 'Part ' + i));
  for (let i = 0; i < 300; i++) { connections.push({ from: 'p' + i, to: 'p' + ((i + 1) % 300) }); connections.push({ from: 'p' + i, to: 'p' + ((i * 7 + 3) % 300) }); }
  const t = Date.now();
  const res = D.draw({ parts, connections });
  const took = Date.now() - t;
  assert.equal(res.ok, true);
  /* a shared Windows runner is several times slower than a laptop, so the limit is generous and only catches a real slowdown */
  assert.ok(took < (process.env.CI ? 15000 : 4000), 'took ' + took + ' ms');
});

test('every palette colour exists in the canvas theme and has 4.5:1 text contrast in light and dark', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'canvas-editor.js'), 'utf8');
  const fill = Object.fromEntries([...src.match(/var FILL = \{[\s\S]*?\};/)[0].matchAll(/(\w+): '(#[0-9a-f]{6})'/gi)].map((m) => [m[1], m[2]]));
  const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  assert.equal(D.ROLES.length, 8);
  for (const role of D.ROLES) {
    const name = D.ROLE_COLORS[role];
    assert.ok(fill[name], role + ' -> ' + name + ' is not a theme colour');
    /* the app draws dark text on these light fills in both themes */
    assert.ok(ratio('#0c0a09', fill[name]) >= 4.5, role + ' contrast ' + ratio('#0c0a09', fill[name]).toFixed(2));
  }
  assert.equal(new Set(D.ROLES.map((r) => D.ROLE_COLORS[r])).size, 8);
});

test('a busy diagram keeps room between parts, and arrows that crowd are reported', () => {
  const parts = [], connections = [];
  for (let i = 0; i < 12; i++) parts.push(P('p' + i, 'Service ' + i));
  for (let i = 1; i < 12; i++) connections.push({ from: 'p0', to: 'p' + i });
  for (let i = 1; i < 11; i++) connections.push({ from: 'p' + i, to: 'p' + (i + 1) });
  const r = D.draw({ title: 'Busy', parts, connections }, { prefix: 'd' });
  assert.equal(r.ok, true);
  const boxes = r.els.filter((e) => e.dk && /^p\d+$/.test(e.dk));
  assert.equal(boxes.length, 12);
  let least = Infinity;
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    const gx = Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w)), gy = Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h));
    least = Math.min(least, Math.max(gx, gy));
  }
  assert.ok(least >= 40, 'parts are at least 40 px apart, got ' + least);
  assert.ok(Array.isArray(r.routing));
});

test('an arrow that is not attached at both ends is reported, and a drawn flow has none', () => {
  const r = D.draw({ title: 'T', parts: [P('a', 'A'), P('b', 'B')], connections: [{ from: 'a', to: 'b' }] }, { prefix: 'd' });
  assert.equal(r.problems.filter((p) => p.kind === 'loose-arrow').length, 0);
  const arrow = r.els.find((e) => e.type === 'arrow');
  assert.ok(arrow.b0 && arrow.b1);
  const els = r.els.map((e) => (e === arrow ? Object.assign({}, e, { b1: undefined }) : e));
  const found = D.check({ els }).filter((p) => p.kind === 'loose-arrow');
  assert.equal(found.length, 1);
  assert.match(found[0].where, /end/);
});

test('an update keeps the bends a person made by hand in an arrow it does not touch (FR-016)', () => {
  const b = boardOf(FLOW);
  const arrows = b.els.filter((e) => e.type === 'arrow');
  const a = arrows[0];
  /* the person pulls a bend out of the arrow's route */
  const mid = a.pts[Math.floor(a.pts.length / 2)];
  a.pts.splice(1, 0, [mid[0] + 7, mid[1] + 33]);
  a.w = Math.max(...a.pts.map((p) => p[0])) - Math.min(...a.pts.map((p) => p[0]));
  const bent = JSON.stringify(a.pts);
  const r = D.update(b, { add: { parts: [{ key: 'cache', label: 'Cache' }], connections: [{ from: 'items', to: 'cache' }] } });
  assert.equal(r.ok, true, JSON.stringify(r.faults));
  const after = b.els.find((e) => e.id === a.id);
  assert.equal(JSON.stringify(after.pts), bent, 'the hand-made bend is still there');
});

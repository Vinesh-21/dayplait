// The editor's document and the stored blocks must agree: opening a note in the editor and saving it
// unchanged gives exactly the stored text. This needs no browser.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

let md, schema, S;
test.before(async () => {
  md = await import('../note-editor/markdown.mjs');
  S = await import('../note-editor/schema.mjs');
  const { getSchema } = await import('@tiptap/core');
  schema = getSchema(S.extensions());
});

const dir = path.join(__dirname, 'fixtures', 'notes');
const fixtures = fs.readdirSync(dir).sort().flatMap((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
const through = (body) => {
  const doc = schema.nodeFromJSON(S.blocksToDoc(md.read(body)));
  doc.check();
  return S.docToBlocks(doc);
};
const IMG = 'd'.repeat(64) + '.png';
const LINES = ['', '', ' ', 'word', 'two words', '# Head', '# ', '## H [[A]]', '#### four [[b]] #TASK-1', '- item', '  - nested', '    - deep', '* star', '1. one', '7. seven', '- [ ] open', '- [x] done', '> quote', '>', '> > nested', '---', '***', '```', '```js', '````', '~~~', '~~~text', '~~~~js', '| a | b |', '|---|---|', '| 1 |', '<b>x</b>', '[^1]: foot', '**bold**', '`code`', 'a *i* b', '~~s~~', '***bi*** `c` [**l** `m`](https://example.com "t")', '[l](https://example.com)', 'https://example.com/#TASK-2', '**[[Note]]** *#TASK-7*', '\\*not\\*', '** x **', `![p](Images/${IMG})`, `![p](Images/${IMG} "width=90")`, 'trailing  ', '\ttab', '[](https://x.test)', '`` ` ``', 'a`b`c', '[a](https://x.test)[[b]]'];
let seed = 55;
const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
const randomBody = () => { const n = rnd(12); let s = ''; for (let i = 0; i < n; i++) s += LINES[rnd(LINES.length)] + (i < n - 1 || rnd(2) ? ['\n', '\n', '\r\n'][rnd(3)] : ''); return s; };

test('every sample note passes through the editor unchanged', () => {
  for (const f of fixtures) {
    const out = md.write(through(f.body), f.body);
    assert.equal(out.body, f.body, f.name);
    assert.deepEqual(out.fellBack, [], f.name);
  }
});

test('random notes pass through the editor unchanged, block for block', () => {
  for (let i = 0; i < 8000; i++) {
    const body = randomBody();
    const blocks = through(body);
    assert.equal(md.write(blocks, body).body, body, JSON.stringify(body));
  }
});

test('links without words or without an address pass through as written', () => {
  for (const body of ['[](https://x.test)', '[a]()', '[[]]()', '[*>]()', '[\\[]( )## ', '> [[x]: ~]]()\n- [a]( )']) {
    assert.equal(md.write(through(body), body).body, body, body);
    assert.ok(md.read(body).every((b) => !md.isEmpty(b)), body);
  }
});

test('each block comes back from the editor with the same meaning and is recognised as untouched', () => {
  for (let i = 0; i < 4000; i++) {
    const body = randomBody(), stored = md.read(body), back = through(body);
    if (!stored.length) continue;
    assert.equal(back.length, stored.length, JSON.stringify(body));
    stored.forEach((b, k) => assert.ok(md.same(b, back[k]), JSON.stringify({ body, b, back: back[k] })));
    // changing one block leaves every other block's stored text in place
    const at = rnd(back.length);
    const changed = back.slice();
    changed[at] = { type: 'paragraph', content: [{ text: 'changed here' }], sid: back[at].sid };
    const out = md.write(changed, body).body.replace(/\r\n/g, '\n');
    for (const [k, s] of md.split(body).segments.entries()) {
      const index = stored.findIndex((b) => b.sid === s.sid);
      if (index === at) continue;
      const raw = s.raw.replace(/\r\n/g, '\n').replace(/\n$/, '');
      assert.ok(out.includes(s.node.type === 'item' ? raw.replace(/^\s+/, '') : raw), JSON.stringify({ body, at, k, out }));
    }
  }
});

test('tables of every shape pass through unchanged, and a changed cell is stored in its place', () => {
  const bodies = ['| a | b |\n|---|---|\n| 1 |', '|a|\n|:-:|\n|x \\| y|z|', '| h |\r\n| --: |\r\n|  |\r\nafter', '| [[N]] | #TASK-3 |\n|---|---|\n| **b** | `c|` |'];
  for (const body of bodies) {
    const blocks = through(body);
    assert.equal(blocks[0].type, 'table', body);
    assert.equal(md.write(blocks, body).body, body);
  }
  const body = 'before\n\n| a | b |\n| :--- | ---: |\n| 1 | 2 |\n\nafter';
  const blocks = through(body);
  blocks[1].rows[1][1] = [{ text: 'two | three' }];
  assert.equal(md.write(blocks, body).body, 'before\n\n| a | b |\n| :--- | ---: |\n| 1 | two \\| three |\n\nafter');
});

/* Deleting across a block boundary removes only what was asked: no link or task may vanish. */
test('joining blocks with the delete keys keeps every character, link and task', async () => {
  const { EditorState, TextSelection } = await import('@tiptap/pm/state');
  const lines = ['alpha [[Note]] beta', '[[Only]]', 'task #TASK-5 here', '# head [[H]]', '- item [[I]] x', '> quote #TASK-9', '```\ncode\n```', '#### plain [[P]]', 'text', '**bold [[B]]** end', '---', '| a |\n|---|', ''];
  const words = (doc) => { let out = ''; doc.descendants((n) => { if (n.isText) out += n.text; else if (n.type.name === 'noteLink') out += `[[${n.attrs.title}]]`; else if (n.type.name === 'taskRef') out += '#' + n.attrs.id; return true; }); return out; };
  let joins = 0;
  for (let i = 0; i < 6000; i++) {
    const body = Array.from({ length: 2 + rnd(3) }, () => lines[rnd(lines.length)]).join('\n\n');
    const doc = schema.nodeFromJSON(S.blocksToDoc(md.read(body)));
    const forward = !!rnd(2), ends = [];
    doc.descendants((n, pos) => { if (n.isTextblock) ends.push(forward ? pos + n.nodeSize - 1 : pos + 1); return !n.isTextblock; });
    if (!ends.length) continue;
    let state = EditorState.create({ doc });
    state = state.apply(state.tr.setSelection(TextSelection.create(doc, ends[rnd(ends.length)])));
    let after = null;
    (forward ? S.deleteForward : S.deleteBackward)(state, (tr) => { after = tr.doc; });
    if (!after) continue;
    joins++;
    after.check();
    /* a table or divider is only ever selected first, never removed by joining */
    assert.equal(words(after), words(doc), JSON.stringify({ body, forward }));
  }
  assert.ok(joins > 2000);
});


/* ---------- moving blocks (FR-006, FR-017, FR-020) ---------- */
const stateFor = async (body) => {
  const { EditorState } = await import('@tiptap/pm/state');
  return EditorState.create({ doc: schema.nodeFromJSON(S.blocksToDoc(md.read(body))) });
};
const moved = (state, index, target) => {
  const [from, to] = S.unitAt(state.doc, index);
  return S.canLand(state.doc, from, to, target) ? state.apply(S.moveTransaction(state, from, to, target)) : null;
};
const stored = (state, body) => md.write(S.docToBlocks(state.doc), body).body;

test('moving a block keeps its stored text and takes the items nested under it', async () => {
  const body = '# Head\n\n*  one  \n    * __deep__\n* two\n\nlast\n';
  const state = await stateFor(body);
  const at = S.docToBlocks(state.doc).findIndex((b) => b.type === 'item');
  assert.deepEqual(S.unitAt(state.doc, at), [at, at + 2]);
  assert.equal(stored(moved(state, at, 0), body), '*  one  \n    * __deep__\n\n# Head\n\n* two\n\nlast\n');
});

test('an item with nothing above it loses its indent, and nothing else changes', async () => {
  const body = '- a\n  - b **bold**\n    - c\n';
  const state = await stateFor(body);
  const out = stored(moved(state, 1, 0), body);
  /* the nested item's indent still reads at its depth, so it is kept */
  assert.equal(out, '- b **bold**\n    - c\n- a\n');
});

test('nothing is put where it would take over another item\'s nested items', async () => {
  const state = await stateFor('text\n- a\n  - b\n- c\n');
  assert.equal(S.canLand(state.doc, 0, 1, 2), false);
  assert.equal(S.canLand(state.doc, 3, 4, 2), false);
  assert.equal(S.canLand(state.doc, 0, 1, 3), true);
  assert.equal(S.canLand(state.doc, 3, 4, 1), true);
  for (const target of [0, 1]) assert.equal(S.canLand(state.doc, 0, 1, target), false, 'staying put is no move');
});

test('an unclosed code block moved up gets its closing line, and no more', async () => {
  const body = 'a\n\n```\ncode\n';
  const state = await stateFor(body);
  assert.equal(stored(moved(state, 1, 0), body), '```\ncode\n```\n\na\n');
});

const MOVABLE = ['', 'word', '# Head', '- a', '- b', '  - c', '  - d', '    - e', '      - f', '* g', '1. one', '  7. seven', '- [ ] open', '  - [x] done', '> quote', '---', '```\ncode\n```', '| t |\n|---|\n| 1 |', '#### small', '**bold**'];

test('random moves keep every word, change no other block and leave lists well formed', async () => {
  const clean = (raw) => raw.replace(/\r\n/g, '\n').replace(/\n+$/, '');
  let moves = 0;
  for (let i = 0; i < 12000; i++) {
    const body = Array.from({ length: 2 + rnd(7) }, () => MOVABLE[rnd(MOVABLE.length)]).join('\n') + (rnd(2) ? '\n' : '');
    const state = await stateFor(body);
    const index = rnd(state.doc.childCount);
    const next = moved(state, index, rnd(state.doc.childCount + 1));
    if (!next) continue;
    moves++;
    next.doc.check();
    const out = md.write(S.docToBlocks(next.doc), body);
    const label = JSON.stringify({ body, index, out: out.body });
    assert.deepEqual(out.fellBack, [], label);
    /* what is stored reads as what is shown */
    const shown = S.docToBlocks(next.doc).filter((b) => !md.isEmpty(b));
    const read = md.read(out.body).filter((b) => !md.isEmpty(b));
    assert.equal(read.length, shown.length, label);
    shown.forEach((b, k) => assert.ok(md.same(b, read[k]), label + ' block ' + k));
    /* every block's text survives; only the indent of an item may differ */
    const before = md.split(body).segments.map((s) => (s.node.type === 'item' ? clean(s.raw).replace(/^\s+/, '') : clean(s.raw))).sort();
    const after = md.split(out.body).segments.map((s) => (s.node.type === 'item' ? clean(s.raw).replace(/^\s+/, '') : clean(s.raw))).sort();
    assert.deepEqual(after, before, label);
    /* items that were not moved keep their indent */
    const [from, to] = S.unitAt(state.doc, index);
    const movedIds = new Set(Array.from({ length: to - from }, (_, k) => state.doc.child(from + k).attrs.sid));
    const indentOf = (text) => new Map(md.split(text).segments.filter((s) => s.node.type === 'item').map((s) => [clean(s.raw).replace(/^\s+/, ''), s.node.indent]));
    const was = indentOf(body), now = indentOf(out.body);
    /* a list stored with its first item indented reads differently once another list joins it, so
       such notes are left out of this last check */
    const segments = md.split(body).segments;
    if (segments.some((s, k) => s.node.type === 'item' && s.node.indent && (!k || segments[k - 1].node.type !== 'item'))) continue;
    const unique = md.split(body).segments.filter((s) => s.node.type === 'item').map((s) => clean(s.raw).replace(/^\s+/, ''));
    for (const s of md.split(body).segments) {
      const key = clean(s.raw).replace(/^\s+/, '');
      if (s.node.type !== 'item' || movedIds.has(s.sid) || unique.filter((u) => u === key).length > 1) continue;
      assert.equal(now.get(key), was.get(key), label + ' unmoved ' + key);
    }
  }
  assert.ok(moves > 5000);
});

test('line breaks pass through the editor unchanged', () => {
  for (const body of ['a<br>b\n', 'a<br/>b<BR />c\n', '- a<br><br>b\n', '> **a<br>b**\n', '## a<br>b\n', '| a<br>b |\n| --- |\n| [x<br>y](https://example.com) |\n', 'a<br>\n', '*a*<br>`c`<br>[[n]]\n']) {
    assert.equal(md.write(through(body), body).body, body, body);
    const stored = md.read(body), back = through(body);
    stored.forEach((b, k) => assert.ok(md.same(b, back[k]), body));
    const doc = schema.nodeFromJSON(S.blocksToDoc(stored));
    let found = 0;
    doc.descendants((n) => { if (n.type.name === 'hardBreak') found++; });
    assert.ok(found, body);
  }
});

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


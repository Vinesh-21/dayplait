// The conversion between stored Markdown and the editor's blocks (note-editor/markdown.mjs).
// The rules are in specs/001-wysiwyg-note-editor/contracts/markdown-format.md.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const old = require('./fixtures/old-preview');

let md;
test.before(async () => { md = await import('../note-editor/markdown.mjs'); });

const dir = path.join(__dirname, 'fixtures', 'notes');
const fixtures = fs.readdirSync(dir).sort().flatMap((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).map((c) => Object.assign(c, { file: f })));
const IMG = 'b'.repeat(64) + '.png';

/* ---------- a short way to write blocks down ---------- */
const inline = (nodes) => (nodes || []).map((n) => {
  const text = n.noteLink !== undefined ? `[[${n.noteLink}]]` : n.taskRef !== undefined ? '#' + n.taskRef : n.text;
  const marks = (n.bold ? 'b' : '') + (n.italic ? 'i' : '') + (n.strike ? 's' : '') + (n.code ? 'c' : '') + (n.link ? 'a ' + n.link : '');
  return marks ? `{${marks}:${text}}` : text;
}).join('');
const show = (b) => {
  if (b.type === 'paragraph') return b.content.length ? 'p| ' + inline(b.content) : 'empty';
  if (b.type === 'heading') return `h${b.level}| ${inline(b.content)}`;
  if (b.type === 'item') return (b.kind === 'ordered' ? `ordered${b.depth} ${b.number}.` : b.kind === 'todo' ? `todo${b.depth}[${b.checked ? 'x' : ' '}]` : `bullet${b.depth}`) + '| ' + inline(b.content);
  if (b.type === 'quote') return 'quote| ' + inline(b.content);
  if (b.type === 'plain') return 'plain| ' + b.text;
  if (b.type === 'codeBlock') return `code(${b.info})| ${b.text}`;
  if (b.type === 'divider') return 'hr';
  if (b.type === 'table') return `table(${b.align.map((a) => a || '-').join(',')})| ` + b.rows.map((r) => r.map(inline).join(' ¦ ')).join(' / ');
  if (b.type === 'picture') return `picture ${b.name.slice(0, 6)} "${b.alt}"` + (b.width ? ' w=' + b.width : '');
  return '?' + b.type;
};
const shown = (body) => md.read(body).map(show);
const raws = (body) => md.split(body).segments.map((s) => s.raw);
const joined = (body) => { const p = md.split(body); return p.segments.map((s) => s.gap + s.raw).join('') + p.tail; };

/* ---------- invented text and blocks ---------- */
let seed = 1234;
const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
const pick = (list) => list[rnd(list.length)];
const LINES = ['', '', ' ', 'word', 'two words', '# Head', '## H [[A]]', '#### four', '- item', '  - nested', '    - deep', '* star', '1. one', '7. seven', '- [ ] open', '- [x] done',
  '> quote', '> > nested', '---', '***', '```', '```js', '````', '~~~', '~~~text', '~~~~js', '~~~~', '| a | b |', '|---|---|', '| 1 |', '<b>x</b>', '[^1]: foot', '**bold**', '`code`', 'a *i* b', '~~s~~',
  '[l](https://example.com)', 'https://example.com/#TASK-2', '[[Note]] #TASK-7', '\\*not\\*', '** x **', `![p](Images/${IMG})`, `![p](Images/${IMG} "width=90")`, '# ', '- ', '>', 'trailing  ', '\ttab', 'a | b', '<!-- c -->', '[', ']]', '**', '`', '\\'];
const randomBody = () => { const n = rnd(12); let s = ''; for (let i = 0; i < n; i++) s += pick(LINES) + (i < n - 1 || rnd(2) ? pick(['\n', '\n', '\n', '\r\n']) : ''); return s; };
const CHARS = ['a', 'b', 'Z', '1', '7', ' ', ' ', ' ', '*', '_', '`', '~', '#', '-', '+', '>', '<', '[', ']', '(', ')', '|', '\\', '!', '.', ':', '/', '&', ';', '"', "'", '{', '}', '=', '^', '$', '%', '@', '?', ',', 'é', '中', '😀', '\uE000'];
const WORDS = ['[[x]]', '#TASK-12', '**b**', 'http://x.test/a_b', 'www.x.test', '```', '~~~js', '![a](Images/x.png)', '<br>', '[^1]:', '&amp;', '1. ', '- [ ] ', '> ', '## ', '| a |'];
const randomText = () => { let s = ''; const n = 1 + rnd(14); for (let i = 0; i < n; i++) s += rnd(8) === 0 ? pick(WORDS) : pick(CHARS); return s; };
const typed = () => { const t = randomText().trim(); return t ? [{ text: t }] : [{ text: 'x' }]; };
const visible = (nodes) => nodes.map((n) => n.noteLink !== undefined ? `[[${n.noteLink}]]` : n.taskRef !== undefined ? '#' + n.taskRef : n.text).join('');
const newBlock = () => pick([
  () => ({ type: 'paragraph', content: typed() }),
  () => ({ type: 'heading', level: 1 + rnd(3), content: typed() }),
  () => ({ type: 'item', kind: pick(['bullet', 'ordered', 'todo']), depth: 1, indent: null, marker: null, number: null, checked: !!rnd(2), content: typed() }),
  () => ({ type: 'quote', content: typed() }),
  () => ({ type: 'codeBlock', info: pick(['', 'js']), fence: '```', closed: true, text: [randomText(), pick(['```', '~~~', '', '~~~~~'])].join('\n') }),
  () => ({ type: 'divider' }),
  () => ({ type: 'table', align: [null, 'center'], rows: [[typed(), typed()], [typed(), []]] }),
  () => ({ type: 'picture', name: IMG, alt: randomText(), width: rnd(2) ? 300 : null }),
])();

/* ---------- reading ---------- */
test('every sample note reads as the blocks it is defined to hold', () => {
  for (const f of fixtures) assert.deepEqual(shown(f.body), f.blocks, `${f.file}: ${f.name}`);
});

test('blank lines, line endings and trailing text are all kept in the pieces', () => {
  for (const f of fixtures) assert.equal(joined(f.body), f.body, f.name);
  for (let i = 0; i < 5000; i++) { const body = randomBody(); assert.equal(joined(body), body, JSON.stringify(body)); }
});

test('pieces are numbered and keep the block they were read as', () => {
  const p = md.split('a\n\n- b\n');
  assert.deepEqual(p.segments.map((s) => [s.sid, s.gap, s.raw]), [[1, '', 'a\n'], [2, '\n', '- b\n']]);
  assert.equal(show(p.segments[1].node), 'bullet1| b');
  assert.deepEqual(md.read('a\n\n- b\n').map((b) => b.sid), [1, 2]);
});

/* Rule 1 and 2: reading and writing without a change gives the same text. */
test('saving what was read gives back exactly the same text', () => {
  const check = (body) => { const out = md.write(md.read(body), body); assert.equal(out.body, body, JSON.stringify(body)); assert.deepEqual(out.fellBack, []); };
  for (const f of fixtures) check(f.body);
  for (let i = 0; i < 20000; i++) check(randomBody());
  for (let i = 0; i < 3000; i++) { let s = ''; const n = rnd(30); for (let k = 0; k < n; k++) s += pick([...CHARS, '\n', '\n', '\r\n', '\r', '\t']); check(s); }
});

test('an empty editor saves an empty note', () => {
  assert.equal(md.write([{ type: 'paragraph', content: [] }], '').body, '');
  assert.equal(md.write([], '').body, '');
  assert.equal(md.write([{ type: 'paragraph', content: [] }], 'gone\n').body, '');
});

/* "Same meaning": whatever the old preview formatted must still be formatted (FR-018). */
test('what the old preview formatted reads the same way', () => {
  const words = () => pick(['alpha', 'beta', 'a b', 'x', '(y)', '2', 'end.']);
  const span = () => pick([words, () => `**${words()}**`, () => `** ${words()} **`, () => '`' + words() + '`', () => `[[${words()}]]`, () => '#TASK-' + (1 + rnd(99)), () => '`[[n]]`', () => '**(z)**q'])();
  const text = () => Array.from({ length: 1 + rnd(4) }, span).join(pick([' ', '']));
  const line = () => pick([() => '# ' + text(), () => '## ' + text(), () => '### ' + text(), () => '- ' + text(), () => '  * ' + text(), () => `${1 + rnd(20)}. ` + text(), () => '- [ ] ' + text(), () => '- [x] ' + text(), () => '> ' + text(), () => words() + ' ' + text()])();
  const kind = { heading: (b) => 'h' + b.level, paragraph: () => 'p', quote: () => 'quote', codeBlock: () => 'code', item: (b) => ({ bullet: 'li', ordered: 'oli', todo: 'check' })[b.kind] };
  const spans = (nodes) => {
    const out = [];
    for (const n of nodes) {
      const k = n.noteLink !== undefined ? 'note' : n.taskRef !== undefined ? 'task' : n.code ? 'code' : n.bold ? 'bold' : 'text';
      const t = n.noteLink !== undefined ? n.noteLink : n.taskRef !== undefined ? n.taskRef : n.text;
      const last = out[out.length - 1];
      if (last && last[0] === k && (k === 'text' || k === 'bold' || k === 'code')) last[1] += t; else out.push([k, t]);
    }
    return out;
  };
  // two code spans written back to back look the same as one, so neighbours are joined on both sides
  const before = (segs) => segs.filter((s) => s.text !== '').reduce((out, s) => { const last = out[out.length - 1]; if (last && last[0] === s.kind && (s.kind === 'text' || s.kind === 'bold' || s.kind === 'code')) last[1] += s.text; else out.push([s.kind, s.text]); return out; }, []);
  for (let i = 0; i < 6000; i++) {
    const body = rnd(10) === 0 ? '```\n' + text() + '\n# in code\n```' : Array.from({ length: 1 + rnd(3) }, line).join('\n');
    // two bold spans written against each other are one case standard Markdown cannot tell apart
    if (body.includes('****')) continue;
    const was = old.mdBlocks(body), now = md.read(body);
    assert.equal(now.length, was.length, JSON.stringify(body));
    was.forEach((o, k) => {
      const b = now[k];
      assert.equal(kind[b.type](b), o.kind, JSON.stringify(body));
      if (o.kind === 'code') return assert.equal(b.text, o.text);
      if (o.kind === 'oli') assert.equal(b.number, o.num);
      if (o.kind === 'check') assert.equal(b.checked, o.checked);
      assert.deepEqual(spans(b.content), before(o.segs), JSON.stringify(body));
    });
  }
});

/* ---------- writing: the preservation rules ---------- */
const edit = (body, change) => { const blocks = md.read(body); change(blocks); return md.write(blocks, body); };
const setText = (blocks, i, text) => { blocks[i] = Object.assign({}, blocks[i], { content: [{ text }] }); };
const editLast = (body, text = 'changed') => edit(body, (b) => setText(b, b.length - 1, text)).body;

test('rule 3: blocks that did not change keep their stored text, even when moved', () => {
  assert.equal(editLast('* one\n3. three\nend'), '* one\n3. three\nchanged');
  assert.equal(editLast('See [[Plan]] and #TASK-101.\nend'), 'See [[Plan]] and #TASK-101.\nchanged');
  assert.equal(editLast('#### four\n<b>x</b>\nend'), '#### four\n<b>x</b>\nchanged');
  assert.equal(editLast('| a |\n|---|\nend'), '| a |\n|---|\nchanged');
  const moved = edit('*  one\n7. seven\n> q', (b) => b.push(b.shift())).body;
  assert.deepEqual(raws(moved).map((r) => r.trimEnd()).sort(), ['*  one', '7. seven', '> q']);
});

test('rule 4: separators', () => {
  assert.equal(editLast('line a\nline b\nend'), 'line a\nline b\nchanged');
  assert.equal(edit('text', (b) => b.push({ type: 'divider' })).body, 'text\n\n---');
  assert.equal(edit('text\nmore', (b) => { b[1] = { type: 'divider', sid: b[1].sid }; }).body, 'text\n\n---');
  assert.equal(edit('a\n', (b) => b.push({ type: 'paragraph', content: [{ text: 'b' }] })).body, 'a\n\nb\n');
  assert.equal(edit('- a', (b) => b.push({ type: 'item', kind: 'bullet', depth: 1, content: [{ text: 'b' }] })).body, '- a\n- b');
  assert.equal(edit('a\n\n\nb', (b) => b.splice(1, 1)).body, 'a\n\nb');
  assert.equal(edit('a\n\nb', (b) => b.splice(1, 0, { type: 'paragraph', content: [] })).body, 'a\n\n\nb');
  assert.equal(edit('a', (b) => b.push({ type: 'paragraph', content: [] })).body, 'a\n\n');
  assert.deepEqual(shown(edit('a', (b) => b.unshift({ type: 'paragraph', content: [] }, { type: 'paragraph', content: [] })).body), ['empty', 'empty', 'p| a']);
});

test('rule 5: changed blocks are written in one form and keep what still applies', () => {
  assert.equal(edit('  *  x\n', (b) => { b[0] = Object.assign({}, b[0], { content: [{ text: 'y' }] }); }).body, '  * y\n');
  assert.equal(edit('9. x', (b) => setText(b, 0, 'y')).body, '9. y');
  assert.equal(edit('- [X] x', (b) => setText(b, 0, 'y')).body, '- [x] y');
  assert.equal(edit('a\r\nb\r\n', (b) => b.push({ type: 'paragraph', content: [{ text: 'c' }] })).body, 'a\r\nb\r\n\r\nc\r\n');
  assert.equal(edit('a\r\nb\nc\r\n', (b) => setText(b, 1, 'B')).body, 'a\r\nB\nc\r\n');
  assert.equal(edit('', (b) => { b.length = 0; b.push({ type: 'item', kind: 'ordered', depth: 1, number: null, content: [{ text: 'first' }] }); }).body, '1. first');
  assert.equal(edit('4. a', (b) => b.push({ type: 'item', kind: 'ordered', depth: 1, number: null, content: [{ text: 'b' }] })).body, '4. a\n5. b');
});

test('rule 5: indenting and moving list items keeps indents valid', () => {
  const body = '- a\n- b\n  - c\n';
  assert.equal(edit(body, (b) => { b[1] = Object.assign({}, b[1], { depth: 2 }); }).body, '- a\n  - b\n  - c\n');
  assert.equal(edit(body, (b) => { b[2] = Object.assign({}, b[2], { depth: 1 }); }).body, '- a\n- b\n- c\n');
  assert.equal(edit('1. a\n2. b', (b) => { b[1] = Object.assign({}, b[1], { depth: 2 }); }).body, '1. a\n   2. b');
  // moved above its parent, a nested item has nothing above it
  assert.equal(edit('- a\n    - b\n', (b) => { const [x] = b.splice(1, 1); b.unshift(Object.assign({}, x, { depth: 1 })); }).body, '- b\n- a\n');
  // a stored indent deeper than four levels is kept until its level changes
  const deep = '- a\n - b\n  - c\n   - d\n    - e\n';
  assert.equal(edit(deep, (b) => setText(b, 4, 'E')).body, deep.replace('e', 'E'));
});

test('rule 6: typed characters stay as typed, in every kind of block', () => {
  const make = {
    paragraph: (t) => ({ type: 'paragraph', content: [{ text: t }] }), heading: (t) => ({ type: 'heading', level: 2, content: [{ text: t }] }),
    bullet: (t) => ({ type: 'item', kind: 'bullet', depth: 1, content: [{ text: t }] }), todo: (t) => ({ type: 'item', kind: 'todo', depth: 1, checked: false, content: [{ text: t }] }),
    quote: (t) => ({ type: 'quote', content: [{ text: t }] }), table: (t) => ({ type: 'table', align: [null], rows: [[[{ text: t }]]] }),
  };
  const special = ['*a*', '_a_', '**a**', '`a`', '~~a~~', '[a](b)', '[[a]]', '#TASK-1', '# a', '#### a', '- a', '* a', '1. a', '> a', '> > a', '---', '***', '```', '~~~js', '<b>', '[^1]: a', '![a](b)',
    '| a |', 'a\\', '\\*', 'http://x.test/*a*_b_', 'a_b', '2 * 3 * 4', 'C:\\dir\\*.txt', '[ ] a', '&amp;', '`', '``', '```a```', '**', '[[', ']]', '|', '\uE000'];
  const texts = special.concat(Array.from({ length: 2500 }, () => randomText().trim()).filter(Boolean));
  for (const t of texts) {
    for (const [name, of] of Object.entries(make)) {
      const wanted = name === 'table' ? t.trim() : t;
      const out = md.write([of(wanted)], '');
      assert.deepEqual(out.fellBack, [], `${name} ${JSON.stringify(t)} -> ${JSON.stringify(out.body)}`);
      const back = md.read(out.body);
      assert.equal(back.length, 1, `${name} ${JSON.stringify(t)} -> ${JSON.stringify(out.body)}`);
      assert.equal(back[0].type, of('x').type, `${name} ${JSON.stringify(t)} -> ${JSON.stringify(out.body)}`);
      assert.equal(visible(name === 'table' ? back[0].rows[0][0] : back[0].content), wanted, `${name} ${JSON.stringify(t)} -> ${JSON.stringify(out.body)}`);
    }
  }
});

test('formatting survives saving and reopening, also combined', () => {
  const marks = [{ bold: true }, { italic: true }, { strike: true }, { code: true }, { link: 'https://example.com/a b(1)' }, { link: 'https://example.com', linkTitle: 'A "title"' }];
  for (let i = 0; i < 3000; i++) {
    const content = Array.from({ length: 1 + rnd(4) }, () => {
      if (rnd(7) === 0) return Object.assign({ noteLink: 'My note' }, rnd(2) ? { bold: true } : {});
      if (rnd(7) === 0) return { taskRef: 'TASK-5' };
      const m = {}; for (let k = rnd(3); k > 0; k--) Object.assign(m, pick(marks));
      return Object.assign({ text: pick(['alpha', 'be ta', 'g', ' padded ', 'x.y', '(z)']) }, m);
    });
    const spaced = content.flatMap((n, k) => k ? [{ text: ' ' }, n] : [n]);
    const out = md.write([{ type: 'paragraph', content: spaced }], '');
    assert.deepEqual(out.fellBack, [], JSON.stringify(spaced) + ' -> ' + out.body);
    assert.ok(md.same({ type: 'paragraph', content: spaced }, md.read(out.body)[0]), JSON.stringify(spaced) + ' -> ' + out.body);
  }
});

test('rule 7: a block that cannot be stored as shown keeps every character and is reported', () => {
  // there is no ninth heading level in Markdown
  const out = md.write([{ type: 'paragraph', content: [{ text: 'keep' }] }, { type: 'heading', level: 9, content: [{ text: 'too deep *here*' }] }], '');
  assert.deepEqual(out.fellBack, [1]);
  assert.equal(visible(md.read(out.body).at(-1).content), 'too deep *here*');
  assert.equal(md.read(out.body).at(-1).type, 'paragraph');
});

test('rule 8: Markdown view text is stored exactly as typed', () => {
  assert.equal(md.replace('a\n\n#### b\nc\n', 2, '## B  \n\n- x'), 'a\n\n## B  \n\n- x\nc\n');
  assert.equal(md.replace('a\r\nb\r\n', 1, 'x\ny'), 'x\r\ny\r\nb\r\n');
  assert.equal(md.replace('a\nb\nc', 2, ''), 'a\nc');
  assert.equal(md.replace('a\n\nb', 1, ''), 'b');
  assert.equal(md.replace('a\n\nb', 2, ''), 'a');
  assert.equal(md.replace('a', 1, ''), '');
});

test('rule 9: an unclosed fence gets its closing line as soon as anything follows', () => {
  const unclosed = 'top\n```\ncode';
  assert.equal(edit(unclosed, (b) => b.push({ type: 'paragraph', content: [{ text: 'new' }] })).body, 'top\n```\ncode\n```\n\nnew');
  assert.equal(edit(unclosed, (b) => b.reverse()).body, '```\ncode\n```\n\ntop');
  assert.equal(edit(unclosed, (b) => setText(b, 0, 'TOP')).body, 'TOP\n```\ncode');
  assert.equal(md.replace('a\nb\nc', 2, '```\nx'), 'a\n```\nx\n```\nc');
  assert.equal(md.replace('a\nb\n~~~text\ny\n~~~', 2, '~~~js\nx'), 'a\n~~~js\nx\n~~~\n~~~text\ny\n~~~');
  assert.equal(edit('~~~js\ncode', (b) => b.push({ type: 'divider' })).body, '~~~js\ncode\n~~~\n\n---');
});

test('code containing backtick lines is stored between tildes without disturbing other blocks', () => {
  const body = '````\nold\n```\ntext\n';
  const out = edit(body, (b) => b.push({ type: 'codeBlock', info: '', fence: '```', closed: true, text: 'a\n```\n~~~~\nb' })).body;
  assert.ok(out.includes('~~~~~text\n'), out);
  assert.deepEqual(shown(out), ['code(`)| old', 'p| text', 'code()| a\n```\n~~~~\nb']);
  assert.ok(out.startsWith(body));
});

test('a plain text block is stored as typed and may become another type', () => {
  const out = edit('#### four\nend', (b) => { b[0] = Object.assign({}, b[0], { text: '### four' }); });
  assert.deepEqual([out.body, out.fellBack], ['### four\nend', []]);
  assert.equal(shown(out.body)[0], 'h3| four');
  const same = edit('<b>x</b>', (b) => { b[0] = Object.assign({}, b[0], { text: '<i>*y*</i>' }); });
  assert.deepEqual([same.body, same.fellBack], ['<i>*y*</i>', []]);
  const fence = edit('#### a\nend', (b) => { b[0] = Object.assign({}, b[0], { text: '```' }); });
  assert.deepEqual(shown(fence.body), ['code()| ', 'p| end']);
});

/* Random edits: blocks that were not touched must read the same and keep their text. */
test('random changes never disturb other blocks, and changed ones read back the same', () => {
  let fallbacks = 0, runs = 0;
  for (let i = 0; i < 12000; i++) {
    const body = randomBody(), blocks = md.read(body), op = pick(['change', 'insert', 'move', 'delete']);
    if (!blocks.length && op !== 'insert') continue;
    const next = blocks.slice(), at = rnd(next.length);
    let fresh = null;
    if (op === 'insert') { fresh = newBlock(); next.splice(rnd(next.length + 1), 0, fresh); }
    else if (op === 'change') { fresh = newBlock(); fresh.sid = next[at].sid; next[at] = fresh; }
    else if (op === 'move') { const [m] = next.splice(at, 1); next.splice(rnd(next.length + 1), 0, m); }
    else next.splice(at, 1);
    runs++;
    const out = md.write(next, body), back = md.read(out.body), why = () => JSON.stringify({ body, op, next: next.map(show), out: out.body, back: back.map(show) });
    fallbacks += out.fellBack.length;
    // what is read after saving matches what the editor held, apart from list depth and numbers
    const meaning = (list) => list.filter((b) => !md.isEmpty(b)).map((b) => b.type === 'item' ? Object.assign({}, b, { depth: 1, number: b.kind === 'ordered' ? b.number || '' : null }) : b);
    if (!out.fellBack.length && !next.some((b) => b.type === 'plain')) {
      const a = meaning(next), z = meaning(back);
      assert.equal(z.length, a.length, why());
      a.forEach((b, k) => { if (b === fresh || (fresh && b.sid === fresh.sid && fresh.sid !== undefined)) return; if (b.type === 'item' && b.kind === 'ordered' && !b.number) return; assert.ok(md.same(b, z[k]), why()); });
    }
    // untouched blocks keep their stored line, apart from a list indent or an added closing fence
    const pieces = md.split(body).segments, outText = out.body.replace(/\r\n/g, '\n');
    for (const b of next) {
      if (b === fresh || b.sid === undefined || out.fellBack.includes(next.indexOf(b))) continue;
      const raw = pieces[b.sid - 1].raw.replace(/\r\n/g, '\n').replace(/\n$/, '');
      assert.ok(outText.includes(b.type === 'item' ? raw.replace(/^\s+/, '') : raw), why());
    }
  }
  assert.ok(fallbacks < runs / 200, `too many blocks fell back to plain text: ${fallbacks} of ${runs}`);
});

/* ---------- derived values ---------- */
test('plain text is what a person sees', () => {
  assert.equal(md.plain('# Garden **plan**\n- [ ] buy `seeds`\n\nSee [[Seed list]] and #TASK-101.\n'), 'Garden plan\nbuy seeds\nSee Seed list and #TASK-101.');
  assert.ok(md.plain('the **quick brown** fox').includes('the quick brown fox'));
  assert.equal(md.plain('| a | **b** |\n|---|---|\n| [c](https://example.com) | d |'), 'a\tb\nc\td');
  assert.equal(md.plain(`![a cat](Images/${IMG})\n---\n\`\`\`\n**kept**\n\`\`\`\n#### [[x]]`), 'a cat\n**kept**\n#### [[x]]');
  assert.equal(md.plain(''), '');
});

test('a link directly followed by one of ours is read as both', () => {
  assert.deepEqual(shown('[a](https://x.test/a)[[A]] and [b](https://x.test/b)#TASK-1'), ['p| {a https://x.test/a:a}[[A]] and {a https://x.test/b:b}#TASK-1']);
  assert.deepEqual(shown('see https://x.test/p[[A]]'), ['p| see {a https://x.test/p[[A]]:https://x.test/p[[A]]}']);
});

test('spaces at the ends of a table cell do not matter', () => {
  const out = md.write([{ type: 'table', align: [null, null], rows: [[[{ text: ' padded ' }], []]] }], '');
  assert.deepEqual([out.body, out.fellBack], ['| padded | |\n| --- | --- |', []]);
});

test('a block changed to run into its neighbour is kept apart instead of losing formatting', () => {
  const body = '| a |\n|---|\nafter\n';
  const out = edit(body, (b) => { b[1] = { type: 'paragraph', sid: b[1].sid, content: [{ text: '| not a row |' }] }; });
  assert.deepEqual(out.fellBack, []);
  const table = edit('before\n| a |\n|---|\n', (b) => { b[0] = { type: 'table', sid: b[0].sid, align: [null], rows: [[[{ text: 'new' }]]] }; });
  assert.deepEqual([table.fellBack, shown(table.body)], [[], ['table(-)| new', 'table(-)| a']]);
  assert.ok(table.body.endsWith('| a |\n|---|\n'), table.body);
});

test('bold holding an asterisk, and code holding a backtick, survive saving', () => {
  for (const content of [[{ text: '*', bold: true }], [{ text: '2*', bold: true }, { text: ' x' }], [{ text: '`', code: true }, { text: 'a', bold: true }],
    [{ text: 'a`b', code: true, italic: true, link: 'https://example.com' }], [{ text: '`', code: true, strike: true, link: 'https://example.com' }]]) {
    const out = md.write([{ type: 'paragraph', content }], '');
    assert.deepEqual(out.fellBack, [], out.body);
    assert.ok(md.same({ type: 'paragraph', content }, md.read(out.body)[0]), out.body);
  }
});

/* the Markdown view as the editor uses it: open, type, apply, then Undo */
function viewOnce(memory, blocks, index, typed) {
  const view = md.openBlock(blocks, memory, index);
  const body = md.replace(view.base, view.sid, typed, view.count);
  return { view, body, next: md.applyBlock(memory, blocks, view, body) };
}

test('after a Markdown view is applied the typed text is kept exactly, and Undo restores the old text', () => {
  const body = '# Title\n\n*  keep   spacing\n- [ ] task\n\nlast\n';
  const memory = md.remember(body), blocks = md.read(body);
  const { view, body: typedBody, next } = viewOnce(memory, blocks, 1, '## Now a heading\n-   and an item');
  assert.equal(view.text, '*  keep   spacing');
  assert.equal(typedBody, '# Title\n\n## Now a heading\n-   and an item\n- [ ] task\n\nlast\n');
  assert.equal(md.write(next, memory).body, typedBody);
  assert.equal(md.write(blocks, memory).body, body); // Undo puts the earlier blocks back
  assert.equal(md.write(next, memory).body, typedBody); // and Redo the later ones
});

test('Markdown view: a block changed since loading shows its stored form, and Undo steps back through both', () => {
  const body = 'one\n*  two\n', memory = md.remember(body), loaded = md.read(body);
  const edited = loaded.slice(); setText(edited, 1, 'TWO');
  const { view, body: typedBody, next } = viewOnce(memory, edited, 0, 'ONE  ');
  assert.equal(view.base, 'one\n* TWO\n');
  assert.equal(md.write(next, memory).body, typedBody);
  assert.equal(md.write(edited, memory).body, 'one\n* TWO\n');
  assert.equal(md.write(loaded, memory).body, body);
});

test('Markdown view: random blocks, random typing', () => {
  let runs = 0, afresh = 0;
  for (let i = 0; i < 6000; i++) {
    const body = randomBody(), memory = md.remember(body);
    let blocks = md.read(body);
    if (rnd(2)) { const f = newBlock(); blocks = blocks.slice(); blocks.splice(rnd(blocks.length + 1), 0, f); }
    const solid = blocks.map((b, k) => md.isEmpty(b) ? -1 : k).filter((k) => k >= 0);
    if (!solid.length) continue;
    const index = pick(solid), current = md.write(blocks, memory).body;
    const typed = rnd(6) ? Array.from({ length: 1 + rnd(3) }, () => pick(LINES)).join('\n') : '';
    const { view, body: after, next } = viewOnce(memory, blocks, index, typed);
    runs++;
    assert.equal(view.base, current);
    if (!next) { afresh++; continue; }
    const why = JSON.stringify({ body, index, typed, after, blocks: blocks.map(show) });
    const saved = md.write(next, memory).body;
    // only text that joins its neighbours into another block, such as a table, may be written differently
    if (!(typed + body).includes('|')) assert.equal(saved, after, why);
    assert.equal(md.write(blocks, memory).body, current, why);
  }
  assert.ok(afresh < runs / 100, `${afresh} of ${runs} views had to load the note afresh`);
});

test('no line with characters in it reads as empty, or is dropped when saved', () => {
  const lines = ['[](https://x.test)', '[]()', '[ ](/)', '** **', '` `', '~~ ~~', '- [](/)', '# [](/)', '> []()', '| [](/) |'];
  for (const line of lines) {
    const blocks = md.read(line);
    assert.ok(blocks.length === 1 && !md.isEmpty(blocks[0]), line);
    const again = blocks.map((b) => { const c = Object.assign({}, b); delete c.sid; return c; });
    const out = md.write(again, '');
    assert.ok(md.same(blocks[0], md.read(out.body)[0]), `${line} -> ${out.body}`);
    assert.equal(edit(line + '\nend', (b) => setText(b, b.length - 1, 'x')).body, line + (line.startsWith('|') ? '\nx' : '\nx'));
  }
});

test('a link with no words stays visible inside a longer line', () => {
  assert.deepEqual(shown('see [](https://x.test) here'), ['p| see [](https://x.test) here']);
});

/* One memory, many changes: every earlier state must still be saved as it was, so Undo is exact. */
test('after any run of edits and Markdown views, every earlier state saves as it did', () => {
  for (let i = 0; i < 2500; i++) {
    const body = randomBody(), memory = md.remember(body);
    let blocks = md.read(body);
    const states = [[blocks, md.write(blocks, memory).body]];
    for (let step = 0; step < 7; step++) {
      const solid = blocks.map((b, k) => md.isEmpty(b) ? -1 : k).filter((k) => k >= 0);
      const op = solid.length ? pick(['view', 'view', 'view', 'delete', 'insert', 'move', 'change']) : 'insert';
      let next = blocks.slice();
      if (op === 'view') {
        const typed = rnd(4) ? Array.from({ length: 1 + rnd(3) }, () => pick(LINES)).join('\n') : '';
        const done = viewOnce(memory, blocks, pick(solid), typed);
        if (!done.next) break;
        next = done.next;
      } else if (op === 'delete') next.splice(pick(solid), 1);
      else if (op === 'insert') next.splice(rnd(next.length + 1), 0, newBlock());
      else if (op === 'move') { const [m] = next.splice(pick(solid), 1); next.splice(rnd(next.length + 1), 0, m); }
      else { const at = pick(solid); next[at] = Object.assign(newBlock(), { sid: next[at].sid }); }
      blocks = next;
      states.push([blocks, md.write(blocks, memory).body]);
    }
    states.forEach(([state, was], k) => assert.equal(md.write(state, memory).body, was, JSON.stringify({ body, step: k, blocks: state.map(show) })));
  }
});

test('ticking a to-do changes only its mark', () => {
  const tick = (body, i, checked) => edit(body, (b) => { b[i] = Object.assign({}, b[i], { checked }); });
  assert.equal(tick('* [ ] water  __now__ <b>  \nend', 0, true).body, '* [x] water  __now__ <b>  \nend');
  assert.equal(tick('  - [X] a\r\nb', 0, false).body, '  - [ ] a\r\nb');
  assert.equal(tick('- [ ] [ ] twice', 0, true).body, '- [x] [ ] twice');
  assert.deepEqual(tick('- [ ] a', 0, true).fellBack, []);
});

test('links inside plain text lines can be found', () => {
  assert.deepEqual(md.plainLinks('#### see [[Plan]] and #TASK-101, `[[no]]` **[[yes]]** http://x.test/#TASK-2'), [
    { from: 9, to: 17, noteLink: 'Plan' }, { from: 22, to: 31, taskRef: 'TASK-101' }, { from: 44, to: 51, noteLink: 'yes' }]);
});

test('exported text points at the pictures from where it is saved', () => {
  const body = `![a](Images/${IMG} "width=90")\n\`\`\`\n![b](Images/${IMG})\n\`\`\`\ntext ![c](Images/${IMG})`;
  assert.equal(md.exportBody(body, '../'), body.replace('![a](Images/', '![a](../Images/'));
  assert.equal(md.exportBody(`![a](Images/${IMG})`, (name) => 'data:' + name), `![a](data:${IMG})`);
});

test('a long note is saved quickly after a change', () => {
  const body = Array.from({ length: 700 }, (_, i) => `- item ${i} with **bold**, a [[Note ${i}]] and some more words to make the line long enough`).join('\n');
  const blocks = md.read(body);
  md.write(blocks, body);
  setText(blocks, 350, 'typed');
  const start = process.hrtime.bigint();
  for (let i = 0; i < 10; i++) md.write(blocks, body);
  const each = Number(process.hrtime.bigint() - start) / 1e7;
  assert.ok(each < 60, `one save took ${each.toFixed(1)} ms`);
});

/* ---------- pasted plain text (contracts/markdown-format.md) ---------- */
test('pasted text is read as Markdown only when it carries a clear marker', () => {
  const marked = [
    '## Plan', '# One', '### Three', 'intro\n## Later', '- one', '* one', '  - nested', '3. three', '> quoted', '```\ncode\n```', '```js', '~~~text\na\n~~~', '~~~~py\nx\n~~~~',
    '| a | b |\n|---|---|', 'x\r\n| a |\r\n| :-: |', 'see [the guide](https://example.com)', '![bed](Images/' + 'a'.repeat(64) + '.png)', '![](https://example.com/a.png)', '[t](u "title")',
    'water **now**', 'was ~~this~~ that', 'run `make` here', '**two words**',
  ];
  const literal = [
    '', 'plain words', '5 * 3 * 2', '2 ** 3 ** 4', 'a_b_c and *one* and _two_', 'snake_case_name', 'Dr. Who', '#hashtag', '#### four', 'item -  not a list', 'a - b', 'in 2024. A year', '-5 degrees', '*emphasis*',
    '~~~', '~~~text\nnever closed', '| not a table |', '|---|', '[brackets] (apart)', '[[Note]] and #TASK-1', '** x **', '` unpaired', '~~ spaced ~~', 'a > b', 'C:\\\\temp\\\\*.txt',
  ];
  for (const text of marked) assert.equal(md.looksLikeMarkdown(text), true, JSON.stringify(text));
  for (const text of literal) assert.equal(md.looksLikeMarkdown(text), false, JSON.stringify(text));
});

test('the marker check stays quick on a very large text', () => {
  const hostile = ['[', '`', '**', '~~', '![', '[a](', '| '].map((s) => s.repeat(40000)).join(' x ');
  const started = Date.now();
  md.looksLikeMarkdown(hostile);
  md.looksLikeMarkdown('word '.repeat(60000));
  assert.ok(Date.now() - started < 500, String(Date.now() - started));
});

/* ---------- line breaks inside a block, stored as "<br>" ---------- */
const breaks = (body) => md.read(body)[0];
const text = (t, marks) => Object.assign({ text: t }, marks);

test('"<br>" is a new line inside a block of every kind', () => {
  assert.deepEqual(shown('a<br>b'), ['p| a\nb']);
  assert.deepEqual(shown('a<br/>b<BR />c'), ['p| a\nb\nc']);
  assert.deepEqual(shown('- a<br>b'), ['bullet1| a\nb']);
  assert.deepEqual(shown('1. a<br>b'), ['ordered1 1.| a\nb']);
  assert.deepEqual(shown('- [x] a<br>b'), ['todo1[x]| a\nb']);
  assert.deepEqual(shown('> a<br>b'), ['quote| a\nb']);
  assert.deepEqual(shown('| a<br>b |\n| --- |'), ['table(-)| a\nb']);
});

test('other markup, "<br>" in code and a line that starts with it stay as written', () => {
  assert.deepEqual(shown('a<b>x</b>'), ['p| a<b>x</b>']);
  assert.deepEqual(shown('a `<br>` b'), ['p| a {c:<br>} b']);
  assert.deepEqual(shown('a \\<br> b'), ['p| a <br> b']);
  assert.deepEqual(shown('<br> raw'), ['plain| <br> raw']);
  assert.deepEqual(shown('- <br>'), ['bullet1| <br>']);
});

test('line breaks are written as "<br>" and read back, with the formatting around them', () => {
  const cases = [
    [[text('a\nb')], 'a<br>b'],
    [[text('a\n\nb')], 'a<br><br>b'],
    [[text('a', { bold: true }), text('\n'), text('b', { bold: true })], '**a**<br>**b**'],
    [[text('a\nb', { italic: true })], '*a*<br>*b*'],
    [[text('a\nb', { code: true })], '`a`<br>`b`'],
    [[text('a\nb', { link: 'https://example.com' })], '[a<br>b](https://example.com)'],
    [[text('https://example.com', { link: 'https://example.com' }), text('\nnext')], 'https://example.com<br>next'],
    [[{ noteLink: 'Seed list' }, text('\n'), { taskRef: 'TASK-1' }], '[[Seed list]]<br>#TASK-1'],
    [[text('ends\\\n<br> typed')], 'ends\\\\<br>\\<br> typed'],
    [[text('a\n- not an item\n# nor a heading')], 'a<br>- not an item<br># nor a heading'],
  ];
  for (const [content, expected] of cases) {
    const block = { type: 'paragraph', content };
    const out = md.write([block], '');
    assert.equal(out.body, expected, JSON.stringify(content));
    assert.deepEqual(out.fellBack, [], expected);
    assert.ok(md.same(block, breaks(out.body)), expected);
  }
});

test('a line break at the very start or end of a block is not stored', () => {
  for (const [typed, expected] of [['\na', 'a'], ['a\n', 'a'], ['\n \n a \n\n', ' a ']]) {
    for (const type of ['paragraph', 'quote']) {
      const out = md.write([{ type, content: [text(typed)] }], '');
      assert.equal(out.body, type === 'quote' ? '> ' + expected : expected, JSON.stringify(typed));
      assert.deepEqual(out.fellBack, []);
    }
  }
  assert.equal(md.write([{ type: 'paragraph', content: [text('\n\n')] }], '').body, '');
  assert.equal(md.write([{ type: 'table', align: [null], rows: [[[text('\na\nb\n')]]] }], '').body, '| a<br>b |\n| --- |');
});

test('random blocks with line breaks are stored as shown', () => {
  const marks = () => pick([{}, {}, { bold: true }, { italic: true }, { strike: true }]);
  for (let i = 0; i < 4000; i++) {
    const content = [];
    for (let n = 1 + rnd(4), k = 0; k < n; k++) content.push(text(pick(['one', 'two words', '[[x]]', '<br>', '*', 'a_b', '#TASK-3', '- ', '> ']), marks()), text(pick(['\n', ' ', ' \n ', '\n\n'])));
    content.push(text('end'));
    const block = pick([{ type: 'paragraph', content }, { type: 'quote', content }, { type: 'item', kind: 'bullet', depth: 1, indent: '', marker: '-', number: null, checked: false, content }, { type: 'heading', level: 2, content }]);
    const out = md.write([block], '');
    assert.deepEqual(out.fellBack, [], JSON.stringify(content));
    assert.equal(md.split(out.body).segments.length, 1, JSON.stringify(out.body));
  }
});

/* ---------- sub pages: specs/002-lite-notion-note-page/contracts/page-marker.md ---------- */
test('a line that is exactly ::page[id] is a page block, and is written back unchanged', () => {
  for (const body of ['::page[n_1]', '::page[n_1]\n', 'a\n\n::page[n_1]\n::page[n-2]\n\nb\n', '\n\n::page[x]\n\n', '::page[a]\r\n::page[b]\r\n']) {
    const blocks = md.read(body).filter((b) => b.type === 'page');
    assert.ok(blocks.length >= 1, body);
    assert.equal(md.write(md.read(body), body).body, body);
  }
  assert.deepEqual(md.read('a\n::page[n_1]\nb').map((b) => b.type === 'page' ? b.id : b.type), ['paragraph', 'n_1', 'paragraph']);
});

test('lines that only look like a page marker stay ordinary text', () => {
  for (const line of ['::page[ab] x', ' ::page[ab]', '::page[]', '::page[a b]', '::page[ab] ', '::Page[ab]', '::page[a]b', ':page[a]']) {
    const [block] = md.read(line);
    assert.equal(block.type, 'paragraph', JSON.stringify(line));
    assert.equal(md.write(md.read(line), line).body, line);
  }
});

test('a page marker inside a code fence is code', () => {
  const body = '```\n::page[n_1]\n```';
  assert.deepEqual(md.read(body).map((b) => b.type), ['codeBlock']);
  assert.equal(md.write(md.read(body), body).body, body);
});

test('a page block moved or added is written as one marker line; search text leaves it out', () => {
  const out = md.write([{ type: 'page', id: 'n_9' }, { type: 'paragraph', content: [{ text: 'x' }] }], '');
  assert.ok(out.body.startsWith('::page[n_9]'));
  assert.deepEqual(out.fellBack, []);
  assert.equal(md.plain('hello\n::page[n_9]\nworld'), 'hello\nworld');
});

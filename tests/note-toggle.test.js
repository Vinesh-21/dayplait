// Toggles in the stored Markdown (note-editor/markdown.mjs), per specs/003-toggle-blocks/contracts/toggle-marker.md.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

let md;
test.before(async () => { md = await import('../note-editor/markdown.mjs'); });

const IMG = 'a'.repeat(64) + '.png';
const types = (body) => md.read(body).map((b) => b.type + (b.type === 'toggle' ? b.level : ''));
const roundTrip = (body) => md.write(md.read(body), body).body;

const BODY = 'intro\n\n<details>\n<summary>Plain</summary>\n\ninside\n\n</details>\n\n<details>\n<summary><h2>Two</h2></summary>\n\nmore\n\n</details>\n\nend\n';

test('a toggle and each heading level 1 to 4 are read, with a closing marker', () => {
  assert.deepEqual(types(BODY), ['paragraph', 'toggle0', 'paragraph', 'toggleEnd', 'toggle2', 'paragraph', 'toggleEnd', 'paragraph']);
  for (const level of [1, 2, 3, 4]) {
    const body = `<details>\n<summary><h${level}>T</h${level}></summary>\n\nx\n\n</details>\n`;
    assert.equal(md.read(body)[0].level, level);
    assert.equal(roundTrip(body), body);
  }
});

test('an unchanged note with toggles is stored exactly as it was', () => {
  assert.equal(roundTrip(BODY), BODY);
  const crlf = BODY.replace(/\n/g, '\r\n');
  assert.equal(roundTrip(crlf), crlf);
});

test('toggles nest up to four deep; a fifth is shown as written and nothing is lost', () => {
  const open = (n) => '<details>\n<summary>L' + n + '</summary>\n\n';
  const body = open(1) + open(2) + open(3) + open(4) + open(5) + 'deep\n\n' + '</details>\n\n'.repeat(5);
  const kinds = types(body);
  assert.equal(kinds.filter((k) => k === 'toggle0').length, 4);
  assert.ok(kinds.includes('plain'));
  assert.equal(roundTrip(body), body);
});

test('anything that is not the exact form stays plain text with every character', () => {
  for (const body of [
    '<details open>\n<summary>x</summary>\n\nfoo\n\n</details>\n',
    '<details>\n<summary>x</summary>\n\nfoo\n',
    '<details>text\n<summary>x</summary>\n\n</details>\n',
    'foo\n\n</details>\n',
    '<details>\n\n<summary>x</summary>\n\n</details>\n',
  ]) {
    assert.ok(!types(body).some((t) => t.startsWith('toggle')), body);
    assert.equal(roundTrip(body), body);
  }
});

test('closing lines inside a code block are code, not markers', () => {
  const body = '<details>\n<summary>x</summary>\n\n```\n</details>\n```\n\n</details>\n';
  assert.deepEqual(types(body), ['toggle0', 'codeBlock', 'toggleEnd']);
  assert.equal(roundTrip(body), body);
});

test('any block can sit inside a toggle and keeps its own stored text', () => {
  const inner = ['# Head', '- a\n  - b', '1. one', '- [x] done', '> quote', '```js\ncode\n```', '---', '| a | b |\n| --- | --- |\n| 1 | 2 |', `![pic](Images/${IMG})`, '::page[abc123]', 'See [[Other]] and #TASK-1'];
  const body = '<details>\n<summary>Box</summary>\n\n' + inner.join('\n\n') + '\n\n</details>\n';
  const kinds = types(body);
  assert.equal(kinds[0], 'toggle0');
  assert.equal(kinds[kinds.length - 1], 'toggleEnd');
  assert.ok(['heading', 'item', 'quote', 'codeBlock', 'divider', 'table', 'picture', 'page'].every((k) => kinds.includes(k)));
  assert.equal(roundTrip(body), body);
});

test('changing a title rewrites only that toggle', () => {
  const blocks = md.read(BODY);
  blocks[1].content = [{ text: 'Renamed ' }, { text: 'x', bold: true }];
  const out = md.write(blocks, BODY).body;
  assert.equal(out, BODY.replace('<summary>Plain</summary>', '<summary>Renamed **x**</summary>'));
});

test('a toggle heading with a line break and a note link keeps them', () => {
  const body = '<details>\n<summary><h3>A<br>B [[Note]]</h3></summary>\n\n</details>\n';
  const [t] = md.read(body);
  assert.equal(t.level, 3);
  assert.equal(roundTrip(body), body);
});

test('search text drops the tag lines but keeps titles and inner text', () => {
  const text = md.plain(BODY);
  assert.ok(!/details|summary/.test(text));
  for (const word of ['Plain', 'inside', 'Two', 'more']) assert.ok(text.includes(word));
});

test('the previous reader keeps every line of a toggle body when it saves', async () => {
  const old = await import('./fixtures/old-markdown.mjs');
  for (const body of [BODY, '<details>\n<summary><h4>Four</h4></summary>\n\n- a\n\n</details>\n']) {
    assert.equal(old.write(old.read(body), body).body, body);
    const edited = old.read(body);
    const at = edited.findIndex((b) => b.type === 'paragraph' && b.content.length);
    if (at >= 0) { edited[at].content = [{ text: 'changed' }]; const out = old.write(edited, body).body; for (const line of body.split('\n').filter((l) => l.startsWith('<'))) assert.ok(out.includes(line), line); }
  }
});

test('text pasted with toggle lines is read as Markdown', () => {
  assert.equal(md.looksLikeMarkdown('<details>\n<summary>x</summary>\n\n</details>'), true);
});

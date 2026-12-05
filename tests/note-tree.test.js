// The note tree rules (note-editor/tree.mjs). See specs/002-lite-notion-note-page/contracts/note-tree.md.
const test = require('node:test');
const assert = require('node:assert/strict');

let tree;
test.before(async () => { tree = await import('../note-editor/tree.mjs'); });

const N = (id, parent = '', body = '') => ({ id, title: id, parent, body, collection: '', tags: [], task: '', pinned: false, createdAt: 't', updatedAt: 't' });
const ids = (list) => list.map((n) => n.id);
const row = (id) => `::page[${id}]`;
const get = (notes, id) => notes.find((n) => n.id === id);

test('children follow the order of the page rows, and a child with no row comes last', () => {
  const notes = [N('p', '', `intro\n\n${row('b')}\n${row('a')}\n`), N('a', 'p'), N('b', 'p'), N('c', 'p')];
  assert.deepEqual(ids(tree.children(notes, 'p')), ['b', 'a', 'c']);
});

test('moving a row changes the order of the children', () => {
  const notes = [N('p', '', `${row('a')}\n${row('b')}\n`), N('a', 'p'), N('b', 'p')];
  notes[0].body = `${row('b')}\n${row('a')}\n`;
  assert.deepEqual(ids(tree.children(notes, 'p')), ['b', 'a']);
});

test('a note listed twice appears once, at its first row', () => {
  const notes = [N('p', '', `${row('a')}\n${row('b')}\n${row('a')}\n`), N('a', 'p'), N('b', 'p')];
  assert.deepEqual(ids(tree.children(notes, 'p')), ['a', 'b']);
  assert.deepEqual(tree.rows(notes[0].body), { ids: ['a', 'b'], extra: ['a'] });
});

test('ancestors, descendants and delete count', () => {
  const notes = [N('r'), N('a', 'r'), N('b', 'a'), N('c', 'b'), N('x')];
  assert.deepEqual(ids(tree.ancestors(notes, 'c')), ['r', 'a', 'b']);
  assert.deepEqual(ids(tree.descendants(notes, 'r')).sort(), ['a', 'b', 'c']);
  assert.equal(tree.deleteCount(notes, 'a'), 2);
  assert.equal(tree.deleteCount(notes, 'x'), 0);
});

test('a note can never go inside itself or its own sub pages, at any depth', () => {
  const notes = [N('r'), N('a', 'r'), N('b', 'a'), N('c', 'b'), N('d', 'c'), N('e', 'd'), N('x')];
  for (const below of ['r', 'a', 'b', 'c', 'd', 'e']) assert.equal(tree.canMove(notes, 'r', below), false, below);
  assert.equal(tree.canMove(notes, 'a', 'e'), false);
  assert.equal(tree.canMove(notes, 'e', 'r'), true);
  assert.equal(tree.canMove(notes, 'r', 'x'), true);
  assert.equal(tree.canMove(notes, 'r', ''), true);
  assert.equal(tree.canMove(notes, 'r', 'missing'), false);
  const refused = tree.move(notes, 'r', 'e');
  assert.equal(refused.notes, notes);
  assert.match(refused.refused, /own sub pages/);
});

test('move takes the row from the old parent, sets the parent and adds a row at the end of the target', () => {
  const notes = [N('p', '', `${row('a')}\n`), N('q', '', 'text\n'), N('a', 'p')];
  const out = tree.move(notes, 'a', 'q').notes;
  assert.equal(get(out, 'a').parent, 'q');
  assert.equal(get(out, 'p').body, '');
  assert.equal(get(out, 'q').body, `text\n${row('a')}\n`);
  assert.equal(get(notes, 'q').body, 'text\n', 'the input is not changed');
  const top = tree.move(out, 'a', '').notes;
  assert.equal(get(top, 'a').parent, '');
  assert.equal(get(top, 'q').body, 'text\n');
});

test('removeRow keeps the note and moves it to the top level; its own sub pages stay with it', () => {
  const notes = [N('p', '', `x\n\n${row('a')}\n\ny\n`), N('a', 'p', `${row('b')}\n`), N('b', 'a')];
  const out = tree.removeRow(notes, 'p', 'a').notes;
  assert.equal(out.length, 3);
  assert.equal(get(out, 'a').parent, '');
  assert.equal(get(out, 'b').parent, 'a');
  assert.equal(get(out, 'p').body, 'x\n\ny\n');
});

test('deleteNote removes the note, everything below it and its row', () => {
  const notes = [N('p', '', `${row('a')}\n`), N('a', 'p', `${row('b')}\n`), N('b', 'a'), N('z')];
  const out = tree.deleteNote(notes, 'a');
  assert.deepEqual(ids(out.notes).sort(), ['p', 'z']);
  assert.equal(out.removed, 2);
  assert.equal(get(out.notes, 'p').body, '');
});

test('addPage creates a child in the parent collection, and a row unless the editor adds it', () => {
  const notes = [Object.assign(N('p', '', 'a\n'), { collection: 'c1' })];
  const out = tree.addPage(notes, 'p', { id: 'n9' });
  assert.equal(get(out.notes, 'n9').parent, 'p');
  assert.equal(get(out.notes, 'n9').collection, 'c1');
  assert.equal(get(out.notes, 'n9').title, 'Untitled');
  assert.equal(get(out.notes, 'p').body, `a\n${row('n9')}\n`);
  assert.equal(get(tree.addPage(notes, 'p', { id: 'n9' }, false).notes, 'p').body, 'a\n');
});

test('reconcile empties a bad parent, cuts a loop, adds a missing row, and is idempotent', () => {
  const notes = [N('a', 'b'), N('b', 'a'), N('s', 's'), N('m', 'gone'), N('p', '', 'keep'), N('k', 'p'), N('w', 5)];
  tree.reconcile(notes);
  assert.equal(get(notes, 'a').parent === '' || get(notes, 'b').parent === '', true);
  assert.deepEqual(tree.ancestors(notes, 'a').length + tree.ancestors(notes, 'b').length <= 1, true, 'no loop is left');
  assert.equal(get(notes, 's').parent, '');
  assert.equal(get(notes, 'm').parent, '');
  assert.equal(get(notes, 'w').parent, '');
  assert.equal(get(notes, 'p').body, `keep\n${row('k')}\n`);
  const once = JSON.stringify(notes);
  tree.reconcile(notes);
  assert.equal(JSON.stringify(notes), once);
});

test('reconcile leaves notes it does not need to change exactly as they were', () => {
  const notes = [N('p', '', `x\n${row('a')}\n`), N('a', 'p', 'body'), N('t', '', 'top')];
  const before = JSON.stringify(notes);
  tree.reconcile(notes);
  assert.equal(JSON.stringify(notes), before);
});

test('rows added to a body keep its line endings', () => {
  const notes = [N('p', '', 'a\r\nb'), N('c', 'p')];
  tree.reconcile(notes);
  assert.equal(get(notes, 'p').body, `a\r\nb\r\n${row('c')}\r\n`);
});

test('moveNear puts a top-level note before or after another, in that note\'s collection', () => {
  const notes = [N('a'), N('b'), N('c')];
  notes[1].collection = 'k';
  const after = tree.moveNear(notes, 'a', 'b', 'after').notes;
  assert.deepEqual(ids(after), ['b', 'a', 'c']);
  assert.equal(get(after, 'a').collection, 'k');
  assert.deepEqual(ids(tree.moveNear(notes, 'c', 'a', 'before').notes), ['c', 'a', 'b']);
});

test('moveNear beside a sub page makes the note a sub page too, with its row next to the other', () => {
  const notes = [N('p', '', `${row('a')}\n${row('b')}\n`), N('a', 'p'), N('b', 'p'), N('z')];
  const out = tree.moveNear(notes, 'z', 'a', 'after').notes;
  assert.equal(get(out, 'z').parent, 'p');
  assert.deepEqual(ids(tree.children(out, 'p')), ['a', 'z', 'b']);
  const first = tree.moveNear(notes, 'z', 'a', 'before').notes;
  assert.deepEqual(ids(tree.children(first, 'p')), ['z', 'a', 'b']);
});

test('moveNear within one parent reorders the rows and leaves one row for each page', () => {
  const notes = [N('p', '', `${row('a')}\n${row('b')}\n${row('c')}\n`), N('a', 'p'), N('b', 'p'), N('c', 'p')];
  const out = tree.moveNear(notes, 'c', 'a', 'before').notes;
  assert.deepEqual(ids(tree.children(out, 'p')), ['c', 'a', 'b']);
  assert.equal(tree.rows(get(out, 'p').body).extra.length, 0);
});

test('moveNear refuses a place inside the note\'s own sub pages, and changes nothing', () => {
  const notes = [N('p', '', `${row('k')}\n`), N('k', 'p')];
  const res = tree.moveNear(notes, 'p', 'k', 'after');
  assert.ok(res.refused);
  assert.equal(res.notes, notes);
});

test('moveToCollection takes the row out, makes the note top level and moves its pages with it', () => {
  const notes = [N('p', '', `${row('k')}\n`), N('k', 'p'), N('kk', 'k')];
  const out = tree.moveToCollection(notes, 'k', 'c1').notes;
  assert.equal(get(out, 'k').parent, '');
  assert.equal(get(out, 'k').collection, 'c1');
  assert.equal(get(out, 'kk').collection, 'c1');
  assert.ok(!get(out, 'p').body.includes('::page[k]'));
});

test('page rows inside a toggle, open or closed, still place their children', () => {
  const body = `<details>\n<summary>Pages</summary>\n\n${row('b')}\n\n${row('a')}\n\n</details>\n`;
  const notes = [N('p', '', body), N('a', 'p'), N('b', 'p')];
  assert.deepEqual(ids(tree.children(notes, 'p')), ['b', 'a']);
});

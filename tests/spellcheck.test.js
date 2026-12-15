const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { page, storage } = require('./helpers');

const root = path.join(__dirname, '..');
const pages = fs.readdirSync(root).filter((f) => f.endsWith('.dc.html'));

/* every text field in a page: its key (id, else label) and whether it carries data-nospell */
function fieldsOf(file) {
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  const out = [];
  for (const m of text.matchAll(/<(input|textarea)\b[^>]*>/g)) {
    const tag = m[0];
    if (tag.startsWith('<input') && !/type="(text|search)"/.test(tag)) continue;
    const id = (tag.match(/\bid="([^"]*)"/) || [])[1];
    const label = (tag.match(/aria-label="([^"]*)"/) || [])[1];
    out.push({ file, key: id || label || tag, technical: /\bdata-nospell\b/.test(tag) });
  }
  return out;
}
const all = pages.flatMap(fieldsOf);

/* the fields that are prose: written words people read back */
const PROSE = ['captext', 'qtext', 'aschat', 'ntext', 'etext', 'ans', 'nudge', 'utitle', 'log', 'standup', 'ntitle', 'boardnew', 'newtask', 'ttitle', 'tdesc', 'subtext', 'Subtask text', 'logtext', 'dtext', 'nntitle', '{{n.titleId}}'];
/* the fields that are technical: names, search, links, ids, JSON */
const TECH = ['aq', 'nq', 'nto', 'eto', 'tlink', 'dto', '{{capToLabel}}', 'Search', 'Search tasks', 'Collection name', 'Paste backup JSON'];

/* a stand-in for page elements, enough for the rule */
function el(tag, attrs, kids) {
  const e = { tagName: tag.toUpperCase(), attrs: Object.assign({}, attrs), kids: kids || [], parent: null };
  e.kids.forEach((k) => { k.parent = e; });
  e.getAttribute = (n) => (n in e.attrs ? e.attrs[n] : null);
  e.hasAttribute = (n) => n in e.attrs;
  e.setAttribute = (n, v) => { e.attrs[n] = String(v); };
  e.closest = (sel) => { for (let n = e; n; n = n.parent) if (n.hasAttribute('data-nospell')) return n; return null; };
  e.matches = (sel) => e.tagName === 'INPUT' || e.tagName === 'TEXTAREA' || e.hasAttribute('contenteditable');
  e.querySelectorAll = () => { const l = []; const walk = (n) => n.kids.forEach((k) => { if (k.matches()) l.push(k); walk(k); }); walk(e); return l; };
  return e;
}
function app(tree, on) {
  const cache = storage(on === undefined ? {} : { 'wd-spellcheck': JSON.stringify(on) });
  const body = el('body', {}, tree);
  const p = page({ cache, document: { body } });
  return Object.assign(p, { body });
}

test('the setting is on unless it says off', () => {
  assert.equal(app([]).WD.spellcheckOn(), true);
  assert.equal(app([], false).WD.spellcheckOn(), false);
  assert.equal(app([], true).WD.spellcheckOn(), true);
  assert.equal(app([], 'no').WD.spellcheckOn(), true);
  assert.equal(app([], 0).WD.spellcheckOn(), true);
});

test('prose is checked, technical fields and other inputs are not', () => {
  const prose = el('textarea', {}), tech = el('input', { type: 'text', 'data-nospell': '' }), plain = el('input', { type: 'text' });
  const date = el('input', { type: 'date' }), check = el('input', { type: 'checkbox' }), fixed = el('div', { contenteditable: 'false' });
  const note = el('div', { contenteditable: 'true' });
  const inNo = el('div', { 'data-nospell': '' }, [el('textarea', {})]);
  const { WD, body } = app([prose, tech, plain, date, check, fixed, note, inNo]);
  WD.applySpellcheck(body);
  assert.equal(prose.getAttribute('spellcheck'), 'true');
  assert.equal(plain.getAttribute('spellcheck'), 'true');
  assert.equal(note.getAttribute('spellcheck'), 'true');
  assert.equal(tech.getAttribute('spellcheck'), 'false');
  assert.equal(inNo.kids[0].getAttribute('spellcheck'), 'false');
  assert.equal(date.getAttribute('spellcheck'), null);
  assert.equal(check.getAttribute('spellcheck'), null);
  assert.equal(fixed.getAttribute('spellcheck'), null);
});

test('changing the setting applies at once and everything is off when it is off', () => {
  const prose = el('textarea', {}), tech = el('input', { type: 'text', 'data-nospell': '' });
  const { WD, body, cache } = app([prose, tech]);
  WD.applySpellcheck(body);
  assert.equal(prose.getAttribute('spellcheck'), 'true');
  WD.setSpellcheck(false);
  assert.equal(prose.getAttribute('spellcheck'), 'false');
  assert.equal(tech.getAttribute('spellcheck'), 'false');
  assert.equal(JSON.parse(cache.getItem('wd-spellcheck')), false);
  WD.setSpellcheck(true);
  assert.equal(prose.getAttribute('spellcheck'), 'true');
  assert.equal(tech.getAttribute('spellcheck'), 'false');
});

test('a reserved reminder title field is prose', () => {
  const reminder = el('input', { type: 'text', 'aria-label': 'Reminder title' });
  const { WD, body } = app([reminder]);
  WD.applySpellcheck(body);
  assert.equal(reminder.getAttribute('spellcheck'), 'true');
});

test('with no page, no spell checker or a bad root nothing breaks (FR-008)', () => {
  const { WD } = page({ cache: storage() });
  assert.doesNotThrow(() => { WD.applySpellcheck(undefined); WD.applySpellcheck({}); WD.setSpellcheck(false); });
});

test('the setting is a display preference: not in the data or a backup', () => {
  const { WD, cache } = app([]);
  WD.setSpellcheck(false);
  const d = WD.load();
  assert.equal(JSON.stringify(d).includes('spellcheck'), false);
  assert.equal(cache.getItem('wd-spellcheck'), 'false');
});

test('every text field on every page has a kind, and the kind is right', () => {
  assert.ok(all.length > 40);
  for (const f of all) {
    const prose = PROSE.includes(f.key), tech = TECH.includes(f.key);
    assert.ok(prose || tech, f.file + ': field "' + f.key + '" is not listed as prose or technical in tests/spellcheck.test.js');
    assert.equal(f.technical, tech, f.file + ': field "' + f.key + '" is ' + (tech ? 'technical but not marked data-nospell' : 'prose but marked data-nospell'));
  }
});

test('the page scan finds the fields named in the plan', () => {
  const by = (file, key) => all.find((f) => f.file === file && f.key === key);
  assert.equal(by('Doubts.dc.html', 'ntext').technical, false);
  assert.equal(by('Doubts.dc.html', 'ans').technical, false);
  assert.equal(by('Doubts.dc.html', 'nudge').technical, false);
  assert.equal(by('Doubts.dc.html', 'nto').technical, true);
  assert.equal(by('Doubts.dc.html', 'eto').technical, true);
  assert.equal(by('Task.dc.html', 'ttitle').technical, false);
  assert.equal(by('Task.dc.html', 'tdesc').technical, false);
  assert.equal(by('Task.dc.html', 'logtext').technical, false);
  assert.equal(by('Task.dc.html', 'tlink').technical, true);
  assert.equal(by('Notes.dc.html', 'ntitle').technical, false);
  assert.equal(by('Notes.dc.html', 'nq').technical, true);
  assert.equal(by('Assistant.dc.html', 'aschat').technical, false);
  assert.equal(by('Assistant.dc.html', 'qtext').technical, false);
  assert.equal(by('Archive.dc.html', 'aq').technical, true);
});

test('notes: inline code and code blocks are not checked; the block menu lets Shift + right-click through', () => {
  const schema = fs.readFileSync(path.join(root, 'note-editor/schema.mjs'), 'utf8');
  assert.match(schema, /NoteCodeMark = quiet\(Code, \{ excludes: '' \}\)\.configure\(\{ HTMLAttributes: \{ spellcheck: 'false' \} \}\)/);
  assert.match(schema, /\{ spellcheck: 'false' \}\), \['code', 0\]/);
  const blocks = fs.readFileSync(path.join(root, 'note-editor/blocks.mjs'), 'utf8');
  assert.match(blocks, /text\.spellcheck = false;\s*text\.setAttribute\('data-nospell'/);
  const index = fs.readFileSync(path.join(root, 'note-editor/index.mjs'), 'utf8');
  assert.match(index, /contextmenu: \(view, event\) => \{[^]*?if \(event\.shiftKey[^]*?\) return false;/);
});

test('canvas: code, names and the other boxes the editor builds are technical', () => {
  const cv = fs.readFileSync(path.join(root, 'canvas-editor.js'), 'utf8');
  assert.match(cv, /class="cv-code-ta" data-nospell spellcheck="false"/);
  assert.equal((cv.match(/<input type="text" data-nospell class="cv-rename"/g) || []).length, 2);
  assert.doesNotMatch(cv, /cv-edit'[^\n]*data-nospell/);
});

test('Settings has a labelled switch that calls the setting', () => {
  const s = fs.readFileSync(path.join(root, 'Settings.dc.html'), 'utf8');
  assert.match(s, /Check spelling while typing/);
  assert.match(s, /WD\.setSpellcheck\(/);
  assert.match(s, /aria-describedby="spellhelp"/);
});

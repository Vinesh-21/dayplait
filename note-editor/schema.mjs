/**
 * The editor's blocks, formats, keys and Undo.
 *
 * The note is a flat list: every block is a direct child of the document, and how deep a list item
 * is, is one of its properties. The shapes match the block descriptions in markdown.mjs.
 * See specs/001-wysiwyg-note-editor/data-model.md and contracts/editor-interface.md.
 */
import { Node, Mark, Extension } from '@tiptap/core';
import Document from '@tiptap/extension-document';
import Text from '@tiptap/extension-text';
import Paragraph from '@tiptap/extension-paragraph';
import Heading from '@tiptap/extension-heading';
import CodeBlock from '@tiptap/extension-code-block';
import HorizontalRule from '@tiptap/extension-horizontal-rule';
import Image from '@tiptap/extension-image';
import { Table, TableRow, TableCell, TableHeader } from '@tiptap/extension-table';
import Bold from '@tiptap/extension-bold';
import Italic from '@tiptap/extension-italic';
import Strike from '@tiptap/extension-strike';
import Code from '@tiptap/extension-code';
import { UndoRedo } from '@tiptap/extensions';
import { Plugin, PluginKey, TextSelection, NodeSelection, Selection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { closeHistory } from '@tiptap/pm/history';
import { tableEditing, goToNextCell, TableMap, CellSelection } from '@tiptap/pm/tables';
import { read, split, plainLinks, isEmpty, depthAfter } from './markdown.mjs';
import { shown } from './links.mjs';
import { folding, newUid, endOf, startOf, enclosing, foldKey, isClosed, setOpen } from './folding.mjs';

const MAX_DEPTH = 4;

/* an attribute that is not copied to a new block and is written only where renderHTML says */
const hidden = (value) => ({ default: value, rendered: false, keepOnSplit: false });
const kept = (value) => ({ default: value, rendered: false });

/* the editor's own keys, shortcuts and conversions replace the ones the packages bring */
const quiet = (extension, more) => extension.extend(Object.assign({
  addKeyboardShortcuts: () => ({}), addInputRules: () => [], addPasteRules: () => [], addProseMirrorPlugins: () => [],
}, more));

const blockAttributes = (type, extra) => Object.assign({ class: 'nt-block' + (extra ? ' ' + extra : ''), 'data-block-type': type });

/* ---------- blocks ---------- */
const NoteParagraph = quiet(Paragraph, {
  addAttributes: () => ({ sid: hidden(null) }),
  parseHTML: () => [{ tag: 'div[data-block-type="paragraph"]' }, { tag: 'p' }],
  renderHTML: () => ['div', blockAttributes('paragraph'), 0],
});

const NoteHeading = quiet(Heading, {
  addAttributes: () => ({ level: kept(1), sid: hidden(null) }),
  parseHTML: () => [1, 2, 3].flatMap((level) => [{ tag: `div[data-block-type="heading"][data-level="${level}"]`, attrs: { level } }, { tag: 'h' + level, attrs: { level } }]),
  renderHTML: ({ node }) => ['div', Object.assign(blockAttributes('heading', 'nt-h' + node.attrs.level), { role: 'heading', 'aria-level': String(node.attrs.level + 1), 'data-level': String(node.attrs.level) }), 0],
});

const Item = Node.create({
  name: 'item',
  group: 'block',
  content: 'inline*',
  defining: true,
  addAttributes: () => ({ kind: kept('bullet'), depth: kept(1), indent: kept(null), marker: kept(null), number: kept(null), checked: kept(false), sid: hidden(null) }),
  parseHTML: () => [{
    tag: 'div[data-block-type="item"]',
    contentElement: '.nt-text',
    getAttrs: (el) => ({ kind: el.dataset.kind || 'bullet', depth: Number(el.dataset.depth) || 1, checked: el.dataset.checked === 'true' }),
  }],
  renderHTML({ node }) {
    const { kind, depth, number, checked } = node.attrs;
    const attributes = Object.assign(blockAttributes('item', 'nt-item'), { 'data-kind': kind, 'data-depth': String(depth) });
    if (kind === 'ordered') attributes['data-number'] = (number || '1') + '.';
    if (kind !== 'todo') return ['div', attributes, ['div', { class: 'nt-text' }, 0]];
    attributes['data-checked'] = String(!!checked);
    return ['div', attributes,
      ['span', { class: 'nt-check', contenteditable: 'false', role: 'checkbox', 'aria-checked': String(!!checked), 'aria-label': 'To-do' }],
      ['div', { class: 'nt-text' }, 0]];
  },
});

const Quote = Node.create({
  name: 'quote',
  group: 'block',
  content: 'inline*',
  defining: true,
  addAttributes: () => ({ sid: hidden(null) }),
  parseHTML: () => [{ tag: 'div[data-block-type="quote"]' }, { tag: 'blockquote' }],
  renderHTML: () => ['div', blockAttributes('quote', 'nt-quote'), 0],
});

const NoteCode = quiet(CodeBlock, {
  addAttributes: () => ({ info: kept(''), fence: kept('```'), closed: kept(true), sid: hidden(null) }),
  parseHTML: () => [{ tag: 'pre', preserveWhitespace: 'full' }],
  renderHTML: () => ['pre', Object.assign(blockAttributes('codeBlock', 'nt-code'), { spellcheck: 'false' }), ['code', 0]],
});

/* content the editor cannot format: its characters exactly, with note links and tasks that open */
const PlainText = Node.create({
  name: 'plain',
  group: 'block',
  content: 'text*',
  marks: '',
  whitespace: 'pre',
  defining: true,
  addAttributes: () => ({ sid: hidden(null) }),
  parseHTML: () => [{ tag: 'div[data-block-type="plain"]', preserveWhitespace: 'full' }],
  renderHTML: () => ['div', blockAttributes('plain', 'nt-plain'), 0],
});

const Divider = quiet(HorizontalRule, {
  name: 'divider',
  addAttributes: () => ({ sid: hidden(null) }),
  parseHTML: () => [{ tag: 'hr' }],
  renderHTML: () => ['hr', blockAttributes('divider', 'nt-divider')],
});

/* ---------- toggles: a title with an arrow; the blocks up to its closing marker fold under it ---------- */
const Toggle = Node.create({
  name: 'toggle',
  group: 'block',
  content: 'inline*',
  defining: true,
  addAttributes: () => ({ level: kept(0), sid: hidden(null), uid: hidden(null) }),
  parseHTML: () => [{
    tag: 'div[data-block-type="toggle"]',
    contentElement: '.nt-text',
    getAttrs: (el) => ({ level: Math.min(4, Math.max(0, Number(el.dataset.level) || 0)) }),
  }],
  /* drawn by hand so that the arrow's open state can change without the editor reading it as an edit */
  addNodeView: () => ({ node, decorations }) => {
    const dom = document.createElement('div');
    const arrow = document.createElement('button');
    const text = document.createElement('div');
    arrow.type = 'button';
    arrow.className = 'nt-arrow';
    arrow.contentEditable = 'false';
    arrow.setAttribute('aria-label', 'Toggle');
    text.className = 'nt-text';
    dom.append(arrow, text);
    const draw = (current, decos) => {
      const { level } = current.attrs;
      for (const name of Array.from(dom.classList)) if (/^nt-t\d$/.test(name)) dom.classList.remove(name);
      dom.classList.add('nt-block', 'nt-toggle', 'nt-t' + level);
      dom.dataset.blockType = 'toggle';
      dom.dataset.level = String(level);
      if (level) { text.setAttribute('role', 'heading'); text.setAttribute('aria-level', String(level + 1)); } else { text.removeAttribute('role'); text.removeAttribute('aria-level'); }
      const shut = (decos || []).some((d) => d.spec && d.spec.closed);
      const value = String(!shut);
      if (arrow.getAttribute('aria-expanded') !== value) arrow.setAttribute('aria-expanded', value);
    };
    draw(node, decorations);
    return {
      dom,
      contentDOM: text,
      update(updated, decos) {
        if (updated.type !== node.type) return false;
        draw(updated, decos);
        return true;
      },
      ignoreMutation: (mutation) => arrow.contains(mutation.target) || (mutation.type === 'attributes' && mutation.target === dom),
    };
  },
  renderHTML({ node }) {
    const { level } = node.attrs;
    const attributes = Object.assign(blockAttributes('toggle', 'nt-toggle nt-t' + level), { 'data-level': String(level) });
    const text = { class: 'nt-text' };
    if (level) Object.assign(text, { role: 'heading', 'aria-level': String(level + 1) });
    return ['div', attributes,
      ['button', { class: 'nt-arrow', type: 'button', contenteditable: 'false', 'aria-label': 'Toggle', 'aria-expanded': 'true' }],
      ['div', text, 0]];
  },
});

/* the marker that ends a toggle: never shown, never selected */
const ToggleEnd = Node.create({
  name: 'toggleEnd',
  group: 'block',
  atom: true,
  selectable: false,
  draggable: false,
  addAttributes: () => ({ sid: hidden(null) }),
  parseHTML: () => [{ tag: 'div[data-block-type="toggleEnd"]' }],
  renderHTML: () => ['div', { class: 'nt-toggle-end', 'data-block-type': 'toggleEnd', 'aria-hidden': 'true' }],
  renderText: () => '',
});

/* ---------- sub pages: one row, shown with the child's title (specs/002-lite-notion-note-page) ---------- */
const PAGE_ID = /^[A-Za-z0-9_-]+$/;
const PageRow = Node.create({
  name: 'page',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,
  addAttributes: () => ({ id: kept(''), sid: hidden(null) }),
  parseHTML: () => [{ tag: 'div[data-block-type="page"]', getAttrs: (el) => (PAGE_ID.test(el.dataset.id || '') ? { id: el.dataset.id } : false) }],
  renderHTML: ({ node }) => ['div', Object.assign(blockAttributes('page', 'nt-subpage'), { 'data-id': node.attrs.id })],
  renderText: ({ node }) => `::page[${node.attrs.id}]`,
});

/* ---------- tables: rows of cells holding one line each; the first row is the header ---------- */
const NoteTable = quiet(Table, {
  addNodeView: null,
  addAttributes: () => ({ sid: hidden(null) }),
  parseHTML: () => [{ tag: 'div[data-block-type="table"]', contentElement: 'tbody' }, { tag: 'table' }],
  renderHTML: () => ['div', blockAttributes('table', 'nt-table'), ['table', ['tbody', 0]]],
  addProseMirrorPlugins: () => [tableEditing({ allowTableNodeSelection: true }), tableShape()],
});
const NoteRow = quiet(TableRow, { content: '(tableCell | tableHeader)*' });
const cell = (extension, tag) => quiet(extension, {
  content: 'inline*',
  addAttributes: () => ({ colspan: kept(1), rowspan: kept(1), colwidth: kept(null), align: kept(null) }),
  parseHTML: () => [{ tag, getAttrs: (el) => ({ align: el.getAttribute('data-align') }) }],
  renderHTML: ({ node }) => [tag, node.attrs.align ? { 'data-align': node.attrs.align } : {}, 0],
});
const NoteCell = cell(TableCell, 'td');
const NoteHeaderCell = cell(TableHeader, 'th');

/* after a change, the first row holds the header cells and a column has one alignment */
function tableShape() {
  return new Plugin({
    appendTransaction(transactions, before, after) {
      if (!transactions.some((tr) => tr.docChanged)) return null;
      const { tableCell, tableHeader } = after.schema.nodes;
      const tr = after.tr;
      after.doc.forEach((table, pos) => {
        if (table.type.name !== 'table') return;
        const align = [];
        table.forEach((row) => row.forEach((c, offset, i) => { align[i] = align[i] || c.attrs.align; }));
        table.forEach((row, rowOffset, r) => row.forEach((c, offset, i) => {
          const type = r === 0 ? tableHeader : tableCell;
          if (c.type !== type || c.attrs.align !== (align[i] || null)) {
            tr.setNodeMarkup(pos + 1 + rowOffset + 1 + offset, type, { ...c.attrs, align: align[i] || null });
          }
        }));
      });
      return tr.docChanged ? tr : null;
    },
  });
}

/* ---------- pictures ---------- */
const PICTURE_NAME = /^[a-f0-9]{32,64}\.(png|jpg|gif|webp|svg|bmp)$/;
const NotePicture = Image.extend({
  name: 'picture',
  group: 'block',
  inline: () => false,
  atom: true,
  selectable: true,
  draggable: false,
  addNodeView: null,
  addCommands: () => ({}),
  addInputRules: () => [],
  addAttributes: () => ({ name: kept(''), alt: kept(''), width: kept(null), sid: hidden(null) }),
  /* only a picture kept with the notes can be one: nothing else is ever loaded */
  parseHTML: () => [{
    tag: 'div[data-block-type="picture"]',
    getAttrs: (el) => (PICTURE_NAME.test(el.dataset.name || '') ? { name: el.dataset.name, alt: el.dataset.alt || '', width: Number(el.dataset.width) || null } : false),
  }],
  renderHTML: ({ node }) => {
    const { name, alt, width } = node.attrs;
    const attributes = Object.assign(blockAttributes('picture', 'nt-picture'), { 'data-name': name, 'data-alt': alt });
    if (width) attributes['data-width'] = String(width);
    return ['div', attributes];
  },
  renderText: ({ node }) => node.attrs.alt,
});

/* ---------- links inside Dayplait ---------- */
const reference = (name, attribute, data, className, label) => Node.create({
  name,
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => ({ [attribute]: kept('') }),
  parseHTML: () => [{ tag: `span[${data}]`, getAttrs: (el) => ({ [attribute]: el.getAttribute(data) }) }],
  renderHTML: ({ node }) => ['span', { class: 'nt-ref ' + className, [data]: node.attrs[attribute], role: 'link' }, label(node.attrs[attribute])],
  renderText: ({ node }) => label(node.attrs[attribute]),
});
const NoteLink = reference('noteLink', 'title', 'data-note-title', 'nt-note', (title) => title);
const TaskRef = reference('taskRef', 'id', 'data-task', 'nt-task', (id) => '#' + id);

/* a new line inside a block: Shift + Enter */
const LineBreak = Node.create({
  name: 'hardBreak',
  group: 'inline',
  inline: true,
  selectable: false,
  linebreakReplacement: true,
  parseHTML: () => [{ tag: 'br' }],
  renderHTML: () => ['br'],
  renderText: () => '\n',
});

/* ---------- formats ---------- */
const NoteCodeMark = quiet(Code, { excludes: '' }).configure({ HTMLAttributes: { spellcheck: 'false' } }); /* it can be combined with the others */

/* A web link is drawn without an address to follow: no menu, middle click or drag can open it. */
const WebLink = Mark.create({
  name: 'link',
  inclusive: false,
  addAttributes: () => ({ href: kept(''), title: kept(null) }),
  parseHTML: () => [
    { tag: 'span[data-href]', getAttrs: (el) => ({ href: el.getAttribute('data-href'), title: el.getAttribute('data-title') }) },
    { tag: 'a[href]', getAttrs: (el) => ({ href: el.getAttribute('href'), title: el.getAttribute('title') }) },
  ],
  renderHTML: ({ mark }) => {
    const attributes = { class: 'nt-link', 'data-href': mark.attrs.href, role: 'link', title: shown(mark.attrs.href) };
    if (mark.attrs.title) attributes['data-title'] = mark.attrs.title;
    return ['span', attributes, 0];
  },
});

/* ---------- between stored blocks and the document ---------- */
const MARK_NAMES = ['bold', 'italic', 'strike', 'code'];

function inlineToDoc(content) {
  return (content || []).map((n) => {
    const marks = MARK_NAMES.filter((m) => n[m]).map((type) => ({ type }));
    if (n.link) marks.push({ type: 'link', attrs: { href: n.link, title: n.linkTitle || null } });
    if (n.noteLink !== undefined) return { type: 'noteLink', attrs: { title: n.noteLink }, marks };
    if (n.taskRef !== undefined) return { type: 'taskRef', attrs: { id: n.taskRef }, marks };
    return n.text.split('\n').flatMap((text, i) => [...(i ? [{ type: 'hardBreak', marks }] : []), { type: 'text', text, marks }]);
  }).flat().filter((n) => n.type !== 'text' || n.text);
}

const textContent = (text) => (text ? [{ type: 'text', text }] : []);

function tableToDoc(b, sid) {
  const align = b.align || [];
  const width = Math.max(1, align.length, ...b.rows.map((r) => r.length));
  return {
    type: 'table',
    attrs: { sid },
    content: (b.rows.length ? b.rows : [[]]).map((row, r) => ({
      type: 'tableRow',
      content: Array.from({ length: width }, (_, i) => ({ type: r ? 'tableCell' : 'tableHeader', attrs: { align: align[i] || null }, content: inlineToDoc(row[i]) })),
    })),
  };
}

function tableFromDoc(node) {
  const rows = [];
  const align = [];
  node.forEach((row, offset, r) => {
    const cells = [];
    row.forEach((c, o, i) => { cells.push(inlineFromDoc(c)); if (!r) align[i] = c.attrs.align || null; });
    rows.push(cells);
  });
  return { type: 'table', align, rows };
}

/** One block description as a node of the document. */
export function blockToDoc(b) {
  const sid = b.sid ?? null;
  switch (b.type) {
    case 'heading': return { type: 'heading', attrs: { level: b.level, sid }, content: inlineToDoc(b.content) };
    case 'item': return { type: 'item', attrs: { kind: b.kind, depth: b.depth, indent: b.indent ?? null, marker: b.marker ?? null, number: b.number ?? null, checked: !!b.checked, sid }, content: inlineToDoc(b.content) };
    case 'quote': return { type: 'quote', attrs: { sid }, content: inlineToDoc(b.content) };
    case 'plain': return { type: 'plain', attrs: { sid }, content: textContent(b.text) };
    case 'codeBlock': return { type: 'codeBlock', attrs: { info: b.info || '', fence: b.fence || '```', closed: b.closed !== false, sid }, content: textContent(b.text) };
    case 'divider': return { type: 'divider', attrs: { sid } };
    case 'page': return { type: 'page', attrs: { id: b.id, sid } };
    case 'toggle': return { type: 'toggle', attrs: { level: b.level || 0, sid, uid: newUid() }, content: inlineToDoc(b.content) };
    case 'toggleEnd': return { type: 'toggleEnd', attrs: { sid } };
    case 'table': return tableToDoc(b, sid);
    case 'picture': return { type: 'picture', attrs: { name: b.name, alt: b.alt || '', width: b.width || null, sid } };
    default: return { type: 'paragraph', attrs: { sid }, content: inlineToDoc(b.content) };
  }
}

/** The whole document for a list of blocks. */
export function blocksToDoc(blocks) {
  const content = blocks.map(blockToDoc);
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}

/* whether two pieces of text have the same formatting, so that they are one piece */
const sameFormat = (a, b) => [...MARK_NAMES, 'link', 'linkTitle'].every((m) => (a[m] || false) === (b[m] || false));

function inlineFromDoc(node) {
  const out = [];
  node.forEach((child) => {
    const broken = child.type.name === 'hardBreak';
    const item = child.type.name === 'noteLink' ? { noteLink: child.attrs.title } : child.type.name === 'taskRef' ? { taskRef: child.attrs.id } : { text: broken ? '\n' : child.text };
    for (const mark of child.marks) {
      if (mark.type.name === 'link') {
        item.link = mark.attrs.href;
        if (mark.attrs.title) item.linkTitle = mark.attrs.title;
      } else if (!broken) item[mark.type.name] = true; /* a line break is never bold, italic or code */
    }
    const last = out[out.length - 1];
    if (item.text !== undefined && last?.text !== undefined && sameFormat(last, item)) last.text += item.text;
    else out.push(item);
  });
  return out;
}

/** The block description of one node of the document. */
export function blockFromDoc(node) {
  const a = node.attrs;
  const sid = a.sid === null ? {} : { sid: a.sid };
  switch (node.type.name) {
    case 'heading': return { type: 'heading', level: a.level, content: inlineFromDoc(node), ...sid };
    case 'item': return { type: 'item', kind: a.kind, depth: a.depth, indent: a.indent, marker: a.marker, number: a.number, checked: a.checked, content: inlineFromDoc(node), ...sid };
    case 'quote': return { type: 'quote', content: inlineFromDoc(node), ...sid };
    case 'plain': return { type: 'plain', text: node.textContent, ...sid };
    case 'codeBlock': return { type: 'codeBlock', info: a.info, fence: a.fence, closed: a.closed, text: node.textContent, ...sid };
    case 'divider': return { type: 'divider', ...sid };
    case 'page': return { type: 'page', id: a.id, ...sid };
    case 'toggle': return { type: 'toggle', level: a.level, content: inlineFromDoc(node), ...sid };
    case 'toggleEnd': return { type: 'toggleEnd', ...sid };
    case 'table': return { ...tableFromDoc(node), ...sid };
    case 'picture': return { type: 'picture', name: a.name, alt: a.alt, width: a.width, ...sid };
    default: return { type: 'paragraph', content: inlineFromDoc(node), ...sid };
  }
}

export function docToBlocks(doc) {
  const out = [];
  doc.forEach((node) => out.push(blockFromDoc(node)));
  return out;
}

/* ---------- keys ---------- */
/* the block holding the cursor, or the selected block */
export function currentBlock(state) {
  const { selection, doc } = state;
  if (selection instanceof NodeSelection && selection.node.isBlock) {
    const index = doc.resolve(selection.from).index(0);
    return { node: selection.node, index, pos: selection.from, selected: true };
  }
  const $from = selection.$from;
  if ($from.depth < 1) return null;
  return { node: $from.node(1), index: $from.index(0), pos: $from.before(1), selected: false, offset: $from.parentOffset };
}

const emptyNode = (schema, type, attrs) => schema.nodes[type].createAndFill(attrs || {});

/* puts an empty paragraph at `at` and the cursor into it */
function paragraphAt(view, at) {
  const tr = view.state.tr.insert(at, emptyNode(view.state.schema, 'paragraph'));
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView());
  return true;
}

/* what a new block started from this one is like */
function nextKind(node) {
  if (node.type.name === 'item') return ['item', { kind: node.attrs.kind, depth: node.attrs.depth, marker: node.attrs.marker, indent: node.attrs.indent }];
  if (node.type.name === 'quote' || node.type.name === 'plain') return [node.type.name, {}];
  return ['paragraph', {}];
}

/* the blocks from `index` to the end of the toggle that holds it leave it together: its closing
   marker moves to just before the block (research R6) */
function leaveToggle(view, index) {
  const { state } = view;
  const { doc } = state;
  const holder = enclosing(doc, index);
  if (holder < 0) return false;
  const end = endOf(doc, holder);
  if (end < 0) return false;
  const marker = doc.child(end);
  const at = positionOfBlock(doc, index);
  const from = positionOfBlock(doc, end);
  const tr = state.tr.delete(from, from + marker.nodeSize).insert(at, marker);
  view.dispatch(tr.scrollIntoView());
  return true;
}

/* Tab on a block right after a toggle takes it into that toggle */
function enterToggle(view, index) {
  const { state } = view;
  const { doc } = state;
  if (index < 1 || doc.child(index - 1).type.name !== 'toggleEnd') return false;
  const marker = doc.child(index - 1);
  const [, last] = unitAt(doc, index);
  const from = positionOfBlock(doc, index - 1);
  const to = positionOfBlock(doc, last);
  const tr = state.tr.insert(to, marker).delete(from, from + marker.nodeSize);
  view.dispatch(tr.scrollIntoView());
  return true;
}

/* a toggle turned into an ordinary line: its closing marker goes, what was inside stays */
export function unwrapToggle(state, index, type) {
  const { doc } = state;
  const node = doc.child(index);
  const end = endOf(doc, index);
  const tr = state.tr;
  if (end >= 0) { const from = positionOfBlock(doc, end); tr.delete(from, from + doc.child(end).nodeSize); }
  const pos = positionOfBlock(doc, index);
  const sid = { sid: node.attrs.sid };
  const level = node.attrs.level;
  if (type === 'heading' && level >= 1 && level <= 3) tr.setNodeMarkup(pos, state.schema.nodes.heading, { ...sid, level });
  else if (type === 'heading' && level === 4) tr.replaceWith(pos, pos + node.nodeSize, state.schema.nodes.plain.create(sid, state.schema.text('#### ' + storedText(node.content, '<br>'))));
  else tr.setNodeMarkup(pos, state.schema.nodes.paragraph, sid);
  return tr;
}

/** The positions [from, to) of the toggle at `pos` and everything inside it, up to its closing marker. */
export function toggleSpan(doc, pos) {
  const node = doc.nodeAt(pos);
  const index = doc.resolve(pos).index(0);
  const end = node && node.type.name === 'toggle' ? endOf(doc, index) : -1;
  if (end < 0) return [pos, pos + (node ? node.nodeSize : 0)];
  return [pos, positionOfBlock(doc, end + 1)];
}

/** A text line, heading or line shown as `#### text` turned into a toggle of the same level, with
    its text as the title. The toggle starts out with nothing inside. Null for any other block. */
export function wrapInToggle(state, index) {
  const { doc, schema } = state;
  const node = doc.child(index);
  const pos = positionOfBlock(doc, index);
  const sid = node.attrs.sid ?? null;
  let level, content;
  if (node.type.name === 'paragraph') { level = 0; content = node.content; }
  else if (node.type.name === 'heading') { level = node.attrs.level; content = node.content; }
  else if (node.type.name === 'plain' && /^#### /.test(node.textContent) && !/\n/.test(node.textContent)) {
    level = 4;
    const text = node.textContent.slice(5).replace(/<br>/g, '\n');
    const parts = text.split('\n').flatMap((t, i) => [...(i ? [schema.nodes.hardBreak.create()] : []), ...(t ? [schema.text(t)] : [])]);
    content = parts.length ? schema.nodes.paragraph.create(null, parts).content : null;
  } else return null;
  const made = schema.nodes.toggle.create({ level, sid, uid: newUid() }, content);
  return state.tr.replaceWith(pos, pos + node.nodeSize, [made, schema.nodes.toggleEnd.create()]);
}

function enter(editor) {
  const view = editor.view;
  if (view.composing) return false;
  let state = view.state;
  let block = currentBlock(state);
  if (!block) return false;
  if (block.selected) return paragraphAt(view, block.pos + block.node.nodeSize);
  const inTable = tableAt(state);
  if (inTable) return cellBelow(view, inTable);
  if (block.node.type.name === 'codeBlock') {
    view.dispatch(state.tr.insertText('\n').scrollIntoView());
    return true;
  }
  if (!state.selection.empty) {
    view.dispatch(state.tr.deleteSelection());
    state = view.state;
    block = currentBlock(state);
  }
  /* beside a line break, the break becomes the border between the two blocks */
  const { $from } = state.selection;
  const beside = $from.nodeAfter?.type.name === 'hardBreak' ? $from.pos : $from.nodeBefore?.type.name === 'hardBreak' ? $from.pos - 1 : null;
  if (beside !== null) {
    view.dispatch(state.tr.delete(beside, beside + 1));
    state = view.state;
    block = currentBlock(state);
  }
  const { node, pos, offset } = block;
  const name = node.type.name;
  const { schema } = state;
  /* inside a toggle, Enter on an empty line takes the line out of it */
  if (name === 'paragraph' && !node.content.size && enclosing(state.doc, block.index) >= 0) return leaveToggle(view, block.index);
  /* at the end of a closed toggle's title, the new line goes after the toggle, not into it */
  if (name === 'toggle' && offset === node.content.size && isClosed(state, node.attrs.uid)) {
    const after = endOf(state.doc, block.index);
    if (after >= 0) return paragraphAt(view, positionOfBlock(state.doc, after + 1));
  }
  /* Enter on an empty item or quote line ends the list or quote */
  if ((name === 'item' || name === 'quote') && !node.content.size) {
    view.dispatch(state.tr.setNodeMarkup(pos, schema.nodes.paragraph, { sid: node.attrs.sid }));
    return true;
  }
  const [type, attrs] = nextKind(node);
  /* at the start of a block with text, the new empty line goes above and the block is untouched */
  if (offset === 0 && node.content.size) {
    view.dispatch(state.tr.insert(pos, emptyNode(schema, name === 'heading' ? 'paragraph' : type, name === 'heading' ? {} : attrs)).scrollIntoView());
    return true;
  }
  const at = state.selection.from;
  const rest = node.content.cut(offset);
  const next = schema.nodes[type].create(attrs, rest);
  const tr = state.tr.delete(at, pos + node.nodeSize - 1);
  const after = pos + tr.doc.nodeAt(pos).nodeSize;
  tr.insert(after, next);
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView());
  return true;
}

const BREAKABLE = ['paragraph', 'item', 'quote'];
const isSpace = (node) => node.type.name === 'hardBreak' || (node.isText && !node.text.trim());

/* Shift + Enter starts a new line inside a paragraph, list item, quote or table cell. Elsewhere, and
   with nothing before the cursor, where a line break would not be stored, it does what Enter does;
   at the start of a cell it does nothing. */
function lineBreak(editor) {
  const view = editor.view;
  if (view.composing) return false;
  const { selection, schema, tr } = view.state;
  const { $from, $to } = selection;
  const inCell = /cell/.test($from.parent.type.spec.tableRole || '');
  if (!(selection instanceof TextSelection) || $from.parent !== $to.parent || !(inCell || BREAKABLE.includes($from.parent.type.name))) return enter(editor);
  const before = $from.parent.content.cut(0, $from.parentOffset);
  if (before.content.every(isSpace)) return inCell ? true : enter(editor);
  view.dispatch(tr.replaceSelectionWith(schema.nodes.hardBreak.create(), true).scrollIntoView());
  return true;
}

/* a stretch of formatted text as it is stored, for a block that holds characters only; `line` is
   what a line break becomes there */
function storedText(fragment, line = '\n') {
  let out = '';
  fragment.descendants((n) => {
    if (n.isText) out += n.text;
    else if (n.type.name === 'hardBreak') out += line;
    else if (n.type.name === 'noteLink') out += '[[' + n.attrs.title + ']]';
    else if (n.type.name === 'taskRef') out += '#' + n.attrs.id;
    return true;
  });
  return out;
}

const holdsTextOnly = (node) => node.type.name === 'codeBlock' || node.type.name === 'plain';
/* a line shown as written keeps a line break as it is stored */
const breakIn = (node) => (node.type.name === 'plain' ? '<br>' : '\n');

/* where the cursor is in a table: the table, its place, and the row and column; null elsewhere */
export function tableAt(state) {
  const { selection } = state;
  const $from = selection instanceof CellSelection ? selection.$anchorCell : selection.$from;
  if ($from.depth < 1 || $from.node(1).type.name !== 'table') return null;
  const table = $from.node(1), pos = $from.before(1);
  let cellDepth = $from.depth;
  while (cellDepth > 1 && !/cell/.test($from.node(cellDepth).type.spec.tableRole || '')) cellDepth--;
  const cellPos = selection instanceof CellSelection ? selection.$anchorCell.pos : cellDepth > 1 ? $from.before(cellDepth) : null;
  if (cellPos === null) return null;
  const map = TableMap.get(table);
  const rect = map.findCell(cellPos - pos - 1);
  return { table, pos, map, row: rect.top, column: rect.left };
}

/* Enter in a cell moves to the cell below, and from the last row to a new paragraph after the table */
function cellBelow(view, at) {
  const { table, pos, map, row, column } = at;
  if (row === map.height - 1) return paragraphAt(view, pos + table.nodeSize);
  const start = pos + 1 + map.map[(row + 1) * map.width + column];
  const end = start + view.state.doc.nodeAt(start).nodeSize - 1;
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, end)).scrollIntoView());
  return true;
}

/* joins the block at `index` + 1 onto the end of the block at `index`. The editing engine's own join
   would drop note links and task references when the upper block holds characters only. */
function join(state, index, pos) {
  const upper = state.doc.child(index), lower = state.doc.child(index + 1);
  const start = pos - upper.nodeSize;
  if (upper.type.name === 'paragraph' && !upper.content.size) {
    const tr = state.tr.delete(start, pos);
    return tr.setSelection(TextSelection.create(tr.doc, start + 1));
  }
  const at = pos - 1;
  const tr = state.tr.delete(pos, pos + lower.nodeSize);
  if (lower.content.size) {
    if (holdsTextOnly(upper)) tr.insertText(storedText(lower.content, breakIn(upper)), at);
    else tr.insert(at, lower.content);
  }
  return tr.setSelection(TextSelection.create(tr.doc, at));
}

/* Backspace, and every other key that deletes backwards, at the start of a block (FR-005) */
export function deleteBackward(state, dispatch) {
  if (!state.selection.empty) return false;
  /* at the start of a cell nothing is removed or joined */
  if (tableAt(state)) return state.selection.$from.parentOffset === 0;
  const block = currentBlock(state);
  if (!block || block.offset !== 0) return false;
  const { node, pos, index } = block;
  const name = node.type.name;
  const { schema, doc } = state;
  const send = (tr) => { dispatch?.(tr.scrollIntoView()); return true; };
  if (name === 'toggle') return send(unwrapToggle(state, index));
  if (name === 'heading' || name === 'item' || name === 'quote' || (name === 'codeBlock' && !node.content.size)) {
    return send(state.tr.setNodeMarkup(pos, schema.nodes.paragraph, { sid: node.attrs.sid }));
  }
  if (name === 'codeBlock' || index === 0) return true;
  const previous = doc.child(index - 1);
  /* just after a toggle, the cursor goes back into it and nothing is removed */
  if (previous.type.name === 'toggleEnd') {
    const start = startOf(doc, index - 1);
    let target = index - 2;
    if (start >= 0 && isClosed(state, doc.child(start).attrs.uid)) target = start;
    while (target > 0 && doc.child(target).type.name === 'toggleEnd') target--;
    const node2 = doc.child(target);
    if (!node2.isTextblock) return true;
    return send(state.tr.setSelection(TextSelection.create(doc, positionOfBlock(doc, target) + 1 + node2.content.size)));
  }
  if (previous.isTextblock) return send(join(state, index - 1, pos));
  /* a picture, table or divider above is selected; a second Backspace removes it */
  const start = pos - previous.nodeSize;
  let tr = state.tr;
  if (!node.content.size) tr = tr.delete(pos, pos + node.nodeSize);
  return send(tr.setSelection(NodeSelection.create(tr.doc, start)));
}

/* Delete, and every other key that deletes forwards, at the end of a block */
export function deleteForward(state, dispatch) {
  if (!state.selection.empty) return false;
  if (tableAt(state)) return state.selection.$from.parentOffset === state.selection.$from.parent.content.size;
  const block = currentBlock(state);
  if (!block || block.offset !== block.node.content.size) return false;
  const { node, pos, index } = block;
  if (index === state.doc.childCount - 1) return true;
  const next = state.doc.child(index + 1);
  /* a toggle and its closing marker are not joined onto the line above or removed by a key */
  if (next.type.name === 'toggleEnd' || next.type.name === 'toggle') return true;
  const after = pos + node.nodeSize;
  const send = (tr) => { dispatch?.(tr.scrollIntoView()); return true; };
  if (next.isTextblock) return send(join(state, index, after));
  let tr = state.tr;
  let at = after;
  if (!node.content.size) { tr = tr.delete(pos, after); at = pos; }
  return send(tr.setSelection(NodeSelection.create(tr.doc, at)));
}

/* indents (+1) or outdents (-1) a list item, taking the items nested under it along */
function indent(editor, by) {
  const { state } = editor.view;
  const block = currentBlock(state);
  if (!block || block.node.type.name !== 'item') return false;
  const { doc } = state;
  const { node, index, pos } = block;
  const depth = node.attrs.depth;
  const above = index ? doc.child(index - 1) : null;
  const deepest = above && above.type.name === 'item' ? Math.min(MAX_DEPTH, above.attrs.depth + 1) : 1;
  if (by > 0 && depth + 1 > deepest) return true;
  if (by < 0 && depth === 1) return true;
  const tr = state.tr;
  let at = pos;
  for (let i = index; i < doc.childCount; i++) {
    const child = doc.child(i);
    if (i > index && !(child.type.name === 'item' && child.attrs.depth > depth)) break;
    tr.setNodeMarkup(at, null, { ...child.attrs, depth: Math.max(1, Math.min(MAX_DEPTH, child.attrs.depth + by)), indent: null });
    at += child.nodeSize;
  }
  editor.view.dispatch(tr);
  return true;
}

/* Up or Down past a code block, table, picture or divider that starts or ends the note */
function pastEdge(editor, direction) {
  const view = editor.view;
  const block = currentBlock(view.state);
  if (!block) return false;
  const edge = direction < 0 ? block.index === 0 : block.index === view.state.doc.childCount - 1;
  if (!edge || !['codeBlock', 'table', 'picture', 'divider'].includes(block.node.type.name)) return false;
  /* in a table, only the first row leads upwards out of it and only the last row downwards */
  const inTable = !block.selected && tableAt(view.state);
  if (inTable && inTable.row !== (direction < 0 ? 0 : inTable.map.height - 1)) return false;
  if (!block.selected && !view.endOfTextblock(direction < 0 ? 'up' : 'down')) return false;
  return paragraphAt(view, direction < 0 ? 0 : view.state.doc.content.size);
}

/* ticks or unticks the to-do at `pos`, as a change of its own that one Undo takes back */
export function toggleTodo(view, pos) {
  const node = view.state.doc.nodeAt(pos);
  if (!view.editable || !node || node.type.name !== 'item' || node.attrs.kind !== 'todo') return false;
  view.dispatch(closeHistory(view.state.tr).setNodeMarkup(pos, null, { ...node.attrs, checked: !node.attrs.checked }));
  view.dispatch(closeHistory(view.state.tr));
  return true;
}

/* bold, italic and the rest, where the block can hold formatting. The key is used up either way, so
   the web view does not act on it. */
function format(editor, name) {
  if (!editor.isEditable) return false;
  editor.commands.toggleMark(name);
  return true;
}

/* the note link or task reference the cursor stands for: selected, or around it in a plain line */
export function linkAtCursor(state) {
  const { selection } = state;
  if (selection instanceof NodeSelection && selection.node.type.name === 'noteLink') return { noteLink: selection.node.attrs.title };
  if (selection instanceof NodeSelection && selection.node.type.name === 'taskRef') return { taskRef: selection.node.attrs.id };
  const $from = selection.$from;
  if ($from.parent.type.name !== 'plain') return null;
  return plainLinks($from.parent.textContent).find((l) => $from.parentOffset >= l.from && $from.parentOffset <= l.to) || null;
}

/* every key the engine would delete with, including those only a Mac has */
function deleteKeys(editor) {
  const run = (command) => () => !editor.view.composing && command(editor.state, editor.view.dispatch);
  const mac = typeof navigator !== 'undefined' && /Mac|iP(hone|ad|od)/.test(navigator.platform);
  const back = ['Backspace', 'Mod-Backspace', 'Shift-Backspace', 'Alt-Backspace', ...(mac ? ['Ctrl-h', 'Ctrl-Alt-Backspace'] : [])];
  const forward = ['Delete', 'Mod-Delete', 'Alt-Delete', 'Shift-Delete', ...(mac ? ['Ctrl-d', 'Alt-d'] : [])];
  return Object.fromEntries([...back.map((k) => [k, run(deleteBackward)]), ...forward.map((k) => [k, run(deleteForward)])]);
}

const Keys = Extension.create({
  name: 'noteKeys',
  priority: 1000,
  addOptions: () => ({ open: () => {}, link: () => false, toolbar: () => false }),
  addKeyboardShortcuts() {
    const { editor, options } = this;
    return {
      Enter: () => enter(editor),
      'Shift-Enter': () => lineBreak(editor),
      'Mod-Enter': () => {
        const link = linkAtCursor(editor.state);
        if (link) { options.open(link); return true; }
        const block = currentBlock(editor.state);
        if (block && !block.selected && block.node.type.name === 'toggle') return setOpen(editor.view, block.pos);
        if (block && (block.node.type.name === 'codeBlock' || block.node.type.name === 'table')) return paragraphAt(editor.view, block.pos + block.node.nodeSize);
        if (block) return toggleTodo(editor.view, block.pos);
        return false;
      },
      'Mod-b': () => format(editor, 'bold'),
      'Mod-i': () => format(editor, 'italic'),
      'Mod-Shift-x': () => format(editor, 'strike'),
      'Mod-Shift-X': () => format(editor, 'strike'),
      'Mod-e': () => format(editor, 'code'),
      /* with nothing to act on, the key goes on to Quick capture */
      'Mod-k': () => options.link(),
      'Alt-F10': () => options.toolbar(),
      'Alt-ArrowUp': () => moveBy(editor, -1),
      'Alt-ArrowDown': () => moveBy(editor, 1),
      ...deleteKeys(editor),
      /* in a table, Tab moves between cells; past the first or last cell it leaves the editor */
      Tab: () => {
        if (tableAt(editor.state)) return goToNextCell(1)(editor.state, editor.view.dispatch);
        const block = currentBlock(editor.state);
        if (block && !block.selected && editor.isEditable && enterToggle(editor.view, block.index)) return true;
        return indent(editor, 1);
      },
      'Shift-Tab': () => {
        if (tableAt(editor.state)) return goToNextCell(-1)(editor.state, editor.view.dispatch);
        const block = currentBlock(editor.state);
        if (block && editor.isEditable && enclosing(editor.state.doc, block.index) >= 0 && (block.node.type.name !== 'item' || block.node.attrs.depth === 1)) return leaveToggle(editor.view, block.index);
        return indent(editor, -1);
      },
      ArrowUp: () => pastEdge(editor, -1),
      ArrowDown: () => pastEdge(editor, 1),
    };
  },
});

/* ---------- moving blocks (FR-006, FR-017) ---------- */
const isBlankLine = (node) => node.type.name === 'paragraph' && node.content.content.every(isSpace);

const positionOfBlock = (doc, index) => {
  let pos = 0;
  for (let i = 0; i < index; i++) pos += doc.child(i).nodeSize;
  return pos;
};

/** The blocks that move together from `index`: [first, after the last]. An item takes the items
    nested under it, across empty lines. */
export function unitAt(doc, index) {
  const node = doc.child(index);
  let end = index + 1;
  if (node.type.name === 'toggle') {
    const closing = endOf(doc, index);
    if (closing >= 0) end = closing + 1;
  } else if (node.type.name === 'item') {
    for (let i = index + 1; i < doc.childCount; i++) {
      const child = doc.child(i);
      if (child.type.name === 'item' && child.attrs.depth > node.attrs.depth) end = i + 1;
      else if (!isBlankLine(child)) break;
    }
  }
  return [index, end];
}

/** Whether the blocks [start, end) may be put before the block now at `target`: somewhere else, and
    not where they would take over the nested items of another. */
export function canLand(doc, start, end, target) {
  if (target >= start && target <= end) return false;
  const first = doc.child(start);
  const depth = first.type.name === 'item' ? first.attrs.depth : 1;
  for (let i = target; i < doc.childCount; i++) {
    if (i >= start && i < end) continue;
    const next = doc.child(i);
    if (isBlankLine(next)) continue;
    return !(next.type.name === 'item' && next.attrs.depth > depth);
  }
  return true;
}

/* A moved item is never more than one level below the item above it, and at the first level when
   there is none above. Its stored indent stays unless it would read wrongly among its new
   neighbours. */
function fitMoved(tr, first, count) {
  const { doc } = tr;
  let allowed = 1;
  for (let i = first - 1; i >= 0; i--) {
    const node = doc.child(i);
    if (isBlankLine(node)) continue;
    if (node.type.name === 'item') allowed = Math.min(MAX_DEPTH, node.attrs.depth + 1);
    break;
  }
  let shift = null;
  for (let i = first; i < first + count; i++) {
    const node = tr.doc.child(i);
    if (isBlankLine(node)) continue;
    if (node.type.name !== 'item') { allowed = 1; continue; }
    if (shift === null) shift = Math.min(0, allowed - node.attrs.depth);
    const depth = Math.max(1, Math.min(allowed, node.attrs.depth + shift));
    if (depth !== node.attrs.depth) tr.setNodeMarkup(positionOfBlock(tr.doc, i), null, { ...node.attrs, depth });
    allowed = Math.min(MAX_DEPTH, depth + 1);
  }
  fitIndents(tr, first, count);
}

function fitIndents(tr, first, count) {
  const inList = (i) => i >= 0 && i < tr.doc.childCount && (tr.doc.child(i).type.name === 'item' || isBlankLine(tr.doc.child(i)));
  let from = first, to = first + count;
  while (inList(from - 1)) from--;
  while (inList(to)) to++;
  const items = [];
  for (let i = from; i < to; i++) {
    const node = tr.doc.child(i);
    if (node.type.name === 'item') items.push({ index: i, node, moved: i >= first && i < first + count, indent: node.attrs.indent });
  }
  /* whether every stored indent is read at the depth shown; an item without one is given one later */
  const readsRight = () => {
    const stack = [];
    return items.every((item) => {
      if (typeof item.indent !== 'string') { stack.length = Math.min(stack.length, item.node.attrs.depth - 1); return true; }
      return Math.min(depthAfter(stack, item.indent), MAX_DEPTH) === item.node.attrs.depth;
    });
  };
  if (readsRight()) return;
  /* take the indent of the nearest item at the same depth under the same parent */
  const sibling = (k, step) => {
    for (let j = k + step; j >= 0 && j < items.length; j += step) {
      if (items[j].node.attrs.depth < items[k].node.attrs.depth) return null;
      if (!items[j].moved && items[j].node.attrs.depth === items[k].node.attrs.depth) return items[j].indent;
    }
    return null;
  };
  items.forEach((item, k) => { if (item.moved) item.indent = item.node.attrs.depth === 1 ? '' : sibling(k, -1) ?? sibling(k, 1); });
  if (!readsRight()) items.forEach((item) => { if (item.moved) item.indent = item.node.attrs.depth === 1 ? '' : null; });
  for (const item of items) {
    if (!item.moved || item.indent === item.node.attrs.indent) continue;
    const pos = positionOfBlock(tr.doc, item.index);
    tr.setNodeMarkup(pos, null, { ...tr.doc.nodeAt(pos).attrs, indent: item.indent });
  }
}

/** The change that puts the blocks [start, end) before the block now at `target`. A cursor or
    selection inside them goes with them. */
export function moveTransaction(state, start, end, target) {
  const { doc, selection } = state;
  const from = positionOfBlock(doc, start), to = positionOfBlock(doc, end);
  const tr = state.tr.delete(from, to);
  const at = tr.mapping.map(positionOfBlock(doc, target));
  tr.insert(at, doc.content.cut(from, to));
  let index = 0;
  for (let pos = 0; pos < at; pos += tr.doc.child(index++).nodeSize);
  fitMoved(tr, index, end - start);
  if (selection.from >= from && selection.to <= to) {
    const json = selection.toJSON();
    for (const key of ['anchor', 'head']) if (key in json) json[key] += at - from;
    tr.setSelection(Selection.fromJSON(tr.doc, json));
  }
  return tr;
}

/* moves the blocks that hold the selection one place up (-1) or down (+1) */
export function moveBy(editor, step) {
  const view = editor.view;
  const { state } = view;
  if (!editor.isEditable || view.composing) return false;
  const { doc, selection } = state;
  const last = doc.childCount - 1;
  const start = Math.min(last, selection.$from.index(0));
  let end = unitAt(doc, start)[1];
  /* a selection over several blocks moves them all */
  const to = selection.empty ? start : Math.min(last, doc.resolve(Math.max(selection.from, selection.to - 1)).index(0));
  for (let i = start + 1; i <= to; i++) end = Math.max(end, unitAt(doc, i)[1]);
  let first = step < 0 ? start - 1 : end + 1;
  /* a whole toggle is passed in one step, not entered */
  if (step < 0 && first >= 0 && doc.child(first).type.name === 'toggleEnd') first = Math.max(0, startOf(doc, first));
  if (step > 0 && end < doc.childCount && doc.child(end).type.name === 'toggle') first = unitAt(doc, end)[1];
  for (let target = first; target >= 0 && target <= doc.childCount; target += step) {
    if (!canLand(doc, start, end, target)) continue;
    view.dispatch(closeHistory(moveTransaction(state, start, end, target)).scrollIntoView());
    view.dispatch(closeHistory(view.state.tr));
    break;
  }
  /* the key is used up even at the top or bottom, so that nothing else moves */
  return true;
}

/* ---------- typing shortcuts (FR-013) ---------- */
const SHORTCUTS = [
  [/^(#{1,3}) $/, (m) => ['heading', { level: m[1].length }]],
  [/^([-*]) $/, (m) => ['item', { kind: 'bullet', depth: 1, marker: m[1] }]],
  [/^(\d+)\. $/, (m) => ['item', { kind: 'ordered', depth: 1, number: m[1] }]],
  [/^\[\] $/, () => ['item', { kind: 'todo', depth: 1, checked: false }]],
  [/^> $/, () => ['quote', {}]],
  [/^```$/, () => ['codeBlock', {}]],
  [/^---$/, () => ['divider', {}]],
];

/* what the characters typed at the start of a block turn it into */
function shortcut(state, from, text) {
  const $from = state.doc.resolve(from);
  if ($from.depth !== 1) return null;
  const block = $from.parent;
  const bullet = block.type.name === 'item' && block.attrs.kind === 'bullet';
  if (block.type.name !== 'paragraph' && !bullet) return null;
  const typed = block.textBetween(0, $from.parentOffset, '', '\u0000') + text;
  for (const [pattern, make] of SHORTCUTS) {
    const m = pattern.exec(typed);
    if (!m) continue;
    const [type, attrs] = make(m);
    /* in a list, only the to-do box can be typed; a divider holds no text */
    if (bullet && !(type === 'item' && attrs.kind === 'todo')) return null;
    if (type === 'divider' && $from.parentOffset < block.content.size) return null;
    if (bullet) Object.assign(attrs, { depth: block.attrs.depth, indent: block.attrs.indent, marker: block.attrs.marker });
    return { pos: $from.before(1), length: typed.length, type, attrs };
  }
  return null;
}

/* Changes the block, in a step of its own after the typed characters, so that one Undo gives the
   characters back. */
function convert(view, { pos, length, type, attrs }) {
  const { schema } = view.state;
  const node = view.state.doc.nodeAt(pos);
  const sid = node.attrs.sid;
  const rest = node.content.cut(length);
  const tr = closeHistory(view.state.tr);
  let cursor = pos + 1;
  if (type === 'divider') {
    tr.replaceWith(pos, pos + node.nodeSize, [schema.nodes.divider.create({ sid }), schema.nodes.paragraph.create()]);
    cursor = pos + 2;
  } else if (type === 'codeBlock') {
    const code = storedText(rest);
    tr.replaceWith(pos, pos + node.nodeSize, schema.nodes.codeBlock.create({ sid }, code ? schema.text(code) : null));
  } else {
    tr.replaceWith(pos, pos + node.nodeSize, schema.nodes[type].create({ ...attrs, sid }, rest));
  }
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, cursor)).scrollIntoView());
  view.dispatch(closeHistory(view.state.tr));
}

function typingShortcuts() {
  return new Plugin({
    props: {
      handleTextInput(view, from, to, text) {
        if (view.composing || !view.editable || from !== to) return false;
        const found = shortcut(view.state, from, text);
        if (!found) return false;
        view.dispatch(view.state.tr.insertText(text, from, to));
        convert(view, found);
        return true;
      },
      /* characters that are being composed are looked at once they are committed */
      handleDOMEvents: {
        compositionend(view, event) {
          const committed = event.data;
          if (committed) setTimeout(() => {
            const { selection, doc } = view.state;
            if (view.isDestroyed || view.composing || !view.editable || !selection.empty) return;
            const before = doc.textBetween(selection.$from.start(), selection.from);
            const found = before.endsWith(committed) && shortcut(view.state, selection.from, '');
            if (found) {
              view.dispatch(closeHistory(view.state.tr));
              convert(view, found);
            }
          }, 60);
          return false;
        },
      },
    },
  });
}

/* ---------- note links and task references typed by hand (FR-015) ----------
   "[[title]]" becomes a link as its last bracket is typed. A task number may still be growing, so
   "#TASK-12" becomes a reference once the cursor leaves it; until then it is stored as one. */
const taskKey = new PluginKey('noteTypedTask');

const takesReferences = ($pos) => $pos.parent.inlineContent && !['codeBlock', 'plain'].includes($pos.parent.type.name)
  && !$pos.marks().some((m) => m.type.name === 'code');

/* the transaction that turns the typed task number into a reference, or null when it no longer reads
   as one */
function settle(state, range) {
  const { from, to } = range;
  if (to > state.doc.content.size || !/^#TASK-\d+$/.test(state.doc.textBetween(from, to, '', ' '))) return null;
  const marks = state.doc.resolve(from).marksAcross(state.doc.resolve(to)) || [];
  return state.tr.replaceWith(from, to, state.schema.nodes.taskRef.create({ id: state.doc.textBetween(from + 1, to) }, null, marks));
}

/** The document as it is to be stored, with a task number still being typed counted as a reference. */
export function storedDoc(state) {
  const range = taskKey.getState(state);
  return (range && settle(state, range)?.doc) || state.doc;
}

function typedReferences() {
  return new Plugin({
    key: taskKey,
    state: {
      init: () => null,
      apply(tr, range) {
        const set = tr.getMeta(taskKey);
        if (set !== undefined) return set;
        if (!range || !tr.docChanged) return range;
        const from = tr.mapping.map(range.from, 1), to = tr.mapping.map(range.to, -1);
        return to > from ? { from, to } : null;
      },
    },
    appendTransaction(transactions, before, after) {
      const range = taskKey.getState(after);
      if (!range || (after.selection.empty && after.selection.head === range.to)) return null;
      return (settle(after, range) || after.tr).setMeta(taskKey, null);
    },
    props: {
      handleTextInput(view, from, to, text) {
        if (view.composing || !view.editable || from !== to) return false;
        const $from = view.state.doc.resolve(from);
        if (!takesReferences($from)) return false;
        const before = $from.parent.textBetween(0, $from.parentOffset, '', '\u0000') + text;
        const task = /#TASK-\d+$/.exec(before);
        if (task && /\d$/.test(text)) {
          const end = from + text.length;
          view.dispatch(view.state.tr.insertText(text, from, to).setMeta(taskKey, { from: end - task[0].length, to: end }).scrollIntoView());
          return true;
        }
        const link = text === ']' && /\[\[([^\[\]\u0000]*[^\[\]\u0000\s][^\[\]\u0000]*)\]\]$/.exec(before);
        if (!link) return false;
        view.dispatch(view.state.tr.insertText(text, from, to));
        const start = from + text.length - link[0].length;
        const tr = closeHistory(view.state.tr).replaceWith(start, from + text.length, view.state.schema.nodes.noteLink.create({ title: link[1] }, null, $from.marks()));
        view.dispatch(tr);
        view.dispatch(closeHistory(view.state.tr));
        return true;
      },
      handleDOMEvents: {
        blur(view) {
          const range = taskKey.getState(view.state);
          if (range) setTimeout(() => { const now = taskKey.getState(view.state); if (!view.isDestroyed && now && !view.hasFocus()) view.dispatch((settle(view.state, now) || view.state.tr).setMeta(taskKey, null)); }, 0);
          return false;
        },
      },
    },
  });
}

/* ---------- behaviour that follows the document ---------- */
/* clickable stretches inside lines that are shown as written */
function plainDecorations(doc) {
  const out = [];
  doc.forEach((node, pos) => {
    if (node.type.name !== 'plain') return;
    for (const l of plainLinks(node.textContent)) {
      const attributes = l.noteLink !== undefined ? { class: 'nt-ref nt-note', 'data-note-title': l.noteLink } : { class: 'nt-ref nt-task', 'data-task': l.taskRef };
      out.push(Decoration.inline(pos + 1 + l.from, pos + 1 + l.to, { ...attributes, role: 'link' }));
    }
  });
  return DecorationSet.create(doc, out);
}

const Behaviour = Extension.create({
  name: 'noteBehaviour',
  addProseMirrorPlugins: () => [
    typingShortcuts(),
    typedReferences(),
    new Plugin({
      props: {
        decorations: (state) => plainDecorations(state.doc),
        handleDrop(view, event, slice, moved) {
          const hit = view.posAtCoords({ left: event.clientX, top: event.clientY });
          const target = hit && view.state.doc.resolve(hit.pos).parent;
          if (!target || !holdsTextOnly(target)) return false;
          const text = storedText(slice.content, breakIn(target));
          if (!text) return false;
          event.preventDefault();
          const tr = view.state.tr;
          if (moved) tr.deleteSelection();
          view.dispatch(tr.insertText(text, tr.mapping.map(hit.pos)));
          return true;
        },
      },
    }),
    new Plugin({
      /* a plain line that now reads as another kind of block becomes it once the cursor leaves */
      appendTransaction(transactions, before, after) {
        const was = before.selection.$from;
        if (was.depth < 1 || was.node(1).type.name !== 'plain') return null;
        let pos = was.before(1);
        for (const tr of transactions) pos = tr.mapping.map(pos, -1);
        const node = after.doc.nodeAt(pos);
        if (!node || node.type.name !== 'plain') return null;
        const { from, to } = after.selection;
        if (from > pos && to < pos + node.nodeSize) return null;
        const text = node.textContent;
        const found = read(text);
        if (found.length === 1 && found[0].type === 'plain') return null;
        if (!found.length) return null;
        const nodes = found.map((b, i) => after.schema.nodeFromJSON(blockToDoc({ ...b, sid: i ? undefined : node.attrs.sid ?? undefined })));
        return after.tr.replaceWith(pos, pos + node.nodeSize, nodes);
      },
    }),
    new Plugin({
      /* new numbered items count on from the one above */
      appendTransaction(transactions, before, after) {
        if (!transactions.some((tr) => tr.docChanged)) return null;
        const tr = after.tr;
        let list = [];
        after.doc.forEach((node, pos) => {
          if (node.type.name !== 'item') { if (!(node.type.name === 'paragraph' && !node.content.size)) list = []; return; }
          let { number } = node.attrs;
          if (node.attrs.kind === 'ordered' && !number) {
            number = '1';
            for (let i = list.length - 1; i >= 0 && list[i].depth >= node.attrs.depth; i--) {
              if (list[i].depth === node.attrs.depth) { if (list[i].number) number = String(Number(list[i].number) + 1); break; }
            }
            tr.setNodeMarkup(pos, null, { ...node.attrs, number });
          }
          list.push({ depth: node.attrs.depth, number: node.attrs.kind === 'ordered' ? number : null });
        });
        return tr.docChanged ? tr : null;
      },
    }),
  ],
});

/** Everything the editor is made of. `open` is called for a note link or task opened by keyboard. */
export function extensions({ open, link, toolbar, folds, onFold } = {}) {
  return [
    Document, Text, NoteParagraph, NoteHeading, Item, Quote, NoteCode, PlainText, Divider, PageRow, Toggle, ToggleEnd, NoteTable, NoteRow, NoteHeaderCell, NoteCell, NotePicture,
    NoteLink, TaskRef, LineBreak,
    quiet(Bold), quiet(Italic), quiet(Strike), NoteCodeMark, WebLink,
    /* one Undo reverses one change: what is typed without a pause counts as one */
    UndoRedo.configure({ depth: 200, newGroupDelay: 500 }),
    Keys.configure({ open: open || (() => {}), link: link || (() => false), toolbar: toolbar || (() => false) }),
    Behaviour,
    Extension.create({ name: 'noteFolding', addProseMirrorPlugins: () => [folding({ closed: folds || [], onFold })] }),
  ];
}

export { Selection, TextSelection, NodeSelection, foldKey };

/**
 * Inserting blocks: the "/" menu, the button beside a line, and the lists for note links and task
 * references.
 */
import { Plugin, PluginKey, Selection, TextSelection, NodeSelection } from '@tiptap/pm/state';
import { closeHistory } from '@tiptap/pm/history';
import { Suggestion, exitSuggestion } from '@tiptap/suggestion';
import { insertBlocks, choosePictures, blockHandle } from './blocks.mjs';
import { openActions } from './menus.mjs';
import { place } from './toolbar.mjs';
import { endOf, newUid } from './folding.mjs';

/* label, kind of block, its properties, further words it is found by */
const TYPES = [
  ['Text', 'paragraph', {}, 'paragraph'],
  ['Heading 1', 'heading', { level: 1 }, 'h1 title'],
  ['Heading 2', 'heading', { level: 2 }, 'h2'],
  ['Heading 3', 'heading', { level: 3 }, 'h3'],
  ['Toggle', 'toggle', { level: 0 }, 'fold collapse details dropdown'],
  ['Toggle H1', 'toggle', { level: 1 }, ''],
  ['Toggle H2', 'toggle', { level: 2 }, ''],
  ['Toggle H3', 'toggle', { level: 3 }, ''],
  ['Toggle H4', 'toggle', { level: 4 }, ''],
  ['Bulleted list', 'item', { kind: 'bullet' }, 'ul point'],
  ['Numbered list', 'item', { kind: 'ordered' }, 'ol ordered'],
  ['To-do list', 'item', { kind: 'todo' }, 'checkbox check'],
  ['Quote', 'quote', {}, 'blockquote'],
  ['Code block', 'codeBlock', {}, 'pre'],
  ['Divider', 'divider', {}, 'line rule', 'full'],
  ['Table', 'table', {}, 'grid', 'full'],
  ['Image', 'picture', {}, 'picture photo', 'full'],
  ['Page', 'page', {}, 'subpage sub page new note', 'notes'],
  ['Note link', 'noteLink', {}, 'note'],
  ['Task reference', 'taskRef', {}, ''],
];
const INLINE = ['noteLink', 'taskRef'];
const TEXTUAL = ['paragraph', 'heading', 'item', 'quote', 'codeBlock'];
const simple = (text) => String(text).toLowerCase().replace(/[\s-]+/g, '');

const inCell = (node) => /cell/.test(node.type.spec.tableRole || '');

/* the choices for a search; a table cell holds one line, so only links go into it. The Notes page
   (options.blocks === 'notes') offers pages as well as every other block; other pages have no Page entry. */
function typesFor(query, cell, mode) {
  const q = simple(query);
  const wanted = mode === 'notes' ? ['', 'full', 'notes'] : ['', 'full'];
  return TYPES.filter(([label, type, , words, scope = '']) => wanted.includes(scope) && (!cell || INLINE.includes(type))
    && (!q || simple(label).includes(q) || words.split(' ').some((w) => w && w.startsWith(q))))
    .map(([label, type, attrs]) => ({ label, type, attrs }));
}

let menus = 0;

/* A list to choose from. With `search` it has a field of its own; without, the person types in the
   note and `show` is given what they typed. */
function listMenu(s, { label, search, entries, pick, cancel, anchor }) {
  const id = 'nt-list-' + ++menus;
  const element = document.createElement('div');
  element.className = 'nt-slash';
  const list = document.createElement('ul');
  list.id = id;
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', label);
  let field = null, shown = [], at = 0;
  const owner = () => field || s.editor.view.dom;

  const mark = (i) => {
    at = i;
    Array.from(list.children).forEach((row, n) => row.setAttribute('aria-selected', String(n === at)));
    const row = list.children[at];
    if (!row) { owner().removeAttribute('aria-activedescendant'); return; }
    owner().setAttribute('aria-activedescendant', row.id);
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
  };
  const take = (i) => { const entry = shown[i]; if (entry && !entry.disabled) pick(entry); };
  const show = (query) => {
    shown = entries(query);
    list.textContent = '';
    shown.forEach((entry, i) => {
      const row = document.createElement('li');
      row.id = id + '-' + i;
      row.setAttribute('role', 'option');
      if (entry.disabled) row.setAttribute('aria-disabled', 'true');
      row.textContent = entry.label;
      if (entry.disabled) {
        const why = document.createElement('small');
        why.textContent = entry.disabled;
        row.append(why);
      }
      row.addEventListener('mousedown', (e) => e.preventDefault());
      row.addEventListener('mousemove', () => { if (at !== i) mark(i); });
      row.addEventListener('click', () => take(i));
      list.append(row);
    });
    element.querySelector('.nt-nothing')?.remove();
    if (!shown.length) {
      const none = document.createElement('p');
      none.className = 'nt-nothing';
      none.setAttribute('role', 'status');
      none.textContent = 'Nothing matches';
      element.append(none);
    }
    mark(Math.max(0, shown.findIndex((e) => !e.disabled)));
    if (element.isConnected) place(element, anchor(), false);
  };
  /* true when the key was used */
  const key = (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && shown.length) { mark((at + step + shown.length) % shown.length); return true; }
    if (event.key === 'Enter' && shown.length) { take(at); return true; }
    return false;
  };

  if (search) {
    field = document.createElement('input');
    field.type = 'text';
    field.setAttribute('data-nospell', '');
    field.setAttribute('role', 'combobox');
    field.setAttribute('aria-expanded', 'true');
    field.setAttribute('aria-controls', id);
    field.setAttribute('aria-label', label);
    field.placeholder = 'Search';
    field.addEventListener('input', () => show(field.value));
    field.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.isComposing) return;
      if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); cancel(); }
      else if (key(e)) e.preventDefault();
      else if (e.key === 'Enter') e.preventDefault();
    });
    element.append(field);
  }
  element.append(list);

  /* a press anywhere else puts the list away */
  const outside = (e) => { if (e.type === 'resize' || !element.contains(e.target)) cancel(true); };
  document.addEventListener('pointerdown', outside, true);
  window.addEventListener('resize', outside);
  s.root.append(element);
  show('');
  field?.focus();

  return {
    show, key,
    remove() {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', outside);
      if (!field && !s.dead) s.editor.view.dom.removeAttribute('aria-activedescendant');
      element.remove();
    },
  };
}

export function closeInsert(s) {
  s.picker?.remove();
  s.picker = null;
}

/* ---------- making the chosen block ---------- */
function newTable(schema) {
  const row = (type) => schema.nodes.tableRow.create(null, [0, 1].map(() => schema.nodes[type].create()));
  return schema.nodes.table.create(null, [row('tableHeader'), row('tableCell'), row('tableCell')]);
}

const textOf = (node) => node.textBetween(0, node.content.size, '', (leaf) => (leaf.type.name === 'noteLink' ? `[[${leaf.attrs.title}]]` : leaf.type.name === 'taskRef' ? '#' + leaf.attrs.id : leaf.type.name === 'hardBreak' ? '\n' : ''));

/* Turns the block at `pos` into the chosen type, keeping its text, or puts a block that holds no
   text after it. `typed` is the "/" and search to take out. One Undo takes it all back. */
function makeBlock(view, { type, attrs }, pos, typed) {
  const { schema } = view.state;
  if (type === 'divider' || type === 'table') {
    insertBlocks(view, pos, [type === 'table' ? newTable(schema) : schema.nodes.divider.create()], typed);
    return;
  }
  const tr = closeHistory(view.state.tr);
  if (typed) tr.delete(typed.from, typed.to);
  const at = typed ? tr.doc.resolve(typed.from).before(1) : pos;
  const node = tr.doc.nodeAt(at);
  const name = node.type.name;
  /* a toggle turned into another kind of line leaves its contents where they are */
  if (name === 'toggle' && type !== 'toggle') {
    const closing = endOf(tr.doc, tr.doc.resolve(at).index(0));
    if (closing >= 0) {
      let from = 0;
      for (let i = 0; i < closing; i++) from += tr.doc.child(i).nodeSize;
      tr.delete(from, from + tr.doc.child(closing).nodeSize);
    }
  }
  if (type === 'toggle') {
    const made = () => schema.nodes.toggle.create({ level: attrs.level, uid: newUid() });
    if (name === 'toggle') {
      tr.setNodeMarkup(at, schema.nodes.toggle, { ...node.attrs, level: attrs.level });
      tr.setSelection(Selection.near(tr.doc.resolve(Math.min(typed ? typed.from : at + node.nodeSize - 1, tr.doc.content.size)), -1));
      view.dispatch(tr.scrollIntoView());
      view.dispatch(closeHistory(view.state.tr));
      view.focus();
      return;
    }
    if (node.isTextblock && name !== 'codeBlock' && name !== 'plain') {
      tr.setNodeMarkup(at, schema.nodes.toggle, { level: attrs.level, sid: node.attrs.sid ?? null, uid: newUid() });
      tr.insert(at + node.nodeSize, schema.nodes.toggleEnd.create());
      tr.setSelection(Selection.near(tr.doc.resolve(Math.min(typed ? typed.from : at + node.nodeSize - 1, tr.doc.content.size)), -1));
    } else {
      const after = at + node.nodeSize;
      tr.insert(after, [made(), schema.nodes.toggleEnd.create()]);
      tr.setSelection(Selection.near(tr.doc.resolve(after + 1), 1));
    }
    view.dispatch(tr.scrollIntoView());
    view.dispatch(closeHistory(view.state.tr));
    view.focus();
    return;
  }
  const wanted = (extra) => {
    if (type !== 'item') return { ...attrs, ...extra };
    const was = name === 'item' ? node.attrs : {};
    return { kind: attrs.kind, depth: was.depth || 1, indent: was.indent ?? null, marker: was.marker ?? null, number: was.kind === attrs.kind ? was.number : null, checked: false, ...extra };
  };
  let cursor = typed ? typed.from : null;
  if (!node.isTextblock) {
    /* a picture, table or divider stays; the new block follows it */
    const after = at + node.nodeSize;
    tr.insert(after, schema.nodes[type].create(wanted()));
    cursor = after + 1;
  } else if (name === 'codeBlock' || name === 'plain') {
    if (type === name) return;
    /* each line becomes a block of the new type */
    const lines = node.textContent.split('\n');
    const made = lines.map((line, i) => schema.nodes[type].create(wanted(i ? {} : { sid: node.attrs.sid }), line ? schema.text(line) : null));
    tr.replaceWith(at, at + node.nodeSize, made);
    cursor = at + made[0].nodeSize - 1;
  } else if (type === 'codeBlock') {
    const code = textOf(node);
    tr.replaceWith(at, at + node.nodeSize, schema.nodes.codeBlock.create({ sid: node.attrs.sid }, code ? schema.text(code) : null));
    cursor = at + 1 + code.length;
  } else {
    tr.setNodeMarkup(at, schema.nodes[type], wanted({ sid: node.attrs.sid }));
    if (cursor === null) cursor = at + node.nodeSize - 1;
  }
  tr.setSelection(Selection.near(tr.doc.resolve(Math.min(cursor, tr.doc.content.size)), -1));
  view.dispatch(tr.scrollIntoView());
  view.dispatch(closeHistory(view.state.tr));
}

/* puts a note link or task reference where the typed search was, or at the cursor */
function putReference(view, node, typed) {
  const tr = closeHistory(view.state.tr);
  let from = typed ? typed.from : view.state.selection.from;
  const to = typed ? typed.to : view.state.selection.to;
  if (!tr.doc.resolve(from).parent.inlineContent) {
    /* nowhere to write here: a new line after the block */
    const block = tr.doc.nodeAt(from);
    const after = block ? from + block.nodeSize : tr.doc.content.size;
    tr.insert(after, view.state.schema.nodes.paragraph.create(null, node));
    from = after + 1;
  } else tr.replaceWith(from, to, node);
  tr.setSelection(TextSelection.create(tr.doc, from + node.nodeSize));
  view.dispatch(tr.scrollIntoView());
  view.dispatch(closeHistory(view.state.tr));
}

function noteEntries(s, query) {
  const q = query.trim().toLowerCase();
  return (s.options.notes?.() || []).map((n) => {
    const title = String(n.title || '');
    const disabled = !title.trim() ? 'Cannot be linked: it has no title' : title.includes(']') ? 'Cannot be linked: its title contains ]' : '';
    return { label: title.trim() ? title : 'Untitled note', value: title, disabled };
  }).filter((e) => e.label.toLowerCase().includes(q));
}
const taskEntries = (s, query) => {
  const q = query.trim().toLowerCase();
  return (s.options.tasks?.() || []).map((t) => ({ label: `${t.id} ${t.title || ''}`.trim(), value: t.id })).filter((e) => e.label.toLowerCase().includes(q));
};

/* the list of notes or tasks to link to */
function openPicker(s, type, typed, anchor) {
  closeInsert(s);
  const view = s.editor.view;
  const notes = type === 'noteLink';
  const close = (elsewhere) => { closeInsert(s); if (!elsewhere && !s.dead) view.focus(); };
  s.picker = listMenu(s, {
    label: notes ? 'Choose a note' : 'Choose a task',
    search: true,
    anchor,
    entries: (query) => (notes ? noteEntries(s, query) : taskEntries(s, query)),
    cancel: close,
    pick: (entry) => {
      close();
      if (s.dead || s.options.readOnly) return;
      putReference(view, view.state.schema.nodes[type].create(notes ? { title: entry.value } : { id: entry.value }), typed);
    },
  });
}

/* what choosing an entry does, whether it came from "/" or the button */
function choose(s, entry, pos, typed) {
  const view = s.editor.view;
  if (s.dead || s.options.readOnly) return;
  if (entry.type === 'page') {
    /* a new untitled note under this one; its row goes in at the cursor */
    const id = s.options.createPage?.();
    if (!id) return;
    view.focus();
    insertBlocks(view, pos, [view.state.schema.nodes.page.create({ id })], typed);
  } else if (entry.type === 'picture') choosePictures(s, pos, typed);
  else if (INLINE.includes(entry.type)) {
    const place = typed ? typed.from : view.state.selection.from;
    openPicker(s, entry.type, typed, () => view.coordsAtPos(Math.min(place, view.state.doc.content.size)));
  } else {
    view.focus();
    makeBlock(view, entry, pos, typed);
  }
}

/* ---------- the "/" menu ---------- */
const slashKey = new PluginKey('noteSlash');

export function slashPlugins(s) {
  let typedAt = null, menu = null, range = null;
  const drop = () => { menu?.remove(); menu = null; };
  /* the menu opens for a "/" the person types, not for one the cursor merely comes to */
  const watch = new Plugin({ props: { handleTextInput(view, from, to, text) { if (text === '/') typedAt = from; return false; } } });
  const suggestion = Suggestion({
    editor: s.editor,
    pluginKey: slashKey,
    char: '/',
    allowedPrefixes: [' '],
    decorationClass: 'nt-trigger',
    items: () => [],
    allow: ({ state, range: found }) => {
      const $from = state.doc.resolve(found.from);
      const kind = $from.parent.type.name;
      if (s.view || kind === 'codeBlock' || kind === 'plain') return false;
      const before = state.doc.textBetween(Math.max($from.start(), found.from - 1), found.from, '', (leaf) => (leaf.type.name === 'hardBreak' ? '\n' : 'x'));
      return !before || /\s/.test(before);
    },
    shouldShow: ({ range: found }) => found.from === typedAt,
    render: () => ({
      onStart(props) {
        closeInsert(s);
        range = props.range;
        const view = s.editor.view;
        const cell = () => inCell(view.state.doc.resolve(range.from).parent);
        menu = listMenu(s, {
          label: 'Insert a block',
          anchor: () => view.coordsAtPos(range.from),
          entries: (query) => typesFor(query, cell(), s.options.blocks),
          cancel: () => exitSuggestion(view, slashKey),
          pick: (entry) => {
            const typed = { ...range };
            const pos = view.state.doc.resolve(typed.from).before(1);
            exitSuggestion(view, slashKey);
            choose(s, entry, pos, typed);
          },
        });
        menu.show(props.query);
      },
      onUpdate(props) { range = props.range; menu?.show(props.query); },
      onKeyDown({ event }) {
        if (event.isComposing || !menu) return false;
        if (event.key === 'Escape') return true;
        return menu.key(event);
      },
      onExit() { typedAt = null; drop(); },
    }),
  });
  return [suggestion, watch];
}

/* ---------- the button and the handle beside a line ---------- */
export function insertButton(s) {
  return new Plugin({
    view(view) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'nt-insert';
      button.title = 'Insert block';
      button.setAttribute('aria-label', 'Insert block');
      button.textContent = '+';
      let hovered = null;
      /* the block the pointer is over, or else the one holding the cursor */
      const target = () => {
        const { doc, selection } = view.state;
        const index = hovered !== null && hovered < doc.childCount ? hovered : Math.min(selection.$from.index(0), doc.childCount - 1);
        let pos = 0;
        for (let i = 0; i < index; i++) pos += doc.child(i).nodeSize;
        return pos;
      };
      /* the block's actions, with the cursor in that block unless something there is selected */
      const actions = (index, box) => {
        closeInsert(s);
        let pos = 0;
        for (let i = 0; i < index; i++) pos += view.state.doc.child(i).nodeSize;
        const node = view.state.doc.child(index);
        const { from, to } = view.state.selection;
        if (from < pos || to > pos + node.nodeSize) {
          view.dispatch(view.state.tr.setSelection(node.isAtom ? NodeSelection.create(view.state.doc, pos) : Selection.near(view.state.doc.resolve(pos + 1))));
        }
        openActions(s, index, { x: box.left, y: box.bottom + 4 });
      };
      const handle = blockHandle(s, view, () => target(), actions);
      const move = () => {
        if (s.dead || s.dragging) return;
        button.hidden = handle.element.hidden = !view.editable || !!s.view;
        const dom = !button.hidden && view.nodeDOM(target());
        if (!dom || !dom.getBoundingClientRect) return;
        const block = dom.getBoundingClientRect(), root = s.root.getBoundingClientRect();
        const line = Math.min(block.height, 28);
        const size = button.offsetHeight || 24;
        const touch = document.documentElement.classList.contains('nt-touch');
        const top = block.top - root.top + (line - size) / 2;
        button.style.top = (touch ? Math.max(0, top) : top) + 'px';
        /* the large buttons of a touch screen go one under the other in a narrow window */
        handle.element.style.top = (touch && window.innerWidth < 600 ? Math.max(0, top) + size : touch ? Math.max(0, top) : top) + 'px';
      };
      /* only a mouse hovers; after a tap the buttons stay with the cursor */
      const point = (event) => {
        if (event.pointerType !== 'mouse' || s.dragging || button.contains(event.target) || handle.element.contains(event.target)) return;
        let pos = 0, found = null;
        for (let i = 0; i < view.state.doc.childCount; i++) {
          const box = view.nodeDOM(pos)?.getBoundingClientRect?.();
          if (box && event.clientY >= box.top && event.clientY <= box.bottom) { found = i; break; }
          pos += view.state.doc.child(i).nodeSize;
        }
        if (found !== null && found !== hovered) { hovered = found; move(); }
      };
      const leave = () => { if (s.dragging) return; hovered = null; move(); };
      button.addEventListener('mousedown', (e) => e.preventDefault());
      button.addEventListener('click', () => {
        if (s.dead || s.options.readOnly) return;
        closeInsert(s);
        let pos = target();
        let node = view.state.doc.nodeAt(pos);
        /* the Notes page: "+" adds an empty line below the block, and the menu then fills that line */
        if (s.options.blocks === 'notes' && !(node.type.name === 'paragraph' && !node.content.size)) {
          const below = pos + node.nodeSize;
          view.dispatch(closeHistory(view.state.tr).insert(below, view.state.schema.nodes.paragraph.create()));
          view.dispatch(closeHistory(view.state.tr));
          pos = below;
          node = view.state.doc.nodeAt(pos);
        }
        /* links go at the cursor when it is in this line, else at the line's end */
        const { from } = view.state.selection;
        if (!(from > pos && from < pos + node.nodeSize)) {
          const there = node.isTextblock ? TextSelection.create(view.state.doc, pos + node.nodeSize - 1) : NodeSelection.create(view.state.doc, pos);
          view.dispatch(view.state.tr.setSelection(there));
        }
        const cell = inCell(view.state.selection.$from.parent) && view.state.selection.$from.before(1) === pos;
        const close = (elsewhere) => { closeInsert(s); if (!elsewhere && !s.dead) view.focus(); };
        s.picker = listMenu(s, {
          label: 'Insert a block',
          search: true,
          anchor: () => button.getBoundingClientRect(),
          entries: (query) => typesFor(query, cell, s.options.blocks),
          cancel: close,
          pick: (entry) => { closeInsert(s); choose(s, entry, pos, null); },
        });
      });
      s.root.append(button, handle.element);
      s.root.addEventListener('pointermove', point);
      s.root.addEventListener('pointerleave', leave);
      const watching = window.ResizeObserver ? new ResizeObserver(move) : null;
      watching?.observe(s.root);
      move();
      return {
        update(v, before) { if (before.doc !== v.state.doc || !before.selection.eq(v.state.selection)) hovered = null; move(); },
        destroy() {
          watching?.disconnect();
          s.root.removeEventListener('pointermove', point);
          s.root.removeEventListener('pointerleave', leave);
          button.remove();
          handle.destroy();
          handle.element.remove();
          closeInsert(s);
        },
      };
    },
  });
}

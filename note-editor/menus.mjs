/**
 * The actions menu of a block: Edit as Markdown, Cut, Copy and Paste, with rows and columns in a
 * table and the description and size of a picture. Opened by right-click, the Menu key or
 * Shift + F10; Shift + right-click keeps the system's own menu.
 */
import { NodeSelection, TextSelection, Selection } from '@tiptap/pm/state';
import { closeHistory } from '@tiptap/pm/history';
import { addRowBefore, addRowAfter, deleteRow, addColumnBefore, addColumnAfter, deleteColumn, deleteTable } from '@tiptap/pm/tables';
import { blockFromDoc, tableAt, moveBy, unwrapToggle, wrapInToggle } from './schema.mjs';
import { loadPicture, drawnWidth, widestFor, LIMITS } from './blocks.mjs';
import { closeInsert } from './insert.mjs';
import { pasteContent } from './clipboard.mjs';
import { isEmpty } from './markdown.mjs';

const NO_PASTE = 'Dayplait could not read the clipboard. Press Ctrl or Cmd + V to paste.';

export function closeActions(s, refocus) {
  if (!s.menu) return;
  const { element, outside } = s.menu;
  s.menu = null;
  document.removeEventListener('pointerdown', outside, true);
  window.removeEventListener('resize', outside);
  element.remove();
  if (refocus && !s.dead) s.editor.view.focus();
}

const positionOf = (doc, index) => {
  let pos = 0;
  for (let i = 0; i < index; i++) pos += doc.child(i).nodeSize;
  return pos;
};

/* The menu's choices act on the selection, or on the whole block when nothing is selected: the text
   of a line, and a table, picture or divider as one piece. */
function wholeBlock(view, index) {
  if (!view.state.selection.empty) return;
  const pos = positionOf(view.state.doc, index);
  const node = view.state.doc.nodeAt(pos);
  const selection = node.isTextblock ? TextSelection.create(view.state.doc, pos + 1, pos + node.nodeSize - 1) : NodeSelection.create(view.state.doc, pos);
  view.dispatch(view.state.tr.setSelection(selection));
}

/* cut or copy: the system raises the event that clipboard.mjs answers */
function clipboard(s, index, command) {
  const view = s.editor.view;
  view.focus();
  if (view.state.selection.empty) view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, positionOf(view.state.doc, index))));
  document.execCommand(command);
}

/* everything the system's clipboard will hand over; throws when it is refused */
async function clipboardForms() {
  const got = { html: '', text: '', files: [] };
  if (!navigator.clipboard.read) return { ...got, text: await navigator.clipboard.readText() };
  for (const item of await navigator.clipboard.read()) {
    for (const type of item.types) {
      if (type === 'text/html') got.html = await (await item.getType(type)).text();
      else if (type === 'text/plain') got.text = await (await item.getType(type)).text();
      else if (type.startsWith('image/')) got.files.push(new File([await item.getType(type)], 'pasted.' + type.slice(6), { type }));
    }
  }
  return got;
}

async function paste(s, index) {
  const view = s.editor.view;
  view.focus();
  const before = view.state.doc;
  let got;
  try {
    got = await clipboardForms().catch(async () => ({ text: await navigator.clipboard.readText() }));
  } catch {
    s.options.notice?.(NO_PASTE);
    return;
  }
  if (s.dead || view.state.doc !== before || (!got.html && !got.text && !got.files?.length)) return;
  wholeBlock(view, index);
  pasteContent(s, got);
}

/* one change to a table, which one Undo takes back */
function changeTable(s, command) {
  const view = s.editor.view;
  command(view.state, (tr) => view.dispatch(closeHistory(tr).scrollIntoView()));
  view.dispatch(closeHistory(view.state.tr));
  view.focus();
}

/* changes a picture's description or width, leaving it selected */
function changePicture(s, index, attrs) {
  const view = s.editor.view;
  const pos = positionOf(view.state.doc, index);
  const node = view.state.doc.nodeAt(pos);
  if (s.dead || s.options.readOnly || node?.type.name !== 'picture') return;
  const tr = closeHistory(view.state.tr).setNodeMarkup(pos, null, { ...node.attrs, ...attrs });
  view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)));
  view.dispatch(closeHistory(view.state.tr));
  view.focus();
}

/* Smaller and Larger change the width by one tenth, within the limits */
async function resize(s, index, factor) {
  const node = s.editor.state.doc.child(index);
  const natural = await loadPicture(s.options.images, node.attrs.name);
  if (!natural || s.dead) return;
  const now = drawnWidth(natural, node.attrs.width);
  const least = Math.min(LIMITS.least, widestFor(natural));
  changePicture(s, index, { width: Math.round(Math.max(least, Math.min(now * factor, widestFor(natural)))) });
}

/* a one-line field for the description: Enter keeps the text, Escape leaves it as it was */
function describe(s, index, at) {
  closeActions(s);
  const element = document.createElement('form');
  element.className = 'nt-actions nt-describe';
  const field = document.createElement('input');
  field.type = 'text';
  field.value = s.editor.state.doc.child(index).attrs.alt || '';
  field.setAttribute('aria-label', 'Picture description');
  field.placeholder = 'Describe the picture';
  element.append(field);
  element.addEventListener('submit', (e) => {
    e.preventDefault();
    closeActions(s);
    changePicture(s, index, { alt: field.value.trim() });
  });
  element.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeActions(s, true); }
    else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); element.requestSubmit(); }
  });
  show(s, element, at);
  field.focus();
  field.select();
}

/* places a menu in the window; a press elsewhere closes it */
function show(s, element, at) {
  const outside = (e) => { if (e.type === 'resize' || !element.contains(e.target)) closeActions(s); };
  s.menu = { element, outside };
  s.root.append(element);
  const box = element.getBoundingClientRect();
  element.style.left = Math.max(8, Math.min(at.x, window.innerWidth - box.width - 8)) + 'px';
  element.style.top = Math.max(8, Math.min(at.y, window.innerHeight - box.height - 8)) + 'px';
  /* pointerdown: after a tap, the mouse events of that same tap are still to come */
  document.addEventListener('pointerdown', outside, true);
  window.addEventListener('resize', outside);
}

export function openActions(s, index, at) {
  closeActions(s);
  closeInsert(s);
  if (s.dead || index < 0 || index >= s.editor.state.doc.childCount) return;
  const readOnly = !!s.options.readOnly;
  const empty = isEmpty(blockFromDoc(s.editor.state.doc.child(index)));
  const element = document.createElement('div');
  element.className = 'nt-actions';
  element.setAttribute('role', 'menu');
  element.setAttribute('aria-label', 'Block actions');

  const item = (label, disabled, run) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.textContent = label;
    b.disabled = disabled;
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', () => { closeActions(s); run(); });
    element.append(b);
  };
  item('Edit as Markdown', readOnly || empty, () => s.openSource(index));
  item('Cut', readOnly, () => clipboard(s, index, 'cut'));
  item('Copy', false, () => clipboard(s, index, 'copy'));
  item('Paste', readOnly, () => paste(s, index));

  /* moving without dragging: the same move as Alt + Up and Alt + Down */
  const moveTo = (step) => {
    const view = s.editor.view;
    const pos = positionOf(view.state.doc, index);
    const node = view.state.doc.nodeAt(pos);
    view.focus();
    view.dispatch(view.state.tr.setSelection(node.isAtom ? NodeSelection.create(view.state.doc, pos) : Selection.near(view.state.doc.resolve(pos + 1))));
    moveBy(s.editor, step);
  };
  item('Move up', readOnly || index === 0, () => moveTo(-1));
  item('Move down', readOnly || index === s.editor.state.doc.childCount - 1, () => moveTo(1));

  const type = s.editor.state.doc.child(index).type.name;
  if (type === 'page') {
    /* the page itself is kept: it moves to the top level of its collection */
    item('Remove page row', readOnly, () => {
      const view = s.editor.view;
      const pos = positionOf(view.state.doc, index);
      view.focus();
      view.dispatch(closeHistory(view.state.tr).delete(pos, pos + view.state.doc.child(index).nodeSize));
      view.dispatch(closeHistory(view.state.tr));
    });
  }
  if (type === 'toggle') {
    /* the title stays as a line of the same level; what was inside stays where it is */
    item('Turn into text', readOnly, () => {
      const view = s.editor.view;
      view.focus();
      view.dispatch(closeHistory(unwrapToggle(view.state, index, 'heading')));
      view.dispatch(closeHistory(view.state.tr));
    });
  } else if (wrapInToggle(s.editor.state, index)) {
    item('Turn into toggle', readOnly, () => {
      const view = s.editor.view;
      view.focus();
      view.dispatch(closeHistory(wrapInToggle(view.state, index)));
      view.dispatch(closeHistory(view.state.tr));
    });
  }
  const cell = type === 'table' && tableAt(s.editor.state);
  if (cell && !readOnly) {
    item('Add row above', false, () => changeTable(s, addRowBefore));
    item('Add row below', false, () => changeTable(s, addRowAfter));
    item('Add column left', false, () => changeTable(s, addColumnBefore));
    item('Add column right', false, () => changeTable(s, addColumnAfter));
    /* without its last row or column there is no table */
    item('Delete row', false, () => changeTable(s, cell.map.height > 1 ? deleteRow : deleteTable));
    item('Delete column', false, () => changeTable(s, cell.map.width > 1 ? deleteColumn : deleteTable));
  }
  if (type === 'picture') {
    item('Description', readOnly, () => describe(s, index, at));
    item('Smaller', readOnly, () => resize(s, index, 0.9));
    item('Larger', readOnly, () => resize(s, index, 1.1));
    item('Original size', readOnly, () => changePicture(s, index, { width: null }));
  }

  element.addEventListener('keydown', (e) => {
    const items = Array.from(element.querySelectorAll('button:not(:disabled)'));
    const i = items.indexOf(document.activeElement);
    const go = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 }[e.key];
    e.stopPropagation();
    if (go !== undefined) { e.preventDefault(); items[(go + items.length) % items.length]?.focus(); }
    else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeActions(s, true); }
  });

  show(s, element, at);
  element.querySelector('button:not(:disabled)')?.focus();
}

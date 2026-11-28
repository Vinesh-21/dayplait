/**
 * The actions menu of a block: Edit as Markdown, Cut, Copy and Paste. Opened by right-click, the
 * Menu key or Shift + F10; Shift + right-click keeps the system's own menu.
 */
import { NodeSelection } from '@tiptap/pm/state';
import { blockFromDoc } from './schema.mjs';
import { isEmpty } from './markdown.mjs';

const NO_PASTE = 'Dayplait could not read the clipboard. Press Ctrl or Cmd + V to paste.';

export function closeActions(s, refocus) {
  if (!s.menu) return;
  const { element, outside } = s.menu;
  s.menu = null;
  document.removeEventListener('mousedown', outside, true);
  window.removeEventListener('resize', outside);
  element.remove();
  if (refocus && !s.dead) s.editor.view.focus();
}

const positionOf = (doc, index) => {
  let pos = 0;
  for (let i = 0; i < index; i++) pos += doc.child(i).nodeSize;
  return pos;
};

/* cut or copy the selected text, or the whole block when nothing is selected */
function clipboard(s, index, command) {
  const view = s.editor.view;
  view.focus();
  if (view.state.selection.empty) view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, positionOf(view.state.doc, index))));
  document.execCommand(command);
}

async function paste(s, index) {
  const view = s.editor.view;
  view.focus();
  let text = '';
  try {
    text = await navigator.clipboard.readText();
  } catch {
    s.options.notice?.(NO_PASTE);
    return;
  }
  if (s.dead || !text) return;
  if (view.state.selection.empty && view.state.selection.$from.index(0) !== index) return;
  view.pasteText(text);
}

export function openActions(s, index, at) {
  closeActions(s);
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

  element.addEventListener('keydown', (e) => {
    const items = Array.from(element.querySelectorAll('button:not(:disabled)'));
    const i = items.indexOf(document.activeElement);
    const go = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 }[e.key];
    e.stopPropagation();
    if (go !== undefined) { e.preventDefault(); items[(go + items.length) % items.length]?.focus(); }
    else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeActions(s, true); }
  });

  const outside = (e) => { if (e.type === 'resize' || !element.contains(e.target)) closeActions(s); };
  s.menu = { element, outside };
  s.root.append(element);
  const box = element.getBoundingClientRect();
  element.style.left = Math.max(8, Math.min(at.x, window.innerWidth - box.width - 8)) + 'px';
  element.style.top = Math.max(8, Math.min(at.y, window.innerHeight - box.height - 8)) + 'px';
  document.addEventListener('mousedown', outside, true);
  window.addEventListener('resize', outside);
  element.querySelector('button:not(:disabled)')?.focus();
}

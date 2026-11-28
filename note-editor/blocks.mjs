/**
 * The Markdown view of one block: its stored text, edited in place. What is typed is saved as it is
 * typed; Escape or Cancel puts the earlier text back; leaving it any other way keeps the changes.
 */
import { Plugin, PluginKey, TextSelection, Selection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { closeHistory } from '@tiptap/pm/history';
import { docToBlocks, blockToDoc } from './schema.mjs';
import { openBlock, applyBlock, replace, read, remember, split } from './markdown.mjs';

const key = new PluginKey('noteSource');

/* shows the view where the block is, and hides the block meanwhile */
export function sourcePlugin() {
  return new Plugin({
    key,
    state: {
      init: () => null,
      apply(tr, open) {
        const change = tr.getMeta(key);
        if (change !== undefined) return change;
        return open && tr.docChanged ? { ...open, pos: tr.mapping.map(open.pos) } : open;
      },
    },
    props: {
      decorations(state) {
        const open = key.getState(state);
        const node = open && state.doc.nodeAt(open.pos);
        if (!node) return null;
        return DecorationSet.create(state.doc, [
          Decoration.widget(open.pos, open.element, { key: 'nt-source', side: -1, stopEvent: () => true, ignoreSelection: true }),
          Decoration.node(open.pos, open.pos + node.nodeSize, { class: 'nt-hidden' }),
        ]);
      },
    },
  });
}

const button = (label, onClick) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  /* pressing a button must not count as leaving the view */
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('click', onClick);
  return b;
};

/* replaces only the blocks that differ, as one step that one Undo takes back */
function swap(editor, nodes) {
  const { doc } = editor.state;
  let start = 0, from = 0;
  while (start < Math.min(doc.childCount, nodes.length) && doc.child(start).eq(nodes[start])) from += doc.child(start++).nodeSize;
  let end = 0, to = doc.content.size;
  while (end < Math.min(doc.childCount, nodes.length) - start && doc.child(doc.childCount - 1 - end).eq(nodes[nodes.length - 1 - end])) to -= doc.child(doc.childCount - 1 - end++).nodeSize;
  if (from === to && start === nodes.length - end) return;
  const tr = closeHistory(editor.state.tr).replaceWith(from, to, nodes.slice(start, nodes.length - end));
  tr.setSelection(Selection.near(tr.doc.resolve(Math.min(from + 1, tr.doc.content.size))));
  editor.view.dispatch(tr);
  editor.view.dispatch(closeHistory(editor.state.tr));
}

export function openSource(s, index) {
  if (s.dead || s.options.readOnly) return;
  s.view?.apply();
  const { editor } = s;
  const blocks = docToBlocks(editor.state.doc);
  const opened = openBlock(blocks, s.memory, index);
  if (!opened) return;
  let pos = 0;
  for (let i = 0; i < index; i++) pos += editor.state.doc.child(i).nodeSize;

  const element = document.createElement('div');
  element.className = 'nt-source';
  element.contentEditable = 'false';
  const text = document.createElement('textarea');
  text.value = opened.text;
  text.spellcheck = false;
  text.setAttribute('aria-label', 'Markdown of this block');
  text.rows = 1;
  /* as tall as its text, wrapped lines included; set on the element itself, which the policy allows */
  const fit = () => {
    text.style.height = 'auto';
    text.style.height = text.scrollHeight + text.offsetHeight - text.clientHeight + 'px';
  };
  const onResize = () => fit();
  const bar = document.createElement('div');
  bar.className = 'nt-source-bar';
  element.append(text, bar);

  let closed = false;
  const typedBody = () => (text.value === opened.text ? opened.base : replace(opened.base, opened.sid, text.value, opened.count));
  const close = () => {
    closed = true;
    s.view = null;
    window.removeEventListener('resize', onResize);
    if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(key, null).setMeta('addToHistory', false));
  };

  const apply = () => {
    if (closed) return;
    const body = typedBody();
    const current = docToBlocks(editor.state.doc);
    close();
    if (body === opened.base) { s.deliver(body); return; }
    const next = applyBlock(s.memory, current, opened, body);
    s.deliver(body);
    if (next) {
      const raw = (sid) => s.memory.pieces.get(sid)?.raw;
      swap(editor, next.map((b) => editor.schema.nodeFromJSON(blockToDoc(b, raw(b.sid)))));
    } else {
      /* the blocks cannot be matched up, so the note is loaded afresh from what was typed */
      s.memory = remember(body);
      const raws = new Map(split(body).segments.map((p) => [p.sid, p.raw]));
      const list = read(body);
      swap(editor, (list.length ? list : [{ type: 'paragraph', content: [] }]).map((b) => editor.schema.nodeFromJSON(blockToDoc(b, raws.get(b.sid)))));
    }
  };
  const cancel = () => {
    if (closed) return;
    close();
    s.deliver(opened.base);
  };

  text.addEventListener('input', () => { fit(); s.deliver(typedBody()); });
  text.addEventListener('keydown', (e) => {
    const done = e.key === 'Enter' && (e.ctrlKey || e.metaKey);
    if (!done && e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    if (e.isComposing) return;
    if (done) apply(); else cancel();
    editor.view.focus();
  });
  /* leaving keeps the changes; looking at another window and coming back does not count */
  element.addEventListener('focusout', () => setTimeout(() => { if (!closed && !element.contains(document.activeElement)) apply(); }, 0));
  bar.append(button('Apply', () => { apply(); editor.view.focus(); }), button('Cancel', () => { cancel(); editor.view.focus(); }));

  s.view = { apply, cancel, discard: () => { closed = true; s.view = null; window.removeEventListener('resize', onResize); } };
  editor.view.dispatch(editor.state.tr.setMeta(key, { pos, element }).setMeta('addToHistory', false).setSelection(TextSelection.near(editor.state.doc.resolve(pos + 1))));
  fit();
  window.addEventListener('resize', onResize);
  text.focus();
  text.setSelectionRange(text.value.length, text.value.length);
}

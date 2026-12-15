/**
 * The Markdown view of one block: its stored text, edited in place. What is typed is saved as it is
 * typed; Escape or Cancel puts the earlier text back; leaving it any other way keeps the changes.
 */
import { Plugin, PluginKey, TextSelection, Selection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { closeHistory } from '@tiptap/pm/history';
import { addRowAfter, deleteRow, addColumnAfter, deleteColumn, deleteTable, TableMap } from '@tiptap/pm/tables';
import { docToBlocks, storedDoc, blockToDoc, unitAt, canLand, moveTransaction, tableAt } from './schema.mjs';
import { openBlock, applyBlock, replace, read, remember } from './markdown.mjs';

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
  const blocks = docToBlocks(storedDoc(editor.state));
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
  text.setAttribute('data-nospell', '');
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
      swap(editor, next.map((b) => editor.schema.nodeFromJSON(blockToDoc(b))));
    } else {
      /* the blocks cannot be matched up, so the note is loaded afresh from what was typed */
      s.memory = remember(body);
      const list = read(body);
      swap(editor, (list.length ? list : [{ type: 'paragraph', content: [] }]).map((b) => editor.schema.nodeFromJSON(blockToDoc(b))));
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

/* ---------- blocks that hold no text ---------- */
const STANDALONE = ['picture', 'table', 'divider', 'page'];

/** Puts blocks in place of the empty line at `pos`, or after the block there, as one change that one
    Undo takes back. `replace` is a stretch to remove in the same change. A line to type on follows. */
export function insertBlocks(view, pos, nodes, replace) {
  const tr = closeHistory(view.state.tr);
  if (replace) tr.delete(replace.from, replace.to);
  const at = replace ? tr.doc.resolve(replace.from).before(1) : pos;
  const node = tr.doc.nodeAt(at);
  const empty = node.type.name === 'paragraph' && !node.content.size;
  const from = empty ? at : at + node.nodeSize;
  tr.replaceWith(from, empty ? at + node.nodeSize : from, nodes);
  const end = from + nodes.reduce((n, b) => n + b.nodeSize, 0);
  const next = tr.doc.nodeAt(end);
  /* a new page always gets its own line after it, so the person can keep writing */
  const last = nodes[nodes.length - 1].type.name;
  if (STANDALONE.includes(last) && (last === 'page' || !next || !next.isTextblock)) {
    tr.insert(end, view.state.schema.nodes.paragraph.create());
  }
  tr.setSelection(Selection.near(tr.doc.resolve(nodes[0].type.name === 'table' ? from : end), 1));
  view.dispatch(tr.scrollIntoView());
  view.dispatch(closeHistory(view.state.tr));
}

/* ---------- pictures ---------- */
export const AT_ONCE = 20;
/* a picture is never shown wider or taller than this, and is not resized to less than this width */
export const LIMITS = { least: 48, widest: 1200, tallest: 1600 };

/** The widest a picture of this shape may be shown. */
export const widestFor = (natural) => Math.min(LIMITS.widest, (LIMITS.tallest * natural.w) / natural.h);

/** The width a picture is drawn at, before a narrow window shrinks it. `chosen` may be none. */
export function drawnWidth(natural, chosen) {
  const most = widestFor(natural);
  return Math.min(chosen ? Math.max(chosen, LIMITS.least) : natural.w, most);
}

const loaded = new Map();
const carried = new Map();
/** A picture that has been shown, as text that can travel with a copy; undefined if it has not. */
export const pictureData = (name) => carried.get(name);

/** { url, w, h } of a saved picture, or null when there is none. */
export function loadPicture(images, name) {
  let found = loaded.get(name);
  if (!found) {
    found = Promise.resolve(images?.get(name)).then((blob) => blob && new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => carried.set(name, reader.result);
      reader.readAsDataURL(blob);
      const url = URL.createObjectURL(blob);
      const img = new window.Image();
      img.onload = () => resolve({ url, w: img.naturalWidth || 300, h: img.naturalHeight || 150 });
      img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
      img.src = url;
    })).then((result) => result || null, () => null);
    loaded.set(name, found);
    /* a file that is missing now may arrive later */
    found.then((result) => { if (!result) loaded.delete(name); });
  }
  return found;
}

/** Draws a picture, or a placeholder for a missing one, inside its block. */
export function drawPicture(box, { name, alt, width }, images, handle) {
  const turn = (box.ntTurn = (box.ntTurn || 0) + 1);
  return loadPicture(images, name).then((found) => {
    if (box.ntTurn !== turn) return;
    const frame = document.createElement('span');
    frame.className = 'nt-frame';
    box.ntPicture = found;
    if (!found) {
      frame.classList.add('nt-missing');
      frame.textContent = 'Picture not found' + (alt ? ': ' + alt : '');
    } else {
      const img = document.createElement('img');
      img.alt = alt || '';
      img.draggable = false;
      img.style.width = drawnWidth(found, width) + 'px';
      img.src = found.url;
      frame.append(img);
      if (handle) frame.append(handle);
    }
    box.replaceChildren(frame);
  });
}

function pictureView(s) {
  return (first, view, getPos) => {
    let node = first;
    const box = document.createElement('div');
    box.className = 'nt-block nt-picture';
    box.dataset.blockType = 'picture';
    box.contentEditable = 'false';
    const handle = document.createElement('span');
    handle.className = 'nt-resize';
    handle.title = 'Drag to resize';
    handle.setAttribute('aria-hidden', 'true'); /* the keyboard resizes through the actions menu */
    const draw = () => drawPicture(box, node.attrs, s.options.images, handle);
    draw();

    let end = null;
    handle.addEventListener('pointerdown', (e) => {
      const img = box.querySelector('img');
      if (!view.editable || !img || e.button !== 0 || end) return;
      e.preventDefault();
      e.stopPropagation();
      const start = { x: e.clientX, width: img.getBoundingClientRect().width, style: img.style.width };
      const most = Math.min(widestFor(box.ntPicture), box.clientWidth);
      let width = null;
      const move = (m) => {
        if (width === null && Math.abs(m.clientX - start.x) < 6) return;
        width = Math.round(Math.max(Math.min(LIMITS.least, most), Math.min(start.width + m.clientX - start.x, most)));
        img.style.width = width + 'px';
      };
      /* where the pointer was let go counts, even if the last move was not reported */
      const up = (u) => { move(u); end(true); };
      const stop = () => end(false);
      const key = (k) => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); end(false); } };
      end = (keep) => {
        end = null;
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        handle.removeEventListener('pointercancel', stop);
        handle.removeEventListener('lostpointercapture', stop);
        window.removeEventListener('keydown', key, true);
        if (!keep || width === null || !view.editable) { img.style.width = start.style; return; }
        view.dispatch(closeHistory(view.state.tr).setNodeMarkup(getPos(), null, { ...node.attrs, width }));
        view.dispatch(closeHistory(view.state.tr));
      };
      handle.setPointerCapture?.(e.pointerId);
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
      handle.addEventListener('pointercancel', stop);
      handle.addEventListener('lostpointercapture', stop);
      window.addEventListener('keydown', key, true);
    });
    handle.addEventListener('mousedown', (e) => e.preventDefault());
    handle.addEventListener('contextmenu', (e) => e.preventDefault());

    return {
      dom: box,
      update(next) {
        if (next.type !== node.type) return false;
        const same = next.attrs.name === node.attrs.name;
        node = next;
        const img = box.querySelector('img');
        if (same && img) {
          img.alt = node.attrs.alt || '';
          img.style.width = drawnWidth(box.ntPicture, node.attrs.width) + 'px';
        } else draw();
        return true;
      },
      stopEvent: (event) => event.target === handle,
      ignoreMutation: () => true,
      destroy: () => end?.(false),
    };
  };
}

export const pictureViews = (s) => new Plugin({ props: { nodeViews: { picture: pictureView(s) } } });

/** The files of a drop that is meant for a note: one with a picture or a folder in it. Null otherwise. */
export function droppedFiles(images, event) {
  const data = event.dataTransfer;
  if (!images || !data || !Array.from(data.types || []).includes('Files')) return null;
  const folders = [];
  for (const item of Array.from(data.items || [])) {
    const entry = item.kind === 'file' && item.webkitGetAsEntry?.();
    if (entry && entry.isDirectory) folders.push(entry.name);
  }
  const files = Array.from(data.files).filter((f) => !folders.includes(f.name));
  if (!folders.length && !files.some((f) => images.isPicture(f))) return null;
  return { files, folders: folders.length };
}

const READ_ONLY = 'This note is read-only, so nothing was added.';

/* one notice for everything that was left out */
export function leftOut({ offered, folders, others, extra, large, unreadable, unsaved }) {
  if (offered === 1 && !folders) {
    if (large) return 'That image is larger than 20 MB.';
    if (unreadable) return 'Dayplait cannot read that image.';
    if (unsaved) return 'Could not save the image: ' + unsaved;
  }
  const were = (n) => (n === 1 ? ' was' : ' were');
  return [
    folders && 'Folders cannot be added.',
    others && 'Only pictures can be added to a note, so other files were left out.',
    extra && `At most ${AT_ONCE} pictures can be added at once: ${extra} more${were(extra)} left out.`,
    large && `${large}${were(large)} larger than 20 MB and left out.`,
    unreadable && `${unreadable} could not be read and${were(unreadable)} left out.`,
    unsaved && 'Some pictures could not be saved: ' + unsaved,
  ].filter(Boolean).join(' ');
}

/** Saves picture files with the notes and adds them to this one: after the block at `pos`, or by
    default the block holding the cursor. `replace` is typed text that the pictures take the place of. */
export async function addPictures(s, { files, folders = 0 }, pos, replace) {
  const say = (text) => text && s.options.notice?.(text);
  if (s.dead || s.options.readOnly) { say(READ_ONLY); return; }
  const images = s.options.images;
  s.view?.apply();
  const { editor } = s;
  /* where it goes is followed through anything typed while the files are being read */
  const { $from } = editor.state.selection;
  let at = pos ?? ($from.depth ? $from.before(1) : editor.state.selection.from);
  let range = replace ? { ...replace } : null;
  const follow = ({ transaction }) => {
    at = transaction.mapping.map(at, -1);
    if (range) range = { from: transaction.mapping.map(range.from), to: transaction.mapping.map(range.to, -1) };
  };
  editor.on('transaction', follow);

  const list = Array.from(files);
  const pictures = list.filter((f) => images.isPicture(f));
  const count = { offered: list.length, folders, others: list.length - pictures.length, extra: Math.max(0, pictures.length - AT_ONCE), large: 0, unreadable: 0, unsaved: '' };
  const added = [];
  for (const file of pictures.slice(0, AT_ONCE)) {
    let ready;
    try {
      ready = await images.prepare(file);
    } catch (error) {
      if (error && error.tooLarge) count.large++; else count.unreadable++;
      continue;
    }
    try {
      added.push(await images.put(ready.blob, ready.ext));
    } catch (error) {
      count.unsaved = String((error && error.message) || error);
    }
  }
  if (!editor.isDestroyed) editor.off('transaction', follow);
  /* a note that has been left may have changed elsewhere since, so nothing is added to it */
  if (s.dead || s.options.readOnly || !s.root.isConnected) { say('The picture was not added because the note changed.'); return; }
  say(leftOut(count));
  if (!added.length) return;
  const { picture } = editor.schema.nodes;
  const typed = range && range.to > range.from && editor.state.doc.textBetween(range.from, range.to).startsWith('/') ? range : null;
  if (at >= editor.state.doc.content.size || !editor.state.doc.nodeAt(at)) at = editor.state.doc.content.size - editor.state.doc.lastChild.nodeSize;
  insertBlocks(editor.view, at, added.map((name) => picture.create({ name })), typed);
}

/** Asks for picture files and adds them. */
export function choosePictures(s, pos, replace) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*,.heic,.heif,.avif,.tif,.tiff,.ico,.bmp,.svg';
  input.multiple = true;
  input.className = 'nt-file';
  input.addEventListener('change', () => {
    const files = Array.from(input.files);
    input.remove();
    if (files.length) addPictures(s, { files }, pos, replace);
  });
  input.addEventListener('cancel', () => input.remove());
  s.root.querySelectorAll('.nt-file').forEach((old) => old.remove());
  s.root.append(input);
  input.click();
}

/* ---------- moving a block by its handle ---------- */
const THRESHOLD = 6; /* less movement than this is a press */
const EDGE = 60; /* how near the window's edge the note starts to scroll */

function scrollerOf(element) {
  for (let e = element.parentElement; e; e = e.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight) return e;
  }
  return window;
}

/**
 * The handle beside a block: pressing it opens the block's actions, and dragging it moves the block,
 * with a line to show where it will land. `target` gives the position of the block the handle is
 * beside, and `open` opens its actions. Pointer events only, so mouse, touch and pen act alike.
 */
export function blockHandle(s, view, target, open) {
  const handle = document.createElement('button');
  handle.type = 'button';
  handle.className = 'nt-handle';
  handle.title = 'Drag to move, press for actions';
  handle.setAttribute('aria-label', 'Move block, or open its actions');
  const indexNow = () => view.state.doc.resolve(target()).index(0);
  let end = null, moved = false;

  handle.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || end || s.dead) return;
    moved = false;
    e.preventDefault();
    const index = indexNow();
    const node = view.state.doc.child(index);
    const from = { x: e.clientX, y: e.clientY };
    let at = from, line = null, drop = null, frame = 0;

    /* where the block would land: the boundary between blocks nearest the pointer */
    const aim = () => {
      drop = null;
      const { doc } = view.state;
      const root = s.root.getBoundingClientRect();
      const inside = at.x >= root.left - 8 && at.x <= root.right + 8 && at.y >= root.top - 8 && at.y <= root.bottom + 8;
      line.hidden = !inside || doc.maybeChild(index) !== node;
      if (line.hidden) return;
      const [start, after] = unitAt(doc, index);
      const boxes = [];
      for (let i = 0, pos = 0; i < doc.childCount; pos += doc.child(i++).nodeSize) boxes.push(view.nodeDOM(pos).getBoundingClientRect());
      let best = null;
      /* a block that a closed toggle hides has no box; nothing can land inside a closed toggle */
      const shown = (i) => i >= 0 && i < boxes.length && (boxes[i].height > 0 || boxes[i].width > 0);
      for (let t = 0; t <= doc.childCount; t++) {
        const stays = t === start || t === after;
        if (!stays && !canLand(doc, start, after, t)) continue;
        const marker = t < doc.childCount && doc.child(t).type.name === 'toggleEnd';
        if (t < doc.childCount && !marker && !shown(t)) continue;
        const y = shown(t) ? boxes[t].top - 3 : shown(t - 1) ? boxes[t - 1].bottom + 3 : null;
        if (y === null) continue;
        if (!best || Math.abs(y - at.y) < Math.abs(best.y - at.y)) best = { t, y, stays };
      }
      line.style.top = best.y - root.top - 1 + 'px';
      if (!best.stays) drop = best.t;
    };
    const scroller = scrollerOf(s.root);
    const scroll = () => {
      const by = at.y < EDGE ? -Math.min(EDGE - at.y, EDGE) / 4 : at.y > window.innerHeight - EDGE ? Math.min(at.y - (window.innerHeight - EDGE), EDGE) / 4 : 0;
      if (by) {
        scroller.scrollBy(0, by);
        aim();
      }
      frame = requestAnimationFrame(scroll);
    };
    const move = (m) => {
      at = { x: m.clientX, y: m.clientY };
      if (!line) {
        if (Math.hypot(at.x - from.x, at.y - from.y) < THRESHOLD || !view.editable) return;
        line = document.createElement('div');
        line.className = 'nt-drop';
        s.root.append(line);
        s.dragging = true;
        moved = true;
        frame = requestAnimationFrame(scroll);
      }
      aim();
    };
    const up = (u) => {
      move(u);
      const dragged = !!line, to = drop;
      end();
      if (!dragged || to === null || !view.editable || view.state.doc.maybeChild(index) !== node) return;
      const [start, after] = unitAt(view.state.doc, index);
      view.dispatch(closeHistory(moveTransaction(view.state, start, after, to)));
      view.dispatch(closeHistory(view.state.tr));
      view.focus();
    };
    const cancel = () => end();
    const key = (k) => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); end(); } };
    end = () => {
      end = null;
      cancelAnimationFrame(frame);
      line?.remove();
      line = null;
      s.dragging = false;
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', cancel);
      handle.removeEventListener('lostpointercapture', cancel);
      window.removeEventListener('keydown', key, true);
    };
    handle.setPointerCapture?.(e.pointerId);
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', cancel);
    /* the system may take the pointer away without saying more, as when another window comes forward */
    handle.addEventListener('lostpointercapture', cancel);
    window.addEventListener('keydown', key, true);
  });
  handle.addEventListener('mousedown', (e) => e.preventDefault());
  handle.addEventListener('contextmenu', (e) => e.preventDefault());
  /* A press, or Enter or Space. It is answered at the click, which ends a tap: a menu opened any
     earlier could appear under the finger and be pressed by that same click. */
  handle.addEventListener('click', () => {
    const dragged = moved;
    moved = false;
    if (!dragged && !s.dead) open(indexNow(), handle.getBoundingClientRect());
  });

  return { element: handle, destroy: () => end?.() };
}

/* ---------- buttons on a table ---------- */
/* label, what the button shows, and the change it makes; `at` is the table and cell it acts on */
const TABLE_CHANGES = [
  ['Add row below', '+ Row', () => addRowAfter],
  ['Delete row', '− Row', (at) => (at.map.height > 1 ? deleteRow : deleteTable)],
  ['Add column right', '+ Col', () => addColumnAfter],
  ['Delete column', '− Col', (at) => (at.map.width > 1 ? deleteColumn : deleteTable)],
];
const NEAR = 14; /* how near an edge the mouse must be for its button to show */

/* a button that a swipe across it does not press */
function steady(label, text, run) {
  const b = document.createElement('button');
  b.type = 'button';
  b.setAttribute('aria-label', label);
  b.title = label;
  b.textContent = text;
  let from = null;
  b.addEventListener('pointerdown', (e) => { from = { x: e.clientX, y: e.clientY }; });
  b.addEventListener('pointercancel', () => { from = null; });
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('click', (e) => {
    if (e.detail && from && Math.hypot(e.clientX - from.x, e.clientY - from.y) >= THRESHOLD) return;
    run();
  });
  return b;
}

/**
 * Rows and columns without the menu: buttons under the table that holds the cursor, and, for a
 * mouse, one at the right and bottom edge of the table under it. The actions menu does the same.
 */
export function tableTools(s) {
  return new Plugin({
    view(view) {
      const writable = () => !s.dead && view.editable && !s.view;
      const change = (command) => {
        command(view.state, (tr) => view.dispatch(closeHistory(tr).scrollIntoView()));
        view.dispatch(closeHistory(view.state.tr));
        view.focus();
      };

      const bar = document.createElement('div');
      bar.className = 'nt-tabletools';
      bar.setAttribute('role', 'toolbar');
      bar.setAttribute('aria-label', 'Table rows and columns');
      for (const [label, text, command] of TABLE_CHANGES) {
        bar.append(steady(label, text, () => { const at = tableAt(view.state); if (at && writable()) change(command(at)); }));
      }
      bar.addEventListener('keydown', (e) => {
        const items = Array.from(bar.children);
        const i = items.indexOf(document.activeElement);
        const go = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: items.length - 1 }[e.key];
        e.stopPropagation();
        if (go !== undefined) { e.preventDefault(); items[(go + items.length) % items.length].focus(); }
        else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); view.focus(); }
      });

      /* the table the mouse is by: its position, for the buttons at its edges */
      let under = null;
      const atEdge = (label, command, last) => steady(label, '+', () => {
        const table = under !== null && view.state.doc.nodeAt(under);
        if (!table || table.type.name !== 'table' || !writable()) return;
        const map = TableMap.get(table);
        const cell = under + 1 + map.map[last(map)];
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, cell + 1)));
        change(command);
      });
      const column = atEdge('Add column at the end', addColumnAfter, (map) => map.width - 1);
      const row = atEdge('Add row at the end', addRowAfter, (map) => (map.height - 1) * map.width);
      column.className = row.className = 'nt-tableedge';
      column.hidden = row.hidden = true;

      const within = (element) => { const box = element.getBoundingClientRect(), root = s.root.getBoundingClientRect(); return { top: box.top - root.top, left: box.left - root.left, width: box.width, height: box.height }; };
      const move = () => {
        if (s.dead) return;
        const at = writable() && tableAt(view.state);
        const dom = at && view.nodeDOM(at.pos);
        bar.hidden = !dom?.querySelector;
        if (bar.hidden) return;
        const wrapper = within(dom), table = within(dom.querySelector('table'));
        bar.style.top = table.top + table.height + 3 + 'px';
        bar.style.left = Math.max(0, Math.min(wrapper.left, s.root.clientWidth - bar.offsetWidth)) + 'px';
      };
      const hideEdges = () => { under = null; column.hidden = row.hidden = true; };
      const point = (e) => {
        if (e.pointerType !== 'mouse' || s.dragging || column.contains(e.target) || row.contains(e.target)) return;
        hideEdges();
        if (!writable()) return;
        view.state.doc.forEach((node, pos) => {
          if (node.type.name !== 'table' || under !== null) return;
          const dom = view.nodeDOM(pos);
          const wrapper = dom?.getBoundingClientRect(), table = dom?.querySelector('table')?.getBoundingClientRect();
          if (!table) return;
          const right = Math.min(table.right, wrapper.right);
          const byRight = Math.abs(e.clientX - right) <= NEAR && e.clientY >= table.top && e.clientY <= table.bottom;
          const byBottom = Math.abs(e.clientY - table.bottom) <= NEAR && e.clientX >= table.left && e.clientX <= right;
          if (!byRight && !byBottom) return;
          under = pos;
          const root = s.root.getBoundingClientRect();
          if (byRight) {
            column.hidden = false;
            column.style.left = Math.min(right - root.left - column.offsetWidth / 2, s.root.clientWidth - column.offsetWidth) + 'px';
            column.style.top = table.top - root.top + table.height / 2 - column.offsetHeight / 2 + 'px';
          } else {
            row.hidden = false;
            row.style.left = (table.left + right) / 2 - root.left - row.offsetWidth / 2 + 'px';
            row.style.top = table.bottom - root.top - row.offsetHeight / 2 + 'px';
          }
        });
      };

      s.root.append(bar, column, row);
      s.root.addEventListener('pointermove', point);
      s.root.addEventListener('pointerleave', hideEdges);
      const watching = window.ResizeObserver ? new ResizeObserver(move) : null;
      watching?.observe(s.root);
      s.tableTools = { focus() { if (bar.hidden) return false; bar.firstChild.focus(); return true; } };
      move();
      return {
        update(v, before) { if (before.doc !== v.state.doc) hideEdges(); move(); },
        destroy() {
          watching?.disconnect();
          s.root.removeEventListener('pointermove', point);
          s.root.removeEventListener('pointerleave', hideEdges);
          bar.remove(); column.remove(); row.remove();
        },
      };
    },
  });
}

/* ---------- sub page rows ---------- */
const PAGE_SYMBOL = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>';

/* the row shows the child's title as it is now; a note that is gone shows "Missing page" */
function drawPage(box, id, options) {
  const note = (options.notes?.() || []).find((n) => n.id === id);
  const title = note ? (note.title || 'Untitled') : '';
  box.textContent = '';
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'nt-page-row' + (note ? '' : ' nt-page-missing');
  row.insertAdjacentHTML('beforeend', PAGE_SYMBOL);
  const label = document.createElement('span');
  label.className = 'nt-page-title';
  label.textContent = note ? title : 'Missing page';
  row.append(label);
  row.setAttribute('aria-label', note ? 'Open page: ' + title : 'Missing page');
  if (!note) row.setAttribute('aria-disabled', 'true');
  row.addEventListener('mousedown', (e) => e.preventDefault());
  row.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (note) options.openPage?.(id);
  });
  box.append(row);
}

function pageView(s) {
  return (first) => {
    let node = first;
    const box = document.createElement('div');
    box.className = 'nt-block nt-subpage';
    box.dataset.blockType = 'page';
    box.dataset.id = node.attrs.id;
    box.contentEditable = 'false';
    const draw = () => drawPage(box, node.attrs.id, s.options);
    box.ntRedraw = draw;
    draw();
    return {
      dom: box,
      update(next) {
        if (next.type !== node.type) return false;
        const same = next.attrs.id === node.attrs.id;
        node = next;
        box.dataset.id = node.attrs.id;
        if (!same) draw();
        return true;
      },
      /* a click on the row opens the page; the actions menu (right-click) is still the editor's */
      stopEvent: (event) => event.type !== 'contextmenu' && !!event.target.closest?.('.nt-page-row'),
      ignoreMutation: () => true,
    };
  };
}

export const pageViews = (s) => new Plugin({ props: { nodeViews: { page: pageView(s) } } });

/** Draws every page row again, for a title that changed. */
export const redrawPages = (root) => root.querySelectorAll('.nt-subpage').forEach((box) => box.ntRedraw?.());
export { drawPage };

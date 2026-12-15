/**
 * The note editor as the pages use it: window.WDNotes.
 * See specs/001-wysiwyg-note-editor/contracts/editor-interface.md.
 */
import './shims.mjs';
import { Editor, getSchema } from '@tiptap/core';
import { DOMSerializer } from '@tiptap/pm/model';
import { extensions, blocksToDoc, docToBlocks, currentBlock, toggleTodo, storedDoc, TextSelection } from './schema.mjs';
import { setOpen } from './folding.mjs';
import { inlineTools, openAddress, linkCard, place, stepThrough } from './toolbar.mjs';
import { read, write, remember, plain, plainLinks } from './markdown.mjs';
import { sourcePlugin, openSource, pictureViews, pageViews, redrawPages, drawPage, tableTools, drawPicture, droppedFiles, addPictures } from './blocks.mjs';
import { openActions, closeActions } from './menus.mjs';
import { slashPlugins, insertButton, closeInsert } from './insert.mjs';
import { clipboardPlugin } from './clipboard.mjs';
import * as tree from './tree.mjs';

const FELL_BACK = 'Part of this note could not be stored as formatted, so it was kept as plain text.';

/* every note's editor, by its id: it is kept, with its Undo history, while the page stays open */
const sessions = new Map();
/* which toggles of each note are closed: view state, kept until the app is closed (FR-011), never in
   the note's text */
const remembered = new Map();
const foldsOf = (options) => options.folds ?? remembered.get(options.id) ?? [];
function keepFolds(options, list) {
  if (list.length) remembered.set(options.id, list); else remembered.delete(options.id);
  options.onFold?.(list);
}

/* Touch: known from the start where the system reports a screen that can be touched, and otherwise
   from the first touch or pen. The larger controls come with it (class "nt-touch"). */
let touchScreen = false, lastPointer = '';
const byTouch = () => lastPointer === 'touch' || lastPointer === 'pen';
function sawTouch() {
  if (touchScreen) return;
  touchScreen = true;
  document.documentElement.classList.add('nt-touch');
  for (const s of sessions.values()) if (!s.dead) s.editor.view.setProps({});
}
if (typeof window !== 'undefined' && window.document?.documentElement) {
  if (window.matchMedia?.('(any-pointer: coarse)').matches) sawTouch();
  window.addEventListener('pointerdown', (e) => { lastPointer = e.pointerType; if (byTouch()) sawTouch(); }, true);
  window.addEventListener('touchstart', () => { lastPointer = 'touch'; sawTouch(); }, { capture: true, passive: true });
}

const MAC = typeof navigator !== 'undefined' && /Mac|iP(hone|ad|od)/.test(navigator.platform);
/* Cmd + click on a Mac and Ctrl + click elsewhere open a web link at once */
const opensAtOnce = (event) => event.button === 0 && !event.shiftKey && (MAC ? event.metaKey : event.ctrlKey);

const isDraft = (id) => String(id).startsWith('draft-');
const isBlankDoc = (doc) => doc.childCount === 1 && doc.firstChild.type.name === 'paragraph' && !doc.firstChild.content.size;
/* what an empty note shows */
const hint = (options) => (options.placeholder || 'Write here') + ', or type / to insert';

function openReference(options, element) {
  if (element.dataset.noteTitle !== undefined) options.openNote?.(element.dataset.noteTitle);
  else if (element.dataset.task !== undefined) options.openTask?.(element.dataset.task);
}

/* sends what the editor now holds to the page, if that differs from what it last sent */
function save(s) {
  if (s.dead || s.view) return;
  const out = write(docToBlocks(storedDoc(s.editor.state)), s.memory);
  if (!out.fellBack.length) s.warned = false;
  else if (!s.warned) { s.warned = true; s.options.notice?.(FELL_BACK); }
  deliver(s, out.body);
}

function deliver(s, body) {
  if (s.dead || body === s.last) return;
  s.last = body;
  s.options.onChange?.(body);
}

function build(options) {
  const body = String(options.body || '');
  const s = { options, memory: remember(body), last: body, dead: false, view: null, menu: null, warned: false };
  s.deliver = (text) => deliver(s, text);
  /* whether the pointer last used was a finger or a pen */
  s.byTouch = byTouch;
  s.root = document.createElement('div');
  s.root.className = 'nt-shell';
  /* a key the editor acted on goes no further, so the page does not act on it too */
  s.root.addEventListener('keydown', (e) => { if (e.defaultPrevented) e.stopPropagation(); });

  s.editor = new Editor({
    element: s.root,
    extensions: extensions({
      open: (link) => (link.noteLink !== undefined ? s.options.openNote?.(link.noteLink) : s.options.openTask?.(link.taskRef)),
      link: () => !!s.tools?.link(),
      toolbar: () => !!s.tools?.toolbar() || !!s.tableTools?.focus(),
      folds: foldsOf(options),
      onFold: (list) => keepFolds(s.options, list),
    }),
    content: blocksToDoc(read(body)),
    editable: !options.readOnly,
    injectCSS: false,
    enableInputRules: false,
    enablePasteRules: false,
    editorProps: {
      attributes: (state) => ({
        class: 'nt' + (isDraft(s.options.id) ? ' nt-draft' : '') + (isBlankDoc(state.doc) ? ' nt-empty' : '') + (touchScreen ? ' nt-touch' : ''),
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': s.options.label || 'Note text',
        'data-placeholder': hint(s.options),
      }),
      handleKeyDown: (view, event) => {
        if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return false;
        event.preventDefault();
        const block = currentBlock(view.state);
        if (block) {
          const at = view.coordsAtPos(view.state.selection.from);
          openActions(s, block.index, { x: at.left, y: at.bottom });
        }
        return true;
      },
      handleDOMEvents: {
        /* a toggle's arrow is a button: Enter and Space press it, and the editor leaves them alone */
        keydown: (view, event) => !!event.target.closest?.('.nt-arrow') && (event.key === 'Enter' || event.key === ' '),
        mousedown: (view, event) => {
          /* ticking a box, or opening a link at once, does not move the cursor */
          if (event.target.closest?.('.nt-check, .nt-arrow') || (opensAtOnce(event) && event.target.closest?.('.nt-link'))) {
            event.preventDefault();
            return true;
          }
          if (event.button !== 2 || event.shiftKey) return false;
          /* a right click must not select a word: the menu acts on what was selected, or the block */
          event.preventDefault();
          const hit = view.posAtCoords({ left: event.clientX, top: event.clientY });
          const { from, to, empty } = view.state.selection;
          if (hit && (empty || hit.pos < from || hit.pos > to)) {
            view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(hit.pos))));
          }
          view.focus();
          return true;
        },
        contextmenu: (view, event) => {
          /* a long press keeps its usual job; not every web view says what asked for the menu */
          if (event.shiftKey || event.pointerType === 'touch' || event.pointerType === 'pen' || byTouch()) return false;
          const index = blockIndexAt(view, event.target);
          if (index < 0) return false;
          event.preventDefault();
          openActions(s, index, { x: event.clientX, y: event.clientY });
          return true;
        },
        /* a middle click opens nothing */
        auxclick: (view, event) => { if (event.target.closest?.('.nt-link')) event.preventDefault(); return false; },
        click: (view, event) => {
          if (event.button !== 0) return false;
          const arrow = event.target.closest?.('.nt-arrow');
          if (arrow) {
            event.preventDefault();
            const index = blockIndexAt(view, arrow);
            if (index >= 0) setOpen(view, positionOf(view.state.doc, index));
            return true;
          }
          const box = event.target.closest?.('.nt-check');
          if (box) {
            event.preventDefault();
            const index = blockIndexAt(view, box);
            if (index >= 0) toggleTodo(view, positionOf(view.state.doc, index));
            return true;
          }
          const link = event.target.closest?.('.nt-link');
          if (link && !event.shiftKey) {
            event.preventDefault();
            const at = view.posAtDOM(link, 0);
            if (opensAtOnce(event)) {
              openAddress(s.options, link.dataset.href).then((message) => { if (message && !s.dead) s.tools?.showAt(at, message); });
            } else {
              /* the cursor settles a moment after the click; Escape in that moment still counts */
              const before = s.tools?.putAway();
              setTimeout(() => { if (!s.dead && s.tools?.putAway() === before) s.tools.showAt(view.state.selection.from, ''); }, 0);
            }
            return true;
          }
          const reference = event.target.closest?.('.nt-ref');
          if (!reference || event.shiftKey) return false;
          event.preventDefault();
          openReference(s.options, reference);
          return true;
        },
      },
    },
    onUpdate: () => save(s),
  });
  s.editor.registerPlugin(sourcePlugin());
  s.editor.registerPlugin(inlineTools(s));
  s.editor.registerPlugin(pictureViews(s));
  s.editor.registerPlugin(pageViews(s));
  s.editor.registerPlugin(clipboardPlugin(s));
  s.editor.registerPlugin(insertButton(s));
  s.editor.registerPlugin(tableTools(s));
  /* ahead of the editor's own keys, so that Enter and the arrows reach the open menu first */
  for (const plugin of slashPlugins(s)) s.editor.registerPlugin(plugin, (added, all) => [added, ...all]);
  /* pictures dropped on the note join it; seen to here first, so nothing else acts on the drop */
  s.root.addEventListener('drop', (event) => {
    const dropped = droppedFiles(s.options.images, event);
    if (!dropped) return;
    event.preventDefault();
    event._wdHandled = true;
    const view = s.editor.view;
    const index = blockIndexAt(view, event.target);
    addPictures(s, dropped, index < 0 ? undefined : positionOf(view.state.doc, index));
  }, true);
  s.openSource = (index) => openSource(s, index);
  return s;
}

const positionOf = (doc, index) => {
  let pos = 0;
  for (let i = 0; i < index; i++) pos += doc.child(i).nodeSize;
  return pos;
};

/* which block of the document an element on screen belongs to */
function blockIndexAt(view, element) {
  let pos = 0;
  for (let i = 0; i < view.state.doc.childCount; i++) {
    const dom = view.nodeDOM(pos);
    if (dom && (dom === element || dom.contains(element))) return i;
    pos += view.state.doc.child(i).nodeSize;
  }
  return -1;
}

function dispose(s) {
  closeActions(s);
  closeInsert(s);
  s.tools?.close();
  s.view?.discard();
  s.dead = true;
  s.editor.destroy();
  s.root.remove();
}

function controller(host, first) {
  let s = first;
  return {
    get body() { return s.last; },
    /** The stored text changed elsewhere: load it afresh, before anything more is typed. The cursor
        is not put back, so keys still being typed cannot land in the version that has just arrived. */
    setBody(body) {
      if (s.dead) return;
      redrawPages(s.root);
      if (String(body || '') === s.last) return;
      const options = Object.assign({}, s.options, { body: String(body || '') });
      dispose(s);
      s = build(options);
      sessions.set(options.id, s);
      host.appendChild(s.root);
    },
    setReadOnly(readOnly) {
      if (s.dead || !!s.options.readOnly === !!readOnly) return;
      if (readOnly) { s.view?.apply(); closeActions(s); closeInsert(s); }
      s.options = Object.assign({}, s.options, { readOnly: !!readOnly });
      s.editor.setEditable(!readOnly, false);
    },
    /** Puts the cursor in the editor, at a place on screen if one is given. */
    focus(at) {
      if (s.dead) return;
      const view = s.editor.view;
      const hit = at && view.posAtCoords({ left: at.x, top: at.y });
      if (hit) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(hit.pos))));
      view.focus();
      /* a click on a link that started the editing shows the link's card */
      if (at && document.elementFromPoint(at.x, at.y)?.closest('.nt-link')) s.tools?.showAt(view.state.selection.from, '');
    },
    /** Adds the pictures of a drop made on the note before it was being edited. */
    addFiles(dropped) { if (dropped) addPictures(s, dropped, s.editor.state.doc.content.size - s.editor.state.doc.lastChild.nodeSize); },
    destroy(forget) {
      if (s.dead) return;
      closeActions(s);
      closeInsert(s);
      s.view?.apply();
      s.tools?.close();
      if (forget) {
        sessions.delete(s.options.id);
        dispose(s);
      } else s.root.remove();
    },
  };
}

/** The live editor of one note, placed in `host`. */
function create(host, options) {
  try {
    let s = sessions.get(options.id);
    if (s && (s.dead || s.last !== String(options.body || ''))) { dispose(s); s = null; }
    if (!s) {
      s = build(options);
      sessions.set(options.id, s);
    } else {
      const readOnly = !!s.options.readOnly;
      s.options = options;
      /* the engine remembers its last click: coming back to a note must not make the next one count
         as a double click, which would select the line for typing to replace */
      if (s.editor.view.input) s.editor.view.input.lastClick = { time: 0, x: 0, y: 0, type: '' };
      if (readOnly !== !!options.readOnly) s.editor.setEditable(!options.readOnly, false);
      /* a sub page may have been named or renamed while this note was away */
      redrawPages(s.root);
    }
    host.textContent = '';
    host.appendChild(s.root);
    return controller(host, s);
  } catch (error) {
    console.error('[notes] the editor could not start:', error);
    view(host, options);
    const message = document.createElement('p');
    message.className = 'nt-message';
    message.setAttribute('role', 'status');
    message.textContent = 'The note editor could not start, so this note is read-only.';
    host.prepend(message);
    return { body: options.body, setBody() {}, setReadOnly() {}, focus() {}, addFiles() {}, destroy() { host.textContent = ''; } };
  }
}

/** Forget a note's editor and its history. */
function forget(id) {
  const s = sessions.get(id);
  if (!s) return;
  sessions.delete(id);
  remembered.delete(id);
  dispose(s);
}

/* ---------- a note that is shown but not being edited ---------- */
let schema = null;

/* puts clickable stretches into a line that is shown as written */
function linkPlainLine(element) {
  const text = element.textContent;
  const links = plainLinks(text);
  if (!links.length) return;
  element.textContent = '';
  let done = 0;
  for (const l of links) {
    element.append(text.slice(done, l.from));
    const span = document.createElement('span');
    span.className = 'nt-ref ' + (l.noteLink !== undefined ? 'nt-note' : 'nt-task');
    if (l.noteLink !== undefined) span.dataset.noteTitle = l.noteLink;
    else span.dataset.task = l.taskRef;
    span.setAttribute('role', 'link');
    span.textContent = text.slice(l.from, l.to);
    element.append(span);
    done = l.to;
  }
  element.append(text.slice(done));
}

/* A tick in a note that is not being edited goes through the note's kept history, so it can be
   undone once the note is being edited. */
function tick(options, index) {
  if (options.readOnly) return;
  let s = sessions.get(options.id);
  if (s && (s.dead || s.last !== String(options.body || ''))) { dispose(s); s = null; }
  if (!s) {
    s = build(options);
    sessions.set(options.id, s);
  } else {
    s.options = options;
    s.editor.setEditable(true, false);
  }
  toggleTodo(s.editor.view, positionOf(s.editor.state.doc, index));
}

/* the card of a link that a note not being edited could not open */
function staticCard(host, link, message) {
  host.querySelector('.nt-linkcard')?.remove();
  const outside = (e) => { if (!card.isConnected || e.type === 'scroll' || !card.contains(e.target)) close(); };
  const close = () => {
    document.removeEventListener('pointerdown', outside, true);
    window.removeEventListener('scroll', outside, true);
    card.remove();
  };
  const card = linkCard(host.ntOptions, link.dataset.href, { message, onClose: close });
  card.addEventListener('click', (e) => e.stopPropagation());
  card.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (!stepThrough(card, e) && e.key === 'Escape') close();
  });
  document.addEventListener('pointerdown', outside, true);
  window.addEventListener('scroll', outside, true);
  host.append(card);
  card.moved = () => place(card, link.getBoundingClientRect(), false);
  card.moved();
  card.querySelector('button').focus();
}

/* toggles in a note drawn without an editor: the same hiding, kept by number and title like the editor's */
function staticFolds(root, options) {
  const shut = new Set(options.folds || []);
  const keys = () => {
    let n = 0;
    return Array.from(root.querySelectorAll(':scope > .nt-toggle')).map((el) => ({ el, key: ++n + '\u0000' + (el.querySelector('.nt-text')?.textContent || '') }));
  };
  const paint = () => {
    const stack = [];
    const named = new Map(keys().map((k) => [k.el, k.key]));
    for (const el of root.children) {
      if (el.classList.contains('nt-toggle-end')) { stack.pop(); el.classList.add('nt-folded'); continue; }
      const hidden = stack.some((x) => x);
      el.classList.toggle('nt-folded', hidden);
      if (stack.length) el.dataset.fold = String(stack.length); else delete el.dataset.fold;
      if (named.has(el)) {
        const closed = shut.has(named.get(el));
        el.dataset.open = closed ? 'false' : 'true';
        el.querySelector(':scope > .nt-arrow')?.setAttribute('aria-expanded', String(!closed));
        stack.push(closed || hidden);
      }
    }
  };
  paint();
  return {
    toggle(el) {
      const found = keys().find((k) => k.el === el);
      if (!found) return;
      if (shut.has(found.key)) shut.delete(found.key); else shut.add(found.key);
      paint();
      options.onFold?.(keys().filter((k) => shut.has(k.key)).map((k) => k.key));
    },
  };
}

/** The note drawn as the editor draws it, without an editor. */
function view(host, options) {
  const body = String(options.body || '');
  const shown = host.firstElementChild;
  if (!shown || !shown.classList.contains('nt-static') || host.ntBody !== body) {
    schema ||= getSchema(extensions());
    const doc = schema.nodeFromJSON(blocksToDoc(read(body)));
    const root = document.createElement('div');
    root.className = 'nt nt-static' + (isDraft(options.id) ? ' nt-draft' : '') + (isBlankDoc(doc) ? ' nt-empty' : '') + (touchScreen ? ' nt-touch' : '');
    root.tabIndex = 0;
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', (options.label || 'Note text') + '. Press Enter to edit.');
    root.dataset.placeholder = hint(options);
    root.append(DOMSerializer.fromSchema(schema).serializeFragment(doc.content));
    root.querySelectorAll('.nt-plain').forEach(linkPlainLine);
    /* an empty line still takes up its line */
    root.querySelectorAll('.nt-block').forEach((b) => { if (!b.textContent && b.tagName !== 'HR' && !b.matches('.nt-table, .nt-picture, .nt-subpage')) (b.querySelector('.nt-text') || b).append(document.createElement('br')); });
    root.querySelectorAll('.nt-subpage').forEach((b) => drawPage(b, b.dataset.id, options));
    root.querySelectorAll('.nt-picture').forEach((b) => drawPicture(b, { name: b.dataset.name, alt: b.dataset.alt, width: Number(b.dataset.width) || null }, options.images));
    root.addEventListener('drop', (event) => {
      const dropped = droppedFiles(host.ntOptions.images, event);
      if (!dropped) return;
      event.preventDefault();
      event._wdHandled = true;
      if (host.ntOptions.readOnly || !host.ntOptions.activate) host.ntOptions.notice?.('This note is read-only, so nothing was added.');
      else host.ntOptions.activate(dropped);
    });
    root.querySelectorAll('.nt-ref, .nt-check').forEach((r) => { r.tabIndex = 0; });
    const items = () => Array.from(root.children);
    const folds = staticFolds(root, { folds: foldsOf(options), onFold: (list) => keepFolds(host.ntOptions, list) });
    const follow = (event) => {
      const arrow = event.target.closest?.('.nt-arrow');
      if (arrow) {
        /* opening or closing a toggle does not start editing */
        event.stopPropagation();
        if (event.type === 'click' && event.button === 0) { event.preventDefault(); folds.toggle(arrow.closest('.nt-toggle')); }
        return;
      }
      const box = event.target.closest?.('.nt-check');
      if (box) {
        if (event.type === 'keydown' ? event.key !== ' ' : event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation(); /* ticking does not start editing */
        tick(host.ntOptions, items().indexOf(box.closest('.nt-block')));
        return;
      }
      const link = event.target.closest?.('.nt-link');
      if (link && event.type === 'click' && opensAtOnce(event)) {
        event.preventDefault();
        event.stopPropagation();
        openAddress(host.ntOptions, link.dataset.href).then((message) => { if (message) staticCard(host, link, message); });
        return;
      }
      const reference = event.target.closest?.('.nt-ref');
      if (!reference) return;
      if (event.type === 'keydown' ? event.key !== 'Enter' : event.button !== 0 || event.shiftKey) return;
      event.preventDefault();
      event.stopPropagation(); /* following a link does not start editing */
      openReference(host.ntOptions, reference);
    };
    root.addEventListener('click', follow);
    root.addEventListener('keydown', follow);
    root.addEventListener('auxclick', (e) => { if (e.target.closest?.('.nt-link')) e.preventDefault(); });
    /* a box that had the focus keeps it when the note is drawn again after a tick */
    const boxes = () => Array.from(host.querySelectorAll('.nt-check'));
    const focused = boxes().indexOf(document.activeElement);
    host.textContent = '';
    host.appendChild(root);
    if (focused >= 0) boxes()[focused]?.focus();
    host.ntBody = body;
  }
  host.ntOptions = options;
  return { destroy() { host.textContent = ''; delete host.ntBody; } };
}

if (typeof window !== 'undefined') window.WDNotes = Object.assign(window.WDNotes || {}, { create, view, forget, plain, tree });

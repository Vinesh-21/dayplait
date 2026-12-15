/**
 * What appears beside the text: the toolbar for a selection, and the card of a web link with
 * Open, Edit and Remove. See specs/001-wysiwyg-note-editor/contracts/open-link.md.
 */
import { Plugin, TextSelection } from '@tiptap/pm/state';
import { closeHistory } from '@tiptap/pm/history';
import { allowed, shown } from './links.mjs';

const REFUSED = 'Dayplait only opens web pages and ordinary email links.';
const FAILED = 'Your computer could not open this link.';
const CLEAR = 32; /* the room a system's selection handles need under a selection */
const FORMATS = [['bold', 'Bold', 'B'], ['italic', 'Italic', 'I'], ['strike', 'Strikethrough', 'S'], ['code', 'Code', '</>']];

/** Opens an address outside the app. Resolves to the message to show when that cannot be done. */
export async function openAddress(options, address) {
  if (!allowed(address)) return REFUSED;
  const result = options.openLink ? await options.openLink(address) : { ok: false };
  if (result && result.ok) return '';
  return result && result.reason === 'refused' ? REFUSED : FAILED;
}

async function copy(options, address) {
  try {
    await navigator.clipboard.writeText(address);
  } catch {
    const field = document.createElement('textarea');
    field.value = address;
    document.body.append(field);
    field.select();
    const done = document.execCommand('copy');
    field.remove();
    if (!done) { options.notice?.('The address could not be copied.'); return; }
  }
  options.notice?.('Address copied.');
}

/* an address typed without its start */
function completed(text) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(text)) return text;
  if (/^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(text)) return 'mailto:' + text;
  return /^[^\s/]+\.[a-z]{2,}([/?#]\S*)?$/i.test(text) ? 'https://' + text : text;
}

const el = (tag, className, text) => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
};

function button(label, onClick, text) {
  const b = el('button', '', text ?? label);
  b.type = 'button';
  if (text !== undefined) b.setAttribute('aria-label', label);
  b.title = label;
  /* pressing a button keeps the selection in the note */
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('click', onClick);
  return b;
}

/* keeps a floating element inside the window: a toolbar centred over the given box, a card under it
   and starting where it starts */
export function place(element, box, above) {
  const size = element.getBoundingClientRect();
  const over = box.top - size.height - 8, under = box.bottom + 8;
  const top = above ? (over >= 8 ? over : under) : (under + size.height <= window.innerHeight - 8 ? under : over);
  const left = above ? (box.left + box.right) / 2 - size.width / 2 : box.left;
  element.style.left = Math.max(8, Math.min(left, window.innerWidth - size.width - 8)) + 'px';
  element.style.top = Math.max(8, Math.min(top, window.innerHeight - size.height - 8)) + 'px';
}

/* Tab and the arrows move between the controls of a card. The Mac's web view would otherwise skip
   the buttons unless a system setting is on. Returns true when the key was used. */
export function stepThrough(card, event) {
  const typing = event.target.tagName === 'INPUT';
  const step = event.key === 'Tab' ? (event.shiftKey ? -1 : 1)
    : !typing && event.key === 'ArrowRight' ? 1 : !typing && event.key === 'ArrowLeft' ? -1 : 0;
  if (!step) return false;
  const items = Array.from(card.querySelectorAll('input, button:not(:disabled)'));
  event.preventDefault();
  items[(items.indexOf(document.activeElement) + step + items.length) % items.length]?.focus();
  return true;
}

/** The web link around a position: its stretch and its address, or null. */
export function linkAt(state, pos) {
  const $pos = state.doc.resolve(pos);
  const parent = $pos.parent;
  if (!parent.inlineContent) return null;
  const type = state.schema.marks.link;
  const here = type.isInSet($pos.nodeAfter?.marks || []) || type.isInSet($pos.nodeBefore?.marks || []);
  if (!here) return null;
  let at = $pos.start(), from = null, found = null;
  parent.forEach((child) => {
    const end = at + child.nodeSize;
    if (here.isInSet(child.marks)) {
      if (from === null) from = at;
      if (from <= pos && pos <= end) found = { from, to: end, mark: here };
      else if (found && found.from === from) found.to = end;
    } else from = null;
    at = end;
  });
  return found;
}

/** The card of a link, as it is also shown beside a note that is not being edited. */
export function linkCard(options, address, { onEdit, onRemove, readOnly, message, onClose }) {
  const card = el('div', 'nt-linkcard');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Link');
  const text = el('span', 'nt-linkaddress', shown(address));
  const row = el('div', 'nt-linkrow');
  const note = el('p', 'nt-linkmessage');
  note.setAttribute('role', 'status');
  const say = (words) => {
    note.textContent = words;
    if (words && !card.querySelector('[data-copy]')) {
      const b = button('Copy address', () => copy(options, address));
      b.dataset.copy = '';
      row.append(b);
    }
    card.moved?.(); /* a message makes the card taller */
  };
  row.append(button('Open', async () => say(await openAddress(options, address))));
  if (onEdit) row.append(button('Edit', onEdit));
  if (onRemove) row.append(button('Remove', onRemove));
  if (onClose) row.append(button('Close', onClose));
  if (readOnly) row.querySelectorAll('button').forEach((b) => { if (b.textContent === 'Edit' || b.textContent === 'Remove') b.disabled = true; });
  card.append(text, row, note);
  if (message) say(message);
  card.say = say;
  return card;
}

export function inlineTools(s) {
  let bar = null, card = null, shownFor = '', dismissed = '', editing = null, putAway = 0;
  const view = () => s.editor.view;
  const writable = () => !s.dead && s.editor.isEditable;
  const inside = (node) => !!node && ((bar && bar.contains(node)) || (card && card.contains(node)));

  const dropBar = () => { bar?.remove(); bar = null; };
  const dropCard = () => { card?.remove(); card = null; shownFor = ''; editing = null; };
  const close = () => { dropBar(); dropCard(); };
  const backToText = () => { if (!s.dead) view().focus(); };

  /* ---------- the toolbar ---------- */
  const formattable = (state) => {
    const { from, to, empty } = state.selection;
    if (empty || !(state.selection instanceof TextSelection)) return false;
    let found = false;
    state.doc.nodesBetween(from, to, (node, pos) => {
      if (node.isTextblock && node.type.name !== 'codeBlock' && node.type.name !== 'plain'
        && Math.min(to, pos + node.nodeSize - 1) > Math.max(from, pos + 1)) found = true;
    });
    return found;
  };
  function drawBar() {
    /* the Notes page has no toolbar; shortcuts and the link card still work */
    if (s.options.toolbar === false) { dropBar(); return; }
    if (!bar) {
      bar = el('div', 'nt-bar');
      bar.setAttribute('role', 'toolbar');
      bar.setAttribute('aria-label', 'Text format');
      for (const [mark, label, sign] of FORMATS) {
        const b = button(label, () => { s.editor.commands.toggleMark(mark); }, sign);
        b.dataset.mark = mark;
        bar.append(b);
      }
      const l = button('Link', () => openLinkTool(), 'Link');
      l.dataset.mark = 'link';
      bar.append(l);
      bar.addEventListener('keydown', (e) => {
        const items = Array.from(bar.children);
        const i = items.indexOf(document.activeElement);
        const go = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: items.length - 1 }[e.key];
        e.stopPropagation();
        if (go !== undefined) { e.preventDefault(); items[(go + items.length) % items.length].focus(); }
        else if (e.key === 'Escape') { e.preventDefault(); backToText(); }
        else if (e.key === 'Tab') { e.preventDefault(); backToText(); }
      });
      s.root.append(bar);
    }
    for (const b of bar.children) b.setAttribute('aria-pressed', String(s.editor.isActive(b.dataset.mark)));
    const { from, to } = view().state.selection;
    const a = view().coordsAtPos(from), z = view().coordsAtPos(to);
    const box = { top: a.top, bottom: z.bottom, left: a.left, right: z.top === a.top ? z.right : a.left };
    place(bar, box, true);
    if (!s.byTouch?.()) return;
    /* after a touch selection it goes below, clear of the system's own controls, or above when
       there is no room: never over the selection */
    const height = bar.offsetHeight, bottom = window.visualViewport ? window.visualViewport.offsetTop + window.visualViewport.height : window.innerHeight;
    bar.style.top = (box.bottom + CLEAR + height <= bottom - 8 ? box.bottom + CLEAR : Math.max(0, box.top - height - 8)) + 'px';
  }
  /* the touch keyboard takes part of the window: the line being edited stays in sight */
  const keyboard = () => {
    if (s.dead || !s.byTouch?.() || !view().hasFocus()) return;
    const shown = window.visualViewport;
    const caret = view().coordsAtPos(view().state.selection.head);
    if (caret.bottom > shown.offsetTop + shown.height - 8) {
      const at = view().domAtPos(view().state.selection.head).node;
      (at.nodeType === 3 ? at.parentElement : at).scrollIntoView({ block: 'center' });
    }
    scrolled();
  };

  /* ---------- the link card ---------- */
  function showCard(range, message) {
    dropCard();
    const address = range.mark.attrs.href;
    card = linkCard(s.options, address, {
      readOnly: !writable(),
      message,
      onEdit: () => editLink(range),
      onRemove: () => {
        if (!writable()) return;
        const tr = closeHistory(view().state.tr).removeMark(range.from, range.to, view().state.schema.marks.link);
        dropCard();
        view().dispatch(tr);
        view().dispatch(closeHistory(view().state.tr));
        backToText();
      },
    });
    shownFor = range.from + ':' + address;
    card.range = range;
    wireCard();
    s.root.append(card);
    card.moved = () => place(card, view().coordsAtPos(range.from), false);
    card.moved();
  }
  function wireCard() {
    const own = card;
    card.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (stepThrough(own, e)) return;
      if (e.key === 'Escape') { e.preventDefault(); putAway++; dismissed = shownFor; dropCard(); backToText(); }
    });
  }
  /* a field for the address of a new link, or of the one being changed */
  function editLink(range) {
    if (!writable()) return;
    const current = range.mark?.attrs.href || '';
    dropBar();
    dropCard();
    editing = range;
    card = el('form', 'nt-linkcard');
    card.setAttribute('aria-label', 'Link');
    const field = el('input');
    field.type = 'text';
    field.setAttribute('data-nospell', '');
    field.value = current;
    field.setAttribute('aria-label', 'Link address');
    field.placeholder = 'https://';
    const row = el('div', 'nt-linkrow');
    const save = el('button', '', 'Save');
    save.type = 'submit';
    row.append(save, button('Cancel', () => { dropCard(); backToText(); }));
    card.append(field, row);
    card.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!writable()) return;
      const href = completed(field.value.trim());
      const type = view().state.schema.marks.link;
      const { from, to } = editing;
      const tr = closeHistory(view().state.tr).removeMark(from, to, type);
      if (href) tr.addMark(from, to, type.create({ href, title: editing.mark?.attrs.title || null }));
      tr.setSelection(TextSelection.create(tr.doc, to));
      dismissed = from + ':' + href;
      dropCard();
      view().dispatch(tr);
      view().dispatch(closeHistory(view().state.tr));
      backToText();
    });
    wireCard();
    s.root.append(card);
    place(card, view().coordsAtPos(range.from), false);
    field.focus();
    field.select();
  }
  /* Ctrl/Cmd + K and the toolbar's Link: the card of the link at the cursor, or a new link for the
     selection. Returns false when there is neither, so the key goes on to Quick capture. */
  function openLinkTool() {
    if (s.dead) return false;
    const { state } = view();
    const { from, to, empty } = state.selection;
    const found = linkAt(state, from);
    /* a cursor just before or after a link is not in it, as typing there shows; it counts when the
       link's card is already open */
    const key = found && found.from + ':' + found.mark.attrs.href;
    if (found && (empty ? (from > found.from && from < found.to) || (card && shownFor === key) : to <= found.to)) {
      dismissed = '';
      if (!card || shownFor !== found.from + ':' + found.mark.attrs.href) showCard(found);
      card.querySelector('button')?.focus();
      return true;
    }
    if (empty) return false;
    /* selected text is acted on, even where no link can be added, so one press never does both */
    if (formattable(state)) editLink({ from, to });
    return true;
  }

  function update() {
    if (s.dead) return;
    const v = view();
    /* while the keyboard is in the toolbar or the card, or on its way there, they stay as they are;
       leaving the note altogether is seen by `left` */
    if (editing || !v.hasFocus()) {
      if (bar && inside(document.activeElement)) drawBar();
      return;
    }
    if (writable() && !s.view && formattable(v.state)) { drawBar(); if (card) dropCard(); return; }
    dropBar();
    const { from, empty } = v.state.selection;
    const found = empty && !s.view ? linkAt(v.state, from) : null;
    /* inside the link, not merely beside it; a click on it also counts */
    const within = found && ((from > found.from && from < found.to) || shownFor === found.from + ':' + found.mark.attrs.href);
    if (!found || !within) { if (!inside(document.activeElement)) { dropCard(); dismissed = ''; } return; }
    const key = found.from + ':' + found.mark.attrs.href;
    if (key !== dismissed && key !== shownFor) showCard(found);
  }

  const scrolled = () => { if (bar) drawBar(); if (card && card.range) place(card, view().coordsAtPos(card.range.from), false); };
  const left = () => setTimeout(() => { if (!s.dead && !view().hasFocus() && !inside(document.activeElement)) close(); }, 0);
  /* a press anywhere else puts away a field being filled in, and the card of a note that cannot be
     focused; in the text, the card follows the cursor */
  const pressed = (event) => {
    if (card && !card.contains(event.target) && (editing || !writable() || !view().dom.contains(event.target))) { putAway++; dropCard(); }
  };

  s.tools = {
    close,
    link: openLinkTool,
    /** How often the person has put a card away: a card asked for before the latest time is not shown. */
    putAway: () => putAway,
    /** A click on a link, or an attempt to open it that could not be done. */
    showAt(pos, message) {
      const found = linkAt(view().state, pos);
      if (!found) return;
      dismissed = '';
      /* the card already shown for this link is left as it is: drawn again, it would blink and lose
         the focus */
      if (card && !message && !editing && shownFor === found.from + ':' + found.mark.attrs.href) return;
      showCard(found, message);
    },
    toolbar() {
      if (!bar) return false;
      bar.firstChild.focus();
      return true;
    },
  };

  return new Plugin({
    view() {
      window.addEventListener('scroll', scrolled, true);
      window.addEventListener('resize', scrolled);
      window.visualViewport?.addEventListener('resize', keyboard);
      document.addEventListener('pointerdown', pressed, true);
      s.root.addEventListener('focusout', left);
      return {
        update,
        destroy() {
          window.removeEventListener('scroll', scrolled, true);
          window.removeEventListener('resize', scrolled);
          window.visualViewport?.removeEventListener('resize', keyboard);
          document.removeEventListener('pointerdown', pressed, true);
          s.root.removeEventListener('focusout', left);
          close();
        },
      };
    },
    props: {
      handleDOMEvents: { focus: () => { setTimeout(update, 0); return false; } },
      handleKeyDown(v, event) {
        if (event.key !== 'Escape' || !card) return false;
        putAway++;
        dismissed = shownFor;
        dropCard();
        return true;
      },
    },
  });
}

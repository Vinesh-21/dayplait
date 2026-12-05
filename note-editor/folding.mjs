/**
 * Toggles: a block with a title, the blocks after it up to its closing marker, and an arrow that
 * hides them. The document stays flat. A closing marker (`toggleEnd`) is always hidden.
 *
 * Whether a toggle is open is view state: it is held here, never in the document, so opening or
 * closing changes no stored text, no edited time and no Undo step.
 * See specs/003-toggle-blocks/research.md.
 */
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

const MAX_TOGGLES = 4;
export const foldKey = new PluginKey('fold');

let counter = 0;
/** A new name for a toggle in this session, so that its state can be found again after edits. */
export const newUid = () => 't' + (++counter).toString(36) + Math.random().toString(36).slice(2, 6);

const isStart = (node) => node.type.name === 'toggle';
const isEnd = (node) => node.type.name === 'toggleEnd';

/** The index of the closing marker that belongs to the toggle at `index`, or -1. */
export function endOf(doc, index) {
  let depth = 0;
  for (let i = index; i < doc.childCount; i++) {
    const node = doc.child(i);
    if (isStart(node)) depth++;
    else if (isEnd(node) && --depth === 0) return i;
  }
  return -1;
}

/** The index of the toggle that the closing marker at `index` belongs to, or -1. */
export function startOf(doc, index) {
  let depth = 0;
  for (let i = index; i >= 0; i--) {
    const node = doc.child(i);
    if (isEnd(node)) depth++;
    else if (isStart(node) && --depth === 0) return i;
  }
  return -1;
}

/** The index of the innermost toggle that holds the block at `index`, or -1. */
export function enclosing(doc, index) {
  let depth = 0;
  for (let i = index - 1; i >= 0; i--) {
    const node = doc.child(i);
    if (isEnd(node)) depth++;
    else if (isStart(node)) { if (depth === 0) return i; depth--; }
  }
  return -1;
}

/* ---------- keeping the markers in balance ---------- */
/* Every toggle has one closing marker after it, and none is deeper than allowed. A marker without a
   toggle is removed, a toggle without one gets it at the end, and a toggle that is too deep turns
   into an ordinary line with its text kept. */
function balanceOps(doc) {
  const ops = [];
  const stack = [];
  doc.forEach((node, pos, index) => {
    if (isStart(node)) {
      const dead = stack.length >= MAX_TOGGLES;
      stack.push(dead);
      if (dead) ops.push({ kind: 'convert', pos, node });
    } else if (isEnd(node)) {
      if (!stack.length || stack.pop()) ops.push({ kind: 'delete', pos, node });
    }
  });
  const open = stack.filter((dead) => !dead).length;
  return { ops, open };
}

function uidOps(doc) {
  const seen = new Set();
  const ops = [];
  doc.forEach((node, pos) => {
    if (!isStart(node)) return;
    const uid = node.attrs.uid;
    if (!uid || seen.has(uid)) ops.push({ pos, node });
    else seen.add(uid);
  });
  return ops;
}

/* the ranges of the blocks that closed toggles hide, and where each toggle's title ends */
function hiddenRanges(doc, closed) {
  const out = [];
  const stack = [];
  doc.forEach((node, pos) => {
    if (isEnd(node)) { stack.pop(); out.push({ from: pos, to: pos + node.nodeSize, title: null }); return; }
    const hiddenBy = stack.find((s) => s.closed);
    if (hiddenBy) out.push({ from: pos, to: pos + node.nodeSize, title: hiddenBy.title });
    if (isStart(node)) stack.push({ closed: !!(hiddenBy || closed.has(node.attrs.uid)), title: hiddenBy ? hiddenBy.title : pos + 1 + node.content.size });
  });
  return out;
}

/** The toggles of a note that are closed, as "number, title" strings the page can keep. */
export function closedList(state) {
  const set = foldKey.getState(state)?.closed;
  if (!set || !set.size) return [];
  const out = [];
  let n = 0;
  state.doc.forEach((node) => {
    if (!isStart(node)) return;
    n++;
    if (set.has(node.attrs.uid)) out.push(n + '\u0000' + node.textContent);
  });
  return out;
}

/** The toggle at `pos` opened (true) or closed (false); with no `open`, the other way round. */
export function setOpen(view, pos, open) {
  const node = view.state.doc.nodeAt(pos);
  if (!node || !isStart(node)) return false;
  const closed = foldKey.getState(view.state).closed.has(node.attrs.uid);
  const wanted = open === undefined ? closed : open;
  if (wanted === !closed) return true;
  view.dispatch(view.state.tr.setMeta(foldKey, { uid: node.attrs.uid, closed: !wanted }).setMeta('addToHistory', false));
  return true;
}

/** Whether the toggle with this uid is closed. */
export const isClosed = (state, uid) => !!foldKey.getState(state)?.closed.has(uid);

/** The plugin. `closed` lists what the page remembers; `onFold` hears when it changes. */
export function folding({ closed = [], onFold } = {}) {
  let decorated = { doc: null, closed: null, set: null };
  return new Plugin({
    key: foldKey,
    state: {
      init(config, state) {
        const wanted = new Set(closed);
        const set = new Set();
        let n = 0;
        state.doc.forEach((node) => {
          if (!isStart(node)) return;
          n++;
          if (wanted.has(n + '\u0000' + node.textContent)) set.add(node.attrs.uid);
        });
        return { closed: set };
      },
      apply(tr, value) {
        const meta = tr.getMeta(foldKey);
        if (!meta) return value;
        const set = new Set(value.closed);
        if (meta.closed) set.add(meta.uid); else set.delete(meta.uid);
        return { closed: set };
      },
    },
    props: {
      decorations(state) {
        const { closed: set } = foldKey.getState(state);
        if (decorated.doc === state.doc && decorated.closed === set) return decorated.set;
        const out = [];
        const stack = [];
        state.doc.forEach((node, pos) => {
          const size = node.nodeSize;
          if (isEnd(node)) { stack.pop(); out.push(Decoration.node(pos, pos + size, { class: 'nt-folded' })); return; }
          const hidden = stack.some((s) => s.closed);
          const attributes = {};
          if (hidden) attributes.class = 'nt-folded';
          if (stack.length) attributes['data-fold'] = String(stack.length);
          let spec;
          if (isStart(node)) {
            const shut = set.has(node.attrs.uid);
            attributes['data-open'] = shut ? 'false' : 'true';
            spec = { closed: shut };
            stack.push({ closed: shut || hidden });
          }
          if (attributes.class || attributes['data-fold'] || attributes['data-open']) out.push(Decoration.node(pos, pos + size, attributes, spec));
        });
        decorated = { doc: state.doc, closed: set, set: DecorationSet.create(state.doc, out) };
        return decorated.set;
      },
    },
    appendTransaction(transactions, before, after) {
      const changed = transactions.some((tr) => tr.docChanged);
      const toggled = transactions.some((tr) => tr.getMeta(foldKey));
      if (!changed && !toggled) return null;
      const tr = after.tr;
      if (changed) {
        const { ops, open } = balanceOps(after.doc);
        for (const op of [...ops].reverse()) {
          if (op.kind === 'delete') tr.delete(op.pos, op.pos + op.node.nodeSize);
          else tr.setNodeMarkup(op.pos, after.schema.nodes.paragraph, { sid: op.node.attrs.sid });
        }
        for (let i = 0; i < open; i++) tr.insert(tr.doc.content.size, after.schema.nodes.toggleEnd.create());
        for (const op of uidOps(tr.doc)) tr.setNodeMarkup(op.pos, null, { ...op.node.attrs, uid: newUid() });
      }
      /* a cursor never stays in a hidden block: it goes to the title of the toggle that hides it */
      const set = foldKey.getState(after).closed;
      if (set.size) {
        const sel = tr.selection;
        const hit = hiddenRanges(tr.doc, set).find((r) => sel.from >= r.from && sel.from < r.to);
        if (hit && hit.title !== null) tr.setSelection(TextSelection.create(tr.doc, hit.title));
      }
      if (!tr.docChanged && tr.selection.eq(after.selection)) return null;
      return tr.setMeta('addToHistory', false);
    },
    view(view) {
      let last = '';
      const sync = () => {
        if (!onFold) return;
        const now = JSON.stringify(closedList(view.state));
        if (now !== last) { last = now; onFold(JSON.parse(now)); }
      };
      sync();
      return { update: sync };
    },
  });
}

/**
 * The note tree: where a note sits, in what order, and what may move where. No DOM is used.
 * A note's place comes from its `parent` plus the page rows (`::page[<id>]` lines) in the parent's
 * body; nothing else is stored. The rules are in specs/002-lite-notion-note-page/contracts/note-tree.md.
 */
import { split } from './markdown.mjs';

const MARKER = /^::page\[([A-Za-z0-9_-]+)\]$/;
const byId = (notes) => { const map = new Map(); notes.forEach((n) => map.set(n.id, n)); return map; };
const eolOf = (body) => (/\r\n/.test(body) ? '\r\n' : '\n');
const line = (id) => `::page[${id}]`;

/** The ids of the page rows in a body, in order. `extra` lists the ids found more than once. */
export function rows(body) {
  const ids = [];
  const extra = [];
  split(String(body || '')).segments.forEach(({ node }) => {
    if (node.type !== 'page') return;
    if (ids.includes(node.id)) extra.push(node.id); else ids.push(node.id);
  });
  return { ids, extra };
}

/** The children of a note, in the order of their first page row; any without a row come last. */
export function children(notes, id) {
  const parent = byId(notes).get(id);
  const at = new Map();
  if (parent) rows(parent.body).ids.forEach((rid, i) => at.set(rid, i));
  return notes
    .filter((n) => n.parent === id && n.id !== id)
    .map((n, i) => ({ n, k: at.has(n.id) ? at.get(n.id) : at.size + i }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.n);
}

/** Notes at the top level; with a collection id, only those in it ('' means in none). */
export function roots(notes, collection) {
  return notes.filter((n) => !n.parent && (collection === undefined || (n.collection || '') === collection));
}

/** The parent chain of a note, from the top down, not including the note. A loop ends the chain. */
export function ancestors(notes, id) {
  const map = byId(notes);
  const out = [];
  const seen = new Set([id]);
  for (let n = map.get(id); n && n.parent && map.has(n.parent) && !seen.has(n.parent); n = map.get(n.parent)) {
    seen.add(n.parent);
    out.unshift(map.get(n.parent));
  }
  return out;
}

/** Every note below this one, at any depth. */
export function descendants(notes, id) {
  const out = [];
  const seen = new Set([id]);
  const walk = (of) => notes.forEach((n) => {
    if (n.parent === of && !seen.has(n.id)) { seen.add(n.id); out.push(n); walk(n.id); }
  });
  walk(id);
  return out;
}

/** Whether a note may go under `target` ('' is the top level). Never inside itself or its sub pages. */
export function canMove(notes, id, target) {
  const map = byId(notes);
  if (!map.has(id)) return false;
  if (!target) return true;
  if (!map.has(target) || target === id) return false;
  return !descendants(notes, id).some((n) => n.id === target);
}

export const REFUSED = 'A note cannot go inside its own sub pages.';

/* a body with one row line added at the end, or with every row for `id` taken out */
function withRow(body, id) {
  const text = String(body || '');
  if (rows(text).ids.includes(id)) return text;
  const eol = eolOf(text);
  if (!text.trim()) return line(id) + eol;
  return text + (text.endsWith('\n') ? '' : eol) + line(id) + eol;
}
function withoutRow(body, id) {
  const text = String(body || '');
  if (!rows(text).ids.includes(id) && !rows(text).extra.includes(id)) return text;
  const { segments, tail } = split(text);
  let out = '';
  let dropped = false;
  segments.forEach((s) => {
    if (s.node.type === 'page' && s.node.id === id) {
      /* the blank lines before the first following block go with the row's own line */
      dropped = true;
      return;
    }
    out += (dropped && !out ? '' : s.gap) + s.raw;
  });
  return out + tail;
}
export { withRow, withoutRow };

const copy = (notes) => notes.map((n) => Object.assign({}, n));
const touch = (n, now) => { n.updatedAt = now; };

/** Moves a note under `target` ('' for the top level). Refused moves return the notes unchanged. */
export function move(notes, id, target, now = new Date().toISOString()) {
  if (!canMove(notes, id, target)) return { notes, refused: REFUSED };
  const out = copy(notes);
  const map = byId(out);
  const note = map.get(id);
  const old = note.parent && map.get(note.parent);
  if (old) { old.body = withoutRow(old.body, id); touch(old, now); }
  note.parent = target || '';
  touch(note, now);
  const to = target && map.get(target);
  if (to) { to.body = withRow(to.body, id); touch(to, now); }
  return { notes: out };
}

/* a body with a row for `id` just before or after the row for `targetId`; at the end if that row is not there */
function rowNear(body, id, targetId, zone) {
  const text = String(body || '');
  const eol = eolOf(text);
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => l.trim() === line(targetId));
  if (at < 0) return withRow(text, id);
  lines.splice(zone === 'after' ? at + 1 : at, 0, line(id));
  return lines.join(eol);
}
const setCollection = (notes, id, collection) => {
  const ids = new Set([id, ...descendants(notes, id).map((n) => n.id)]);
  notes.forEach((n) => { if (ids.has(n.id)) n.collection = collection; });
};

/**
 * Puts a note just before or after another, in that note's list: beside it among the rows of their
 * parent, or among the top-level notes of its collection. Never into the note's own sub pages.
 */
export function moveNear(notes, id, targetId, zone, now = new Date().toISOString()) {
  if (id === targetId) return { notes };
  const known = byId(notes);
  if (!known.has(id) || !known.has(targetId)) return { notes };
  if (descendants(notes, id).some((n) => n.id === targetId)) return { notes, refused: REFUSED };
  const out = copy(notes);
  const map = byId(out);
  const note = map.get(id);
  const target = map.get(targetId);
  const old = note.parent && map.get(note.parent);
  if (old) { old.body = withoutRow(old.body, id); touch(old, now); }
  touch(note, now);
  const parent = target.parent && map.get(target.parent);
  if (parent) {
    note.parent = parent.id;
    setCollection(out, id, parent.collection || '');
    parent.body = rowNear(parent.body, id, targetId, zone);
    touch(parent, now);
    return { notes: out };
  }
  note.parent = '';
  setCollection(out, id, target.collection || '');
  const rest = out.filter((n) => n.id !== id);
  const to = rest.findIndex((n) => n.id === targetId) + (zone === 'after' ? 1 : 0);
  rest.splice(to, 0, note);
  return { notes: rest };
}

/** A note, with its pages, in another collection ('' is none); it goes to the top level of it. */
export function moveToCollection(notes, id, collection, now = new Date().toISOString()) {
  const out = copy(notes);
  const map = byId(out);
  const note = map.get(id);
  if (!note) return { notes };
  const old = note.parent && map.get(note.parent);
  if (old) { old.body = withoutRow(old.body, id); touch(old, now); }
  note.parent = '';
  touch(note, now);
  setCollection(out, id, collection || '');
  return { notes: out };
}

/** Takes the row out of a parent's body; the child goes to the top level and is not deleted. */
export function removeRow(notes, parentId, childId, now = new Date().toISOString()) {
  const out = copy(notes);
  const map = byId(out);
  const parent = map.get(parentId);
  const child = map.get(childId);
  if (parent) { parent.body = withoutRow(parent.body, childId); touch(parent, now); }
  if (child && child.parent === parentId) { child.parent = ''; touch(child, now); }
  return { notes: out };
}

/** A new child note. Its row is added at the end of the parent's body unless `row` is false (the
    editor puts the row in the body itself, at the cursor). */
export function addPage(notes, parentId, make, row = true) {
  const out = copy(notes);
  const parent = byId(out).get(parentId);
  const child = Object.assign({ title: 'Untitled', body: '', tags: [], task: '', pinned: false }, make, { parent: parentId, collection: parent ? (parent.collection || '') : '' });
  out.unshift(child);
  if (parent && row) parent.body = withRow(parent.body, child.id);
  return { notes: out, id: child.id };
}

/** The note and everything below it removed, and its row taken out of its parent's body. */
export function deleteNote(notes, id, now = new Date().toISOString()) {
  const gone = new Set([id, ...descendants(notes, id).map((n) => n.id)]);
  const out = copy(notes).filter((n) => !gone.has(n.id));
  const note = byId(notes).get(id);
  const parent = note && note.parent && byId(out).get(note.parent);
  if (parent) { parent.body = withoutRow(parent.body, id); touch(parent, now); }
  return { notes: out, removed: gone.size };
}

/** How many sub pages go with a note when it is deleted. */
export function deleteCount(notes, id) {
  return descendants(notes, id).length;
}

/**
 * Brings stored notes in line with the rules, changing nothing else:
 * a missing, self or looping `parent` is emptied; a child with no row in its parent's body gets
 * a row at the end. Safe to run again: the second run changes nothing.
 */
export function reconcile(notes) {
  const map = byId(notes);
  notes.forEach((n) => { if (typeof n.parent !== 'string') n.parent = ''; });
  notes.forEach((n) => { if (n.parent && (n.parent === n.id || !map.has(n.parent))) n.parent = ''; });
  /* a loop is cut at the note where the chain comes back to itself */
  notes.forEach((n) => {
    const seen = new Set([n.id]);
    for (let p = n.parent; p; p = (map.get(p) || {}).parent) {
      if (seen.has(p)) { n.parent = ''; break; }
      seen.add(p);
    }
  });
  notes.forEach((n) => {
    const parent = n.parent && map.get(n.parent);
    if (parent && !rows(parent.body).ids.includes(n.id)) parent.body = withRow(parent.body, n.id);
  });
  return notes;
}

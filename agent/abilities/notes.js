'use strict';
const registry = require('../registry');
const { link, clip, limitOf, plain } = require('../util');

const PAGE_ROW = /^::page\[([A-Za-z0-9_-]+)\]\s*$/gm;
const childIds = (n) => { const out = []; String(n.body || '').replace(PAGE_ROW, (all, id) => { if (!out.includes(id)) out.push(id); return all; }); return out; };

/** The pages inside a note, in the order of their rows. */
function children(notes, n) {
  const byId = new Map(notes.map((x) => [x.id, x]));
  return childIds(n).map((id) => byId.get(id)).filter((x) => x && x.parent === n.id);
}
function tree(notes, n, seen) {
  seen = seen || new Set();
  if (seen.has(n.id)) return { id: n.id, title: n.title, pages: [] };
  seen.add(n.id);
  return { id: n.id, title: n.title || 'Untitled', pages: children(notes, n).map((c) => tree(notes, c, seen)) };
}
const snippet = (text, words) => {
  const flat = String(text).replace(/\s+/g, ' ').trim();
  const at = words.length ? flat.toLowerCase().indexOf(words[0]) : 0;
  const from = Math.max(0, (at < 0 ? 0 : at) - 40);
  return (from ? '…' : '') + flat.slice(from, from + 140) + (flat.length > from + 140 ? '…' : '');
};

registry.register({
  name: 'notes_search', page: 'notes', access: 'read',
  description: 'Search notes by words in the title, text or tags, and by tag. Returns titles, snippets and ids; use note_get for the whole note.',
  input: { properties: { query: { type: 'string', maxLength: 200 }, tag: { type: 'string', maxLength: 60 }, limit: { type: 'integer', minimum: 1, maximum: 100 } } },
  async handler(input, api) {
    return api.read((d) => {
      const words = String(input.query || '').toLowerCase().split(/\s+/).filter(Boolean), tag = String(input.tag || '').toLowerCase().replace(/^#/, '');
      const found = d.notes.filter((n) => {
        if (tag && !(n.tags || []).some((t) => String(t).toLowerCase() === tag)) return false;
        const hay = [n.title, plain(n.body), (n.tags || []).join(' ')].join(' ').toLowerCase();
        return words.every((w) => hay.includes(w));
      });
      const shown = found.slice(0, limitOf(input.limit, 20, 100)).map((n) => ({ id: n.id, title: n.title || 'Untitled', tags: n.tags || [], snippet: snippet(plain(n.body), words), updatedAt: n.updatedAt || '' }));
      return { total: found.length, notes: shown, message: !d.notes.length ? 'There are no notes yet.' : found.length ? '' : 'No note matches.' };
    });
  },
});

registry.register({
  name: 'notes_tree', page: 'notes', access: 'read',
  description: 'The notes as the sidebar shows them: collections, and pages inside notes, in order. Give `collection` (an id) to see only one.',
  input: { properties: { collection: { type: 'string', maxLength: 80 } } },
  async handler(input, api) {
    return api.read((d) => {
      if (input.collection && !d.collections.some((c) => c.id === input.collection)) throw new Error(`There is no collection with the id "${input.collection}".`);
      const mains = d.notes.filter((n) => !n.parent);
      const group = (id) => mains.filter((n) => (n.collection || '') === id).map((n) => tree(d.notes, n));
      const collections = d.collections.filter((c) => !input.collection || c.id === input.collection).map((c) => ({ id: c.id, name: c.name, notes: group(c.id) }));
      const unsorted = input.collection ? [] : group('');
      const none = !d.notes.length;
      return { collections, unsorted, total: d.notes.length, message: none ? 'There are no notes yet.' : input.collection && !collections[0].notes.length ? 'That collection has no notes.' : '' };
    });
  },
});

registry.register({
  name: 'note_get', page: 'notes', access: 'read',
  description: 'One note: title, the text as Markdown, tags, its collection, the pages inside it and the tasks it is linked to. Links to a page that is switched off show as hidden.',
  input: { properties: { id: { type: 'string', maxLength: 80 } }, required: ['id'] },
  async handler(input, api) {
    return api.read((d, WD) => {
      const n = d.notes.find((x) => x.id === input.id);
      if (!n) throw new Error(`There is no note with the id "${input.id}". Use notes_search to find it.`);
      const col = d.collections.find((c) => c.id === n.collection);
      return {
        id: n.id, title: n.title || 'Untitled', body: n.body || '', tags: n.tags || [], collection: col ? { id: col.id, name: col.name } : null,
        parent: n.parent || '', pages: children(d.notes, n).map((c) => ({ id: c.id, title: c.title || 'Untitled' })),
        tasks: link(api.settings, 'tasks', WD.noteTasks(n)), createdAt: n.createdAt || '', updatedAt: n.updatedAt || '',
        message: String(n.body || '').trim() ? '' : 'This note is empty.',
      };
    });
  },
});


// ---- changes (a note can be made, added to and edited; never deleted, moved between collections or unlinked by an agent) ----
const str = (max, extra) => Object.assign({ type: 'string', maxLength: max }, extra);
const findNote = (d, id) => { const n = d.notes.find((x) => x.id === id); if (!n) throw new Error(`There is no note with the id "${id}". Use notes_search to find it.`); return n; };
const cleanTags = (tags) => [...new Set((tags || []).map((t) => String(t).trim().replace(/^#/, '')).filter(Boolean))].slice(0, 30);
const BODY = 100000;
const touch = (n) => { n.updatedAt = new Date().toISOString(); };

registry.register({
  name: 'note_create', page: 'notes', access: 'write',
  description: 'Create a note with a title and a Markdown body. It can go inside another note as a page (parent), into an existing collection, and carry tags and links to tasks. A note made inside a parent also gets its page row there, so the tree stays whole.',
  input: { properties: { title: str(200), body: str(BODY), parent: str(80), collection: str(80), tags: { type: 'array', maxItems: 30, items: { type: 'string', maxLength: 60 } }, tasks: { type: 'array', maxItems: 30, items: { type: 'string', pattern: '^TASK-\\d{1,9}$' } } }, required: ['title'] },
  async handler(input, api) {
    const out = await api.write((d, WD) => {
      const title = String(input.title).trim();
      if (!title) throw new Error('The title cannot be empty.');
      const tasks = [...new Set(input.tasks || [])];
      tasks.forEach((k) => { if (!d.tasks.some((t) => t.id === k)) throw new Error(`There is no task ${k}. Use tasks_list to see them.`); });
      const parent = input.parent ? findNote(d, input.parent) : null;
      if (input.collection && !d.collections.some((c) => c.id === input.collection)) throw new Error(`There is no collection with the id "${input.collection}". Use notes_tree to see them.`);
      const now = new Date().toISOString();
      const n = { id: WD.uid('n'), title, tags: cleanTags(input.tags), task: tasks[0] || '', tasks, parent: parent ? parent.id : '', collection: parent ? parent.collection || '' : input.collection || '', pinned: false, body: input.body || '', createdAt: now, updatedAt: now };
      d.notes.unshift(n);
      if (parent) { parent.body = String(parent.body || '').replace(/\s*$/, '') + (parent.body ? '\n' : '') + `::page[${n.id}]\n`; touch(parent); }
      return { result: { id: n.id, title: n.title, parent: n.parent }, summary: `Created the note "${clip(title, 60)}"`, ids: [n.id] };
    });
    return out.result;
  },
});

registry.register({
  name: 'note_append', page: 'notes', access: 'write',
  description: "Add text to the end of a note. What is already there, its tags and its links are kept.",
  input: { properties: { id: str(80), text: str(BODY) }, required: ['id', 'text'] },
  async handler(input, api) {
    const out = await api.write((d) => {
      const n = findNote(d, input.id);
      if (!input.text.trim()) throw new Error('There is nothing to add.');
      const body = String(n.body || '');
      if (body.length + input.text.length > BODY * 2) throw new Error('The note would become too long.');
      n.body = body + (body && !body.endsWith('\n') ? '\n' : '') + input.text + (input.text.endsWith('\n') ? '' : '\n');
      touch(n);
      return { result: { id: n.id, length: n.body.length }, summary: `Added to the note "${clip(n.title, 60)}"`, ids: [n.id] };
    });
    return out.result;
  },
});

registry.register({
  name: 'note_update', page: 'notes', access: 'write',
  description: "Change a note's title, tags or whole body. A replaced body is kept by the restore point made before the first change. Page rows (::page[id]) in the body are kept: a replacement that leaves one out is refused, so pages inside the note are never lost.",
  input: { properties: { id: str(80), title: str(200), body: str(BODY), tags: { type: 'array', maxItems: 30, items: { type: 'string', maxLength: 60 } } }, required: ['id'] },
  async handler(input, api) {
    const out = await api.write((d) => {
      const n = findNote(d, input.id);
      if (input.title !== undefined) { if (!input.title.trim()) throw new Error('The title cannot be empty.'); n.title = input.title.trim(); }
      if (input.tags !== undefined) n.tags = cleanTags(input.tags);
      if (input.body !== undefined) {
        const keep = childIds(n), has = new Set(childIds({ body: input.body }));
        const lost = keep.filter((k) => !has.has(k));
        if (lost.length) throw new Error(`The new body drops the page row${lost.length > 1 ? 's' : ''} ${lost.map((k) => '::page[' + k + ']').join(', ')}. Keep ${lost.length > 1 ? 'them' : 'it'}, or the pages inside this note would be lost.`);
        n.body = input.body;
      }
      touch(n);
      return { result: { id: n.id, title: n.title }, summary: `Updated the note "${clip(n.title, 60)}"`, ids: [n.id] };
    });
    return out.result;
  },
});

module.exports = { children, tree };

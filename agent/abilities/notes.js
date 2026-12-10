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

module.exports = { children, tree };

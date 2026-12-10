'use strict';
// The Canvas page: list, check and draw boards. A diagram is described in parts, connections and groups; Dayplait places it.
const registry = require('../registry');
const { clip } = require('../util');

class InputError extends Error { constructor(message, faults) { super(message); this.faults = faults; } }

const str = (max, extra) => Object.assign({ type: 'string', maxLength: max }, extra);
const pageDark = (d) => d.dark === true;

function findBoard(d, id) {
  const b = d.boards.find((x) => x.id === id);
  if (!b) throw new Error(`There is no board with the id "${id}". Use boards_list to see them.`);
  return b;
}
const row = (b) => ({ id: b.id, name: b.name, collection: b.collection || '', origin: b.origin || '', task: b.task || '', elements: (b.els || []).length });

registry.register({
  name: 'boards_list', page: 'canvas', access: 'read',
  description: 'List the boards on the Canvas, with the collection each is in and whether an agent drew it, and the saved templates.',
  input: { properties: { collection: str(80) } },
  async handler(input, api) {
    return api.read((d) => {
      const names = Object.fromEntries(d.boardCollections.map((c) => [c.id, c.name]));
      const boards = d.boards.filter((b) => !input.collection || b.collection === input.collection).map((b) => Object.assign(row(b), { collectionName: names[b.collection] || '' }));
      return { boards, collections: d.boardCollections.map((c) => ({ id: c.id, name: c.name })), templates: d.templates.map((t) => ({ id: t.id, name: t.name })) };
    });
  },
});

registry.register({
  name: 'board_check', page: 'canvas', access: 'read',
  description: 'Check a board for things that read badly: parts that overlap, a label too long for its shape, a connection through a part, a part with no connection.',
  input: { properties: { id: str(80) }, required: ['id'] },
  async handler(input, api) {
    return api.read((d, WD, st) => {
      const problems = st.window.WDDiagram.check(findBoard(d, input.id));
      const routing = problems.filter((p) => p.kind === 'crosses-part').map((p) => ({ connection: (p.names || []).join('>') || (p.ids || []).join('>'), problem: p.where || 'the arrow passes through a part' }));
      return { id: input.id, problems, routing };
    });
  },
});

registry.register({
  name: 'board_render', page: 'canvas', access: 'read',
  description: "A board drawn as SVG text, in the person's theme (dark only when they chose dark).",
  input: { properties: { id: str(80) }, required: ['id'] },
  async handler(input, api) {
    return api.read((d, WD, st) => {
      const board = findBoard(d, input.id), cv = st.window.WDCanvas._t;
      const t = WD.theme(pageDark(d)), T = cv.theme(t), defs = {};
      const body = board.els.map((e) => cv.renderEl(e, T, null, defs, () => false)).join('');
      const u = cv.drawnBounds(board.els) || { x: 0, y: 0, w: 200, h: 100 };
      const x = Math.floor(u.x - 24), y = Math.floor(u.y - 24), w = Math.ceil(u.w + 48), h = Math.ceil(u.h + 48);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${t.cardBg}"/>${Object.values(defs).join('')}${body}</svg>`;
      return { id: board.id, name: board.name, dark: pageDark(d), width: w, height: h, svg };
    });
  },
});

registry.register({
  name: 'diagram_create', page: 'canvas', access: 'write',
  description: 'Draw a new board from a description; Dayplait places and joins everything, so send no positions, sizes or colours: use a part\'s `role` (process, decision, start, end, store, external, actor, note) for its colour, a group\'s `section` for the frame colour, and `icon` (an item name or id from library_list; call library_list first) for a library picture. The result\'s `routing` lists any arrow that could not be kept clear of a part: change the description (reorder, group differently, remove a connection) and call again. Otherwise: type "flow" (the default): parts (key, label, kind), connections (from, to, label?) and groups; kinds: step, decision, start, end, store, external, note, code. type "sequence": participants (key, label) and messages in order ({from, to, label?, style?} or {note, over}). type "data-model": records (key, label, fields) and relations ({from, to, kind?, label?}). The board goes into the "Agent diagrams" collection and is marked as drawn by an agent. Nothing is drawn if the description has a fault; each fault says where and what to change.',
  input: {
    properties: {
      type: { type: 'string', enum: ['flow', 'sequence', 'data-model'] },
      title: str(80), direction: { type: 'string', enum: ['right', 'down'] },
      parts: { type: 'array', maxItems: 300, items: { type: 'object' } },
      groups: { type: 'array', maxItems: 20, items: { type: 'object' } },
      connections: { type: 'array', maxItems: 600, items: { type: 'object' } },
      participants: { type: 'array', maxItems: 20, items: { type: 'object' } },
      messages: { type: 'array', maxItems: 200, items: { type: 'object' } },
      records: { type: 'array', maxItems: 40, items: { type: 'object' } },
      relations: { type: 'array', maxItems: 200, items: { type: 'object' } },
    },
  },
  async handler(input, api) {
    const icons = await resolveIcons(input, api);
    const out = await api.write((d, WD, st) => {
      const r = st.window.WDDiagram.draw(input, { prefix: 'd', icons });
      if (!r.ok) throw new InputError('The description has problems, so nothing was drawn.', r.faults);
      return addBoard(d, WD, r.description.title, r.els, { description: r.description, problems: r.problems, routing: r.routing });
    });
    return out.result;
  },
});

/* the bundled libraries and the person's own, flattened to [{ id, name, library, elements }] in a stable order */
async function libraryItems(api) {
  return api.read(async (d, WD) => {
    const libs = await WD.libs.list();
    const items = [];
    libs.forEach((lib) => {
      const file = lib.builtin ? lib.name : lib.name;
      lib.items.forEach((it, i) => items.push({ id: `lib:${file}:${i}`, name: it.name || '', library: lib.title || lib.name, elements: it.elements }));
    });
    return items;
  });
}

/** Parts that ask for an icon get the library item's elements; an unknown or empty one is a fault and nothing is drawn. */
async function resolveIcons(input, api) {
  const parts = input && Array.isArray(input.parts) ? input.parts : [];
  const asked = parts.map((p, i) => ({ p, i })).filter((x) => x.p && typeof x.p.icon === 'string' && x.p.icon.trim());
  if (!asked.length) return null;
  const items = await libraryItems(api), found = {}, faults = [];
  const names = items.map((x) => x.name).filter(Boolean);
  asked.forEach(({ p, i }) => {
    const want = p.icon.trim(), low = want.toLowerCase();
    const hit = items.find((x) => x.id === want) || items.find((x) => x.name && x.name.toLowerCase() === low);
    if (!items.length) faults.push({ path: `parts[${i}].icon`, problem: 'there are no libraries to take an icon from', hint: 'leave out "icon", or add a library in Dayplait first' });
    else if (!hit) { const near = names.find((n) => n.toLowerCase().includes(low) || low.includes(n.toLowerCase())); faults.push({ path: `parts[${i}].icon`, problem: `no library item called "${want.slice(0, 40)}"`, hint: near ? `did you mean "${near}"? Call library_list to see the items` : 'call library_list to see the items' }); }
    else if (!hit.elements.some((e) => e && e.type !== 'image' && e.type !== 'frame' && e.type !== 'magicframe')) faults.push({ path: `parts[${i}].icon`, problem: 'that item has nothing that can be drawn (only pictures or frames)', hint: 'pick another item' });
    else found[p.key] = hit.elements;
  });
  if (faults.length) throw new InputError('Some icons could not be used, so nothing was drawn.', faults);
  return found;
}

registry.register({
  name: 'library_list', page: 'canvas', access: 'read',
  description: 'List the library items (icons and shapes) that can be used as the icon of a diagram part: the bundled libraries and the ones in the Libraries folder. Pass an item name or its id as a part\'s "icon". Search with `query`; page with `limit` and `after`.',
  input: { properties: { query: str(80), limit: { type: 'integer', minimum: 1, maximum: 100 }, after: str(200) } },
  async handler(input, api) {
    const all = await libraryItems(api), q = String(input.query || '').toLowerCase().trim();
    const rows = all.filter((x) => !q || x.name.toLowerCase().includes(q) || x.library.toLowerCase().includes(q));
    const limit = Math.min(100, Math.max(1, input.limit || 50));
    let start = 0;
    if (input.after) { const k = rows.findIndex((x) => x.id === input.after); start = k < 0 ? 0 : k + 1; }
    const page = rows.slice(start, start + limit);
    const out = { items: page.map((x) => { const u = window_bounds(x.elements); return { id: x.id, name: x.name || '(unnamed)', library: x.library, w: u.w, h: u.h }; }), total: rows.length };
    if (start + limit < rows.length) out.next = page[page.length - 1].id;
    return out;
  },
});
/* a rough size from the raw elements, enough to choose an icon */
function window_bounds(els) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  els.forEach((e) => { if (e && Number.isFinite(e.x) && Number.isFinite(e.y)) { x1 = Math.min(x1, e.x); y1 = Math.min(y1, e.y); x2 = Math.max(x2, e.x + (Number(e.width) || 0)); y2 = Math.max(y2, e.y + (Number(e.height) || 0)); } });
  return Number.isFinite(x1) ? { w: Math.round(x2 - x1), h: Math.round(y2 - y1) } : { w: 0, h: 0 };
}

/** A board an agent drew goes into Agent diagrams, marked as the agent's. */
function addBoard(d, WD, title, els, extra) {
  const collection = WD.agentCollection(d);
  const board = { id: WD.uid('b'), name: title, task: '', collection: collection.id, els, links: [], origin: 'agent' };
  d.boards.push(board);
  const result = { boardId: board.id, collection: collection.id };
  if (extra && extra.description) { const g = Object.assign({}, extra.description); delete g.type; result.graph = g; result.type = extra.description.type || 'flow'; }
  if (extra && extra.problems) result.problems = extra.problems;
  if (extra && extra.routing) result.routing = extra.routing;
  if (extra && extra.skipped) result.skipped = extra.skipped;
  return { result, summary: `Drew the diagram "${clip(title, 60)}"`, ids: [board.id] };
}

registry.register({
  name: 'board_import', page: 'canvas', access: 'write',
  description: 'Draw a new board from existing diagram text. format "mermaid": a flowchart (flowchart or graph with LR, TD and so on; shapes [] () {} ([]) [()] (()); arrows -->, ---, -.->, ==>, with |labels|; subgraph). Anything else in Mermaid is refused with the line and column. format "excalidraw": a list of elements, or a file with "elements"; pictures and frames are skipped and counted. The board goes into "Agent diagrams".',
  input: { properties: { format: { type: 'string', enum: ['mermaid', 'excalidraw'] }, text: str(2000000), title: str(80) }, required: ['format', 'text'] },
  async handler(input, api) {
    const mermaid = require('../mermaid');
    let description = null, src = null;
    if (input.format === 'mermaid') {
      try { description = mermaid.parse(input.text); } catch (e) { if (e instanceof mermaid.MermaidError) throw new InputError(e.message, e.faults); throw e; }
      description.title = input.title || 'Imported flowchart';
    } else {
      let o; try { o = JSON.parse(input.text); } catch (e) { throw new InputError('The text is not valid JSON, so nothing was drawn.', [{ path: '', problem: 'could not read it as JSON: ' + String(e.message).slice(0, 120) }]); }
      src = Array.isArray(o) ? o : o && Array.isArray(o.elements) ? o.elements : null;
      if (!src) throw new InputError('Nothing was drawn.', [{ path: '', problem: 'expected a list of elements, or an object with "elements"' }]);
      if (src.length > 3000) throw new InputError('Nothing was drawn.', [{ path: 'elements', problem: `at most 3000 elements, and there are ${src.length}` }]);
    }
    const out = await api.write((d, WD, st) => {
      const DG = st.window.WDDiagram, cv = st.window.WDCanvas._t;
      if (description) {
        const r = DG.draw(description, { prefix: 'm' });
        if (!r.ok) throw new InputError('The Mermaid text has problems, so nothing was drawn.', r.faults);
        return addBoard(d, WD, r.description.title, r.els, { description: r.description, problems: r.problems, routing: r.routing });
      }
      const conv = cv.fromExcalidraw(JSON.parse(JSON.stringify(src)));
      if (!conv.els.length) throw new InputError('Nothing was drawn.', [{ path: 'elements', problem: conv.skipped ? 'only pictures and frames were found, which are not supported' : 'there are no elements to draw' }]);
      const board = { els: conv.els, links: [] };
      cv.cleanBoard(board); cv.settle(board.els);
      return addBoard(d, WD, input.title || 'Imported drawing', board.els, { skipped: conv.skipped || 0 });
    });
    return out.result;
  },
});

// ---- more changes ----
const crypto = require('crypto');
const MAX_PICTURE = 5 * 1024 * 1024;

/** What a picture really is, from its first bytes (never its name): { ext, w, h } or null. SVG is not accepted. */
function sniffPicture(b) {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47 && b.toString('latin1', 12, 16) === 'IHDR') return { ext: 'png', w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.length > 10 && /^GIF8[79]a$/.test(b.toString('latin1', 0, 6))) return { ext: 'gif', w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { ext: 'jpg', h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
      i += 2 + b.readUInt16BE(i + 2);
    }
    return { ext: 'jpg', w: 320, h: 240 };
  }
  if (b.length > 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const k = b.toString('latin1', 12, 16);
    if (k === 'VP8X') return { ext: 'webp', w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (k === 'VP8 ') return { ext: 'webp', w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    if (k === 'VP8L') { const v = b.readUInt32LE(21); return { ext: 'webp', w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
  }
  return null;
}

const SIZE = { sticky: [200, 160], text: [240, 40], code: [360, 200] };
registry.register({
  name: 'board_add_element', page: 'canvas', access: 'write',
  description: 'Add one part to an existing board: a sticky note, a line of text, a code block or a picture. It is placed to the right of the part given in `near` (a part id from board_check or a graph key), or below everything else. A picture is given as base64, must be a real PNG, JPEG, GIF or WebP up to 5 MB; SVG is refused.',
  input: { properties: { board: str(80), kind: { type: 'string', enum: ['sticky', 'text', 'code', 'picture'] }, text: str(5000), language: str(30), color: str(20), near: str(80), pictureBase64: { type: 'string', maxLength: 7500000 } }, required: ['board', 'kind'] },
  async handler(input, api) {
    let pic = null, asset = '';
    await api.read((d) => findBoard(d, input.board));
    if (input.kind === 'picture') {
      if (!input.pictureBase64) throw new Error('A picture needs pictureBase64.');
      if (!/^[A-Za-z0-9+/\r\n]+=*$/.test(input.pictureBase64.replace(/^data:[^,]*,/, ''))) throw new Error('The picture is not valid base64.');
      const bytes = Buffer.from(input.pictureBase64.replace(/^data:[^,]*,/, ''), 'base64');
      if (!bytes.length) throw new Error('The picture is empty.');
      if (bytes.length > MAX_PICTURE) throw new Error('The picture is larger than 5 MB.');
      pic = sniffPicture(bytes);
      if (!pic) throw new Error('That is not a PNG, JPEG, GIF or WebP picture. SVG pictures are not accepted.');
      asset = crypto.createHash('sha256').update(bytes).digest('hex') + '.' + pic.ext;
      await api.invoke('save_image', { name: asset, data: bytes.toString('base64') });
    } else if (!String(input.text || '').trim()) throw new Error('A ' + input.kind + ' needs text.');
    const out = await api.write((d, WD, st) => {
      const board = findBoard(d, input.board), cv = st.window.WDCanvas._t;
      let [w, h] = SIZE[input.kind] || [240, 160];
      if (pic) { const k = Math.min(1, 480 / pic.w, 360 / pic.h); w = Math.max(24, Math.round(pic.w * k)); h = Math.max(24, Math.round(pic.h * k)); }
      let x = 0, y = 0;
      const els = board.els || [];
      const near = input.near && els.find((e) => e.id === input.near || e.dk === input.near);
      if (input.near && !near) throw new Error(`There is no part "${input.near}" on this board. Use board_get or board_check to see them.`);
      if (near) { x = near.x + near.w + 40; y = near.y; } else if (els.length) { const u = cv.drawnBounds(els); x = u.x; y = u.y + u.h + 40; }
      const e = { id: 'e' + Math.random().toString(36).slice(2, 8), type: input.kind === 'picture' ? 'image' : input.kind, x: Math.round(x), y: Math.round(y), w, h, text: pic ? '' : input.text, color: input.kind === 'sticky' ? input.color || 'yellow' : 'none', stroke: '', fillStyle: 'solid', sw: 2, dash: 'solid', op: 100, rough: input.kind === 'sticky' ? 1 : 0, seed: 1, ff: 'hand', fs: 20 };
      if (pic) e.asset = asset;
      if (input.kind === 'code' && input.language) e.lang = input.language;
      const clean = cv.cleanEl ? cv.cleanEl(e) : e;
      if (!clean) throw new Error('That part could not be added to the board.');
      board.els.push(clean);
      return { result: { board: board.id, id: clean.id, x: clean.x, y: clean.y }, summary: `Added a ${input.kind} to "${board.name}"`, ids: [board.id] };
    });
    return out.result;
  },
});

registry.register({
  name: 'template_save', page: 'canvas', access: 'write',
  description: 'Save a board as a template, the same as "Save as template" on the Canvas.',
  input: { properties: { board: str(80), name: str(80) }, required: ['board'] },
  async handler(input, api) {
    const out = await api.write((d, WD) => {
      const board = findBoard(d, input.board);
      const tp = { id: WD.uid('t'), name: (input.name || board.name || 'Untitled template').trim(), els: JSON.parse(JSON.stringify(board.els)), links: JSON.parse(JSON.stringify(board.links || [])) };
      d.templates.push(tp);
      return { result: { id: tp.id, name: tp.name }, summary: `Saved "${board.name}" as a template`, ids: [tp.id] };
    });
    return out.result;
  },
});

registry.register({
  name: 'board_delete', page: 'canvas', access: 'write',
  description: 'Delete a board. It goes to Recently deleted for 30 days and a person can bring it back in Settings.',
  input: { properties: { id: str(80) }, required: ['id'] },
  async handler(input, api) {
    const out = await api.write((d, WD) => {
      const b = findBoard(d, input.id);
      WD.trashItem(d, 'board', b);
      d.boards = d.boards.filter((x) => x !== b);
      return { result: { id: b.id, deleted: true, keptFor: '30 days' }, summary: `Deleted the board "${clip(b.name, 60)}"`, ids: [b.id] };
    });
    return out.result;
  },
});

registry.register({
  name: 'board_export_svg', page: 'canvas', access: 'write',
  description: "Save a board as an SVG file in the Exports folder of the person's Dayplait data folder, and say where it went. It never overwrites an existing file.",
  input: { properties: { id: str(80) }, required: ['id'] },
  async handler(input, api) {
    const r = await registry.get('board_render').handler({ id: input.id }, api);
    const name = (r.name || 'board').replace(/[^A-Za-z0-9._ -]+/g, '').trim().slice(0, 60) || 'board';
    const path = await api.invoke('save_text', { subdir: 'Exports', name: name + '.svg', text: r.svg, overwrite: false });
    return { id: r.id, file: path };
  },
});

registry.register({
  name: 'board_get', page: 'canvas', access: 'read',
  description: 'One board. form "graph" (the default) gives its parts, connections and groups as a description you can read and change with diagram_update, with `hand: true` on parts drawn by hand, `moved: true` on parts that are not where a fresh layout would put them, and anything else (text, drawings, pictures) under `other` with its place. form "raw" gives the elements as stored.',
  input: { properties: { id: str(80), form: { type: 'string', enum: ['graph', 'raw'] } }, required: ['id'] },
  async handler(input, api) {
    return api.read((d, WD, st) => {
      const b = findBoard(d, input.id);
      if (input.form === 'raw') return { id: b.id, name: b.name, origin: b.origin || '', elements: JSON.parse(JSON.stringify(b.els)) };
      return Object.assign({ id: b.id, origin: b.origin || '' }, st.window.WDDiagram.read(b));
    });
  },
});

registry.register({
  name: 'diagram_update', page: 'canvas', access: 'write',
  description: 'Change an existing board by naming only what changes: add {parts, connections}, rename [{key,label}], connect [{from,to,label?}], disconnect [{from,to}], remove [key]. Everything else keeps its place, even after the person moved shapes. New parts go beside the part they connect to. relayout lays the whole board out again and is refused when parts were moved, unless force is true. A board drawn by hand can be changed too; the restore point made before the first change keeps the old state. Nothing changes if the request has a fault.',
  input: { properties: { id: str(80), add: { type: 'object' }, rename: { type: 'array', maxItems: 300, items: { type: 'object' } }, connect: { type: 'array', maxItems: 600, items: { type: 'object' } }, disconnect: { type: 'array', maxItems: 600, items: { type: 'object' } }, remove: { type: 'array', maxItems: 300, items: { type: 'string', maxLength: 60 } }, relayout: { type: 'boolean' }, force: { type: 'boolean' } }, required: ['id'] },
  async handler(input, api) {
    const out = await api.write((d, WD, st) => {
      const b = findBoard(d, input.id), patch = Object.assign({}, input); delete patch.id;
      const r = st.window.WDDiagram.update(b, patch);
      if (!r.ok) throw new InputError('The change has problems, so nothing was changed.', r.faults);
      return { result: { boardId: b.id, graph: r.graph, problems: r.problems, routing: r.routing || [] }, summary: `Changed the diagram "${clip(b.name, 60)}"`, ids: [b.id] };
    });
    return out.result;
  },
});

module.exports = { InputError, sniffPicture };

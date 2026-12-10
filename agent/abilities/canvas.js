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
      const names = Object.fromEntries(d.collections.map((c) => [c.id, c.name]));
      const boards = d.boards.filter((b) => !input.collection || b.collection === input.collection).map((b) => Object.assign(row(b), { collectionName: names[b.collection] || '' }));
      return { boards, collections: d.collections.map((c) => ({ id: c.id, name: c.name })), templates: d.templates.map((t) => ({ id: t.id, name: t.name })) };
    });
  },
});

registry.register({
  name: 'board_check', page: 'canvas', access: 'read',
  description: 'Check a board for things that read badly: parts that overlap, a label too long for its shape, a connection through a part, a part with no connection.',
  input: { properties: { id: str(80) }, required: ['id'] },
  async handler(input, api) {
    return api.read((d, WD, st) => ({ id: input.id, problems: st.window.WDDiagram.check(findBoard(d, input.id)) }));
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
  description: 'Draw a new board from a description: parts (key, label, kind), connections (from, to, label?) and groups. Send no positions, sizes or colours; Dayplait places and joins everything. Kinds: step, decision, start, end, store, external, note, code. The board goes into the "Agent diagrams" collection and is marked as drawn by an agent. Nothing is drawn if the description has a fault; each fault says where and what to change.',
  input: {
    properties: {
      title: str(80), direction: { type: 'string', enum: ['right', 'down'] },
      parts: { type: 'array', maxItems: 300, items: { type: 'object' } },
      groups: { type: 'array', maxItems: 20, items: { type: 'object' } },
      connections: { type: 'array', maxItems: 600, items: { type: 'object' } },
    },
    required: ['parts'],
  },
  async handler(input, api) {
    const out = await api.write((d, WD, st) => {
      const DG = st.window.WDDiagram;
      const r = DG.draw(input, { prefix: 'd' });
      if (!r.ok) throw new InputError('The description has problems, so nothing was drawn.', r.faults);
      const collection = WD.agentCollection(d);
      const board = { id: WD.uid('b'), name: r.description.title, task: '', collection: collection.id, els: r.els, links: [], origin: 'agent' };
      d.boards.push(board);
      const desc = r.description;
      return {
        result: { boardId: board.id, collection: collection.id, graph: { title: desc.title, direction: desc.direction, parts: desc.parts, groups: desc.groups, connections: desc.connections }, problems: r.problems },
        summary: `Drew the diagram "${desc.title}" (${desc.parts.length} parts)`, ids: [board.id],
      };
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
      return { result: { boardId: b.id, graph: r.graph, problems: r.problems }, summary: `Changed the diagram "${clip(b.name, 60)}"`, ids: [b.id] };
    });
    return out.result;
  },
});

module.exports = { InputError, sniffPicture };

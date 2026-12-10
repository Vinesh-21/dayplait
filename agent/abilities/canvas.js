'use strict';
// The Canvas page: list, check and draw boards. A diagram is described in parts, connections and groups; Dayplait places it.
const registry = require('../registry');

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

module.exports = { InputError };

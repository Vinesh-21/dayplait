'use strict';
const registry = require('../registry');
const { DATE, isDay } = require('../util');

registry.register({
  name: 'review_get', page: 'review', access: 'read',
  description: "The week's figures as the Review page shows them: planned and done, carried over, blocked, unplanned work and interruptions, and each day. `weekOf` is any day in the week (default this week); weeks start on Monday.",
  input: { properties: { weekOf: { type: 'string', pattern: DATE } } },
  async handler(input, api) {
    if (input.weekOf !== undefined && !isDay(input.weekOf)) throw new Error('weekOf must be a real day written YYYY-MM-DD.');
    return api.read((d, WD) => {
      const ws = WD.weekStart(input.weekOf || WD.todayKey()), s = WD.weekStats(d, ws);
      return {
        weekStart: ws, total: s.total, done: s.done, carried: s.carried, blocked: s.blocked, unplanned: s.unplanned, movedOut: s.movedOut,
        interruptions: s.interruptions, days: s.days.map((x) => ({ date: x.key, planned: x.items.length, done: x.done, moved: x.moved })),
        message: s.total ? '' : 'Nothing was planned that week.',
      };
    });
  },
});

registry.register({
  name: 'standup_get', page: 'review', access: 'read',
  description: 'The standup draft: what was done yesterday, today\'s plan and blockers. `sections` picks some of yesterday, today and blockers. It is made for today only.',
  input: { properties: { date: { type: 'string', pattern: DATE }, sections: { type: 'array', maxItems: 3, items: { type: 'string', enum: ['yesterday', 'today', 'blockers'] } } } },
  async handler(input, api) {
    return api.read((d, WD) => {
      if (input.date && input.date !== WD.todayKey()) throw new Error('A standup draft can only be made for today.');
      const parts = WD.standupParts(d).filter((p) => !input.sections || input.sections.includes(p.id));
      return { date: WD.todayKey(), sections: parts.map((p) => ({ id: p.id, title: p.title, text: p.text })), text: parts.map((p) => p.text).join('\n\n') };
    });
  },
});

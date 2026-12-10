'use strict';
const registry = require('../registry');
const { DATE, isDay, link } = require('../util');

registry.register({
  name: 'get_today', page: 'today', access: 'read',
  description: "A day's plan, its day log and, for today, the standup summary. Each plan row says whether it is done, carried over or unplanned, and why.",
  input: { properties: { date: { type: 'string', pattern: DATE } } },
  async handler(input, api) {
    return api.read((d, WD) => {
      const date = input.date || WD.todayKey();
      if (!isDay(date)) throw new Error('The date must be a real day written YYYY-MM-DD.');
      const plan = d.plan.filter((p) => p.date === date).map((p) => ({
        id: p.id, title: p.title || '', done: !!p.done, carried: !!p.carried, carriedFrom: p.carried ? WD.carriedFrom(d.plan, p) : '',
        unplanned: !!p.unplanned, reason: p.reason || '', task: p.task ? link(api.settings, 'tasks', p.task) : '',
      }));
      return { date, isToday: date === WD.todayKey(), plan, dayLog: (d.dayLogs && d.dayLogs[date]) || '', standup: date === WD.todayKey() ? WD.standup(d) : '' };
    });
  },
});

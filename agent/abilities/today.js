'use strict';
const registry = require('../registry');
const { DATE, isDay, link, clip } = require('../util');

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

// ---- changes ----
const str = (max, extra) => Object.assign({ type: 'string', maxLength: max }, extra);
const noText = (v, what) => { if (!String(v || '').trim()) throw new Error(`${what} cannot be empty.`); return String(v).trim(); };
const dayOrToday = (WD, v) => { const day = v || WD.todayKey(); if (!isDay(day)) throw new Error('The date must be a real day written YYYY-MM-DD.'); return day; };
const findPlan = (d, id) => { const p = d.plan.find((x) => x.id === id); if (!p) throw new Error(`There is no plan item "${id}". Use get_today to see them.`); return p; };

registry.register({
  name: 'plan_add', page: 'today', access: 'write',
  description: "Put a task on a day's plan (today unless a date is given), as the Add to today button does. A task already on that day is not added twice.",
  input: { properties: { task: { type: 'string', pattern: '^TASK-\\d{1,9}$' }, date: { type: 'string', pattern: DATE } }, required: ['task'] },
  async handler(input, api) {
    const out = await api.write((d, WD) => {
      const t = d.tasks.find((x) => x.id === input.task);
      if (!t) throw new Error(`There is no task ${input.task}. Use tasks_list to see them.`);
      const day = dayOrToday(WD, input.date);
      if (d.plan.some((p) => p.task === t.id && p.date === day)) throw new Error(`${t.id} is already on the plan for ${day}.`);
      const p = WD.addPlanItem(d, t, day);
      return { result: { id: p.id, date: day, title: p.title }, summary: `Planned ${t.id} for ${day}`, ids: [p.id] };
    });
    return out.result;
  },
});

registry.register({
  name: 'plan_unplanned_add', page: 'today', access: 'write',
  description: 'Add something that came up and was not planned, with the reason it came up (for example Urgent, Meeting, Helping someone). It is also added to the Tasks list, tagged Unplanned; the result gives its task number.',
  input: { properties: { title: str(200), reason: str(80), date: { type: 'string', pattern: DATE } }, required: ['title'] },
  async handler(input, api) {
    const out = await api.write((d, WD) => {
      const title = noText(input.title, 'The title');
      const p = WD.addUnplanned(d, title, input.reason, dayOrToday(WD, input.date));
      return { result: { id: p.id, date: p.date, title: p.title, reason: p.reason, task: p.task }, summary: `Added unplanned "${clip(title, 60)}" (also in Tasks as ${p.task}, tagged Unplanned)`, ids: [p.id, p.task] };
    });
    return out.result;
  },
});

registry.register({
  name: 'plan_update', page: 'today', access: 'write',
  description: 'Change a plan item: tick or untick it, rename it, or take a task out of its day (moveOut, which needs a reason; the reason goes in the task\'s log). Ticking a task\'s item also marks the task done, as in the app.',
  input: { properties: { id: str(80), done: { type: 'boolean' }, title: str(200), moveOut: { type: 'boolean' }, reason: str(300) }, required: ['id'] },
  async handler(input, api) {
    const out = await api.write((d, WD) => {
      const p = findPlan(d, input.id);
      if (input.moveOut) {
        if (!String(input.reason || '').trim()) throw new Error('A reason is needed to take work out of today. Say why it is not getting done.');
        const t = d.tasks.find((x) => x.id === p.task);
        if (!t) throw new Error('Only a task\'s plan item can be moved out. Use plan_delete for this one.');
        WD.moveOutOfToday(d, t, String(input.reason).trim(), p.date);
        return { result: { id: p.id, movedOut: true }, summary: `Moved ${t.id} out of ${p.date}`, ids: [p.id, t.id] };
      }
      if (input.title !== undefined) p.title = noText(input.title, 'The title');
      if (input.done !== undefined && !!p.done !== input.done) {
        p.done = input.done;
        const t = d.tasks.find((x) => x.id === p.task);
        if (t) { if (p.done && t.status !== 'done') WD.setTaskStatus(d, t, 'done'); else if (!p.done && t.status === 'done') WD.setTaskStatus(d, t, 'in-progress'); }
      }
      return { result: { id: p.id, title: p.title, done: !!p.done }, summary: `Updated plan item "${clip(p.title, 60)}"`, ids: [p.id] };
    });
    return out.result;
  },
});

registry.register({
  name: 'plan_delete', page: 'today', access: 'write',
  description: 'Remove a plan item. It goes to Recently deleted for 30 days and a person can bring it back in Settings.',
  input: { properties: { id: str(80) }, required: ['id'] },
  async handler(input, api) {
    const out = await api.write((d, WD) => {
      const p = findPlan(d, input.id);
      WD.trashItem(d, 'plan', p);
      d.plan = d.plan.filter((x) => x !== p);
      return { result: { id: p.id, deleted: true, keptFor: '30 days' }, summary: `Removed plan item "${clip(p.title, 60)}"`, ids: [p.id] };
    });
    return out.result;
  },
});

registry.register({
  name: 'day_log_set', page: 'today', access: 'write',
  description: "Set the free-text log for a day (today unless a date is given). The text replaces what was there; the restore point made before the first change keeps the old text.",
  input: { properties: { text: str(20000), date: { type: 'string', pattern: DATE } }, required: ['text'] },
  async handler(input, api) {
    const out = await api.write((d, WD) => {
      const day = dayOrToday(WD, input.date);
      if (!d.dayLogs) d.dayLogs = {};
      if (input.text.trim()) d.dayLogs[day] = input.text; else delete d.dayLogs[day];
      return { result: { date: day, length: input.text.length }, summary: `Set the day log for ${day}`, ids: [] };
    });
    return out.result;
  },
});

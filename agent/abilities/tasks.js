'use strict';
const registry = require('../registry');
const { DATE, isDay, link, clip, limitOf } = require('../util');

const STATUSES = ['todo', 'in-progress', 'blocked', 'done'];

const progress = (t) => { const subs = t.subs || []; return { done: subs.filter((s) => s.done).length, total: subs.length }; };
const dueOf = (t) => (t.dateMode === 'range' ? t.end || t.start : t.dateMode === 'single' ? t.date : '') || '';

registry.register({
  name: 'tasks_list', page: 'tasks', access: 'read',
  description: 'List tasks, newest numbers last. Filter by status, by due date, to the overdue ones, or by words in the title or description.',
  input: { properties: { status: { type: 'string', enum: STATUSES }, dueBefore: { type: 'string', pattern: DATE }, overdue: { type: 'boolean' }, search: { type: 'string', maxLength: 200 }, limit: { type: 'integer', minimum: 1, maximum: 200 } } },
  async handler(input, api) {
    if (input.dueBefore !== undefined && !isDay(input.dueBefore)) throw new Error('dueBefore must be a real day written YYYY-MM-DD.');
    return api.read((d, WD) => {
      const words = String(input.search || '').toLowerCase().split(/\s+/).filter(Boolean);
      let rows = d.tasks.filter((t) => {
        if (input.status && t.status !== input.status) return false;
        const dates = WD.taskDates(t);
        if (input.overdue && dates.state !== 'overdue') return false;
        if (input.dueBefore && !(dueOf(t) && dueOf(t) < input.dueBefore)) return false;
        const hay = (t.id + ' ' + t.title + ' ' + (t.desc || '')).toLowerCase();
        return words.every((w) => hay.includes(w));
      });
      const total = rows.length, limit = limitOf(input.limit, 50, 200);
      rows = rows.slice(0, limit).map((t) => {
        const dates = WD.taskDates(t);
        return { id: t.id, title: t.title, status: t.status, statusLabel: WD.STATUS_LABEL[t.status], due: dueOf(t), dates: dates.text, dateState: dates.label, subtasks: progress(t) };
      });
      return { total, shown: rows.length, tasks: rows, message: total ? '' : 'No task matches.' };
    });
  },
});

registry.register({
  name: 'task_get', page: 'tasks', access: 'read',
  description: 'One task in full: description, dates, subtasks with progress, the progress log with its tags, and what is linked to it. Links to a page that is switched off show as hidden.',
  input: { properties: { id: { type: 'string', pattern: '^TASK-\\d{1,9}$' } }, required: ['id'] },
  async handler(input, api) {
    return api.read((d, WD) => {
      const t = d.tasks.find((x) => x.id === input.id);
      if (!t) throw new Error(`There is no task ${input.id}. Use tasks_list to see them.`);
      const dates = WD.taskDates(t), s = api.settings;
      return {
        id: t.id, title: t.title, description: t.desc || '', status: t.status, statusLabel: WD.STATUS_LABEL[t.status], link: t.link || '',
        dates: { text: dates.text, state: dates.label, mode: t.dateMode || 'none', date: t.date || '', start: t.start || '', end: t.end || '' },
        subtasks: (t.subs || []).map((q) => ({ id: q.id, text: q.text, done: !!q.done })), progress: progress(t),
        log: (t.logs || []).map((g) => ({ id: g.id, at: g.at, tag: g.tag || '', text: g.text })),
        notes: link(s, 'notes', d.notes.filter((n) => WD.noteTasks(n).includes(t.id)).map((n) => ({ id: n.id, title: n.title }))),
        doubts: link(s, 'doubts', d.doubts.filter((x) => x.task === t.id).map((x) => ({ id: x.id, question: clip(x.text, 120), status: x.status }))),
        boards: link(s, 'canvas', d.boards.filter((b) => b.task === t.id).map((b) => ({ id: b.id, name: b.name }))),
        today: link(s, 'today', d.plan.filter((p) => p.task === t.id && p.date === WD.todayKey()).map((p) => ({ id: p.id, title: p.title, done: !!p.done }))),
      };
    });
  },
});

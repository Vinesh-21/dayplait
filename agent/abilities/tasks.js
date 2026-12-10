'use strict';
const registry = require('../registry');
const { DATE, isDay, link, clip, limitOf } = require('../util');

const STATUSES = ['todo', 'in-progress', 'blocked', 'done'];

const progress = (t) => { const subs = t.subs || []; return { done: subs.filter((s) => s.done).length, total: subs.length }; };
/* Effort and Impact: the person's own judgement of how much work and how much it matters. Low and High, or none to clear. */
const RATE = { type: 'string', enum: ['low', 'high', 'none'] };
const GROUPS = ['quick-wins', 'major-projects', 'fill-ins', 'thankless-tasks', 'unrated'];
const MEANING = 'Effort High means more than about half a day of work; Impact High means it clearly moves something that matters this week. These are the person\'s judgement and they can change them in the app.';
const ratingOut = (WD, t) => { const g = WD.PRIORITY.find((x) => x.id === WD.priorityGroup(t)); return { effort: WD.rating(t.effort), impact: WD.rating(t.impact), group: g ? g.agent : 'unrated' }; };
function setRatings(WD, t, input) {
  if (input.effort === undefined && input.impact === undefined) return;
  const pick = (v, now) => (v === undefined ? now : v === 'none' ? '' : v);
  WD.setRatings(t, pick(input.effort, t.effort), pick(input.impact, t.impact));
}
const dueOf = (t) => (t.dateMode === 'range' ? t.end || t.start : t.dateMode === 'single' ? t.date : '') || '';

registry.register({
  name: 'tasks_list', page: 'tasks', access: 'read',
  description: 'List tasks, newest numbers last. Filter by status, by due date, to the overdue ones, by words in the title or description, or by priority group: quick-wins (low effort, high impact), major-projects (high, high), fill-ins (low, low), thankless-tasks (high effort, low impact) or unrated (open tasks missing either rating, so you know what to rate). With group set, finished tasks are left out. Each task shows effort, impact and group. Example job: "rate my open tasks and tell me which are Quick Wins" - list group unrated, rate each with task_update, then list quick-wins. ' + MEANING,
  input: { properties: { group: { type: 'string', enum: GROUPS }, status: { type: 'string', enum: STATUSES }, dueBefore: { type: 'string', pattern: DATE }, overdue: { type: 'boolean' }, search: { type: 'string', maxLength: 200 }, limit: { type: 'integer', minimum: 1, maximum: 200 } } },
  async handler(input, api) {
    if (input.dueBefore !== undefined && !isDay(input.dueBefore)) throw new Error('dueBefore must be a real day written YYYY-MM-DD.');
    return api.read((d, WD) => {
      const words = String(input.search || '').toLowerCase().split(/\s+/).filter(Boolean);
      let rows = d.tasks.filter((t) => {
        if (input.status && t.status !== input.status) return false;
        if (input.group) {
          if (t.status === 'done') return false;
          if (ratingOut(WD, t).group !== input.group) return false;
        }
        const dates = WD.taskDates(t);
        if (input.overdue && dates.state !== 'overdue') return false;
        if (input.dueBefore && !(dueOf(t) && dueOf(t) < input.dueBefore)) return false;
        const hay = (t.id + ' ' + t.title + ' ' + (t.desc || '')).toLowerCase();
        return words.every((w) => hay.includes(w));
      });
      const total = rows.length, limit = limitOf(input.limit, 50, 200);
      rows = rows.slice(0, limit).map((t) => {
        const dates = WD.taskDates(t);
        return { id: t.id, title: t.title, status: t.status, statusLabel: WD.STATUS_LABEL[t.status], due: dueOf(t), dates: dates.text, dateState: dates.label, subtasks: progress(t), unplanned: t.unplanned === true, ...ratingOut(WD, t) };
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
        id: t.id, title: t.title, description: t.desc || '', status: t.status, statusLabel: WD.STATUS_LABEL[t.status], link: t.link || '', ...ratingOut(WD, t),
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

// ---- changes ----
const str = (max, extra) => Object.assign({ type: 'string', maxLength: max }, extra);
const TASK = { type: 'string', pattern: '^TASK-\\d{1,9}$' };
const text = (v, what) => { const t = String(v === undefined ? '' : v).trim(); if (!t) throw new Error(`${what} cannot be empty.`); return t; };
const findTask = (d, id) => { const t = d.tasks.find((x) => x.id === id); if (!t) throw new Error(`There is no task ${id}. Use tasks_list to see them.`); return t; };
const DATES = { dateMode: { type: 'string', enum: ['none', 'single', 'range'] }, date: { type: 'string', pattern: DATE }, start: { type: 'string', pattern: DATE }, end: { type: 'string', pattern: DATE } };

function setDates(t, input) {
  const mode = input.dateMode || (input.date ? 'single' : input.start || input.end ? 'range' : undefined);
  if (!mode) return;
  for (const k of ['date', 'start', 'end']) if (input[k] !== undefined && !isDay(input[k])) throw new Error(`${k} must be a real day written YYYY-MM-DD.`);
  if (mode === 'none') { t.dateMode = 'none'; delete t.date; delete t.start; delete t.end; return; }
  if (mode === 'single') { if (!input.date) throw new Error('A date is needed for a single date.'); t.dateMode = 'single'; t.date = input.date; delete t.start; delete t.end; return; }
  if (!input.start || !input.end) throw new Error('A start and an end are needed for a range.');
  if (input.end < input.start) throw new Error('The end of a range cannot be before its start.');
  t.dateMode = 'range'; t.start = input.start; t.end = input.end; delete t.date;
}

registry.register({
  name: 'task_create', page: 'tasks', access: 'write',
  description: 'Create a task. It gets the next number (TASK-n) and starts as To do. A due date, or a start and end, can be given. effort and impact can be low or high (none leaves them unset). ' + MEANING,
  input: { properties: Object.assign({ title: str(200), description: str(5000), link: str(500), effort: RATE, impact: RATE }, DATES), required: ['title'] },
  async handler(input, api) {
    const out = await api.write((d, WD) => {
      const t = WD.addTask(d, text(input.title, 'The title'));
      if (input.description) t.desc = input.description;
      if (input.link) t.link = input.link;
      setDates(t, input);
      setRatings(WD, t, input);
      return { result: { id: t.id, title: t.title, status: t.status, ...ratingOut(WD, t) }, summary: `Created ${t.id} "${clip(t.title, 60)}"`, ids: [t.id] };
    });
    return out.result;
  },
});

registry.register({
  name: 'task_update', page: 'tasks', access: 'write',
  description: "Change a task's title, description, link, dates, effort or impact. effort and impact can be low, high, or none to clear; one left out stays as it is. Use task_set_status to change its status. " + MEANING,
  input: { properties: Object.assign({ id: TASK, title: str(200), description: str(5000), link: str(500), effort: RATE, impact: RATE }, DATES), required: ['id'] },
  async handler(input, api) {
    const out = await api.write((d, WD) => {
      const t = findTask(d, input.id);
      if (input.title !== undefined) t.title = text(input.title, 'The title');
      if (input.description !== undefined) t.desc = input.description;
      if (input.link !== undefined) t.link = input.link;
      setDates(t, input);
      setRatings(WD, t, input);
      return { result: { id: t.id, title: t.title, ...ratingOut(WD, t) }, summary: `Updated ${t.id}`, ids: [t.id] };
    });
    return out.result;
  },
});

registry.register({
  name: 'task_set_status', page: 'tasks', access: 'write',
  description: 'Change a task\'s status. Blocked needs a reason, which is written to the progress log as the app does. Each change adds one tagged log entry (Started, Blocked, Unblocked, Done, Reopened) and updates today\'s plan.',
  input: { properties: { id: TASK, status: { type: 'string', enum: STATUSES }, reason: str(500) }, required: ['id', 'status'] },
  async handler(input, api) {
    const out = await api.write((d, WD) => {
      const t = findTask(d, input.id);
      if (input.status === 'blocked' && t.status !== 'blocked' && !String(input.reason || '').trim()) throw new Error('A reason is needed to mark a task blocked. Say what is in the way.');
      WD.setTaskStatus(d, t, input.status, String(input.reason || '').trim());
      return { result: { id: t.id, status: t.status, statusLabel: WD.STATUS_LABEL[t.status] }, summary: `${t.id} is now ${WD.STATUS_LABEL[t.status]}`, ids: [t.id] };
    });
    return out.result;
  },
});

registry.register({
  name: 'task_log_add', page: 'tasks', access: 'write',
  description: "Add an entry to a task's progress log, newest first.",
  input: { properties: { id: TASK, text: str(2000) }, required: ['id', 'text'] },
  async handler(input, api) {
    const out = await api.write((d, WD) => {
      const t = findTask(d, input.id);
      const g = WD.logStatus(t, text(input.text, 'The entry'), '');
      return { result: { id: t.id, logId: g.id }, summary: `Logged progress on ${t.id}`, ids: [t.id] };
    });
    return out.result;
  },
});

registry.register({
  name: 'subtask_add', page: 'tasks', access: 'write',
  description: 'Add a subtask to a task.',
  input: { properties: { task: TASK, text: str(300) }, required: ['task', 'text'] },
  async handler(input, api) {
    const out = await api.write((d, WD) => {
      const t = findTask(d, input.task);
      const q = WD.addSubtask(t, text(input.text, 'The subtask'));
      return { result: { task: t.id, subtaskId: q.id }, summary: `Added a subtask to ${t.id}`, ids: [t.id] };
    });
    return out.result;
  },
});

registry.register({
  name: 'subtask_update', page: 'tasks', access: 'write',
  description: 'Tick, untick or rename a subtask, or remove it (remove: true).',
  input: { properties: { task: TASK, subtask: str(80), done: { type: 'boolean' }, text: str(300), remove: { type: 'boolean' } }, required: ['task', 'subtask'] },
  async handler(input, api) {
    const out = await api.write((d) => {
      const t = findTask(d, input.task), q = (t.subs || []).find((x) => x.id === input.subtask);
      if (!q) throw new Error(`${t.id} has no subtask "${input.subtask}". Use task_get to see its subtasks.`);
      if (input.remove) t.subs = t.subs.filter((x) => x !== q);
      else { if (input.done !== undefined) q.done = input.done; if (input.text !== undefined) q.text = text(input.text, 'The subtask'); }
      return { result: { task: t.id, subtask: q.id, removed: !!input.remove, done: !!q.done }, summary: `Updated a subtask of ${t.id}`, ids: [t.id] };
    });
    return out.result;
  },
});

registry.register({
  name: 'task_delete', page: 'tasks', access: 'write',
  description: 'Delete a task. It goes to Recently deleted for 30 days with what it was linked to, and a person can bring it back in Settings. Its notes, doubts and boards stay and are unlinked.',
  input: { properties: { id: TASK }, required: ['id'] },
  async handler(input, api) {
    const out = await api.write((d, WD) => {
      const t = findTask(d, input.id);
      const refs = WD.taskRefs(d, t.id);
      WD.trashItem(d, 'task', t, refs);
      WD.removeTask(d, t.id);
      return { result: { id: t.id, deleted: true, keptFor: '30 days', unlinked: { notes: refs.notes.length, doubts: refs.doubts.length, boards: refs.boards.length } }, summary: `Deleted ${t.id} "${clip(t.title, 60)}"`, ids: [t.id] };
    });
    return out.result;
  },
});

'use strict';
const registry = require('../registry');
const { link, clip } = require('../util');

const row = (WD, api, x) => ({
  id: x.id, question: x.text, task: x.task ? link(api.settings, 'tasks', x.task) : '', askedTo: x.askedTo, askedAt: x.askedAt,
  waiting: WD.ageLabel(WD.lastAsk(x)), stale: WD.doubtStale(x), learning: !!x.learning, nudgedAt: x.nudgedAt || '', status: x.status,
  answer: x.answer || '',
});

registry.register({
  name: 'doubts_list', page: 'doubts', access: 'read',
  description: 'Open doubts (questions waiting on someone), grouped by person, task or age as the Doubts page does, with how long each has waited. Give `search` to look through questions and answers, answered ones included.',
  input: { properties: { groupBy: { type: 'string', enum: ['person', 'task', 'age'] }, stale: { type: 'boolean' }, person: { type: 'string', maxLength: 80 }, search: { type: 'string', maxLength: 200 } } },
  async handler(input, api) {
    return api.read((d, WD) => {
      const by = input.groupBy || 'person', words = String(input.search || '').toLowerCase().split(/\s+/).filter(Boolean);
      const who = String(input.person || '').toLowerCase();
      const view = d.doubts.filter((x) => {
        if (!words.length && x.status !== 'open') return false;
        if (input.stale && !WD.doubtStale(x)) return false;
        if (who && !x.askedTo.some((p) => p.toLowerCase() === who)) return false;
        const hay = (x.text + ' ' + (x.answer || '')).toLowerCase();
        return words.every((w) => hay.includes(w));
      });
      const map = new Map(), put = (key, name, x) => { if (!map.has(key)) map.set(key, { name, items: [] }); map.get(key).items.push(row(WD, api, x)); };
      view.forEach((x) => {
        if (by === 'task') put(x.task || '~none', x.task ? (d.tasks.find((q) => q.id === x.task) ? x.task + ' ' + d.tasks.find((q) => q.id === x.task).title : x.task) : 'No task', x);
        else if (by === 'age') put(String(WD.doubtBucket(x)[0]), WD.doubtBucket(x)[1], x);
        else if (x.askedTo.length) x.askedTo.filter((p) => !who || p.toLowerCase() === who).forEach((p) => put('~' + p.toLowerCase(), p, x));
        else put('~~none', 'Not asked yet', x);
      });
      let groups = [...map.entries()];
      if (by === 'age') groups.sort((a, b) => +b[0] - +a[0]);
      groups = groups.map(([, g]) => ({ name: g.name, count: g.items.length, doubts: g.items }));
      return { groupBy: by, total: view.length, groups, message: view.length ? '' : 'No doubts match.' };
    });
  },
});

registry.register({
  name: 'doubt_nudge_draft', page: 'doubts', access: 'read',
  description: 'The ready-made nudge message for one open doubt, or for everything waiting on one person. Nothing is sent and nothing is marked as nudged.',
  input: { properties: { id: { type: 'string', maxLength: 80 }, person: { type: 'string', maxLength: 80 } } },
  async handler(input, api) {
    if (!input.id === !input.person) throw new Error('Give either the doubt "id" or the "person", not both and not neither.');
    return api.read((d, WD) => {
      if (input.id) {
        const x = d.doubts.find((q) => q.id === input.id);
        if (!x) throw new Error(`There is no doubt with the id "${input.id}". Use doubts_list to see them.`);
        if (x.status !== 'open' || !x.askedTo.length) throw new Error('Only an open doubt that was asked of someone can be nudged.');
        return { id: x.id, to: x.askedTo, message: WD.nudgeText(x) };
      }
      const who = input.person.toLowerCase();
      const mine = d.doubts.filter((x) => x.status === 'open' && x.askedTo.some((p) => p.toLowerCase() === who));
      if (!mine.length) throw new Error(`Nothing is waiting on ${input.person}.`);
      const name = mine[0].askedTo.find((p) => p.toLowerCase() === who);
      if (mine.length === 1) return { id: mine[0].id, to: [name], message: WD.nudgeText(mine[0]) };
      const lines = mine.map((x, i) => `${i + 1}. ${clip(x.text, 160)}${x.task ? ' (' + x.task + ')' : ''}, asked ${WD.ageLabel(x.askedAt)}`);
      return { ids: mine.map((x) => x.id), to: [name], message: `Hi ${name}, a quick nudge on these:\n${lines.join('\n')}\nCould you take a look when you get a minute? Thanks!` };
    });
  },
});

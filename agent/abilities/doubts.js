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

// ---- changes ----
const str = (max, extra) => Object.assign({ type: 'string', maxLength: max }, extra);
const findDoubt = (d, id) => { const x = d.doubts.find((q) => q.id === id); if (!x) throw new Error(`There is no doubt "${id}". Use doubts_list to see them.`); return x; };

registry.register({
  name: 'doubt_add', page: 'doubts', access: 'write',
  description: 'Add a doubt (a question), optionally linked to a task and asked of one or more people. Not asked of anyone means it is only noted.',
  input: { properties: { text: str(1000), task: { type: 'string', pattern: '^TASK-\\d{1,9}$' }, askedTo: { type: 'array', maxItems: 20, items: { type: 'string', maxLength: 80 } }, learning: { type: 'boolean' } }, required: ['text'] },
  async handler(input, api) {
    const out = await api.write((d, WD) => {
      if (!input.text.trim()) throw new Error('The question cannot be empty.');
      if (input.task && !d.tasks.some((t) => t.id === input.task)) throw new Error(`There is no task ${input.task}. Use tasks_list to see them.`);
      const x = WD.addDoubt(d, input.text.trim(), input.task || '', input.learning, WD.people(input.askedTo || []));
      return { result: { id: x.id, askedTo: x.askedTo, task: x.task }, summary: `Added a doubt "${clip(x.text, 60)}"`, ids: [x.id] };
    });
    return out.result;
  },
});

registry.register({
  name: 'doubt_answer', page: 'doubts', access: 'write',
  description: 'Record the answer to a doubt and mark it answered. keep can also save the answer as a note (note) or as an entry in its task\'s log (log), through the same functions the app uses.',
  input: { properties: { id: str(80), answer: str(5000), keep: { type: 'string', enum: ['none', 'note', 'log'] } }, required: ['id', 'answer'] },
  async handler(input, api) {
    const out = await api.write((d, WD) => {
      const x = findDoubt(d, input.id);
      if (!input.answer.trim()) throw new Error('The answer cannot be empty.');
      WD.answerDoubt(x, input.answer);
      let kept = '';
      if (input.keep === 'note') kept = WD.keepAnswerAsNote(d, x).id;
      else if (input.keep === 'log') { if (!WD.keepAnswerInLog(d, x)) throw new Error('This doubt has no task, so there is no log to keep the answer in. Use keep "note" instead.'); kept = x.task; }
      return { result: { id: x.id, status: x.status, kept }, summary: `Answered a doubt "${clip(x.text, 60)}"`, ids: [x.id] };
    });
    return out.result;
  },
});

registry.register({
  name: 'doubt_mark_nudged', page: 'doubts', access: 'write',
  description: 'Record that a person was just reminded about an open doubt. The agent does not send the reminder; doubt_nudge_draft only writes the words.',
  input: { properties: { id: str(80) }, required: ['id'] },
  async handler(input, api) {
    const out = await api.write((d, WD) => {
      const x = findDoubt(d, input.id);
      if (x.status !== 'open') throw new Error('Only an open doubt can be nudged.');
      WD.markNudged(x);
      return { result: { id: x.id, nudgedAt: x.nudgedAt }, summary: `Marked a doubt as nudged`, ids: [x.id] };
    });
    return out.result;
  },
});

registry.register({
  name: 'doubt_delete', page: 'doubts', access: 'write',
  description: 'Delete a doubt. It goes to Recently deleted for 30 days and a person can bring it back in Settings.',
  input: { properties: { id: str(80) }, required: ['id'] },
  async handler(input, api) {
    const out = await api.write((d, WD) => {
      const x = findDoubt(d, input.id);
      WD.trashItem(d, 'doubt', x);
      d.doubts = d.doubts.filter((q) => q !== x);
      return { result: { id: x.id, deleted: true, keptFor: '30 days' }, summary: `Deleted a doubt "${clip(x.text, 60)}"`, ids: [x.id] };
    });
    return out.result;
  },
});

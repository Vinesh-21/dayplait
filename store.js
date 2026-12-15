(function () {
  var KEY = 'dayplait-store-v1';
  var mem = null;
  var subs = [];

  /* move anything saved under the app's previous name to the current keys */
  try {
    ['store-v1', 'libs-v1'].forEach(function (k) {
      var ls = window.localStorage, old = ls.getItem('workday-' + k);
      if (old === null || ls.getItem('dayplait-' + k) !== null) return;
      ls.setItem('dayplait-' + k, old);
      ls.removeItem('workday-' + k);
    });
  } catch (e) {}

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayKey(date) { var d = date || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function todayKey() { return dayKey(new Date()); }
  function keyToDate(key) { var p = key.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(key, n) { var d = keyToDate(key); d.setDate(d.getDate() + n); return dayKey(d); }
  function fmtDay(key) { try { return keyToDate(key).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); } catch (e) { return key; } }
  function fmtLong(key) { try { return keyToDate(key).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }); } catch (e) { return key; } }
  function fmtDateTime(iso) { try { return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  /* whole calendar days since then: anything from yesterday evening is 1 */
  function ageDays(iso) { var t = new Date(iso); if (isNaN(t.getTime())) return 0; return Math.round((keyToDate(todayKey()) - keyToDate(dayKey(t))) / 86400000); }
  function ageLabel(iso) { var n = ageDays(iso); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago'; }
  /* the tasks a note is linked to: `tasks` is the list, and `task` stays as its first, so older copies of the app still read it */
  function noteTasks(n) {
    var out = [];
    [n && n.task].concat(n && Array.isArray(n.tasks) ? n.tasks : []).forEach(function (k) { k = typeof k === 'string' ? k.trim() : ''; if (k && out.indexOf(k) < 0) out.push(k); });
    return out;
  }
  function uid(p) { return p + Math.random().toString(36).slice(2, 8); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function weekStart(key) { var d = keyToDate(key); var wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return dayKey(d); }

  function newRev() { return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }

  /* A new install starts empty: no sample tasks, notes or boards. */
  function makeSeed() {
    return { v: 2, dark: null, dayLogs: {}, reviewSample: true, sampleRemoved: true, tasks: [], plan: [], doubts: [], notes: [], templates: [], boards: [], collections: [], boardCollections: [], collSplit: 1, urgentBackfill: 1 };
  }

  /* One-time removal of the sample data older versions created. An item is removed only if its id AND text still match the sample, so anything you added or edited stays. */
  var SAMPLE = {
    tasks: { 'TASK-118': 'Review PR for payment webhook', 'TASK-119': 'Update API docs for retry config', 'TASK-123': 'Fix Kafka consumer retry', 'TASK-124': 'Write migration notes for orders table', 'TASK-125': 'Compare vector index options' },
    plan: { p1: 'Review PR for payment webhook', p2: 'Fix Kafka consumer retry', p3: 'Write migration notes for orders table', p4: 'Update API docs for retry config', p5: 'Help Priya with staging deploy' },
    doubts: { d1: 'Why does the consumer retry twice here?', d2: 'Is the dead letter topic shared across services?', d3: 'Should the orders migration run before or after the freeze?', d4: 'Which environment has the poison message sample?', d5: 'When should I use a vector index instead of a keyword search?' },
    notes: { n1: 'Kafka consumer groups and rebalancing', n2: 'Retry and backoff settings', n3: 'Orders table: why the index was dropped', n4: 'Staging deploy checklist', n5: 'Payments domain glossary' },
    review: ['Review PR for auth change', 'Fix flaky consumer test', 'Write retry notes', 'Production alert triage', 'Design review prep', 'Update dashboards', 'Help Meera with local setup', 'Sprint planning', 'Investigate slow query', 'Orders migration draft', 'Incident call', 'Hotfix for webhook timeout', 'Kafka config research', 'PR review']
  };
  function cleanSample(d) {
    if (d.sampleRemoved) return;
    d.sampleRemoved = true;
    var gone = {};
    d.tasks = d.tasks.filter(function (x) { var hit = SAMPLE.tasks[x.id] === x.title; if (hit) gone[x.id] = 1; return !hit; });
    d.plan = d.plan.filter(function (p) { return !(SAMPLE.plan[p.id] === p.title || (!p.task && SAMPLE.review.indexOf(p.title) >= 0)) && !(p.task && gone[p.task] && p.title && SAMPLE.tasks[p.task] === p.title); });
    d.doubts = d.doubts.filter(function (x) { return SAMPLE.doubts[x.id] !== x.text; });
    d.notes = d.notes.filter(function (n) { return SAMPLE.notes[n.id] !== n.title; });
    d.boards = d.boards.filter(function (b) { return !(b.id === 'b1' && b.name === 'Kafka retry flow'); });
    /* anything of yours that pointed at a removed sample task is unlinked */
    d.doubts.forEach(function (x) { if (x.task && gone[x.task]) x.task = ''; });
    d.notes.forEach(function (n) { if (n.task && gone[n.task]) n.task = ''; if (n.tasks) n.tasks = n.tasks.filter(function (k) { return !gone[k]; }); });
    d.boards.forEach(function (b) { if (b.task && gone[b.task]) b.task = ''; });
    d.plan.forEach(function (p) { if (p.task && gone[p.task]) p.task = ''; });
    d.reviewSample = true;
  }

  /* ---------- repairing data (imports, hand edits, older versions) ---------- */
  var LISTS = ['tasks', 'plan', 'doubts', 'notes', 'boards', 'templates', 'collections', 'boardCollections'];
  var STATUSES = ['todo', 'in-progress', 'blocked', 'done'];
  /* Effort and Impact: the word low or high, any letter case and spaces; anything else is no rating */
  function rating(v) { if (typeof v !== 'string') return ''; v = v.trim().toLowerCase(); return v === 'low' || v === 'high' ? v : ''; }
  /* the action priority groups, in the order they are listed; the group of a task comes only from its two ratings */
  var PRIORITY = [
    { id: 'quick', label: 'Quick Wins', effort: 'low', impact: 'high', agent: 'quick-wins', pill: '#b8d8f8', tint: '#e4f1fd', tintDark: '#1e2a36' },
    { id: 'major', label: 'Major Projects', effort: 'high', impact: 'high', agent: 'major-projects', pill: '#b8ecc8', tint: '#e4f8ea', tintDark: '#1d2d24' },
    { id: 'fill', label: 'Fill Ins', effort: 'low', impact: 'low', agent: 'fill-ins', pill: '#f5eca0', tint: '#fbf7d0', tintDark: '#2e2c1a' },
    { id: 'thankless', label: 'Thankless Tasks', effort: 'high', impact: 'low', agent: 'thankless-tasks', pill: '#f8c0d4', tint: '#fce4ee', tintDark: '#33222a' }
  ];
  /* 'quick', 'major', 'fill', 'thankless', or '' when either rating is missing */
  function priorityGroup(t) {
    var e = rating(t && t.effort), i = rating(t && t.impact);
    if (!e || !i) return '';
    for (var k = 0; k < PRIORITY.length; k++) if (PRIORITY[k].effort === e && PRIORITY[k].impact === i) return PRIORITY[k].id;
    return '';
  }
  /* sets both ratings (anything that is not low or high clears it); true when something changed */
  function setRatings(t, effort, impact) {
    var changed = false;
    [['effort', effort], ['impact', impact]].forEach(function (p) {
      var v = rating(p[1]);
      if (v) { if (t[p[0]] !== v) { t[p[0]] = v; changed = true; } }
      else if (t[p[0]] !== undefined) { delete t[p[0]]; changed = true; }
    });
    return changed;
  }
  /* how many of these tasks are in each group; none = no group */
  function groupCounts(tasks) {
    var c = { quick: 0, major: 0, fill: 0, thankless: 0, none: 0 };
    (tasks || []).forEach(function (t) { c[priorityGroup(t) || 'none']++; });
    return c;
  }
  /* tasks that are Done now and whose newest Done entry in their own log falls in the week starting on weekStartKey, by group */
  function doneInWeek(d, weekStartKey) {
    var last = addDays(weekStartKey, 6), out = [];
    (d.tasks || []).forEach(function (t) {
      if (t.status !== 'done') return;
      var g = (t.logs || []).filter(function (l) { return l && l.tag === 'Done'; })[0];
      if (!g) return;
      var day = dayKey(new Date(g.at));
      if (day >= weekStartKey && day <= last) out.push(t);
    });
    return groupCounts(out);
  }
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function str(v) { return typeof v === 'string' ? v : typeof v === 'number' && isFinite(v) ? String(v) : ''; }
  function objs(v) { return Array.isArray(v) ? v.filter(isObj) : []; }
  function strs(v) { return Array.isArray(v) ? v.map(str).filter(function (x) { return x.trim(); }) : []; }
  function when(v, fallback) { return typeof v === 'string' && !isNaN(Date.parse(v)) ? v : fallback; }
  function isDay(v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v); }
  /* names as typed ("Ravi, Priya") or as a list: trimmed, each person once */
  function people(v) {
    var seen = {};
    return (Array.isArray(v) ? v.map(str) : str(v).split(',')).map(function (x) { return x.trim(); }).filter(function (x) {
      var k = '~' + x.toLowerCase(); if (!x || seen[k]) return false; seen[k] = 1; return true;
    });
  }
  /* every item gets a text id that no other item in its list has */
  function uniqueIds(list, make) {
    var seen = {};
    list.forEach(function (x) { x.id = str(x.id); if (!x.id || seen['~' + x.id]) x.id = make(); seen['~' + x.id] = 1; });
  }
  function taskNumber(id) { var m = /^TASK-(\d{1,9})$/.exec(id); return m ? +m[1] : 0; }
  function maxTaskNumber(d) { var m = d.tasks.reduce(function (m, x) { return Math.max(m, taskNumber(x.id)); }, Math.max(100, +d.taskSeq || 0)); objs(d.archive).forEach(function (a) { if (a.kind === 'task' && isObj(a.item)) m = Math.max(m, taskNumber(a.item.id)); }); return m; }

  /* true for something that is recognisably Dayplait data */
  function isBackup(o) {
    return isObj(o) && Array.isArray(o.tasks) && Array.isArray(o.notes) && LISTS.every(function (k) { return o[k] === undefined || Array.isArray(o[k]); });
  }

  function repair(d) {
    var now = new Date().toISOString(), tk = todayKey();
    if (d.noteEditor !== 1) delete d.noteEditor;
    if (!isObj(d.dayLogs)) d.dayLogs = {};
    Object.keys(d.dayLogs).forEach(function (k) { d.dayLogs[k] = str(d.dayLogs[k]); });
    /* numbers mentioned anywhere (a deleted task's number must not be handed out again) */
    if (!d.taskSeq) { var re = /TASK-(\d{1,6})\b/g, all = JSON.stringify(d), m, seq = 100; while ((m = re.exec(all)) !== null) seq = Math.max(seq, +m[1]); d.taskSeq = seq; }
    var seenTask = {};
    d.tasks.forEach(function (x) {
      x.id = str(x.id);
      if (!taskNumber(x.id) || seenTask[x.id]) { d.taskSeq = maxTaskNumber(d) + 1; x.id = 'TASK-' + d.taskSeq; }
      seenTask[x.id] = 1;
      x.title = str(x.title); x.desc = str(x.desc); x.link = str(x.link);
      if (x.unplanned !== undefined) x.unplanned = x.unplanned === true;
      if (x.reason !== undefined) x.reason = str(x.reason);
      ['effort', 'impact'].forEach(function (k) { if (x[k] !== undefined) { var v = rating(x[k]); if (v) x[k] = v; else delete x[k]; } });
      if (STATUSES.indexOf(x.status) < 0) x.status = 'todo';
      x.createdAt = when(x.createdAt, now);
      if (x.dateMode !== 'single' && x.dateMode !== 'range') x.dateMode = 'none';
      ['date', 'start', 'end'].forEach(function (k) { if (x[k] !== undefined && !isDay(x[k])) x[k] = ''; });
      x.logs = objs(x.logs);
      x.subs = objs(x.subs);
      x.subs.forEach(function (q) { q.text = str(q.text); q.done = !!q.done; });
      uniqueIds(x.subs, function () { return uid('s'); });
      x.logs.forEach(function (g) { g.text = str(g.text); g.at = when(g.at, now); if (g.tag !== undefined) g.tag = str(g.tag); });
      uniqueIds(x.logs, function () { return uid('l'); });
    });
    d.taskSeq = maxTaskNumber(d);
    d.plan = d.plan.filter(function (p) { return str(p.title) || str(p.task); });
    d.plan.forEach(function (p) { p.title = str(p.title) || str(p.task); p.task = str(p.task); p.done = !!p.done; if (!isDay(p.date)) p.date = tk; if (p.reason !== undefined) p.reason = str(p.reason); });
    d.doubts.forEach(function (x) { x.text = str(x.text); x.task = str(x.task); x.answer = str(x.answer); x.askedTo = people(x.askedTo); x.askedAt = when(x.askedAt, now); if (x.status !== 'answered') x.status = 'open';
      ['nudgedAt', 'answeredAt'].forEach(function (k) { if (x[k] !== undefined && when(x[k], '') === '') delete x[k]; });
      x.keptNote = str(x.keptNote); x.keptLog = str(x.keptLog); });
    d.notes.forEach(function (n) { n.title = str(n.title); n.body = str(n.body); n.task = str(n.task); n.tasks = noteTasks(n); n.task = n.tasks[0] || ''; n.tags = strs(n.tags); n.createdAt = when(n.createdAt, now); n.updatedAt = when(n.updatedAt, n.createdAt); });
    d.boards.concat(d.templates).forEach(function (b) {
      b.name = str(b.name); b.els = objs(b.els);
      b.links = Array.isArray(b.links) ? b.links.filter(function (l) { return Array.isArray(l) && l.length >= 2; }) : [];
    });
    d.collections.forEach(function (c) { c.name = str(c.name); });
    d.boardCollections.forEach(function (c) { c.name = str(c.name); });
    uniqueIds(d.plan, function () { return uid('p'); });
    uniqueIds(d.doubts, function () { return uid('d'); });
    uniqueIds(d.notes, function () { return uid('n'); });
    uniqueIds(d.boards, function () { return uid('b'); });
    uniqueIds(d.templates, function () { return uid('t'); });
  }

  /* Unfinished work from earlier days is copied to today. The original stays on its own day (marked
     carriedOn), so past days keep showing what was and was not done. Safe to run repeatedly. */
  function carryOver(d, tk) {
    var planned = {}, ids = {}, add = [];
    d.plan.forEach(function (p) { ids[p.id] = 1; if (p.date === tk && p.task) planned[p.task] = 1; });
    d.plan.forEach(function (p) {
      if (p.done || p.carriedOn || p.date >= tk) return;
      p.carriedOn = tk;
      var id = String(p.id).split('~')[0] + '~' + tk;
      if (ids[id] || (p.task && planned[p.task])) return;
      ids[id] = 1; if (p.task) planned[p.task] = 1;
      add.push({ id: id, title: p.title, task: p.task, done: false, date: tk, carried: true });
    });
    if (add.length) d.plan = d.plan.concat(add);
  }

  /* ---------- sub pages ----------
     A note's place in the tree is its `parent` plus the page rows in the parent's body: a line that is
     exactly ::page[<noteId>]. Bad values are emptied and a child with no row gets one at the end of its
     parent's body; nothing else is changed. The same rules are in note-editor/tree.mjs (reconcile), and
     tests/data.test.js checks that the two agree. Safe to run again. */
  var PAGE_ROW = /^::page\[([A-Za-z0-9_-]+)\]$/;
  function pageRows(body) {
    var ids = [], fence = '', lines = String(body || '').split('\n');
    for (var i = 0; i < lines.length; i++) {
      var t = lines[i].replace(/\r$/, ''), m;
      if (fence) { if (fence === '```' ? /^```/.test(t) : t === fence) fence = ''; continue; }
      if (/^```/.test(t)) { fence = '```'; continue; }
      if ((m = /^(~{3,})[A-Za-z0-9{]/.exec(t))) { fence = m[1]; continue; }
      if ((m = PAGE_ROW.exec(t)) && ids.indexOf(m[1]) < 0) ids.push(m[1]);
    }
    return ids;
  }
  function repairTree(notes) {
    var byId = {};
    notes.forEach(function (n) { byId[n.id] = n; });
    notes.forEach(function (n) { if (typeof n.parent !== 'string' || n.parent === n.id || !byId[n.parent]) n.parent = ''; });
    notes.forEach(function (n) {
      var seen = {}, p = n.parent;
      seen[n.id] = 1;
      while (p) { if (seen[p]) { n.parent = ''; break; } seen[p] = 1; p = byId[p].parent; }
    });
    notes.forEach(function (n) {
      var parent = n.parent && byId[n.parent];
      if (!parent || pageRows(parent.body).indexOf(n.id) >= 0) return;
      var text = String(parent.body || ''), eol = /\r\n/.test(text) ? '\r\n' : '\n';
      parent.body = (text.trim() ? text + (/\n$/.test(text) ? '' : eol) : '') + '::page[' + n.id + ']' + eol;
    });
  }

  /* ---------- recently deleted: what an agent removed, kept 30 days ---------- */
  var TRASH_KINDS = { task: 'tasks', plan: 'plan', doubt: 'doubts', board: 'boards' };
  var TRASH_DAYS = 30;
  function cleanTrash(d) {
    var seen = {};
    d.trash = objs(d.trash).filter(function (t) {
      t.id = str(t.id);
      if (!t.id || seen[t.id] || !TRASH_KINDS[t.kind] || !isObj(t.item) || typeof t.deletedAt !== 'string' || isNaN(Date.parse(t.deletedAt))) return false;
      seen[t.id] = 1; t.by = 'agent'; if (!isObj(t.refs)) t.refs = {};
      return true;
    });
  }
  /* what a task is linked to, so taking it back can link it again */
  function taskRefs(d, id) {
    var refs = { doubts: [], notes: [], boards: [], plan: [] };
    d.doubts.forEach(function (x) { if (x.task === id) refs.doubts.push(x.id); });
    d.boards.forEach(function (x) { if (x.task === id) refs.boards.push(x.id); });
    d.notes.forEach(function (n) { if (n.task === id || (n.tasks || []).indexOf(id) >= 0) refs.notes.push(n.id); });
    refs.plan = d.plan.filter(function (p) { return p.task === id && p.date >= todayKey() && !p.done; }).map(clone);
    return refs;
  }
  function trashItem(d, kind, item, refs) {
    if (!TRASH_KINDS[kind]) throw new Error('Only a task, plan item, doubt or board can be put in Recently deleted.');
    cleanTrash(d);
    var t = { id: uid('t'), kind: kind, item: clone(item), refs: isObj(refs) ? clone(refs) : {}, deletedAt: new Date().toISOString(), by: 'agent' };
    d.trash.push(t);
    return t;
  }
  /* put an item back; returns what the person should be told ('' if nothing), or null if it is not there */
  function restoreItem(d, id) {
    cleanTrash(d);
    var at = -1; d.trash.forEach(function (t, i) { if (t.id === id) at = i; });
    if (at < 0) return null;
    var t = d.trash[at], item = clone(t.item), list = d[TRASH_KINDS[t.kind]], told = [];
    var nameKey = t.kind === 'task' ? 'title' : t.kind === 'board' ? 'name' : '';
    if (list.some(function (x) { return x.id === item.id; })) {
      item.id = t.kind === 'task' ? 'TASK-' + nextTaskNumber(d) : uid(t.kind === 'board' ? 'b' : t.kind === 'plan' ? 'p' : 'q');
      told.push('its number or id was taken, so it has a new one (' + item.id + ')');
    }
    if (nameKey && list.some(function (x) { return x[nameKey] === item[nameKey]; })) { item[nameKey] = item[nameKey] + ' (restored)'; told.push('its name was taken, so " (restored)" was added'); }
    if (t.kind === 'board' && item.collection && !d.boardCollections.some(function (c) { return c.id === item.collection; })) item.collection = '';
    list.push(item);
    if (t.kind === 'task') {
      var r = t.refs || {};
      (r.doubts || []).forEach(function (x) { d.doubts.forEach(function (q) { if (q.id === x && !q.task) q.task = item.id; }); });
      (r.boards || []).forEach(function (x) { d.boards.forEach(function (q) { if (q.id === x && !q.task) q.task = item.id; }); });
      (r.notes || []).forEach(function (x) { d.notes.forEach(function (n) { if (n.id === x) { n.tasks = (n.tasks || []).filter(function (k) { return k !== item.id; }).concat(item.id); n.task = n.tasks[0] || ''; } }); });
      objs(r.plan).forEach(function (p) { p = clone(p); p.task = item.id; if (!d.plan.some(function (x) { return x.id === p.id; })) d.plan.push(p); });
    }
    d.trash.splice(at, 1);
    return told.length ? 'Restored. ' + told.join('; ') + '.' : '';
  }
  function nextTaskNumber(d) { d.taskSeq = maxTaskNumber(d) + 1; return d.taskSeq; }
  /* forget what has been there longer than 30 days; says how many went */
  function purgeTrash(d, now) {
    cleanTrash(d);
    var limit = (now === undefined ? Date.now() : now) - TRASH_DAYS * 86400000, before = d.trash.length;
    d.trash = d.trash.filter(function (t) { return Date.parse(t.deletedAt) >= limit; });
    return before - d.trash.length;
  }
  /* ---------- Archive: items taken out of view but kept (specs/009-archive) ----------
     An archived item is moved, whole, into d.archive, so no page has to learn to skip it. Restore puts it back. */
  var ARCHIVE_KINDS = { task: 'tasks', plan: 'plan', doubt: 'doubts', note: 'notes', board: 'boards', noteCollection: 'collections', boardCollection: 'boardCollections' };
  var ARCHIVE_GROUPS = [['task', 'Tasks'], ['plan', 'Plan entries'], ['doubt', 'Doubts'], ['note', 'Notes'], ['noteCollection', 'Note collections'], ['board', 'Boards'], ['boardCollection', 'Board collections'], ['reminder', 'Reminders']];
  function cleanArchive(d) {
    var seen = {};
    d.archive = objs(d.archive).filter(function (a) {
      a.id = str(a.id);
      var known = ARCHIVE_KINDS[a.kind] || a.kind === 'reminder';
      if (!a.id || seen[a.id] || !known || !isObj(a.item) || typeof a.archivedAt !== 'string' || isNaN(Date.parse(a.archivedAt))) return false;
      seen[a.id] = 1;
      a.archivedBy = a.archivedBy === 'auto' || a.archivedBy === 'agent' ? a.archivedBy : 'user';
      a.group = str(a.group);
      return true;
    });
  }
  function archiveTitle(a) {
    var i = a.item || {};
    var t = a.kind === 'task' ? (i.id ? i.id + ' ' : '') + (i.title || '') : a.kind === 'doubt' ? i.text : a.kind === 'board' || a.kind === 'noteCollection' || a.kind === 'boardCollection' ? i.name : a.kind === 'note' ? i.title : i.title || i.text || i.name;
    return String(t || '').trim() || 'Untitled';
  }
  /* what is archived together with a note: every page inside it */
  function noteBranch(d, id) {
    var out = [id], i = 0;
    while (i < out.length) { d.notes.forEach(function (n) { if (n.parent === out[i] && out.indexOf(n.id) < 0) out.push(n.id); }); i++; }
    return out;
  }
  function archiveItem(d, kind, id, by) {
    var list = ARCHIVE_KINDS[kind];
    if (!list) throw new Error('This cannot be archived.');
    cleanArchive(d);
    var item = d[list].filter(function (x) { return x.id === id; })[0];
    if (!item) return { ok: false, count: 0 };
    /* what goes: the item; a note's sub pages; a collection and everything in it, together */
    var parts = [{ kind: kind, id: id }];
    if (kind === 'note') parts = noteBranch(d, id).map(function (x) { return { kind: 'note', id: x }; });
    if (kind === 'noteCollection') d.notes.forEach(function (n) { if (n.collection === id) parts.push({ kind: 'note', id: n.id }); });
    if (kind === 'boardCollection') d.boards.forEach(function (b) { if (b.collection === id) parts.push({ kind: 'board', id: b.id }); });
    var group = parts.length > 1 ? uid('g') : '', now = new Date().toISOString(), moved = 0;
    parts.forEach(function (x) {
      var l = ARCHIVE_KINDS[x.kind], at = -1; d[l].forEach(function (y, i) { if (y.id === x.id) at = i; });
      if (at < 0) return;
      d.archive.push({ id: uid('a'), kind: x.kind, item: clone(d[l][at]), archivedAt: now, archivedBy: by === 'auto' || by === 'agent' ? by : 'user', group: group });
      d[l].splice(at, 1); moved++;
    });
    return { ok: true, count: moved, group: group };
  }
  /* put an archived item (and what went with it) back; returns what the person should be told ('' if nothing), or null if it is not archived */
  function unarchiveItem(d, id) {
    cleanArchive(d);
    var first = d.archive.filter(function (a) { return a.id === id; })[0];
    if (!first) return null;
    var batch = first.group ? d.archive.filter(function (a) { return a.group === first.group; }) : [first], told = [];
    /* a collection goes back before what was in it */
    batch = batch.filter(function (a) { return a.kind === 'noteCollection' || a.kind === 'boardCollection'; }).concat(batch.filter(function (a) { return a.kind !== 'noteCollection' && a.kind !== 'boardCollection'; }));
    var restored = {};
    batch.forEach(function (a) { restored[a.item.id] = 1; });
    batch.forEach(function (a) {
      var list = d[ARCHIVE_KINDS[a.kind]], item = clone(a.item);
      if (!list) return;
      if (list.some(function (x) { return x.id === item.id; })) {
        item.id = a.kind === 'task' ? 'TASK-' + nextTaskNumber(d) : uid(a.kind === 'board' || a.kind === 'boardCollection' ? 'b' : a.kind === 'plan' ? 'p' : a.kind === 'note' ? 'n' : a.kind === 'noteCollection' ? 'c' : 'q');
        told.push('its id was taken, so it has a new one (' + item.id + ')');
      }
      if (a.kind === 'note') {
        if (item.parent && !restored[item.parent] && !d.notes.some(function (n) { return n.id === item.parent; })) { item.parent = ''; told.push('the page it was inside is gone, so it is now a main page'); }
        if (item.collection && !d.collections.some(function (c) { return c.id === item.collection; })) { item.collection = ''; told.push('its collection is gone, so it is in Unsorted'); }
      }
      if (a.kind === 'board' && item.collection && !d.boardCollections.some(function (c) { return c.id === item.collection; })) { item.collection = ''; told.push('its collection is gone, so it is outside any collection'); }
      list.push(item);
    });
    d.archive = d.archive.filter(function (a) { return batch.indexOf(a) < 0; });
    return told.length ? 'Restored. ' + told.filter(function (x, i) { return told.indexOf(x) === i; }).join('; ') + '.' : '';
  }
  /* delete an archived item for good; returns the entry (so the caller can offer Undo), or null */
  function purgeArchived(d, id) {
    cleanArchive(d);
    var at = -1; d.archive.forEach(function (a, i) { if (a.id === id) at = i; });
    return at < 0 ? null : d.archive.splice(at, 1)[0];
  }
  /* what is archived, by type; `query` keeps only items whose words are in the title or the text */
  function archivedItems(d, query) {
    cleanArchive(d);
    var q = String(query || '').trim().toLowerCase();
    return ARCHIVE_GROUPS.map(function (g) {
      var items = d.archive.filter(function (a) {
        if (a.kind !== g[0]) return false;
        if (!q) return true;
        var i = a.item;
        return (archiveTitle(a) + ' ' + String(i.body || '') + ' ' + String(i.text || '') + ' ' + String(i.answer || '')).toLowerCase().indexOf(q) >= 0;
      }).sort(function (a, b) { return Date.parse(b.archivedAt) - Date.parse(a.archivedAt); })
        .map(function (a) { return { id: a.id, kind: a.kind, title: archiveTitle(a), archivedAt: a.archivedAt, archivedBy: a.archivedBy, group: a.group }; });
      return { kind: g[0], label: g[1], items: items };
    }).filter(function (g) { return g.items.length; });
  }
  /* how to write a task id where the task may be archived: the id, with "(archived)" after it when so */
  function taskRef(d, id) { return id && !objs(d && d.tasks).some(function (t) { return t.id === id; }) && archivedTask(d, id) ? id + ' (archived)' : id; }
  /* the archived task with this id, if any: lets a page say "archived" where it names a task that is not active */
  function archivedTask(d, id) {
    return objs(d && d.archive).filter(function (a) { return a.kind === 'task' && a.item && a.item.id === id; })[0] || null;
  }

  /* the collection that holds diagrams an agent draws; its id never changes, so it is made once */
  var AGENT_COLLECTION = 'agent-diagrams';
  function agentCollection(d) {
    var found = d.boardCollections.filter(function (c) { return c.id === AGENT_COLLECTION; })[0];
    if (found) return found;
    found = { id: AGENT_COLLECTION, name: 'Agent diagrams' };
    d.boardCollections.push(found);
    return found;
  }

  /* Notes and Canvas used to share one list of collections. Split once, by what each holds: boards only goes
     to Canvas, notes only (or nothing) stays on Notes, both appears on both pages. Ids do not change, so
     no note or board has to be rewritten. */
  function splitCollections(d) {
    if (d.collSplit === 1) return;
    var usedN = {}, usedB = {}, keep = [], boards = d.boardCollections, have = {};
    d.notes.forEach(function (n) { if (typeof n.collection === 'string' && n.collection) usedN[n.collection] = 1; });
    d.boards.forEach(function (b) { if (typeof b.collection === 'string' && b.collection) usedB[b.collection] = 1; });
    boards.forEach(function (c) { have[c.id] = 1; });
    d.collections.forEach(function (c) {
      var n = usedN[c.id], b = usedB[c.id] || c.id === AGENT_COLLECTION;
      if (b && !n) { if (!have[c.id]) { boards.push(c); have[c.id] = 1; } return; }
      keep.push(c);
      if (b && !have[c.id]) { boards.push({ id: c.id, name: c.name }); have[c.id] = 1; }
    });
    d.collections = keep;
    d.collSplit = 1;
  }
  /* Urgent work added before tasks existed for it gets one task, once. Marked done when the item was. */
  function backfillUrgent(d) {
    if (d.urgentBackfill === 1) return;
    d.urgentBackfill = 1;
    var byTask = {}; d.tasks.forEach(function (t) { byTask[t.id] = t; });
    d.plan.map(function (p, i) { return { p: p, i: i }; }).filter(function (x) { return x.p.unplanned === true && !x.p.carried; })
      .sort(function (a, b) { return a.p.date < b.p.date ? -1 : a.p.date > b.p.date ? 1 : a.i - b.i; })
      .forEach(function (x) {
        var p = x.p;
        if (p.task) { if (byTask[p.task]) byTask[p.task].unplanned = true; return; }
        var t = { id: nextTaskId(d), title: p.title, status: p.done ? 'done' : 'todo', link: '', desc: '', dateMode: 'none', createdAt: new Date(p.date + 'T12:00:00').toISOString(), logs: [], unplanned: true, reason: str(p.reason) || 'Unplanned' };
        d.tasks.push(t); p.task = t.id;
      });
  }

  var rolledOn = '';
  function migrate(d) {
    var tk = todayKey();
    LISTS.forEach(function (k) { d[k] = objs(d[k]); });
    if (!d.v) {
      d.v = 2;
      var year = new Date().getFullYear();
      d.doubts.forEach(function (x) {
        if (!x.askedAt) {
          var parsed = new Date((x.askedOn || '') + ' ' + year);
          x.askedAt = isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
        }
        x.learning = x.kind === 'learning';
        delete x.kind;
        delete x.askedOn;
      });
      d.tasks.forEach(function (x) {
        objs(x.logs).forEach(function (g) { if (!g.at) g.at = new Date().toISOString(); delete g.when; });
      });
      d.plan.forEach(function (p) {
        p.date = p.day === 'tomorrow' ? addDays(tk, 1) : tk;
        delete p.day;
      });
      d.dayLogs = d.dayLogs || {};
      if (d.log) { d.dayLogs[tk] = d.log; }
      delete d.log;
      if (!d.boards.length && d.canvas) {
        var old = d.canvas;
        d.boards = [{ id: 'b1', name: 'Kafka retry flow', task: 'TASK-123', els: objs(old.els).map(function (e) { return Object.assign({}, e, { type: e.type === 'box' ? 'rect' : e.type }); }), links: old.links }];
      }
      delete d.canvas;
    }
    delete d.focus;
    delete d.images;   /* pictures travel in backup files, but are stored on their own */
    repair(d);
    d.boards.forEach(function (b) { if (typeof b.collection !== 'string') b.collection = ''; if (typeof b.task !== 'string') b.task = ''; b.origin = b.origin === 'agent' ? 'agent' : ''; });
    cleanTrash(d);
    cleanArchive(d);
    splitCollections(d);
    var cids = {}, bids = {};
    d.collections = d.collections.filter(function (c) { if (c.id) cids[c.id] = 1; return c.id; });
    d.boardCollections = d.boardCollections.filter(function (c) { if (c.id) bids[c.id] = 1; return c.id; });
    d.boards.forEach(function (b) { if (b.collection && !bids[b.collection]) b.collection = ''; });
    d.notes.forEach(function (n) { if (typeof n.collection !== 'string' || (n.collection && !cids[n.collection])) n.collection = ''; });
    repairTree(d.notes);
    cleanSample(d);
    backfillUrgent(d);
    carryOver(d, tk);
    rolledOn = tk;
    return d;
  }

  /* ---------- saving ----------
     localStorage holds a working copy, so pages open instantly. On the desktop the data file is the
     master copy: nothing is written until it has been read successfully, it is only replaced if it
     still holds a version this app has seen, and anything that would be lost goes to Backups first.
     Every save gets a new "rev"; sync remembers which revs the file may legitimately hold. */
  var SKEY = 'dayplait-sync-v1';
  var hadCache = false; try { hadCache = window.localStorage.getItem(KEY) !== null; } catch (e) {}
  var sync = null; try { sync = JSON.parse(window.localStorage.getItem(SKEY)); } catch (e) {}
  if (!sync || !Array.isArray(sync.sent)) sync = { base: null, sent: [], pending: false };
  var ready = false, loading = null, writing = null, problem = null, saveError = '', cacheWarned = false;

  function bridge() { return typeof window !== 'undefined' ? window.TauriBridge : null; }
  function desktopB() { var b = bridge(); return b && b.isTauri && b.isTauri() ? b : null; }
  function notify() { subs.forEach(function (f) { f(); }); }
  function ident(d) { return d ? String(d.rev || d.savedAt || '') : ''; }
  function stamp() { var d = new Date(); return dayKey(d) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()); }
  function saveSync() { try { window.localStorage.setItem(SKEY, JSON.stringify(sync)); } catch (e) {} }
  function cacheWrite() {
    try { window.localStorage.setItem(KEY, JSON.stringify(mem)); cacheWarned = false; }
    catch (e) {
      /* a stale copy is worse than none */
      try { window.localStorage.removeItem(KEY); } catch (e2) {}
      if (!desktopB() && !cacheWarned) { cacheWarned = true; banner('cache', 'Browser storage is full or blocked, so changes are not being saved. Export a backup from Review.'); }
    }
  }
  function sameData(a, b) {
    function body(d) { var c = clone(d); delete c.rev; delete c.savedAt; return JSON.stringify(c, function (k, v) { return isObj(v) ? Object.keys(v).sort().reduce(function (o, n) { o[n] = v[n]; return o; }, {}) : v; }); }
    return body(migrate(clone(a))) === body(migrate(clone(b)));
  }

  /* write the latest data to the file; repeats until the file has the newest version */
  function push() {
    var B = desktopB();
    if (!B || !ready) return Promise.resolve();
    if (writing) return writing;
    function step() {
      var rev = ident(mem), json = JSON.stringify(mem);
      var accept = [sync.base].concat(sync.sent).filter(function (x) { return x !== null; });
      sync.sent = sync.sent.concat(rev).slice(-30); saveSync();
      return B.writeData(json, accept, todayKey()).then(function (r) {
        if (!r.written) return conflict(r.current);
        saveError = ''; closeBanner('save');
        sync.base = rev; sync.sent = [];
        if (ident(mem) === rev) sync.pending = false;
        saveSync();
        if (sync.pending) return step();
      });
    }
    writing = step().catch(function (err) {
      saveError = String(err && err.message || err);
      banner('save', 'Your latest changes could not be saved to the data file: ' + saveError, 'Try again', function () { hydrate(true); });
    }).then(function () { writing = null; });
    return writing;
  }

  function keepCopy(data, why) { return desktopB().saveBackup(why + '-' + stamp(), JSON.stringify(data)); }
  /* the file holds the same data as here: note its version without replacing anything on screen */
  function settle(file) {
    mem.rev = file.rev; mem.savedAt = file.savedAt;
    sync.base = ident(file); sync.sent = []; sync.pending = false;
    cacheWrite(); saveSync();
  }
  function adopt(data) {
    mem = migrate(data);
    sync.base = ident(data); sync.sent = []; sync.pending = false;
    cacheWrite(); saveSync(); notify();
  }
  /* back up what is here (again, if it changes meanwhile), then take the file's version */
  function preserveThenAdopt(file, why) {
    var rev = ident(mem);
    return keepCopy(mem, why).then(function (path) {
      if (ident(mem) !== rev) return preserveThenAdopt(file, why);
      adopt(file);
      banner('conflict', 'The data file was changed somewhere else (another computer or a sync service), so Dayplait loaded that version. A copy of your version was saved to ' + path + '.');
    });
  }
  function damaged() { var e = new Error('The data file does not contain Dayplait data.'); e.damaged = true; return e; }
  function parseData(text) { var o; try { o = JSON.parse(text); } catch (e) { throw damaged(); } if (!isBackup(o)) throw damaged(); return o; }
  function conflict(text) {
    var other = parseData(text);
    if (sameData(mem, other)) { settle(other); return; }
    return preserveThenAdopt(other, 'conflict');
  }

  /* A file written before collections were split is kept as it was, once, before this app first changes it. */
  function needsSplitCopy(res) {
    var f = res && res.exists && res.data;
    return !!(f && isObj(f) && f.collSplit !== 1 && Array.isArray(f.collections) && f.collections.length && sync.splitCopy !== ident(f));
  }
  /* decide what to do with the file that was just read */
  function apply(res) {
    if (desktopB() && needsSplitCopy(res)) {
      var rev = ident(res.data);
      return keepCopy(res.data, 'pre-collection-split').then(function () { sync.splitCopy = rev; saveSync(); return applyFile(res); });
    }
    return applyFile(res);
  }
  function applyFile(res) {
    if (!res.exists) {
      if (!mem.rev) { mem.rev = newRev(); mem.savedAt = Date.now(); }
      cacheWrite(); sync.base = null; sync.sent = []; sync.pending = true; ready = true;
      return push();
    }
    var file = res.data;
    if (!isBackup(file)) throw damaged();
    if (sameData(mem, file)) return settle(file);
    if (!hadCache) {
      /* nothing usable was stored here before this page, so the file wins */
      if (sync.pending) return preserveThenAdopt(file, 'conflict');
      return adopt(file);
    }
    if (sync.base === null) {
      /* first start after upgrading: keep the newer one, back up the other */
      if ((mem.savedAt || 0) > (file.savedAt || 0)) {
        return keepCopy(file, 'before-upgrade').then(function () {
          if (!mem.rev) mem.rev = newRev();
          sync.base = ident(file); sync.pending = true; ready = true;
          return push();
        });
      }
      return keepCopy(mem, 'before-upgrade').then(function () { adopt(file); });
    }
    if (!sync.pending) return adopt(file);
    /* the file is one this app wrote or read, so the unsaved changes here come after it */
    if (ident(file) === sync.base || sync.sent.indexOf(ident(file)) >= 0) { sync.base = ident(file); ready = true; return push(); }
    return preserveThenAdopt(file, 'conflict');
  }

  /* read the data file (once per page, or again when forced) */
  function hydrate(force) {
    var B = desktopB();
    if (!B) return Promise.resolve();
    if (loading) return loading;
    if (!force && (ready || problem)) return Promise.resolve();
    ready = false;
    loading = Promise.resolve(writing)
      .then(function () { return force ? null : ensureSetup(B); })
      .then(function () { if (!mem) load(); return B.loadData(); })
      .then(apply)
      .then(function () {
        var changed = !!problem;
        ready = true; problem = null; hadCache = true; closeRecovery();
        if (changed) notify();
      })
      .catch(function (e) {
        ready = false;
        var message = String(e && e.message || e);
        problem = { message: message, damaged: !!(e && e.damaged) || /UTF-8/i.test(message) };
        console.warn('[store] Could not use the data file:', e);
        showRecovery();
      })
      .then(function () { loading = null; });
    return loading;
  }
  /* resolves when nothing is being read or written */
  function flush() { return Promise.resolve(loading).then(function () { return writing; }); }

  function load() {
    if (!mem) {
      try { var o = JSON.parse(window.localStorage.getItem(KEY)); if (isBackup(o)) mem = migrate(o); } catch (e) {}
      if (!mem) { mem = migrate(makeSeed()); hadCache = false; }
    }
    if (rolledOn !== todayKey()) { rolledOn = todayKey(); carryOver(mem, rolledOn); }
    purgeTrash(mem);
    hydrate();
    return mem;
  }
  function save() {
    if (!mem) return;
    mem.savedAt = Date.now();
    mem.rev = newRev();
    sync.pending = true;
    cacheWrite();
    if (desktopB()) { saveSync(); push(); }
  }
  function onChange(fn) { subs.push(fn); }

  /* keep a copy of everything before it is replaced; rejects if the copy cannot be made */
  function snapshot(why) {
    var B = desktopB(), data = load();
    if (B) return flush().then(function () {
      if (!ready) throw new Error('The data file is not available.');
      return B.saveBackup(why + '-' + stamp(), JSON.stringify(data));
    });
    try { window.localStorage.setItem('dayplait-backup-v1', JSON.stringify(data)); } catch (e) {}
    return Promise.resolve('');
  }

  /* Before the note editor changes a note for the first time, a copy of everything is kept. Every page
     calls this before any note change: it resolves once the copy exists, and rejects when it cannot be
     made, in which case notes stay read-only. In a browser there is no backup folder, so only the mark
     is set. */
  var editorReady = null;
  function noteEditorReady() {
    if (editorReady) return editorReady;
    function attempt() {
      load();
      var B = desktopB();
      return (B ? flush() : Promise.resolve()).then(function () {
        if (B && !ready) throw new Error(problem ? problem.message : 'The data file is not available.');
        var d = load();
        if (d.noteEditor === 1) return;
        return Promise.resolve(B ? B.saveBackup('before-new-editor-' + stamp(), JSON.stringify(d)) : '').then(function () {
          /* another version of the data arrived while it was being copied: copy that one too */
          if (load() !== d) return attempt();
          d.noteEditor = 1;
          save();
        });
      });
    }
    var job = attempt().then(function () { editorReady = null; }, function (error) { editorReady = null; throw error; });
    editorReady = job;
    return job;
  }
  function replaceAll(obj) {
    if (!isBackup(obj)) return Promise.reject(new Error('That is not a Dayplait backup.'));
    return snapshot('before-restore').then(function (path) {
      return images.unpack(obj.images).then(function () { mem = migrate(clone(obj)); mem.reviewSample = true; save(); notify(); return path; });
    });
  }
  /* delete everything and start with an empty workspace */
  function resetAll() {
    return snapshot('before-delete').then(function (path) { var dk = mem.dark, seq = mem.taskSeq; mem = migrate(makeSeed()); mem.dark = dk; mem.taskSeq = seq; save(); notify(); return path; });
  }
  /* re-read the data file (after the storage folder changed) */
  function reloadFromStorage() { sync.base = ''; sync.sent = []; saveSync(); hadCache = true; return hydrate(true); }
  function status() { return { state: problem ? 'error' : ready || !desktopB() ? 'ready' : 'loading', message: problem ? problem.message : '', saveError: saveError }; }

  /* ways out when the file is damaged. how: 'local' (this app's copy), 'empty', or a backup's data */
  function recover(how) {
    var B = desktopB();
    var next = how === 'local' ? clone(load()) : how === 'empty' ? makeSeed() : parseData(JSON.stringify(how));
    var move = problem && problem.damaged ? B.setAsideData('damaged-' + stamp()) : Promise.resolve();
    return move.then(function () {
      mem = migrate(next); mem.rev = newRev(); mem.savedAt = Date.now();
      sync.base = ''; sync.sent = []; sync.pending = true; hadCache = true; cacheWrite(); saveSync();
      return hydrate(true);
    }).then(notify);
  }

  /* ---------- screens for storage problems ---------- */
  function canShow() { return typeof document !== 'undefined' && !!document.body; }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; }
  function button(label, cls, onClick) { var b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', onClick); return b; }
  function closeBanner(key) { if (!canShow()) return; var n = document.getElementById('wd-banner-' + key); if (n) n.remove(); }
  function banner(key, text, actionLabel, action) {
    if (!canShow()) return;
    closeBanner(key);
    var host = document.getElementById('wd-banners') || document.body.appendChild(el('div', 'wd-banners'));
    host.id = 'wd-banners';
    var n = el('div', 'wd-banner'); n.id = 'wd-banner-' + key; n.setAttribute('role', 'alert');
    n.appendChild(el('span', '', text));
    if (action) n.appendChild(button(actionLabel, '', function () { n.remove(); action(); }));
    n.appendChild(button('Dismiss', '', function () { n.remove(); }));
    host.appendChild(n);
  }
  function blockPage(yes) { var root = document.getElementById('wd-root'); if (root) root.inert = yes; }
  function closeRecovery() { if (!canShow()) return; var n = document.getElementById('wd-recover'); if (n) { n.remove(); blockPage(false); } }
  function showRecovery() {
    if (!canShow()) return;
    closeRecovery();
    var B = desktopB(), o = el('div', 'wd-setup wd-recover'), card = el('div', 'wd-setup-card'), msg = el('p', 'wd-setup-msg');
    o.id = 'wd-recover'; o.setAttribute('role', 'alertdialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-labelledby', 'wd-recover-title');
    msg.setAttribute('role', 'status');
    var h = el('h1', '', 'Dayplait cannot open your data'); h.id = 'wd-recover-title';
    card.appendChild(h);
    card.appendChild(el('p', '', problem.message));
    card.appendChild(el('p', '', 'Nothing has been changed. Dayplait will not save anything until this is sorted out.'));
    var where = el('div', 'wd-setup-path'); where.appendChild(el('span', '', 'Data file')); var code = el('code'); where.appendChild(code); card.appendChild(where);
    var actions = el('div', 'wd-setup-actions'), list = el('div', 'wd-recover-list');
    function fail(err) { msg.textContent = 'That did not work: ' + (err && err.message || err); }
    var first = button('Try again', 'wd-setup-primary', function () { hydrate(true); });
    actions.appendChild(first);
    actions.appendChild(button('Choose another folder…', 'wd-setup-secondary', function () {
      B.pickFolder().then(function (dir) { if (dir) return B.setStorageDir(dir).then(reloadFromStorage); }).catch(fail);
    }));
    if (problem.damaged) {
      if (hadCache) actions.appendChild(button('Use the copy kept by the app (' + mem.tasks.length + (mem.tasks.length === 1 ? ' task, ' : ' tasks, ') + mem.notes.length + (mem.notes.length === 1 ? ' note)' : ' notes)'), 'wd-setup-secondary', function () { recover('local').catch(fail); }));
      actions.appendChild(button('Restore a backup…', 'wd-setup-secondary', function () {
        B.listBackups().then(function (all) {
          var usable = all.filter(function (b) { return b.name.indexOf('damaged-') !== 0; });
          list.textContent = usable.length ? '' : 'There are no backups in this folder yet.';
          usable.slice(0, 20).forEach(function (b) { list.appendChild(button(b.name, 'wd-setup-secondary', function () { B.readBackup(b.name).then(function (t) { return recover(parseData(t)); }).catch(fail); })); });
        }).catch(fail);
      }));
      var armed = false, empty = button('Start with an empty workspace', 'wd-setup-secondary', function () {
        if (!armed) { armed = true; empty.textContent = 'Click again to start empty'; return; }
        recover('empty').catch(fail);
      });
      actions.appendChild(empty);
      card.appendChild(el('p', '', 'If you replace the damaged file, it is moved to the Backups folder, not deleted.'));
    }
    card.appendChild(actions); card.appendChild(list); card.appendChild(msg); o.appendChild(card);
    document.body.appendChild(o); blockPage(true);
    B.storageInfo().then(function (i) { code.textContent = i.file; }, function () {});
    setTimeout(function () { first.focus(); }, 0);
  }

  /* First launch on the desktop: ask where to keep the data before anything is written. */
  function ensureSetup(B) {
    return B.storageInfo().then(function (info) { return info && info.configured ? info : showSetup(B, info); }, function () { return null; });
  }
  function showSetup(B, info) {
    return new Promise(function (resolve) {
      var o = document.createElement('div');
      o.className = 'wd-setup'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-labelledby', 'wd-setup-title');
      o.innerHTML = '<div class="wd-setup-card"><h1 id="wd-setup-title">Welcome to Dayplait</h1>' +
        '<p>Choose a folder where Dayplait will keep your data. It is stored as one file, <strong>dayplait-data.json</strong>, so a synced or backed-up folder (iCloud Drive, Dropbox) works well. You can change this later in Settings.</p>' +
        '<div class="wd-setup-path"><span>Default location</span><code></code></div>' +
        '<div class="wd-setup-actions"><button type="button" class="wd-setup-primary">Choose folder…</button><button type="button" class="wd-setup-secondary">Use the default location</button></div>' +
        '<p class="wd-setup-msg" role="status" aria-live="polite"></p></div>';
      o.querySelector('code').textContent = (info && info.defaultDir) || '';
      var msg = o.querySelector('.wd-setup-msg'), btns = o.querySelectorAll('button'), busy = false;
      function done(i) { o.remove(); blockPage(false); resolve(i); }
      function run(p) {
        if (busy) return; busy = true; msg.textContent = '';
        Array.prototype.forEach.call(btns, function (b) { b.disabled = true; });
        p.then(done, function (err) { busy = false; msg.textContent = 'Could not use that folder: ' + (err && err.message || err); Array.prototype.forEach.call(btns, function (b) { b.disabled = false; }); });
      }
      btns[0].addEventListener('click', function () {
        if (busy) return;
        B.pickFolder().then(function (dir) { if (dir) run(B.setStorageDir(dir)); }, function (err) { msg.textContent = 'Could not open the folder picker: ' + err; });
      });
      btns[1].addEventListener('click', function () { run(B.setStorageDir(null)); });
      document.body.appendChild(o); blockPage(true);
      setTimeout(function () { btns[0].focus(); }, 0);
    });
  }

  /* ---------- changes made by someone else while the app is open (an agent, or a second window) ----------
     Every 2 seconds, while the page is visible and ready, the file's stamp is compared with the last one seen.
     A different stamp reads the file again; the read keeps unsaved text in Backups/ through the usual conflict path. */
  var lastStamp = null;
  function stampOf(s) { return s ? s.modified + ':' + s.size : ''; }
  function checkExternal() {
    var B = desktopB();
    if (!B || !ready || loading || writing || sync.pending) return Promise.resolve(false);
    if (typeof document !== 'undefined' && document.hidden) return Promise.resolve(false);
    return B.dataStamp().then(function (s) {
      var now = stampOf(s);
      if (lastStamp === null) { lastStamp = now; return false; }
      if (now === lastStamp) return false;
      lastStamp = now;
      return hydrate(true).then(function () { return true; });
    }).catch(function () { return false; });
  }

  /* ---------- agent access: the key and the settings file (the app is the only writer) ---------- */
  var AGENT_PAGES = ['today', 'tasks', 'doubts', 'notes', 'canvas', 'review'];
  function toHex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function randomBytes(n) { var a = new Uint8Array(n); (window.crypto || crypto).getRandomValues(a); return a; }
  function agentDefaults() { var p = {}; AGENT_PAGES.forEach(function (k) { p[k] = true; }); return { v: 1, enabled: false, level: 'read', pages: p, keySalt: '', keyHash: '', keyMadeAt: '' }; }
  function agentClean(o) {
    var s = agentDefaults();
    if (!isObj(o)) return s;
    s.enabled = o.enabled === true; s.level = o.level === 'write' ? 'write' : 'read';
    AGENT_PAGES.forEach(function (k) { if (isObj(o.pages) && o.pages[k] === false) s.pages[k] = false; });
    if (/^[0-9a-f]{8,128}$/.test(o.keySalt || '') && /^[0-9a-f]{64}$/.test(o.keyHash || '')) { s.keySalt = o.keySalt; s.keyHash = o.keyHash; s.keyMadeAt = str(o.keyMadeAt).slice(0, 40); }
    if (!s.keyHash) s.enabled = false;
    return s;
  }
  var agent = {
    PAGES: AGENT_PAGES,
    defaults: agentDefaults, clean: agentClean,
    /* 32 random bytes as base64url; shown once, never stored */
    makeKey: function () { var s = ''; randomBytes(32).forEach(function (b) { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
    /* SHA-256 of salt then key, as hex (the host checks the same way) */
    hashKey: function (key, salt) { return (window.crypto || crypto).subtle.digest('SHA-256', new TextEncoder().encode(String(salt) + String(key))).then(toHex); },
    /* a new key: the settings with a fresh salt and hash, and the key itself to show once. Old keys stop working. */
    newKey: function (s) {
      var key = agent.makeKey(), salt = toHex(randomBytes(16));
      return agent.hashKey(key, salt).then(function (hash) { return { key: key, settings: Object.assign({}, agentClean(s), { keySalt: salt, keyHash: hash, keyMadeAt: new Date().toISOString() }) }; });
    },
    read: function () {
      var B = desktopB();
      if (!B) return Promise.resolve({ settings: agentDefaults(), problem: '' });
      return B.agentSettings().then(function (text) {
        if (text === null || text === undefined) return { settings: agentDefaults(), problem: '' };
        try { return { settings: agentClean(JSON.parse(text)), problem: '' }; } catch (e) { return { settings: agentDefaults(), problem: 'The agent access file could not be read, so access is off.' }; }
      });
    },
    write: function (s) { var B = desktopB(); if (!B) return Promise.reject(new Error('Agent access needs the desktop app.')); var c = agentClean(s); return B.saveAgentSettings(JSON.stringify(c)).then(function () { return c; }); },
    activity: function (limit) { var B = desktopB(); return B ? B.agentActivity(limit || 100).then(function (l) { return (l || []).map(function (x) { try { return JSON.parse(x); } catch (e) { return null; } }).filter(Boolean); }) : Promise.resolve([]); }
  };

  try {
    /* two browser tabs: pick up what the other one saved */
    window.addEventListener('storage', function (e) { if (e.key === KEY && !desktopB()) { mem = null; notify(); } });
    /* coming back to the app: the file may have changed, and it may be a new day */
    window.addEventListener('focus', function () { if (ready && !sync.pending) hydrate(true); if (mem && rolledOn !== todayKey()) notify(); });
  } catch (e) {}
  if (typeof document !== 'undefined' && document.addEventListener) {
    setInterval(function () { if (mem && rolledOn !== todayKey()) { if (purgeTrash(mem)) save(); notify(); } }, 60000);
    setInterval(checkExternal, 2000);
    /* let a save finish before moving to another page */
    document.addEventListener('click', function (e) {
      var a = e.target && e.target.closest && e.target.closest('a[href$=".dc.html"]');
      if (!a || !writing || e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      var go = function () { window.location.href = a.href; };
      Promise.race([flush(), new Promise(function (r) { setTimeout(r, 1500); })]).then(go, go);
    }, true);
    /* tooltips for the collapsed sidebar, on hover and on keyboard focus */
    document.addEventListener('mouseover', function (e) { showTip(e.target); });
    document.addEventListener('mouseout', function (e) {
      var item = e.target && e.target.closest && e.target.closest('.app-nav [data-tip]');
      if (item && !item.contains(e.relatedTarget)) hideTip();
    });
    document.addEventListener('focusin', function (e) { try { if (e.target.matches(':focus-visible')) showTip(e.target); } catch (err) {} });
    document.addEventListener('focusout', hideTip);
    document.addEventListener('click', hideTip, true);
    document.addEventListener('scroll', hideTip, true);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') hideTip(); }, true);
    window.addEventListener('resize', hideTip);
    /* the capture and search shortcuts also work before anything on the page has focus */
    document.addEventListener('keydown', function (e) {
      var k = String(e.key).toLowerCase(), shell = document.querySelector('.app-shell');
      if (e.target !== document.body || !shell || !(e.ctrlKey || e.metaKey) || !(k === 'k' || (k === 'f' && e.shiftKey))) return;
      if (document.querySelector('.wd-ask, .wd-setup')) return;
      e.preventDefault();
      shell.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, bubbles: true }));
    });
  }

  function isDark(d, props) {
    if (d.dark === null || d.dark === undefined) return !!(props && props.dark);
    return !!d.dark;
  }

  function theme(dark) {
    var c = dark
      ? { bg: '#0c0a09', card: '#1c1917', soft: '#171413', ink: '#fafaf9', body: '#d6d3d1', muted: '#a8a29e', hair: '#292524', hairSoft: '#292524', line: '#44403c', chip: '#292524', btn: '#fafaf9', btnInk: '#0c0a09', navOn: '#1c1917' }
      : { bg: '#f5f5f5', card: '#ffffff', soft: '#fafafa', ink: '#0c0a09', body: '#4e4e4e', muted: '#6b655e', hair: '#e7e5e4', hairSoft: '#f0efed', line: '#d6d3d1', chip: '#f0efed', btn: '#292524', btnInk: '#ffffff', navOn: '#ffffff' };
    var serif = "font-family:'Newsreader','Times New Roman',serif;font-weight:300;";
    c.dark = dark;
    c.root = 'background:' + c.bg + ';color:' + c.ink + ';outline:none;min-height:100vh;width:100%;box-sizing:border-box;';
    c.cardBg = c.card;
    c.card = 'background:' + c.cardBg + ';border:1px solid ' + c.hair + ';border-radius:14px;padding:clamp(18px, 2.2vw, 28px);box-sizing:border-box;';
    c.h1 = serif + 'margin:0;font-size:clamp(30px, 3.6vw, 44px);line-height:1.12;letter-spacing:-0.6px;color:' + c.ink + ';';
    c.h2 = serif + 'margin:0;font-size:clamp(20px, 2.3vw, 26px);line-height:1.2;color:' + c.ink + ';';
    c.h3 = serif + 'margin:0;font-size:clamp(17px, 1.8vw, 22px);line-height:1.25;color:' + c.ink + ';';
    c.eyebrow = 'font-size:12px;font-weight:600;letter-spacing:0.96px;text-transform:uppercase;color:' + c.muted + ';';
    c.pill = 'font-size:12px;font-weight:600;letter-spacing:0.8px;text-transform:uppercase;padding:4px 10px;border-radius:6px;color:#0c0a09;';
    c.btnP = 'height:38px;padding:0 16px;border-radius:8px;border:0;background:' + c.btn + ';color:' + c.btnInk + ';font-family:Inter,sans-serif;font-size:14px;font-weight:500;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:background 0.15s ease,opacity 0.15s ease;';
    c.btnO = 'height:38px;padding:0 15px;border-radius:8px;border:1px solid ' + c.line + ';background:transparent;color:' + c.ink + ';font-family:Inter,sans-serif;font-size:14px;font-weight:500;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:background 0.15s ease,border-color 0.15s ease;';
    c.btnS = 'height:32px;padding:0 12px;font-size:13px;border-radius:6px;';
    c.input = 'box-sizing:border-box;height:42px;padding:10px 14px;border-radius:8px;border:1px solid ' + c.line + ';background:' + c.cardBg + ';color:' + c.ink + ';font-family:Inter,sans-serif;font-size:15px;letter-spacing:0.15px;';
    c.row = 'border-top:1px solid ' + c.hairSoft + ';';
    c.dotBtn = 'width:32px;height:32px;border-radius:6px;border:1px solid ' + c.line + ';background:transparent;color:' + c.ink + ';font-family:Inter,sans-serif;font-size:18px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;padding:0;line-height:1;letter-spacing:2px;';
    c.ctxMenu = 'position:absolute;right:0;top:100%;margin-top:4px;min-width:140px;padding:4px 0;background:' + c.cardBg + ';border:1px solid ' + c.hair + ';border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,' + (dark ? '0.5' : '0.12') + ');z-index:99;display:flex;flex-direction:column;';
    c.ctxItem = 'width:100%;text-align:left;padding:8px 14px;border:0;background:transparent;color:' + c.ink + ';font-family:Inter,sans-serif;font-size:14px;font-weight:400;cursor:pointer;display:block;';
    c.ctxDanger = 'width:100%;text-align:left;padding:8px 14px;border:0;background:transparent;color:#dc2626;font-family:Inter,sans-serif;font-size:14px;font-weight:500;cursor:pointer;display:block;';
    c.ctxBackdrop = 'position:fixed;inset:0;z-index:98;background:transparent;';
    return c;
  }

  var PILL = { done: '#a7e5d3', 'in-progress': '#a8c8e8', blocked: '#f4c5a8', todo: '#c8b8e0', open: '#f4c5a8', answered: '#a7e5d3' };
  var STATUS_LABEL = { done: 'Done', 'in-progress': 'In progress', blocked: 'Blocked', todo: 'To do' };

  var ICONS = {
    today: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4',
    tasks: 'M7 4h10a3 3 0 013 3v10a3 3 0 01-3 3H7a3 3 0 01-3-3V7a3 3 0 013-3zM8.5 12.5l2.5 2.5 4.5-5',
    doubts: 'M5 5h14v10H10l-5 4z',
    notes: 'M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5',
    canvas: 'M5.5 4h4A1.5 1.5 0 0111 5.5v4A1.5 1.5 0 019.5 11h-4A1.5 1.5 0 014 9.5v-4A1.5 1.5 0 015.5 4zM16.5 13a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM5 19l5-5',
    review: 'M5 19V9M12 19V5M19 19v-7',
    archive: 'M4 5h16v4H4zM6 9v10h12V9M10 13h4',
    assistant: 'M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM6 11a6 6 0 0012 0M12 17v4M9 21h6',
    moon: 'M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z',
    settings: 'M12 9a3 3 0 100 6 3 3 0 000-6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 01-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 010-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 014 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 010 4h-.1a1.7 1.7 0 00-1.5 1z'
  };

  function nav(active, t) {
    var items = [
      ['Main.dc.html', 'Today', ICONS.today],
      ['Task.dc.html', 'Tasks', ICONS.tasks],
      ['Doubts.dc.html', 'Doubts', ICONS.doubts],
      ['Notes.dc.html', 'Notes', ICONS.notes],
      ['Canvas.dc.html', 'Canvas', ICONS.canvas],
      ['Assistant.dc.html', 'Assistant', ICONS.assistant],
      ['Day.dc.html', 'Review', ICONS.review],
      ['Archive.dc.html', 'Archive', ICONS.archive],
      ['Settings.dc.html', 'Settings', ICONS.settings]
    ];
    return items.map(function (i) {
      var on = i[0] === active;
      return {
        href: i[0], label: i[1], d: i[2],
        style: 'display:flex;align-items:center;gap:12px;border-radius:8px;font-size:15px;font-weight:500;text-decoration:none;' +
          (on ? 'padding:9px 11px;color:' + t.ink + ';background:' + t.navOn + ';border:1px solid ' + t.hair + ';' : 'padding:10px 12px;color:' + t.body + ';')
      };
    });
  }

  function groupOpenByPerson(d) {
    var map = {};
    var order = [];
    d.doubts.forEach(function (x) {
      if (x.status !== 'open') return;
      x.askedTo.forEach(function (p) {
        var k = '~' + p.toLowerCase();
        if (!map[k]) { map[k] = { name: p, initial: p.charAt(0).toUpperCase(), items: [] }; order.push(k); }
        map[k].items.push(x);
      });
    });
    return order.map(function (k) { return map[k]; });
  }

  function nextTaskId(d) {
    d.taskSeq = maxTaskNumber(d) + 1;
    return 'TASK-' + d.taskSeq;
  }

  /* which item the next page should show; kept for this window only */
  var FKEY = 'dayplait-focus';
  function setFocus(page, id) { try { window.sessionStorage.setItem(FKEY, JSON.stringify({ page: page, id: id })); } catch (e) {} }
  function takeFocus(page) {
    try {
      var f = JSON.parse(window.sessionStorage.getItem(FKEY));
      if (f && f.page === page) { window.sessionStorage.removeItem(FKEY); return f; }
    } catch (e) {}
    return null;
  }

  /* ---------- plan rules ---------- */
  /* a task's status applies to today and later; earlier days keep their own record */
  /* the one writer of tagged progress-log entries (Started, Blocked, Unblocked, Done, Reopened, Moved out of today, Progress) */
  function logStatus(task, text, tag) {
    if (!task.logs) task.logs = [];
    var g = { id: uid('l'), at: new Date().toISOString(), text: text };
    if (tag) g.tag = tag;
    task.logs.unshift(g);
    return g;
  }
  function statusTag(from, to) {
    if (to === 'done') return 'Done';
    if (from === 'done') return 'Reopened';
    if (to === 'blocked') return 'Blocked';
    if (from === 'blocked') return 'Unblocked';
    if (to === 'in-progress') return 'Started';
    return 'Progress';
  }
  /* changes a task's status and writes one tagged log entry. `reason` is the person's words for Blocked. */
  function setTaskStatus(d, task, status, reason) {
    var tk = todayKey(), from = task.status;
    if (from !== status) logStatus(task, status === 'blocked' && reason ? reason : 'Status changed: ' + STATUS_LABEL[from] + ' to ' + STATUS_LABEL[status] + '.', statusTag(from, status));
    task.status = status;
    d.plan.forEach(function (p) { if (p.task === task.id && p.date >= tk) p.done = status === 'done'; });
  }
  /* ---------- adding things: one place for the pages, the quick capture and agents ---------- */
  function addPlanItem(d, task, day) { var p = { id: uid('p'), title: task.title, task: task.id, done: false, date: day || todayKey() }; d.plan.push(p); return p; }
  /* Urgent work is one task (so it is in the Tasks list, tagged Unplanned) and one plan item for the day. */
  function addUnplanned(d, title, reason, day) {
    var why = String(reason || '').trim() || 'Unplanned', t = addTask(d, title);
    t.unplanned = true; t.reason = why;
    var p = { id: uid('p'), title: title, task: t.id, done: false, date: day || todayKey(), unplanned: true, reason: why }; d.plan.push(p); return p;
  }
  function addTask(d, title) { var t = { id: nextTaskId(d), title: title, status: 'todo', link: '', desc: '', dateMode: 'none', createdAt: new Date().toISOString(), logs: [] }; d.tasks.push(t); return t; }
  function addDoubt(d, text, task, learning, askedTo) { var x = { id: uid('d'), text: text, task: task || '', learning: !!learning, askedTo: askedTo || [], status: 'open', answer: '', askedAt: new Date().toISOString() }; d.doubts.unshift(x); return x; }
  function answerDoubt(x, answer) { x.status = 'answered'; x.answer = String(answer || '').trim(); x.answeredAt = new Date().toISOString(); return x; }
  function markNudged(x) { x.nudgedAt = new Date().toISOString(); return x; }
  function addSubtask(task, text) { if (!task.subs) task.subs = []; var q = { id: uid('s'), text: text, done: false }; task.subs.push(q); return q; }
  /* a task taken out of today's plan: the entry is dropped and the reason goes in its log */
  function moveOutOfToday(d, task, reason, day) {
    var tk = day || todayKey();
    logStatus(task, reason, 'Moved out of today');
    d.plan = d.plan.filter(function (p) { return !(p.task === task.id && p.date === tk); });
  }

  /* when a doubt was last chased: the later of asked and nudged */
  function lastAsk(x) { return x.nudgedAt || x.askedAt; }
  /* a doubt that was asked of someone and has gone two days without a chase */
  function doubtStale(x) { return x.status === 'open' && x.askedTo.length > 0 && ageDays(lastAsk(x)) >= 2; }
  /* how long a doubt has waited, as the Age grouping shows it: [order, label] */
  function doubtBucket(x) { var n = ageDays(lastAsk(x)); return n < 1 ? [0, 'Today'] : n < 2 ? [1, 'Yesterday'] : n < 7 ? [2, '2 to 6 days'] : [3, 'A week or more']; }
  /* the message the Nudge button offers for an open doubt */
  function nudgeText(x) {
    var names = x.askedTo.join(' and '), ref = x.task ? ' (' + x.task + ')' : '';
    return 'Hi ' + names + ', a quick nudge on this: ' + x.text + ref + '. I asked ' + ageLabel(x.askedAt) + '. Could you take a look when you get a minute? Thanks!';
  }
  /* the day a carried-over plan item first started from, found by walking back through the items it was carried from */
  function carriedFrom(plan, item) {
    var day = '', cur = item, guard = 0;
    while (cur && cur.carried && guard++ < 400) {
      var c = cur, prev = plan.filter(function (q) { return q !== c && q.carriedOn === c.date && q.title === c.title && q.task === c.task; })[0];
      if (!prev) break;
      day = prev.date; cur = prev;
    }
    return day;
  }
  /* keeping an answered doubt: as a note (a main page in the current shape) or as an entry in its task's log */
  function keepAnswerAsNote(d, x) {
    var now = new Date().toISOString();
    var note = { id: uid('n'), title: 'Answer: ' + str(x.text).replace(/#TASK-\d+/g, '').trim().slice(0, 60), tags: [], task: x.task || '', tasks: x.task ? [x.task] : [], parent: '', collection: '', pinned: false, body: '**Question:** ' + str(x.text) + '\n\n**Answer:** ' + str(x.answer), createdAt: now, updatedAt: now };
    d.notes.unshift(note);
    x.keptNote = note.id;
    return note;
  }
  function keepAnswerInLog(d, x) {
    var task = d.tasks.filter(function (q) { return q.id === x.task; })[0];
    if (!task) return null;
    var g = logStatus(task, 'Answer to "' + str(x.text) + '": ' + str(x.answer), 'Progress');
    x.keptLog = task.id;
    return g;
  }
  function removeTask(d, id) {
    var tk = todayKey();
    d.taskSeq = maxTaskNumber(d);
    d.tasks = d.tasks.filter(function (x) { return x.id !== id; });
    d.plan = d.plan.filter(function (p) { return !(p.task === id && p.date >= tk && !p.done); });
    [d.plan, d.doubts, d.notes, d.boards].forEach(function (list) { list.forEach(function (x) { if (x.task === id) x.task = ''; }); });
    d.notes.forEach(function (n) { if (n.tasks) { n.tasks = n.tasks.filter(function (k) { return k !== id; }); n.task = n.tasks[0] || ''; } });
  }
  /* totals for the seven days from weekStartKey. Work carried to a later day of the same week counts once. */
  function weekStats(d, ws) {
    var keys = [0, 1, 2, 3, 4, 5, 6].map(function (i) { return addDays(ws, i); });
    var total = 0, done = 0, unplanned = 0, reasons = {};
    var days = keys.map(function (k) {
      var items = d.plan.filter(function (p) { return p.date === k; });
      items.forEach(function (p) {
        if (!(p.carriedOn && p.carriedOn <= keys[6])) { total++; if (p.done) done++; }
        if (p.unplanned) { unplanned++; var r = p.reason || 'No reason'; reasons[r] = (reasons[r] || 0) + 1; }
      });
      return { key: k, items: items, done: items.filter(function (p) { return p.done; }).length, moved: items.filter(function (p) { return !p.done && p.carriedOn; }).length };
    });
    /* what the week held, from the stored plan rows and tagged log entries */
    var inWeek = function (iso) { var k = dayKey(new Date(iso)); return k >= keys[0] && k <= keys[6]; };
    var blocked = 0, movedOut = 0;
    (d.tasks || []).forEach(function (x) { (x.logs || []).forEach(function (g) { if (!g.at || !inWeek(g.at)) return; if (g.tag === 'Blocked') blocked++; else if (g.tag === 'Moved out of today') movedOut++; }); });
    var carried = days.reduce(function (n, x) { return n + x.moved; }, 0);
    var interruptions = Object.keys(reasons).map(function (r) { return { label: r, count: reasons[r] }; });
    if (movedOut) interruptions.push({ label: 'Taken out of today', count: movedOut });
    interruptions.sort(function (a, b) { return b.count - a.count; });
    return { keys: keys, days: days, total: total, done: done, unplanned: unplanned, reasons: reasons, carried: carried, blocked: blocked, movedOut: movedOut, interruptions: interruptions };
  }

  /* inline segments: **bold**, `code`, [[note]], #TASK-123 */
  function segs(text) {
    var out = [];
    var re = /(\*\*[^*]+\*\*|`[^`]+`|\[\[[^\]]+\]\]|#TASK-\d+)/g;
    var last = 0;
    var m;
    var s = text || '';
    while ((m = re.exec(s)) !== null) {
      if (m.index > last) out.push({ kind: 'text', text: s.slice(last, m.index) });
      var tok = m[0];
      if (tok.indexOf('**') === 0) out.push({ kind: 'bold', text: tok.slice(2, -2) });
      else if (tok.charAt(0) === '`') out.push({ kind: 'code', text: tok.slice(1, -1) });
      else if (tok.indexOf('[[') === 0) out.push({ kind: 'note', text: tok.slice(2, -2), ref: tok.slice(2, -2) });
      else out.push({ kind: 'task', text: tok.slice(1), ref: tok.slice(1) });
      last = m.index + tok.length;
    }
    if (last < s.length) out.push({ kind: 'text', text: s.slice(last) });
    if (!out.length) out.push({ kind: 'text', text: '' });
    return out;
  }

  /* the standup as separate parts (Yesterday, Today, Blockers), each with its own text */
  function standupParts(d) {
    var tk = todayKey();
    var prevKeys = {};
    d.plan.forEach(function (p) { if (p.done && p.date < tk) prevKeys[p.date] = true; });
    d.tasks.forEach(function (x) { (x.logs || []).forEach(function (g) { var k = dayKey(new Date(g.at)); if (k < tk) prevKeys[k] = true; }); });
    var keys = Object.keys(prevKeys).sort();
    var prev = keys.length ? keys[keys.length - 1] : '';
    var y = ['Yesterday' + (prev ? ' (' + fmtDay(prev) + ')' : '') + ':'];
    var did = d.plan.filter(function (p) { return p.date === prev && p.done; });
    var any = false;
    did.forEach(function (p) { y.push('- ' + p.title + (p.task ? ' (' + p.task + ')' : '')); any = true; });
    d.tasks.forEach(function (x) { (x.logs || []).forEach(function (g) { if (prev && dayKey(new Date(g.at)) === prev) { y.push('- ' + x.id + ': ' + g.text); any = true; } }); });
    if (!any) y.push('- Nothing logged');
    var t = ['Today:'];
    var todo = d.plan.filter(function (p) { return p.date === tk && !p.done; });
    if (!todo.length) t.push('- Nothing planned');
    todo.forEach(function (p) { t.push('- ' + p.title + (p.task ? ' (' + p.task + ')' : '')); });
    var bl = ['Blockers:'];
    var n = bl.length;
    d.tasks.forEach(function (x) {
      if (x.status !== 'blocked') return;
      var why = (x.logs || []).filter(function (g) { return g.tag === 'Blocked'; }).sort(function (a, b) { return a.at < b.at ? 1 : -1; })[0];
      bl.push('- ' + x.id + ' is blocked: ' + x.title + (why ? ' (' + why.text + ')' : ''));
    });
    d.doubts.forEach(function (x) { if (x.status === 'open' && x.askedTo.length) bl.push('- Waiting on ' + x.askedTo.join(', ') + ': ' + x.text); });
    if (bl.length === n) bl.push('- None');
    return [{ id: 'yesterday', title: 'Yesterday', text: y.join('\n') }, { id: 'today', title: 'Today', text: t.join('\n') }, { id: 'blockers', title: 'Blockers', text: bl.join('\n') }];
  }
  function standup(d) { return standupParts(d).map(function (p) { return p.text; }).join('\n\n'); }

  /* `address` gives the body of a note as it should stand in the exported file */
  function exportMarkdown(d, address) {
    var o = ['# Dayplait backup', '', 'Exported ' + new Date().toLocaleString('en-GB'), ''];
    var logs = d.dayLogs || {}, written = Object.keys(logs).filter(function (k) { return String(logs[k]).trim(); }).sort();
    if (written.length) {
      o.push('## Day logs', '');
      written.forEach(function (k) { o.push('### ' + fmtDay(k) + ' (' + k + ')', '', logs[k], ''); });
    }
    o.push('## Tasks', '');
    d.tasks.forEach(function (x) {
      var dt = taskDates(x).text; o.push('### ' + x.id + ' ' + x.title, '', 'Status: ' + x.status + (dt ? '  \nDates: ' + dt : '') + (x.link ? '  \nLink: ' + x.link : ''), '');
      if (x.desc) o.push(x.desc, '');
      if ((x.logs || []).length) { o.push('Progress log:'); x.logs.forEach(function (g) { o.push('- ' + fmtDateTime(g.at) + ': ' + (g.tag ? '[' + g.tag + '] ' : '') + g.text); }); o.push(''); }
    });
    o.push('## Doubts', '');
    d.doubts.forEach(function (x) {
      o.push('- [' + (x.status === 'answered' ? 'x' : ' ') + '] ' + x.text + (x.task ? ' (' + x.task + ')' : '') + (x.askedTo.length ? ', asked to ' + x.askedTo.join(', ') : '') + ', ' + fmtDateTime(x.askedAt) + (x.answer ? '\n  Answer: ' + x.answer : ''));
    });
    o.push('', '## Notes', '');
    d.notes.forEach(function (n) { o.push('### ' + n.title, '', 'Tags: ' + n.tags.join(', ') + (noteTasks(n).length ? '  \nTask: ' + noteTasks(n).join(', ') : ''), '', address ? address(n.body) : n.body, ''); });
    return o.join('\n');
  }

  /* The single export with pictures that display: on the desktop it is saved in Exports, beside Images;
     a downloaded file carries its pictures inside it. */
  function exportMarkdownFile(d) {
    var md = typeof window !== 'undefined' && window.WDNotes;
    if (!md || !md.exportBody) return Promise.resolve(exportMarkdown(d));
    if (desktopB()) return Promise.resolve(exportMarkdown(d, function (body) { return md.exportBody(body, '../'); }));
    var inside = {};
    return Promise.all(images.names({ notes: d.notes }).map(function (name) {
      return images.get(name).then(function (blob) {
        return blob && blob.arrayBuffer().then(function (buf) { inside[name] = 'data:' + IMG_TYPES[name.split('.')[1]] + ';base64,' + toBase64(buf); });
      });
    })).then(function () {
      return exportMarkdown(d, function (body) { return md.exportBody(body, function (name) { return inside[name] || 'Images/' + name; }); });
    });
  }

  /* Resolves to { ok, path?, error? }. On desktop the file goes into <storage folder>/Exports. */
  function download(name, text, mime) {
    if (typeof window !== 'undefined' && window.TauriBridge && window.TauriBridge.isTauri() && typeof window.TauriBridge.saveTextToDocuments === 'function') {
      return window.TauriBridge.saveTextToDocuments(name, text).then(function (r) { return { ok: !!r.success, path: r.path, error: r.error }; });
    }
    try {
      var blob = new Blob([text], { type: mime || 'text/plain' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      return Promise.resolve({ ok: true });
    } catch (e) { return Promise.resolve({ ok: false }); }
  }

  function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return false; }); }
    } catch (e) {}
    return Promise.resolve(false);
  }

  /* ---------- the sidebar ---------- */
  /* whether it is collapsed is a choice about this window, so it stays out of the data */
  var NKEY = 'dayplait-nav', navState = null;
  function navCollapsed() {
    if (navState === null) { try { navState = window.localStorage.getItem(NKEY) === 'collapsed'; } catch (e) { navState = false; } }
    return navState;
  }
  function setNavCollapsed(yes) {
    navState = !!yes;
    try { window.localStorage.setItem(NKEY, navState ? 'collapsed' : 'expanded'); } catch (e) {}
    hideTip();
    if (typeof document !== 'undefined' && document.documentElement) document.documentElement.classList.toggle('wd-nav-collapsed', navState);
  }
  function navVals(self, t) {
    var collapsed = navCollapsed();
    return {
      navExpanded: !collapsed,
      navToggleLabel: collapsed ? 'Expand sidebar' : 'Collapse sidebar',
      toggleNav: function () { setNavCollapsed(!navCollapsed()); self.forceUpdate(); },
      themeIcon: t.dark ? ICONS.today : ICONS.moon
    };
  }
  /* collapsed, the sidebar shows only icons, so each one names itself in a tooltip */
  function hideTip() {
    if (typeof document === 'undefined' || !document.getElementById) return;
    var tip = document.getElementById('wd-tip');
    if (tip) tip.remove();
  }
  function showTip(target) {
    var item = target && target.closest && target.closest('.app-nav [data-tip]');
    /* narrower windows have a top bar with written labels instead */
    if (!item || !navCollapsed() || !window.matchMedia('(min-width: 860px)').matches) return;
    var tip = document.getElementById('wd-tip');
    if (!tip) {
      tip = document.body.appendChild(document.createElement('div'));
      tip.id = 'wd-tip'; tip.className = 'wd-tip'; tip.setAttribute('aria-hidden', 'true');
    }
    tip.textContent = item.getAttribute('data-tip');
    var box = item.getBoundingClientRect();
    tip.style.left = box.right + 10 + 'px';
    tip.style.top = box.top + box.height / 2 + 'px';
  }

  /* a note's words as a person sees them, without formatting symbols (note-editor/markdown.mjs) */
  function noteText(body) { return typeof window !== 'undefined' && window.WDNotes ? window.WDNotes.plain(body) : String(body || ''); }
  /* opens a link from a note outside the app; resolves to { ok, reason } */
  function openLink(address) {
    var B = typeof window !== 'undefined' && window.TauriBridge;
    return B ? B.openLink(address) : Promise.resolve({ ok: false, reason: 'failed' });
  }
  /* the theme's colours, for the element that holds a note */
  function noteVars(t) {
    return '--nt-ink:' + t.ink + ';--nt-body:' + t.body + ';--nt-muted:' + t.muted + ';--nt-line:' + t.line + ';--nt-hair:' + t.hair + ';--nt-chip:' + t.chip + ';--nt-card:' + t.cardBg + ';--nt-soft:' + t.soft + ';';
  }

  /* values every page needs: the sidebar, and the quick capture and search dialog */
  function captureVals(self, d, t) {
    var cap = self.state.cap || { open: false, tab: 'capture', kind: 'doubt', text: '', to: '', task: '', learning: false, msg: '', q: '' };
    function set(p) { self.setState({ cap: Object.assign({}, cap, p) }); }
    var on = 'height:32px;padding:0 14px;border-radius:6px;border:0;background:' + t.btn + ';color:' + t.btnInk + ';font-family:Inter,sans-serif;font-size:13px;font-weight:500;cursor:pointer;';
    var off = 'height:32px;padding:0 13px;border-radius:6px;border:1px solid ' + t.line + ';background:transparent;color:' + t.ink + ';font-family:Inter,sans-serif;font-size:13px;font-weight:500;cursor:pointer;';
    var kinds = [['doubt', 'Doubt'], ['note', 'Note'], ['log', 'Progress log'], ['unplanned', 'Unplanned'], ['task', 'Task']];
    var q = cap.q.trim().toLowerCase();
    var results = [];
    if (q) {
      var push = function (kind, title, sub, page, href, id) {
        if (results.length < 12) results.push({ kind: kind, title: title, sub: sub, href: href, go: function () { setFocus(page, id); } });
      };
      d.tasks.forEach(function (x) {
        var hay = (x.id + ' ' + x.title + ' ' + (x.desc || '')).toLowerCase();
        if (hay.indexOf(q) >= 0) push('Task', x.id + ' ' + x.title, STATUS_LABEL[x.status], 'task', 'Task.dc.html', x.id);
        (x.logs || []).forEach(function (g) { if (g.text.toLowerCase().indexOf(q) >= 0) push('Log', g.text, x.id + ', ' + fmtDateTime(g.at), 'task', 'Task.dc.html', x.id); });
      });
      d.doubts.forEach(function (x) {
        if ((x.text + ' ' + (x.answer || '') + ' ' + x.askedTo.join(' ')).toLowerCase().indexOf(q) >= 0) push('Doubt', x.text, (x.askedTo.join(', ') || 'Not asked yet') + ', ' + ageLabel(x.askedAt), x.task ? 'task' : 'doubts', x.task ? 'Task.dc.html' : 'Doubts.dc.html', x.task || x.id);
      });
      d.notes.forEach(function (n) {
        if ((n.title + ' ' + noteText(n.body) + ' ' + n.tags.join(' ')).toLowerCase().indexOf(q) >= 0) push('Note', n.title, n.tags.join(', '), 'notes', 'Notes.dc.html', n.id);
      });
      d.boards.forEach(function (b) {
        if ((b.name + ' ' + b.els.map(function (e) { return e.text; }).join(' ')).toLowerCase().indexOf(q) >= 0) push('Board', b.name, 'Canvas', 'canvas', 'Canvas.dc.html', b.id);
      });
    }
    return Object.assign(navVals(self, t), {
      capOpen: cap.open,
      isCapture: cap.tab === 'capture',
      isSearch: cap.tab === 'search',
      openCap: () => set({ open: true, tab: 'capture', msg: '' }),
      openSearch: () => set({ open: true, tab: 'search', msg: '' }),
      closeCap: () => set({ open: false }),
      stopClick: (ev) => { if (ev && ev.stopPropagation) ev.stopPropagation(); },
      capTabs: [['capture', 'Capture'], ['search', 'Search']].map(function (x) { return { label: x[1], on: cap.tab === x[0], style: cap.tab === x[0] ? on : off, pick: function () { set({ tab: x[0], msg: '' }); } }; }),
      capKinds: kinds.map(function (k) { return { label: k[1], on: cap.kind === k[0], style: cap.kind === k[0] ? on : off, pick: function () { set({ kind: k[0], msg: '' }); } }; }),
      capText: cap.text,
      onCapText: (ev) => set({ text: ev.target.value }),
      capTo: cap.to,
      onCapTo: (ev) => set({ to: ev.target.value }),
      capTask: cap.task,
      onCapTask: (ev) => set({ task: ev.target.value }),
      capLearning: cap.learning,
      onCapLearning: (ev) => set({ learning: ev.target.checked }),
      capMsg: cap.msg,
      showTo: cap.kind === 'doubt' || cap.kind === 'unplanned',
      capToPlaceholder: cap.kind === 'unplanned' ? 'Reason (Urgent, Meeting, Helping someone)' : 'Ask whom (Ravi, Priya), or leave empty',
      capToLabel: cap.kind === 'unplanned' ? 'Reason' : 'Ask whom',
      showLearning: cap.kind === 'doubt',
      showTask: cap.kind === 'doubt' || cap.kind === 'log' || cap.kind === 'note',
      capTaskOpts: d.tasks.map(function (x) { return { id: x.id, label: x.id + ' ' + x.title }; }),
      capPlaceholder: cap.kind === 'doubt' ? 'What are you unsure about?' : cap.kind === 'note' ? 'Note title' : cap.kind === 'log' ? 'What progress did you make?' : cap.kind === 'unplanned' ? 'What came up?' : 'Task title',
      submitCap: (ev) => {
        if (ev && ev.preventDefault) ev.preventDefault();
        var v = cap.text.trim();
        if (!v) { set({ msg: 'Type something first.' }); return; }
        var nowIso = new Date().toISOString();
        if (cap.kind === 'doubt') addDoubt(d, v, cap.task, cap.learning, people(cap.to));
        else if (cap.kind === 'note') d.notes.unshift({ id: uid('n'), title: v, tags: [], task: cap.task, pinned: false, body: '', createdAt: nowIso, updatedAt: nowIso });
        else if (cap.kind === 'log') {
          var tk = d.tasks.find(function (x) { return x.id === cap.task; });
          if (!tk) { set({ msg: 'Pick a task for the log.' }); return; }
          if (!tk.logs) tk.logs = [];
          tk.logs.unshift({ id: uid('l'), at: nowIso, text: v });
        } else if (cap.kind === 'unplanned') addUnplanned(d, v, cap.to);
        else addTask(d, v);
        save();
        set({ text: '', to: '', msg: cap.kind === 'unplanned' ? 'Added to today.' : 'Added.' });
        self.forceUpdate();
      },
      searchQ: cap.q,
      onSearchQ: (ev) => set({ q: ev.target.value }),
      results: results,
      noResults: !!q && results.length === 0,
      dialogKey: (ev) => { if (ev.key === 'Escape') set({ open: false }); },
      rootKey: (ev) => {
        if ((ev.ctrlKey || ev.metaKey) && (ev.key === 'k' || ev.key === 'K')) { ev.preventDefault(); set({ open: true, tab: 'capture', msg: '' }); }
        else if ((ev.ctrlKey || ev.metaKey) && (ev.key === 'f' || ev.key === 'F') && ev.shiftKey) { ev.preventDefault(); set({ open: true, tab: 'search', msg: '' }); }
      },
      capYes: true
    });
  }



  /* ---------- task dates ---------- */
  /* { text: 'Tue 25 Nov' | 'Tue 25 Nov to Fri 28 Nov' | '', state: 'overdue' | 'today' | 'soon' | '', label: 'Overdue' | 'Due today' | ... } */
  function taskDates(t) {
    var none = { text: '', state: '', label: '' }, tk = todayKey();
    if (!t) return none;
    var mode = t.dateMode, a = mode === 'range' ? t.start : t.date, b = mode === 'range' ? (t.end || t.start) : t.date;
    if ((mode !== 'single' && mode !== 'range') || !a) return none;
    var text = mode === 'range' && b && b !== a ? fmtDay(a) + ' to ' + fmtDay(b) : fmtDay(a);
    var state = '', label = '';
    if (t.status !== 'done') {
      if (b < tk) { state = 'overdue'; label = 'Overdue'; }
      else if (b === tk) { state = 'today'; label = mode === 'range' && a !== b ? 'Ends today' : 'Due today'; }
      else if (mode === 'range' && a <= tk) { state = 'soon'; label = 'In progress window'; }
      else if (a === addDays(tk, 1)) { state = 'soon'; label = mode === 'range' ? 'Starts tomorrow' : 'Due tomorrow'; }
    }
    return { text: text, state: state, label: label };
  }
  var TAG_BG = { 'Started': '#a8c8e8', 'Blocked': '#f4c5a8', 'Unblocked': '#a7e5d3', 'Done': '#b6e0b6', 'Reopened': '#f0e0a0', 'Moved out of today': '#c8b8e0', 'Progress': '#e7e5e4' };

  /* ---------- a dialog that insists on a reason ---------- */
  /* WD.askReason({ title, message, confirmLabel, placeholder }) -> Promise<string | null>   (null = cancelled) */
  function askReason(o) {
    return new Promise(function (resolve) {
      var prev = document.activeElement, ov = document.createElement('div');
      ov.className = 'wd-ask'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', 'wd-ask-title');
      ov.innerHTML = '<div class="wd-ask-card"><h2 id="wd-ask-title"></h2><p class="wd-ask-sub"></p>' +
        '<label for="wd-ask-text">Reason <span>(required)</span></label><textarea id="wd-ask-text" rows="4"></textarea>' +
        '<p class="wd-ask-hint">This is saved in the task\'s progress log.</p>' +
        '<div class="wd-ask-actions"><button type="button" class="wd-ask-cancel">Cancel</button><button type="button" class="wd-ask-ok" disabled></button></div></div>';
      ov.querySelector('h2').textContent = o.title || 'Add a reason';
      ov.querySelector('.wd-ask-sub').textContent = o.message || '';
      var ta = ov.querySelector('textarea'), ok = ov.querySelector('.wd-ask-ok'), cancel = ov.querySelector('.wd-ask-cancel');
      ta.placeholder = o.placeholder || 'Write the reason here';
      /* optional ready-made reasons (o.suggestions): choosing one fills the box */
      if (o.suggestions && o.suggestions.length) {
        var chips = document.createElement('div'); chips.className = 'wd-ask-chips'; chips.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:8px';
        o.suggestions.forEach(function (label) {
          var c = document.createElement('button'); c.type = 'button'; c.className = 'wd-ask-cancel'; c.textContent = label; c.style.minHeight = '44px';
          c.addEventListener('click', function () { ta.value = label; ok.disabled = false; ta.focus(); });
          chips.appendChild(c);
        });
        ta.parentNode.insertBefore(chips, ta.nextSibling);
      }
      ok.textContent = o.confirmLabel || 'Confirm';
      function close(v) { document.removeEventListener('keydown', onKey, true); ov.remove(); try { if (prev && prev.focus) prev.focus(); } catch (e) {} resolve(v); }
      function submit() { var v = ta.value.trim(); if (v) close(v); }
      function onKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(null); }
        else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); }
        else if (e.key === 'Tab') {
          var f = [ta].concat([].slice.call(ov.querySelectorAll('.wd-ask-chips button')), [cancel, ok]).filter(function (x) { return !x.disabled; }), i = f.indexOf(document.activeElement);
          e.preventDefault(); f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
        }
      }
      ta.addEventListener('input', function () { ok.disabled = !ta.value.trim(); });
      ok.addEventListener('click', submit);
      cancel.addEventListener('click', function () { close(null); });
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(ov);
      setTimeout(function () { ta.focus(); }, 0);
    });
  }

  /* WD.confirm({ title, message, confirmLabel }) -> Promise<boolean> */
  function confirmDialog(o) {
    return new Promise(function (resolve) {
      if (document.querySelector('.wd-ask')) { resolve(false); return; }
      var prev = document.activeElement, ov = el('div', 'wd-ask'), card = el('div', 'wd-ask-card');
      ov.setAttribute('role', 'alertdialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', 'wd-ask-title');
      var h = el('h2', '', o.title || 'Are you sure?'); h.id = 'wd-ask-title';
      card.appendChild(h);
      if (o.message) card.appendChild(el('p', 'wd-ask-sub', o.message));
      function close(v) { document.removeEventListener('keydown', onKey, true); ov.remove(); try { if (prev && prev.focus) prev.focus(); } catch (e) {} resolve(v); }
      var cancel = button('Cancel', 'wd-ask-cancel', function () { close(false); });
      var ok = button(o.confirmLabel || 'Delete', 'wd-ask-ok', function () { close(true); });
      var row = el('div', 'wd-ask-actions'); row.appendChild(cancel);
      /* an optional middle choice (o.alternateLabel) resolves 'alt'; Escape and Cancel still resolve false */
      var alt = o.alternateLabel ? button(o.alternateLabel, 'wd-ask-cancel', function () { close('alt'); }) : null;
      if (alt) row.appendChild(alt);
      row.appendChild(ok); card.appendChild(row);
      var ring = alt ? [cancel, alt, ok] : [cancel, ok];
      function onKey(e) {
        e.stopPropagation();
        if (e.key === 'Escape') { e.preventDefault(); close(false); }
        else if (e.key === 'Tab') { e.preventDefault(); var at = ring.indexOf(document.activeElement); ring[(at + (e.shiftKey ? ring.length - 1 : 1)) % ring.length].focus(); }
      }
      document.addEventListener('keydown', onKey, true);
      ov.appendChild(card); document.body.appendChild(ov);
      setTimeout(function () { cancel.focus(); }, 0);
    });
  }

  /* ---------- pictures on canvas boards and in notes ----------
     Each is stored once, named by its content, outside the data file: in <storage folder>/Images on the
     desktop and in IndexedDB in a browser. They are never deleted, so old backups keep working. */
  var IMG_TYPES = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp' };
  var IMG_NAME = /^[a-f0-9]{32,64}\.(png|jpg|gif|webp|svg|bmp)$/;
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join(''); }
  function toBase64(buf) { var u = new Uint8Array(buf), s = ''; for (var i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); }
  function fromBase64(text) { var s = atob(text), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; }
  function browserImages(mode, run) {
    return new Promise(function (resolve, reject) {
      var open = indexedDB.open('dayplait-images', 1);
      open.onupgradeneeded = function () { open.result.createObjectStore('files'); };
      open.onerror = function () { reject(open.error); };
      open.onsuccess = function () {
        var db = open.result, tx = db.transaction('files', mode), req = run(tx.objectStore('files'));
        tx.oncomplete = function () { db.close(); resolve(req.result); };
        tx.onerror = tx.onabort = function () { db.close(); reject(tx.error); };
      };
    });
  }
  function storeImage(name, buf) {
    var B = desktopB();
    if (B) return B.saveImage(name, toBase64(buf));
    return browserImages('readwrite', function (s) { return s.put(new Blob([buf], { type: IMG_TYPES[name.split('.')[1]] }), name); });
  }
  /* ---------- checking a picture file ----------
     Used for canvas boards and notes. */
  var MAX_PICTURE = 20 * 1024 * 1024;
  function isPictureFile(file) { return /^image\//.test(file.type || '') || /\.(png|jpe?g|gif|webp|svg|bmp|avif|heic|heif|tiff?|ico)$/i.test(file.name || ''); }
  function sniff(bytes) {
    function at(i, text) { for (var k = 0; k < text.length; k++) if (bytes[i + k] !== text.charCodeAt(k)) return false; return true; }
    if (at(0, '\x89PNG')) return 'png'; if (at(0, '\xff\xd8\xff')) return 'jpg'; if (at(0, 'GIF8')) return 'gif';
    if (at(0, 'RIFF') && at(8, 'WEBP')) return 'webp'; if (at(0, 'BM')) return 'bmp';
    return '';
  }
  function decode(blob) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(blob);
      img.onload = function () { URL.revokeObjectURL(url); if (img.naturalWidth && img.naturalHeight) resolve(img); else reject(new Error('empty')); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('unreadable')); };
      img.src = url;
    });
  }
  /* an SVG is given a width, height and viewBox, so it keeps its shape and scales when resized */
  var ACTIVE = /<script[\s\S]*?(<\/script\s*>|\/>)|\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi;
  function stripActive(source) { return String(source).replace(ACTIVE, ''); }
  function prepareSvg(source) {
    /* removed from the text first, so nothing active is ever parsed; anything left is removed below */
    var text = stripActive(source);
    var doc = new DOMParser().parseFromString(text, 'image/svg+xml'), svg = doc.documentElement;
    if (!svg || svg.localName !== 'svg' || doc.getElementsByTagName('parsererror').length) return Promise.reject(new Error('unreadable'));
    Array.prototype.slice.call(doc.getElementsByTagName('*')).forEach(function (n) {
      if (n.localName === 'script') { n.remove(); return; }
      Array.prototype.slice.call(n.attributes).forEach(function (a) { if (/^on/i.test(a.localName)) n.removeAttributeNode(a); });
    });
    function length(v) { var m = /^\s*(\d*\.?\d+)(px)?\s*$/.exec(v || ''); return m ? +m[1] : 0; }
    var vb = String(svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number), ok = vb.length === 4 && vb.every(isFinite) && vb[2] > 0 && vb[3] > 0;
    var w = length(svg.getAttribute('width')), h = length(svg.getAttribute('height'));
    if (ok) { if (!w && !h) { w = vb[2]; h = vb[3]; } else if (!w) w = h * vb[2] / vb[3]; else if (!h) h = w * vb[3] / vb[2]; }
    else { w = w || 300; h = h || 150; svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h); }
    svg.setAttribute('width', w); svg.setAttribute('height', h);
    var blob = new Blob([new XMLSerializer().serializeToString(doc)], { type: 'image/svg+xml' });
    return decode(blob).then(function () { return { blob: blob, ext: 'svg', w: w, h: h }; });
  }
  /* -> { blob, ext, w, h }. Kinds every system can show are kept as they are; others become PNG. */
  function preparePicture(file) {
    return file.slice(0, 16).arrayBuffer().then(function (head) {
      var ext = sniff(new Uint8Array(head));
      if (!ext && (/svg/.test(file.type || '') || /\.svg$/i.test(file.name || ''))) return file.text().then(prepareSvg);
      return decode(file).then(function (img) {
        var w = img.naturalWidth, h = img.naturalHeight;
        if (ext) return { blob: file, ext: ext, w: w, h: h };
        var c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0);
        return new Promise(function (resolve, reject) { c.toBlob(function (b) { if (b) resolve({ blob: b, ext: 'png', w: w, h: h }); else reject(new Error('unreadable')); }, 'image/png'); });
      });
    });
  }
  var images = {
    MAX: MAX_PICTURE,
    valid: function (name) { return IMG_NAME.test(name); },
    isPicture: isPictureFile,
    /* resolves to { blob, ext, w, h }; rejects for a file that is too large or cannot be read */
    prepare: function (file) {
      if (file.size > MAX_PICTURE) return Promise.reject(Object.assign(new Error('too large'), { tooLarge: true }));
      return preparePicture(file);
    },
    strip: stripActive,
    /* save a picture of one of the types above; resolves to its name */
    put: function (blob, ext) {
      return blob.arrayBuffer().then(function (buf) {
        return crypto.subtle.digest('SHA-256', buf).then(function (digest) {
          var name = hex(digest) + '.' + ext;
          return storeImage(name, buf).then(function () { return name; });
        });
      });
    },
    /* resolves to the picture, or null if there is none */
    get: function (name) {
      if (!IMG_NAME.test(name)) return Promise.resolve(null);
      var B = desktopB();
      var got = B ? B.readImage(name).then(function (buf) { return new Blob([buf], { type: IMG_TYPES[name.split('.')[1]] }); })
        : browserImages('readonly', function (s) { return s.get(name); });
      return got.then(function (blob) { return blob || null; }, function () { return null; });
    },
    /* the names used anywhere in the data */
    names: function (d) {
      var seen = {};
      var trashed = objs(d && d.trash).filter(function (t) { return t.kind === 'board' && isObj(t.item); }).map(function (t) { return t.item; }).concat(objs(d && d.archive).filter(function (t) { return t.kind === 'board' && isObj(t.item); }).map(function (t) { return t.item; }));
      objs(d && d.boards).concat(objs(d && d.templates), trashed).forEach(function (b) { objs(b.els).forEach(function (e) { if (e.type === 'image' && IMG_NAME.test(e.asset)) seen[e.asset] = 1; }); });
      objs(d && d.notes).concat(objs(d && d.archive).filter(function (t) { return t.kind === 'note' && isObj(t.item); }).map(function (t) { return t.item; })).forEach(function (n) {
        String(n.body || '').replace(/\]\(Images\/([a-f0-9]{32,64}\.(?:png|jpg|gif|webp|svg|bmp))/g, function (all, name) { seen[name] = 1; return all; });
      });
      return Object.keys(seen);
    },
    /* { name: base64 } for every picture the data uses, to put in a backup or board file */
    pack: function (d) {
      var out = {};
      return Promise.all(images.names(d).map(function (name) {
        return images.get(name).then(function (blob) { return blob && blob.arrayBuffer().then(function (buf) { out[name] = toBase64(buf); }); });
      })).then(function () { return out; });
    },
    unpack: function (map) {
      var names = isObj(map) ? Object.keys(map).filter(function (n) { return IMG_NAME.test(n) && typeof map[n] === 'string'; }) : [];
      return names.reduce(function (done, name) { return done.then(function () { return storeImage(name, fromBase64(map[name])); }); }, Promise.resolve());
    }
  };

  /* ---------- Excalidraw libraries (.excalidrawlib) ---------- */
  var LKEY = 'dayplait-libs-v1';
  function parseLib(name, text) {
    var o;
    try { o = JSON.parse(text); } catch (e) { return null; }
    var raw = o && Array.isArray(o.libraryItems) ? o.libraryItems : o && Array.isArray(o.library) ? o.library : null;
    if (!raw) return null;
    var items = [];
    raw.forEach(function (it, i) {
      var els = Array.isArray(it) ? it : (it && it.elements);
      if (Array.isArray(els) && els.length) items.push({ id: (it && it.id) || ('i' + i), name: (it && !Array.isArray(it) && it.name) || '', elements: els });
    });
    return { name: name, items: items };
  }
  function localLibs() { try { return JSON.parse(window.localStorage.getItem(LKEY) || '{}') || {}; } catch (e) { return {}; } }
  /* libraries that ship inside the app (see libraries/index.json); read once, then kept in memory */
  var builtinP = null;
  function builtinLibs() {
    if (builtinP) return builtinP;
    builtinP = fetch('./libraries/index.json').then(function (r) { if (!r.ok) throw new Error('no index'); return r.json(); }).then(function (idx) {
      return Promise.all(idx.map(function (x) {
        return fetch('./libraries/' + encodeURIComponent(x.file)).then(function (r) { return r.ok ? r.text() : ''; }).then(function (text) {
          var name = x.file.replace(/\.(excalidrawlib|json)$/i, ''), lib = text ? parseLib(name, text) : null;
          if (lib) { lib.title = x.title || name; lib.builtin = true; }
          return lib;
        }, function () { return null; });
      }));
    }).then(function (arr) { return arr.filter(function (l) { return l && l.items.length; }); }, function () { return []; });
    return builtinP;
  }
  var libs = {
    parse: parseLib,
    /* built-in libraries first, then the ones you added. A library you imported replaces a built-in one with the same name. */
    list: function () {
      var b = desktopB();
      var mine = b ? b.listLibraries().then(function (arr) { return arr.map(function (f) { return parseLib(f.name, f.text); }).filter(function (l) { return l && l.items.length; }); })
        : Promise.resolve(Object.keys(localLibs()).sort().map(function (k) { return parseLib(k, localLibs()[k]); }).filter(function (l) { return l && l.items.length; }));
      return Promise.all([builtinLibs(), mine]).then(function (r) {
        var names = {}; r[1].forEach(function (l) { names[l.name.toLowerCase()] = 1; l.title = l.name; });
        return r[0].filter(function (l) { return !names[l.name.toLowerCase()]; }).concat(r[1]);
      });
    },
    importText: function (fileName, text) {
      var name = String(fileName || 'Library').replace(/\.(excalidrawlib|json)$/i, '').trim() || 'Library';
      var lib = parseLib(name, text);
      if (!lib || !lib.items.length) return Promise.reject(new Error('That file does not contain any library items.'));
      var b = desktopB();
      if (b) return b.saveLibrary(name, text).then(function () { return { name: name, count: lib.items.length }; });
      var m = localLibs(); m[name] = text;
      try { window.localStorage.setItem(LKEY, JSON.stringify(m)); } catch (e) { return Promise.reject(new Error('Browser storage is full or blocked.')); }
      return Promise.resolve({ name: name, count: lib.items.length });
    },
    importFiles: function (files) {
      var jobs = Array.prototype.slice.call(files || []).map(function (file) {
        return new Promise(function (resolve) {
          var r = new FileReader();
          r.onload = function () { libs.importText(file.name, String(r.result)).then(function (x) { resolve({ ok: true, name: x.name, count: x.count }); }, function (err) { resolve({ ok: false, file: file.name, error: String(err && err.message || err) }); }); };
          r.onerror = function () { resolve({ ok: false, file: file.name, error: 'Could not read the file.' }); };
          r.readAsText(file);
        });
      });
      return Promise.all(jobs);
    },
    remove: function (name) {
      var b = desktopB();
      if (b) return b.deleteLibrary(name);
      var m = localLibs(); delete m[name];
      try { window.localStorage.setItem(LKEY, JSON.stringify(m)); } catch (e) {}
      return Promise.resolve();
    },
    dir: function () {
      var b = desktopB();
      if (!b) return Promise.resolve('');
      return b.storageInfo().then(function (i) { return i.dir.replace(/[\\/]+$/, '') + '/Libraries'; }).catch(function () { return ''; });
    }
  };

  /* toast(message, action): `action` is { label, run }, shown as a button that stays for 10 seconds */
  /* Personal display settings (sidebar width, zoom sensitivity, which sections are open). They live beside the data
     in browser storage, never in the data file. A missing, wrongly typed or out of range value gives the fallback. */
  function pref(key, fallback, min, max) {
    try {
      var raw = window.localStorage.getItem(key);
      if (raw === null) return fallback;
      var v = JSON.parse(raw);
      if (typeof v !== typeof fallback) return fallback;
      if (typeof v === 'number' && (!isFinite(v) || (min !== undefined && v < min) || (max !== undefined && v > max))) return fallback;
      return v;
    } catch (e) { return fallback; }
  }
  function setPref(key, value) { try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (e) {} }
  /* Spell check. One rule for every page: a text field is prose (checked) unless it, or something around it, carries
     data-nospell. With the setting off nothing is checked. The browser or desktop web view does the checking. */
  function spellcheckOn() { return pref('wd-spellcheck', true) !== false; }
  var FIELDS = 'input, textarea, [contenteditable]';
  var PLAIN_INPUT = /^(text|search|)$/;
  function spellField(f) {
    if (f.tagName === 'INPUT' && !PLAIN_INPUT.test((f.getAttribute('type') || '').toLowerCase())) return false;
    if (f.hasAttribute('contenteditable') && /^false$/i.test(f.getAttribute('contenteditable'))) return false;
    return true;
  }
  function applySpellcheck(root) {
    try {
      if (!root || !root.querySelectorAll) return;
      var on = spellcheckOn(), list = Array.prototype.slice.call(root.querySelectorAll(FIELDS));
      if (root.matches && root.matches(FIELDS)) list.unshift(root);
      list.forEach(function (f) {
        if (!spellField(f)) return;
        var prose = on && !(f.closest && f.closest('[data-nospell]'));
        var v = prose ? 'true' : 'false';
        if (f.getAttribute('spellcheck') !== v) f.setAttribute('spellcheck', v);
      });
    } catch (e) {}
  }
  function setSpellcheck(on) { setPref('wd-spellcheck', !!on); if (typeof document !== 'undefined') applySpellcheck(document.body); }
  try {
    if (typeof document !== 'undefined' && typeof MutationObserver === 'function') {
      var watchSpell = function () {
        applySpellcheck(document.body);
        new MutationObserver(function (list) {
          list.forEach(function (m) { if (m.type === 'childList') Array.prototype.forEach.call(m.addedNodes, function (n) { if (n.nodeType === 1) applySpellcheck(n); }); });
          list.forEach(function (m) { if (m.type === 'attributes' && m.target.nodeType === 1) applySpellcheck(m.target); });
        }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['contenteditable'] });
      };
      if (document.body) watchSpell(); else document.addEventListener('DOMContentLoaded', watchSpell);
    }
  } catch (e) {}
  /* The tasks the Tasks page tucks into "Older tasks": every finished task, and the open ones beyond the `keep`
     most recent by latest activity (the newest log entry, otherwise when it was made). Nothing is stored. */
  function lastActivity(t) { var m = Date.parse(t.createdAt) || 0; (t.logs || []).forEach(function (g) { var a = Date.parse(g.at) || 0; if (a > m) m = a; }); return m; }
  function olderTasks(tasks, keep) {
    var limit = keep === undefined ? 20 : keep, older = {};
    tasks.filter(function (t) { return t.status === 'done'; }).forEach(function (t) { older[t.id] = 1; });
    tasks.filter(function (t) { return t.status !== 'done'; })
      .sort(function (a, b) { return lastActivity(b) - lastActivity(a) || taskNumber(b.id) - taskNumber(a.id); })
      .slice(limit).forEach(function (t) { older[t.id] = 1; });
    return Object.keys(older);
  }
  /* What a collection holds, and deleting one: nothing in it is ever deleted, its boards and notes just lose it. */
  function collectionUse(kind, id) {
    var d = load();
    return kind === 'boards' ? { boards: d.boards.filter(function (b) { return b.collection === id; }).length, notes: 0 }
      : { boards: 0, notes: d.notes.filter(function (n) { return n.collection === id; }).length };
  }
  function deleteCollection(kind, id) {
    var d = load();
    if (kind === 'boards') {
      d.boardCollections = d.boardCollections.filter(function (c) { return c.id !== id; });
      d.boards.forEach(function (b) { if (b.collection === id) b.collection = ''; });
    } else {
      d.collections = d.collections.filter(function (c) { return c.id !== id; });
      d.notes.forEach(function (n) { if (n.collection === id) n.collection = ''; });
    }
    save();
  }
  function toast(msg, action) {
    try {
      var old = document.getElementById('wd-toast'); if (old) old.remove();
      var t = document.createElement('div'); t.id = 'wd-toast'; t.setAttribute('role', 'status'); t.textContent = msg;
      t.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2000;background:#292524;color:#fff;padding:10px 16px;border-radius:10px;font:14px Inter,sans-serif;max-width:90vw;box-shadow:0 8px 24px rgba(0,0,0,.3)';
      if (action) {
        var b = document.createElement('button'); b.type = 'button'; b.textContent = action.label;
        b.style.cssText = 'margin-left:14px;background:transparent;color:#fff;border:1px solid #a8a29e;border-radius:6px;padding:4px 10px;font:inherit;cursor:pointer;';
        b.addEventListener('click', function () { t.remove(); action.run(); });
        t.appendChild(b);
      }
      document.body.appendChild(t); setTimeout(function () { if (t.parentNode) t.remove(); }, action ? 10000 : 4000);
    } catch (e) {}
  }
  /* archive from a page: moves the item, saves, and offers Undo. `after` redraws the page. */
  function archiveNow(kind, id, after) {
    var d = load(), r = archiveItem(d, kind, id);
    if (!r.ok) return false;
    var entry = d.archive.filter(function (a) { return a.kind === kind && a.item && a.item.id === id; }).pop();
    save();
    var again = function () { if (after) after(); };
    again();
    toast(r.count > 1 ? 'Archived ' + r.count + ' items together. Find them in Archive.' : 'Archived. Find it in Archive.', { label: 'Undo', run: function () {
      var d2 = load(); if (entry) unarchiveItem(d2, entry.id); save(); again();
    } });
    return true;
  }
  function hasFiles(e) { return !!(e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0); }
  /* a web address dropped anywhere but into something being typed in would open it in place of the app */
  function strayAddress(e) {
    var types = (e.dataTransfer && e.dataTransfer.types) || [];
    if (hasFiles(e) || Array.prototype.indexOf.call(types, 'text/uri-list') < 0) return false;
    return !(e.target && e.target.closest && e.target.closest('input, textarea, [contenteditable="true"]'));
  }
  /* Never let a dropped file navigate the app away. On pages other than the canvas, a dropped library is just stored. */
  try {
    window.addEventListener('dragover', function (e) { if (hasFiles(e) || strayAddress(e)) e.preventDefault(); });
    window.addEventListener('drop', function (e) {
      if (strayAddress(e)) { e.preventDefault(); return; }
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e._wdHandled) return;
      libs.importFiles(e.dataTransfer.files).then(function (res) {
        var ok = res.filter(function (r) { return r.ok; });
        if (ok.length) toast('Imported ' + ok.map(function (r) { return r.name + ' (' + r.count + ')'; }).join(', ') + '. Open Canvas, then Library, to use ' + (ok.length > 1 ? 'them' : 'it') + '.');
        else if (/^image\//.test((e.dataTransfer.files[0] || {}).type || '')) toast('To add a picture, drop it on a note, or open Canvas and drop it there.');
        else toast('Could not import: ' + (res[0] ? res[0].error : 'no file'));
      });
    });
  } catch (e) {}

  window.WD = {
    load: load, save: save, uid: uid, onChange: onChange, isDark: isDark, theme: theme, nav: nav,
    PILL: PILL, STATUS_LABEL: STATUS_LABEL, noteTasks: noteTasks, groupOpenByPerson: groupOpenByPerson, checkExternal: checkExternal, agent: agent, nextTaskId: nextTaskId, addPlanItem: addPlanItem, addUnplanned: addUnplanned, addTask: addTask, addDoubt: addDoubt, answerDoubt: answerDoubt, markNudged: markNudged, addSubtask: addSubtask, moveOutOfToday: moveOutOfToday, logStatus: logStatus, setTaskStatus: setTaskStatus, removeTask: removeTask,
    dayKey: dayKey, todayKey: todayKey, addDays: addDays, keyToDate: keyToDate, fmtDay: fmtDay, fmtLong: fmtLong, fmtDateTime: fmtDateTime,
    ageDays: ageDays, ageLabel: ageLabel, weekStart: weekStart, clone: clone,
    PRIORITY: PRIORITY, priorityGroup: priorityGroup, setRatings: setRatings, groupCounts: groupCounts, doneInWeek: doneInWeek, rating: rating,
    setFocus: setFocus, takeFocus: takeFocus, navCollapsed: navCollapsed, setNavCollapsed: setNavCollapsed, people: people, setTaskStatus: setTaskStatus, logStatus: logStatus, lastAsk: lastAsk, carriedFrom: carriedFrom, keepAnswerAsNote: keepAnswerAsNote, keepAnswerInLog: keepAnswerInLog, removeTask: removeTask, weekStats: weekStats,
    migrate: migrate,
    doubtStale: doubtStale, doubtBucket: doubtBucket, nudgeText: nudgeText,
    trashItem: trashItem, restoreItem: restoreItem, archive: archiveItem, archiveNow: archiveNow, unarchive: unarchiveItem, archivedItems: archivedItems, archivedTask: archivedTask, taskRef: taskRef, purgeArchived: purgeArchived, purgeTrash: purgeTrash, taskRefs: taskRefs, agentCollection: agentCollection,
    isBackup: isBackup, images: images, confirm: confirmDialog, flush: flush, status: status, recover: recover, snapshot: snapshot, noteEditorReady: noteEditorReady, collectionUse: collectionUse, deleteCollection: deleteCollection, pref: pref, setPref: setPref, spellcheckOn: spellcheckOn, setSpellcheck: setSpellcheck, applySpellcheck: applySpellcheck, olderTasks: olderTasks, noteText: noteText, noteVars: noteVars, openLink: openLink, segs: segs, standup: standup, standupParts: standupParts,
    exportMarkdown: exportMarkdown, exportMarkdownFile: exportMarkdownFile, download: download, taskDates: taskDates, TAG_BG: TAG_BG, askReason: askReason, libs: libs, toast: toast, reloadFromStorage: reloadFromStorage, resetAll: resetAll, copyText: copyText, captureVals: captureVals, replaceAll: replaceAll,
    exportNotesToFolder: function () {
      if (typeof window !== 'undefined' && window.TauriBridge && typeof window.TauriBridge.exportNotesToMarkdownFolder === 'function') {
        return window.TauriBridge.exportNotesToMarkdownFolder(mem ? mem.notes : []);
      }
      return Promise.resolve({ success: false, message: 'Available in Desktop app mode' });
    },
    isDesktop: function () {
      return typeof window !== 'undefined' && !!(window.TauriBridge && window.TauriBridge.isTauri());
    }
  };
})();

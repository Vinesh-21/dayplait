(function () {
  var KEY = 'workday-store-v1';
  var mem = null;
  var subs = [];

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayKey(date) { var d = date || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function todayKey() { return dayKey(new Date()); }
  function keyToDate(key) { var p = key.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(key, n) { var d = keyToDate(key); d.setDate(d.getDate() + n); return dayKey(d); }
  function fmtDay(key) { try { return keyToDate(key).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); } catch (e) { return key; } }
  function fmtLong(key) { try { return keyToDate(key).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }); } catch (e) { return key; } }
  function fmtDateTime(iso) { try { return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function isoDaysAgo(n) { return new Date(Date.now() - n * 86400000).toISOString(); }
  function ageDays(iso) { var t = new Date(iso).getTime(); if (isNaN(t)) return 0; return Math.floor((Date.now() - t) / 86400000); }
  function ageLabel(iso) { var n = ageDays(iso); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago'; }
  function uid(p) { return p + Math.random().toString(36).slice(2, 8); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function weekStart(key) { var d = keyToDate(key); var wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return dayKey(d); }

  function makeSeed() {
    var tk = todayKey();
    return {
      v: 2,
      dark: null,
      dayLogs: {},
      reviewSample: false,
      focus: null,
      tasks: [
        { id: 'TASK-118', title: 'Review PR for payment webhook', status: 'done', link: '', desc: 'Check idempotency keys and the retry path on the webhook handler.', createdAt: isoDaysAgo(6), logs: [] },
        { id: 'TASK-119', title: 'Update API docs for retry config', status: 'in-progress', link: '', desc: 'Document the new retry settings once #TASK-123 is settled.', createdAt: isoDaysAgo(5), logs: [] },
        { id: 'TASK-123', title: 'Fix Kafka consumer retry', status: 'in-progress', link: 'jira/PAY-4821', desc: 'The consumer retries a failed message twice before moving it to the dead letter topic. Expected one retry. Config lives in the consumer factory and the error handler both, so one of them is probably overriding the other.', createdAt: isoDaysAgo(4), logs: [
          { id: 'l1', at: isoDaysAgo(1), text: 'Reproduced locally with a poison message. Retry count is 2.' },
          { id: 'l2', at: isoDaysAgo(3), text: 'Read through the consumer factory and the error handler config.' }
        ] },
        { id: 'TASK-124', title: 'Write migration notes for orders table', status: 'in-progress', link: '', desc: 'Notes on the index drop and the order of the migration steps.', createdAt: isoDaysAgo(3), logs: [] },
        { id: 'TASK-125', title: 'Compare vector index options', status: 'todo', link: '', desc: 'Learning task: list the trade-offs before the next design review.', createdAt: isoDaysAgo(1), logs: [] }
      ],
      plan: [
        { id: 'p1', title: 'Review PR for payment webhook', task: 'TASK-118', done: true, date: tk },
        { id: 'p2', title: 'Fix Kafka consumer retry', task: 'TASK-123', done: false, date: tk },
        { id: 'p3', title: 'Write migration notes for orders table', task: 'TASK-124', done: false, date: tk },
        { id: 'p4', title: 'Update API docs for retry config', task: 'TASK-119', done: false, date: tk, carried: true },
        { id: 'p5', title: 'Help Priya with staging deploy', task: '', done: false, date: tk, unplanned: true, reason: 'Urgent' }
      ],
      doubts: [
        { id: 'd1', text: 'Why does the consumer retry twice here?', task: 'TASK-123', learning: false, askedTo: ['Ravi', 'Priya'], status: 'open', answer: '', askedAt: isoDaysAgo(0) },
        { id: 'd2', text: 'Is the dead letter topic shared across services?', task: 'TASK-123', learning: false, askedTo: ['Meera'], status: 'open', answer: '', askedAt: isoDaysAgo(1) },
        { id: 'd3', text: 'Should the orders migration run before or after the freeze?', task: 'TASK-124', learning: false, askedTo: ['Ravi'], status: 'open', answer: '', askedAt: isoDaysAgo(3) },
        { id: 'd4', text: 'Which environment has the poison message sample?', task: 'TASK-123', learning: false, askedTo: ['Ravi'], status: 'answered', answer: 'Use the qa cluster, topic orders-poison.', askedAt: isoDaysAgo(4) },
        { id: 'd5', text: 'When should I use a vector index instead of a keyword search?', task: 'TASK-125', learning: true, askedTo: [], status: 'open', answer: '', askedAt: isoDaysAgo(0) }
      ],
      notes: [
        { id: 'n1', title: 'Kafka consumer groups and rebalancing', tags: ['domain', 'kafka'], task: 'TASK-123', pinned: false, createdAt: isoDaysAgo(3), updatedAt: isoDaysAgo(0), body: '# Consumer groups\n\nConsumers in the same group split the partitions of a topic between them. When a consumer joins or leaves, the group **rebalances** and partitions are reassigned.\n\n## What to remember\n- One partition is read by only one consumer in a group\n- More consumers than partitions leaves some idle\n- Slow processing can trigger a rebalance, see [[Retry and backoff settings]]\n\n## To check\n- [x] Read the consumer factory\n- [ ] Confirm the poll interval with Ravi (#TASK-123)\n\n```\nmax.poll.interval.ms=300000\nsession.timeout.ms=45000\n```' },
        { id: 'n2', title: 'Retry and backoff settings', tags: ['kafka', 'dev'], task: 'TASK-123', pinned: false, createdAt: isoDaysAgo(2), updatedAt: isoDaysAgo(0), body: 'Check both the consumer factory and the error handler. The handler backoff wins if both are set.\n\nBack to [[Kafka consumer groups and rebalancing]].' },
        { id: 'n3', title: 'Orders table: why the index was dropped', tags: ['dev'], task: 'TASK-124', pinned: false, createdAt: isoDaysAgo(2), updatedAt: isoDaysAgo(1), body: 'The composite index slowed writes during peak load. Keep a partial index on status instead.' },
        { id: 'n4', title: 'Staging deploy checklist', tags: ['dev'], task: '', pinned: true, createdAt: isoDaysAgo(5), updatedAt: isoDaysAgo(5), body: '- [ ] Check the migration order\n- [ ] Run smoke tests\n- [ ] Tell the channel when done' },
        { id: 'n5', title: 'Payments domain glossary', tags: ['domain'], task: '', pinned: true, createdAt: isoDaysAgo(6), updatedAt: isoDaysAgo(6), body: 'Authorization, capture, settlement, chargeback: write short definitions here.' }
      ],
      templates: [],
      boards: [{
        id: 'b1', name: 'Kafka retry flow', task: 'TASK-123',
        els: [
          { id: 'e1', type: 'rect', x: 40, y: 120, w: 150, h: 64, text: 'Producer', color: 'plain' },
          { id: 'e2', type: 'rect', x: 260, y: 120, w: 150, h: 64, text: 'Orders topic', color: 'sky' },
          { id: 'e3', type: 'rect', x: 480, y: 120, w: 150, h: 64, text: 'Consumer', color: 'plain' },
          { id: 'e4', type: 'rect', x: 480, y: 260, w: 150, h: 64, text: 'Retry handler', color: 'peach' },
          { id: 'e5', type: 'rect', x: 700, y: 260, w: 150, h: 64, text: 'Dead letter topic', color: 'lavender' },
          { id: 'e6', type: 'sticky', x: 40, y: 280, w: 230, h: 96, text: 'Retries twice here, expected once. Ask Ravi which handler should win.', color: 'mint' }
        ],
        links: [['e1', 'e2'], ['e2', 'e3'], ['e3', 'e4'], ['e4', 'e5']]
      }]
    };
  }

  function addReviewSample(d) {
    var tk = todayKey();
    var days = [
      [1, [['Review PR for auth change', true, false, ''], ['Fix flaky consumer test', true, false, ''], ['Write retry notes', false, false, ''], ['Production alert triage', true, true, 'Urgent']]],
      [2, [['Design review prep', true, false, ''], ['Update dashboards', true, false, ''], ['Help Meera with local setup', true, true, 'Helping someone']]],
      [3, [['Sprint planning', true, false, ''], ['Investigate slow query', true, false, ''], ['Orders migration draft', false, false, ''], ['Incident call', true, true, 'Meeting'], ['Hotfix for webhook timeout', true, true, 'Urgent']]],
      [4, [['Kafka config research', true, false, ''], ['PR review', true, false, '']]]
    ];
    days.forEach(function (row) {
      var key = addDays(tk, -row[0]);
      row[1].forEach(function (it) {
        d.plan.push({ id: uid('p'), title: it[0], task: '', done: it[1], date: key, unplanned: it[2], reason: it[3] });
      });
    });
    d.reviewSample = true;
  }

  function migrate(d) {
    var tk = todayKey();
    if (!d.v) {
      d.v = 2;
      var year = new Date().getFullYear();
      (d.doubts || []).forEach(function (x) {
        if (!x.askedAt) {
          var parsed = new Date((x.askedOn || '') + ' ' + year);
          x.askedAt = isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
        }
        x.learning = x.kind === 'learning';
        delete x.kind;
        delete x.askedOn;
      });
      (d.tasks || []).forEach(function (x) {
        if (!x.createdAt) x.createdAt = new Date().toISOString();
        if (!x.logs) x.logs = [];
        x.logs.forEach(function (g) { if (!g.at) g.at = new Date().toISOString(); delete g.when; });
      });
      (d.plan || []).forEach(function (p) {
        p.date = p.day === 'tomorrow' ? addDays(tk, 1) : tk;
        delete p.day;
      });
      d.dayLogs = d.dayLogs || {};
      if (d.log) { d.dayLogs[tk] = d.log; }
      delete d.log;
      (d.notes || []).forEach(function (n) { if (!n.createdAt) n.createdAt = new Date().toISOString(); if (!n.updatedAt) n.updatedAt = n.createdAt; });
      if (!d.boards) {
        var old = d.canvas || { els: [], links: [] };
        d.boards = [{ id: 'b1', name: 'Kafka retry flow', task: 'TASK-123', els: old.els.map(function (e) { return Object.assign({}, e, { type: e.type === 'box' ? 'rect' : e.type }); }), links: old.links }];
      }
      delete d.canvas;
    }
    if (!d.templates) d.templates = [];
    if (!d.collections) {
      d.collections = [{ id: 'c1', name: 'Kafka', open: true }, { id: 'c2', name: 'Work', open: true }];
      (d.notes || []).forEach(function (n) { if (n.id === 'n1' || n.id === 'n2') n.collection = 'c1'; else if (n.id === 'n3' || n.id === 'n4') n.collection = 'c2'; });
    }
    (d.notes || []).forEach(function (n) { if (n.collection === undefined) n.collection = ''; });
    (d.notes || []).forEach(function (n) { if (!n.tasks) n.tasks = n.task ? [n.task] : []; if (n.parent === undefined) n.parent = ''; });
    if (!d.dayLogs) d.dayLogs = {};
    if (!d.boards) d.boards = [];
    (d.boards || []).forEach(function (b) { if (b.task === undefined) b.task = ''; });
    d.plan.forEach(function (p) {
      if (!p.done && p.date < tk) { if (!p.carriedFrom) p.carriedFrom = p.date; p.date = tk; p.carried = true; }
      if (p.carried && !p.carriedFrom) p.carriedFrom = addDays(tk, -1);
    });
    if (!d.v3) {
      d.v3 = true;
      var dueSeed = { 'TASK-123': 0, 'TASK-119': 2, 'TASK-124': -1, 'TASK-125': 7 };
      var subSeed = {
        'TASK-123': [['Reproduce with a poison message', true], ['Find where the retry count is set', true], ['Remove the duplicate setting', false], ['Add a regression test', false]],
        'TASK-124': [['List the index drops', true], ['Order the migration steps', false], ['Review with Ravi', false]]
      };
      (d.tasks || []).forEach(function (x) {
        if (x.due === undefined) x.due = dueSeed[x.id] !== undefined ? addDays(tk, dueSeed[x.id]) : '';
        if (x.subs === undefined) x.subs = (subSeed[x.id] || []).map(function (q) { return { id: uid('s'), text: q[0], done: q[1] }; });
        if (x.id === 'TASK-123' && x.logs && !x.logs.some(function (g) { return g.tag; })) {
          x.logs.push({ id: uid('l'), at: isoDaysAgo(4), text: 'Status changed: To do to In progress.', tag: 'Started' });
        }
      });
    }
    (d.tasks || []).forEach(function (x) { if (x.due === undefined) x.due = ''; if (!x.subs) x.subs = []; });
    if (!d.reviewSample) addReviewSample(d);
    return d;
  }

  function load() {
    if (mem) return mem;
    try {
      var s = window.localStorage.getItem(KEY);
      if (s) { mem = migrate(JSON.parse(s)); return mem; }
    } catch (e) {}
    mem = migrate(makeSeed());
    return mem;
  }
  function save() {
    try { window.localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) {}
  }
  function onChange(fn) { subs.push(fn); }
  function replaceAll(obj) { mem = migrate(obj); save(); subs.forEach(function (f) { f(); }); }
  try {
    window.addEventListener('storage', function (e) {
      if (e.key === KEY) { mem = null; subs.forEach(function (f) { f(); }); }
    });
  } catch (e) {}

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
    c.root = 'background:' + c.bg + ';color:' + c.ink + ';outline:none;';
    c.cardBg = c.card;
    c.card = 'background:' + c.cardBg + ';border:1px solid ' + c.hair + ';border-radius:16px;padding:28px;';
    c.h1 = serif + 'margin:0;font-size:48px;line-height:1.08;letter-spacing:-0.96px;color:' + c.ink + ';';
    c.h2 = serif + 'margin:0;font-size:28px;line-height:1.2;color:' + c.ink + ';';
    c.h3 = serif + 'margin:0;font-size:24px;line-height:1.2;color:' + c.ink + ';';
    c.eyebrow = 'font-size:12px;font-weight:600;letter-spacing:0.96px;text-transform:uppercase;color:' + c.muted + ';';
    c.pill = 'font-size:12px;font-weight:600;letter-spacing:0.96px;text-transform:uppercase;padding:4px 10px;border-radius:9999px;color:#0c0a09;';
    c.btnP = 'height:40px;padding:0 20px;border-radius:9999px;border:0;background:' + c.btn + ';color:' + c.btnInk + ';font-family:Inter,sans-serif;font-size:15px;font-weight:500;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;';
    c.btnO = 'height:40px;padding:0 19px;border-radius:9999px;border:1px solid ' + c.line + ';background:transparent;color:' + c.ink + ';font-family:Inter,sans-serif;font-size:15px;font-weight:500;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;';
    c.btnS = 'height:36px;padding:0 14px;font-size:14px;';
    c.input = 'box-sizing:border-box;height:44px;padding:12px 16px;border-radius:8px;border:1px solid ' + c.line + ';background:' + c.cardBg + ';color:' + c.ink + ';font-family:Inter,sans-serif;font-size:16px;letter-spacing:0.16px;';
    c.row = 'border-top:1px solid ' + c.hairSoft + ';';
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
    assistant: 'M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM6 11a6 6 0 0012 0M12 17v4M9 21h6',
    settings: 'M12 9a3 3 0 100 6 3 3 0 000-6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 01-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 010-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 014 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 010 4h-.1a1.7 1.7 0 00-1.5 1z',
    review: 'M5 19V9M12 19V5M19 19v-7'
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

  /* shared icon rail used by every page (same look as Notes) */
  function rail(self, d, t, active, dark, cv) {
    var wide = d.navWide !== false;
    var sq = 'box-sizing: border-box; height: 48px; border-radius: 12px; border: 1px solid transparent; background: transparent; color: ' + t.body + '; display: flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; font-family: Inter, sans-serif; font-size: 15px; font-weight: 500; text-decoration: none; ' + (wide ? 'width: 100%; justify-content: flex-start; gap: 12px; padding: 0 13px;' : 'width: 48px;');
    var items = nav(active, t).map(function (n) {
      var act = n.href === active;
      return { href: n.href, label: n.label, d: n.d, on: act, style: sq + (act ? 'background: ' + t.navOn + '; border-color: ' + t.hair + '; color: ' + t.ink + ';' : '') };
    });
    var bottom = [
      { label: 'Quick capture', d: 'M12 5v14M5 12h14', go: cv.openCap, style: sq + 'background: ' + t.btn + '; border-color: ' + t.btn + '; color: ' + t.btnInk + ';' },
      { label: 'Search', d: 'M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4', go: cv.openSearch, style: sq + 'border-color: ' + t.line + ';' },
      { label: dark ? 'Light mode' : 'Dark mode', d: dark ? 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4' : 'M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z', go: function () { d.dark = !dark; save(); self.forceUpdate(); }, style: sq + 'border-color: ' + t.line + ';' }
    ];
    return {
      expanded: wide,
      railRoot: 'flex: 0 0 ' + (wide ? '232px' : '96px') + '; box-sizing: border-box; padding: 24px ' + (wide ? '16px' : '0') + '; border-right: 1px solid ' + t.hair + '; display: flex; flex-direction: column; gap: 8px; align-items: ' + (wide ? 'stretch' : 'center') + ';',
      brandRow: 'display: flex; align-items: center; gap: 12px; padding: 0 ' + (wide ? '2px' : '0') + ' 12px;',
      iconBtn: sq,
      railToggleLabel: wide ? 'Collapse sidebar' : 'Expand sidebar',
      toggleRail: function () { d.navWide = !wide; save(); self.forceUpdate(); },
      railNav: items,
      railBottom: bottom
    };
  }

  function withRail(self, d, t, active, dark) {
    var cv = captureVals(self, d, t);
    return Object.assign(cv, rail(self, d, t, active, dark, cv));
  }

  /* due date state: overdue, today, soon (within 3 days) */
  function dueInfo(due) {
    var none = { text: '', state: '', label: '' };
    if (!due) return none;
    var tk = todayKey();
    var diff = Math.round((keyToDate(due).getTime() - keyToDate(tk).getTime()) / 86400000);
    var text = fmtDay(due);
    if (diff < 0) return { text: text, state: 'overdue', label: diff === -1 ? 'Overdue 1 day' : 'Overdue ' + (-diff) + ' days' };
    if (diff === 0) return { text: text, state: 'today', label: 'Due today' };
    if (diff <= 3) return { text: text, state: 'soon', label: 'Due in ' + diff + (diff === 1 ? ' day' : ' days') };
    return { text: text, state: '', label: text };
  }
  function dueBg(state, dark) {
    return state === 'overdue' ? '#f4a8a0' : state === 'today' ? '#f4c5a8' : state === 'soon' ? '#f0e0a0' : (dark ? '#44403c' : '#f0efed');
  }
  function lastAsk(x) { return x.nudgedAt || x.askedAt; }
  var TAG_BG = { Started: '#a8c8e8', Blocked: '#f4c5a8', Unblocked: '#a7e5d3', Done: '#a7e5d3', Reopened: '#c8b8e0', Progress: '#e7e5e4', Removed: '#f4c5a8', Status: '#c8b8e0' };
  function logStatus(task, text, tag) {
    if (!task.logs) task.logs = [];
    task.logs.unshift({ id: uid('l'), at: new Date().toISOString(), text: text, tag: tag });
  }
  function standupParts(d) {
    var tk = todayKey();
    var prevKeys = {};
    d.plan.forEach(function (p) { if (p.done && p.date < tk) prevKeys[p.date] = true; });
    d.tasks.forEach(function (x) { (x.logs || []).forEach(function (g) { if (g.tag && g.tag !== 'Progress') return; var k = dayKey(new Date(g.at)); if (k < tk) prevKeys[k] = true; }); });
    var keys = Object.keys(prevKeys).sort();
    var prev = keys.length ? keys[keys.length - 1] : '';
    var y = ['Yesterday' + (prev ? ' (' + fmtDay(prev) + ')' : '') + ':'];
    var any = false;
    d.plan.filter(function (p) { return p.date === prev && p.done; }).forEach(function (p) { y.push('- ' + p.title + (p.task ? ' (' + p.task + ')' : '')); any = true; });
    d.tasks.forEach(function (x) { (x.logs || []).forEach(function (g) { if (g.tag && g.tag !== 'Progress') return; if (prev && dayKey(new Date(g.at)) === prev) { y.push('- ' + x.id + ': ' + g.text); any = true; } }); });
    if (!any) y.push('- Nothing logged');
    var td = ['Today:'];
    var todo = d.plan.filter(function (p) { return p.date === tk && !p.done; });
    if (!todo.length) td.push('- Nothing planned');
    todo.forEach(function (p) { td.push('- ' + p.title + (p.task ? ' (' + p.task + ')' : '')); });
    var bl = ['Blockers:'];
    var n = 0;
    d.tasks.forEach(function (x) { if (x.status === 'blocked') { bl.push('- ' + x.id + ' is blocked: ' + x.title); n++; } });
    d.doubts.forEach(function (x) { if (x.status === 'open' && x.askedTo.length) { bl.push('- Waiting on ' + x.askedTo.join(', ') + ': ' + x.text); n++; } });
    if (!n) bl.push('- None');
    return { yesterday: y.join('\n'), today: td.join('\n'), blockers: bl.join('\n') };
  }

  function groupOpenByPerson(d) {
    var map = {};
    var order = [];
    d.doubts.forEach(function (x) {
      if (x.status !== 'open') return;
      x.askedTo.forEach(function (p) {
        if (!map[p]) { map[p] = []; order.push(p); }
        map[p].push(x);
      });
    });
    return order.map(function (p) { return { name: p, initial: p.charAt(0).toUpperCase(), items: map[p] }; });
  }

  function nextTaskId(d) {
    var max = d.tasks.reduce(function (m, x) { return Math.max(m, parseInt(x.id.replace('TASK-', ''), 10) || 0); }, 100);
    return 'TASK-' + (max + 1);
  }

  function setFocus(page, id) { var d = load(); d.focus = { page: page, id: id }; save(); }
  function takeFocus(page) {
    var d = load();
    if (d.focus && d.focus.page === page) { var f = d.focus; d.focus = null; save(); return f; }
    return null;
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

  function mdBlocks(text) {
    var lines = (text || '').split('\n');
    var out = [];
    var i = 0;
    while (i < lines.length) {
      var ln = lines[i];
      if (/^```/.test(ln)) {
        var buf = [];
        var startLine = i;
        i++;
        while (i < lines.length && !/^```/.test(lines[i])) { buf.push(lines[i]); i++; }
        i++;
        out.push({ kind: 'code', text: buf.join('\n'), line: startLine, end: Math.min(i, lines.length) - 1 });
        continue;
      }
      var pg = /^::page\[([\w-]+)\]\s*$/.exec(ln);
      var h = /^(#{1,3}) (.+)$/.exec(ln);
      var c = /^\s*[-*] \[( |x|X)\] (.*)$/.exec(ln);
      var b = /^\s*[-*] (.*)$/.exec(ln);
      var o = /^\s*(\d+)\. (.*)$/.exec(ln);
      var q = /^> ?(.*)$/.exec(ln);
      if (pg) out.push({ kind: 'page', ref: pg[1], line: i });
      else if (h) out.push({ kind: 'h' + h[1].length, segs: segs(h[2]), line: i });
      else if (c) out.push({ kind: 'check', checked: c[1] !== ' ', segs: segs(c[2]), line: i, ind: Math.floor(/^\s*/.exec(ln)[0].length / 2) });
      else if (b) out.push({ kind: 'li', segs: segs(b[1]), line: i, ind: Math.floor(/^\s*/.exec(ln)[0].length / 2) });
      else if (o) out.push({ kind: 'oli', num: o[1], segs: segs(o[2]), line: i, ind: Math.floor(/^\s*/.exec(ln)[0].length / 2) });
      else if (q) out.push({ kind: 'quote', segs: segs(q[1]), line: i });
      else if (ln.trim() !== '') out.push({ kind: 'p', segs: segs(ln), line: i });
      i++;
    }
    return out;
  }

  function standup(d) {
    var tk = todayKey();
    var prevKeys = {};
    d.plan.forEach(function (p) { if (p.done && p.date < tk) prevKeys[p.date] = true; });
    d.tasks.forEach(function (x) { (x.logs || []).forEach(function (g) { var k = dayKey(new Date(g.at)); if (k < tk) prevKeys[k] = true; }); });
    var keys = Object.keys(prevKeys).sort();
    var prev = keys.length ? keys[keys.length - 1] : '';
    var lines = [];
    lines.push('Yesterday' + (prev ? ' (' + fmtDay(prev) + ')' : '') + ':');
    var did = d.plan.filter(function (p) { return p.date === prev && p.done; });
    var any = false;
    did.forEach(function (p) { lines.push('- ' + p.title + (p.task ? ' (' + p.task + ')' : '')); any = true; });
    d.tasks.forEach(function (x) { (x.logs || []).forEach(function (g) { if (prev && dayKey(new Date(g.at)) === prev) { lines.push('- ' + x.id + ': ' + g.text); any = true; } }); });
    if (!any) lines.push('- Nothing logged');
    lines.push('');
    lines.push('Today:');
    var todo = d.plan.filter(function (p) { return p.date === tk && !p.done; });
    if (!todo.length) lines.push('- Nothing planned');
    todo.forEach(function (p) { lines.push('- ' + p.title + (p.task ? ' (' + p.task + ')' : '')); });
    lines.push('');
    lines.push('Blockers:');
    var bl = [];
    d.tasks.forEach(function (x) { if (x.status === 'blocked') bl.push('- ' + x.id + ' is blocked: ' + x.title); });
    d.doubts.forEach(function (x) { if (x.status === 'open' && x.askedTo.length) bl.push('- Waiting on ' + x.askedTo.join(', ') + ': ' + x.text); });
    if (!bl.length) bl.push('- None');
    return lines.concat(bl).join('\n');
  }

  function exportMarkdown(d) {
    var o = ['# Workday backup', '', 'Exported ' + new Date().toLocaleString('en-GB'), ''];
    o.push('## Tasks', '');
    d.tasks.forEach(function (x) {
      o.push('### ' + x.id + ' ' + x.title, '', 'Status: ' + x.status + (x.link ? '  \nLink: ' + x.link : ''), '');
      if (x.desc) o.push(x.desc, '');
      if ((x.logs || []).length) { o.push('Progress log:'); x.logs.forEach(function (g) { o.push('- ' + fmtDateTime(g.at) + ': ' + g.text); }); o.push(''); }
    });
    o.push('## Doubts', '');
    d.doubts.forEach(function (x) {
      o.push('- [' + (x.status === 'answered' ? 'x' : ' ') + '] ' + x.text + (x.task ? ' (' + x.task + ')' : '') + (x.askedTo.length ? ', asked to ' + x.askedTo.join(', ') : '') + ', ' + fmtDateTime(x.askedAt) + (x.answer ? '\n  Answer: ' + x.answer : ''));
    });
    o.push('', '## Notes', '');
    d.notes.forEach(function (n) { o.push('### ' + n.title, '', 'Tags: ' + n.tags.join(', ') + (n.task ? '  \nTask: ' + n.task : ''), '', n.body, ''); });
    return o.join('\n');
  }

  function download(name, text, mime) {
    try {
      var blob = new Blob([text], { type: mime || 'text/plain' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      return true;
    } catch (e) { return false; }
  }

  function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return false; }); }
    } catch (e) {}
    return Promise.resolve(false);
  }

  /* quick capture + search dialog, shared by every page */
  function captureVals(self, d, t) {
    var cap = self.state.cap || { open: false, tab: 'capture', kind: 'doubt', text: '', to: '', task: '', learning: false, msg: '', q: '' };
    function set(p) { self.setState({ cap: Object.assign({}, cap, p) }); }
    var on = 'height:36px;padding:0 16px;border-radius:9999px;border:0;background:' + t.btn + ';color:' + t.btnInk + ';font-family:Inter,sans-serif;font-size:14px;font-weight:500;cursor:pointer;';
    var off = 'height:36px;padding:0 15px;border-radius:9999px;border:1px solid ' + t.line + ';background:transparent;color:' + t.ink + ';font-family:Inter,sans-serif;font-size:14px;font-weight:500;cursor:pointer;';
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
        if ((n.title + ' ' + n.body + ' ' + n.tags.join(' ')).toLowerCase().indexOf(q) >= 0) push('Note', n.title, n.tags.join(', '), 'notes', 'Notes.dc.html', n.id);
      });
      d.boards.forEach(function (b) {
        if ((b.name + ' ' + b.els.map(function (e) { return e.text; }).join(' ')).toLowerCase().indexOf(q) >= 0) push('Board', b.name, 'Canvas', 'canvas', 'Canvas.dc.html', b.id);
      });
    }
    return {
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
      showTo: cap.kind === 'doubt',
      showLearning: cap.kind === 'doubt',
      showTask: cap.kind === 'doubt' || cap.kind === 'log' || cap.kind === 'note',
      capTaskOpts: d.tasks.map(function (x) { return { id: x.id, label: x.id + ' ' + x.title }; }),
      capPlaceholder: cap.kind === 'doubt' ? 'What are you unsure about?' : cap.kind === 'note' ? 'Note title' : cap.kind === 'log' ? 'What progress did you make?' : cap.kind === 'unplanned' ? 'What came up?' : 'Task title',
      submitCap: (ev) => {
        if (ev && ev.preventDefault) ev.preventDefault();
        var v = cap.text.trim();
        if (!v) { set({ msg: 'Type something first.' }); return; }
        var nowIso = new Date().toISOString();
        if (cap.kind === 'doubt') d.doubts.unshift({ id: uid('d'), text: v, task: cap.task, learning: cap.learning, askedTo: cap.to.split(',').map(function (s) { return s.trim(); }).filter(Boolean), status: 'open', answer: '', askedAt: nowIso });
        else if (cap.kind === 'note') d.notes.unshift({ id: uid('n'), title: v, tags: [], task: cap.task, tasks: cap.task ? [cap.task] : [], parent: '', collection: '', pinned: false, body: '', createdAt: nowIso, updatedAt: nowIso });
        else if (cap.kind === 'log') {
          var tk = d.tasks.find(function (x) { return x.id === cap.task; });
          if (!tk) { set({ msg: 'Pick a task for the log.' }); return; }
          if (!tk.logs) tk.logs = [];
          tk.logs.unshift({ id: uid('l'), at: nowIso, text: v });
        } else if (cap.kind === 'unplanned') d.plan.push({ id: uid('p'), title: v, task: '', done: false, date: todayKey(), unplanned: true, reason: 'Unplanned' });
        else d.tasks.push({ id: nextTaskId(d), title: v, status: 'todo', link: '', desc: '', createdAt: nowIso, logs: [] });
        save();
        set({ text: '', to: '', msg: 'Added.' });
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
    };
  }

  window.WD = {
    load: load, save: save, uid: uid, onChange: onChange, isDark: isDark, theme: theme, nav: nav,
    PILL: PILL, STATUS_LABEL: STATUS_LABEL, groupOpenByPerson: groupOpenByPerson, nextTaskId: nextTaskId,
    dayKey: dayKey, todayKey: todayKey, addDays: addDays, keyToDate: keyToDate, fmtDay: fmtDay, fmtLong: fmtLong, fmtDateTime: fmtDateTime,
    ageDays: ageDays, ageLabel: ageLabel, weekStart: weekStart, clone: clone,
    setFocus: setFocus, takeFocus: takeFocus, segs: segs, mdBlocks: mdBlocks, standup: standup,
    exportMarkdown: exportMarkdown, download: download, copyText: copyText, captureVals: captureVals, rail: rail, withRail: withRail, dueInfo: dueInfo, dueBg: dueBg, lastAsk: lastAsk, TAG_BG: TAG_BG, logStatus: logStatus, standupParts: standupParts, replaceAll: replaceAll
  };
})();

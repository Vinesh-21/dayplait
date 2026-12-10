'use strict';
/* Diagrams from a description: parts, connections and groups in, a readable board out. No positions, sizes or
   colours are sent by the caller. A classic script, so the app and the agent host load it the same way; it needs
   canvas-editor.js loaded first, and uses its own text measuring, drawing rules and arrow binding.
   The layout is written for this app (layered: ranks by longest path, crossings reduced by barycentre sweeps),
   with no outside library. See specs/005-agent-access/research.md R7. */
(function () {
  var LIMITS = { parts: 300, connections: 600, groups: 20, title: 80, label: 200, edgeLabel: 80 };
  var KINDS = ['step', 'decision', 'start', 'end', 'store', 'external', 'note', 'code'];
  var KEY = /^[A-Za-z0-9_.-]{1,60}$/;
  var GROUP_KEY = /^[A-Za-z0-9_.-]{1,57}$/;
  var FS = 18, GAP = 64, FLOW_GAP = 150, MIN_GAP = 32;
  /* the least room between two parallel arrows, and between an arrow and a part */
  var LANE = 26, ARROW_ROOM = 30;
  var PAD_X = 44, PAD_TOP = 58, PAD_BOT = 40;
  var THEME = { ink: '#1c1917', card: '#ffffff', muted: '#78716c', line: '#e7e5e4', hair: '#f5f5f4', bg: '#fafaf9', btn: '#292524', btnInk: '#fff', dark: false };
  var COLORS = { step: 'sky', decision: 'yellow', start: 'mint', end: 'peach', store: 'lavender', external: 'gray', note: 'lime', code: 'none' };
  /* one palette for every diagram: a role picks the colour, an agent never sends one */
  var ICON_LABEL_H = 34;
  var ROLES = ['process', 'decision', 'start', 'end', 'store', 'external', 'actor', 'note'];
  var ROLE_COLORS = { process: 'sky', decision: 'yellow', start: 'mint', end: 'peach', store: 'lavender', external: 'gray', actor: 'rose', note: 'lime' };
  var ROLE_KIND = { process: 'step', decision: 'decision', start: 'start', end: 'end', store: 'store', external: 'external', actor: 'step', note: 'note' };
  var KIND_ROLE = { step: 'process', decision: 'decision', start: 'start', end: 'end', store: 'store', external: 'external', note: 'note', code: 'process' };

  function C() { var c = window.WDCanvas && window.WDCanvas._t; if (!c) throw new Error('diagram.js needs canvas-editor.js loaded first.'); return c; }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function hash(s) { var h = 5381; for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h; }

  /* ---------- checking the description ---------- */
  function near(word, keys) {
    var best = null, bd = 3;
    keys.forEach(function (k) {
      var d = distance(String(word).toLowerCase(), k.toLowerCase());
      if (d < bd || (d <= 3 && (k.toLowerCase().indexOf(String(word).toLowerCase()) === 0 || String(word).toLowerCase().indexOf(k.toLowerCase()) === 0))) { bd = d; best = k; }
    });
    return best;
  }
  function distance(a, b) {
    if (Math.abs(a.length - b.length) > 3) return 9;
    var row = [], i, j;
    for (j = 0; j <= b.length; j++) row[j] = j;
    for (i = 1; i <= a.length; i++) {
      var prev = row[0]; row[0] = i;
      for (j = 1; j <= b.length; j++) { var t = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; }
    }
    return row[b.length];
  }
  function fault(list, path, problem, hint) { var f = { path: path, problem: problem }; if (hint) f.hint = hint; list.push(f); }

  /* Returns { ok, faults, description } where description is the cleaned copy. Nothing is drawn when ok is false. */
  function validate(input) {
    var faults = [], d = { title: 'Diagram', direction: 'right', parts: [], groups: [], connections: [] };
    if (!isObj(input)) { fault(faults, '', 'the description must be an object with parts and connections', 'send { "parts": [...], "connections": [...] }'); return { ok: false, faults: faults }; }
    if (input.title !== undefined) {
      if (typeof input.title !== 'string' || !input.title.trim() || input.title.length > LIMITS.title) fault(faults, 'title', 'the title must be 1 to ' + LIMITS.title + ' characters');
      else d.title = input.title.trim();
    }
    if (input.direction !== undefined) {
      if (input.direction !== 'right' && input.direction !== 'down') fault(faults, 'direction', 'the direction must be "right" or "down"');
      else d.direction = input.direction;
    }
    var groups = Array.isArray(input.groups) ? input.groups : input.groups === undefined ? [] : null;
    if (groups === null) fault(faults, 'groups', 'groups must be a list');
    var parts = Array.isArray(input.parts) ? input.parts : null;
    if (!parts) fault(faults, 'parts', 'parts must be a list');
    else if (!parts.length) fault(faults, 'parts', 'a diagram needs at least one part');
    else if (parts.length > LIMITS.parts) fault(faults, 'parts', 'at most ' + LIMITS.parts + ' parts, and there are ' + parts.length, 'split it into two diagrams');
    var conns = Array.isArray(input.connections) ? input.connections : input.connections === undefined ? [] : null;
    if (conns === null) fault(faults, 'connections', 'connections must be a list');
    else if (conns.length > LIMITS.connections) fault(faults, 'connections', 'at most ' + LIMITS.connections + ' connections, and there are ' + conns.length);
    if (groups && groups.length > LIMITS.groups) fault(faults, 'groups', 'at most ' + LIMITS.groups + ' groups, and there are ' + groups.length);
    if (faults.length && (!parts || !parts.length || parts.length > LIMITS.parts || (conns && conns.length > LIMITS.connections) || (groups && groups.length > LIMITS.groups) || groups === null || conns === null)) return { ok: false, faults: faults };

    var gkeys = {}, groupList = [];
    (groups || []).forEach(function (g, i) {
      var at = 'groups[' + i + ']';
      if (!isObj(g)) return fault(faults, at, 'a group must be an object with a key and a label');
      if (typeof g.key !== 'string' || !GROUP_KEY.test(g.key)) fault(faults, at + '.key', 'a group key is 1 to 57 letters, digits, "-", "_" or "."');
      else if (has(gkeys, g.key)) fault(faults, at + '.key', 'two groups have the key "' + g.key + '"');
      if (typeof g.label !== 'string' || !g.label.trim() || g.label.length > LIMITS.edgeLabel) fault(faults, at + '.label', 'a group label is 1 to ' + LIMITS.edgeLabel + ' characters');
      if (g.section !== undefined && ROLES.indexOf(g.section) < 0) fault(faults, at + '.section', 'the section "' + g.section + '" is not a palette role', hintFor(String(g.section), ROLES) || 'use one of: ' + ROLES.join(', '));
      if (typeof g.key === 'string' && typeof g.label === 'string') { gkeys[g.key] = 1; groupList.push({ key: g.key, label: g.label.trim(), section: ROLES.indexOf(g.section) >= 0 ? g.section : '' }); }
    });
    var keys = {}, partList = [];
    parts.forEach(function (p, i) {
      var at = 'parts[' + i + ']';
      if (!isObj(p)) return fault(faults, at, 'a part must be an object with a key and a label');
      if (typeof p.key !== 'string' || !KEY.test(p.key)) fault(faults, at + '.key', 'a part key is 1 to 60 letters, digits, "-", "_" or "."', typeof p.key === 'string' ? 'remove spaces and symbols' : 'give each part a short key such as "api"');
      else if (has(keys, p.key)) fault(faults, at + '.key', 'two parts have the key "' + p.key + '"', 'keys must be different');
      if (typeof p.label !== 'string' || !p.label.trim()) fault(faults, at + '.label', 'a part needs a label');
      else if (p.label.length > LIMITS.label) fault(faults, at + '.label', 'a label is at most ' + LIMITS.label + ' characters, and this one has ' + p.label.length);
      if (p.icon !== undefined && (typeof p.icon !== 'string' || !p.icon.trim() || p.icon.length > 80)) fault(faults, at + '.icon', 'an icon is the name or id of a library item, 1 to 80 characters', 'call library_list to see the items');
      if (p.role !== undefined && ROLES.indexOf(p.role) < 0) fault(faults, at + '.role', 'the role "' + p.role + '" is not a palette role', hintFor(String(p.role), ROLES) || 'use one of: ' + ROLES.join(', '));
      var kind = p.kind === undefined ? (ROLES.indexOf(p.role) >= 0 ? ROLE_KIND[p.role] : 'step') : p.kind;
      if (KINDS.indexOf(kind) < 0) fault(faults, at + '.kind', 'the kind "' + kind + '" is not known', 'use one of: ' + KINDS.join(', '));
      if (p.group !== undefined && p.group !== '' && !has(gkeys, p.group)) fault(faults, at + '.group', 'no group with key "' + p.group + '"', hintFor(p.group, groupList.map(function (g) { return g.key; })));
      if (typeof p.key === 'string' && typeof p.label === 'string') { keys[p.key] = 1; partList.push({ key: p.key, label: p.label.trim(), kind: KINDS.indexOf(kind) < 0 ? 'step' : kind, role: ROLES.indexOf(p.role) >= 0 ? p.role : '', icon: typeof p.icon === 'string' ? p.icon.trim() : '', group: p.group || '' }); }
    });
    var connList = [];
    (conns || []).forEach(function (c, i) {
      var at = 'connections[' + i + ']';
      if (!isObj(c)) return fault(faults, at, 'a connection must be an object with from and to');
      ['from', 'to'].forEach(function (end) {
        if (typeof c[end] !== 'string' || !has(keys, c[end])) fault(faults, at + '.' + end, 'no part with key "' + c[end] + '"', hintFor(c[end], Object.keys(keys)));
      });
      if (c.label !== undefined && (typeof c.label !== 'string' || c.label.length > LIMITS.edgeLabel)) fault(faults, at + '.label', 'a connection label is at most ' + LIMITS.edgeLabel + ' characters');
      if (c.style !== undefined && c.style !== 'solid' && c.style !== 'dashed') fault(faults, at + '.style', 'the style must be "solid" or "dashed"');
      if (typeof c.from === 'string' && typeof c.to === 'string') connList.push({ from: c.from, to: c.to, label: typeof c.label === 'string' ? c.label : '', style: c.style === 'dashed' ? 'dashed' : 'solid' });
    });
    if (faults.length) return { ok: false, faults: faults };
    d.parts = partList; d.groups = groupList; d.connections = connList;
    return { ok: true, faults: [], description: d };
  }
  function hintFor(word, keys) { var k = near(word, keys); return k ? 'did you mean "' + k + '"?' : undefined; }

  /* A run of 30 or more characters with no space cannot wrap, so it is split for drawing; the part keeps its key and the text stays readable. */
  function soften(label) { return String(label).replace(/[^\s]{31,}/g, function (run) { return run.match(/.{1,30}/g).join('\n'); }); }

  /* ---------- sizes ---------- */
  function shapeType(kind) { return kind === 'decision' ? 'diamond' : kind === 'start' || kind === 'end' ? 'ellipse' : kind === 'note' ? 'sticky' : kind === 'code' ? 'code' : 'rect'; }
  function probe(kind, label, w, h) { return { id: 'probe', type: shapeType(kind), x: 0, y: 0, w: w, h: h || 0, text: label, ff: 'hand', fs: FS }; }
  function textLines(e) { var c = C(); return c.layoutText(e, c.styleOf(e, THEME)); }

  /* a part's size: the narrowest width that keeps the label to three lines, with one spare line of height and 12% of width */
  function sizeOf(kind, label) {
    var c = C(), lh = FS * 1.25, t = shapeType(kind);
    if (t !== 'code') label = soften(label);
    if (t === 'code') {
      var lines = String(label).split('\n'), widest = lines.reduce(function (m, l) { return Math.max(m, l.length); }, 0);
      var w0 = Math.min(520, Math.max(200, widest * 8.4 + 40));
      return { w: Math.ceil(w0 * 1.12), h: Math.ceil(lines.length * 13 * 1.6 + 36) };
    }
    var widths = t === 'sticky' ? [190, 240, 300] : [150, 190, 240, 300, 360], w, L, chosen = widths[widths.length - 1], i;
    for (i = 0; i < widths.length; i++) {
      w = widths[i]; L = textLines(probe(kind, label, w * (t === 'diamond' ? 1.4 : t === 'ellipse' ? 1.15 : 1)));
      chosen = w; if (L.lines.length <= 3) break;
    }
    var fw = chosen * (t === 'diamond' ? 1.4 : t === 'ellipse' ? 1.15 : 1);
    L = textLines(probe(kind, label, fw));
    var body = (L.lines.length + 1) * lh;
    var h = t === 'diamond' ? body / 0.5 : t === 'ellipse' ? body / 0.7 + 8 : body + (t === 'sticky' ? 24 : 20);
    return { w: Math.ceil(fw * 1.12), h: Math.ceil(Math.max(t === 'diamond' ? 84 : 56, h)) };
  }

  /* ---------- the layered layout ---------- */
  /* nodes: [{ id, fw, cw }] (extent along the flow and across it); edges: [[idA, idB]]; gaps: optional { rank: [flow gap after rank r] }.
     Returns centres: { id: { f, c } } (flow and cross), the size, which edges were turned round, and where each long link passes. */
  function layered(nodes, edges, flowGap) {
    var idx = {}, n = nodes.length, i;
    nodes.forEach(function (nd, k) { idx[nd.id] = k; });
    var seen = {}, E = [];
    edges.forEach(function (e) {
      var a = idx[e[0]], b = idx[e[1]]; if (a === undefined || b === undefined || a === b) return;
      var k = a + '>' + b; if (seen[k]) return; seen[k] = 1; E.push([a, b]);
    });
    var out = nodes.map(function () { return []; });
    E.forEach(function (e) { out[e[0]].push(e[1]); });
    /* turn back-links round, found by a depth-first search */
    var state = [], back = {};
    for (i = 0; i < n; i++) state[i] = 0;
    for (var s = 0; s < n; s++) {
      if (state[s]) continue;
      var stack = [[s, 0]]; state[s] = 1;
      while (stack.length) {
        var top = stack[stack.length - 1], v = top[0];
        if (top[1] < out[v].length) {
          var w = out[v][top[1]++];
          if (state[w] === 1) back[v + '>' + w] = 1;
          else if (!state[w]) { state[w] = 1; stack.push([w, 0]); }
        } else { state[v] = 2; stack.pop(); }
      }
    }
    var dag = [], dagSeen = {};
    E.forEach(function (e) {
      var a = e[0], b = e[1], r = back[a + '>' + b];
      if (r) { var t = a; a = b; b = t; }
      var k = a + '>' + b; if (dagSeen[k]) return; dagSeen[k] = 1; dag.push([a, b]);
    });
    /* ranks by longest path */
    var indeg = nodes.map(function () { return 0; }), adj = nodes.map(function () { return []; }), rank = nodes.map(function () { return 0; });
    dag.forEach(function (e) { adj[e[0]].push(e[1]); indeg[e[1]]++; });
    var queue = [];
    for (i = 0; i < n; i++) if (!indeg[i]) queue.push(i);
    for (var q = 0; q < queue.length; q++) {
      var u = queue[q];
      adj[u].forEach(function (v) { rank[v] = Math.max(rank[v], rank[u] + 1); if (--indeg[v] === 0) queue.push(v); });
    }
    /* every node of a layer, with short pieces standing in for long links */
    var all = nodes.map(function (nd, k) { return { real: k, fw: nd.fw, cw: nd.cw, rank: rank[k], up: [], down: [] }; });
    var chains = {};
    dag.forEach(function (e) {
      var a = e[0], b = e[1], prev = a, mids = [];
      for (var r = rank[a] + 1; r < rank[b]; r++) {
        var d = { real: -1, fw: 0, cw: 8, rank: r, up: [], down: [] };
        all.push(d); var di = all.length - 1; mids.push(di);
        all[prev].down.push(di); d.up.push(prev); prev = di;
      }
      all[prev].down.push(b); all[b].up.push(prev);
      chains[a + '>' + b] = mids;
    });
    var layers = [], maxRank = 0;
    all.forEach(function (nd) { maxRank = Math.max(maxRank, nd.rank); });
    for (i = 0; i <= maxRank; i++) layers.push([]);
    all.forEach(function (nd, k) { layers[nd.rank].push(k); });
    function reindex() { layers.forEach(function (L) { L.forEach(function (k, p) { all[k].pos = p; }); }); }
    reindex();
    function sweep(down) {
      var from = down ? 1 : maxRank - 1, to = down ? maxRank + 1 : -1, step = down ? 1 : -1;
      for (var r = from; r !== to; r += step) {
        var L = layers[r], keyed = L.map(function (k) {
          var nb = down ? all[k].up : all[k].down;
          var bary = nb.length ? nb.reduce(function (m, x) { return m + all[x].pos; }, 0) / nb.length : all[k].pos;
          return { k: k, bary: bary, pos: all[k].pos };
        });
        keyed.sort(function (a, b) { return a.bary - b.bary || a.pos - b.pos; });
        layers[r] = keyed.map(function (x) { return x.k; });
        layers[r].forEach(function (k, p) { all[k].pos = p; });
      }
    }
    for (var pass = 0; pass < 4; pass++) sweep(pass % 2 === 0);
    /* across the flow: even spacing, then each part pulled toward its neighbours while keeping its order */
    function sep(a, b) { return (all[a].cw + all[b].cw) / 2 + (all[a].real < 0 || all[b].real < 0 ? MIN_GAP + 4 : GAP); }
    layers.forEach(function (L) { var at = 0; L.forEach(function (k, p) { if (p) at += sep(L[p - 1], k); all[k].c = at; }); });
    function relax(down) {
      var from = down ? 1 : maxRank - 1, to = down ? maxRank + 1 : -1, step = down ? 1 : -1;
      for (var r = from; r !== to; r += step) {
        var L = layers[r], want = L.map(function (k) {
          var nb = down ? all[k].up : all[k].down;
          return nb.length ? nb.reduce(function (m, x) { return m + all[x].c; }, 0) / nb.length : all[k].c;
        });
        var pos = want.slice(), p;
        for (p = 1; p < L.length; p++) pos[p] = Math.max(pos[p], pos[p - 1] + sep(L[p - 1], L[p]));
        for (p = L.length - 2; p >= 0; p--) pos[p] = Math.min(pos[p], pos[p + 1] - sep(L[p], L[p + 1]));
        for (p = 1; p < L.length; p++) pos[p] = Math.max(pos[p], pos[p - 1] + sep(L[p - 1], L[p]));
        var shift = L.length ? want.reduce(function (m, w, j) { return m + (w - pos[j]); }, 0) / L.length : 0;
        L.forEach(function (k, j) { all[k].c = pos[j] + shift; });
        /* a uniform shift keeps the gaps; make sure the first still has room */
      }
    }
    for (pass = 0; pass < 6; pass++) relax(pass % 2 === 0);
    var lo = Infinity, hi = -Infinity;
    all.forEach(function (nd) { lo = Math.min(lo, nd.c - nd.cw / 2); hi = Math.max(hi, nd.c + nd.cw / 2); });
    if (!isFinite(lo)) { lo = 0; hi = 0; }
    all.forEach(function (nd) { nd.c -= lo; });
    /* along the flow */
    var at = 0, centres = {}, pieces = {};
    layers.forEach(function (L, r) {
      var ext = L.reduce(function (m, k) { return Math.max(m, all[k].fw); }, 0);
      L.forEach(function (k) { all[k].f = at + ext / 2; });
      var busy = Math.max(L.length, layers[r + 1] ? layers[r + 1].length : 0);
      at += ext + (r < maxRank ? Math.max(FLOW_GAP + Math.min(320, 16 * Math.max(0, busy - 3)), flowGap ? (flowGap[r] || 0) : 0) : 0);
    });
    nodes.forEach(function (nd, k) { centres[nd.id] = { f: all[k].f, c: all[k].c }; });
    Object.keys(chains).forEach(function (k) { pieces[k] = chains[k].map(function (d) { return { f: all[d].f, c: all[d].c }; }); });
    return { centres: centres, flow: at, cross: hi - lo, back: back, pieces: pieces, idx: idx, rank: rank };
  }

  /* Where everything goes. measure is optional: (kind, label) -> { w, h }. */
  function horizontal0(desc) { return desc.direction !== 'down'; }
  function layout(desc, measure) {
    var sizeFn = measure || sizeOf, horizontal = desc.direction !== 'down';
    var size = {}, unitOf = {}, groupsByKey = {};
    desc.parts.forEach(function (p) { var ic = desc.icons && desc.icons[p.key]; size[p.key] = ic ? { w: Math.max(ic.w + 24, 150), h: ic.h + ICON_LABEL_H + 12 } : sizeFn(p.kind, p.label); });
    var deg = {}; desc.connections.forEach(function (c) { if (c.from === c.to) return; deg[c.from] = deg[c.from] || { o: 0, i: 0 }; deg[c.to] = deg[c.to] || { o: 0, i: 0 }; deg[c.from].o++; deg[c.to].i++; });
    desc.parts.forEach(function (p) { var d0 = deg[p.key]; if (!d0 || p.kind === 'decision') return; var need = LANE * (Math.max(d0.o, d0.i) + 1); if (horizontal0(desc)) size[p.key].h = Math.max(size[p.key].h, need); else size[p.key].w = Math.max(size[p.key].w, need); });
    desc.groups.forEach(function (g) { groupsByKey[g.key] = { key: g.key, label: g.label, parts: [] }; });
    desc.parts.forEach(function (p) { if (p.group) groupsByKey[p.group].parts.push(p.key); });
    var map = function (sz) { return horizontal ? { fw: sz.w, cw: sz.h } : { fw: sz.h, cw: sz.w }; };
    var abs = function (f, c) { return horizontal ? { x: f, y: c } : { x: c, y: f }; };
    var labelGap = function (conns) {
      var gaps = {};
      return gaps;
    };
    /* inside each group */
    var blocks = {};
    Object.keys(groupsByKey).forEach(function (gk) {
      var g = groupsByKey[gk]; if (!g.parts.length) return;
      var inside = {}; g.parts.forEach(function (k) { inside[k] = 1; });
      var res = layered(g.parts.map(function (k) { var m = map(size[k]); return { id: k, fw: m.fw, cw: m.cw }; }),
        desc.connections.filter(function (c) { return inside[c.from] && inside[c.to]; }).map(function (c) { return [c.from, c.to]; }), edgeGaps(desc, inside, horizontal));
      var w = (horizontal ? res.flow : res.cross), h = (horizontal ? res.cross : res.flow);
      blocks[gk] = { res: res, w: w + PAD_X * 2, h: h + PAD_TOP + PAD_BOT, inside: inside };
    });
    /* the outer layout: loose parts and groups as single blocks */
    var units = [], unitSize = {};
    desc.parts.forEach(function (p) {
      var u = p.group && blocks[p.group] ? 'g:' + p.group : 'p:' + p.key;
      unitOf[p.key] = u;
      if (u.charAt(0) === 'p') { units.push({ id: u, ...map(size[p.key]) }); unitSize[u] = size[p.key]; }
    });
    Object.keys(blocks).forEach(function (gk) { var b = blocks[gk], m = map({ w: b.w, h: b.h }); units.push({ id: 'g:' + gk, fw: m.fw, cw: m.cw }); unitSize['g:' + gk] = { w: b.w, h: b.h }; });
    var outer = layered(units, desc.connections.map(function (c) { return [unitOf[c.from], unitOf[c.to]]; }), edgeGaps(desc, null, horizontal, unitOf));
    var place = function (u) { var cc = outer.centres[u], sz = unitSize[u], top = abs(cc.f, cc.c); return { x: top.x - sz.w / 2, y: top.y - sz.h / 2, w: sz.w, h: sz.h }; };
    var parts = {}, groups = {}, routes = [];
    desc.parts.forEach(function (p) { if (unitOf[p.key].charAt(0) === 'p') { var r = place(unitOf[p.key]); parts[p.key] = r; } });
    Object.keys(blocks).forEach(function (gk) {
      var b = blocks[gk], r = place('g:' + gk);
      groups[gk] = { x: r.x, y: r.y, w: r.w, h: r.h, label: groupsByKey[gk].label };
      Object.keys(b.res.centres).forEach(function (k) {
        var cc = b.res.centres[k], sz = size[k], pt = abs(cc.f, cc.c);
        parts[k] = { x: r.x + PAD_X + pt.x - sz.w / 2, y: r.y + PAD_TOP + pt.y - sz.h / 2, w: sz.w, h: sz.h };
      });
    });
    /* routes: the order of ranks tells which links run backward, and long links pass through their pieces */
    desc.connections.forEach(function (c, i) {
      var a = c.from, b = c.to, route = { index: i, back: false, via: [] };
      if (a === b) { route.loop = true; routes.push(route); return; }
      var ua = unitOf[a], ub = unitOf[b];
      if (ua === ub && ua.charAt(0) === 'g') {
        var res = blocks[ua.slice(2)].res, ia = res.idx[a], ib = res.idx[b], off = place(ua);
        route.back = !!res.back[ia + '>' + ib] || (!!res.back[ib + '>' + ia] && !res.back[ia + '>' + ib] && res.rank[ia] > res.rank[ib]);
        var key = route.back ? ib + '>' + ia : ia + '>' + ib, mids = res.pieces[key] || [];
        route.via = (route.back ? mids.slice().reverse() : mids).map(function (m) { var pt = abs(m.f, m.c); return { x: off.x + PAD_X + pt.x, y: off.y + PAD_TOP + pt.y }; });
      } else if (ua !== ub) {
        var oa = outer.idx[ua], ob = outer.idx[ub];
        route.back = !!outer.back[oa + '>' + ob];
        var okey = route.back ? ob + '>' + oa : oa + '>' + ob, omids = outer.pieces[okey] || [];
        route.via = (route.back ? omids.slice().reverse() : omids).map(function (m) { var pt = abs(m.f, m.c); return { x: pt.x, y: pt.y }; });
      } else route.back = false;
      routes.push(route);
    });
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    Object.keys(parts).forEach(function (k) { var r = parts[k]; minX = Math.min(minX, r.x); minY = Math.min(minY, r.y); maxX = Math.max(maxX, r.x + r.w); maxY = Math.max(maxY, r.y + r.h); });
    Object.keys(groups).forEach(function (k) { var r = groups[k]; minX = Math.min(minX, r.x); minY = Math.min(minY, r.y); maxX = Math.max(maxX, r.x + r.w); maxY = Math.max(maxY, r.y + r.h); });
    return { parts: parts, groups: groups, routes: routes, bounds: { x: minX, y: minY, w: maxX - minX, h: maxY - minY } };
  }
  /* room between ranks for connection labels when the flow runs left to right */
  function edgeGaps(desc, inside, horizontal, unitOf) { return null; }

  /* ---------- routing the arrows ----------
     Every arrow leaves and enters a part by the middle of a side (or a spread-out spot when several share a side) and
     runs in straight horizontal and vertical stretches round the other parts, never through them. The search is on a
     sparse grid made from the edges of the parts (grown by a margin), so it stays fast for big diagrams. */
  var SIDES = { r: [1, 0.5, 1, 0], l: [0, 0.5, -1, 0], b: [0.5, 1, 0, 1], t: [0.5, 0, 0, -1] };
  /* where along a side the nth arrow attaches: the middle, then alternately either side, LANE apart */
  function slotFrac(len, n) { var off = (n % 2 ? 1 : -1) * Math.ceil(n / 2) * LANE; return Math.max(0.1, Math.min(0.9, 0.5 + off / Math.max(len, 1))); }
  function routeConnectors(boxes, conns, opts) {
    var centreOnly = (opts && opts.centreOnly) || {};
    var margin = (opts && opts.margin) || ARROW_ROOM, horiz = !(opts && opts.direction === 'down');
    var keys = Object.keys(boxes), grown = {};
    keys.forEach(function (k) { var b = boxes[k]; grown[k] = { x1: b.x - margin, y1: b.y - margin, x2: b.x + b.w + margin, y2: b.y + b.h + margin }; });
    var used = {}; /* how many arrows already use each side */
    var out = [], pending = [];
    /* the sides to try for a connection, best first */
    function sidePairs(a, b) {
      var ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 }, cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 }, dx = cb.x - ca.x, dy = cb.y - ca.y, list = [];
      var h = dx >= 0 ? ['r', 'l'] : ['l', 'r'], v = dy >= 0 ? ['b', 't'] : ['t', 'b'];
      var primary = horiz ? (Math.abs(dx) > 1 ? h : v) : (Math.abs(dy) > 1 ? v : h);
      list.push(primary);
      list.push(primary === h ? v : h);
      list.push(['t', 't']); list.push(['b', 'b']); list.push(['r', 'r']); list.push(['l', 'l']);
      return list;
    }
    function portOf(key, side, take) {
      var s = SIDES[side], b = boxes[key], slot = used[key + side] || 0, f = centreOnly[key] ? 0.5 : slotFrac(s[3] ? b.w : b.h, slot);
      if (take) used[key + side] = slot + 1;
      var u = s[2] ? s[0] : f, v = s[3] ? s[1] : f;
      return { u: u, v: v, x: b.x + u * b.w, y: b.y + v * b.h, nx: s[2], ny: s[3], side: side };
    }
    /* the grid is built once, from the grown boxes and every port that could be needed */
    var ports = [];
    conns.forEach(function (c, i) {
      if (c.from === c.to || !boxes[c.from] || !boxes[c.to]) { pending.push(null); return; }
      var sp = sidePairs(boxes[c.from], boxes[c.to]);
      pending.push(sp);
    });
    var xsSet = {}, ysSet = {};
    keys.forEach(function (k) { var g = grown[k]; xsSet[g.x1] = 1; xsSet[g.x2] = 1; ysSet[g.y1] = 1; ysSet[g.y2] = 1; });
    /* possible stub lines: the middle and every slot of each side of each used box */
    var wanted = {};
    conns.forEach(function (c, i) { if (pending[i]) { wanted[c.from] = 1; wanted[c.to] = 1; } });
    var degree = {}; conns.forEach(function (c, i) { if (pending[i]) { degree[c.from] = (degree[c.from] || 0) + 1; degree[c.to] = (degree[c.to] || 0) + 1; } });
    Object.keys(wanted).forEach(function (k) {
      var b = boxes[k], n = Math.min(12, degree[k] || 1);
      for (var z = 0; z < n; z++) { xsSet[b.x + slotFrac(b.w, z) * b.w] = 1; ysSet[b.y + slotFrac(b.h, z) * b.h] = 1; }
    });
    function lanes(set) {
      var v = Object.keys(set).map(Number).sort(function (p, q) { return p - q; }), extra = 0;
      for (var i = 1; i < v.length && extra < 900; i++) { var span = v[i] - v[i - 1]; if (span >= 2 * LANE) for (var x = v[i - 1] + LANE; x < v[i] - LANE * 0.6 && extra < 900; x += LANE) { set[x] = 1; extra++; } }
    }
    if (keys.length <= 120) { lanes(xsSet); lanes(ysSet); }
    var xs = Object.keys(xsSet).map(Number).sort(function (p, q) { return p - q; }), ys = Object.keys(ysSet).map(Number).sort(function (p, q) { return p - q; });
    var X = xs.length, Y = ys.length;
    var xi = {}, yi = {}; xs.forEach(function (v, i) { xi[v] = i; }); ys.forEach(function (v, i) { yi[v] = i; });
    function lower(arr, v) { var lo = 0, hi = arr.length; while (lo < hi) { var m = (lo + hi) >> 1; if (arr[m] < v) lo = m + 1; else hi = m; } return lo; }
    /* hb[j*X+i]: the stretch from column i to i+1 along row j is inside a grown box; vb[i*Y+j]: likewise downwards */
    var hb = new Uint8Array(X * Y), vb = new Uint8Array(X * Y);
    keys.forEach(function (k) {
      var g = grown[k], ia = xi[g.x1], ib = xi[g.x2], ja = yi[g.y1], jb = yi[g.y2], i, j;
      for (j = ja + 1; j < jb; j++) for (i = ia; i < ib; i++) hb[j * X + i] |= 1;
      for (i = ia + 1; i < ib; i++) for (j = ja; j < jb; j++) vb[i * Y + j] |= 1;
    });
    var segUse = { h: new Uint8Array(X * Y), v: new Uint8Array(X * Y) };
    function inGrown(px, py, ex1, ex2) {
      for (var n = 0; n < keys.length; n++) { var k = keys[n]; if (k === ex1 || k === ex2) continue; var g = grown[k]; if (px > g.x1 && px < g.x2 && py > g.y1 && py < g.y2) return true; }
      return false;
    }
    /* A*: from the stub of one port to the stub of the other, in horizontal and vertical stretches */
    /* an arrow already running on a line closer than LANE counts as a neighbour: shared lanes are avoided */
    /* kept up to date by mark(): how many neighbouring lines already carry an arrow, so a search does not rescan them */
    var nearH = new Uint8Array(X * Y), nearV = new Uint8Array(X * Y);
    function near(vert, i, j) { return vert ? nearV[i * Y + j] : nearH[j * X + i]; }
    function bump(vert, i, j) {
      if (!vert) {
        for (var a = j - 1; a >= 0 && ys[j] - ys[a] < LANE * 0.9; a--) nearH[a * X + i]++;
        for (var b = j + 1; b < Y && ys[b] - ys[j] < LANE * 0.9; b++) nearH[b * X + i]++;
      } else {
        for (var c = i - 1; c >= 0 && xs[i] - xs[c] < LANE * 0.9; c--) nearV[c * Y + j]++;
        for (var e = i + 1; e < X && xs[e] - xs[i] < LANE * 0.9; e++) nearV[e * Y + j]++;
      }
    }
    var work = null, spent = 0, budget = (opts && opts.budget) || 1200000;
    function search(s, t, capN) {
      var si = lower(xs, s.x), sj = lower(ys, s.y), ti = lower(xs, t.x), tj = lower(ys, t.y);
      if (xs[si] !== s.x || ys[sj] !== s.y || xs[ti] !== t.x || ys[tj] !== t.y) return null;
      var N = X * Y; if (!work || work.n !== N) work = { n: N, best: new Float64Array(N), from: new Int32Array(N), dir: new Int8Array(N), mark: new Uint32Array(N), closed: new Uint32Array(N), gen: 0 };
      var best = work.best, from = work.from, dir = work.dir, closed = work.closed, gen = ++work.gen, mk = work.mark;
      var heap = [], count = 0;
      function push(n, f) { heap.push([f, n]); var i = heap.length - 1; while (i > 0) { var p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; var t0 = heap[p]; heap[p] = heap[i]; heap[i] = t0; i = p; } }
      function pop() { var top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; var i = 0; for (;;) { var l = 2 * i + 1, r = l + 1, m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; var t1 = heap[m]; heap[m] = heap[i]; heap[i] = t1; i = m; } } return top; }
      var start = sj * X + si, goal = tj * X + ti;
      mk[start] = gen; from[start] = -1; dir[start] = -1; best[start] = 0; push(start, Math.abs(xs[ti] - xs[si]) + Math.abs(ys[tj] - ys[sj]));
      var DX = [1, -1, 0, 0], DY = [0, 0, 1, -1];
      while (heap.length) {
        var cur = pop()[1]; if (closed[cur] === gen) continue; closed[cur] = gen;
        if (cur === goal) break;
        if (++count > capN || ++spent > budget) { return null; }
        var ci = cur % X, cj = (cur - ci) / X;
        for (var d = 0; d < 4; d++) {
          var ni = ci + DX[d], nj = cj + DY[d]; if (ni < 0 || nj < 0 || ni >= X || nj >= Y) continue;
          var blocked, used0;
          if (d === 0) { blocked = hb[cj * X + ci]; used0 = segUse.h[cj * X + ci] + near(0, ci, cj); }
          else if (d === 1) { blocked = hb[cj * X + ni]; used0 = segUse.h[cj * X + ni] + near(0, ni, cj); }
          else if (d === 2) { blocked = vb[ci * Y + cj]; used0 = segUse.v[ci * Y + cj] + near(1, ci, cj); }
          else { blocked = vb[ci * Y + nj]; used0 = segUse.v[ci * Y + nj] + near(1, ci, nj); }
          if (blocked) continue;
          var nn = nj * X + ni; if (closed[nn] === gen) continue;
          var len = Math.abs(xs[ni] - xs[ci]) + Math.abs(ys[nj] - ys[cj]);
          var cost = best[cur] + len + (dir[cur] >= 0 && dir[cur] !== d ? 40 : 0) + used0 * 140;
          if (mk[nn] !== gen || cost < best[nn]) { mk[nn] = gen; best[nn] = cost; from[nn] = cur; dir[nn] = d; push(nn, cost + Math.abs(xs[ti] - xs[ni]) + Math.abs(ys[tj] - ys[nj])); }
        }
      }
      if (mk[goal] !== gen || closed[goal] !== gen) return null;
      var path = [], n = goal; while (n >= 0) { var i2 = n % X; path.push({ x: xs[i2], y: ys[(n - i2) / X] }); n = from[n]; }
      path.reverse();
      return path;
    }
    function mark(path) {
      for (var k = 1; k < path.length; k++) {
        var p = path[k - 1], q = path[k], i0 = xi[Math.min(p.x, q.x)], i1 = xi[Math.max(p.x, q.x)], j0 = yi[Math.min(p.y, q.y)], j1 = yi[Math.max(p.y, q.y)], i, j;
        if (p.y === q.y) for (i = i0; i < i1; i++) { if (!segUse.h[j0 * X + i]) bump(0, i, j0); segUse.h[j0 * X + i] = Math.min(255, segUse.h[j0 * X + i] + 1); }
        else for (j = j0; j < j1; j++) { if (!segUse.v[i0 * Y + j]) bump(1, i0, j); segUse.v[i0 * Y + j] = Math.min(255, segUse.v[i0 * Y + j] + 1); }
      }
    }
    function simplify(pts) {
      var o = [pts[0]];
      for (var k = 1; k < pts.length - 1; k++) { var a = o[o.length - 1], b = pts[k], c = pts[k + 1]; if ((a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y)) continue; o.push(b); }
      o.push(pts[pts.length - 1]); return o;
    }
    var report = [];
    conns.forEach(function (c, i) {
      var a = boxes[c.from], b = boxes[c.to];
      if (!pending[i]) { out.push({ loop: true }); return; }
      var pairs = pending[i], chosen = null, tried = 0;
      for (var n = 0; n < pairs.length && !chosen; n++) {
        var sa = pairs[n][0], sb = pairs[n][1];
        var p0 = portOf(c.from, sa, false), p1 = portOf(c.to, sb, false);
        var s0 = { x: p0.x + p0.nx * margin, y: p0.y + p0.ny * margin }, s1 = { x: p1.x + p1.nx * margin, y: p1.y + p1.ny * margin };
        /* a stub that lands inside another part's margin is no good */
        if (inGrown(s0.x, s0.y, c.from, c.to) || inGrown(s1.x, s1.y, c.from, c.to)) continue;
        /* the stub sits on the grown boundary of its own part, which the grid knows; any x or y not on the grid is added only if it is */
        var route = spent >= budget ? null : search(s0, s1, 600 + 60 * (Math.abs(lower(xs, s0.x) - lower(xs, s1.x)) + Math.abs(lower(ys, s0.y) - lower(ys, s1.y))));
        tried++;
        if (route) chosen = { pair: pairs[n], p0: portOf(c.from, sa, true), p1: portOf(c.to, sb, true), route: route, s0: s0, s1: s1 };
      }
      if (!chosen) {
        /* nothing clear was found: a straight line between the facing sides, and say so */
        var q = pairs[0], f0 = portOf(c.from, q[0], true), f1 = portOf(c.to, q[1], true);
        out.push({ u0: f0.u, v0: f0.v, u1: f1.u, v1: f1.v, via: [], routed: false });
        report.push({ connection: c.from + '>' + c.to, problem: 'no clear path; the arrow is drawn straight and may pass near another part' });
        return;
      }
      var path = [{ x: chosen.p0.x, y: chosen.p0.y }].concat(chosen.route, [{ x: chosen.p1.x, y: chosen.p1.y }]);
      var pts = simplify(path);
      mark(pts);
      out.push({ u0: chosen.p0.u, v0: chosen.p0.v, u1: chosen.p1.u, v1: chosen.p1.v, via: pts.slice(1, -1), routed: true });
    });
    return { routes: out, report: report };
  }


  /* ---------- elements ---------- */
  function base(id, type, x, y, w, h, extra) {
    var e = { id: id, type: type, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), text: '', color: 'none', stroke: '', fillStyle: 'solid', sw: 2, dash: 'solid', op: 100, rough: 1, seed: 1, ff: 'hand', fs: FS };
    for (var k in extra) if (has(extra, k)) e[k] = extra[k];
    return e;
  }
  /* Elements for a description and its layout. Colours are names from the app's own palette, so they follow the light and dark theme. */
  function build(desc, lay, opts) {
    var c = C(), els = [], n = 0, prefix = (opts && opts.prefix) || 'd', byKey = {};
    var nid = function () { return prefix + (++n).toString(36); };
    var gid = {};
    Object.keys(lay.groups).forEach(function (gk) {
      var g = lay.groups[gk], grp = 'g' + prefix + gk.length + hash(gk).toString(36).slice(0, 5);
      gid[gk] = grp;
      var rect = base(nid(), 'rect', g.x, g.y, g.w, g.h, { dash: 'dashed', rough: 0, sw: 2, op: 70, seed: 1 + hash('g' + gk) % 1e9, dk: ('g.' + gk).slice(0, 60), g: grp, gn: g.label.slice(0, 80) });
      var gsec = (desc.groups.filter(function (x) { return x.key === gk; })[0] || {}).section; if (gsec && ROLE_COLORS[gsec]) { rect.color = ROLE_COLORS[gsec]; rect.op = 35; }
      els.push(rect);
      els.push(base(nid(), 'text', g.x + 14, g.y + 10, Math.min(g.w - 28, 260), 26, { text: g.label, fs: 18, ff: 'hand', rough: 0, dk: ('gl.' + gk).slice(0, 60), g: grp }));
    });
    desc.parts.forEach(function (p) {
      var ico = desc.icons && desc.icons[p.key];
      if (ico) {
        /* a library part: a faint frame the arrows join, the item's own elements, and the label under it, as one library group */
        var rr = lay.parts[p.key], gname = ('gi' + prefix + hash(p.key).toString(36)).slice(0, 40);
        var frame = base(nid(), 'rect', rr.x, rr.y, rr.w, rr.h, { color: 'none', rough: 0, sw: 1, op: 25, dk: p.key, seed: 1 + hash(p.key) % 1e9, g: gname, gn: p.label.slice(0, 80), gs: 'library' });
        if (p.group && gid[p.group]) { /* inside a section the frame carries that group; the icon keeps its own */ }
        byKey[p.key] = frame; els.push(frame);
        var dx = rr.x + (rr.w - ico.w) / 2 - ico.x, dy = rr.y + 6 - ico.y;
        ico.els.forEach(function (ie) { var c2 = JSON.parse(JSON.stringify(ie)); c2.id = nid(); delete c2.dk; c2.x = Math.round(c2.x + dx); c2.y = Math.round(c2.y + dy); c2.g = gname; c2.gs = 'library'; c2.gn = p.label.slice(0, 80); els.push(c2); });
        els.push(base(nid(), 'text', rr.x + 6, rr.y + rr.h - ICON_LABEL_H, rr.w - 12, 26, { text: soften(p.label), fs: 16, ff: 'hand', rough: 0, g: gname, gs: 'library', gn: p.label.slice(0, 80) }));
        return;
      }
      var r = lay.parts[p.key], t = shapeType(p.kind), extra = { text: p.kind === 'code' ? p.label : soften(p.label), color: p.kind === 'code' ? 'none' : ROLE_COLORS[p.role || KIND_ROLE[p.kind]] || COLORS[p.kind], dk: p.key, seed: 1 + hash(p.key) % 1e9 };
      if (p.kind === 'external') { extra.dash = 'dashed'; }
      if (t === 'code') { extra.rough = 0; extra.color = 'none'; extra.stroke = ''; extra.lang = 'auto'; extra.cfs = 13; extra.cth = ''; }
      if (t === 'sticky') { extra.stroke = ''; extra.sw = 1; }
      var e = base(nid(), t, r.x, r.y, r.w, r.h, extra);
      if (p.group && gid[p.group]) e.g = gid[p.group];
      byKey[p.key] = e; els.push(e);
    });
    var rects = {}; desc.parts.forEach(function (p) { rects[p.key] = lay.parts[p.key]; });
    var centre = {}; desc.parts.forEach(function (p) { if (shapeType(p.kind) === 'diamond' || shapeType(p.kind) === 'ellipse') centre[p.key] = 1; });
    var routed = routeConnectors(rects, desc.connections, { direction: desc.direction, margin: ARROW_ROOM, centreOnly: centre });
    if (opts && opts.routing) routed.report.forEach(function (r) { opts.routing.push(r); });
    desc.connections.forEach(function (cn, i) {
      var a = byKey[cn.from], b = byKey[cn.to], route = lay.routes[i], rt = routed.routes[i];
      var horiz = desc.direction !== 'down';
      var at = function (el, u, v) { return { x: el.x + u * el.w, y: el.y + v * el.h }; };
      var e = base(nid(), 'arrow', 0, 0, 0, 0, { text: cn.label, dash: cn.style === 'dashed' ? 'dashed' : 'solid', rough: 0, sw: 2, fs: 16, ah0: '', ah1: 'arrow', seed: 1 + hash(cn.from + '>' + cn.to + i) % 1e9 });
      if (route && route.loop) {
        /* a loop on one part: from the top right round to the top left, held at fixed spots */
        e.b0 = { id: a.id, u: 0.72, v: 0 }; e.b1 = { id: a.id, u: 0.28, v: 0 };
        e.x = a.x + a.w * 0.72; e.y = a.y; e.w = a.w * 0.44; e.h = 0;
        e.pts = [[0, 0], [-a.w * 0.44, 0]]; e.cp = [-a.w * 0.22, -70];
      } else if (rt && !rt.loop) {
        e.b0 = { id: a.id, u: rt.u0, v: rt.v0 }; e.b1 = { id: b.id, u: rt.u1, v: rt.v1 };
        var q0 = { x: a.x + rt.u0 * a.w, y: a.y + rt.v0 * a.h }, q1 = { x: b.x + rt.u1 * b.w, y: b.y + rt.v1 * b.h };
        var all = [q0].concat(rt.via, [q1]);
        e.x = q0.x; e.y = q0.y;
        e.pts = all.map(function (q) { return [q.x - q0.x, q.y - q0.y]; });
        var xs2 = e.pts.map(function (q) { return q[0]; }), ys2 = e.pts.map(function (q) { return q[1]; });
        e.w = Math.max.apply(null, xs2) - Math.min.apply(null, xs2); e.h = Math.max.apply(null, ys2) - Math.min.apply(null, ys2);
      } else {
        /* held on the sides that face each other (the top, or the right when flowing down, for a link going back) */
        var back = !!(route && route.back);
        var s0 = back ? (horiz ? [0.5, 0] : [1, 0.5]) : (horiz ? [1, 0.5] : [0.5, 1]);
        var s1 = back ? s0 : (horiz ? [0, 0.5] : [0.5, 0]);
        e.b0 = { id: a.id, u: s0[0], v: s0[1] }; e.b1 = { id: b.id, u: s1[0], v: s1[1] };
        var p0 = at(a, s0[0], s0[1]), p1 = at(b, s1[0], s1[1]), via = route ? route.via : [];
        var abs = [p0].concat(via, [p1]);
        e.x = p0.x; e.y = p0.y;
        e.pts = abs.map(function (q) { return [q.x - p0.x, q.y - p0.y]; });
        if (back && !via.length) {
          var bow = 70 + Math.min(120, Math.hypot(p1.x - p0.x, p1.y - p0.y) / 6);
          e.cp = [(p1.x - p0.x) / 2 + (horiz ? 0 : 2 * bow), (p1.y - p0.y) / 2 + (horiz ? -2 * bow : 0)];
        }
        var xs = e.pts.map(function (q) { return q[0]; }), ys = e.pts.map(function (q) { return q[1]; });
        e.w = Math.max.apply(null, xs) - Math.min.apply(null, xs); e.h = Math.max.apply(null, ys) - Math.min.apply(null, ys);
      }
      els.push(e);
    });
    var board = { els: els, links: [] };
    c.cleanBoard(board);
    c.settle(board.els);
    /* arrows that run side by side closer than 14 px are reported, so the description can be changed */
    if (opts && opts.routing) {
      var segs = [], fin = board.els;
      fin.forEach(function (a) {
        if (a.type !== 'arrow' || !a.pts || a.pts.length < 2 || !a.b0 || !a.b1) return;
        for (var k = 1; k < a.pts.length; k++) {
          var x1 = a.x + a.pts[k - 1][0], y1 = a.y + a.pts[k - 1][1], x2 = a.x + a.pts[k][0], y2 = a.y + a.pts[k][1];
          if (Math.abs(y1 - y2) < 0.5 && Math.abs(x1 - x2) > 30) segs.push({ a: a, h: true, c: y1, lo: Math.min(x1, x2), hi: Math.max(x1, x2) });
          else if (Math.abs(x1 - x2) < 0.5 && Math.abs(y1 - y2) > 30) segs.push({ a: a, h: false, c: x1, lo: Math.min(y1, y2), hi: Math.max(y1, y2) });
        }
      });
      var said = {}, byId = {}, nm = function (el) { return (el && (el.dk || el.id)) || '?'; };
      fin.forEach(function (x) { byId[x.id] = x; });
      if (segs.length < 3000) for (var i1 = 0; i1 < segs.length; i1++) for (var i2 = i1 + 1; i2 < segs.length; i2++) {
        var p = segs[i1], q = segs[i2];
        if (p.h !== q.h || p.a === q.a || Math.abs(p.c - q.c) >= 14 || Math.min(p.hi, q.hi) - Math.max(p.lo, q.lo) < 30) continue;
        if (p.a.b0.id === q.a.b0.id || p.a.b1.id === q.a.b1.id || p.a.b0.id === q.a.b1.id || p.a.b1.id === q.a.b0.id) continue;
        var key = p.a.id + '|' + q.a.id; if (said[key]) continue; said[key] = 1;
        var t1 = nm(byId[p.a.b0.id]) + '>' + nm(byId[p.a.b1.id]), t2 = nm(byId[q.a.b0.id]) + '>' + nm(byId[q.a.b1.id]);
        opts.routing.push({ connection: t1, problem: 'runs ' + Math.round(Math.abs(p.c - q.c)) + ' px from the arrow ' + t2 + '; give them more room (group differently or remove a connection)' });
      }
    }
    return board.els;
  }

  /* ---------- checking a board ---------- */
  function isPart(e) { return !!e.dk && e.dk.indexOf('g.') !== 0 && e.dk.indexOf('gl.') !== 0 && ({ rect: 1, ellipse: 1, diamond: 1, sticky: 1, code: 1 })[e.type]; }
  function nameOf(e) { return e.dk || (e.text ? String(e.text).slice(0, 30) : e.id); }
  function boxesTouch(a, b, gap) { return a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap; }
  function segHitsBox(p, q, r) {
    var t0 = 0, t1 = 1, dx = q[0] - p[0], dy = q[1] - p[1], pp = [-dx, dx, -dy, dy], qq = [p[0] - r.x, r.x + r.w - p[0], p[1] - r.y, r.y + r.h - p[1]];
    for (var i = 0; i < 4; i++) {
      if (pp[i] === 0) { if (qq[i] < 0) return false; }
      else { var t = qq[i] / pp[i]; if (pp[i] < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; } }
    }
    return true;
  }
  /* what is wrong with the drawing: [{ kind, ids, where }]. Empty means it reads well. */
  function check(board) {
    var c = C(), els = (board && board.els) || [], problems = [], parts = els.filter(isPart), lh = FS * 1.25;
    for (var i = 0; i < parts.length; i++) for (var j = i + 1; j < parts.length; j++) {
      if (boxesTouch(c.bb(parts[i]), c.bb(parts[j]), -1)) problems.push({ kind: 'overlap', ids: [parts[i].id, parts[j].id], where: '"' + nameOf(parts[i]) + '" overlaps "' + nameOf(parts[j]) + '"' });
    }
    parts.forEach(function (e) {
      if (!e.text || e.type === 'code') return;
      var L = textLines(e), usable = e.type === 'diamond' ? e.h * 0.5 : e.type === 'ellipse' ? e.h * 0.7 : e.h - (e.type === 'sticky' ? 24 : 20);
      if (L.lines.length * L.lh > usable + 0.5) problems.push({ kind: 'label-too-tall', ids: [e.id], where: 'the label of "' + nameOf(e) + '" does not fit its shape' });
    });
    var arrows = els.filter(function (e) { return e.type === 'arrow'; }), bound = {};
    var present = {}; els.forEach(function (e) { present[e.id] = 1; });
    arrows.forEach(function (a) {
      /* an arrow must start and end on a part: a loose end is reported, so it can be fixed */
      var open = ['b0', 'b1'].filter(function (k) { return !a[k] || !present[a[k].id]; });
      if (open.length) problems.push({ kind: 'loose-arrow', ids: [a.id], where: 'an arrow is not attached to a part at its ' + (open.length === 2 ? 'start or end' : open[0] === 'b0' ? 'start' : 'end') + '; connect it between two parts' });
    });
    arrows.forEach(function (a) {
      ['b0', 'b1'].forEach(function (k) { if (a[k]) bound[a[k].id] = 1; });
      var ends = [a.b0 && a.b0.id, a.b1 && a.b1.id], pts = c.curvePts(a);
      parts.forEach(function (p) {
        if (ends.indexOf(p.id) >= 0) return;
        var r = c.bb(p), inner = { x: r.x + 3, y: r.y + 3, w: r.w - 6, h: r.h - 6 };
        for (var k = 1; k < pts.length; k++) if (segHitsBox(pts[k - 1], pts[k], inner)) { problems.push({ kind: 'crosses-part', ids: [a.id, p.id], where: 'a connection passes through "' + nameOf(p) + '"' }); return; }
      });
    });
    if (arrows.length) parts.forEach(function (p) { if (!bound[p.id]) problems.push({ kind: 'loose-part', ids: [p.id], where: '"' + nameOf(p) + '" has no connection' }); });
    return problems;
  }

  /* validate, lay out, build and check in one go. Returns { ok, faults } or { ok, els, problems, layout, description }. */
  var draw = function (input, opts) {
    var v = validate(input);
    if (!v.ok) return { ok: false, faults: v.faults };
    var asked = (opts && opts.icons) || null;
    if (asked) {
      var icons = {};
      v.description.parts.forEach(function (p) {
        if (!p.icon || !asked[p.key]) return;
        var conv = C().fromExcalidraw(JSON.parse(JSON.stringify(asked[p.key])));
        var u = conv.els.length ? C().drawnBounds(conv.els) : null;
        if (u) icons[p.key] = { els: conv.els, x: u.x, y: u.y, w: Math.ceil(u.w), h: Math.ceil(u.h) };
      });
      Object.defineProperty(v.description, 'icons', { value: icons, enumerable: false });
    }
    var lay = layout(v.description, opts && opts.measure), routing = [], els = build(v.description, lay, Object.assign({}, opts, { routing: routing }));
    return { ok: true, description: v.description, layout: lay, els: els, routing: routing, problems: check({ els: els }) };
  };

  /* ---------- reading and changing a board that already exists ---------- */
  var SHAPES = { rect: 1, ellipse: 1, diamond: 1, sticky: 1, code: 1 };
  function isGroupRect(e) { return e.type === 'rect' && typeof e.dk === 'string' && e.dk.indexOf('g.') === 0; }
  function isGroupLabel(e) { return e.type === 'text' && typeof e.dk === 'string' && e.dk.indexOf('gl.') === 0; }
  function kindOf(e) {
    if (e.type === 'diamond') return 'decision';
    if (e.type === 'sticky') return 'note';
    if (e.type === 'code') return 'code';
    if (e.type === 'ellipse') return e.color === 'peach' ? 'end' : 'start';
    if (e.color === 'lavender') return 'store';
    if (e.dash === 'dashed' || e.color === 'gray') return 'external';
    return 'step';
  }
  /* the key of every part, the same way each time: its dk, or its element id when it was drawn by hand; a repeat gets -2, -3 */
  function keyed(els) {
    var used = {}, byKey = {}, keyOf = {}, hand = {};
    els.forEach(function (e) {
      if (!SHAPES[e.type] || isGroupRect(e)) return;
      var k = typeof e.dk === 'string' && KEY.test(e.dk) ? e.dk : String(e.id).replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 60) || 'part';
      if (!(typeof e.dk === 'string' && KEY.test(e.dk))) hand[e.id] = true;
      var key = k, n = 1;
      while (used[key]) { n++; key = (k.slice(0, 56) + '-' + n); }
      used[key] = 1; byKey[key] = e; keyOf[e.id] = key;
    });
    return { byKey: byKey, keyOf: keyOf, hand: hand };
  }
  function labelOf(e) { return String(e.text || '').replace(/\n/g, e.type === 'code' ? '\n' : ' '); }
  function groupsOf(els) {
    var out = [];
    els.forEach(function (e) { if (isGroupRect(e)) { var lab = els.filter(function (x) { return isGroupLabel(x) && x.g === e.g; })[0]; out.push({ key: e.dk.slice(2), label: (lab && lab.text) || e.gn || e.dk.slice(2), rect: e }); } });
    return out;
  }
  /* the graph form of a board (contracts/diagram-description.md): parts, groups, connections, and what is neither */
  function read(board) {
    var els = (board && board.els) || [], K = keyed(els), groups = groupsOf(els), byGrp = {};
    groups.forEach(function (g) { byGrp[g.rect.g] = g.key; });
    var parts = Object.keys(K.byKey).map(function (key) {
      var e = K.byKey[key], p = { key: key, label: labelOf(e), kind: kindOf(e) };
      if (e.g && byGrp[e.g]) p.group = byGrp[e.g];
      if (K.hand[e.id]) p.hand = true;
      return p;
    });
    var conns = [], other = [], dx = 0, dy = 0;
    els.forEach(function (e) {
      if (SHAPES[e.type] || isGroupLabel(e)) return;
      var a = e.type === 'arrow' && e.b0 && e.b1 && K.keyOf[e.b0.id] && K.keyOf[e.b1.id];
      if (a) {
        var from = K.byKey[K.keyOf[e.b0.id]], to = K.byKey[K.keyOf[e.b1.id]], cn = { from: K.keyOf[e.b0.id], to: K.keyOf[e.b1.id] };
        if (e.text) cn.label = String(e.text);
        if (e.dash === 'dashed') cn.style = 'dashed';
        conns.push(cn); dx += Math.abs(to.x - from.x); dy += Math.abs(to.y - from.y);
      } else other.push({ id: e.id, kind: e.type, x: Math.round(e.x), y: Math.round(e.y), w: Math.round(e.w), h: Math.round(e.h), text: e.text ? String(e.text).slice(0, 80) : '' });
    });
    var g = { title: (board && board.name) || 'Diagram', direction: dx >= dy ? 'right' : 'down', parts: parts, groups: groups.map(function (x) { return { key: x.key, label: x.label }; }), connections: conns, other: other };
    g.moved = movedKeys(g, K);
    g.moved.forEach(function (k) { g.parts.forEach(function (p) { if (p.key === k) p.moved = true; }); });
    return g;
  }
  /* parts whose place is not where a fresh layout of the same graph would put them */
  function movedKeys(g, K) {
    if (!g.parts.length) return [];
    var desc = { title: g.title, direction: g.direction, parts: g.parts.map(function (p) { return { key: p.key, label: p.label, kind: p.kind, group: p.group }; }), groups: g.groups, connections: g.connections.map(function (c) { return { from: c.from, to: c.to, label: c.label, style: c.style }; }) };
    var lay;
    try { lay = layout(desc); } catch (e) { return g.parts.map(function (p) { return p.key; }); }
    return g.parts.filter(function (p) { var e = K.byKey[p.key], r = lay.parts[p.key]; return !r || Math.abs(e.x - r.x) > 2 || Math.abs(e.y - r.y) > 2; }).map(function (p) { return p.key; });
  }

  /* an arrow between two shapes, held on the sides that face each other */
  function link(a, b, label, style, id) {
    var e = base(id, 'arrow', 0, 0, 0, 0, { text: label || '', dash: style === 'dashed' ? 'dashed' : 'solid', rough: 0, sw: 2, fs: 16, ah0: '', ah1: 'arrow', seed: 1 + hash(a.id + b.id) % 1e9 });
    if (a === b) {
      e.b0 = { id: a.id, u: 0.72, v: 0 }; e.b1 = { id: a.id, u: 0.28, v: 0 };
      e.x = a.x + a.w * 0.72; e.y = a.y; e.w = a.w * 0.44; e.h = 0; e.pts = [[0, 0], [-a.w * 0.44, 0]]; e.cp = [-a.w * 0.22, -70];
      return e;
    }
    var ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 }, cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 }, ddx = cb.x - ca.x, ddy = cb.y - ca.y, s0, s1;
    if (Math.abs(ddx) >= Math.abs(ddy)) { s0 = ddx >= 0 ? [1, 0.5] : [0, 0.5]; s1 = ddx >= 0 ? [0, 0.5] : [1, 0.5]; }
    else { s0 = ddy >= 0 ? [0.5, 1] : [0.5, 0]; s1 = ddy >= 0 ? [0.5, 0] : [0.5, 1]; }
    var p0 = { x: a.x + s0[0] * a.w, y: a.y + s0[1] * a.h }, p1 = { x: b.x + s1[0] * b.w, y: b.y + s1[1] * b.h };
    e.b0 = { id: a.id, u: s0[0], v: s0[1] }; e.b1 = { id: b.id, u: s1[0], v: s1[1] };
    e.x = p0.x; e.y = p0.y; e.pts = [[0, 0], [p1.x - p0.x, p1.y - p0.y]]; e.w = Math.abs(p1.x - p0.x); e.h = Math.abs(p1.y - p0.y);
    return e;
  }
  /* the nearest free spot beside `anchor` for a w by h part; null anchor means below everything */
  function freeSpot(els, anchor, w, h, horizontal) {
    var c = C(), boxes = els.filter(function (e) { return SHAPES[e.type] && !isGroupRect(e); }).map(function (e) { return c.bb(e); });
    var free = function (r) { return !boxes.some(function (b) { return boxesTouch(r, b, MIN_GAP); }); };
    if (anchor) {
      var step = (horizontal ? h : w) + MIN_GAP;
      for (var k = 0; k < 30; k++) for (var sgn = 0; sgn < (k ? 2 : 1); sgn++) {
        var off = (sgn ? -k : k) * step, r = horizontal ? { x: anchor.x + anchor.w + FLOW_GAP, y: anchor.y + off, w: w, h: h } : { x: anchor.x + off, y: anchor.y + anchor.h + FLOW_GAP, w: w, h: h };
        if (free(r)) return r;
      }
    }
    var u = c.drawnBounds(els);
    return u ? { x: u.x, y: u.y + u.h + GAP, w: w, h: h } : { x: 0, y: 0, w: w, h: h };
  }
  var blank = function (v) { return typeof v !== 'string' || !v.trim(); };
  /* change only what the patch names: add, rename, connect, disconnect, remove, or lay it all out again (relayout, and force when parts were moved).
     Returns { ok, faults } (nothing changed) or { ok, graph, problems }. */
  function update(board, patch) {
    var c = C(), faults = [], p = isObj(patch) ? patch : {}, els = board.els, K = keyed(els), g0 = read(board);
    var add = isObj(p.add) ? p.add : {}, addParts = Array.isArray(add.parts) ? add.parts : [], addConns = Array.isArray(add.connections) ? add.connections : [];
    var rename = Array.isArray(p.rename) ? p.rename : [], disconnect = Array.isArray(p.disconnect) ? p.disconnect : [], connect = Array.isArray(p.connect) ? p.connect : [], remove = Array.isArray(p.remove) ? p.remove : [];
    var groupKeys = g0.groups.map(function (g) { return g.key; }), allKeys = Object.keys(K.byKey);
    var exists = function (k) { return has(K.byKey, k); };
    var removing = {}; remove.forEach(function (k) { removing[k] = 1; });
    var future = allKeys.filter(function (k) { return !removing[k]; });
    var seen = {};
    addParts.forEach(function (x, i) {
      var at = 'add.parts[' + i + ']';
      if (!isObj(x) || typeof x.key !== 'string' || !KEY.test(x.key)) { fault(faults, at + '.key', 'a key is 1 to 60 letters, digits, "-", "_" or "."'); return; }
      if (exists(x.key) || seen[x.key]) fault(faults, at + '.key', 'a part with key "' + x.key + '" already exists');
      seen[x.key] = 1;
      if (blank(x.label) || x.label.length > LIMITS.label) fault(faults, at + '.label', 'the label must be 1 to ' + LIMITS.label + ' characters');
      if (x.kind !== undefined && KINDS.indexOf(x.kind) < 0) fault(faults, at + '.kind', 'the kind must be one of ' + KINDS.join(', '));
      if (x.group !== undefined && groupKeys.indexOf(x.group) < 0) fault(faults, at + '.group', 'no group with key "' + x.group + '"', hintFor(String(x.group), groupKeys));
    });
    var afterKeys = future.concat(Object.keys(seen));
    var checkConn = function (list, at, must) {
      list.forEach(function (x, i) {
        ['from', 'to'].forEach(function (side) {
          if (!isObj(x) || typeof x[side] !== 'string' || afterKeys.indexOf(x[side]) < 0) fault(faults, at + '[' + i + '].' + side, 'no part with key "' + (isObj(x) ? x[side] : '') + '"', isObj(x) ? hintFor(String(x[side]), afterKeys) : undefined);
        });
        if (isObj(x) && x.label !== undefined && (typeof x.label !== 'string' || x.label.length > LIMITS.edgeLabel)) fault(faults, at + '[' + i + '].label', 'a label is at most ' + LIMITS.edgeLabel + ' characters');
      });
    };
    checkConn(addConns, 'add.connections'); checkConn(connect, 'connect');
    disconnect.forEach(function (x, i) {
      if (!isObj(x) || !g0.connections.some(function (cn) { return cn.from === x.from && cn.to === x.to; })) fault(faults, 'disconnect[' + i + ']', 'there is no connection from "' + (isObj(x) ? x.from : '') + '" to "' + (isObj(x) ? x.to : '') + '"');
    });
    rename.forEach(function (x, i) {
      if (!isObj(x) || (!exists(x.key) && groupKeys.indexOf(x.key) < 0)) fault(faults, 'rename[' + i + '].key', 'no part or group with key "' + (isObj(x) ? x.key : '') + '"', isObj(x) ? hintFor(String(x.key), allKeys.concat(groupKeys)) : undefined);
      else if (blank(x.label) || x.label.length > LIMITS.label) fault(faults, 'rename[' + i + '].label', 'the label must be 1 to ' + LIMITS.label + ' characters');
    });
    remove.forEach(function (k, i) { if (!exists(k)) fault(faults, 'remove[' + i + ']', 'no part with key "' + k + '"', hintFor(String(k), allKeys)); });
    if (allKeys.length + addParts.length - remove.length > LIMITS.parts) fault(faults, 'add.parts', 'the board would have more than ' + LIMITS.parts + ' parts');
    if (p.relayout && !p.force && g0.moved.length && !g0.parts.every(function (x) { return x.hand; }) && g0.moved.length) fault(faults, 'relayout', 'these parts were moved or added since they were laid out: ' + g0.moved.slice(0, 8).join(', ') + '. Laying the board out again would move them back', 'send "force": true to lay everything out again');
    if (faults.length) return { ok: false, faults: faults };

    /* 1. remove (with the connections that touch the part) */
    remove.forEach(function (k) {
      var e = K.byKey[k];
      board.els = els = els.filter(function (x) { return x !== e && !(x.type === 'arrow' && ((x.b0 && x.b0.id === e.id) || (x.b1 && x.b1.id === e.id))); });
    });
    var idOf = function (k) { return K.byKey[k]; };
    /* 2. rename */
    rename.forEach(function (x) {
      var e = idOf(x.key);
      if (e) { e.text = e.type === 'code' ? x.label : soften(x.label); return; }
      groupsOf(els).forEach(function (g) { if (g.key === x.key) { els.forEach(function (t) { if (isGroupLabel(t) && t.g === g.rect.g) t.text = x.label; }); g.rect.gn = x.label.slice(0, 80); } });
    });
    /* 3. disconnect */
    disconnect.forEach(function (x) {
      board.els = els = els.filter(function (a) { return !(a.type === 'arrow' && a.b0 && a.b1 && K.keyOf[a.b0.id] === x.from && K.keyOf[a.b1.id] === x.to); });
    });
    /* 4. new parts, each beside the part it connects to */
    var horizontal = g0.direction !== 'down', serial = Date.now().toString(36), n = 0, made = {};
    var newId = function () { return 'u' + serial + (++n).toString(36); };
    addParts.forEach(function (x) {
      var kind = x.kind || 'step', sz = sizeOf(kind, x.label);
      var rel = addConns.concat(connect).filter(function (cn) { return cn.from === x.key || cn.to === x.key; })[0];
      var other = rel && (rel.from === x.key ? rel.to : rel.from), anchor = other && (idOf(other) || made[other]);
      var spot = freeSpot(els, anchor || null, sz.w, sz.h, horizontal), t = shapeType(kind);
      var extra = { text: kind === 'code' ? x.label : soften(x.label), color: COLORS[kind], dk: x.key, seed: 1 + hash(x.key) % 1e9 };
      if (kind === 'external') extra.dash = 'dashed';
      if (t === 'code') { extra.rough = 0; extra.color = 'none'; extra.stroke = ''; extra.lang = 'auto'; extra.cfs = 13; extra.cth = ''; }
      if (t === 'sticky') { extra.stroke = ''; extra.sw = 1; }
      var e = base(newId(), t, spot.x, spot.y, sz.w, sz.h, extra);
      if (x.group) {
        var gr = groupsOf(els).filter(function (g) { return g.key === x.group; })[0];
        if (gr) {
          e.g = gr.rect.g; var r = gr.rect, x0 = Math.min(r.x, e.x - PAD_X), y0 = Math.min(r.y, e.y - PAD_TOP), x1 = Math.max(r.x + r.w, e.x + e.w + PAD_X), y1 = Math.max(r.y + r.h, e.y + e.h + PAD_BOT);
          r.x = Math.round(x0); r.y = Math.round(y0); r.w = Math.round(x1 - x0); r.h = Math.round(y1 - y0);
        }
      }
      els.push(e); made[x.key] = e; K.byKey[x.key] = e; K.keyOf[e.id] = x.key;
    });
    /* 5. new connections */
    addConns.concat(connect).forEach(function (cn) {
      var a = K.byKey[cn.from], b = K.byKey[cn.to];
      els.push(link(a, b, cn.label, cn.style, newId()));
    });
    /* 6. lay everything out again, only when asked */
    if (p.relayout) {
      var cur = read(board), desc = { title: cur.title, direction: cur.direction, parts: cur.parts.map(function (q) { return { key: q.key, label: q.label, kind: q.kind, group: q.group }; }), groups: cur.groups, connections: cur.connections };
      var v = validate(desc);
      if (v.ok) {
        var keepIds = {}; cur.other.forEach(function (o) { keepIds[o.id] = 1; });
        var keep = els.filter(function (e) { return keepIds[e.id]; });
        var routing = []; board.els = els = build(v.description, layout(v.description), { prefix: 'r' + serial, routing: routing }).concat(keep); board.__routing = routing;
      }
    }
    board.links = board.links || [];
    c.cleanBoard(board);
    c.settle(board.els);
    var rt = board.__routing || []; delete board.__routing;
    return { ok: true, graph: read(board), problems: check(board), routing: rt };
  }

  /* ---------- sequence diagrams and data models ---------- */
  var SEQ = { participants: 20, messages: 200 }, MODEL = { records: 40, fields: 40, relations: 200 };
  var RELATIONS = { 'one-to-one': '1 to 1', 'one-to-many': '1 to many', 'many-to-one': 'many to 1', 'many-to-many': 'many to many' };
  function strOk(v, max) { return typeof v === 'string' && v.trim().length > 0 && v.length <= max; }
  function validateSequence(input) {
    var faults = [], d = { type: 'sequence', title: 'Sequence', participants: [], messages: [] };
    if (input.title !== undefined) { if (strOk(input.title, LIMITS.title)) d.title = input.title.trim(); else fault(faults, 'title', 'the title must be 1 to ' + LIMITS.title + ' characters'); }
    var ps = Array.isArray(input.participants) ? input.participants : null, ms = Array.isArray(input.messages) ? input.messages : null;
    if (!ps || !ps.length) { fault(faults, 'participants', 'a sequence needs a list of participants'); return { ok: false, faults: faults }; }
    if (ps.length > SEQ.participants) { fault(faults, 'participants', 'at most ' + SEQ.participants + ' participants, and there are ' + ps.length); return { ok: false, faults: faults }; }
    if (!ms) { fault(faults, 'messages', 'messages must be a list'); return { ok: false, faults: faults }; }
    if (ms.length > SEQ.messages) { fault(faults, 'messages', 'at most ' + SEQ.messages + ' messages, and there are ' + ms.length, 'split it into two diagrams'); return { ok: false, faults: faults }; }
    var keys = {};
    ps.forEach(function (p, i) {
      var at = 'participants[' + i + ']';
      if (!isObj(p)) return fault(faults, at, 'a participant must be an object with a key and a label');
      if (typeof p.key !== 'string' || !KEY.test(p.key)) fault(faults, at + '.key', 'a key is 1 to 60 letters, digits, "-", "_" or "."');
      else if (has(keys, p.key)) fault(faults, at + '.key', 'two participants have the key "' + p.key + '"');
      if (!strOk(p.label, 80)) fault(faults, at + '.label', 'a participant label is 1 to 80 characters');
      if (typeof p.key === 'string' && strOk(p.label, 80)) { keys[p.key] = 1; d.participants.push({ key: p.key, label: p.label.trim() }); }
    });
    ms.forEach(function (m, i) {
      var at = 'messages[' + i + ']';
      if (!isObj(m)) return fault(faults, at, 'a message must be an object');
      if (m.note !== undefined) {
        if (!strOk(m.note, 200)) fault(faults, at + '.note', 'a note is 1 to 200 characters');
        var over = Array.isArray(m.over) ? m.over : [m.over];
        if (over.length < 1 || over.length > 2 || over.some(function (k) { return typeof k !== 'string' || !has(keys, k); })) fault(faults, at + '.over', 'a note sits over one or two participants, named by key', typeof m.over === 'string' ? hintFor(m.over, Object.keys(keys)) : undefined);
        else if (strOk(m.note, 200)) d.messages.push({ note: m.note.trim(), over: over });
        return;
      }
      ['from', 'to'].forEach(function (end) { if (typeof m[end] !== 'string' || !has(keys, m[end])) fault(faults, at + '.' + end, 'no participant with key "' + m[end] + '"', hintFor(String(m[end]), Object.keys(keys))); });
      if (m.label !== undefined && (typeof m.label !== 'string' || m.label.length > LIMITS.edgeLabel)) fault(faults, at + '.label', 'a label is at most ' + LIMITS.edgeLabel + ' characters');
      if (m.style !== undefined && m.style !== 'solid' && m.style !== 'dashed') fault(faults, at + '.style', 'the style must be "solid" or "dashed"');
      if (typeof m.from === 'string' && typeof m.to === 'string') d.messages.push({ from: m.from, to: m.to, label: typeof m.label === 'string' ? m.label : '', style: m.style === 'dashed' ? 'dashed' : 'solid' });
    });
    return faults.length ? { ok: false, faults: faults } : { ok: true, faults: [], description: d };
  }
  function buildSequence(d, opts) {
    var c = C(), els = [], n = 0, prefix = (opts && opts.prefix) || 'd', nid = function () { return prefix + (++n).toString(36); };
    var sizes = d.participants.map(function (p) { return sizeOf('step', p.label); });
    var colW = Math.max.apply(null, sizes.map(function (z) { return z.w; }).concat([150])), boxH = Math.max.apply(null, sizes.map(function (z) { return z.h; })), gap = 100, ROW = 72;
    var cx = {}, box = {};
    d.participants.forEach(function (p, i) {
      var e = base(nid(), 'rect', i * (colW + gap), 0, colW, boxH, { text: soften(p.label), color: COLORS.step, dk: p.key, seed: 1 + hash(p.key) % 1e9 });
      els.push(e); box[p.key] = e; cx[p.key] = e.x + colW / 2;
    });
    var y0 = boxH + 56, end = y0 + d.messages.length * ROW, rows = [];
    d.participants.forEach(function (p) {
      els.push(base(nid(), 'line', cx[p.key], boxH, 0, end - boxH, { dash: 'dashed', rough: 0, sw: 1, op: 60, pts: [[0, 0], [0, end - boxH]], dk: ('life.' + p.key).slice(0, 60), seed: 1 + hash('life' + p.key) % 1e9 }));
    });
    d.messages.forEach(function (m, i) {
      var y = y0 + i * ROW;
      if (m.note !== undefined) {
        var xs = m.over.map(function (k) { return cx[k]; }), mid = (Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2, w = Math.max(190, Math.abs(xs[xs.length - 1] - xs[0]) + 60), sz = sizeOf('note', m.note);
        els.push(base(nid(), 'sticky', mid - Math.max(w, sz.w) / 2, y - sz.h / 2, Math.max(w, sz.w), sz.h, { text: soften(m.note), color: COLORS.note, stroke: '', sw: 1, seed: 1 + hash('n' + i) % 1e9 }));
        return;
      }
      var a = cx[m.from], b = cx[m.to], e;
      if (m.from === m.to) {
        e = base(nid(), 'arrow', a, y - 14, 60, 28, { text: m.label, dash: m.style === 'dashed' ? 'dashed' : 'solid', rough: 0, sw: 2, fs: 16, ah0: '', ah1: 'arrow', pts: [[0, 0], [60, 0], [60, 28], [0, 28]], seed: 1 + hash('m' + i) % 1e9 });
      } else {
        e = base(nid(), 'arrow', a, y, Math.abs(b - a), 0, { text: m.label, dash: m.style === 'dashed' ? 'dashed' : 'solid', rough: 0, sw: 2, fs: 16, ah0: '', ah1: 'arrow', pts: [[0, 0], [b - a, 0]], seed: 1 + hash('m' + i) % 1e9 });
      }
      els.push(e);
    });
    var board = { els: els, links: [] };
    c.cleanBoard(board);
    return board.els;
  }
  function validateModel(input) {
    var faults = [], d = { type: 'data-model', title: 'Data model', records: [], relations: [] };
    if (input.title !== undefined) { if (strOk(input.title, LIMITS.title)) d.title = input.title.trim(); else fault(faults, 'title', 'the title must be 1 to ' + LIMITS.title + ' characters'); }
    var rs = Array.isArray(input.records) ? input.records : null, rel = Array.isArray(input.relations) ? input.relations : input.relations === undefined ? [] : null;
    if (!rs || !rs.length) { fault(faults, 'records', 'a data model needs a list of records'); return { ok: false, faults: faults }; }
    if (rs.length > MODEL.records) { fault(faults, 'records', 'at most ' + MODEL.records + ' records, and there are ' + rs.length); return { ok: false, faults: faults }; }
    if (!rel || rel.length > MODEL.relations) { fault(faults, 'relations', rel ? 'at most ' + MODEL.relations + ' relations' : 'relations must be a list'); return { ok: false, faults: faults }; }
    var keys = {};
    rs.forEach(function (r, i) {
      var at = 'records[' + i + ']';
      if (!isObj(r)) return fault(faults, at, 'a record must be an object with a key, a label and fields');
      if (typeof r.key !== 'string' || !KEY.test(r.key)) fault(faults, at + '.key', 'a key is 1 to 60 letters, digits, "-", "_" or "."');
      else if (has(keys, r.key)) fault(faults, at + '.key', 'two records have the key "' + r.key + '"');
      if (!strOk(r.label, 80)) fault(faults, at + '.label', 'a record label is 1 to 80 characters');
      var fl = r.fields === undefined ? [] : r.fields, fields = [];
      if (!Array.isArray(fl) || fl.length > MODEL.fields) fault(faults, at + '.fields', 'fields must be a list of at most ' + MODEL.fields);
      else fl.forEach(function (f, j) {
        var fa = at + '.fields[' + j + ']';
        if (typeof f === 'string' && strOk(f, 80)) fields.push({ name: f.trim(), type: '', key: '' });
        else if (isObj(f) && strOk(f.name, 60) && (f.type === undefined || (typeof f.type === 'string' && f.type.length <= 40)) && (f.key === undefined || f.key === 'pk' || f.key === 'fk')) fields.push({ name: f.name.trim(), type: f.type || '', key: f.key || '' });
        else fault(faults, fa, 'a field is a text, or { "name", "type"?, "key"? } with key "pk" or "fk"');
      });
      if (typeof r.key === 'string' && strOk(r.label, 80)) { keys[r.key] = 1; d.records.push({ key: r.key, label: r.label.trim(), fields: fields }); }
    });
    rel.forEach(function (x, i) {
      var at = 'relations[' + i + ']';
      if (!isObj(x)) return fault(faults, at, 'a relation must be an object with from and to');
      ['from', 'to'].forEach(function (end) { if (typeof x[end] !== 'string' || !has(keys, x[end])) fault(faults, at + '.' + end, 'no record with key "' + x[end] + '"', hintFor(String(x[end]), Object.keys(keys))); });
      if (x.kind !== undefined && !has(RELATIONS, x.kind)) fault(faults, at + '.kind', 'the kind must be one of ' + Object.keys(RELATIONS).join(', '));
      if (x.label !== undefined && (typeof x.label !== 'string' || x.label.length > LIMITS.edgeLabel)) fault(faults, at + '.label', 'a label is at most ' + LIMITS.edgeLabel + ' characters');
      if (typeof x.from === 'string' && typeof x.to === 'string') d.relations.push({ from: x.from, to: x.to, kind: x.kind || 'one-to-many', label: typeof x.label === 'string' ? x.label : '' });
    });
    return faults.length ? { ok: false, faults: faults } : { ok: true, faults: [], description: d };
  }
  function buildModel(d, opts) {
    var c = C(), els = [], n = 0, prefix = (opts && opts.prefix) || 'd', nid = function () { return prefix + (++n).toString(36); };
    var text = function (r) {
      var rows = r.fields.map(function (f) { return (f.key ? f.key.toUpperCase() + '  ' : '') + f.name + (f.type ? ': ' + f.type : ''); });
      return [r.label].concat(rows.length ? ['──────'] : [], rows).join('\n');
    };
    var cols = Math.max(1, Math.ceil(Math.sqrt(d.records.length))), cells = d.records.map(function (r) {
      var t = text(r), lines = t.split('\n'), widest = lines.reduce(function (m, l) { return Math.max(m, l.length); }, 0);
      return { r: r, t: t, w: Math.round(Math.min(520, Math.max(180, widest * 10.5 + 48))), h: Math.round(lines.length * FS * 1.3 + 36) };
    });
    var colW = [], rowH = [];
    cells.forEach(function (z, i) { var ci = i % cols, ri = Math.floor(i / cols); colW[ci] = Math.max(colW[ci] || 0, z.w); rowH[ri] = Math.max(rowH[ri] || 0, z.h); });
    var xAt = function (ci) { var x = 0; for (var k = 0; k < ci; k++) x += colW[k] + 180; return x; }, yAt = function (ri) { var y = 0; for (var k = 0; k < ri; k++) y += rowH[k] + 140; return y; };
    var byKey = {};
    cells.forEach(function (z, i) {
      var e = base(nid(), 'rect', xAt(i % cols), yAt(Math.floor(i / cols)), z.w, z.h, { text: z.t, color: COLORS.store, dk: z.r.key, rough: 0, seed: 1 + hash(z.r.key) % 1e9 });
      els.push(e); byKey[z.r.key] = e;
    });
    d.relations.forEach(function (x) { els.push(link(byKey[x.from], byKey[x.to], x.label || RELATIONS[x.kind], 'solid', nid())); });
    var board = { els: els, links: [] };
    c.cleanBoard(board);
    c.settle(board.els);
    return board.els;
  }
  /* the checks that make sense for the other kinds: overlap and labels; a message has no part to join, a record may stand alone */
  function checkOther(els) { return check({ els: els }).filter(function (p) { return p.kind !== 'loose-part' && p.kind !== 'crosses-part' && p.kind !== 'loose-arrow'; }); }
  var drawFlow = draw;
  draw = function (input, opts) {
    var type = isObj(input) ? input.type : undefined;
    if (type === undefined || type === 'flow') return drawFlow(input, opts);
    var v = type === 'sequence' ? validateSequence(input) : type === 'data-model' ? validateModel(input) : { ok: false, faults: [{ path: 'type', problem: 'the type "' + type + '" is not known', hint: 'use "flow" (the default), "sequence" or "data-model"' }] };
    if (!v.ok) return { ok: false, faults: v.faults };
    var els = type === 'sequence' ? buildSequence(v.description, opts) : buildModel(v.description, opts);
    return { ok: true, description: v.description, els: els, problems: checkOther(els) };
  };

  window.WDDiagram = { ROLES: ROLES, ROLE_COLORS: ROLE_COLORS, routeConnectors: routeConnectors, LIMITS: LIMITS, KINDS: KINDS, validate: validate, layout: layout, build: build, check: check, draw: draw, read: read, update: update, sizeOf: sizeOf, _layered: layered };
})();

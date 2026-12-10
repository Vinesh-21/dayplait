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
  var FS = 18, GAP = 40, FLOW_GAP = 90, MIN_GAP = 24;
  var PAD_X = 28, PAD_TOP = 46, PAD_BOT = 28;
  var THEME = { ink: '#1c1917', card: '#ffffff', muted: '#78716c', line: '#e7e5e4', hair: '#f5f5f4', bg: '#fafaf9', btn: '#292524', btnInk: '#fff', dark: false };
  var COLORS = { step: 'sky', decision: 'yellow', start: 'mint', end: 'peach', store: 'lavender', external: 'gray', note: 'yellow', code: 'none' };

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
      if (typeof g.key === 'string' && typeof g.label === 'string') { gkeys[g.key] = 1; groupList.push({ key: g.key, label: g.label.trim() }); }
    });
    var keys = {}, partList = [];
    parts.forEach(function (p, i) {
      var at = 'parts[' + i + ']';
      if (!isObj(p)) return fault(faults, at, 'a part must be an object with a key and a label');
      if (typeof p.key !== 'string' || !KEY.test(p.key)) fault(faults, at + '.key', 'a part key is 1 to 60 letters, digits, "-", "_" or "."', typeof p.key === 'string' ? 'remove spaces and symbols' : 'give each part a short key such as "api"');
      else if (has(keys, p.key)) fault(faults, at + '.key', 'two parts have the key "' + p.key + '"', 'keys must be different');
      if (typeof p.label !== 'string' || !p.label.trim()) fault(faults, at + '.label', 'a part needs a label');
      else if (p.label.length > LIMITS.label) fault(faults, at + '.label', 'a label is at most ' + LIMITS.label + ' characters, and this one has ' + p.label.length);
      var kind = p.kind === undefined ? 'step' : p.kind;
      if (KINDS.indexOf(kind) < 0) fault(faults, at + '.kind', 'the kind "' + kind + '" is not known', 'use one of: ' + KINDS.join(', '));
      if (p.group !== undefined && p.group !== '' && !has(gkeys, p.group)) fault(faults, at + '.group', 'no group with key "' + p.group + '"', hintFor(p.group, groupList.map(function (g) { return g.key; })));
      if (typeof p.key === 'string' && typeof p.label === 'string') { keys[p.key] = 1; partList.push({ key: p.key, label: p.label.trim(), kind: KINDS.indexOf(kind) < 0 ? 'step' : kind, group: p.group || '' }); }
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
      at += ext + (r < maxRank ? Math.max(FLOW_GAP, flowGap ? (flowGap[r] || 0) : 0) : 0);
    });
    nodes.forEach(function (nd, k) { centres[nd.id] = { f: all[k].f, c: all[k].c }; });
    Object.keys(chains).forEach(function (k) { pieces[k] = chains[k].map(function (d) { return { f: all[d].f, c: all[d].c }; }); });
    return { centres: centres, flow: at, cross: hi - lo, back: back, pieces: pieces, idx: idx, rank: rank };
  }

  /* Where everything goes. measure is optional: (kind, label) -> { w, h }. */
  function layout(desc, measure) {
    var sizeFn = measure || sizeOf, horizontal = desc.direction !== 'down';
    var size = {}, unitOf = {}, groupsByKey = {};
    desc.parts.forEach(function (p) { size[p.key] = sizeFn(p.kind, p.label); });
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
      els.push(rect);
      els.push(base(nid(), 'text', g.x + 14, g.y + 10, Math.min(g.w - 28, 260), 26, { text: g.label, fs: 18, ff: 'hand', rough: 0, dk: ('gl.' + gk).slice(0, 60), g: grp }));
    });
    desc.parts.forEach(function (p) {
      var r = lay.parts[p.key], t = shapeType(p.kind), extra = { text: p.kind === 'code' ? p.label : soften(p.label), color: COLORS[p.kind], dk: p.key, seed: 1 + hash(p.key) % 1e9 };
      if (p.kind === 'external') { extra.dash = 'dashed'; }
      if (t === 'code') { extra.rough = 0; extra.color = 'none'; extra.stroke = ''; extra.lang = 'auto'; extra.cfs = 13; extra.cth = ''; }
      if (t === 'sticky') { extra.stroke = ''; extra.sw = 1; }
      var e = base(nid(), t, r.x, r.y, r.w, r.h, extra);
      if (p.group && gid[p.group]) e.g = gid[p.group];
      byKey[p.key] = e; els.push(e);
    });
    desc.connections.forEach(function (cn, i) {
      var a = byKey[cn.from], b = byKey[cn.to], route = lay.routes[i];
      var horiz = desc.direction !== 'down';
      var at = function (el, u, v) { return { x: el.x + u * el.w, y: el.y + v * el.h }; };
      var e = base(nid(), 'arrow', 0, 0, 0, 0, { text: cn.label, dash: cn.style === 'dashed' ? 'dashed' : 'solid', rough: 0, sw: 2, fs: 16, ah0: '', ah1: 'arrow', seed: 1 + hash(cn.from + '>' + cn.to + i) % 1e9 });
      if (route && route.loop) {
        /* a loop on one part: from the top right round to the top left, held at fixed spots */
        e.b0 = { id: a.id, u: 0.72, v: 0 }; e.b1 = { id: a.id, u: 0.28, v: 0 };
        e.x = a.x + a.w * 0.72; e.y = a.y; e.w = a.w * 0.44; e.h = 0;
        e.pts = [[0, 0], [-a.w * 0.44, 0]]; e.cp = [-a.w * 0.22, -70];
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
    var lay = layout(v.description, opts && opts.measure), els = build(v.description, lay, opts);
    return { ok: true, description: v.description, layout: lay, els: els, problems: check({ els: els }) };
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
        board.els = els = build(v.description, layout(v.description), { prefix: 'r' + serial }).concat(keep);
      }
    }
    board.links = board.links || [];
    c.cleanBoard(board);
    c.settle(board.els);
    return { ok: true, graph: read(board), problems: check(board) };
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
    var colW = Math.max.apply(null, sizes.map(function (z) { return z.w; }).concat([150])), boxH = Math.max.apply(null, sizes.map(function (z) { return z.h; })), gap = 70, ROW = 62;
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
    var xAt = function (ci) { var x = 0; for (var k = 0; k < ci; k++) x += colW[k] + 130; return x; }, yAt = function (ri) { var y = 0; for (var k = 0; k < ri; k++) y += rowH[k] + 100; return y; };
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
  function checkOther(els) { return check({ els: els }).filter(function (p) { return p.kind !== 'loose-part' && p.kind !== 'crosses-part'; }); }
  var drawFlow = draw;
  draw = function (input, opts) {
    var type = isObj(input) ? input.type : undefined;
    if (type === undefined || type === 'flow') return drawFlow(input, opts);
    var v = type === 'sequence' ? validateSequence(input) : type === 'data-model' ? validateModel(input) : { ok: false, faults: [{ path: 'type', problem: 'the type "' + type + '" is not known', hint: 'use "flow" (the default), "sequence" or "data-model"' }] };
    if (!v.ok) return { ok: false, faults: v.faults };
    var els = type === 'sequence' ? buildSequence(v.description, opts) : buildModel(v.description, opts);
    return { ok: true, description: v.description, els: els, problems: checkOther(els) };
  };

  window.WDDiagram = { LIMITS: LIMITS, KINDS: KINDS, validate: validate, layout: layout, build: build, check: check, draw: draw, read: read, update: update, sizeOf: sizeOf, _layered: layered };
})();

/* Dayplait canvas editor: an Excalidraw-style whiteboard drawn with SVG.
 * Board data (compatible with older boards):
 *   board.els   [{id,type,x,y,w,h,text,color, stroke,fillStyle,sw,dash,op,rough,seed,ff,fs, pts}]  (array order = layer order)
 *   board.links [[fromId,toId], ...]   connector arrows bound to two shapes
 * types: rect, ellipse, diamond, sticky, text, line, arrow, pen   (line/arrow/pen use pts relative to x,y)
 */
(function () {
  'use strict';

  var FILL = { sky: '#a8c8e8', mint: '#a7e5d3', peach: '#f4c5a8', lavender: '#c8b8e0', rose: '#e8b8c4', yellow: '#f6e08a',
    red: '#ffc9c9', pink: '#fcc2d7', grape: '#eebefa', violet: '#d0bfff', indigo: '#bac8ff', cyan: '#99e9f2', teal: '#96f2d7', green: '#b2f2bb', lime: '#d8f5a2', orange: '#ffd8a8', gray: '#dee2e6', white: '#ffffff', charcoal: '#343a40', crimson: '#e03131', blue: '#1971c2', forest: '#2f9e44' };
  var FILL_ORDER = ['none', 'plain', 'white', 'gray', 'red', 'pink', 'grape', 'violet', 'indigo', 'sky', 'cyan', 'teal', 'mint', 'green', 'lime', 'yellow', 'orange', 'peach', 'rose', 'lavender', 'crimson', 'blue', 'forest', 'charcoal'];
  var STROKES = ['', '#e03131', '#c2255c', '#9c36b5', '#6741d9', '#3b5bdb', '#1971c2', '#0c8599', '#099268', '#2f9e44', '#66a80f', '#f08c00', '#e8590c', '#868e96', '#ffffff'];
  var FILL_STYLES = [['solid', 'Solid', 'Solid fill'], ['hatch', 'Hatch', 'Diagonal lines'], ['cross', 'Cross', 'Cross-hatch'], ['dots', 'Dots', 'Dotted fill'], ['zigzag', 'Zigzag', 'Zigzag lines'], ['fade', 'Fade', 'Fade from top to bottom']];
  var FONTS = {
    hand: "Excalifont,Virgil,'Bradley Hand','Segoe Print','Marker Felt','Comic Sans MS',cursive",
    virgil: "Virgil,Excalifont,'Bradley Hand','Segoe Print','Marker Felt','Comic Sans MS',cursive",
    nunito: "Nunito,Inter,-apple-system,'Segoe UI',sans-serif",
    sans: "Inter,-apple-system,'Segoe UI',sans-serif",
    serif: "Newsreader,'Times New Roman',serif",
    mono: "ui-monospace,Menlo,Consolas,'Courier New',monospace"
  };
  var ACCENT = '#6965db';
  var LINEAR = { line: 1, arrow: 1, pen: 1 };
  var SHAPES = { rect: 1, ellipse: 1, diamond: 1, sticky: 1 };
  var GRID = 20;

  /* ---------- small helpers ---------- */
  function f(n) { return Math.round(n * 10) / 10; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function uid() { return 'e' + Math.random().toString(36).slice(2, 8); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function isLinear(e) { return !!LINEAR[e.type]; }
  function rng(seed) { var s = (seed || 1) % 2147483647; if (s <= 0) s += 2147483646; return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
  function jit(r, a) { return (r() - 0.5) * 2 * a; }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  function qpt(p0, c, p2, t) { var u = 1 - t; return [u * u * p0[0] + 2 * u * t * c[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p2[1]]; }
  /* absolute points of a line, arrow or pen stroke; a bent line or arrow is sampled along its curve (e.cp is the curve's control point, relative to e.x, e.y) */
  function curvePts(e) {
    var abs = (e.pts || []).map(function (p) { return [e.x + p[0], e.y + p[1]]; });
    if (e.type !== 'pen' && e.cp && abs.length >= 2) {
      var p0 = abs[0], p2 = abs[abs.length - 1], c = [e.x + e.cp[0], e.y + e.cp[1]], out = [];
      for (var i = 0; i <= 24; i++) out.push(qpt(p0, c, p2, i / 24));
      return out;
    }
    return abs;
  }
  function bb(e) {
    if (isLinear(e) && e.pts && e.pts.length) {
      var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      curvePts(e).forEach(function (p) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); });
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    return { x: e.x, y: e.y, w: e.w, h: e.h };
  }
  function union(els) {
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    els.forEach(function (e) { var b = bb(e); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); });
    return els.length ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
  }
  /* a point turned by angle a around the centre of box b */
  function turn(x, y, b, a) { var cx = b.x + b.w / 2, cy = b.y + b.h / 2, s = Math.sin(a), co = Math.cos(a); return [cx + (x - cx) * co - (y - cy) * s, cy + (x - cx) * s + (y - cy) * co]; }
  /* the area covered by the elements as drawn, rotation included */
  function drawnBounds(els) {
    return union(els.map(function (e) {
      var b = bb(e); if (!e.a) return { type: 'rect', x: b.x, y: b.y, w: b.w, h: b.h };
      var p = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].map(function (q) { return turn(q[0], q[1], b, e.a); });
      var xs = p.map(function (q) { return q[0]; }), ys = p.map(function (q) { return q[1]; }), x = Math.min.apply(null, xs), y = Math.min.apply(null, ys);
      return { type: 'rect', x: x, y: y, w: Math.max.apply(null, xs) - x, h: Math.max.apply(null, ys) - y };
    }));
  }
  function distSeg(px, py, x1, y1, x2, y2) {
    var dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
    var t = l2 ? clamp(((px - x1) * dx + (py - y1) * dy) / l2, 0, 1) : 0;
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  /* ---------- text measuring ---------- */
  var mctx = null;
  function measureCtx() { if (!mctx) { try { mctx = document.createElement('canvas').getContext('2d'); } catch (e) { mctx = null; } if (!mctx) mctx = { font: '', measureText: function (t) { var px = parseFloat(this.font) || 16; return { width: String(t).length * px * 0.55 }; } }; } return mctx; }
  function textW(t, font) { var c = measureCtx(); c.font = font; return c.measureText(t).width; }
  function wrapText(text, maxW, font) {
    var out = [];
    String(text || '').split('\n').forEach(function (para) {
      if (maxW <= 0 || !para) { out.push(para); return; }
      var words = para.split(' '), line = '';
      words.forEach(function (w) {
        var t = line ? line + ' ' + w : w;
        if (line && textW(t, font) > maxW) { out.push(line); line = w; } else line = t;
      });
      out.push(line);
    });
    return out;
  }

  /* ---------- style resolution ---------- */
  function styleOf(e, T) {
    var cn = e.color || 'none';
    if (e.type === 'sticky' && cn === 'plain') cn = 'mint';
    var fill = cn === 'none' ? null : (cn === 'plain' ? T.card : (own(FILL, cn) ? FILL[cn] : cn));
    var fs = e.fillStyle || 'solid';
    var pastel = !!fill && cn !== 'plain';
    var onFill = pastel && (fs === 'solid' || fs === 'fade');
    var darkFill = onFill && lum(fill) < 0.42;
    var stroke = e.stroke || (onFill ? (darkFill ? '#fafaf9' : '#292524') : T.ink);
    var legacy = e.sw === undefined;
    var ff = e.ff || (e.type === 'text' ? 'serif' : 'sans');
    var tc = e.type === 'sticky' ? '#0c0a09' : onFill ? (darkFill ? '#fafaf9' : '#0c0a09') : (e.stroke || T.ink);
    return {
      fill: fill, fillStyle: fs, stroke: stroke, sw: legacy ? 1.5 : e.sw, dash: e.dash || 'solid',
      op: (e.op === undefined ? 100 : e.op) / 100, rough: e.rough === undefined ? 0 : e.rough,
      font: FONTS[ff] || FONTS.sans, fsz: e.fs || (e.type === 'text' ? (legacy ? 24 : 20) : 16), tc: tc, ff: ff
    };
  }
  function lum(c) {
    var m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c || '')); if (!m) return 1;
    var h = m[1]; if (h.length === 3) h = h.replace(/./g, '$&$&');
    var r = parseInt(h.slice(0, 2), 16) / 255, g = parseInt(h.slice(2, 4), 16) / 255, b = parseInt(h.slice(4, 6), 16) / 255;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function dashAttr(s) { return s.dash === 'dashed' ? ' stroke-dasharray="' + f(s.sw * 4 + 4) + ' ' + f(s.sw * 3 + 3) + '"' : s.dash === 'dotted' ? ' stroke-dasharray="1 ' + f(s.sw * 2 + 3) + '"' : ''; }

  /* ---------- rough drawing ---------- */
  function roughSeg(r, x1, y1, x2, y2, amp) {
    var dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
    var a = Math.min(amp, len * 0.05 + 0.4);
    var nx = -dy / len, ny = dx / len, o = jit(r, a);
    return 'M' + f(x1 + jit(r, a * 0.6)) + ' ' + f(y1 + jit(r, a * 0.6)) + 'Q' + f((x1 + x2) / 2 + nx * o) + ' ' + f((y1 + y2) / 2 + ny * o) + ' ' + f(x2 + jit(r, a * 0.6)) + ' ' + f(y2 + jit(r, a * 0.6));
  }
  function polyPath(pts, closed, rough, seed) {
    var d = '';
    if (!rough) { pts.forEach(function (p, i) { d += (i ? 'L' : 'M') + f(p[0]) + ' ' + f(p[1]); }); return d + (closed ? 'Z' : ''); }
    var r = rng(seed), amp = rough * 1.3, passes = 2;
    for (var k = 0; k < passes; k++) {
      var n = closed ? pts.length : pts.length - 1;
      for (var i = 0; i < n; i++) { var a = pts[i], b = pts[(i + 1) % pts.length]; d += roughSeg(r, a[0], a[1], b[0], b[1], amp); }
    }
    return d;
  }
  function ellipsePts(x, y, w, h, n) {
    var pts = [], cx = x + w / 2, cy = y + h / 2;
    for (var i = 0; i < n; i++) { var t = (i / n) * Math.PI * 2; pts.push([cx + Math.cos(t) * w / 2, cy + Math.sin(t) * h / 2]); }
    return pts;
  }
  function ellipsePath(e, rough, seed) {
    if (!rough) { var rx = e.w / 2, ry = e.h / 2, cx = e.x + rx, cy = e.y + ry; return 'M' + f(cx - rx) + ' ' + f(cy) + 'a' + f(rx) + ' ' + f(ry) + ' 0 1 0 ' + f(2 * rx) + ' 0a' + f(rx) + ' ' + f(ry) + ' 0 1 0 ' + f(-2 * rx) + ' 0Z'; }
    var r = rng(seed), amp = rough * 1.6, d = '';
    for (var pass = 0; pass < 2; pass++) {
      var n = 26, ph = r() * 0.5, pts = [];
      for (var i = 0; i < n; i++) {
        var t = ph + (i / n) * Math.PI * 2 + (pass ? 0.12 : 0);
        pts.push([e.x + e.w / 2 + Math.cos(t) * (e.w / 2) + jit(r, amp), e.y + e.h / 2 + Math.sin(t) * (e.h / 2) + jit(r, amp)]);
      }
      d += 'M' + f((pts[0][0] + pts[n - 1][0]) / 2) + ' ' + f((pts[0][1] + pts[n - 1][1]) / 2);
      for (var j = 0; j < n; j++) { var p = pts[j], q = pts[(j + 1) % n]; d += 'Q' + f(p[0]) + ' ' + f(p[1]) + ' ' + f((p[0] + q[0]) / 2) + ' ' + f((p[1] + q[1]) / 2); }
    }
    return d;
  }
  function rectPts(e) { return [[e.x, e.y], [e.x + e.w, e.y], [e.x + e.w, e.y + e.h], [e.x, e.y + e.h]]; }
  function diamondPts(e) { return [[e.x + e.w / 2, e.y], [e.x + e.w, e.y + e.h / 2], [e.x + e.w / 2, e.y + e.h], [e.x, e.y + e.h / 2]]; }
  function cleanPath(e) {
    if (e.type === 'ellipse') return ellipsePath(e, 0);
    if (e.type === 'diamond') return polyPath(diamondPts(e), true, 0);
    var r = Math.min(10, e.w / 4, e.h / 4);
    return 'M' + f(e.x + r) + ' ' + f(e.y) + 'H' + f(e.x + e.w - r) + 'Q' + f(e.x + e.w) + ' ' + f(e.y) + ' ' + f(e.x + e.w) + ' ' + f(e.y + r) + 'V' + f(e.y + e.h - r) + 'Q' + f(e.x + e.w) + ' ' + f(e.y + e.h) + ' ' + f(e.x + e.w - r) + ' ' + f(e.y + e.h) + 'H' + f(e.x + r) + 'Q' + f(e.x) + ' ' + f(e.y + e.h) + ' ' + f(e.x) + ' ' + f(e.y + e.h - r) + 'V' + f(e.y + r) + 'Q' + f(e.x) + ' ' + f(e.y) + ' ' + f(e.x + r) + ' ' + f(e.y) + 'Z';
  }
  function outlinePath(e, s) {
    var seed = e.seed || 7;
    if (e.type === 'ellipse') return ellipsePath(e, s.rough, seed);
    if (e.type === 'diamond') return polyPath(diamondPts(e), true, s.rough, seed);
    return s.rough ? polyPath(rectPts(e), true, s.rough, seed) : cleanPath(e);
  }
  function arrowHead(x1, y1, x2, y2, size) {
    var a = Math.atan2(y2 - y1, x2 - x1), s = 0.45;
    return 'M' + f(x2 - size * Math.cos(a - s)) + ' ' + f(y2 - size * Math.sin(a - s)) + 'L' + f(x2) + ' ' + f(y2) + 'L' + f(x2 - size * Math.cos(a + s)) + ' ' + f(y2 - size * Math.sin(a + s));
  }
  /* smooth curve through every point (Catmull-Rom), the way Excalidraw draws rounded lines */
  function smoothPath(p, closed) {
    var n = p.length; if (n < 3) return polyPath(p, false, 0);
    var d = 'M' + f(p[0][0]) + ' ' + f(p[0][1]), last = closed ? n - 1 : n - 1;
    for (var i = 0; i < n - 1; i++) {
      var p0 = p[i - 1] || (closed ? p[n - 2] : p[i]), p1 = p[i], p2 = p[i + 1], p3 = p[i + 2] || (closed ? p[1] : p2);
      d += 'C' + f(p1[0] + (p2[0] - p0[0]) / 6) + ' ' + f(p1[1] + (p2[1] - p0[1]) / 6) + ' ' + f(p2[0] - (p3[0] - p1[0]) / 6) + ' ' + f(p2[1] - (p3[1] - p1[1]) / 6) + ' ' + f(p2[0]) + ' ' + f(p2[1]);
    }
    return d;
  }
  /* arrowheads: arrow (open), triangle, dot, bar */
  function headSvg(kind, x1, y1, x2, y2, size, col, sw) {
    var a = Math.atan2(y2 - y1, x2 - x1), st = ' stroke="' + col + '" stroke-width="' + sw + '" stroke-linecap="round" stroke-linejoin="round"';
    if (kind === 'dot' || kind === 'circle') return '<circle cx="' + f(x2) + '" cy="' + f(y2) + '" r="' + f(size * 0.32) + '" fill="' + col + '"/>';
    if (kind === 'bar') return '<path d="M' + f(x2 + Math.sin(a) * size * 0.5) + ' ' + f(y2 - Math.cos(a) * size * 0.5) + 'L' + f(x2 - Math.sin(a) * size * 0.5) + ' ' + f(y2 + Math.cos(a) * size * 0.5) + '" fill="none"' + st + '/>';
    if (kind === 'triangle') return '<path d="M' + f(x2) + ' ' + f(y2) + 'L' + f(x2 - size * Math.cos(a - 0.4)) + ' ' + f(y2 - size * Math.sin(a - 0.4)) + 'L' + f(x2 - size * Math.cos(a + 0.4)) + ' ' + f(y2 - size * Math.sin(a + 0.4)) + 'Z" fill="' + col + '"' + st + '/>';
    return '<path d="' + arrowHead(x1, y1, x2, y2, size) + '" fill="none"' + st + '/>';
  }
  function isClosed(abs) { return abs.length > 3 && Math.hypot(abs[0][0] - abs[abs.length - 1][0], abs[0][1] - abs[abs.length - 1][1]) < 1.5; }
  function penPath(pts) {
    if (pts.length < 2) return pts.length ? 'M' + f(pts[0][0]) + ' ' + f(pts[0][1]) + 'l0.1 0.1' : '';
    var d = 'M' + f(pts[0][0]) + ' ' + f(pts[0][1]);
    for (var i = 1; i < pts.length - 1; i++) d += 'Q' + f(pts[i][0]) + ' ' + f(pts[i][1]) + ' ' + f((pts[i][0] + pts[i + 1][0]) / 2) + ' ' + f((pts[i][1] + pts[i + 1][1]) / 2);
    var l = pts[pts.length - 1]; return d + 'L' + f(l[0]) + ' ' + f(l[1]);
  }

  /* ---------- geometry for hit tests and connectors ---------- */
  function inside(e, x, y, tol) {
    tol = tol || 0;
    var b = bb(e);
    if (e.type === 'ellipse') { var rx = b.w / 2 + tol, ry = b.h / 2 + tol; if (rx <= 0 || ry <= 0) return false; var nx = (x - b.x - b.w / 2) / rx, ny = (y - b.y - b.h / 2) / ry; return nx * nx + ny * ny <= 1; }
    if (e.type === 'diamond') { var hw = b.w / 2 + tol, hh = b.h / 2 + tol; return Math.abs(x - b.x - b.w / 2) / hw + Math.abs(y - b.y - b.h / 2) / hh <= 1; }
    return x >= b.x - tol && x <= b.x + b.w + tol && y >= b.y - tol && y <= b.y + b.h + tol;
  }
  function hitTest(e, x, y, tol, T) {
    if (e.a) { var q = turn(x, y, bb(e), -e.a); x = q[0]; y = q[1]; }
    if (isLinear(e)) {
      var pts = curvePts(e), lim = tol + (e.sw || 2) / 2 + 2;
      if (pts.length === 1) return Math.hypot(x - pts[0][0], y - pts[0][1]) <= lim;
      for (var i = 0; i < pts.length - 1; i++) if (distSeg(x, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) <= lim) return true;
      return false;
    }
    if (!inside(e, x, y, tol)) return false;
    var s = styleOf(e, T);
    if (e.type === 'text' || e.type === 'sticky' || e.type === 'code' || s.fill || (e.text && e.text.length)) return true;
    var band = Math.max(8, tol + 6);
    var b = bb(e);
    var inner = { type: e.type, x: b.x + band, y: b.y + band, w: b.w - band * 2, h: b.h - band * 2 };
    return inner.w <= 0 || inner.h <= 0 || !inside(inner, x, y, 0);
  }
  function edgePoint(e, tx, ty) {
    var b = bb(e), cx = b.x + b.w / 2, cy = b.y + b.h / 2, dx = tx - cx, dy = ty - cy;
    if (!dx && !dy) return { x: cx, y: cy };
    var hw = b.w / 2, hh = b.h / 2, t;
    if (e.type === 'ellipse') t = 1 / Math.sqrt((dx / hw) * (dx / hw) + (dy / hh) * (dy / hh));
    else if (e.type === 'diamond') t = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
    else t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
    return { x: cx + dx * t, y: cy + dy * t };
  }
  /* Connector between two shapes. v is an optional bend: how far the middle of the curve is pushed from the straight line between the shape centres.
     Returns [x1, y1, x2, y2] for a straight connector, or [x1, y1, x2, y2, cx, cy] (quadratic control point) for a bent one. */
  function linkGeom(a, b, v) {
    var ba = bb(a), bbb = bb(b), ax = ba.x + ba.w / 2, ay = ba.y + ba.h / 2, bx = bbb.x + bbb.w / 2, by = bbb.y + bbb.h / 2;
    if (v && (v[0] || v[1])) {
      var cx = (ax + bx) / 2 + 2 * v[0], cy = (ay + by) / 2 + 2 * v[1], p0 = edgePoint(a, cx, cy), q0 = edgePoint(b, cx, cy);
      return [p0.x, p0.y, q0.x, q0.y, cx, cy];
    }
    var p = edgePoint(a, bx, by), q = edgePoint(b, ax, ay);
    return [p.x, p.y, q.x, q.y];
  }
  function linkPath(g) { return g.length > 4 ? 'M' + f(g[0]) + ' ' + f(g[1]) + 'Q' + f(g[4]) + ' ' + f(g[5]) + ' ' + f(g[2]) + ' ' + f(g[3]) : 'M' + f(g[0]) + ' ' + f(g[1]) + 'L' + f(g[2]) + ' ' + f(g[3]); }
  function linkTail(g) { return g.length > 4 ? [g[4], g[5]] : [g[0], g[1]]; }
  function linkMid(g) { return g.length > 4 ? qpt([g[0], g[1]], [g[4], g[5]], [g[2], g[3]], 0.5) : [(g[0] + g[2]) / 2, (g[1] + g[3]) / 2]; }


  /* ---------- code blocks ---------- */
  var KW = /^(?:abstract|and|as|assert|async|await|break|case|catch|class|const|continue|def|default|defer|del|do|elif|else|enum|except|export|extends|false|False|fi|final|finally|fn|for|from|func|function|go|if|impl|implements|import|in|instanceof|interface|is|lambda|let|match|mod|mut|new|None|not|null|or|package|pass|private|protected|pub|public|raise|range|return|self|static|struct|super|switch|then|this|throw|true|True|try|type|typeof|use|var|void|while|with|yield|select|insert|update|delete|create|table|join|where|group|order|by|limit|values|into|set|from|echo|done)$/;
  var LANGS = [['auto', 'Auto'], ['js', 'JavaScript'], ['ts', 'TypeScript'], ['py', 'Python'], ['java', 'Java'], ['go', 'Go'], ['rs', 'Rust'], ['c', 'C / C++'], ['sql', 'SQL'], ['json', 'JSON'], ['sh', 'Shell'], ['html', 'HTML / CSS'], ['yaml', 'YAML'], ['text', 'Plain text']];
  function langLabel(l) { for (var i = 0; i < LANGS.length; i++) if (LANGS[i][0] === l) return LANGS[i][1]; return 'Code'; }
  /* split one line into coloured pieces: k keyword, s string, c comment, n number, p plain */
  function tokenize(line, lang) {
    var out = [], i = 0, n = line.length;
    if (lang === 'text') return [{ t: 'p', v: line }];
    var hash = lang === 'py' || lang === 'sh' || lang === 'yaml' || lang === 'auto', dash = lang === 'sql' || lang === 'auto', slash = lang !== 'py' && lang !== 'sh' && lang !== 'yaml' && lang !== 'sql';
    function push(t, v) { if (!v) return; var l = out[out.length - 1]; if (l && l.t === t && t === 'p') l.v += v; else out.push({ t: t, v: v }); }
    while (i < n) {
      var ch = line[i], two = line.substr(i, 2);
      if ((slash || lang === 'auto') && two === '//') { push('c', line.slice(i)); break; }
      if (hash && ch === '#' && (lang !== 'auto' || /^\s*$/.test(line.slice(0, i)))) { push('c', line.slice(i)); break; }
      if (dash && two === '--' && (lang === 'sql' || /^\s*$/.test(line.slice(0, i)))) { push('c', line.slice(i)); break; }
      if (two === '/*') { var e2 = line.indexOf('*/', i + 2); push('c', e2 < 0 ? line.slice(i) : line.slice(i, e2 + 2)); i = e2 < 0 ? n : e2 + 2; continue; }
      if (ch === '"' || ch === "'" || ch === '`') {
        var j = i + 1; while (j < n && line[j] !== ch) { if (line[j] === '\\') j++; j++; }
        push('s', line.slice(i, Math.min(j + 1, n))); i = j + 1; continue;
      }
      if (/[0-9]/.test(ch) && (i === 0 || !/[A-Za-z_]/.test(line[i - 1]))) { var m = /^\d[\d_]*(\.\d+)?(e[+-]?\d+)?/i.exec(line.slice(i)); push('n', m[0]); i += m[0].length; continue; }
      if (/[A-Za-z_$]/.test(ch)) { var w = /^[A-Za-z_$][\w$]*/.exec(line.slice(i))[0], after = line.slice(i + w.length), kind = KW.test(lang === 'sql' ? w.toLowerCase() : w) ? 'k' : /\bnew\s+$/.test(line.slice(0, i)) ? 't' : /^\s*\(/.test(after) ? 'f' : (/^[A-Z][a-z]/.test(w) && lang !== 'sql') ? 't' : 'p'; push(kind, w); i += w.length; continue; }
      push('p', ch); i++;
    }
    return out;
  }
  /* named colour themes for code blocks. 'auto' follows the app's light or dark mode */
  var CODE_THEMES = {
    'github-light': { name: 'GitHub Light', bg: '#f6f8fa', bar: '#eaeef2', fg: '#24292f', k: '#cf222e', s: '#0a3069', c: '#6e7781', n: '#0550ae', f: '#8250df', t: '#953800', line: '#d0d7de', dim: '#8c959f' },
    'github-dark': { name: 'GitHub Dark', bg: '#0d1117', bar: '#161b22', fg: '#e6edf3', k: '#ff7b72', s: '#a5d6ff', c: '#8b949e', n: '#79c0ff', f: '#d2a8ff', t: '#ffa657', line: '#30363d', dim: '#6e7681' },
    'one-dark': { name: 'One Dark', bg: '#282c34', bar: '#21252b', fg: '#abb2bf', k: '#c678dd', s: '#98c379', c: '#5c6370', n: '#d19a66', f: '#61afef', t: '#e5c07b', line: '#3e4451', dim: '#5c6370' },
    'dracula': { name: 'Dracula', bg: '#282a36', bar: '#21222c', fg: '#f8f8f2', k: '#ff79c6', s: '#f1fa8c', c: '#6272a4', n: '#bd93f9', f: '#50fa7b', t: '#8be9fd', line: '#44475a', dim: '#6272a4' },
    'monokai': { name: 'Monokai', bg: '#272822', bar: '#1e1f1c', fg: '#f8f8f2', k: '#f92672', s: '#e6db74', c: '#75715e', n: '#ae81ff', f: '#a6e22e', t: '#66d9ef', line: '#49483e', dim: '#75715e' },
    'solarized-dark': { name: 'Solarized Dark', bg: '#002b36', bar: '#073642', fg: '#93a1a1', k: '#859900', s: '#2aa198', c: '#586e75', n: '#d33682', f: '#268bd2', t: '#b58900', line: '#0a4a5a', dim: '#586e75' },
    'solarized-light': { name: 'Solarized Light', bg: '#fdf6e3', bar: '#eee8d5', fg: '#586e75', k: '#859900', s: '#2aa198', c: '#93a1a1', n: '#d33682', f: '#268bd2', t: '#b58900', line: '#d6cdb0', dim: '#93a1a1' },
    'nord': { name: 'Nord', bg: '#2e3440', bar: '#272c36', fg: '#d8dee9', k: '#81a1c1', s: '#a3be8c', c: '#616e88', n: '#b48ead', f: '#88c0d0', t: '#8fbcbb', line: '#434c5e', dim: '#616e88' },
    'tokyo-night': { name: 'Tokyo Night', bg: '#1a1b26', bar: '#16161e', fg: '#c0caf5', k: '#bb9af7', s: '#9ece6a', c: '#565f89', n: '#ff9e64', f: '#7aa2f7', t: '#2ac3de', line: '#292e42', dim: '#565f89' }
  };
  var CODE_THEME_ORDER = ['auto', 'github-light', 'github-dark', 'one-dark', 'dracula', 'monokai', 'solarized-dark', 'solarized-light', 'nord', 'tokyo-night'];
  function codeThemeName(n) { return n === 'auto' || !CODE_THEMES[n] ? 'Match app theme' : CODE_THEMES[n].name; }
  function codeTheme(T, e) {
    var n = e && e.cth;
    if (n && own(CODE_THEMES, n)) return CODE_THEMES[n];
    return CODE_THEMES[T.dark ? 'one-dark' : 'github-light'];
  }
  var CODE_BAR = 26, CODE_PAD = 10;
  /* how much of the code fits in the fixed block */
  function codeLayout(e) {
    var cfs = e.cfs || 13, lh = Math.round(cfs * 1.5), lines = String(e.text || '').replace(/\t/g, '  ').split('\n'), cw = cfs * 0.6;
    var gutter = e.text ? Math.round(String(lines.length).length * cw + 16) : 0;
    var vis = Math.max(1, Math.floor((e.h - CODE_BAR - CODE_PAD * 2) / lh)), maxCols = Math.max(4, Math.floor((e.w - CODE_PAD * 2 - gutter) / cw));
    var wide = lines.some(function (l) { return l.length > maxCols; });
    return { lines: lines, vis: vis, lh: lh, cfs: cfs, cw: cw, gutter: gutter, maxCols: maxCols, over: !!e.text && (lines.length > vis || wide) };
  }
  function moreRect(e) { return { x: e.x + e.w - 66, y: e.y + e.h - 30, w: 58, h: 22 }; }
  function codeMoreHit(e, x, y) { if (e.type !== 'code' || !codeLayout(e).over) return false; var r = moreRect(e); return x >= r.x - 4 && x <= r.x + r.w + 4 && y >= r.y - 4 && y <= r.y + r.h + 4; }
  function renderCode(e, T, defs) {
    var C = codeTheme(T, e), L = codeLayout(e), id = 'cvclip' + e.id, lang = e.lang || 'auto', r = 8;
    defs[id] = '<clipPath id="' + id + '"><rect x="' + f(e.x) + '" y="' + f(e.y) + '" width="' + f(e.w) + '" height="' + f(e.h) + '" rx="' + r + '"/></clipPath>';
    var h = '<g clip-path="url(#' + id + ')"><rect x="' + f(e.x) + '" y="' + f(e.y) + '" width="' + f(e.w) + '" height="' + f(e.h) + '" fill="' + C.bg + '"/>' +
      '<rect x="' + f(e.x) + '" y="' + f(e.y) + '" width="' + f(e.w) + '" height="' + CODE_BAR + '" fill="' + C.bar + '"/>' +
      '<circle cx="' + f(e.x + 14) + '" cy="' + f(e.y + CODE_BAR / 2) + '" r="4" fill="#ff5f57"/><circle cx="' + f(e.x + 28) + '" cy="' + f(e.y + CODE_BAR / 2) + '" r="4" fill="#febc2e"/><circle cx="' + f(e.x + 42) + '" cy="' + f(e.y + CODE_BAR / 2) + '" r="4" fill="#28c840"/>' +
      '<text x="' + f(e.x + e.w - 10) + '" y="' + f(e.y + CODE_BAR / 2 + 4) + '" text-anchor="end" font-size="11" font-family="' + esc(FONTS.sans) + '" fill="' + C.dim + '">' + esc(lang === 'auto' ? 'Code' : langLabel(lang)) + '</text>';
    var mono = FONTS.mono, y0 = e.y + CODE_BAR + CODE_PAD + L.cfs;
    if (!e.text) h += '<text x="' + f(e.x + CODE_PAD) + '" y="' + f(y0) + '" font-size="' + L.cfs + '" font-family="' + mono + '" fill="' + C.dim + '" font-style="italic">Double-click to add code</text>';
    var gut = L.gutter;
    L.lines.slice(0, L.vis).forEach(function (ln, i) {
      var y = f(y0 + i * L.lh);
      if (e.text) h += '<text x="' + f(e.x + CODE_PAD + gut - 8) + '" y="' + y + '" text-anchor="end" font-size="' + L.cfs + '" font-family="' + mono + '" fill="' + C.dim + '">' + (i + 1) + '</text>';
      h += '<text x="' + f(e.x + CODE_PAD + gut) + '" y="' + y + '" font-size="' + L.cfs + '" font-family="' + mono + '" fill="' + C.fg + '" xml:space="preserve">';
      tokenize(ln, lang).forEach(function (tk) { h += '<tspan fill="' + (C[tk.t] || C.fg) + '">' + esc(tk.v) + '</tspan>'; });
      h += '</text>';
    });
    if (L.over) {
      var m = moreRect(e);
      h += '<rect x="' + f(e.x) + '" y="' + f(e.y + e.h - 40) + '" width="' + f(e.w) + '" height="40" fill="' + C.bg + '" opacity="0.88"/>' +
        '<rect x="' + f(m.x) + '" y="' + f(m.y) + '" width="' + m.w + '" height="' + m.h + '" rx="6" fill="#6965db"/><text x="' + f(m.x + m.w / 2) + '" y="' + f(m.y + 15) + '" text-anchor="middle" font-size="12" font-weight="600" font-family="' + esc(FONTS.sans) + '" fill="#fff">More…</text>';
    }
    return h + '</g><rect x="' + f(e.x) + '" y="' + f(e.y) + '" width="' + f(e.w) + '" height="' + f(e.h) + '" rx="' + r + '" fill="none" stroke="' + (e.stroke || C.line) + '" stroke-width="1.5"/>';
  }
  function codeHtml(text, lang) {
    return String(text || '').replace(/\t/g, '  ').split('\n').map(function (ln, i) {
      return '<span class="cv-ln">' + (i + 1) + '</span>' + tokenize(ln, lang || 'auto').map(function (tk) { return '<span class="tk-' + tk.t + '">' + esc(tk.v) + '</span>'; }).join('') + '\n';
    }).join('');
  }

  /* ---------- rendering one element ---------- */
  function textBlock(e, s, lines, x, y, anchor, lh) {
    var out = '<text font-family="' + esc(s.font) + '" font-size="' + s.fsz + '" fill="' + s.tc + '" text-anchor="' + anchor + '" xml:space="preserve">';
    lines.forEach(function (ln, i) { out += '<tspan x="' + f(x) + '" y="' + f(y + i * lh) + '">' + esc(ln) + '</tspan>'; });
    return out + '</text>';
  }
  function layoutText(e, s) {
    var font = s.fsz + 'px ' + s.font, lh = s.fsz * 1.25;
    if (e.type === 'text') {
      var lines = String(e.text || '').split('\n'), w = 8;
      lines.forEach(function (l) { w = Math.max(w, textW(l, font) + 8); });
      return { lines: lines, lh: lh, w: w, h: lines.length * lh + 4 };
    }
    var pad = e.type === 'sticky' ? 12 : 10;
    var lines2 = wrapText(e.text, e.w - pad * 2 - (e.type === 'diamond' ? e.w * 0.25 : 0), font);
    return { lines: lines2, lh: lh };
  }
  function renderEl(e, T, editingId, defs) {
    var s = styleOf(e, T), seed = e.seed || 7, rot = '';
    if (e.a) { var rb = bb(e); rot = ' transform="rotate(' + f(e.a * 180 / Math.PI) + ' ' + f(rb.x + rb.w / 2) + ' ' + f(rb.y + rb.h / 2) + ')"'; }
    var h = '<g opacity="' + s.op + '"' + rot + '>';
    if (isLinear(e)) {
      var abs = (e.pts || []).map(function (p) { return [e.x + p[0], e.y + p[1]]; });
      var bent = e.type !== 'pen' && e.cp && abs.length >= 2, d, closed = e.type === 'line' && isClosed(abs), many = abs.length > 2;
      if (e.type === 'pen') d = penPath(abs);
      else if (bent && !s.rough) d = 'M' + f(abs[0][0]) + ' ' + f(abs[0][1]) + 'Q' + f(e.x + e.cp[0]) + ' ' + f(e.y + e.cp[1]) + ' ' + f(abs[abs.length - 1][0]) + ' ' + f(abs[abs.length - 1][1]);
      else if (bent) d = polyPath(curvePts(e), false, s.rough, seed);
      else if (many && e.smooth) d = smoothPath(abs, closed);
      else if (abs.length >= 2) d = polyPath(abs, false, s.rough, seed); else d = '';
      var fillCol = closed && e.color && e.color !== 'none' ? (e.color === 'plain' ? T.card : (own(FILL, e.color) ? FILL[e.color] : e.color)) : null;
      if (fillCol) {
        var fd = e.smooth ? smoothPath(abs, true) + 'Z' : polyPath(abs, true, 0), fst = e.fillStyle || 'solid', fcl = fillCol;
        if (fst === 'solid' || fst === 'fade') h += '<path d="' + fd + '" fill="' + fcl + '" stroke="none"/>';
        else { var fpid = 'cvl' + fst + fcl.replace(/[^a-z0-9]/gi, ''); defs[fpid] = '<pattern id="' + fpid + '" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="' + fcl + '" stroke-width="2.2"/>' + (fst === 'cross' ? '<line x1="0" y1="0" x2="8" y2="0" stroke="' + fcl + '" stroke-width="2.2"/>' : '') + '</pattern>'; h += '<path d="' + fd + '" fill="url(#' + fpid + ')" stroke="none"/>'; }
      }
      h += '<path d="' + d + '" fill="none" stroke="' + s.stroke + '" stroke-width="' + s.sw + '" stroke-linecap="round" stroke-linejoin="round"' + dashAttr(s) + '/>';
      if (e.type === 'arrow' && abs.length >= 2) {
        var k1 = e.ah1 === undefined ? 'arrow' : e.ah1, k0 = e.ah0 || '', hs = 12 + s.sw * 2, n = abs.length;
        var pa = bent ? [e.x + e.cp[0], e.y + e.cp[1]] : abs[n - 2], pb = abs[n - 1], qa = bent ? [e.x + e.cp[0], e.y + e.cp[1]] : abs[1], qb = abs[0];
        if (k1) h += headSvg(k1, pa[0], pa[1], pb[0], pb[1], hs, s.stroke, s.sw);
        if (k0) h += headSvg(k0, qa[0], qa[1], qb[0], qb[1], hs, s.stroke, s.sw);
      }
      return h + '</g>';
    }
    if (e.type === 'code') return h + renderCode(e, T, defs) + '</g>';
    if (e.type === 'text') {
      if (e.id !== editingId) { var L = layoutText(e, s); h += textBlock(e, s, L.lines, e.x + 4, e.y + s.fsz * 0.95 + 2, 'start', L.lh); }
      return h + '</g>';
    }
    var clean = cleanPath(e);
    if (e.type === 'sticky') h += '<path d="' + clean + '" fill="' + (s.fill || FILL.yellow) + '" filter="url(#cvShadow)"/>';
    else if (s.fill && s.fillStyle === 'solid') h += '<path d="' + clean + '" fill="' + s.fill + '"/>';
    else if (s.fill && s.fillStyle !== 'solid') {
      var pid = 'cv' + s.fillStyle + s.fill.replace(/[^a-z0-9]/gi, ''), f0 = s.fill;
      if (s.fillStyle === 'fade') defs[pid] = '<linearGradient id="' + pid + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + f0 + '"/><stop offset="1" stop-color="' + f0 + '" stop-opacity="0.12"/></linearGradient>';
      else if (s.fillStyle === 'dots') defs[pid] = '<pattern id="' + pid + '" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="4.5" cy="4.5" r="1.7" fill="' + f0 + '"/></pattern>';
      else if (s.fillStyle === 'zigzag') defs[pid] = '<pattern id="' + pid + '" width="12" height="10" patternUnits="userSpaceOnUse"><path d="M0 8L3 2L6 8L9 2L12 8" fill="none" stroke="' + f0 + '" stroke-width="2" stroke-linejoin="round"/></pattern>';
      else if (s.fillStyle === 'cross') defs[pid] = '<pattern id="' + pid + '" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="9" stroke="' + f0 + '" stroke-width="2"/><line x1="0" y1="0" x2="9" y2="0" stroke="' + f0 + '" stroke-width="2"/></pattern>';
      else defs[pid] = '<pattern id="' + pid + '" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="' + f0 + '" stroke-width="2.4"/></pattern>';
      h += '<path d="' + clean + '" fill="url(#' + pid + ')"/>';
    }
    if (e.type !== 'sticky') h += '<path d="' + outlinePath(e, s) + '" fill="none" stroke="' + s.stroke + '" stroke-width="' + s.sw + '" stroke-linecap="round" stroke-linejoin="round"' + dashAttr(s) + '/>';
    if (e.id !== editingId && e.text) {
      var L2 = layoutText(e, s);
      if (e.type === 'sticky') h += textBlock(e, s, L2.lines, e.x + 12, e.y + 12 + s.fsz * 0.95, 'start', L2.lh);
      else h += textBlock(e, s, L2.lines, e.x + e.w / 2, e.y + e.h / 2 - (L2.lines.length * L2.lh) / 2 + s.fsz * 0.95, 'middle', L2.lh);
    }
    return h + '</g>';
  }

  function theme(t) {
    return { dark: !!t.dark, ink: t.ink, card: t.cardBg, bg: t.soft, line: t.line, hair: t.hair, muted: t.muted, btn: t.btn, btnInk: t.btnInk };
  }


  /* ---------- checking data ----------
     Elements come from files (libraries, scenes, boards, backups) and their values are written into
     SVG markup, so every value must be of a known kind before it is drawn. */
  var TYPES = { rect: 1, ellipse: 1, diamond: 1, sticky: 1, text: 1, line: 1, arrow: 1, pen: 1, code: 1 };
  var HEADS = { '': 1, arrow: 1, triangle: 1, dot: 1, circle: 1, bar: 1 };
  var SAFE_ID = /^[\w~-]{1,64}$/;
  var SAFE_COLOR = /^(#[0-9a-f]{3,8}|[a-z]{1,30}|(rgb|hsl)a?\([0-9a-z.,%\s\/+-]{1,60}\))$/i;
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function isPair(p) { return Array.isArray(p) && isNum(p[0]) && isNum(p[1]); }
  /* repair one element in place; null if it is not an element at all */
  function cleanEl(e) {
    if (!e || typeof e !== 'object' || !own(TYPES, e.type)) return null;
    if (typeof e.id !== 'string' || !SAFE_ID.test(e.id)) e.id = uid();
    ['x', 'y', 'w', 'h'].forEach(function (k) { if (!isNum(e[k])) e[k] = 0; });
    [['sw', 0, 100], ['op', 0, 100], ['rough', 0, 10], ['fs', 1, 1000], ['cfs', 4, 200], ['seed', -1e12, 1e12], ['a', -1e6, 1e6]].forEach(function (r) {
      var k = r[0]; if (e[k] === undefined) return; if (!isNum(e[k])) delete e[k]; else e[k] = clamp(e[k], r[1], r[2]);
    });
    if (e.text !== undefined && typeof e.text !== 'string') e.text = isNum(e.text) ? String(e.text) : '';
    if (e.color !== undefined && !(typeof e.color === 'string' && SAFE_COLOR.test(e.color))) delete e.color;
    if (e.stroke !== undefined && e.stroke !== '' && !(typeof e.stroke === 'string' && SAFE_COLOR.test(e.stroke))) e.stroke = '';
    var kinds = { fillStyle: FILL_STYLES.map(function (x) { return x[0]; }), dash: ['solid', 'dashed', 'dotted'], ff: Object.keys(FONTS), lang: LANGS.map(function (x) { return x[0]; }), cth: [''].concat(Object.keys(CODE_THEMES)) };
    Object.keys(kinds).forEach(function (k) { if (e[k] !== undefined && kinds[k].indexOf(e[k]) < 0) delete e[k]; });
    ['ah0', 'ah1'].forEach(function (k) { if (e[k] !== undefined && !(typeof e[k] === 'string' && own(HEADS, e[k]))) e[k] = e[k] === null ? '' : 'arrow'; });
    if (isLinear(e)) {
      e.pts = Array.isArray(e.pts) ? e.pts.filter(isPair).map(function (p) { return [p[0], p[1]]; }) : [];
      if (!e.pts.length) e.pts = [[0, 0], [e.w, e.h]];
    } else delete e.pts;
    if (e.cp !== undefined && !isPair(e.cp)) delete e.cp;
    if (e.g !== undefined && !(typeof e.g === 'string' && SAFE_ID.test(e.g))) delete e.g;
    return e;
  }
  /* repair a board's elements and connectors in place */
  function cleanBoard(b) {
    var ids = {}, renamed = {};
    b.els = (Array.isArray(b.els) ? b.els : []).filter(function (e) {
      var before = e && e.id;
      if (!cleanEl(e)) return false;
      if (own(ids, e.id)) e.id = uid();
      if (typeof before === 'string' && before !== e.id && !own(ids, before)) renamed['~' + before] = e.id;
      ids[e.id] = 1; return true;
    });
    function id(v) { return own(renamed, '~' + v) ? renamed['~' + v] : v; }
    b.links = (Array.isArray(b.links) ? b.links : []).filter(Array.isArray).map(function (l) {
      var out = [id(l[0]), id(l[1])]; if (isPair(l[2])) out.push([l[2][0], l[2][1]]); return out;
    }).filter(function (l) { return typeof l[0] === 'string' && typeof l[1] === 'string' && own(ids, l[0]) && own(ids, l[1]); });
    return b;
  }

  /* ---------- Excalidraw import ---------- */
  var XFONT = { 1: 'virgil', 2: 'nunito', 3: 'mono', 4: 'sans', 5: 'hand', 6: 'nunito', 7: 'nunito', 8: 'mono' };
  function xColor(c) { return !c || c === 'transparent' ? 'none' : String(c).toLowerCase(); }
  function xStroke(c) { c = String(c || '').toLowerCase(); return (!c || c === '#1e1e1e' || c === '#000000' || c === '#000' || c === 'black') ? '' : c; }
  /* Convert Excalidraw elements to Dayplait elements. Images and frames are skipped. */
  function fromExcalidraw(src) {
    var live = (Array.isArray(src) ? src : []).filter(function (x) { return x && !x.isDeleted; }), idMap = {}, out = [], skipped = 0;
    var gmap = {};
    function common(x) {
      var gid = x.groupIds && x.groupIds.length ? x.groupIds[x.groupIds.length - 1] : '';
      if (gid && !gmap[gid]) gmap[gid] = 'g' + uid();
      return { g: gid ? gmap[gid] : undefined, id: uid(), x: x.x || 0, y: x.y || 0, w: Math.abs(x.width || 0), h: Math.abs(x.height || 0), text: '', color: xColor(x.backgroundColor), stroke: xStroke(x.strokeColor),
        fillStyle: x.fillStyle === 'solid' ? 'solid' : x.fillStyle === 'cross-hatch' ? 'cross' : x.fillStyle === 'zigzag' ? 'zigzag' : 'hatch', sw: x.strokeWidth || 2, dash: x.strokeStyle || 'solid', op: x.opacity === undefined ? 100 : x.opacity,
        rough: x.roughness === undefined ? 1 : x.roughness, seed: x.seed || (1 + Math.floor(Math.random() * 2e9)), ff: 'hand', fs: 20, a: x.angle || 0 };
    }
    live.forEach(function (x) {
      var e = null;
      if (x.type === 'rectangle') { e = common(x); e.type = 'rect'; }
      else if (x.type === 'diamond') { e = common(x); e.type = 'diamond'; }
      else if (x.type === 'ellipse') { e = common(x); e.type = 'ellipse'; }
      else if (x.type === 'arrow' || x.type === 'line' || x.type === 'freedraw' || x.type === 'draw') {
        e = common(x); e.type = (x.type === 'freedraw' || x.type === 'draw') ? 'pen' : x.type;
        var points = Array.isArray(x.points) ? x.points.filter(isPair) : []; e.pts = (points.length ? points : [[0, 0], [x.width || 0, x.height || 0]]).map(function (p) { return [p[0], p[1]]; });
        if (e.type === 'pen') { e.rough = 0; e.color = 'none'; }
        else {
          if (x.roundness && e.pts.length > 2) e.smooth = true;
          if (e.type === 'arrow') { e.ah1 = x.endArrowhead === undefined ? 'arrow' : (x.endArrowhead || ''); e.ah0 = x.startArrowhead || ''; e.color = 'none'; }
          else if (!(e.pts.length > 3 && Math.hypot(e.pts[0][0] - e.pts[e.pts.length - 1][0], e.pts[0][1] - e.pts[e.pts.length - 1][1]) < 1.5)) e.color = 'none';
        }
      }
      else if (x.type === 'text') { return; }
      else { skipped++; return; }
      idMap[x.id] = e; out.push(e);
    });
    live.forEach(function (x) {
      if (x.type !== 'text') return;
      var host = x.containerId && idMap[x.containerId];
      var ff = XFONT[x.fontFamily] || 'hand';
      if (host && (host.type === 'rect' || host.type === 'ellipse' || host.type === 'diamond')) { host.text = x.text || ''; host.fs = x.fontSize || 20; host.ff = ff; return; }
      var e = { id: uid(), type: 'text', x: x.x || 0, y: x.y || 0, w: Math.abs(x.width || 0), h: Math.abs(x.height || 0), text: x.text || '', color: 'none', stroke: xStroke(x.strokeColor), fillStyle: 'solid', sw: 2, dash: 'solid', op: x.opacity === undefined ? 100 : x.opacity, rough: 0, seed: 1, ff: ff, fs: x.fontSize || 20, a: x.angle || 0 };
      var m = measureText(e); e.w = m.w; e.h = m.h;
      out.push(e);
    });
    return { els: out.filter(cleanEl), skipped: skipped };
  }
  function measureText(e) {
    var s = { fsz: e.fs || 20, font: FONTS[e.ff] || FONTS.hand }, font = s.fsz + 'px ' + s.font, lines = String(e.text || '').split('\n'), w = 8;
    lines.forEach(function (l) { w = Math.max(w, textW(l, font) + 8); });
    return { w: w, h: lines.length * s.fsz * 1.25 + 4 };
  }
  function placeAt(els, cx, cy) {
    var u = union(els); if (!u) return els;
    var dx = cx - (u.x + u.w / 2), dy = cy - (u.y + u.h / 2);
    els.forEach(function (e) { e.x += dx; e.y += dy; });
    return els;
  }
  function thumbSvg(item, T) {
    if (item.__svg && item.__svgDark === T.dark) return item.__svg;
    var conv = fromExcalidraw(item.elements), u = union(conv.els);
    if (!u) { item.__svg = ''; return ''; }
    var defs = {}, body = '', pad = 8;
    conv.els.forEach(function (e) { body += renderEl(e, T, null, defs); });
    var w = Math.max(u.w, 1) + pad * 2, h = Math.max(u.h, 1) + pad * 2;
    item.__svgDark = T.dark;
    item.__svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + f(w) + ' ' + f(h) + '" width="100%" height="64" preserveAspectRatio="xMidYMid meet"><defs>' + Object.keys(defs).map(function (k) { return defs[k]; }).join('') + '</defs><g transform="translate(' + f(pad - u.x) + ' ' + f(pad - u.y) + ')">' + body + '</g></svg>';
    return item.__svg;
  }

  /* ---------- the editor ---------- */
  var ICONS = {
    select: 'M6 4l12 6-5 2-2 5z', hand: 'M8 13V6.5a1.5 1.5 0 013 0V11m0-4.5a1.5 1.5 0 013 0V11m0-3a1.5 1.5 0 013 0v6a6 6 0 01-6 6h-1a6 6 0 01-5-3l-2-4a1.5 1.5 0 012.5-1.5L8 14',
    rect: 'M5 6h14v12H5z', diamond: 'M12 4l8 8-8 8-8-8z', ellipse: 'M12 6c4.4 0 8 2.7 8 6s-3.6 6-8 6-8-2.7-8-6 3.6-6 8-6z',
    arrow: 'M5 12h14M13 6l6 6-6 6', line: 'M5 19L19 5', pen: 'M4 20l4-1 11-11a2 2 0 00-3-3L5 16z', text: 'M6 6h12M12 6v13M9 19h6',
    sticky: 'M5 4h14v10l-6 6H5zM13 20v-6h6', eraser: 'M7 17l-3-3 9-9 6 6-6 6H7zM13 17h7', lock: 'M7 11V8a5 5 0 0110 0M6 11h12v9H6z', unlock: 'M7 11V8a5 5 0 019.6-2M6 11h12v9H6z',
    undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3', redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3',
    menu: 'M4 7h16M4 12h16M4 17h16', more: 'M12 5.5v.01M12 12v.01M12 18.5v.01', library: 'M5 4h4v16H5zM11 4h4v16h-4zM17 6l3 .8-3.6 13.2-3-.8z',
    open: 'M4 7h6l2 2h8v10H4z', save: 'M12 4v10M8 10l4 4 4-4M5 19h14', image: 'M5 5h14v14H5zM8 15l3-4 3 3 2-2 3 3', help: 'M9.5 9.5a2.5 2.5 0 115 0c0 1.7-2.5 2-2.5 4M12 17.5v.01M12 3a9 9 0 100 18 9 9 0 000-18z',
    trash: 'M5 7h14M9 7V5h6v2M7 7l1 13h8l1-13', code: 'M9 7l-5 5 5 5M15 7l5 5-5 5M13.5 5l-3 14', plus: 'M12 5v14M5 12h14', grid: 'M4 4h16v16H4zM4 12h16M12 4v16', snap: 'M4 4h6v6H4zM14 14h6v6h-6zM10 10l4 4', fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', x: 'M6 6l12 12M18 6L6 18', check: 'M5 12l5 5 9-10', chev: 'M9 6l6 6-6 6', folder: 'M4 6h6l2 2h8v10H4z', folderopen: 'M4 18V6h6l2 2h8M4 18l3-8h14l-3 8z', edit: 'M4 20l4-1 11-11a2 2 0 00-3-3L5 16zM14 7l3 3', back: 'M15 5l-7 7 7 7', copy: 'M8 8h11v12H8zM5 16V4h11', file: 'M7 3h7l4 4v14H7z'
  };
  var TOOLS = [
    ['hand', 'Hand: move the canvas', 'h', 0, 'H'], ['select', 'Selection', 'v', 1, 'V'], ['rect', 'Rectangle', 'r', 2, 'R'], ['diamond', 'Diamond', 'd', 3, 'D'], ['ellipse', 'Ellipse', 'o', 4, 'O'],
    ['arrow', 'Arrow', 'a', 5, 'A'], ['line', 'Line', 'l', 6, 'L'], ['pen', 'Draw', 'p', 7, 'P'], ['text', 'Text', 't', 8, 'T'], ['sticky', 'Sticky note', 's', 9, 'S'], ['code', 'Code block', 'c', -1, 'C'], ['eraser', 'Eraser', 'e', 0, 'E']
  ];
  var BGS = { light: ['#ffffff', '#f8f9fa', '#f5faff', '#fffce8', '#fdf8f6'], dark: ['#121212', '#161718', '#13171c', '#181605', '#1b1615'] };
  function ic(name, size) { size = size || 18; return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + ICONS[name] + '"/></svg>'; }

  function Editor(host, opts) {
    this.host = host; this.opts = opts || {};
    this.board = null; this.sel = []; this.selLink = -1; this.tool = 'select'; this.locked = false;
    this.zoom = 1; this.px = 0; this.py = 0; this.grid = false; this.snapOn = false; this.space = false;
    this.drag = null; this.editing = null; this.clip = null; this.hists = {}; this.api = null; this.menuKind = ''; this.libOpen = false;
    try { this.bgIdx = parseInt(window.localStorage.getItem('wd-canvas-bg') || '0', 10) || 0; } catch (e) { this.bgIdx = 0; }
    this.T = theme({ ink: '#0c0a09', cardBg: '#fff', soft: '#fff', line: '#d6d3d1', hair: '#e7e5e4', muted: '#6b655e', btn: '#292524', btnInk: '#fff' });
    this.defaults = { stroke: '', color: 'none', fillStyle: 'solid', sw: 2, dash: 'solid', rough: 1, op: 100, ff: 'hand', fs: 20, lang: 'auto', cfs: 13, cth: '' };
    this.raf = 0;
    host.innerHTML = '';
    var root = this.root = document.createElement('div');
    root.className = 'cv'; root.tabIndex = 0;
    root.innerHTML = '<svg class="cv-svg" xmlns="http://www.w3.org/2000/svg"></svg>' +
      '<div class="cv-hint" hidden></div>' +
      '<div class="cv-island cv-menu-btn"></div>' +
      '<div class="cv-island cv-top" role="toolbar" aria-label="Canvas tools"></div>' +
      '<div class="cv-island cv-tr"></div>' +
      '<div class="cv-panel" aria-label="Style" hidden></div>' +
      '<div class="cv-island cv-bl"></div><div class="cv-island cv-br"></div>' +
      '<div class="cv-island cv-back" hidden></div>' +
      '<div class="cv-drop">Drop a .excalidrawlib or .excalidraw file to use it</div>' +
      '<input type="file" class="cv-file" accept=".excalidrawlib,.excalidraw,.json,application/json" multiple hidden aria-label="Import file">';
    host.appendChild(root);
    var q = function (c) { return root.querySelector(c); };
    this.svg = q('svg'); this.menuBtn = q('.cv-menu-btn'); this.topBar = q('.cv-top'); this.tr = q('.cv-tr'); this.panel = q('.cv-panel');
    this.bl = q('.cv-bl'); this.br = q('.cv-br'); this.backBar = q('.cv-back'); this.hint = q('.cv-hint');
    this.T.bg = this.bgColor(this.T.dark);
    this.buildBars();
    this.bind();
    this.applyTheme();
    this.loadFonts();
  }
  var P = Editor.prototype;

  /* the handwriting fonts load asynchronously: once they are ready, re-measure the text so boxes fit */
  P.loadFonts = function () {
    var self = this;
    if (!(document.fonts && document.fonts.load)) return;
    Promise.all(['Excalifont', 'Virgil', 'Nunito'].map(function (n) { return document.fonts.load('20px "' + n + '"', 'Abc'); })).then(function () {
      if (!self.board) return;
      self.board.els.forEach(function (e) { if (e.type === 'text') self.fitText(e); });
      self.draw();
    }).catch(function () {});
  };
  /* CSS that embeds the fonts, so exported SVG and PNG files keep the handwriting look */
  P.fontCss = function (cb) {
    var self = this;
    if (this._fcss !== undefined) { cb(this._fcss); return; }
    var list = [['Excalifont', 'fonts/Excalifont.woff2'], ['Virgil', 'fonts/Virgil.woff2'], ['Nunito', 'fonts/Nunito.woff2']];
    Promise.all(list.map(function (x) {
      return fetch('./' + x[1]).then(function (r) { if (!r.ok) throw new Error('font'); return r.arrayBuffer(); }).then(function (buf) {
        var u = new Uint8Array(buf), bin = ''; for (var i = 0; i < u.length; i += 8192) bin += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
        return '@font-face{font-family:"' + x[0] + '";src:url(data:font/woff2;base64,' + btoa(bin) + ') format("woff2");}';
      });
    })).then(function (parts) { self._fcss = parts.join(''); cb(self._fcss); }, function () { self._fcss = ''; cb(''); });
  };
  P.bgColor = function (dark) { var list = BGS[dark ? 'dark' : 'light']; return list[clamp(this.bgIdx, 0, list.length - 1)]; };
  P.fixBg = function (el) { Array.prototype.forEach.call(el.querySelectorAll('[data-bg]'), function (n) { n.style.background = n.getAttribute('data-bg'); }); };
  P.applyTheme = function () {
    var T = this.T, s = this.root.style;
    s.setProperty('--cv-card', T.card); s.setProperty('--cv-ink', T.ink); s.setProperty('--cv-hair', T.dark ? '#3a3633' : '#ececec'); s.setProperty('--cv-line', T.dark ? '#57534e' : '#d6d3d1');
    s.setProperty('--cv-muted', T.dark ? '#a8a29e' : '#767676'); s.setProperty('--cv-chip', T.dark ? '#2f2b28' : '#f1f0ff'); s.setProperty('--cv-btn', T.btn); s.setProperty('--cv-btnink', T.btnInk);
    var C = codeTheme(T); ['bg', 'bar', 'fg', 'k', 's', 'c', 'n', 'f', 't', 'line', 'dim'].forEach(function (k) { s.setProperty('--code-' + k, C[k]); });
    this.root.classList.toggle('cv-dark', T.dark);
    this.updateBg();
  };
  P.updateBg = function () {
    var s = this.root.style, T = this.T;
    s.background = T.bg;
    if (this.grid) { var g = GRID * this.zoom, c = T.dark ? '#3a3633' : '#d9d9d9'; s.backgroundImage = 'radial-gradient(' + c + ' ' + Math.max(0.8, this.zoom) + 'px, transparent ' + Math.max(0.8, this.zoom) + 'px)'; s.backgroundSize = g + 'px ' + g + 'px'; s.backgroundPosition = (this.px % g) + 'px ' + (this.py % g) + 'px'; }
    else s.backgroundImage = 'none';
  };
  P.setTheme = function (t) { var n = theme(t); n.bg = this.bgColor(n.dark); if (JSON.stringify(n) === JSON.stringify(this.T)) return; this.T = n; this.applyTheme(); this.buildBars(); this.renderPanel(); this.draw(); if (this.libOpen) this.renderLibrary(); };
  P.setApi = function (api) { this.api = api; };
  P.setBoard = function (b) {
    if (this.board && this.board.id === b.id) { if (this.board !== b) { cleanBoard(b); this.board = b; delete this.hists[b.id]; this.sel = []; this.selLink = -1; this.refreshBars(); this.renderPanel(); this.draw(); } return; }
    cleanBoard(b);
    this.board = b; this.sel = []; this.selLink = -1; this.editing = null; this.tool = 'select';
    this.zoom = 1; this.px = 0; this.py = 0;
    var el = this.root.querySelector('.cv-edit'); if (el) el.remove();
    this.closeMenus(); this.buildBars(); this.renderPanel(); this.draw(); this.updateBg();
  };

  /* ----- toolbars ----- */
  P.buildBars = function () {
    var self = this, h = '';
    this.menuBtn.innerHTML = '<button class="cv-b cv-icon-btn' + (this.menuKind === 'main' ? ' on' : '') + '" data-act="mainmenu" title="Menu" aria-label="Main menu" aria-haspopup="menu" aria-expanded="' + (this.menuKind === 'main') + '">' + ic('menu', 20) + '</button>';
    h += '<button class="cv-b' + (this.locked ? ' on' : '') + '" data-act="lock" title="Keep the selected tool active after drawing (Q)" aria-label="Keep tool active" aria-pressed="' + this.locked + '">' + ic(this.locked ? 'lock' : 'unlock') + '</button><span class="cv-sep"></span>';
    TOOLS.forEach(function (t) { h += '<button class="cv-b' + (self.tool === t[0] ? ' on' : '') + '" data-tool="' + t[0] + '" title="' + t[1] + ' — ' + t[4] + ' or ' + t[3] + '" aria-label="' + t[1] + '" aria-pressed="' + (self.tool === t[0]) + '">' + ic(t[0]) + '<sub>' + t[4] + '</sub></button>'; });
    h += '<span class="cv-sep"></span><button class="cv-b' + (this.menuKind === 'more' ? ' on' : '') + '" data-act="more" title="More options" aria-label="More options" aria-haspopup="menu">' + ic('more') + '</button>';
    this.topBar.innerHTML = h;
    this.tr.innerHTML = '<button class="cv-primary" data-act="exportmenu" aria-haspopup="menu">Export</button><button class="cv-b cv-icon-btn' + (this.libOpen ? ' on' : '') + '" data-act="library" title="Library: reuse shapes from .excalidrawlib files" aria-label="Library" aria-pressed="' + this.libOpen + '">' + ic('library', 20) + '</button>';
    var hs = this.hist();
    this.bl.innerHTML = '<div class="cv-group"><button class="cv-b" data-act="zoomout" title="Zoom out (Ctrl -)" aria-label="Zoom out">' + ic('plus', 16).replace('M12 5v14M5 12h14', 'M5 12h14') + '</button><button class="cv-t" data-act="zoomreset" title="Reset zoom (Ctrl 0)">' + Math.round(this.zoom * 100) + '%</button><button class="cv-b" data-act="zoomin" title="Zoom in (Ctrl +)" aria-label="Zoom in">' + ic('plus', 16) + '</button></div>' +
      '<div class="cv-group"><button class="cv-b" data-act="undo" title="Undo (Ctrl Z)" aria-label="Undo"' + (hs.past.length ? '' : ' disabled') + '>' + ic('undo') + '</button><button class="cv-b" data-act="redo" title="Redo (Ctrl Shift Z)" aria-label="Redo"' + (hs.future.length ? '' : ' disabled') + '>' + ic('redo') + '</button></div>';
    this.br.innerHTML = '<button class="cv-b cv-icon-btn" data-act="help" title="Help and shortcuts (?)" aria-label="Help and shortcuts">' + ic('help', 20) + '</button>';
    this.backBar.innerHTML = '<button class="cv-t cv-back-btn" data-act="fit">Scroll back to content</button>';
    this.root.classList.toggle('cv-side-open', !!this.libOpen);
    this.updateOverlays();
  };
  P.refreshBars = function () { this.buildBars(); };
  P.updateOverlays = function () {
    if (!this.board) return;
    var empty = !this.board.els.length && !this.board.links.length;
    var show = empty || this.tool === 'hand';
    this.hint.hidden = !show;
    if (show) this.hint.innerHTML = 'To move canvas, hold <kbd>Space</kbd> or scroll while dragging, or use the hand tool';
    var u = union(this.board.els), vis = true;
    if (u) {
      var r = this.svg.getBoundingClientRect(), x0 = u.x * this.zoom + this.px, y0 = u.y * this.zoom + this.py, x1 = x0 + u.w * this.zoom, y1 = y0 + u.h * this.zoom;
      vis = !(x1 < 0 || y1 < 0 || x0 > r.width || y0 > r.height);
    }
    this.backBar.hidden = !u || vis;
  };

  /* ----- selection panel ----- */
  P.selEls = function () { var s = this.sel, b = this.board; return b ? b.els.filter(function (e) { return s.indexOf(e.id) >= 0; }) : []; };
  P.val = function (prop, dflt) {
    var els = this.selEls();
    if (!els.length) return this.defaults[prop];
    var v = els[0][prop]; if (v === undefined) v = dflt;
    for (var i = 1; i < els.length; i++) { var w = els[i][prop]; if (w === undefined) w = dflt; if (w !== v) return null; }
    return v;
  };
  P.renderPanel = function () {
    var T = this.T, els = this.selEls(), tool = this.tool;
    var drawing = tool !== 'select' && tool !== 'hand' && tool !== 'eraser';
    if (!els.length && !drawing) { this.panel.hidden = true; return; }
    var self = this, isText = (els.length ? els.every(function (e) { return e.type === 'text'; }) : tool === 'text');
    var hasFill = els.length ? els.some(function (e) { return SHAPES[e.type]; }) : (tool === 'rect' || tool === 'ellipse' || tool === 'diamond' || tool === 'sticky');
    var hasText = els.length ? els.some(function (e) { return e.type === 'text' || SHAPES[e.type]; }) : (tool === 'text' || hasFill);
    var hasStroke = !(els.length && els.every(function (e) { return e.type === 'sticky'; }));
    var linear = els.length ? els.every(isLinear) : (tool === 'line' || tool === 'arrow' || tool === 'pen');
    var isCode = els.length ? els.every(function (e) { return e.type === 'code'; }) : tool === 'code';
    if (isCode) { hasStroke = false; hasFill = false; hasText = false; isText = false; linear = false; }
    function opts(act, items, cur) { return '<div class="cv-row">' + items.map(function (i) { return '<button class="cv-op' + (String(cur) === String(i[0]) ? ' on' : '') + '" data-act="' + act + '" data-v="' + i[0] + '" title="' + i[2] + '" aria-label="' + i[2] + '">' + i[1] + '</button>'; }).join('') + '</div>'; }
    var h = '';
    if (hasStroke) {
      var sc = this.val('stroke', '');
      h += '<div><h4>Stroke</h4><div class="cv-row">' + STROKES.map(function (c) { return '<button class="cv-sw' + (sc === c ? ' on' : '') + '" data-act="stroke" data-v="' + c + '" title="' + (c || 'Default') + '" aria-label="Stroke ' + (c || 'default') + '" data-bg="' + (c || T.ink) + '"></button>'; }).join('') + '<label class="cv-sw cv-custom" title="Pick any colour" aria-label="Custom stroke colour"><input type="color" data-act="strokecustom" value="' + (/^#[0-9a-f]{6}$/i.test(sc || '') ? sc : '#1971c2') + '"></label></div></div>';
    }
    if (hasFill) {
      var fc = this.val('color', 'none');
      h += '<div><h4>Background</h4><div class="cv-row">' + FILL_ORDER.map(function (c) {
        return '<button class="cv-sw' + (c === 'none' ? ' cv-sw-none' : c === 'plain' ? ' cv-sw-plain' : '') + (fc === c ? ' on' : '') + '" data-act="fillc" data-v="' + c + '" title="' + (c === 'none' ? 'No fill' : c) + '" aria-label="Background ' + c + '"' + (c === 'none' || c === 'plain' ? '' : ' data-bg="' + FILL[c] + '"') + '></button>'; }).join('') + '<label class="cv-sw cv-custom" title="Pick any colour" aria-label="Custom background colour"><input type="color" data-act="fillcustom" value="' + (/^#[0-9a-f]{6}$/i.test(fc || '') ? fc : '#a5d8ff') + '"></label></div></div>';
      h += '<div><h4>Fill style</h4>' + opts('fills', FILL_STYLES, this.val('fillStyle', 'solid')) + '</div>';
    }
    if (isCode) {
      h += '<div><h4>Language</h4><select class="cv-sel" data-act="codelang" aria-label="Language">' + LANGS.map(function (l) { return '<option value="' + l[0] + '"' + (l[0] === self.val('lang', 'auto') ? ' selected' : '') + '>' + l[1] + '</option>'; }).join('') + '</select></div>';
      h += '<div><h4>Colour theme</h4><select class="cv-sel" data-act="codetheme" aria-label="Code colour theme">' + CODE_THEME_ORDER.map(function (k) { return '<option value="' + (k === 'auto' ? '' : k) + '"' + ((self.val('cth', '') || '') === (k === 'auto' ? '' : k) ? ' selected' : '') + '>' + codeThemeName(k) + '</option>'; }).join('') + '</select></div>';
      h += '<div><h4>Text size</h4>' + opts('cfs', [[12, 'S', 'Small'], [13, 'M', 'Medium'], [15, 'L', 'Large'], [18, 'XL', 'Extra large']], this.val('cfs', 13)) + '</div>';
      if (els.length) h += '<div><h4>Code</h4><div class="cv-row"><button class="cv-op" data-act="codeview" title="Read the full code">View all</button><button class="cv-op" data-act="codeedit" title="Edit the code">Edit</button></div></div>';
    }
    if (!isCode && (!isText || linear)) {
      h += '<div><h4>Stroke width</h4>' + opts('sw', [[1, 'Thin', 'Thin'], [2, 'Bold', 'Bold'], [4, 'Extra', 'Extra bold']], this.val('sw', 1.5)) + '</div>';
      h += '<div><h4>Stroke style</h4>' + opts('dash', [['solid', 'Solid', 'Solid'], ['dashed', 'Dashed', 'Dashed'], ['dotted', 'Dotted', 'Dotted']], this.val('dash', 'solid')) + '</div>';
      if (tool !== 'pen' || els.length) h += '<div><h4>Edges</h4>' + opts('rough', [[0, 'Clean', 'Architect (clean)'], [1, 'Sketch', 'Artist (sketchy)'], [2, 'Rough', 'Cartoonist (very rough)']], this.val('rough', 0)) + '</div>';
    }
    if (hasText) {
      h += '<div><h4>Font</h4>' + opts('ff', [['hand', 'Hand-drawn', 'Excalifont, the current Excalidraw handwriting'], ['virgil', 'Classic', 'Virgil, the classic Excalidraw handwriting'], ['nunito', 'Normal', 'Nunito'], ['sans', 'Sans', 'Inter, sans serif'], ['serif', 'Serif', 'Serif'], ['mono', 'Code', 'Monospace']], this.val('ff', 'sans')) + '</div>';
      h += '<div><h4>Font size</h4>' + opts('fs', [[16, 'S', 'Small'], [20, 'M', 'Medium'], [28, 'L', 'Large'], [36, 'XL', 'Extra large']], this.val('fs', 16)) + '</div>';
    }
    var op = this.val('op', 100);
    h += '<div><h4>Opacity ' + (op === null ? '' : op + '%') + '</h4><input type="range" min="10" max="100" step="10" value="' + (op === null ? 100 : op) + '" data-act="opacity" aria-label="Opacity"></div>';
    if (els.length) {
      h += '<div><h4>Layers</h4><div class="cv-row"><button class="cv-op" data-act="layer" data-v="back" title="Send to back (Ctrl Shift [)">⤓</button><button class="cv-op" data-act="layer" data-v="backward" title="Send backward (Ctrl [)">↓</button><button class="cv-op" data-act="layer" data-v="forward" title="Bring forward (Ctrl ])">↑</button><button class="cv-op" data-act="layer" data-v="front" title="Bring to front (Ctrl Shift ])">⤒</button></div></div>';
      if (els.length > 1) h += '<div><h4>Align</h4><div class="cv-row">' + [['l', '⇤', 'Align left'], ['c', '↔', 'Align centres'], ['r', '⇥', 'Align right'], ['t', '⤒', 'Align top'], ['m', '↕', 'Align middles'], ['b', '⤓', 'Align bottom']].map(function (a) { return '<button class="cv-op" data-act="align" data-v="' + a[0] + '" title="' + a[2] + '" aria-label="' + a[2] + '">' + a[1] + '</button>'; }).join('') + '</div></div>';
      var anyG = els.some(function (e) { return e.g; }), sameG = els.length > 1 && els.every(function (e) { return e.g && e.g === els[0].g; });
      h += '<div><h4>Group</h4><div class="cv-row">' + (els.length > 1 && !sameG ? '<button class="cv-op" data-act="group" title="Group (Ctrl G)">Group</button>' : '') + (anyG ? '<button class="cv-op" data-act="ungroup" title="Ungroup (Ctrl Shift G)">Ungroup</button>' : '') + (els.length < 2 && !anyG ? '<span class="cv-muted">Select two or more elements to group them.</span>' : '') + '</div></div>';
      h += '<div><h4>Actions</h4><div class="cv-row"><button class="cv-op" data-act="dup" title="Duplicate (Ctrl D)">Duplicate</button><button class="cv-op danger" data-act="del" title="Delete (Del)">Delete</button></div></div>';
    }
    this.panel.innerHTML = h; this.panel.hidden = false; this.fixBg(this.panel);
  };

  /* ----- history and saving ----- */
  P.hist = function () { var id = this.board ? this.board.id : '_'; return this.hists[id] || (this.hists[id] = { past: [], future: [] }); };
  P.cur = function () { return JSON.stringify({ els: this.board.els, links: this.board.links }); };
  P.snap = function () { var h = this.hist(); h.past.push(this.cur()); if (h.past.length > 100) h.past.shift(); h.future = []; this.refreshBars(); };
  P.restore = function (str) { var o = JSON.parse(str); this.board.els = o.els; this.board.links = o.links; var ids = {}; o.els.forEach(function (e) { ids[e.id] = 1; }); this.sel = this.sel.filter(function (i) { return ids[i]; }); this.selLink = -1; };
  P.undo = function () { var h = this.hist(); if (!h.past.length) return; h.future.push(this.cur()); this.restore(h.past.pop()); this.changed(); };
  P.redo = function () { var h = this.hist(); if (!h.future.length) return; h.past.push(this.cur()); this.restore(h.future.pop()); this.changed(); };
  P.changed = function () { if (this.opts.onChange) this.opts.onChange(); this.refreshBars(); this.renderPanel(); this.draw(); };
  P.toast = function (msg) {
    var old = this.root.querySelector('.cv-toast'); if (old) old.remove();
    var t = document.createElement('div'); t.className = 'cv-toast'; t.setAttribute('role', 'status'); t.textContent = msg; this.root.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.remove(); }, 2600);
  };

  /* ----- coordinates ----- */
  P.world = function (ev) { var r = this.svg.getBoundingClientRect(); return { x: (ev.clientX - r.left - this.px) / this.zoom, y: (ev.clientY - r.top - this.py) / this.zoom }; };
  P.screen = function (x, y) { return { x: x * this.zoom + this.px, y: y * this.zoom + this.py }; };
  P.sn = function (v) { return this.snapOn ? Math.round(v / GRID) * GRID : v; };
  P.setZoom = function (z, cx, cy) {
    z = clamp(z, 0.1, 4);
    var r = this.svg.getBoundingClientRect();
    if (cx === undefined) { cx = r.width / 2; cy = r.height / 2; }
    var wx = (cx - this.px) / this.zoom, wy = (cy - this.py) / this.zoom;
    this.zoom = z; this.px = cx - wx * z; this.py = cy - wy * z;
    this.updateBg(); this.refreshBars(); this.draw();
  };
  P.fit = function (onlySel) {
    var els = onlySel && this.sel.length ? this.selEls() : this.board.els;
    var u = union(els); var r = this.svg.getBoundingClientRect();
    if (!u) { this.zoom = 1; this.px = 0; this.py = 0; }
    else { var z = clamp(Math.min((r.width - 80) / Math.max(u.w, 1), (r.height - 160) / Math.max(u.h, 1)), 0.1, 2); this.zoom = z; this.px = (r.width - u.w * z) / 2 - u.x * z; this.py = (r.height - u.h * z) / 2 - u.y * z + 20; }
    this.updateBg(); this.refreshBars(); this.draw();
  };

  /* ----- drawing the scene ----- */
  P.draw = function () {
    var self = this;
    if (this.raf) return;
    this.raf = requestAnimationFrame(function () { self.raf = 0; self.paint(); });
  };
  P.sceneSvg = function (els, links, editingId, overlay) {
    var T = this.T, defs = {}, body = '', byId = {};
    els.forEach(function (e) { byId[e.id] = e; });
    els.forEach(function (e) { body += renderEl(e, T, editingId, defs); });
    var self = this;
    (links || []).forEach(function (l, i) {
      var a = byId[l[0]], b = byId[l[1]]; if (!a || !b) return;
      var g = linkGeom(a, b, l[2]), on = overlay && self.selLink === i, tl = linkTail(g), col = on ? ACCENT : T.ink, w = on ? 3 : 1.8;
      body += '<path d="' + linkPath(g) + '" fill="none" stroke="' + col + '" stroke-width="' + w + '" stroke-linecap="round"/><path d="' + arrowHead(tl[0], tl[1], g[2], g[3], 13) + '" fill="none" stroke="' + col + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"/>';
    });
    var d = '<defs><filter id="cvShadow" x="-10%" y="-10%" width="130%" height="130%"><feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="#000" flood-opacity="0.12"/></filter>' + Object.keys(defs).map(function (k) { return defs[k]; }).join('') + '</defs>';
    return { defs: d, body: body };
  };
  P.paint = function () {
    if (!this.board) return;
    var z = this.zoom, sc = this.sceneSvg(this.board.els, this.board.links, this.editing && this.editing.id, true), ov = '';
    var sels = this.selEls();
    var inGroup = {}, gdone = {};
    sels.forEach(function (e) { if (e.g) { var all = this.board.els.filter(function (x) { return x.g === e.g; }); if (all.every(function (x) { return this.sel.indexOf(x.id) >= 0; }, this)) { inGroup[e.id] = 1; if (!gdone[e.g]) { gdone[e.g] = 1; var gb = union(all); ov += '<rect x="' + f(gb.x - 7) + '" y="' + f(gb.y - 7) + '" width="' + f(gb.w + 14) + '" height="' + f(gb.h + 14) + '" rx="' + f(4 / z) + '" fill="none" stroke="' + ACCENT + '" stroke-width="' + f(1.4 / z) + '" stroke-dasharray="' + f(7 / z) + ' ' + f(4 / z) + '"/>'; } } } }, this);
    sels.forEach(function (e) { if (inGroup[e.id]) return; var b = bb(e); ov += '<rect x="' + f(b.x - 4) + '" y="' + f(b.y - 4) + '" width="' + f(b.w + 8) + '" height="' + f(b.h + 8) + '" fill="none" stroke="' + ACCENT + '" stroke-width="' + f(1 / z) + '" stroke-dasharray="' + f(4 / z) + ' ' + f(3 / z) + '"/>'; });
    var hs = this.handles();
    hs.forEach(function (hd) { ov += hd.round ? '<circle cx="' + f(hd.x) + '" cy="' + f(hd.y) + '" r="' + f(5 / z) + '" fill="' + (hd.bend ? ACCENT : '#fff') + '" stroke="' + ACCENT + '" stroke-width="' + f(1.5 / z) + '"/>' : '<rect x="' + f(hd.x - 4 / z) + '" y="' + f(hd.y - 4 / z) + '" width="' + f(8 / z) + '" height="' + f(8 / z) + '" rx="' + f(1.5 / z) + '" fill="#fff" stroke="' + ACCENT + '" stroke-width="' + f(1.5 / z) + '"/>'; });
    var d = this.drag;
    if (d && d.kind === 'marquee' && d.moved) { ov += '<rect x="' + f(Math.min(d.x0, d.x1)) + '" y="' + f(Math.min(d.y0, d.y1)) + '" width="' + f(Math.abs(d.x1 - d.x0)) + '" height="' + f(Math.abs(d.y1 - d.y0)) + '" fill="' + ACCENT + '" fill-opacity="0.08" stroke="' + ACCENT + '" stroke-width="' + f(1 / z) + '"/>'; }
    this.svg.innerHTML = sc.defs + '<g transform="translate(' + f(this.px) + ' ' + f(this.py) + ') scale(' + z + ')">' + sc.body + ov + '</g>';
    var cur = this.space || this.tool === 'hand' ? (d && d.kind === 'pan' ? 'grabbing' : 'grab') : this.tool === 'select' ? 'default' : this.tool === 'eraser' ? 'cell' : 'crosshair';
    this.svg.style.cursor = cur;
    this.updateOverlays();
  };
  P.handles = function () {
    if (this.selLink >= 0 && !this.editing && this.board) {
      var lk = this.board.links[this.selLink], byId = {}; this.board.els.forEach(function (e) { byId[e.id] = e; });
      if (lk && byId[lk[0]] && byId[lk[1]]) { var m = linkMid(linkGeom(byId[lk[0]], byId[lk[1]], lk[2])); return [{ id: 'lcp', x: m[0], y: m[1], round: true, bend: true }]; }
    }
    var els = this.selEls(); if (!els.length || (this.drag && this.drag.kind === 'move') || this.editing) return [];
    if (els.length === 1 && (els[0].type === 'line' || els[0].type === 'arrow') && els[0].pts.length >= 2) {
      var e = els[0], p0 = e.pts[0], p1 = e.pts[e.pts.length - 1], mid = e.cp ? qpt([0, 0], e.cp, p1, 0.5) : [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
      return [{ id: 'p0', x: e.x + p0[0], y: e.y + p0[1], round: true }, { id: 'p1', x: e.x + p1[0], y: e.y + p1[1], round: true }, { id: 'cp', x: e.x + mid[0], y: e.y + mid[1], round: true, bend: true }];
    }
    if (els.length === 1 && els[0].type === 'pen') return [];
    var u = union(els), m = 4 / this.zoom * 2; u = { x: u.x - m / 2, y: u.y - m / 2, w: u.w + m, h: u.h + m };
    var xs = [u.x, u.x + u.w / 2, u.x + u.w], ys = [u.y, u.y + u.h / 2, u.y + u.h], out = [];
    [['nw', 0, 0], ['n', 1, 0], ['ne', 2, 0], ['e', 2, 1], ['se', 2, 2], ['s', 1, 2], ['sw', 0, 2], ['w', 0, 1]].forEach(function (h) { out.push({ id: h[0], x: xs[h[1]], y: ys[h[2]] }); });
    return out;
  };

  /* ----- creating and editing elements ----- */
  P.newEl = function (type, x, y, w, h) {
    var d = this.defaults, e = { id: uid(), type: type, x: x, y: y, w: w, h: h, text: '', color: d.color, stroke: d.stroke, fillStyle: d.fillStyle, sw: d.sw, dash: d.dash, op: d.op, rough: d.rough, seed: 1 + Math.floor(Math.random() * 2e9), ff: d.ff, fs: d.fs };
    if (type === 'sticky') { e.color = d.color === 'none' || d.color === 'plain' ? 'yellow' : d.color; e.fillStyle = 'solid'; e.rough = 0; e.fs = 18; e.stroke = ''; }
    if (type === 'text') { e.rough = 0; }
    if (type === 'code') { e.rough = 0; e.color = 'none'; e.stroke = ''; e.lang = d.lang || 'auto'; e.cfs = d.cfs || 13; e.cth = d.cth || ''; e.fillStyle = 'solid'; }
    if (isLinear(e)) { e.pts = [[0, 0], [w, h]]; e.color = 'none'; }
    return e;
  };
  P.add = function (e) { this.board.els.push(e); return e; };
  P.select = function (ids) { this.sel = ids; this.selLink = -1; this.renderPanel(); this.draw(); };
  P.setTool = function (t) {
    if (this.editing) this.commitEdit();
    this.tool = t; if (t !== 'select') { this.sel = []; this.selLink = -1; }
    this.refreshBars(); this.renderPanel(); this.draw();
  };
  P.afterCreate = function (e) {
    if (!this.locked) this.tool = 'select';
    this.sel = [e.id]; this.selLink = -1; this.refreshBars(); this.renderPanel();
  };
  P.fitText = function (e) {
    if (e.type !== 'text') return;
    var L = layoutText(e, styleOf(e, this.T)); e.w = L.w; e.h = L.h;
  };
  /* ----- code block popup: read the whole block, or edit it ----- */
  P.closeCode = function () { if (this.codeEl) { this.codeEl.remove(); this.codeEl = null; } this.root.focus({ preventScroll: true }); };
  P.codeVars = function (wrap, e) { var C = codeTheme(this.T, e); ['bg', 'bar', 'fg', 'k', 's', 'c', 'n', 'f', 't', 'line', 'dim'].forEach(function (k) { wrap.style.setProperty('--code-' + k, C[k]); }); };
  P.openCode = function (e, mode) {
    var self = this;
    if (this.codeEl) this.codeEl.remove();
    var wrap = document.createElement('div');
    wrap.className = 'cv-modal-wrap'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-label', 'Code block');
    this.codeEl = wrap; this.root.appendChild(wrap);
    function render(m) {
      var lang = e.lang || 'auto', h = '<div class="cv-modal"><div class="cv-modal-head"><strong>Code block</strong>';
      if (m === 'edit') h += '<select class="cv-sel" data-m="lang" aria-label="Language">' + LANGS.map(function (l) { return '<option value="' + l[0] + '"' + (l[0] === lang ? ' selected' : '') + '>' + l[1] + '</option>'; }).join('') + '</select>';
      else h += '<span class="cv-lang">' + esc(lang === 'auto' ? 'Auto' : langLabel(lang)) + '</span>';
      h += '<select class="cv-sel" data-m="theme" aria-label="Colour theme">' + CODE_THEME_ORDER.map(function (k) { return '<option value="' + (k === 'auto' ? '' : k) + '"' + ((e.cth || '') === (k === 'auto' ? '' : k) ? ' selected' : '') + '>' + codeThemeName(k) + '</option>'; }).join('') + '</select>';
      h += '<span class="cv-grow"></span>';
      if (m === 'edit') h += '<button class="cv-op" data-m="cancel">Cancel</button><button class="cv-op on" data-m="save" title="Ctrl or Cmd + Enter">Save</button>';
      else h += '<button class="cv-op" data-m="copy">Copy</button><button class="cv-op" data-m="edit">Edit</button><button class="cv-op on" data-m="close">Close</button>';
      h += '</div><div class="cv-modal-body">';
      h += m === 'edit' ? '<textarea class="cv-code-ta" spellcheck="false" wrap="off" aria-label="Code" placeholder="Paste or type your code here"></textarea>' : '<pre class="cv-code-view" tabindex="0" aria-label="Code, full text"><code>' + (e.text ? codeHtml(e.text, lang) : '<span class="tk-c">Nothing here yet. Choose Edit to add code.</span>') + '</code></pre>';
      wrap.innerHTML = h + '</div></div>';
      self.codeVars(wrap, e);
      var ta = wrap.querySelector('textarea');
      if (ta) { ta.value = e.text || ''; setTimeout(function () { ta.focus(); }, 0); }
      else { var pre = wrap.querySelector('pre'); if (pre) setTimeout(function () { pre.focus(); }, 0); }
    }
    function save() { var ta = wrap.querySelector('textarea'), sel = wrap.querySelector('select'); if (!ta) return; self.snap(); e.text = ta.value; e.lang = sel ? sel.value : e.lang; self.pendingNew = null; self.closeCode(); self.changed(); }
    wrap.addEventListener('change', function (ev) {
      var t = ev.target;
      if (t.getAttribute && t.getAttribute('data-m') === 'theme') { self.snap(); e.cth = t.value; self.defaults.cth = t.value; self.codeVars(wrap, e); self.changed(); }
    });
    wrap.addEventListener('click', function (ev) {
      if (ev.target === wrap) { if (!wrap.querySelector('textarea')) self.closeCode(); return; }
      var b = ev.target.closest('[data-m]'); if (!b) return; var a = b.getAttribute('data-m');
      if (a === 'close' || a === 'cancel') self.closeCode();
      else if (a === 'edit') render('edit');
      else if (a === 'save') save();
      else if (a === 'copy') { try { navigator.clipboard.writeText(e.text || '').then(function () { self.toast('Code copied'); }, function () { self.toast('Copy was blocked. Select the text and copy it yourself.'); }); } catch (x) { self.toast('Copy was blocked. Select the text and copy it yourself.'); } }
    });
    wrap.addEventListener('keydown', function (ev) {
      ev.stopPropagation();
      var ta = wrap.querySelector('textarea');
      if (ev.key === 'Escape') { ev.preventDefault(); self.closeCode(); return; }
      if (ta && (ev.metaKey || ev.ctrlKey) && ev.key === 'Enter') { ev.preventDefault(); save(); return; }
      if (ta && ev.key === 'Tab') { ev.preventDefault(); var a = ta.selectionStart, b = ta.selectionEnd; ta.value = ta.value.slice(0, a) + '  ' + ta.value.slice(b); ta.selectionStart = ta.selectionEnd = a + 2; }
    });
    ['pointerdown', 'wheel'].forEach(function (t) { wrap.addEventListener(t, function (ev) { ev.stopPropagation(); }); });
    render(mode);
  };

  P.startEdit = function (e) {
    if (isLinear(e)) return;
    if (e.type === 'code') { this.openCode(e, 'edit'); return; }
    if (this.editing) this.commitEdit();
    var s = styleOf(e, this.T), b = bb(e), sc = this.screen(b.x, b.y), z = this.zoom, self = this;
    var ta = document.createElement('textarea'); ta.className = 'cv-edit'; ta.value = e.text || ''; ta.setAttribute('aria-label', 'Edit text');
    var isShape = e.type !== 'text';
    var center = isShape && e.type !== 'sticky';
    ta.style.font = (s.fsz * z) + 'px ' + s.font; ta.style.color = s.tc; ta.style.lineHeight = '1.25'; ta.style.textAlign = center ? 'center' : 'left';
    ta.style.left = sc.x + 'px'; ta.style.top = sc.y + 'px';
    ta.style.width = Math.max(isShape ? b.w * z : 120, 40) + 'px'; ta.style.height = (isShape ? b.h * z : s.fsz * 1.25 * z + 4) + 'px';
    ta.style.padding = (e.type === 'sticky' ? 12 * z : isShape ? 0 : 2 * z) + 'px';
    this.editing = { id: e.id, el: ta, isNew: !!(this.pendingNew === e.id), before: this.cur() };
    this.root.appendChild(ta);
    function sizeIt() {
      var el = e;
      if (el.type === 'text') {
        el.text = ta.value; self.fitText(el);
        ta.style.width = Math.max(el.w * z, 60) + 'px'; ta.style.height = Math.max(el.h * z, 24) + 'px';
      } else if (center) {
        var lines = ta.value.split('\n').length, lh = s.fsz * 1.25 * z;
        ta.style.paddingTop = Math.max(0, (b.h * z - lines * lh) / 2) + 'px';
      }
    }
    sizeIt();
    ta.addEventListener('input', sizeIt);
    ta.addEventListener('keydown', function (ev) { ev.stopPropagation(); if (ev.key === 'Escape') { self.commitEdit(); } else if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) { self.commitEdit(); } });
    ta.addEventListener('blur', function () { self.commitEdit(); });
    ta.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
    setTimeout(function () { ta.focus(); ta.select(); }, 0);
    this.draw();
  };
  P.commitEdit = function () {
    var ed = this.editing; if (!ed) return;
    this.editing = null;
    var e = this.board.els.filter(function (x) { return x.id === ed.id; })[0], val = ed.el.value;
    if (ed.el.parentNode) { ed.el.removeEventListener('blur', null); ed.el.remove(); }
    if (!e) { this.draw(); return; }
    var before = ed.before;
    var changed = (e.text || '') !== val;
    if (e.type === 'text' && !val.trim()) {
      this.board.els = this.board.els.filter(function (x) { return x.id !== e.id; }); this.sel = [];
      if (ed.isNew) { this.pendingNew = null; var hh = this.hist(); if (hh.past.length) hh.past.pop(); this.refreshBars(); this.renderPanel(); this.draw(); if (this.opts.onChange) this.opts.onChange(); return; }
      var h0 = this.hist(); h0.past.push(before); h0.future = [];
    } else if (changed || ed.isNew) {
      var h = this.hist(); if (!(ed.isNew && e.type === 'text')) h.past.push(ed.isNew ? this.cur() : before); if (h.past.length > 100) h.past.shift(); h.future = [];
      e.text = val; this.fitText(e);
    }
    this.pendingNew = null;
    this.changed();
  };

  /* ----- actions on the selection ----- */
  P.deleteSel = function () {
    if (this.selLink >= 0) { this.snap(); this.board.links.splice(this.selLink, 1); this.selLink = -1; this.changed(); return; }
    var els = this.selEls(); if (!els.length) return;
    this.snap(); var ids = this.sel.slice();
    this.board.els = this.board.els.filter(function (e) { return ids.indexOf(e.id) < 0; });
    this.board.links = this.board.links.filter(function (l) { return ids.indexOf(l[0]) < 0 && ids.indexOf(l[1]) < 0; });
    this.sel = []; this.changed();
  };
  P.cloneEls = function (els, dx, dy) {
    var map = {}, gmap = {}, out = els.map(function (e) { var c = JSON.parse(JSON.stringify(e)); c.id = uid(); c.seed = 1 + Math.floor(Math.random() * 2e9); c.x += dx; c.y += dy; map[e.id] = c.id; if (c.g) { if (!gmap[c.g]) gmap[c.g] = 'g' + uid(); c.g = gmap[c.g]; } return c; });
    var links = this.board.links.filter(function (l) { return map[l[0]] && map[l[1]]; }).map(function (l) { return [map[l[0]], map[l[1]]].concat(l.slice(2)); });
    return { els: out, links: links };
  };
  P.dupSel = function (dx, dy) {
    var els = this.selEls(); if (!els.length) return null;
    var c = this.cloneEls(els, dx === undefined ? 20 : dx, dy === undefined ? 20 : dy);
    var self = this; c.els.forEach(function (e) { self.board.els.push(e); }); c.links.forEach(function (l) { self.board.links.push(l); });
    this.sel = c.els.map(function (e) { return e.id; }); return c;
  };
  P.copy = function () {
    var els = this.selEls(); if (!els.length) return false; this.clip = this.cloneEls(els, 0, 0); this.pasteN = 0;
    var self = this, mark = 'dayplait-canvas:' + uid(); this.clipMark = null;
    try { navigator.clipboard.writeText(mark).then(function () { self.clipMark = mark; }, function () {}); } catch (e) {}
    return true;
  };
  P.pasteText = function (t) {
    this.snap(); var r = this.svg.getBoundingClientRect(), te = this.newEl('text', (r.width / 2 - this.px) / this.zoom - 60, (r.height / 2 - this.py) / this.zoom - 12, 40, 24);
    te.text = t; this.fitText(te); this.add(te); this.sel = [te.id]; this.selLink = -1; this.tool = 'select'; this.changed();
  };
  P.paste = function () {
    if (!this.clip) return; this.snap(); this.pasteN = (this.pasteN || 0) + 1; var o = 20 * this.pasteN;
    var c = this.cloneEls(this.clip.els, o, o), self = this, map = {};
    this.clip.els.forEach(function (e, i) { map[e.id] = c.els[i].id; });
    var links = this.clip.links.map(function (l) { return [map[l[0]], map[l[1]]].concat(l.slice(2)); });
    c.els.forEach(function (e) { self.board.els.push(e); }); links.forEach(function (l) { self.board.links.push(l); });
    this.sel = c.els.map(function (e) { return e.id; }); this.tool = 'select'; this.changed();
  };
  /* ----- groups: elements that share e.g move, resize and copy as one ----- */
  P.groupIds = function (ids) {
    var gs = {}, els = this.board.els;
    els.forEach(function (e) { if (e.g && ids.indexOf(e.id) >= 0) gs[e.g] = 1; });
    if (!Object.keys(gs).length) return ids;
    var out = ids.slice(); els.forEach(function (e) { if (e.g && gs[e.g] && out.indexOf(e.id) < 0) out.push(e.id); });
    return out;
  };
  P.group = function () {
    var els = this.selEls(); if (els.length < 2) { this.toast('Select two or more elements to group them.'); return; }
    if (els.every(function (e) { return e.g && e.g === els[0].g; })) { this.toast('These elements are already grouped.'); return; }
    this.snap(); var g = 'g' + uid(); els.forEach(function (e) { e.g = g; });
    this.changed(); this.toast('Grouped ' + els.length + ' elements. Ctrl+Shift+G ungroups.');
  };
  P.ungroup = function () {
    var els = this.selEls().filter(function (e) { return e.g; }); if (!els.length) { this.toast('Nothing selected is grouped.'); return; }
    this.snap(); els.forEach(function (e) { delete e.g; });
    this.changed(); this.toast('Ungrouped');
  };
  P.layer = function (mode) {
    var els = this.selEls(); if (!els.length) return; this.snap();
    var arr = this.board.els, ids = this.sel;
    if (mode === 'front') { arr = arr.filter(function (e) { return ids.indexOf(e.id) < 0; }).concat(els); }
    else if (mode === 'back') { arr = els.concat(arr.filter(function (e) { return ids.indexOf(e.id) < 0; })); }
    else if (mode === 'forward') { for (var i = arr.length - 2; i >= 0; i--) if (ids.indexOf(arr[i].id) >= 0 && ids.indexOf(arr[i + 1].id) < 0) { var t = arr[i]; arr[i] = arr[i + 1]; arr[i + 1] = t; } }
    else { for (var j = 1; j < arr.length; j++) if (ids.indexOf(arr[j].id) >= 0 && ids.indexOf(arr[j - 1].id) < 0) { var t2 = arr[j]; arr[j] = arr[j - 1]; arr[j - 1] = t2; } }
    this.board.els = arr; this.changed();
  };
  P.align = function (how) {
    var els = this.selEls(); if (els.length < 2) return; this.snap(); var u = union(els);
    els.forEach(function (e) {
      var b = bb(e), dx = 0, dy = 0;
      if (how === 'l') dx = u.x - b.x; if (how === 'r') dx = u.x + u.w - (b.x + b.w); if (how === 'c') dx = u.x + u.w / 2 - (b.x + b.w / 2);
      if (how === 't') dy = u.y - b.y; if (how === 'b') dy = u.y + u.h - (b.y + b.h); if (how === 'm') dy = u.y + u.h / 2 - (b.y + b.h / 2);
      e.x += dx; e.y += dy;
    });
    this.changed();
  };
  P.style = function (prop, val) {
    var els = this.selEls();
    if (prop === 'fs' || prop === 'ff') { this.defaults[prop] = val; }
    this.defaults[prop] = val;
    if (els.length) {
      this.snap(); var self = this;
      els.forEach(function (e) { e[prop] = val; if (prop === 'color' && val !== 'none' && !e.fillStyle) e.fillStyle = 'solid'; if (prop === 'fs' || prop === 'ff') self.fitText(e); });
      this.changed();
    } else this.renderPanel();
  };

  /* ----- pointer interaction ----- */
  P.topHit = function (p, tol) {
    var els = this.board.els;
    for (var i = els.length - 1; i >= 0; i--) if (hitTest(els[i], p.x, p.y, tol, this.T)) return els[i];
    return null;
  };
  P.linkHit = function (p, tol) {
    var byId = {}; this.board.els.forEach(function (e) { byId[e.id] = e; });
    for (var i = 0; i < this.board.links.length; i++) {
      var l = this.board.links[i], a = byId[l[0]], b = byId[l[1]]; if (!a || !b) continue;
      var g = linkGeom(a, b, l[2]);
      if (g.length > 4) { var prev = [g[0], g[1]]; for (var k = 1; k <= 24; k++) { var cur = qpt([g[0], g[1]], [g[4], g[5]], [g[2], g[3]], k / 24); if (distSeg(p.x, p.y, prev[0], prev[1], cur[0], cur[1]) <= tol + 3) return i; prev = cur; } }
      else if (distSeg(p.x, p.y, g[0], g[1], g[2], g[3]) <= tol + 3) return i;
    }
    return -1;
  };
  P.handleAt = function (p) {
    var hs = this.handles(), r = 9 / this.zoom;
    for (var i = 0; i < hs.length; i++) if (Math.abs(p.x - hs[i].x) <= r && Math.abs(p.y - hs[i].y) <= r) return hs[i];
    return null;
  };
  P.onDown = function (ev) {
    if (ev.button === 2) return;
    var self = this;
    if (this.editing) this.commitEdit();
    this.root.focus({ preventScroll: true });
    var p = this.world(ev), tool = this.tool, tol = 4 / this.zoom;
    try { this.svg.setPointerCapture(ev.pointerId); } catch (e) {}
    this.closeMenus();
    var now = Date.now(), ld = this.lastDown;
    this.lastDown = { t: now, x: ev.clientX, y: ev.clientY };
    if (ev.button === 0 && tool === 'select' && ld && now - ld.t < 350 && Math.hypot(ev.clientX - ld.x, ev.clientY - ld.y) < 6) { this.lastDown = null; this.onDbl(ev); return; }
    if (ev.button === 1 || this.space || tool === 'hand') { this.drag = { kind: 'pan', sx: ev.clientX, sy: ev.clientY, ox: this.px, oy: this.py }; this.draw(); return; }
    if (tool === 'select') {
      var hd = this.handleAt(p);
      if (hd) {
        var els = this.selEls();
        if (hd.id === 'cp') { this.snap(); this.drag = { kind: 'bend', el: els[0], moved: true }; return; }
        if (hd.id === 'lcp') { this.snap(); this.drag = { kind: 'lbend', idx: this.selLink, moved: true }; return; }
        if (hd.round) { this.snap(); this.drag = { kind: 'ep', which: hd.id, el: els[0], moved: true }; return; }
        this.snap();
        this.drag = { kind: 'resize', h: hd.id, box: union(els), orig: els.map(function (e) { return { el: e, x: e.x, y: e.y, w: e.w, h: e.h, pts: e.pts ? JSON.parse(JSON.stringify(e.pts)) : null, cp: e.cp ? e.cp.slice() : null }; }), moved: true };
        return;
      }
      var hit = this.topHit(p, tol);
      if (hit && !ev.shiftKey && codeMoreHit(hit, p.x, p.y)) { this.sel = [hit.id]; this.renderPanel(); this.draw(); this.openCode(hit, 'view'); return; }
      if (hit) {
        if (ev.shiftKey) {
          var members = (ev.metaKey || ev.ctrlKey) ? [hit.id] : this.groupIds([hit.id]), already = this.sel.indexOf(hit.id) >= 0;
          if (already) this.sel = this.sel.filter(function (x) { return members.indexOf(x) < 0; }); else members.forEach(function (x) { if (this.sel.indexOf(x) < 0) this.sel.push(x); }, this);
          this.selLink = -1; this.renderPanel(); this.draw(); return;
        }
        if (this.sel.indexOf(hit.id) < 0) { this.sel = (ev.metaKey || ev.ctrlKey) ? [hit.id] : this.groupIds([hit.id]); this.selLink = -1; this.renderPanel(); }
        var dup = ev.altKey; var els2 = this.selEls();
        this.drag = { kind: 'move', sx: p.x, sy: p.y, items: null, moved: false, dup: dup, hit: hit };
        this.draw(); return;
      }
      var li = this.linkHit(p, tol);
      if (li >= 0) { this.sel = []; this.selLink = li; this.renderPanel(); this.draw(); return; }
      if (!ev.shiftKey) { this.sel = []; this.selLink = -1; this.renderPanel(); }
      this.drag = { kind: 'marquee', x0: p.x, y0: p.y, x1: p.x, y1: p.y, moved: false, base: ev.shiftKey ? this.sel.slice() : [] };
      this.draw(); return;
    }
    if (tool === 'eraser') { this.snap(); this.drag = { kind: 'erase', moved: true, gone: {} }; this.eraseAt(p); return; }
    if (tool === 'text') {
      this.snap(); var te = this.newEl('text', this.sn(p.x), this.sn(p.y), 40, 24); te.text = ''; this.add(te);
      this.pendingNew = te.id; this.afterCreateText(te); return;
    }
    if (tool === 'pen') {
      this.snap(); var pe = this.newEl('pen', p.x, p.y, 0, 0); pe.pts = [[0, 0]]; pe.sw = this.defaults.sw; pe.rough = 0; this.add(pe);
      this.drag = { kind: 'pen', el: pe, moved: true }; this.draw(); return;
    }
    // shape / line / arrow: created while dragging
    this.drag = { kind: 'create', tool: tool, x0: this.sn(p.x), y0: this.sn(p.y), el: null, moved: false, snapped: false };
  };
  P.afterCreateText = function (te) {
    this.tool = this.locked ? 'text' : 'select'; this.sel = [te.id]; this.refreshBars(); this.renderPanel(); this.draw();
    this.startEdit(te);
  };
  P.eraseAt = function (p) {
    var d = this.drag, tol = 6 / this.zoom, els = this.board.els, self = this;
    for (var i = els.length - 1; i >= 0; i--) if (!d.gone[els[i].id] && hitTest(els[i], p.x, p.y, tol, this.T)) { d.gone[els[i].id] = 1; }
    this.board.els = els.filter(function (e) { return !d.gone[e.id]; });
    this.board.links = this.board.links.filter(function (l) { return !d.gone[l[0]] && !d.gone[l[1]]; });
    this.draw();
  };
  P.onMove = function (ev) {
    var d = this.drag; if (!d) return;
    var p = this.world(ev);
    if (d.kind === 'pan') { this.px = d.ox + ev.clientX - d.sx; this.py = d.oy + ev.clientY - d.sy; this.updateBg(); this.draw(); return; }
    if (d.kind === 'erase') { this.eraseAt(p); return; }
    if (d.kind === 'marquee') {
      d.x1 = p.x; d.y1 = p.y; if (Math.abs(p.x - d.x0) + Math.abs(p.y - d.y0) > 3 / this.zoom) d.moved = true;
      if (d.moved) {
        var x0 = Math.min(d.x0, d.x1), x1 = Math.max(d.x0, d.x1), y0 = Math.min(d.y0, d.y1), y1 = Math.max(d.y0, d.y1);
        var ids = d.base.slice();
        this.board.els.forEach(function (e) { var b = bb(e); if (b.x >= x0 && b.y >= y0 && b.x + b.w <= x1 && b.y + b.h <= y1 && ids.indexOf(e.id) < 0) ids.push(e.id); });
        this.sel = this.groupIds(ids);
      }
      this.draw(); return;
    }
    if (d.kind === 'move') {
      var dx = p.x - d.sx, dy = p.y - d.sy;
      if (!d.moved) {
        if (Math.abs(dx) + Math.abs(dy) < 3 / this.zoom) return;
        d.moved = true; this.snap();
        if (d.dup) this.dupSel(0, 0);
        d.items = this.selEls().map(function (e) { return { el: e, ox: e.x, oy: e.y }; });
      }
      var self = this;
      d.items.forEach(function (it) { it.el.x = self.sn(it.ox + dx); it.el.y = self.sn(it.oy + dy); });
      this.draw(); return;
    }
    if (d.kind === 'resize') {
      var b = d.box, h = d.h, nx = b.x, ny = b.y, nr = b.x + b.w, nb = b.y + b.h;
      var px = this.sn(p.x), py = this.sn(p.y);
      if (h.indexOf('w') >= 0) nx = Math.min(px, nr - 8); if (h.indexOf('e') >= 0) nr = Math.max(px, nx + 8);
      if (h.indexOf('n') >= 0) ny = Math.min(py, nb - 8); if (h.indexOf('s') >= 0) nb = Math.max(py, ny + 8);
      var sx = (nr - nx) / Math.max(b.w, 1), sy = (nb - ny) / Math.max(b.h, 1);
      if (ev.shiftKey && h.length === 2) { var s = Math.max(sx, sy); sx = sy = s; if (h.indexOf('w') >= 0) nx = nr - b.w * s; if (h.indexOf('n') >= 0) ny = nb - b.h * s; }
      var self2 = this;
      d.orig.forEach(function (o) {
        var e = o.el;
        if (o.pts) { var ob = { x: o.x, y: o.y }; e.pts = o.pts.map(function (q) { return [q[0] * sx, q[1] * sy]; }); if (o.cp) e.cp = [o.cp[0] * sx, o.cp[1] * sy]; e.x = nx + (o.x - b.x) * sx; e.y = ny + (o.y - b.y) * sy; }
        else { e.x = nx + (o.x - b.x) * sx; e.y = ny + (o.y - b.y) * sy; e.w = Math.max(e.type === 'code' ? 200 : 8, o.w * sx); e.h = Math.max(e.type === 'code' ? 110 : 8, o.h * sy); if (e.type === 'text') { self2.fitText(e); } }
      });
      this.draw(); return;
    }
    if (d.kind === 'bend') {
      var be = d.el, P0 = [be.x + be.pts[0][0], be.y + be.pts[0][1]], last0 = be.pts[be.pts.length - 1], P2 = [be.x + last0[0], be.y + last0[1]];
      var sm = [(P0[0] + P2[0]) / 2, (P0[1] + P2[1]) / 2];
      if (Math.hypot(p.x - sm[0], p.y - sm[1]) < 6 / this.zoom) delete be.cp;
      else be.cp = [2 * p.x - 0.5 * (P0[0] + P2[0]) - be.x, 2 * p.y - 0.5 * (P0[1] + P2[1]) - be.y];
      this.draw(); return;
    }
    if (d.kind === 'lbend') {
      var lk = this.board.links[d.idx], byId2 = {}; this.board.els.forEach(function (x) { byId2[x.id] = x; });
      var A = lk && byId2[lk[0]], B = lk && byId2[lk[1]]; if (!A || !B) return;
      var ba = bb(A), bb2 = bb(B), s0 = [(ba.x + ba.w / 2 + bb2.x + bb2.w / 2) / 2, (ba.y + ba.h / 2 + bb2.y + bb2.h / 2) / 2], v = [p.x - s0[0], p.y - s0[1]];
      if (Math.hypot(v[0], v[1]) < 6 / this.zoom) lk.length = 2; else lk[2] = v;
      this.draw(); return;
    }
    if (d.kind === 'ep') {
      var e = d.el, px2 = this.sn(p.x), py2 = this.sn(p.y), last = e.pts.length - 1;
      if (ev.shiftKey) { var ox = d.which === 'p1' ? e.x + e.pts[0][0] : e.x + e.pts[last][0], oy = d.which === 'p1' ? e.y + e.pts[0][1] : e.y + e.pts[last][1]; var q = this.angleSnap(ox, oy, px2, py2); px2 = q[0]; py2 = q[1]; }
      if (d.which === 'p1') e.pts[last] = [px2 - e.x, py2 - e.y];
      else { var ddx = px2 - e.x, ddy = py2 - e.y; if (e.cp) e.cp = [e.cp[0] - ddx, e.cp[1] - ddy]; e.x = px2; e.y = py2; for (var i = 1; i <= last; i++) e.pts[i] = [e.pts[i][0] - ddx, e.pts[i][1] - ddy]; e.pts[0] = [0, 0]; }
      this.draw(); return;
    }
    if (d.kind === 'pen') {
      var e2 = d.el, lp = e2.pts[e2.pts.length - 1], rx = p.x - e2.x, ry = p.y - e2.y;
      if (Math.hypot(rx - lp[0], ry - lp[1]) >= 2 / this.zoom) { e2.pts.push([rx, ry]); this.draw(); }
      return;
    }
    if (d.kind === 'create') {
      var x1 = this.sn(p.x), y1 = this.sn(p.y);
      if (!d.moved && Math.abs(p.x - d.x0) + Math.abs(p.y - d.y0) < 4 / this.zoom) return;
      var t = d.tool, linear = t === 'line' || t === 'arrow';
      if (ev.shiftKey) {
        if (linear) { var q2 = this.angleSnap(d.x0, d.y0, x1, y1); x1 = q2[0]; y1 = q2[1]; }
        else { var m = Math.max(Math.abs(x1 - d.x0), Math.abs(y1 - d.y0)); x1 = d.x0 + (x1 >= d.x0 ? m : -m); y1 = d.y0 + (y1 >= d.y0 ? m : -m); }
      }
      if (!d.el) { d.el = this.newEl(t, d.x0, d.y0, 0, 0); if (!d.snapped) { this.snap(); d.snapped = true; } this.add(d.el); }
      d.moved = true;
      var e3 = d.el;
      if (linear) { e3.x = d.x0; e3.y = d.y0; e3.pts = [[0, 0], [x1 - d.x0, y1 - d.y0]]; e3.w = Math.abs(x1 - d.x0); e3.h = Math.abs(y1 - d.y0); d.endx = x1; d.endy = y1; }
      else { e3.x = Math.min(d.x0, x1); e3.y = Math.min(d.y0, y1); e3.w = Math.abs(x1 - d.x0); e3.h = Math.abs(y1 - d.y0); }
      this.draw();
    }
  };
  P.angleSnap = function (x0, y0, x1, y1) {
    var dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy), a = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * (Math.PI / 12);
    return [x0 + Math.cos(a) * len, y0 + Math.sin(a) * len];
  };
  P.onUp = function (ev) {
    var d = this.drag; if (!d) return;
    this.drag = null;
    try { this.svg.releasePointerCapture(ev.pointerId); } catch (e) {}
    var p = this.world(ev);
    if (d.kind === 'pan') { this.draw(); return; }
    if (d.kind === 'marquee') { this.renderPanel(); this.draw(); return; }
    if (d.kind === 'move') {
      if (d.moved) { this.changed(); }
      else if (ev.detail >= 2 || false) { /* handled by dblclick */ }
      this.draw(); return;
    }
    if (d.kind === 'erase') { if (!Object.keys(d.gone).length) this.hist().past.pop(); this.changed(); return; }
    if (d.kind === 'resize' || d.kind === 'ep' || d.kind === 'bend' || d.kind === 'lbend') { this.changed(); return; }
    if (d.kind === 'pen') {
      var e = d.el; if (e.pts.length < 2) e.pts.push([0.1, 0.1]);
      var u = bb(e); e.w = u.w; e.h = u.h;
      this.afterCreate(e); this.changed(); return;
    }
    if (d.kind === 'create') {
      var t = d.tool, linear = t === 'line' || t === 'arrow', e2 = d.el;
      if (!e2) {
        if (linear) { this.setTool('select'); return; }
        // single click: place a default-size shape
        var dw = t === 'code' ? 380 : t === 'sticky' ? 220 : t === 'diamond' ? 150 : 160, dh = t === 'code' ? 230 : t === 'sticky' ? 110 : t === 'diamond' ? 110 : 90;
        this.snap(); e2 = this.newEl(t, this.sn(d.x0 - dw / 2), this.sn(d.y0 - dh / 2), dw, dh); this.add(e2);
      } else if (linear) {
        if (e2.w < 4 && e2.h < 4) { this.board.els = this.board.els.filter(function (x) { return x !== e2; }); this.setTool('select'); return; }
        if (t === 'arrow') {
          // arrows that start and end on two different shapes become bound connectors
          var start = { x: d.x0, y: d.y0 }, endp = { x: d.endx, y: d.endy }, A = null, B = null, els = this.board.els;
          for (var i = els.length - 1; i >= 0; i--) { var c = els[i]; if (c === e2 || isLinear(c) || c.type === 'text') continue; if (!A && inside(c, start.x, start.y, 2)) A = c; if (!B && inside(c, endp.x, endp.y, 2)) B = c; }
          if (A && B && A !== B && !this.board.links.some(function (l) { return l[0] === A.id && l[1] === B.id; })) {
            this.board.els = els.filter(function (x) { return x !== e2; });
            this.board.links.push([A.id, B.id]); this.selLink = this.board.links.length - 1; this.sel = [];
            if (!this.locked) this.tool = 'select'; this.changed(); this.toast('Connected. The arrow follows the shapes when you move them.'); return;
          }
        }
      } else if (e2.w < 8 || e2.h < 8 || t === 'code') { e2.w = Math.max(e2.w, t === 'code' ? 240 : 120); e2.h = Math.max(e2.h, t === 'code' ? 140 : 70); }
      this.afterCreate(e2);
      if (t === 'sticky' || t === 'code') { this.pendingNew = e2.id; this.changed(); this.startEdit(e2); return; }
      this.changed(); return;
    }
  };
  P.onDbl = function (ev) {
    if (this.tool !== 'select') return;
    var p = this.world(ev), hit = this.topHit(p, 4 / this.zoom);
    if (hit && !isLinear(hit)) { this.sel = [hit.id]; this.renderPanel(); this.snapBeforeEdit = true; this.startEdit(hit); return; }
    if (!hit) {
      // double click on empty space: add text there
      this.snap(); var te = this.newEl('text', this.sn(p.x), this.sn(p.y), 40, 24); this.add(te); this.pendingNew = te.id; this.sel = [te.id]; this.renderPanel(); this.startEdit(te);
    }
  };
  P.onWheel = function (ev) {
    ev.preventDefault();
    var r = this.svg.getBoundingClientRect();
    if (ev.ctrlKey || ev.metaKey) { this.setZoom(this.zoom * Math.exp(-ev.deltaY * 0.01), ev.clientX - r.left, ev.clientY - r.top); }
    else { this.px -= ev.shiftKey && !ev.deltaX ? ev.deltaY : ev.deltaX; this.py -= ev.shiftKey && !ev.deltaX ? 0 : ev.deltaY; this.updateBg(); this.draw(); }
  };

  /* ----- keyboard ----- */
  P.typing = function (t) { return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); };
  P.onKey = function (ev) {
    if (!this.root.isConnected || this.typing(ev.target)) return;
    if (document.querySelector('.modal-overlay, .wd-ask, .wd-setup')) return;
    if ((ev.key === ' ' || ev.key === 'Enter') && ev.target && (ev.target.tagName === 'BUTTON' || ev.target.tagName === 'A')) return;
    var k = ev.key, mod = ev.metaKey || ev.ctrlKey, lk = k.length === 1 ? k.toLowerCase() : k;
    if (k === ' ' && !mod) { if (!this.space) { this.space = true; this.draw(); } ev.preventDefault(); return; }
    if (mod) {
      if (lk === 'o') { ev.preventDefault(); var fi1 = this.root.querySelector('.cv-file'); if (fi1) fi1.click(); return; }
      if (lk === 'e' && ev.shiftKey) { ev.preventDefault(); this.exportMenu(); return; }
      if (lk === 'z') { ev.preventDefault(); if (ev.shiftKey) this.redo(); else this.undo(); return; }
      if (lk === 'y') { ev.preventDefault(); this.redo(); return; }
      if (lk === 'a') { ev.preventDefault(); this.tool = 'select'; this.select(this.board.els.map(function (e) { return e.id; })); this.refreshBars(); return; }
      if (lk === 'c') { if (this.copy()) { ev.preventDefault(); this.toast('Copied'); } return; }
      if (lk === 'x') { if (this.copy()) { ev.preventDefault(); this.deleteSel(); } return; }
      /* the paste event follows at once and cancels this if the clipboard holds something newer */
      if (lk === 'v') { if (this.clip) { var pm = this; clearTimeout(this.pasteTimer); this.pasteTimer = setTimeout(function () { pm.paste(); }, 0); } return; }
      if (lk === 'g') { ev.preventDefault(); if (ev.shiftKey) this.ungroup(); else this.group(); return; }
      if (lk === 'd') { ev.preventDefault(); if (this.sel.length) { this.snap(); this.dupSel(); this.changed(); } return; }
      if (k === ']' || k === '[' || k === '}' || k === '{') { ev.preventDefault(); this.layer(k === ']' ? 'forward' : k === '[' ? 'backward' : k === '}' ? 'front' : 'back'); return; }
      if (k === '=' || k === '+') { ev.preventDefault(); this.setZoom(this.zoom * 1.2); return; }
      if (k === '-') { ev.preventDefault(); this.setZoom(this.zoom / 1.2); return; }
      if (k === '0') { ev.preventDefault(); this.setZoom(1); return; }
      if (k === "'") { ev.preventDefault(); this.grid = !this.grid; this.updateBg(); this.refreshBars(); return; }
      return;
    }
    if (k === 'Escape') { if (this.drag) { var dr = this.drag; this.drag = null; if (dr.moved && dr.kind !== 'pan' && dr.kind !== 'marquee') this.changed(); } if (this.tool !== 'select') this.setTool('select'); else { this.select([]); } this.closeMenus(); return; }
    if (k === 'Delete' || k === 'Backspace') { if (this.sel.length || this.selLink >= 0) { ev.preventDefault(); this.deleteSel(); } return; }
    if (k === 'Enter') { var one = this.selEls(); if (one.length === 1 && !isLinear(one[0])) { ev.preventDefault(); this.startEdit(one[0]); } return; }
    if (k.indexOf('Arrow') === 0 && this.sel.length) {
      ev.preventDefault(); var st = ev.shiftKey ? 20 : 2; var dx = k === 'ArrowLeft' ? -st : k === 'ArrowRight' ? st : 0, dy = k === 'ArrowUp' ? -st : k === 'ArrowDown' ? st : 0;
      if (!this.nudged) { this.snap(); this.nudged = true; var self = this; clearTimeout(this.nudgeT); }
      clearTimeout(this.nudgeT); var me = this; this.nudgeT = setTimeout(function () { me.nudged = false; }, 600);
      this.selEls().forEach(function (e) { if (ev.altKey && !isLinear(e)) { e.w = Math.max(8, e.w + dx); e.h = Math.max(8, e.h + dy); } else { e.x += dx; e.y += dy; } });
      this.changed(); return;
    }
    if (ev.shiftKey && (k === '!' || k === '1')) { ev.preventDefault(); this.fit(false); return; }
    if (ev.shiftKey && (k === '@' || k === '2')) { ev.preventDefault(); this.fit(true); return; }
    if (k === '?') { this.showHelp(); return; }
    if (lk === 'q') { this.locked = !this.locked; this.refreshBars(); return; }
    for (var i = 0; i < TOOLS.length; i++) if (TOOLS[i][2] === lk || String(TOOLS[i][3]) === k) { this.setTool(TOOLS[i][0]); return; }
  };
  P.onKeyUp = function (ev) { if (ev.key === ' ' && this.space) { this.space = false; this.draw(); } };

  /* ----- menus: export and help ----- */
  P.closeMenus = function () { this.menuView = null; this.resetArmed = false; var m = this.root.querySelectorAll('.cv-menu'); Array.prototype.forEach.call(m, function (n) { n.remove(); }); if (this.menuKind) { this.menuKind = ''; this.buildBars(); } };
  P.openMenu = function (kind, cls, html) {
    var was = this.menuKind === kind;
    var old = this.root.querySelectorAll('.cv-menu'); Array.prototype.forEach.call(old, function (n) { n.remove(); });
    this.menuKind = '';
    if (was) { this.buildBars(); return null; }
    var m = document.createElement('div'); m.className = 'cv-menu ' + cls; m.setAttribute('role', 'menu'); m.innerHTML = html;
    this.root.appendChild(m); this.menuKind = kind; this.buildBars(); this.fixBg(m); return m;
  };
  function mi(act, icon, label, key, extra) { return '<button class="cv-mi' + (extra && extra.on ? ' on' : '') + (extra && extra.danger ? ' danger' : '') + '" role="menuitem" data-act="' + act + '"' + (extra && extra.id !== undefined ? ' data-id="' + esc(extra.id) + '"' : '') + (extra && extra.v !== undefined ? ' data-v="' + esc(extra.v) + '"' : '') + '>' + (icon ? ic(icon, 17) : '') + '<span class="cv-grow">' + label + '</span>' + (key ? '<span class="cv-key">' + key + '</span>' : '') + '</button>'; }
  P.moveMenu = function () {
    var a = this.api || {}, v = this.menuView, self = this, h = '';
    var board = (a.boards || []).filter(function (b) { return b.id === v.id; })[0];
    if (!board) { this.menuView = null; return this.mainMenu(); }
    h += mi('menuback', 'back', 'Back') + '<h5>Move “' + esc(board.name || 'Untitled') + '” to</h5>';
    h += mi('moveto', 'file', 'No collection', '', { id: '', on: !board.collection });
    (a.collections || []).forEach(function (c) { h += mi('moveto', 'folder', esc(c.name), '', { id: c.id, on: board.collection === c.id }); });
    h += '<hr><div class="cv-field"><label for="cv-newcoll">New collection</label><input id="cv-newcoll" type="text" placeholder="Collection name"></div>' + mi('newcollmove', 'plus', 'Create and move here');
    this.openMenu('main', 'cv-main', h);
    var inp = this.root.querySelector('#cv-newcoll'); if (inp) inp.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') self.collAction('newcollmove', v.id); });
  };
  P.collMenu = function () {
    var a = this.api || {}, v = this.menuView, self = this, h = '';
    var c = v.id ? (a.collections || []).filter(function (x) { return x.id === v.id; })[0] : null;
    h += mi('menuback', 'back', 'Back') + '<h5>' + (c ? 'Rename collection' : 'New collection') + '</h5><div class="cv-field"><label for="cv-collname">Name</label><input id="cv-collname" type="text" value="' + esc(c ? c.name : '') + '" placeholder="Collection name"></div>';
    h += mi('savecoll', 'check', c ? 'Save name' : 'Create collection', '', { id: c ? c.id : '' });
    if (c) h += '<hr>' + mi('delcoll', 'trash', 'Delete collection (boards are kept)', '', { id: c.id, danger: true });
    this.openMenu('main', 'cv-main', h);
    var inp = this.root.querySelector('#cv-collname'); if (inp) { inp.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') self.collAction('savecoll', c ? c.id : ''); }); setTimeout(function () { inp.focus(); inp.select(); }, 0); }
  };
  P.ask = function (title, message, run) {
    var W = window.WD;
    if (!W || !W.confirm) { run(); return; }
    W.confirm({ title: title, message: message }).then(function (yes) { if (yes) run(); });
  };
  /* run a collection action against the page, then redraw the menu once the page has updated */
  P.collAction = function (act, id) {
    var a = this.api || {}, self = this, view = this.menuView, nm;
    if (act === 'moveto') { if (a.moveBoard) a.moveBoard(view.id, id); }
    else if (act === 'newcollmove') { var f = this.root.querySelector('#cv-newcoll'); nm = f ? f.value.trim() : ''; if (!nm) { this.toast('Type a name for the collection first.'); return; } if (a.createCollection && a.moveBoard) a.moveBoard(view.id, a.createCollection(nm)); }
    else if (act === 'savecoll') { var g = this.root.querySelector('#cv-collname'); nm = g ? g.value.trim() : ''; if (!nm) { this.toast('Type a name for the collection first.'); return; } if (id) { if (a.renameCollection) a.renameCollection(id, nm); } else if (a.createCollection) a.createCollection(nm); }
    else if (act === 'delcoll') { if (a.deleteCollection) a.deleteCollection(id); }
    this.menuView = null;
    setTimeout(function () { self.menuKind = ''; self.mainMenu(); }, 40);
  };
  P.mainMenu = function () {
    if (this.menuView && this.menuView.type === 'move') return this.moveMenu();
    if (this.menuView && this.menuView.type === 'coll') return this.collMenu();
    var a = this.api || {}, T = this.T, self = this, h = '';
    h += mi('open', 'open', 'Open file…', 'Ctrl+O') + mi('savefile', 'save', 'Save board to file…') + mi('exportmenu', 'image', 'Export image…', 'Shift+Ctrl+E') + mi('help', 'help', 'Help', '?') +
      mi('reset', 'trash', this.resetArmed ? 'Click again to clear everything' : 'Reset the canvas', '', { danger: true });
    h += '<hr><h5>Boards</h5>';
    var boards = a.boards || [], colls = a.collections || [];
    function boardRow(b, indent) {
      return '<div class="cv-r' + (indent ? ' cv-indent' : '') + '"><button class="cv-mi' + (b.current ? ' on' : '') + '" role="menuitem" data-act="board" data-id="' + esc(b.id) + '"><span class="cv-grow">' + esc(b.name || 'Untitled') + '</span></button>' +
        '<button class="cv-x" data-act="moveboard" data-id="' + esc(b.id) + '" title="Move to collection" aria-label="Move board ' + esc(b.name) + ' to a collection">' + ic('folder', 14) + '</button>' +
        (boards.length > 1 ? '<button class="cv-x" data-act="delboard" data-id="' + esc(b.id) + '" title="Delete board" aria-label="Delete board ' + esc(b.name) + '">' + ic('x', 14) + '</button>' : '') + '</div>';
    }
    var inColl = {}; colls.forEach(function (c) { inColl[c.id] = []; });
    boards.forEach(function (b) { if (b.collection && inColl[b.collection]) inColl[b.collection].push(b); else h += boardRow(b, false); });
    colls.forEach(function (c) {
      var open = self.collClosed && self.collClosed[c.id] ? false : true;
      h += '<div class="cv-r cv-collhead"><button class="cv-mi" role="menuitem" aria-expanded="' + open + '" data-act="togglecoll" data-id="' + esc(c.id) + '">' + ic(open ? 'folderopen' : 'folder', 17) + '<span class="cv-grow">' + esc(c.name) + '</span><span class="cv-key">' + inColl[c.id].length + '</span></button>' +
        '<button class="cv-x" data-act="editcoll" data-id="' + esc(c.id) + '" title="Rename or delete this collection" aria-label="Rename or delete collection ' + esc(c.name) + '">' + ic('edit', 14) + '</button></div>';
      if (open) { inColl[c.id].forEach(function (b) { h += boardRow(b, true); }); if (!inColl[c.id].length) h += '<p class="cv-muted cv-indent">Empty. Use the folder button on a board to move it here.</p>'; }
    });
    h += mi('newcoll', 'folder', 'New collection…');
    h += mi('newboard', 'plus', 'New board');
    h += '<hr><h5>Templates</h5>';
    (a.templates || []).forEach(function (t, i) { h += '<div class="cv-r"><button class="cv-mi" role="menuitem" data-act="tpl" data-id="' + i + '"><span class="cv-grow">' + esc(t.name) + '</span><span class="cv-key">' + esc(t.tag) + '</span></button>' + (t.canDelete ? '<button class="cv-x" data-act="deltpl" data-id="' + i + '" title="Delete template" aria-label="Delete template ' + esc(t.name) + '">' + ic('x', 14) + '</button>' : '') + '</div>'; });
    h += mi('savetpl', 'copy', 'Save this board as a template') + mi('dupboard', 'copy', 'Duplicate this board');
    h += '<hr><h5>This board</h5><div class="cv-field"><label for="cv-bname">Name</label><input id="cv-bname" type="text" data-act="boardname" value="' + esc(a.boardName || '') + '"></div>';
    h += '<div class="cv-field"><label for="cv-btask">Linked task</label><select id="cv-btask" data-act="boardtask"><option value="">No task linked</option>' + (a.tasks || []).map(function (t) { return '<option value="' + esc(t.id) + '"' + (t.id === a.boardTask ? ' selected' : '') + '>' + esc(t.label) + '</option>'; }).join('') + '</select></div>';
    h += '<hr><h5>Preferences</h5><div class="cv-seg"><button class="cv-op' + (!T.dark ? ' on' : '') + '" data-act="theme" data-v="light">Light</button><button class="cv-op' + (T.dark ? ' on' : '') + '" data-act="theme" data-v="dark">Dark</button></div>';
    h += '<h5>Canvas background</h5><div class="cv-sws">' + BGS[T.dark ? 'dark' : 'light'].map(function (c, i) { return '<button class="cv-sw' + (self.bgIdx === i ? ' on' : '') + '" data-act="bgcolor" data-v="' + i + '" data-bg="' + c + '" aria-label="Canvas background ' + (i + 1) + '"></button>'; }).join('') + '</div>';
    h += mi('grid', 'grid', 'Show grid', "Ctrl+'", { on: this.grid }) + mi('snap', 'snap', 'Snap to grid', '', { on: this.snapOn });
    this.openMenu('main', 'cv-main', h);
  };
  P.moreMenu = function () {
    this.openMenu('more', 'cv-more', mi('library', 'library', 'Library', '', { on: this.libOpen }) + mi('grid', 'grid', 'Show grid', "Ctrl+'", { on: this.grid }) + mi('snap', 'snap', 'Snap to grid', '', { on: this.snapOn }) + mi('lock', 'lock', 'Keep tool active', 'Q', { on: this.locked }) + '<hr>' + mi('fit', 'fit', 'Fit everything', 'Shift+1') + mi('fitsel', 'fit', 'Fit selection', 'Shift+2'));
  };
  P.showHelp = function () {
    var rows = [['Tools', 'H hand · V select · R rectangle · D diamond · O ellipse · A arrow · L line · P draw · T text · S sticky note · E eraser (or the numbers 0–9)'],
      ['Draw', 'Drag on the canvas. Hold <kbd>Shift</kbd> for a square, a circle or a straight angle'], ['Connect', 'Drag an arrow from one shape to another to bind them'], ['Bend', 'Select an arrow or line and drag the filled dot in its middle to curve it; drag it back to straighten'],
      ['Edit text', 'Double-click a shape or empty space, or select a shape and press <kbd>Enter</kbd>'], ['Code block', 'Press <kbd>C</kbd> and drag. Double-click to edit. If the code is longer than the block, use <b>More…</b> to read all of it in a popup'], ['Move', 'Drag. <kbd>Alt</kbd>+drag duplicates. Arrow keys nudge, <kbd>Shift</kbd> nudges more'],
      ['Pan', 'Hold <kbd>Space</kbd> and drag, use the hand tool, or scroll'], ['Zoom', '<kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + scroll or pinch · <kbd>Ctrl +</kbd> <kbd>Ctrl -</kbd> <kbd>Ctrl 0</kbd>'],
      ['Fit', '<kbd>Shift 1</kbd> everything · <kbd>Shift 2</kbd> selection'], ['Select', 'Click, <kbd>Shift</kbd>-click, drag a box, <kbd>Ctrl A</kbd> for all'],
      ['Edit', '<kbd>Ctrl C</kbd> <kbd>X</kbd> <kbd>V</kbd> · <kbd>Ctrl D</kbd> duplicate · <kbd>Del</kbd> delete · <kbd>Ctrl Z</kbd> undo'], ['Groups', '<kbd>Ctrl G</kbd> group · <kbd>Ctrl Shift G</kbd> ungroup. Clicking one member selects the whole group; <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+click picks a single element'], ['Layers', '<kbd>Ctrl ]</kbd> forward · <kbd>Ctrl [</kbd> backward · add <kbd>Shift</kbd> for front / back'],
      ['Library', 'Drop a <b>.excalidrawlib</b> file on the window, or open the Library and choose Import. Free libraries: libraries.excalidraw.com'], ['Other', '<kbd>Q</kbd> keep tool active']];
    var old = this.root.querySelector('.cv-help-wrap'); if (old) old.remove();
    var d = document.createElement('div'); d.className = 'cv-help-wrap'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Help and keyboard shortcuts');
    d.innerHTML = '<div class="cv-help"><div class="cv-help-head"><strong>Help and shortcuts</strong><button class="cv-op" data-act="closehelp">Close</button></div><table>' + rows.map(function (r) { return '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>'; }).join('') + '</table></div>';
    this.root.appendChild(d);
  };
  P.exportSvg = function (onlySel, css) {
    var els = onlySel && this.sel.length ? this.selEls() : this.board.els;
    var u = drawnBounds(els); if (!u) return null;
    var pad = 24, sc = this.sceneSvg(els, this.board.links, null, false);
    var w = Math.ceil(u.w + pad * 2), h = Math.ceil(u.h + pad * 2);
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">' + (css ? '<style>' + css + '</style>' : '') + sc.defs + '<rect width="100%" height="100%" fill="' + this.T.bg + '"/><g transform="translate(' + f(pad - u.x) + ' ' + f(pad - u.y) + ')">' + sc.body + '</g></svg>';
    return { svg: svg, w: w, h: h };
  };
  P.exportPng = function (cb, onlySel) {
    var self = this;
    this.fontCss(function (css) { self.exportPngWith(cb, onlySel, css); });
  };
  P.exportPngWith = function (cb, onlySel, css) {
    var ex = this.exportSvg(onlySel, css); if (!ex) { cb(null); return; }
    var img = new Image(), url = URL.createObjectURL(new Blob([ex.svg], { type: 'image/svg+xml;charset=utf-8' }));
    img.onload = function () {
      var c = document.createElement('canvas'), sc = Math.min(2, 8192 / ex.w, 8192 / ex.h); c.width = Math.round(ex.w * sc); c.height = Math.round(ex.h * sc);
      var g = c.getContext('2d'); g.scale(sc, sc); g.drawImage(img, 0, 0, ex.w, ex.h); URL.revokeObjectURL(url);
      c.toBlob(function (b) { cb(b); }, 'image/png');
    };
    img.onerror = function () { URL.revokeObjectURL(url); cb(null); };
    img.src = url;
  };
  P.safeName = function () { return ((this.board && this.board.name) || 'board').replace(/[^\p{L}\p{M}\p{N}_\- ]+/gu, '').trim().replace(/\s+/g, '-') || 'board'; };
  P.exportMenu = function () {
    var has = this.sel.length ? ' (selection)' : '';
    this.openMenu('export', 'cv-export', mi('exp-png', 'image', 'Save as PNG' + has) + mi('exp-svg', 'image', 'Save as SVG' + has) + mi('exp-copy', 'copy', 'Copy PNG to clipboard' + has));
  };
  P.doExport = function (kind) {
    var self = this, name = this.safeName(), sel = this.sel.length > 0;
    this.closeMenus();
    if (kind === 'svg') {
      this.fontCss(function (css) { var ex = self.exportSvg(sel, css); if (!ex) { self.toast('Nothing to export yet.'); return; } self.save(name + '.svg', ex.svg, 'image/svg+xml'); });
    } else {
      this.exportPng(function (blob) {
        if (!blob) { self.toast('Nothing to export yet.'); return; }
        if (kind === 'copy') {
          try { navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(function () { self.toast('PNG copied to the clipboard'); }, function () { self.toast('Copy was blocked. Use Save as PNG instead.'); }); } catch (e) { self.toast('Copy was blocked. Use Save as PNG instead.'); }
        } else self.save(name + '.png', blob, 'image/png');
      }, sel);
    }
  };
  P.save = function (name, data, mime) {
    var self = this;
    if (this.opts.saveFile) { this.opts.saveFile(name, data, mime).then(function (r) { self.toast(r && r.ok ? (r.path ? 'Saved to ' + r.path : 'Saved ' + name) : 'Could not save: ' + ((r && r.error) || 'blocked')); }); return; }
    try { var b = data instanceof Blob ? data : new Blob([data], { type: mime }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); this.toast('Saved ' + name); } catch (e) { this.toast('Could not save.'); }
  };


  /* ----- library panel ----- */
  P.toggleLibrary = function () {
    this.libOpen = !this.libOpen;
    var old = this.root.querySelector('.cv-side'); if (old) old.remove();
    if (this.libOpen) {
      var d = document.createElement('aside'); d.className = 'cv-side'; d.setAttribute('aria-label', 'Library');
      d.innerHTML = '<div class="cv-side-head"><strong>Library</strong><button class="cv-op" data-act="libimport" title="Import .excalidrawlib files">Import…</button><button class="cv-b" data-act="library" aria-label="Close library">' + ic('x') + '</button></div><input class="cv-side-search" type="search" data-act="libsearch" placeholder="Search library" aria-label="Search library"><div class="cv-side-body"></div>';
      this.root.appendChild(d); this.libEl = d; this.libQ = ''; this.loadLibraries();
    }
    this.buildBars();
  };
  P.loadLibraries = function () {
    var self = this, W = window.WD;
    if (!W || !W.libs) { this.libs = []; this.renderLibrary(); return; }
    this.libs = null; this.renderLibrary();
    Promise.all([W.libs.list(), W.libs.dir()]).then(function (r) { self.libs = r[0]; self.libDir = r[1]; self.renderLibrary(); }, function () { self.libs = []; self.renderLibrary(); });
  };
  P.libOpenMap = function () {
    if (!this._libOpen) { try { this._libOpen = JSON.parse(window.localStorage.getItem('wd-lib-open') || '{}') || {}; } catch (e) { this._libOpen = {}; } }
    return this._libOpen;
  };
  P.saveLibOpen = function () { try { window.localStorage.setItem('wd-lib-open', JSON.stringify(this._libOpen || {})); } catch (e) {} };
  P.renderLibrary = function () {
    var el = this.libEl; if (!el || !this.libOpen) return;
    var body = el.querySelector('.cv-side-body'), T = this.T, q = (this.libQ || '').toLowerCase(), h = '', open = this.libOpenMap(), keep = body.scrollTop;
    if (this.libs === null) h = '<p class="cv-muted">Loading libraries…</p>';
    else if (!this.libs.length) {
      h = '<div class="cv-empty"><h3>No libraries yet…</h3><p>Download a <b>.excalidrawlib</b> file from libraries.excalidraw.com, then drop it on this window or import it below.</p><button class="cv-primary" data-act="libimport">Import library file…</button></div>' +
        (this.libDir ? '<p class="cv-muted">You can also copy files into<br><code>' + esc(this.libDir) + '</code><br>and reopen this panel.</p>' : '');
    } else {
      var shown = 0, total = 0;
      this.libs.forEach(function (lib) { total += lib.items.length; });
      var rows = '';
      this.libs.forEach(function (lib, li) {
        var title = lib.title || lib.name, items = lib.items.map(function (it, ii) { return { it: it, ii: ii }; }).filter(function (x) { return !q || title.toLowerCase().indexOf(q) >= 0 || (x.it.name || '').toLowerCase().indexOf(q) >= 0; });
        if (!items.length) return; shown++;
        var isOpen = q ? true : !!open[lib.name];
        rows += '<section class="cv-libtab' + (isOpen ? ' open' : '') + '"><div class="cv-libbar"><button class="cv-libhead" data-act="libtoggle" data-lib="' + li + '" aria-expanded="' + isOpen + '" title="' + (isOpen ? 'Collapse' : 'Expand') + ' ' + esc(title) + '"><span class="cv-chev">' + ic('chev', 15) + '</span><span class="cv-lt">' + esc(title) + '</span>' + (lib.builtin ? '<span class="cv-badge">Built-in</span>' : '') + '<span class="cv-count">' + (q ? items.length + ' of ' : '') + lib.items.length + '</span></button>' +
          (lib.builtin ? '' : '<button class="cv-b cv-x2" data-act="libremove" data-lib="' + li + '" title="Remove this library" aria-label="Remove library ' + esc(title) + '">' + ic('trash', 15) + '</button>') + '</div>';
        if (isOpen) {
          rows += '<div class="cv-lib-grid">';
          items.forEach(function (x) { rows += '<button class="cv-item" draggable="true" data-act="libitem" data-lib="' + li + '" data-i="' + x.ii + '" title="' + esc(x.it.name || 'Click to insert, or drag onto the board') + '" aria-label="Insert ' + esc(x.it.name || 'item ' + (x.ii + 1)) + '">' + thumbSvg(x.it, T) + (x.it.name ? '<span class="cv-item-name">' + esc(x.it.name) + '</span>' : '') + '</button>'; });
          rows += '</div>';
        }
        rows += '</section>';
      });
      h = '<div class="cv-libtools"><span class="cv-muted">' + (q ? shown + ' of ' + this.libs.length + ' libraries match' : this.libs.length + ' libraries · ' + total + ' items') + '</span>' + (q ? '' : '<span class="cv-grow"></span><button class="cv-op" data-act="libexpand">Expand all</button><button class="cv-op" data-act="libcollapse">Collapse all</button>') + '</div>' + (rows || '<p class="cv-muted">No items match your search.</p>') +
        '<p class="cv-muted">Click an item to place it in the middle of the view, or drag it onto the board. More libraries: libraries.excalidraw.com, then drop the file on this window or use Import.</p>';
    }
    body.innerHTML = h; body.scrollTop = keep;
  };
  P.insertConverted = function (src, cx, cy) {
    var conv = fromExcalidraw(src);
    if (!conv.els.length) { this.toast(conv.skipped ? 'Nothing to insert: images and frames are not supported.' : 'That item is empty.'); return; }
    var r = this.svg.getBoundingClientRect();
    if (cx === undefined) { cx = (r.width / 2 - this.px) / this.zoom; cy = (r.height / 2 - this.py) / this.zoom; }
    placeAt(conv.els, cx, cy);
    this.snap(); var self = this; conv.els.forEach(function (e) { self.board.els.push(e); });
    this.tool = 'select'; this.sel = conv.els.map(function (e) { return e.id; }); this.selLink = -1;
    this.changed(); this.root.focus({ preventScroll: true });
    if (conv.skipped) this.toast('Inserted. ' + conv.skipped + ' image/frame element(s) were skipped.');
  };
  P.insertNative = function (o) {
    var src = cleanBoard(JSON.parse(JSON.stringify({ els: o.els, links: o.links }))), map = {}, groups = {};
    var els = src.els.map(function (c) { var nid = uid(); map[c.id] = nid; c.id = nid; if (c.g) { if (!own(groups, c.g)) groups[c.g] = 'g' + uid(); c.g = groups[c.g]; } return c; });
    var links = src.links.map(function (l) { return [map[l[0]], map[l[1]]].concat(l.slice(2)); });
    if (!els.length) return; this.snap(); var self = this;
    els.forEach(function (e) { self.board.els.push(e); }); links.forEach(function (l) { self.board.links.push(l); });
    this.sel = els.map(function (e) { return e.id; }); this.changed(); this.toast('Inserted ' + els.length + ' element(s)');
  };
  P.insertLibItem = function (li, ii, cx, cy) { var lib = this.libs && this.libs[li], it = lib && lib.items[ii]; if (it) this.insertConverted(it.elements, cx, cy); };
  P.handleFiles = function (files, at) {
    var self = this, list = Array.prototype.slice.call(files || []), W = window.WD;
    if (!list.length) return;
    var libFiles = [], scenes = [], pending = list.length;
    function done() {
      if (--pending > 0) return;
      scenes.forEach(function (sc) { self.insertConverted(sc, at && at.x, at && at.y); });
      if (!libFiles.length || !W || !W.libs) return;
      W.libs.importFiles(libFiles).then(function (res) {
        var ok = res.filter(function (x) { return x.ok; });
        if (ok.length) { var om4 = self.libOpenMap(); ok.forEach(function (x) { om4[x.name] = true; }); self.saveLibOpen(); self.toast('Imported ' + ok.map(function (x) { return x.name + ' (' + x.count + ' items)'; }).join(', ')); if (!self.libOpen) self.toggleLibrary(); else self.loadLibraries(); }
        else self.toast('Could not import: ' + (res[0] ? res[0].error : 'unknown error'));
      });
    }
    list.forEach(function (file) {
      var r = new FileReader();
      r.onload = function () {
        var o = null; try { o = JSON.parse(String(r.result)); } catch (e) {}
        if (o && (Array.isArray(o.libraryItems) || Array.isArray(o.library))) libFiles.push(file);
        /* 'workday-board' is the type written under the app's previous name */
        else if (o && (o.type === 'dayplait-board' || o.type === 'workday-board') && Array.isArray(o.els)) self.insertNative(o);
        else if (o && Array.isArray(o.elements)) scenes.push(o.elements);
        else self.toast('Not an Excalidraw library or scene file: ' + file.name);
        done();
      };
      r.onerror = function () { self.toast('Could not read ' + file.name); done(); };
      r.readAsText(file);
    });
  };

  /* ----- events ----- */
  P.bind = function () {
    var self = this;
    this.svg.addEventListener('pointerdown', function (e) { self.onDown(e); });
    this.svg.addEventListener('pointermove', function (e) { self.onMove(e); });
    this.svg.addEventListener('pointerup', function (e) { self.onUp(e); });
    this.svg.addEventListener('pointercancel', function (e) { self.onUp(e); });
    this.svg.addEventListener('wheel', function (e) { self.onWheel(e); }, { passive: false });
    this.svg.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    this.root.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-tool],[data-act]'); if (!b || !self.root.contains(b)) return;
      if (b.hasAttribute('data-tool')) { self.setTool(b.getAttribute('data-tool')); return; }
      var a = b.getAttribute('data-act'), v = b.getAttribute('data-v'), id = b.getAttribute('data-id'), api = self.api || {};
      if (!b.closest('.cv-menu') && a !== 'mainmenu' && a !== 'more' && a !== 'exportmenu' && self.menuKind) self.closeMenus();
      var keepOpen = ['theme', 'bgcolor', 'reset', 'grid', 'snap', 'lock', 'moveboard', 'newcoll', 'editcoll', 'menuback', 'togglecoll', 'savecoll', 'delcoll', 'moveto', 'newcollmove'];
      var closeAfter = !!b.closest('.cv-menu') && keepOpen.indexOf(a) < 0;
      switch (a) {
        case 'mainmenu': self.resetArmed = false; self.mainMenu(); break;
        case 'more': self.moreMenu(); break;
        case 'open': { var fi0 = self.root.querySelector('.cv-file'); if (fi0) fi0.click(); break; }
        case 'savefile': self.save(self.safeName() + '.dayplait-board.json', JSON.stringify({ type: 'dayplait-board', version: 1, els: self.board.els, links: self.board.links }, null, 2), 'application/json'); break;
        case 'reset': if (!self.resetArmed) { self.resetArmed = true; self.mainMenu(); } else { self.resetArmed = false; self.snap(); self.board.els = []; self.board.links = []; self.sel = []; self.changed(); self.toast('Canvas cleared. You can undo this.'); } break;
        case 'board': if (api.switchBoard) api.switchBoard(id); break;
        case 'delboard': { var db = (api.boards || []).filter(function (x) { return x.id === id; })[0]; self.ask('Delete this board?', (db && db.name) || 'Untitled', function () { if (self.api && self.api.deleteBoard) self.api.deleteBoard(id); }); break; }
        case 'newboard': if (api.newBoard) api.newBoard(); break;
        case 'moveboard': self.menuView = { type: 'move', id: id }; self.menuKind = ''; self.mainMenu(); break;
        case 'newcoll': self.menuView = { type: 'coll', id: '' }; self.menuKind = ''; self.mainMenu(); break;
        case 'editcoll': self.menuView = { type: 'coll', id: id }; self.menuKind = ''; self.mainMenu(); break;
        case 'menuback': self.menuView = null; self.menuKind = ''; self.mainMenu(); break;
        case 'togglecoll': self.collClosed = self.collClosed || {}; self.collClosed[id] = !self.collClosed[id]; self.menuKind = ''; self.mainMenu(); break;
        case 'moveto': case 'newcollmove': case 'savecoll': case 'delcoll': self.collAction(a, id); break;
        case 'tpl': if (api.useTemplate) api.useTemplate(parseInt(id, 10)); break;
        case 'deltpl': { var dt = (api.templates || [])[parseInt(id, 10)]; self.ask('Delete this template?', dt && dt.name, function () { if (self.api && self.api.deleteTemplate) self.api.deleteTemplate(parseInt(id, 10)); setTimeout(function () { self.menuKind = ''; self.mainMenu(); }, 40); }); break; }
        case 'savetpl': if (api.saveTemplate) { api.saveTemplate(); self.toast('Saved as a template'); } break;
        case 'dupboard': if (api.dupBoard) api.dupBoard(); break;
        case 'theme': if (api.setDark) api.setDark(v === 'dark'); break;
        case 'bgcolor': self.bgIdx = parseInt(v, 10) || 0; try { window.localStorage.setItem('wd-canvas-bg', String(self.bgIdx)); } catch (e) {} self.T.bg = self.bgColor(self.T.dark); self.updateBg(); self.draw(); self.mainMenu(); self.mainMenu(); break;
        case 'fitsel': self.fit(true); break;
        case 'lock': self.locked = !self.locked; self.refreshBars(); if (self.menuKind === 'more') { self.menuKind = ''; self.moreMenu(); } break;
        case 'zoomin': self.setZoom(self.zoom * 1.2); break; case 'zoomout': self.setZoom(self.zoom / 1.2); break; case 'zoomreset': self.setZoom(1); break;
        case 'undo': self.undo(); break; case 'redo': self.redo(); break;
        case 'grid': self.grid = !self.grid; self.updateBg(); self.refreshBars(); if (self.menuKind === 'more') { self.menuKind = ''; self.moreMenu(); } else if (self.menuKind === 'main') { self.menuKind = ''; self.mainMenu(); } break;
        case 'snap': self.snapOn = !self.snapOn; self.refreshBars(); self.toast(self.snapOn ? 'Snap to grid on' : 'Snap to grid off'); if (self.menuKind === 'more') { self.menuKind = ''; self.moreMenu(); } else if (self.menuKind === 'main') { self.menuKind = ''; self.mainMenu(); } break;
        case 'fit': self.fit(false); break;
        case 'exportmenu': self.exportMenu(); break;
        case 'exp-png': self.doExport('png'); break; case 'exp-svg': self.doExport('svg'); break; case 'exp-copy': self.doExport('copy'); break;
        case 'help': self.showHelp(); break;
        case 'library': self.toggleLibrary(); break;
        case 'group': self.group(); break;
        case 'ungroup': self.ungroup(); break;
        case 'codeview': { var ce = self.selEls()[0]; if (ce) self.openCode(ce, 'view'); break; }
        case 'codeedit': { var ce2 = self.selEls()[0]; if (ce2) self.openCode(ce2, 'edit'); break; }
        case 'libimport': { var fi = self.root.querySelector('.cv-file'); if (fi) fi.click(); break; }
        case 'libremove': { var lb = self.libs && self.libs[parseInt(b.getAttribute('data-lib'), 10)]; if (lb && window.WD) { ev.preventDefault(); ev.stopPropagation(); self.ask('Remove this library?', lb.title || lb.name, function () { window.WD.libs.remove(lb.name).then(function () { self.toast('Removed ' + lb.name); self.loadLibraries(); }, function (err) { self.toast('Could not remove it: ' + err); }); }); } break; }
        case 'libtoggle': { var lbt = self.libs && self.libs[parseInt(b.getAttribute('data-lib'), 10)]; if (lbt) { var om = self.libOpenMap(); om[lbt.name] = !om[lbt.name]; self.saveLibOpen(); self.renderLibrary(); } break; }
        case 'libexpand': { var om2 = self.libOpenMap(); (self.libs || []).forEach(function (l) { om2[l.name] = true; }); self.saveLibOpen(); self.renderLibrary(); break; }
        case 'libcollapse': { var om3 = self.libOpenMap(); (self.libs || []).forEach(function (l) { om3[l.name] = false; }); self.saveLibOpen(); self.renderLibrary(); break; }
        case 'libitem': self.insertLibItem(parseInt(b.getAttribute('data-lib'), 10), parseInt(b.getAttribute('data-i'), 10)); break;
        case 'closehelp': { var hp = self.root.querySelector('.cv-help-wrap'); if (hp) hp.remove(); break; }
        case 'stroke': self.style('stroke', v); break;
        case 'fillc': self.style('color', v); break;
        case 'fills': self.style('fillStyle', v); break;
        case 'sw': self.style('sw', parseFloat(v)); break;
        case 'dash': self.style('dash', v); break;
        case 'rough': self.style('rough', parseInt(v, 10)); break;
        case 'ff': self.style('ff', v); break;
        case 'fs': self.style('fs', parseInt(v, 10)); break;
        case 'layer': self.layer(v); break;
        case 'align': self.align(v); break;
        case 'dup': if (self.sel.length) { self.snap(); self.dupSel(); self.changed(); } break;
        case 'del': self.deleteSel(); break;
      }
      if (closeAfter && self.menuKind && ['reset', 'exportmenu'].indexOf(a) < 0 && a !== 'deltpl') self.closeMenus();
    });
    this.root.addEventListener('change', function (ev) {
      var t = ev.target, act = t.getAttribute && t.getAttribute('data-act'), api = self.api || {};
      if (act === 'boardname' && api.setName) api.setName(t.value);
      if (act === 'boardtask' && api.setTask) api.setTask(t.value);
    });
    this.root.addEventListener('input', function (ev) {
      var t = ev.target, ac = t.getAttribute && t.getAttribute('data-act');
      if (ac === 'fillcustom' || ac === 'strokecustom') {
        var prop = ac === 'fillcustom' ? 'color' : 'stroke', els = self.selEls(); self.defaults[prop] = t.value;
        if (els.length) { if (!self.liveSnap) { self.snap(); self.liveSnap = true; } els.forEach(function (e) { e[prop] = t.value; if (prop === 'color' && !e.fillStyle) e.fillStyle = 'solid'; }); self.draw(); }
        return;
      }
    });
    this.root.addEventListener('input', function (ev) { var t = ev.target; if (t.getAttribute && t.getAttribute('data-act') === 'libsearch') { self.libQ = t.value; self.renderLibrary(); return; } if (t.getAttribute && t.getAttribute('data-act') === 'opacity') { var v = parseInt(t.value, 10); var els = self.selEls(); self.defaults.op = v; if (els.length) { if (!self.opSnap) { self.snap(); self.opSnap = true; } els.forEach(function (e) { e.op = v; }); self.draw(); } } });
    this.root.addEventListener('change', function (ev) { var t = ev.target; var ac = t.getAttribute && t.getAttribute('data-act'); if (ac === 'opacity') { self.opSnap = false; self.changed(); } if (ac === 'fillcustom' || ac === 'strokecustom') { self.liveSnap = false; self.changed(); } if (ac === 'codelang') self.style('lang', t.value); if (ac === 'codetheme') self.style('cth', t.value); });
    var fileIn = this.root.querySelector('.cv-file');
    fileIn.addEventListener('change', function () { self.handleFiles(fileIn.files); fileIn.value = ''; });
    function hasFiles(e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0; }
    this.root.addEventListener('dragstart', function (ev) { var b = ev.target.closest && ev.target.closest('[data-act="libitem"]'); if (!b) return; self.dragLib = [parseInt(b.getAttribute('data-lib'), 10), parseInt(b.getAttribute('data-i'), 10)]; try { ev.dataTransfer.setData('text/plain', 'wd-lib'); ev.dataTransfer.effectAllowed = 'copy'; } catch (e) {} });
    this.root.addEventListener('dragend', function () { self.dragLib = null; });
    this.root.addEventListener('dragover', function (ev) { if (hasFiles(ev) || self.dragLib) { ev.preventDefault(); if (hasFiles(ev)) self.root.classList.add('cv-over'); } });
    this.root.addEventListener('dragleave', function (ev) { if (!self.root.contains(ev.relatedTarget)) self.root.classList.remove('cv-over'); });
    this.root.addEventListener('drop', function (ev) {
      self.root.classList.remove('cv-over');
      if (self.dragLib) { ev.preventDefault(); ev._wdHandled = true; var p = self.world(ev), d = self.dragLib; self.dragLib = null; self.insertLibItem(d[0], d[1], p.x, p.y); return; }
      if (hasFiles(ev)) { ev.preventDefault(); ev._wdHandled = true; self.handleFiles(ev.dataTransfer.files, self.world(ev)); }
    });
    this.kd = function (e) { self.onKey(e); }; this.ku = function (e) { self.onKeyUp(e); };
    window.addEventListener('keydown', this.kd); window.addEventListener('keyup', this.ku);
    if (window.ResizeObserver) { this.ro = new ResizeObserver(function () { self.draw(); }); this.ro.observe(this.root); }
    this.root.addEventListener('paste', function (ev) {
      if (self.typing(ev.target)) return;
      var t = ev.clipboardData && ev.clipboardData.getData('text/plain');
      clearTimeout(self.pasteTimer); ev.preventDefault();
      if (self.clip && (!t || !self.clipMark || t === self.clipMark)) self.paste();
      else if (t && t.indexOf('dayplait-canvas:') !== 0) self.pasteText(t);
    });
  };
  P.destroy = function () { window.removeEventListener('keydown', this.kd); window.removeEventListener('keyup', this.ku); if (this.ro) this.ro.disconnect(); if (this.root.parentNode) this.root.remove(); };

  window.WDCanvas = {
    create: function (host, opts) { return new Editor(host, opts); },
    _t: { cleanEl: cleanEl, cleanBoard: cleanBoard, drawnBounds: drawnBounds, CODE_THEMES: CODE_THEMES, codeLayout: codeLayout, tokenize: tokenize, codeMoreHit: codeMoreHit, fromExcalidraw: fromExcalidraw, bb: bb, union: union, inside: inside, hitTest: hitTest, edgePoint: edgePoint, polyPath: polyPath, wrapText: wrapText, styleOf: styleOf, renderEl: renderEl, penPath: penPath, cleanPath: cleanPath, theme: theme }
  };
})();

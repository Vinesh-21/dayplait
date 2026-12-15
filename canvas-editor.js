/* Dayplait canvas editor: an Excalidraw-style whiteboard drawn with SVG.
 * Board data (compatible with older boards):
 *   board.els   [{id,type,x,y,w,h,text,color, stroke,fillStyle,sw,dash,op,rough,seed,ff,fs, pts, g,gn}]  (array order = layer order;
 *               elements sharing g are a group, and gn is the name given to it)
 *   board.els   lines and arrows may also have b0, b1 (what the start and end hold: {id} or {id,u,v}), bow and text,
 *               and ends [start, end] ({to, kind: edge|spot|free, u, v, face, x, y}), bends [[x,y], ...] (at most 50) and lf (see "arrow ends and bends")
 *   board.links [[fromId,toId], ...]   older connector arrows; one becomes an ordinary arrow when it is clicked
 * types: rect, ellipse, diamond, sticky, text, code, image, line, arrow, pen   (line/arrow/pen use pts relative to x,y;
 *        an image's picture is named by e.asset and kept by WD.images)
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
  /* what a deleted collection leaves behind, in words: nothing in it is ever deleted */
  function collectionKept(use) {
    var b = use ? use.boards : 0, n = use ? use.notes : 0;
    var part = function (k, one, many) { return k + ' ' + (k === 1 ? one : many); };
    if (!b && !n) return 'It is empty.';
    return (b && n ? part(b, 'board', 'boards') + ' and ' + part(n, 'note', 'notes') : b ? part(b, 'board', 'boards') : part(n, 'note', 'notes')) + ' in it will be kept, with no collection.';
  }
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
    var words = els.map(function (e) { return labelBox(e, {}); }).filter(Boolean).map(function (L) { return { type: 'rect', x: L.x, y: L.y, w: L.w, h: L.h }; });
    return union(words.concat(els.map(function (e) {
      var b = bb(e); if (!e.a) return { type: 'rect', x: b.x, y: b.y, w: b.w, h: b.h };
      var p = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].map(function (q) { return turn(q[0], q[1], b, e.a); });
      var xs = p.map(function (q) { return q[0]; }), ys = p.map(function (q) { return q[1]; }), x = Math.min.apply(null, xs), y = Math.min.apply(null, ys);
      return { type: 'rect', x: x, y: y, w: Math.max.apply(null, xs) - x, h: Math.max.apply(null, ys) - y };
    })));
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
      var word = labelBox(e, T || {});
      if (word && x >= word.x - tol && x <= word.x + word.w + tol && y >= word.y - tol && y <= word.y + word.h + tol) return true;
      var pts = curvePts(e), lim = tol + (e.sw || 2) / 2 + 2;
      if (pts.length === 1) return Math.hypot(x - pts[0][0], y - pts[0][1]) <= lim;
      for (var i = 0; i < pts.length - 1; i++) if (distSeg(x, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) <= lim) return true;
      return false;
    }
    if (!inside(e, x, y, tol)) return false;
    var s = styleOf(e, T);
    if (e.type === 'text' || e.type === 'sticky' || e.type === 'code' || e.type === 'image' || s.fill || (e.text && e.text.length)) return true;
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


  /* ---------- lines and arrows that hold on to objects ----------
     e.b0 and e.b1 tie the start and the end of a line or arrow to another element. { id } floats: that tip sits on
     the outline, facing the other end. { id, u, v } stays on one spot, given as a fraction of the element's box. */
  var HOLDABLE = { rect: 1, ellipse: 1, diamond: 1, sticky: 1, text: 1, image: 1, code: 1 };
  var ENDS = ['b0', 'b1'];
  function canHold(e) { return e.type === 'line' || e.type === 'arrow'; }
  /* a point as the element sees it before its rotation, and back again */
  function unturned(e, p) { return e.a ? turn(p[0], p[1], bb(e), -e.a) : p; }
  function turned(e, p) { return e.a ? turn(p[0], p[1], bb(e), e.a) : p; }
  function pinPoint(t, hold) { var b = bb(t); return turned(t, [b.x + hold.u * b.w, b.y + hold.v * b.h]); }
  function floatPoint(t, toward) { var q = unturned(t, toward), p = edgePoint(t, q[0], q[1]); return turned(t, [p.x, p.y]); }
  /* the point of the outline nearest to one given before rotation */
  function outlineNear(e, p) {
    var b = bb(e);
    if (e.type === 'ellipse' || e.type === 'diamond') {
      var mx = b.x + b.w / 2, my = b.y + b.h / 2, q = edgePoint(e, p[0] === mx && p[1] === my ? mx + 1 : p[0], p[1]);
      return [q.x, q.y];
    }
    var x = clamp(p[0], b.x, b.x + b.w), y = clamp(p[1], b.y, b.y + b.h);
    if (x !== p[0] || y !== p[1]) return [x, y];
    var gaps = [x - b.x, b.x + b.w - x, y - b.y, b.y + b.h - y], side = gaps.indexOf(Math.min.apply(null, gaps));
    return side === 0 ? [b.x, y] : side === 1 ? [b.x + b.w, y] : side === 2 ? [x, b.y] : [x, b.y + b.h];
  }
  /* What a tip at x, y would take hold of, with ox, oy being the line's other end; null for nothing. Near the outline
     it takes that spot (the middle of a side when close to it); well inside, it floats. A shape that holds the whole
     line, such as a frame being drawn in, is passed over. */
  function bindingAt(els, x, y, ox, oy, tol) {
    for (var i = els.length - 1; i >= 0; i--) {
      var e = els[i]; if (!HOLDABLE[e.type]) continue;
      var p = unturned(e, [x, y]);
      if (!inside(e, p[0], p[1], tol)) continue;
      var other = unturned(e, [ox, oy]);
      if (inside(e, other[0], other[1], -1)) continue;
      var near = outlineNear(e, p);
      if (Math.hypot(p[0] - near[0], p[1] - near[1]) > tol) return { id: e.id };
      var b = bb(e), best = tol * 1.5;
      [[b.x + b.w / 2, b.y], [b.x + b.w, b.y + b.h / 2], [b.x + b.w / 2, b.y + b.h], [b.x, b.y + b.h / 2]].forEach(function (m) {
        var d = Math.hypot(p[0] - m[0], p[1] - m[1]); if (d <= best) { best = d; near = m; }
      });
      return { id: e.id, u: b.w ? clamp((near[0] - b.x) / b.w, 0, 1) : 0.5, v: b.h ? clamp((near[1] - b.y) / b.h, 0, 1) : 0.5 };
    }
    return null;
  }
  /* Bring every held tip to where its object is now. A curve is remembered as e.bow, how far it is pushed from the
     middle, so it keeps its shape as the ends move. Changes the elements in place; true if anything moved. */
  function settle(els) {
    var byId = null, changed = false;
    els.forEach(function (e) {
      if (!e.b0 && !e.b1) return;
      if (!byId) { byId = {}; els.forEach(function (x) { byId['~' + x.id] = x; }); }
      var held = ENDS.map(function (k) {
        if (!e[k]) return null;
        var t = byId['~' + e[k].id];
        if (!t || !HOLDABLE[t.type]) { delete e[k]; changed = true; return null; }
        return { hold: e[k], el: t };
      });
      if (!held[0] && !held[1]) { delete e.bow; return; }
      var last = e.pts.length - 1, at = [0, last];
      function abs(i) { return [e.x + e.pts[i][0], e.y + e.pts[i][1]]; }
      var now = at.map(abs);
      /* what each end is measured from: its spot, the middle of the object it floats on, or the free tip */
      var ref = [0, 1].map(function (n) {
        var h = held[n]; if (!h) return now[n];
        if (h.hold.u !== undefined) return pinPoint(h.el, h.hold);
        var b = bb(h.el); return [b.x + b.w / 2, b.y + b.h / 2];
      });
      var mid = [(ref[0][0] + ref[1][0]) / 2, (ref[0][1] + ref[1][1]) / 2], ctrl = null;
      if (e.cp) {
        if (!e.bow) e.bow = [(e.x + e.cp[0] - mid[0]) / 2, (e.y + e.cp[1] - mid[1]) / 2];
        ctrl = [mid[0] + 2 * e.bow[0], mid[1] + 2 * e.bow[1]];
      }
      var tips = [0, 1].map(function (n) {
        var h = held[n]; if (!h) return now[n];
        if (h.hold.u !== undefined) return ref[n];
        return floatPoint(h.el, ctrl || (last > 1 ? abs(n ? last - 1 : 1) : ref[1 - n]));
      });
      var moved = tips.some(function (t, n) { return Math.abs(t[0] - now[n][0]) > 0.01 || Math.abs(t[1] - now[n][1]) > 0.01; });
      if (ctrl && (Math.abs(ctrl[0] - e.x - e.cp[0]) > 0.01 || Math.abs(ctrl[1] - e.y - e.cp[1]) > 0.01)) moved = true;
      if (!moved) return;
      tips.forEach(function (t, n) { e.pts[at[n]] = [t[0] - e.x, t[1] - e.y]; });
      if (ctrl) e.cp = [ctrl[0] - e.x, ctrl[1] - e.y];
      var xs = e.pts.map(function (q) { return q[0]; }), ys = e.pts.map(function (q) { return q[1]; });
      e.w = Math.max.apply(null, xs) - Math.min.apply(null, xs); e.h = Math.max.apply(null, ys) - Math.min.apply(null, ys);
      changed = true;
    });
    if (syncArrows(els)) changed = true;
    return changed;
  }
  /* ---------- arrow ends and bends ----------
     An arrow also records, for each end, what it is attached to and where (e.ends: [start, end]), and its bends
     (e.bends), as the fields of the older form (e.pts, e.b0, e.b1, e.cp, e.bow) are kept in step so older versions
     and the drawing code keep working. An end is { to, kind: 'edge'|'spot'|'free', u, v, face, x, y }: edge and spot
     name an object and a place on it as shares of its box (an edge end with face keeps turning towards the next
     point, as { id } always has); free is a position tied to no object. Positions of free ends and bends are in the
     frame of e.pts, relative to e.x, e.y. e.lf is a fingerprint of the older fields at the last sync: if they no
     longer match it they were edited, so they win and the new fields are rebuilt; otherwise edits of the new fields
     are carried into the older ones. */
  var END_KINDS = { edge: 1, spot: 1, free: 1 };
  var MAX_BENDS = 50;
  var laidOut = false; /* set when an arrow written in the new form only was laid out; cleanBoard then lets settle place its ends */
  function r3(n) { return Math.round(n * 1000) / 1000; }
  function q3(n) { return Math.round(n * 1000); }
  function holdKey(h) { return h ? h.id + ',' + (h.u === undefined ? '' : q3(h.u)) + ',' + (h.v === undefined ? '' : q3(h.v)) : ''; }
  function pairKey(p) { return p ? q3(p[0]) + ',' + q3(p[1]) : ''; }
  /* what the older fields say, as a short text; and what the new fields say; e.lf holds both, joined by SEP */
  var SEP = '\u0001';
  function fingerprint(e) {
    var s = '', p = e.pts || [];
    for (var i = 0; i < p.length; i++) s += q3(p[i][0]) + ',' + q3(p[i][1]) + ';';
    return s + '|' + holdKey(e.b0) + '|' + holdKey(e.b1) + '|' + pairKey(e.cp) + '|' + pairKey(e.bow);
  }
  function endsKey(e) {
    var s = '', i, d;
    for (i = 0; i < 2; i++) { d = e.ends && e.ends[i]; s += d ? d.kind + ',' + d.to + ',' + (d.u === undefined ? '' : q3(d.u)) + ',' + (d.v === undefined ? '' : q3(d.v)) + ',' + (d.face ? 1 : 0) + ',' + (d.x === undefined ? '' : q3(d.x)) + ',' + (d.y === undefined ? '' : q3(d.y)) + ';' : ';'; }
    s += '|'; var bn = e.bends || [];
    for (i = 0; i < bn.length; i++) s += q3(bn[i][0]) + ',' + q3(bn[i][1]) + ';';
    return s;
  }
  /* the stored ends and bends of an arrow, repaired: what cannot be understood is left out (the older fields then rebuild it) */
  function cleanEndsAndBends(e) {
    if (!canHold(e)) { delete e.ends; delete e.bends; delete e.lf; return; }
    if (e.lf !== undefined && typeof e.lf !== 'string') delete e.lf;
    if (e.bends !== undefined) {
      if (Array.isArray(e.bends)) e.bends = e.bends.filter(isPair).slice(0, MAX_BENDS).map(function (p) { return [p[0], p[1]]; });
      else delete e.bends;
    }
    if (e.ends === undefined) return;
    var ok = Array.isArray(e.ends) && e.ends.length === 2 && e.ends.every(function (n) { return n && typeof n === 'object'; });
    if (!ok) { delete e.ends; return; }
    e.ends = e.ends.map(function (n) {
      var out = { to: null, kind: 'free' };
      var kind = typeof n.kind === 'string' && own(END_KINDS, n.kind) ? n.kind : 'free';
      if (kind !== 'free' && typeof n.to === 'string' && SAFE_ID.test(n.to) && n.to !== e.id && isNum(n.u) && isNum(n.v)) {
        out.to = n.to; out.kind = kind; out.u = clamp(n.u, 0, 1); out.v = clamp(n.v, 0, 1);
        if (kind === 'edge' && n.face === true) out.face = true;
      } else if (isNum(n.x) && isNum(n.y)) { out.x = n.x; out.y = n.y; }
      else out = null;
      return out;
    });
    if (e.ends.some(function (n) { return !n; })) delete e.ends;
  }
  /* the ends and bends the older fields describe */
  /* prev: the ends it had before, so an edge end that stays put is not mistaken for a spot when the older fields change */
  function endsFromOld(e, byId, prev) {
    var last = e.pts.length - 1;
    var ends = [0, last].map(function (i, n) {
      var h = e[ENDS[n]], tip = [e.pts[i][0], e.pts[i][1]];
      var t = h && byId['~' + h.id];
      if (!t || !HOLDABLE[t.type] || t === e) return { to: null, kind: 'free', x: tip[0], y: tip[1] };
      if (h.u !== undefined) {
        var was = prev && prev[n];
        if (was && was.kind === 'edge' && !was.face && was.to === h.id && Math.abs(was.u - h.u) < 0.001 && Math.abs(was.v - h.v) < 0.001) return { to: h.id, kind: 'edge', u: h.u, v: h.v };
        return { to: h.id, kind: 'spot', u: h.u, v: h.v };
      }
      var b = bb(t), q = unturned(t, [e.x + tip[0], e.y + tip[1]]);
      return { to: h.id, kind: 'edge', u: b.w ? clamp((q[0] - b.x) / b.w, 0, 1) : 0.5, v: b.h ? clamp((q[1] - b.y) / b.h, 0, 1) : 0.5, face: true };
    });
    return { ends: ends, bends: e.pts.slice(1, last).slice(0, MAX_BENDS).map(function (p) { return [p[0], p[1]]; }) };
  }
  /* where a fixed end sits, relative to the arrow; null for an end that keeps turning towards the next point (the older code places it) */
  function fixedTip(e, n, byId) {
    var d = e.ends[n];
    if (d.kind === 'free') return [d.x, d.y];
    var t = byId['~' + d.to];
    if (!t || !HOLDABLE[t.type] || d.face) return null;
    var p = pinPoint(t, d);
    return [p[0] - e.x, p[1] - e.y];
  }
  /* carry what was edited in the new fields into the older ones; true if anything changed */
  function oldFromEnds(e, byId) {
    var changed = false, bends = e.bends || [], want = [fixedTip(e, 0, byId), fixedTip(e, 1, byId)];
    var pts = e.pts.slice(), last = pts.length - 1;
    function near(a, b) { return Math.abs(a[0] - b[0]) < 0.01 && Math.abs(a[1] - b[1]) < 0.01; }
    if (last - 1 !== bends.length || bends.some(function (p, i) { return !near(p, pts[i + 1]); })) {
      pts = [pts[0]].concat(bends.map(function (p) { return [p[0], p[1]]; }), [pts[last]]); last = pts.length - 1; changed = true;
    }
    [0, 1].forEach(function (n) {
      var i = n ? last : 0;
      if (want[n] && !near(want[n], pts[i])) { pts[i] = want[n]; changed = true; }
    });
    ENDS.forEach(function (k, n) {
      var d = e.ends[n], t = d.kind !== 'free' && byId['~' + d.to], now = e[k];
      var h = t && HOLDABLE[t.type] ? (d.face ? { id: d.to } : { id: d.to, u: d.u, v: d.v }) : null;
      if (JSON.stringify(h) !== JSON.stringify(now || null)) { if (h) e[k] = h; else delete e[k]; changed = true; }
    });
    if (changed) {
      e.pts = pts;
      var xs = pts.map(function (q) { return q[0]; }), ys = pts.map(function (q) { return q[1]; });
      e.w = Math.max.apply(null, xs) - Math.min.apply(null, xs); e.h = Math.max.apply(null, ys) - Math.min.apply(null, ys);
    }
    return changed;
  }
  /* Bring an arrow's two forms into step (see above). byId maps '~' + id to each element of the board. True if the older fields changed. */
  function syncArrow(e, ids) {
    if (!canHold(e) || !isLinear(e) || !e.pts || e.pts.length < 2) return false;
    var was = fingerprint(e), view = was, usable = e.ends && e.bends, parts = typeof e.lf === 'string' ? e.lf.split(SEP) : [];
    if (usable && parts[0] === was) {
      if (parts[1] === endsKey(e)) return false; /* both forms are as they were left */
      var byId = ids();
      /* ends naming an object that is gone become free where they are drawn */
      e.ends.forEach(function (d, n) { var t = d.kind !== 'free' && byId['~' + d.to]; if (d.kind !== 'free' && (!t || !HOLDABLE[t.type] || t === e)) { var tip = e.pts[n ? e.pts.length - 1 : 0]; e.ends[n] = { to: null, kind: 'free', x: tip[0], y: tip[1] }; } });
      if (oldFromEnds(e, byId)) view = fingerprint(e);
      var again = endsFromOld(e, byId);
      /* the older fields place a face end, so it takes the place they gave it */
      e.ends = e.ends.map(function (d, n) { return d.kind === 'edge' && d.face && again.ends[n].kind === 'edge' ? again.ends[n] : d; });
    } else {
      var built = endsFromOld(e, ids(), e.ends);
      e.ends = built.ends; e.bends = built.bends;
    }
    e.lf = view + SEP + endsKey(e);
    return view !== was; /* only a change to the older fields counts: the new ones are bookkeeping */
  }
  function syncArrows(els) {
    var byId = null, changed = false;
    function ids() { if (!byId) { byId = {}; els.forEach(function (x) { byId['~' + x.id] = x; }); } return byId; }
    for (var i = 0; i < els.length; i++) { var e = els[i]; if (canHold(e) && syncArrow(e, ids)) changed = true; }
    return changed;
  }
  /* lines being moved without anything they hold let go; moved along with their objects, they hold on */
  function loosen(els, ids) {
    els.forEach(function (e) {
      if (ids.indexOf(e.id) < 0 || (!e.b0 && !e.b1)) return;
      if (ENDS.some(function (k) { return e[k] && ids.indexOf(e[k].id) >= 0; })) return;
      delete e.b0; delete e.b1; delete e.bow;
    });
  }
  /* point copied lines at the copies; what was not copied with them is let go */
  function rebind(copies, map) {
    copies.forEach(function (c) {
      if (c.ends) c.ends = c.ends.map(function (d, n) {
        if (d.kind === 'free') return d;
        if (own(map, d.to)) return Object.assign({}, d, { to: map[d.to] });
        var tip = c.pts && c.pts[n ? c.pts.length - 1 : 0] || [0, 0];
        return { to: null, kind: 'free', x: tip[0], y: tip[1] };
      });
      ENDS.forEach(function (k) { if (!c[k]) return; if (own(map, c[k].id)) c[k] = Object.assign({}, c[k], { id: map[c[k].id] }); else delete c[k]; });
    });
  }
  /* an older connector as an ordinary arrow between the same two objects, so it can be written on and styled */
  function adoptLink(link, a, b) {
    var g = linkGeom(a, b, link[2]), dx = g[2] - g[0], dy = g[3] - g[1];
    var e = { id: uid(), type: 'arrow', x: g[0], y: g[1], w: Math.abs(dx), h: Math.abs(dy), pts: [[0, 0], [dx, dy]], text: '', color: 'none', stroke: '', fillStyle: 'solid', sw: 2, dash: 'solid', op: 100, rough: 0, seed: 1, ff: 'hand', fs: 20, b0: { id: a.id }, b1: { id: b.id } };
    if (g.length > 4) { e.cp = [g[4] - g[0], g[5] - g[1]]; e.bow = [link[2][0], link[2][1]]; }
    return e;
  }

  /* ---------- bends: the points between the two ends of a line or arrow ----------
     A bend is an inner entry of e.pts (the ends are the first and the last), which spec 011 keeps equal to e.bends.
     Every change below edits e.pts, refreshes the box and lets syncArrow carry it into e.ends, e.bends and e.lf, so the
     older and the newer form stay in step. At most MAX_BENDS bends. els, when given, lets syncArrow see the objects
     an end is tied to. */
  function bendsOf(e) { return e.pts ? Math.max(0, e.pts.length - 2) : 0; }
  function canBend(e) { return !!e && (e.type === 'line' || e.type === 'arrow') && Array.isArray(e.pts) && e.pts.length >= 2; }
  function resync(e, els) {
    var xs = e.pts.map(function (q) { return q[0]; }), ys = e.pts.map(function (q) { return q[1]; });
    e.w = Math.max.apply(null, xs) - Math.min.apply(null, xs); e.h = Math.max.apply(null, ys) - Math.min.apply(null, ys);
    var byId = null;
    syncArrow(e, function () { if (!byId) { byId = {}; (els || []).forEach(function (x) { byId['~' + x.id] = x; }); } return byId; });
  }
  /* the point of a segment nearest to x, y */
  function nearOnSeg(px, py, x1, y1, x2, y2) {
    var dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy, t = l2 ? clamp(((px - x1) * dx + (py - y1) * dy) / l2, 0, 1) : 0;
    return [x1 + t * dx, y1 + t * dy];
  }
  /* The nearest point on what is drawn of the path, as { seg, x, y, d }: seg is the index of the point the piece starts
     at, so a bend added there goes at seg + 1. A curved arrow (two points and e.cp) counts as one piece. null if the
     nearest point is farther than tol. */
  function lineHit(e, x, y, tol) {
    if (!canBend(e)) return null;
    var drawn = curvePts(e), abs = e.pts.map(function (q) { return [e.x + q[0], e.y + q[1]]; }), best = null, seg, i;
    for (i = 0; i < drawn.length - 1; i++) {
      var q = nearOnSeg(x, y, drawn[i][0], drawn[i][1], drawn[i + 1][0], drawn[i + 1][1]), d = Math.hypot(x - q[0], y - q[1]);
      if (!best || d < best.d) { best = { x: q[0], y: q[1], d: d }; seg = i; }
    }
    if (!best || best.d > tol) return null;
    best.seg = e.cp && abs.length === 2 ? 0 : seg;
    return best;
  }
  /* index of the inner point within tol of x, y (the last one when several are stacked), or -1 */
  function bendNear(e, x, y, tol) {
    if (!canBend(e)) return -1;
    var at = -1, best = tol + 1e-9;
    for (var i = 1; i < e.pts.length - 1; i++) { var d = Math.hypot(x - (e.x + e.pts[i][0]), y - (e.y + e.pts[i][1])); if (d <= best) { best = d; at = i; } }
    return at;
  }
  /* add a bend at x, y on the nearest piece; the smooth curve goes. Returns its index, or -1 when there are 50 already */
  function bendInsert(e, x, y, els) {
    if (!canBend(e) || bendsOf(e) >= MAX_BENDS) return -1;
    var hit = lineHit(e, x, y, Infinity); if (!hit) return -1;
    e.pts.splice(hit.seg + 1, 0, [x - e.x, y - e.y]);
    delete e.cp; delete e.bow; delete e.smooth;
    resync(e, els);
    return hit.seg + 1;
  }
  function bendMove(e, i, x, y, els) {
    if (!canBend(e) || i < 1 || i > e.pts.length - 2) return false;
    e.pts[i] = [x - e.x, y - e.y]; resync(e, els); return true;
  }
  function bendRemove(e, i, els) {
    if (!canBend(e) || i < 1 || i > e.pts.length - 2) return false;
    e.pts.splice(i, 1); resync(e, els); return true;
  }
  /* where a bend dragged to x, y lands while Shift is held: in line with its neighbours (same x or same y) when near */
  function bendSnap(e, i, x, y, tol) {
    if (!canBend(e) || i < 1 || i > e.pts.length - 2) return [x, y];
    var nb = [e.pts[i - 1], e.pts[i + 1]].map(function (q) { return [e.x + q[0], e.y + q[1]]; }), nx = x, ny = y, bx = tol + 1e-9, by = tol + 1e-9;
    nb.forEach(function (q) {
      if (Math.abs(x - q[0]) <= bx) { bx = Math.abs(x - q[0]); nx = q[0]; }
      if (Math.abs(y - q[1]) <= by) { by = Math.abs(y - q[1]); ny = q[1]; }
    });
    return [nx, ny];
  }

  /* ---------- words written on a line or arrow ---------- */
  /* the point half way along */
  function midOf(e) {
    var pts = curvePts(e), total = 0, i;
    if (!pts.length) return [e.x, e.y];
    for (i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    var left = total / 2;
    for (i = 1; i < pts.length; i++) {
      var d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      if (d && left <= d) return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * left / d, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * left / d];
      left -= d;
    }
    return pts[0];
  }
  /* where the words go, or null if the element has none to show there */
  function labelBox(e, T) {
    if (!canHold(e) || !e.text) return null;
    var L = layoutText(e, styleOf(e, T)), m = midOf(e);
    return { x: m[0] - L.w / 2, y: m[1] - L.h / 2, w: L.w, h: L.h, mid: m, lines: L.lines, lh: L.lh };
  }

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
    if (isLinear(e)) {
      var along = curvePts(e).reduce(function (n, q, i, all) { return i ? n + Math.hypot(q[0] - all[i - 1][0], q[1] - all[i - 1][1]) : 0; }, 0);
      var onLine = wrapText(e.text, Math.max(160, along * 0.7), font), wide = 8;
      onLine.forEach(function (l) { wide = Math.max(wide, textW(l, font) + 8); });
      return { lines: onLine, lh: lh, w: wide, h: onLine.length * lh + 4 };
    }
    var pad = e.type === 'sticky' ? 12 : 10;
    var lines2 = wrapText(e.text, e.w - pad * 2 - (e.type === 'diamond' ? e.w * 0.25 : 0), font);
    return { lines: lines2, lh: lh };
  }
  /* href(name) gives a picture's address, '' while it loads, or false if there is none */
  function renderImage(e, T, href) {
    var src = href ? href(e.asset) : '', box = ' x="' + f(e.x) + '" y="' + f(e.y) + '" width="' + f(e.w) + '" height="' + f(e.h) + '"';
    if (src) return '<image href="' + esc(src) + '"' + box + ' preserveAspectRatio="none"/>';
    return '<rect' + box + ' rx="6" fill="none" stroke="' + T.muted + '" stroke-dasharray="6 4"/><text x="' + f(e.x + e.w / 2) + '" y="' + f(e.y + e.h / 2 + 4) + '" text-anchor="middle" font-size="13" font-family="' + esc(FONTS.sans) + '" fill="' + T.muted + '">' + (src === false ? 'Image not found' : 'Image') + '</text>';
  }
  function renderEl(e, T, editingId, defs, href) {
    var s = styleOf(e, T), seed = e.seed || 7, rot = '';
    if (e.a) { var rb = bb(e); rot = ' transform="rotate(' + f(e.a * 180 / Math.PI) + ' ' + f(rb.x + rb.w / 2) + ' ' + f(rb.y + rb.h / 2) + ')"'; }
    var h = '<g opacity="' + s.op + '"' + rot + '>';
    if (isLinear(e)) {
      var abs = (e.pts || []).map(function (p) { return [e.x + p[0], e.y + p[1]]; });
      var word = e.id !== editingId ? labelBox(e, T) : null;
      if (word) {
        var area = bb(e), mask = 'cvlbl' + e.id, far = 400 + word.w + word.h;
        var cover = ' x="' + f(area.x - far) + '" y="' + f(area.y - far) + '" width="' + f(area.w + far * 2) + '" height="' + f(area.h + far * 2) + '"';
        defs[mask] = '<mask id="' + mask + '" maskUnits="userSpaceOnUse"' + cover + '><rect' + cover + ' fill="#fff"/><rect x="' + f(word.x) + '" y="' + f(word.y) + '" width="' + f(word.w) + '" height="' + f(word.h) + '" rx="4" fill="#000"/></mask>';
        h += '<g mask="url(#' + mask + ')">';
      }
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
        /* a head points along the last piece that has a length: bends stacked on an end do not turn it */
        var lastApart = abs[n - 2], firstApart = abs[1], j;
        for (j = n - 2; j >= 0; j--) if (Math.hypot(abs[j][0] - abs[n - 1][0], abs[j][1] - abs[n - 1][1]) > 0.01) { lastApart = abs[j]; break; }
        for (j = 1; j < n; j++) if (Math.hypot(abs[j][0] - abs[0][0], abs[j][1] - abs[0][1]) > 0.01) { firstApart = abs[j]; break; }
        var pa = bent ? [e.x + e.cp[0], e.y + e.cp[1]] : lastApart, pb = abs[n - 1], qa = bent ? [e.x + e.cp[0], e.y + e.cp[1]] : firstApart, qb = abs[0];
        if (k1) h += headSvg(k1, pa[0], pa[1], pb[0], pb[1], hs, s.stroke, s.sw);
        if (k0) h += headSvg(k0, qa[0], qa[1], qb[0], qb[1], hs, s.stroke, s.sw);
      }
      if (word) h += '</g>' + textBlock(e, s, word.lines, word.mid[0], word.y + 2 + s.fsz * 0.95, 'middle', word.lh);
      return h + '</g>';
    }
    if (e.type === 'code') return h + renderCode(e, T, defs) + '</g>';
    if (e.type === 'image') return h + renderImage(e, T, href) + '</g>';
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
  var TYPES = { rect: 1, ellipse: 1, diamond: 1, sticky: 1, text: 1, line: 1, arrow: 1, pen: 1, code: 1, image: 1 };
  var PICTURE = /^[a-f0-9]{32,64}\.(png|jpg|gif|webp|svg|bmp)$/;
  var HEADS = { '': 1, arrow: 1, triangle: 1, dot: 1, circle: 1, bar: 1 };
  var SAFE_ID = /^[\w~-]{1,64}$/;
  var SAFE_COLOR = /^(#[0-9a-f]{3,8}|[a-z]{1,30}|(rgb|hsl)a?\([0-9a-z.,%\s\/+-]{1,60}\))$/i;
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function isPair(p) { return Array.isArray(p) && isNum(p[0]) && isNum(p[1]); }
  /* repair one element in place; null if it is not an element at all */
  /* a diagram part's stable name, set by an agent so it can find the part again */
  var SAFE_DK = /^[A-Za-z0-9_.-]{1,60}$/;
  function newDk() { return 'c' + Math.random().toString(36).slice(2, 10); }
  function cleanEl(e) {
    if (!e || typeof e !== 'object' || !own(TYPES, e.type)) return null;
    if (e.type === 'image' && !(typeof e.asset === 'string' && PICTURE.test(e.asset))) return null;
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
    cleanEndsAndBends(e);
    if (isLinear(e)) {
      e.pts = Array.isArray(e.pts) ? e.pts.filter(isPair).map(function (p) { return [p[0], p[1]]; }) : [];
      if (e.pts.length < 2 && e.ends) {
        /* written in the new form only: lay out the older fields from it. Free ends and bends are where they say; an end on an
           object is placed by syncArrow, which can see the object. The ends are taken as the latest word. */
        if (!e.bends) e.bends = [];
        e.pts = [e.ends[0].kind === 'free' ? [e.ends[0].x, e.ends[0].y] : [0, 0]].concat(e.bends.map(function (p) { return [p[0], p[1]]; }), [e.ends[1].kind === 'free' ? [e.ends[1].x, e.ends[1].y] : [0, 0]]);
        e.lf = fingerprint(e) + SEP + 'laid out'; laidOut = true;
      }
      if (!e.pts.length) e.pts = [[0, 0], [e.w, e.h]];
    } else delete e.pts;
    if (e.cp !== undefined && !isPair(e.cp)) delete e.cp;
    ENDS.forEach(function (k) {
      var b = e[k]; if (b === undefined) return;
      if (!canHold(e) || !b || typeof b !== 'object' || typeof b.id !== 'string' || !SAFE_ID.test(b.id) || b.id === e.id) { delete e[k]; return; }
      e[k] = isNum(b.u) && isNum(b.v) ? { id: b.id, u: clamp(b.u, 0, 1), v: clamp(b.v, 0, 1) } : { id: b.id };
    });
    if (e.bow !== undefined && !(canHold(e) && isPair(e.bow))) delete e.bow;
    if (e.g !== undefined && !(typeof e.g === 'string' && SAFE_ID.test(e.g))) delete e.g;
    if (e.dk !== undefined && !(typeof e.dk === 'string' && SAFE_DK.test(e.dk))) delete e.dk;
    if (e.gn !== undefined) { if (e.g && typeof e.gn === 'string' && e.gn.trim()) e.gn = e.gn.slice(0, 80); else delete e.gn; }
    if (e.gs !== undefined && !(e.g && e.gs === 'library')) delete e.gs;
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
    b.els.forEach(function (e) {
      ENDS.forEach(function (k) { if (!e[k]) return; e[k].id = id(e[k].id); if (!own(ids, e[k].id)) delete e[k]; });
      if (e.ends) e.ends.forEach(function (d) { if (d.kind !== 'free') d.to = id(d.to); });
    });
    syncArrows(b.els);
    if (laidOut) { laidOut = false; settle(b.els); }
    b.links = (Array.isArray(b.links) ? b.links : []).filter(Array.isArray).map(function (l) {
      var out = [id(l[0]), id(l[1])]; if (isPair(l[2])) out.push([l[2][0], l[2][1]]); return out;
    }).filter(function (l) { return typeof l[0] === 'string' && typeof l[1] === 'string' && own(ids, l[0]) && own(ids, l[1]); });
    return b;
  }

  /* the font size after dragging handle h by the factors sx and sy: corners follow whichever axis moved more */
  function textSize(from, h, sx, sy) {
    var k = h.length === 2 ? (Math.abs(sx - 1) > Math.abs(sy - 1) ? sx : sy) : (h === 'e' || h === 'w' ? sx : sy);
    return clamp(Math.round(from * k * 2) / 2, 6, 600);
  }
  /* PNG pixels per drawing unit: at least 2, more if a picture has finer detail, within what a canvas can hold */
  function exportScale(w, h, detail) { return Math.min(clamp(detail || 0, 2, 6), 16384 / w, 16384 / h, Math.sqrt(64e6 / (w * h))); }

  /* ---------- picture files ----------
     They are checked and converted by WD.images.prepare (store.js), as for notes. */
  var SVG_TEXT = /^\s*(<\?xml[^>]*>\s*)?(<!DOCTYPE[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>][\s\S]*<\/svg>\s*$/i;
  function decode(blob) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(blob);
      img.onload = function () { URL.revokeObjectURL(url); if (img.naturalWidth && img.naturalHeight) resolve(img); else reject(new Error('empty')); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('unreadable')); };
      img.src = url;
    });
  }

  /* ---------- layers ----------
     board.els is drawn first to last, so the last element is on top. Elements sharing e.g form a group,
     which sits together in the order. These return new arrays and never change the elements given. */
  /* top first: single elements, and groups at the place of their topmost member */
  function layerTree(els) {
    var out = [], groups = {};
    for (var i = els.length - 1; i >= 0; i--) {
      var e = els[i];
      if (!e.g) { out.push({ el: e }); continue; }
      if (!own(groups, e.g)) { groups[e.g] = { g: e.g, items: [] }; out.push(groups[e.g]); }
      groups[e.g].items.push(e);
    }
    return out;
  }
  function flatten(tree) {
    var out = [];
    tree.forEach(function (n) { if (n.el) out.push(n.el); else out.push.apply(out, n.items); });
    return out.reverse();
  }
  function arrange(els) { return flatten(layerTree(els)); }
  /* the name given to a group, or '' */
  function groupName(els, g) { for (var i = 0; i < els.length; i++) if (els[i].g === g && els[i].gn) return els[i].gn; return ''; }
  /* a group of one is not a group */
  function tidyGroups(els) {
    var count = {};
    els.forEach(function (e) { if (e.g) count['~' + e.g] = (count['~' + e.g] || 0) + 1; });
    return els.map(function (e) { if (!e.g || count['~' + e.g] > 1) return e; var c = Object.assign({}, e); delete c.g; delete c.gn; delete c.gs; return c; });
  }
  /* list is top first */
  function shift(list, picked, mode) {
    var yes = list.filter(picked), no = list.filter(function (x) { return !picked(x); });
    if (mode === 'front') return yes.concat(no);
    if (mode === 'back') return no.concat(yes);
    var a = list.slice(), i, t;
    if (mode === 'forward') { for (i = 1; i < a.length; i++) if (picked(a[i]) && !picked(a[i - 1])) { t = a[i]; a[i] = a[i - 1]; a[i - 1] = t; } }
    else { for (i = a.length - 2; i >= 0; i--) if (picked(a[i]) && !picked(a[i + 1])) { t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; } }
    return a;
  }
  /* mode: front, forward, backward or back. A group moves as one unless only some of it is selected. */
  function stepLayers(els, ids, mode) {
    function has(e) { return ids.indexOf(e.id) >= 0; }
    var tree = layerTree(els).map(function (n) { return n.el || n.items.every(has) ? n : { g: n.g, items: shift(n.items, has, mode) }; });
    return flatten(shift(tree, function (n) { return n.el ? has(n.el) : n.items.every(has); }, mode));
  }
  /* Drag the elements in ids to target: { id, place: 'above' | 'below' } beside an element,
     { group, place: 'above' | 'below' | 'into' } at a group, or { end: true } to the very bottom.
     Returns null if nothing would change. */
  function moveLayers(els, ids, target) {
    var list = arrange(els).reverse();
    function picked(e) { return ids.indexOf(e.id) >= 0; }
    var moving = list.filter(picked), rest = list.filter(function (e) { return !picked(e); });
    if (!moving.length || (target.id && ids.indexOf(target.id) >= 0)) return null;
    var whole = {};
    moving.forEach(function (e) { if (e.g) whole['~' + e.g] = list.every(function (x) { return x.g !== e.g || picked(x); }); });
    var into = '', at = rest.length;
    if (target.id) {
      var i = rest.findIndex(function (e) { return e.id === target.id; }); if (i < 0) return null;
      into = rest[i].g || ''; at = target.place === 'above' ? i : i + 1;
    } else if (target.group) {
      var inside = rest.map(function (e, n) { return e.g === target.group ? n : -1; }).filter(function (n) { return n >= 0; });
      if (!inside.length) return null;
      if (target.place === 'into') into = target.group;
      at = target.place === 'below' ? inside[inside.length - 1] + 1 : inside[0];
    }
    var placed = moving.map(function (e) {
      var g = into || (e.g && whole['~' + e.g] ? e.g : '');
      if ((e.g || '') === g) return e;
      var c = Object.assign({}, e); delete c.g; delete c.gn; delete c.gs;
      if (g) { c.g = g; var name = groupName(list, g); if (name) c.gn = name; }
      return c;
    });
    var result = arrange(tidyGroups(rest.slice(0, at).concat(placed, rest.slice(at)).reverse()));
    function sign(a) { return a.map(function (e) { return e.id + ':' + (e.g || ''); }).join(' '); }
    return sign(result) === sign(els) ? null : result;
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
      if (host && (host.type === 'rect' || host.type === 'ellipse' || host.type === 'diamond' || canHold(host))) { host.text = x.text || ''; host.fs = x.fontSize || 20; host.ff = ff; return; }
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
    crop: 'M7 3v14h14M3 7h14v14',
    layers: 'M12 4l9 5-9 5-9-5zM3 14l9 5 9-5', up: 'M12 19V6M6 12l6-6 6 6', down: 'M12 5v13M6 12l6 6 6-6',
    front: 'M5 4h14M12 20V9M7 14l5-5 5 5', backmost: 'M5 20h14M12 4v11M7 10l5 5 5-5', group: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 8h8v8H8z', ungroup: 'M4 4h8v8H4zM12 12h8v8h-8z',
    select: 'M6 4l12 6-5 2-2 5z', hand: 'M8 13V6.5a1.5 1.5 0 013 0V11m0-4.5a1.5 1.5 0 013 0V11m0-3a1.5 1.5 0 013 0v6a6 6 0 01-6 6h-1a6 6 0 01-5-3l-2-4a1.5 1.5 0 012.5-1.5L8 14',
    rect: 'M5 6h14v12H5z', diamond: 'M12 4l8 8-8 8-8-8z', ellipse: 'M12 6c4.4 0 8 2.7 8 6s-3.6 6-8 6-8-2.7-8-6 3.6-6 8-6z',
    arrow: 'M5 12h14M13 6l6 6-6 6', line: 'M5 19L19 5', pen: 'M4 20l4-1 11-11a2 2 0 00-3-3L5 16z', text: 'M6 6h12M12 6v13M9 19h6',
    sticky: 'M5 4h14v10l-6 6H5zM13 20v-6h6', eraser: 'M7 17l-3-3 9-9 6 6-6 6H7zM13 17h7', lock: 'M7 11V8a5 5 0 0110 0M6 11h12v9H6z', unlock: 'M7 11V8a5 5 0 019.6-2M6 11h12v9H6z',
    undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3', redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3',
    menu: 'M4 7h16M4 12h16M4 17h16', more: 'M12 5.5v.01M12 12v.01M12 18.5v.01', library: 'M5 4h4v16H5zM11 4h4v16h-4zM17 6l3 .8-3.6 13.2-3-.8z',
    open: 'M4 7h6l2 2h8v10H4z', save: 'M12 4v10M8 10l4 4 4-4M5 19h14', image: 'M5 5h14v14H5zM8 15l3-4 3 3 2-2 3 3', help: 'M9.5 9.5a2.5 2.5 0 115 0c0 1.7-2.5 2-2.5 4M12 17.5v.01M12 3a9 9 0 100 18 9 9 0 000-18z',
    trash: 'M5 7h14M9 7V5h6v2M7 7l1 13h8l1-13', code: 'M9 7l-5 5 5 5M15 7l5 5-5 5M13.5 5l-3 14', plus: 'M12 5v14M5 12h14', zin: 'M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM15.5 15.5L20 20M7.5 10.5h6M10.5 7.5v6', zout: 'M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM15.5 15.5L20 20M7.5 10.5h6', grid: 'M4 4h16v16H4zM4 12h16M12 4v16', snap: 'M4 4h6v6H4zM14 14h6v6h-6zM10 10l4 4', fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', x: 'M6 6l12 12M18 6L6 18', archive: 'M4 5h16v4H4zM6 9v10h12V9M10 13h4', check: 'M5 12l5 5 9-10', chev: 'M9 6l6 6-6 6', folder: 'M4 6h6l2 2h8v10H4z', folderopen: 'M4 18V6h6l2 2h8M4 18l3-8h14l-3 8z', edit: 'M4 20l4-1 11-11a2 2 0 00-3-3L5 16zM14 7l3 3', back: 'M15 5l-7 7 7 7', copy: 'M8 8h11v12H8zM5 16V4h11', file: 'M7 3h7l4 4v14H7z'
  };
  var TOOLS = [
    ['hand', 'Hand: move the canvas', 'h', 0, 'H'], ['select', 'Selection', 'v', 1, 'V'], ['rect', 'Rectangle', 'r', 2, 'R'], ['diamond', 'Diamond', 'd', 3, 'D'], ['ellipse', 'Ellipse', 'o', 4, 'O'],
    ['arrow', 'Arrow', 'a', 5, 'A'], ['line', 'Line', 'l', 6, 'L'], ['pen', 'Draw', 'p', 7, 'P'], ['text', 'Text', 't', 8, 'T'], ['sticky', 'Sticky note', 's', 9, 'S'], ['code', 'Code block', 'c', -1, 'C'], ['eraser', 'Eraser', 'e', 0, 'E']
  ];
  /* what a board holds, as text to compare; `without` leaves one object out */
  function stateOf(board, without) { return JSON.stringify({ els: without ? board.els.filter(function (e) { return e.id !== without; }) : board.els, links: board.links }); }
  var BGS = { light: ['#ffffff', '#f8f9fa', '#f5faff', '#fffce8', '#fdf8f6'], dark: ['#121212', '#161718', '#13171c', '#181605', '#1b1615'] };
  function ic(name, size) { size = size || 18; return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + ICONS[name] + '"/></svg>'; }

  function Editor(host, opts) {
    this.host = host; this.opts = opts || {};
    this.board = null; this.sel = []; this.tool = 'select'; this.locked = false;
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
      '<div class="cv-island cv-boards-btn"></div>' +
      '<div class="cv-island cv-top" role="toolbar" aria-label="Canvas tools"></div>' +
      '<div class="cv-island cv-tr"></div>' +
      '<div class="cv-panel" aria-label="Style" hidden></div>' +
      '<div class="cv-island cv-bl"></div><div class="cv-island cv-br"></div>' +
      '<div class="cv-island cv-back" hidden></div>' +
      '<div class="cv-drop">Drop an image, or a .excalidrawlib or .excalidraw file</div>' +
      '<input type="file" class="cv-file" accept=".excalidrawlib,.excalidraw,.json,application/json,image/*" multiple hidden aria-label="Import file">';
    host.appendChild(root);
    var q = function (c) { return root.querySelector(c); };
    this.svg = q('svg'); this.menuBtn = q('.cv-menu-btn'); this.topBar = q('.cv-top'); this.tr = q('.cv-tr'); this.panel = q('.cv-panel');
    this.bl = q('.cv-bl'); this.br = q('.cv-br'); this.backBar = q('.cv-back'); this.hint = q('.cv-hint'); this.boardsBtn = q('.cv-boards-btn');
    this.boardsOpen = false; this.boardsEl = null; this.collClosed = (window.WD && window.WD.pref) ? window.WD.pref('wd-cv-coll-closed', {}) : {}; this.renaming = null; this.dragging = null; this.holding = false;
    this.layersOpen = false; this.layersEl = null; this.lyClosed = {}; this.thumbs = {}; this.lyAnchor = ''; this.groupRename = ''; this.lyLabels = {};
    this.assets = {}; this.crop = null; this.cropEl = null;
    var me = this; this.href = function (name) { var a = me.asset(name); return a.state === 'missing' ? false : a.url; };
    this.T.bg = this.bgColor(this.T.dark);
    this.buildBars();
    this.bind();
    this.applyTheme();
    this.loadFonts();
    this.layout();
    function stored(key) { try { return window.localStorage.getItem(key) === '1'; } catch (e) { return false; } }
    if (stored('wd-boards-open') && this.wide) this.showBoards(true);
    if (stored('wd-layers-open') && this.wide) this.showLayers(true);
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
  P.setTheme = function (t) { var n = theme(t); n.bg = this.bgColor(n.dark); if (JSON.stringify(n) === JSON.stringify(this.T)) return; this.T = n; this.applyTheme(); this.buildBars(); this.renderPanel(); this.draw(); if (this.libOpen) this.renderLibrary(); this.retheme(); };
  /* what is open and was drawn in the old colours is drawn again */
  P.retheme = function () {
    if (this.menuKind === 'main') {
      var had = document.activeElement, inMenu = had && had.closest && had.closest('.cv-menu') && this.root.contains(had);
      var act = inMenu && had.getAttribute('data-act'), v = inMenu && had.getAttribute('data-v');
      this.menuKind = ''; this.mainMenu();
      var again = act && this.root.querySelector('.cv-menu [data-act="' + act + '"]' + (v === null ? '' : '[data-v="' + v + '"]'));
      if (again) again.focus({ preventScroll: true });
    }
    if (this.codeBox) this.codeBox.colour();
    var ed = this.editing, e = ed && this.find(ed.id);
    if (e) { ed.el.style.color = styleOf(e, this.T).tc; if (isLinear(e)) ed.el.style.background = this.T.bg; }
  };
  P.setApi = function (api) { this.api = api; this.updateBoardsButton(); this.renderBoards(); };
  P.setBoard = function (b) {
    if (this.board && this.board.id === b.id) { if (this.board !== b) this.reload(b); return; }
    if (this.board) this.leave();
    cleanBoard(b);
    /* a history made before the board changed elsewhere would take that change back */
    var h = this.hists[b.id];
    if (h && h.seen !== stateOf(b)) delete this.hists[b.id];
    this.board = b; this.sel = []; this.editing = null; this.tool = 'select';
    this.zoom = 1; this.px = 0; this.py = 0; this.endCrop();
    var el = this.root.querySelector('.cv-edit'); if (el) el.remove();
    this.retryPictures();
    this.closeMenus(); this.buildBars(); this.renderPanel(); this.draw(); this.updateBg();
  };
  /* before another board is shown: what is being typed is saved to the board it belongs to */
  P.leave = function () {
    var old = this.board, api = this.api;
    var gone = api && api.boards && !api.boards.some(function (x) { return x.id === old.id; });
    if (gone) {
      if ((this.editing && this.editing.el.value !== this.editing.original) || (this.codeBox && this.codeBox.touched())) this.toast('That board was removed elsewhere, so what was being typed on it was not saved.');
      this.editing = null;
    } else {
      if (this.editing) this.commitEdit();
      if (this.codeBox && this.codeBox.touched()) this.codeBox.save();
      if (this.hists[old.id]) this.hists[old.id].seen = this.cur();
    }
    if (this.codeEl) this.closeCode();
  };
  /* The open board arrived afresh, because the data file changed. What is being typed stays, and the
     Undo history stays only if this board is as it was. */
  P.reload = function (b) {
    var ed = this.editing;
    /* the board as this editor last saved it, without a new object that is still being typed */
    var unsaved = ed && ed.isNew ? ed.id : '';
    var last = ed ? ed.before : this.cur();
    cleanBoard(b);
    var same = stateOf(b, unsaved) === stateOf(JSON.parse(last), unsaved);
    /* a board arriving while an item is being dragged must not drop the drag or put the item back: carry the moved items over */
    this.lastDrag = this.drag;
    var mv = this.drag && this.drag.kind === 'move' && this.drag.moved && this.drag.items ? this.drag.items.map(function (it) { return { id: it.el.id, ox: it.ox, oy: it.oy, x: it.el.x, y: it.el.y }; }) : null;
    this.board = b; this.drag = null; this.nudged = false;
    if (mv) {
      var self2 = this, keep = this.lastDrag;
      keep.items = mv.map(function (m) { var e = self2.find(m.id); if (!e) return null; e.x = m.x; e.y = m.y; return { el: e, ox: m.ox, oy: m.oy }; }).filter(Boolean);
      this.drag = keep;
    }
    if (!same) delete this.hists[b.id];
    var ids = {}; b.els.forEach(function (e) { ids[e.id] = 1; }); this.sel = this.sel.filter(function (i) { return ids[i]; });
    if (ed) this.followEdit(ed, same);
    if (this.codeBox) this.codeBox.reload();
    this.retryPictures();
    this.refreshBars(); this.renderPanel(); this.draw();
  };
  /* points the open text box at the board that has just arrived */
  P.followEdit = function (ed, same) {
    var e = this.find(ed.id), typed = ed.el.value, touched = typed !== ed.original;
    if (!e) {
      if (!same && (!touched || !typed.trim())) { this.editing = null; ed.el.remove(); return; }
      /* the object was removed elsewhere, or was never saved: it comes back with what was typed */
      if (!same) { ed.before = this.cur(); ed.original = ''; ed.isNew = false; }
      e = this.add(JSON.parse(JSON.stringify(ed.keep)));
      if (!same) e.text = '';
    } else if (!same) {
      /* Undo returns to what is on the board now */
      ed.before = this.cur(); ed.original = e.text || ''; ed.isNew = false; ed.keep = JSON.parse(JSON.stringify(e));
      if (!touched) typed = ed.el.value = ed.original;
    }
    if (e.type === 'text') { e.text = typed; this.fitText(e); }
    ed.size();
  };

  /* ----- toolbars ----- */
  P.buildBars = function () {
    var self = this, h = '';
    this.menuBtn.innerHTML = '<button class="cv-b cv-icon-btn' + (this.menuKind === 'main' ? ' on' : '') + '" data-act="mainmenu" title="Menu" aria-label="Main menu" aria-haspopup="menu" aria-expanded="' + (this.menuKind === 'main') + '">' + ic('menu', 20) + '</button>';
    h += '<button class="cv-b' + (this.locked ? ' on' : '') + '" data-act="lock" title="Keep the selected tool active after drawing (Q)" aria-label="Keep tool active" aria-pressed="' + this.locked + '">' + ic(this.locked ? 'lock' : 'unlock') + '</button><span class="cv-sep"></span>';
    TOOLS.forEach(function (t) { h += '<button class="cv-b' + (self.tool === t[0] ? ' on' : '') + '" data-tool="' + t[0] + '" title="' + t[1] + ' — ' + t[4] + ' or ' + t[3] + '" aria-label="' + t[1] + '" aria-pressed="' + (self.tool === t[0]) + '">' + ic(t[0]) + '<sub>' + t[4] + '</sub></button>'; });
    [['zoomout', 'Magnifier −: drag over an area to zoom out to it, or click to zoom out (Z, Alt flips)', 'Magnifier: zoom out from an area', 'zout'], ['zoomin', 'Magnifier +: drag over an area to zoom in to it, or click to zoom in (Z, Alt flips)', 'Magnifier: zoom in to an area', 'zin']].forEach(function (m) { h += '<button class="cv-b cv-b-sm' + (self.tool === m[0] ? ' on' : '') + '" data-tool="' + m[0] + '" title="' + m[1] + '" aria-label="' + m[2] + '" aria-pressed="' + (self.tool === m[0]) + '">' + ic(m[3], 18) + '<sub>Z</sub></button>'; });
    h += '<span class="cv-sep"></span><button class="cv-b' + (this.menuKind === 'more' ? ' on' : '') + '" data-act="more" title="More options" aria-label="More options" aria-haspopup="menu">' + ic('more') + '</button>';
    this.topBar.innerHTML = h;
    this.tr.innerHTML = '<button class="cv-primary" data-act="exportmenu" aria-haspopup="menu">Export</button><button class="cv-b cv-icon-btn' + (this.layersOpen ? ' on' : '') + '" data-act="layers" title="Layers: order, group and duplicate" aria-label="Layers" aria-pressed="' + !!this.layersOpen + '">' + ic('layers', 20) + '</button><button class="cv-b cv-icon-btn' + (this.libOpen ? ' on' : '') + '" data-act="library" title="Library: reuse shapes from .excalidrawlib files" aria-label="Library" aria-pressed="' + this.libOpen + '">' + ic('library', 20) + '</button>';
    var hs = this.hist();
    this.bl.innerHTML = '<div class="cv-group"><button class="cv-b" data-act="zoomout" title="Zoom out (Ctrl -)" aria-label="Zoom out">' + ic('plus', 16).replace('M12 5v14M5 12h14', 'M5 12h14') + '</button><button class="cv-t" data-act="zoomreset" title="Reset zoom (Ctrl 0)">' + Math.round(this.zoom * 100) + '%</button><button class="cv-b" data-act="zoomin" title="Zoom in (Ctrl +)" aria-label="Zoom in">' + ic('plus', 16) + '</button></div>' +
      '<div class="cv-group"><button class="cv-b" data-act="undo" title="Undo (Ctrl Z)" aria-label="Undo"' + (hs.past.length ? '' : ' disabled') + '>' + ic('undo') + '</button><button class="cv-b" data-act="redo" title="Redo (Ctrl Shift Z)" aria-label="Redo"' + (hs.future.length ? '' : ' disabled') + '>' + ic('redo') + '</button></div>';
    this.br.innerHTML = '<button class="cv-b cv-icon-btn" data-act="help" title="Help and shortcuts (?)" aria-label="Help and shortcuts">' + ic('help', 20) + '</button>';
    this.backBar.innerHTML = '<button class="cv-t cv-back-btn" data-act="fit">Scroll back to content</button>';
    this.root.classList.toggle('cv-side-open', !!(this.libOpen || this.layersOpen));
    this.root.classList.toggle('cv-boards-open', !!this.boardsOpen);
    this.updateBoardsButton();
    this.fitToolbar();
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
  P.find = function (id) { return this.board ? this.board.els.filter(function (e) { return e.id === id; })[0] : undefined; };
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
    var drawing = tool !== 'select' && tool !== 'hand' && tool !== 'eraser' && tool !== 'zoomin' && tool !== 'zoomout';
    if (!els.length && !drawing) { this.panel.hidden = true; return; }
    var self = this, isText = (els.length ? els.every(function (e) { return e.type === 'text'; }) : tool === 'text');
    var hasFill = els.length ? els.some(function (e) { return SHAPES[e.type]; }) : (tool === 'rect' || tool === 'ellipse' || tool === 'diamond' || tool === 'sticky');
    var hasText = els.length ? els.some(function (e) { return e.type === 'text' || SHAPES[e.type] || (canHold(e) && e.text); }) : (tool === 'text' || hasFill);
    var hasStroke = !(els.length && els.every(function (e) { return e.type === 'sticky'; }));
    var linear = els.length ? els.every(isLinear) : (tool === 'line' || tool === 'arrow' || tool === 'pen');
    var isCode = els.length ? els.every(function (e) { return e.type === 'code'; }) : tool === 'code';
    var isImage = els.length > 0 && els.every(function (e) { return e.type === 'image'; });
    if (isCode || isImage) { hasStroke = false; hasFill = false; hasText = false; isText = false; linear = false; }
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
    if (!isCode && !isImage && (!isText || linear)) {
      h += '<div><h4>Stroke width</h4>' + opts('sw', [[1, 'Thin', 'Thin'], [2, 'Bold', 'Bold'], [4, 'Extra', 'Extra bold']], this.val('sw', 1.5)) + '</div>';
      h += '<div><h4>Stroke style</h4>' + opts('dash', [['solid', 'Solid', 'Solid'], ['dashed', 'Dashed', 'Dashed'], ['dotted', 'Dotted', 'Dotted']], this.val('dash', 'solid')) + '</div>';
      var arrows = els.filter(function (e) { return e.type === 'arrow'; }), offerHeads = els.length ? arrows.length > 0 : tool === 'arrow';
      var heads = !offerHeads ? '' : opts('heads', [['one', '→ One end', 'Arrowhead at one end'], ['both', '↔ Both ends', 'Arrowheads at both ends']], this.headsValue(arrows)).replace('cv-row', 'cv-row cv-heads');
      if (tool !== 'pen' || els.length) h += '<div><h4>Edges</h4>' + opts('rough', [[0, 'Clean', 'Architect (clean)'], [1, 'Sketch', 'Artist (sketchy)'], [2, 'Rough', 'Cartoonist (very rough)']], this.val('rough', 0)) + heads + '</div>';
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
      var bx = els.length === 1 && canBend(els[0]) ? els[0] : null;
      if (bx) { var pi = this.pickIndex(bx), canRm = pi > 0 && pi < bx.pts.length - 1; h += '<div><h4>Bends' + (bendsOf(bx) ? ' (' + bendsOf(bx) + ')' : '') + '</h4><div class="cv-row"><button class="cv-op" data-act="addbend" aria-label="Add a bend to this arrow" title="Add a bend (B)">Add bend</button><button class="cv-op" data-act="rmbend" aria-label="Remove the chosen bend" title="Remove the chosen bend (Delete)"' + (canRm ? '' : ' disabled') + '>Remove bend</button></div></div>'; }
      h += '<div><h4>Actions</h4><div class="cv-row"><button class="cv-op" data-act="dup" title="Duplicate (Ctrl D)">Duplicate</button><button class="cv-op danger" data-act="del" title="Delete (Del)">Delete</button></div></div>';
    }
    this.panel.innerHTML = h; this.panel.hidden = false; this.fixBg(this.panel);
  };

  /* ----- history and saving ----- */
  P.hist = function () { var id = this.board ? this.board.id : '_'; return this.hists[id] || (this.hists[id] = { past: [], future: [] }); };
  P.cur = function () { return JSON.stringify({ els: this.board.els, links: this.board.links }); };
  P.snap = function () { var h = this.hist(); h.past.push(this.cur()); if (h.past.length > 100) h.past.shift(); h.future = []; this.refreshBars(); };
  P.restore = function (str) { var o = JSON.parse(str); this.board.els = o.els; this.board.links = o.links; var ids = {}; o.els.forEach(function (e) { ids[e.id] = 1; }); this.sel = this.sel.filter(function (i) { return ids[i]; }); };
  P.undo = function () { var h = this.hist(); if (!h.past.length) return; h.future.push(this.cur()); this.restore(h.past.pop()); this.changed(); };
  P.redo = function () { var h = this.hist(); if (!h.future.length) return; h.past.push(this.cur()); this.restore(h.future.pop()); this.changed(); };
  P.changed = function () { settle(this.board.els); if (this.opts.onChange) this.opts.onChange(); this.refreshBars(); this.renderPanel(); this.draw(); };
  P.toast = function (msg) {
    var old = this.root.querySelector('.cv-toast'); if (old) old.remove();
    var t = document.createElement('div'); t.className = 'cv-toast'; t.setAttribute('role', 'status'); t.textContent = msg; this.root.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.remove(); }, 2600);
  };

  /* ----- coordinates ----- */
  P.world = function (ev) { var r = this.svg.getBoundingClientRect(); return { x: (ev.clientX - r.left - this.px) / this.zoom, y: (ev.clientY - r.top - this.py) / this.zoom }; };
  P.screen = function (x, y) { return { x: x * this.zoom + this.px, y: y * this.zoom + this.py }; };
  P.sn = function (v) { return this.snapOn ? Math.round(v / GRID) * GRID : v; };
  /* how fast zooming goes: 1 is the usual speed; kept on this computer */
  P.zoomSens = function () { var v = window.WD && window.WD.pref ? window.WD.pref('wd-cv-zoom-sens', 1, 0.25, 3) : 1; return typeof v === 'number' && isFinite(v) ? clamp(v, 0.25, 3) : 1; };
  P.zoomStep = function (dir) { var f = 1 + 0.2 * this.zoomSens(); return dir > 0 ? this.zoom * f : this.zoom / f; };
  P.setZoom = function (z, cx, cy) {
    z = clamp(z, 0.1, 4);
    var r = this.svg.getBoundingClientRect();
    if (cx === undefined) { cx = r.width / 2; cy = r.height / 2; }
    var wx = (cx - this.px) / this.zoom, wy = (cy - this.py) / this.zoom;
    this.zoom = z; this.px = cx - wx * z; this.py = cy - wy * z;
    this.updateBg(); this.refreshBars(); this.draw();
  };
  /* the magnifier: the dragged box (board units) fills the view, or, zooming out, the view shrinks into the box */
  P.zoomToArea = function (x0, y0, x1, y1, out) {
    var r = this.svg.getBoundingClientRect(), w = Math.max(Math.abs(x1 - x0), 1), h = Math.max(Math.abs(y1 - y0), 1);
    var z = out ? this.zoom * Math.min(w * this.zoom / r.width, h * this.zoom / r.height) : Math.min(r.width / w, r.height / h) * 0.96;
    z = clamp(z, 0.1, 4);
    var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    this.zoom = z; this.px = r.width / 2 - cx * z; this.py = r.height / 2 - cy * z;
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
  P.sceneSvg = function (els, links, editingId, pictures) {
    var T = this.T, defs = {}, body = '', byId = {};
    els.forEach(function (e) { byId[e.id] = e; });
    var href = pictures || this.href;
    els.forEach(function (e) { body += renderEl(e, T, editingId, defs, href); });
    (links || []).forEach(function (l) {
      var a = byId[l[0]], b = byId[l[1]]; if (!a || !b) return;
      var g = linkGeom(a, b, l[2]), tl = linkTail(g), col = T.ink, w = 1.8;
      body += '<path d="' + linkPath(g) + '" fill="none" stroke="' + col + '" stroke-width="' + w + '" stroke-linecap="round"/><path d="' + arrowHead(tl[0], tl[1], g[2], g[3], 13) + '" fill="none" stroke="' + col + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"/>';
    });
    var d = '<defs><filter id="cvShadow" x="-10%" y="-10%" width="130%" height="130%"><feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="#000" flood-opacity="0.12"/></filter>' + Object.keys(defs).map(function (k) { return defs[k]; }).join('') + '</defs>';
    return { defs: d, body: body };
  };
  P.paint = function () {
    if (!this.board) return;
    if (this.editing && this.editing.size) this.editing.size();
    settle(this.board.els);
    var z = this.zoom, sc = this.sceneSvg(this.board.els, this.board.links, this.editing && this.editing.id), ov = '';
    var sels = this.selEls();
    var inGroup = {}, gdone = {};
    sels.forEach(function (e) { if (e.g) { var all = this.board.els.filter(function (x) { return x.g === e.g; }); if (all.every(function (x) { return this.sel.indexOf(x.id) >= 0; }, this)) { inGroup[e.id] = 1; if (!gdone[e.g]) { gdone[e.g] = 1; var gb = union(all); ov += '<rect x="' + f(gb.x - 7) + '" y="' + f(gb.y - 7) + '" width="' + f(gb.w + 14) + '" height="' + f(gb.h + 14) + '" rx="' + f(4 / z) + '" fill="none" stroke="' + ACCENT + '" stroke-width="' + f(1.4 / z) + '" stroke-dasharray="' + (all[0].gs === 'library' ? f(2 / z) + ' ' + f(3 / z) : f(7 / z) + ' ' + f(4 / z)) + '"/>'; } } } }, this);
    sels.forEach(function (e) { if (inGroup[e.id]) return; var b = bb(e); ov += '<rect x="' + f(b.x - 4) + '" y="' + f(b.y - 4) + '" width="' + f(b.w + 8) + '" height="' + f(b.h + 8) + '" fill="none" stroke="' + ACCENT + '" stroke-width="' + f(1 / z) + '" stroke-dasharray="' + f(4 / z) + ' ' + f(3 / z) + '"/>'; });
    var hs = this.handles();
    hs.forEach(function (hd) { if (hd.chosen) ov += '<circle class="cv-chosen" cx="' + f(hd.x) + '" cy="' + f(hd.y) + '" r="' + f(9 / z) + '" fill="none" stroke="' + ACCENT + '" stroke-width="' + f(2 / z) + '"/>'; ov += hd.round ? '<circle cx="' + f(hd.x) + '" cy="' + f(hd.y) + '" r="' + f(5 / z) + '" fill="' + (hd.bend ? ACCENT : '#fff') + '" stroke="' + ACCENT + '" stroke-width="' + f(1.5 / z) + '"/>' : '<rect x="' + f(hd.x - 4 / z) + '" y="' + f(hd.y - 4 / z) + '" width="' + f(8 / z) + '" height="' + f(8 / z) + '" rx="' + f(1.5 / z) + '" fill="#fff" stroke="' + ACCENT + '" stroke-width="' + f(1.5 / z) + '"/>'; });
    if (this.bendHint && this.tool === 'select' && !this.drag && this.bendEl()) ov += '<circle class="cv-bendhint" cx="' + f(this.bendHint.x) + '" cy="' + f(this.bendHint.y) + '" r="' + f(4 / z) + '" fill="' + ACCENT + '" fill-opacity="0.45" stroke="none"/>';
    var d = this.drag;
    /* what the tip being drawn or dragged will hold */
    if (d && d.hover) d.hover.forEach(function (hold) {
      var t = this.board.els.filter(function (e) { return e.id === hold.id; })[0]; if (!t) return;
      var tb = bb(t), shape = SHAPES[t.type] ? cleanPath(t) : 'M' + f(t.x) + ' ' + f(t.y) + 'h' + f(t.w) + 'v' + f(t.h) + 'h' + f(-t.w) + 'Z';
      ov += '<path class="cv-holding" d="' + shape + '"' + (t.a ? ' transform="rotate(' + f(t.a * 180 / Math.PI) + ' ' + f(tb.x + tb.w / 2) + ' ' + f(tb.y + tb.h / 2) + ')"' : '') + ' fill="none" stroke="' + ACCENT + '" stroke-opacity="0.55" stroke-width="' + f(4 / z) + '"/>';
      if (hold.u !== undefined) { var at = pinPoint(t, hold); ov += '<circle class="cv-pin" cx="' + f(at[0]) + '" cy="' + f(at[1]) + '" r="' + f(6 / z) + '" fill="' + ACCENT + '"/>'; }
    }, this);
    if (d && d.kind === 'marquee' && d.moved) { ov += '<rect x="' + f(Math.min(d.x0, d.x1)) + '" y="' + f(Math.min(d.y0, d.y1)) + '" width="' + f(Math.abs(d.x1 - d.x0)) + '" height="' + f(Math.abs(d.y1 - d.y0)) + '" fill="' + ACCENT + '" fill-opacity="0.08" stroke="' + ACCENT + '" stroke-width="' + f(1 / z) + '"/>'; }
    if (d && d.kind === 'zoomrect' && d.moved) { ov += '<rect x="' + f(Math.min(d.x0, d.x1)) + '" y="' + f(Math.min(d.y0, d.y1)) + '" width="' + f(Math.abs(d.x1 - d.x0)) + '" height="' + f(Math.abs(d.y1 - d.y0)) + '" fill="' + ACCENT + '" fill-opacity="0.10" stroke="' + ACCENT + '" stroke-width="' + f(1.5 / z) + '" stroke-dasharray="' + f(6 / z) + ' ' + f(4 / z) + '"/>'; }
    this.svg.innerHTML = sc.defs + '<g transform="translate(' + f(this.px) + ' ' + f(this.py) + ') scale(' + z + ')">' + sc.body + ov + '</g>';
    var cur = this.space || this.tool === 'hand' ? (d && d.kind === 'pan' ? 'grabbing' : 'grab') : this.tool === 'select' ? (this.hoverCur || 'default') : this.tool === 'eraser' ? 'cell' : this.tool === 'zoomin' ? (this.altDown ? 'zoom-out' : 'zoom-in') : this.tool === 'zoomout' ? (this.altDown ? 'zoom-in' : 'zoom-out') : 'crosshair';
    this.svg.style.cursor = cur;
    this.updateOverlays();
    this.renderLayers();
  };
  P.handles = function () {
    var els = this.selEls(); if (!els.length || (this.drag && this.drag.kind === 'move') || this.editing) return [];
    if (els.length === 1 && (els[0].type === 'line' || els[0].type === 'arrow') && els[0].pts.length >= 2) {
      var e = els[0], n = e.pts.length, p0 = e.pts[0], p1 = e.pts[n - 1], mid = e.cp ? qpt([0, 0], e.cp, p1, 0.5) : [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2], pk = this.pickIndex(e), out = [];
      /* bends first, so one dropped on an end can still be picked up; the curve handle only while there are no bends */
      for (var bi = n - 2; bi >= 1; bi--) out.push({ id: 'b' + bi, i: bi, x: e.x + e.pts[bi][0], y: e.y + e.pts[bi][1], round: true, bend: true, bendpt: true, chosen: pk === bi });
      out.push({ id: 'p0', x: e.x + p0[0], y: e.y + p0[1], round: true, chosen: pk === 0 }, { id: 'p1', x: e.x + p1[0], y: e.y + p1[1], round: true, chosen: pk === n - 1 });
      if (n === 2) out.push({ id: 'cp', x: e.x + mid[0], y: e.y + mid[1], round: true, bend: true });
      return out;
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
    if (type === 'arrow' && d.ah0) e.ah0 = d.ah0;
    return e;
  };
  P.add = function (e) { this.board.els.push(e); return e; };
  P.select = function (ids) { this.sel = ids; this.renderPanel(); this.draw(); };
  P.setTool = function (t) {
    if (this.editing) this.commitEdit();
    this.tool = t; if (t !== 'select') { this.sel = []; }
    this.refreshBars(); this.renderPanel(); this.draw();
  };
  P.afterCreate = function (e) {
    if (!this.locked) this.tool = 'select';
    this.sel = [e.id]; this.refreshBars(); this.renderPanel();
  };
  P.fitText = function (e) {
    if (e.type !== 'text') return;
    var L = layoutText(e, styleOf(e, this.T)); e.w = L.w; e.h = L.h;
  };
  /* ----- code block popup: read the whole block, or edit it ----- */
  P.closeCode = function () { if (this.codeEl) { this.codeEl.remove(); this.codeEl = null; } this.codeBox = null; this.root.focus({ preventScroll: true }); };
  P.codeVars = function (wrap, e) { var C = codeTheme(this.T, e); ['bg', 'bar', 'fg', 'k', 's', 'c', 'n', 'f', 't', 'line', 'dim'].forEach(function (k) { wrap.style.setProperty('--code-' + k, C[k]); }); };
  P.openCode = function (e, mode) {
    var self = this;
    if (this.codeEl) this.codeEl.remove();
    var wrap = document.createElement('div');
    wrap.className = 'cv-modal-wrap'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-label', 'Code block');
    this.codeEl = wrap; this.root.appendChild(wrap);
    /* the block is found by its id each time: the board may arrive afresh while the window is open.
       `kept` is the block as last seen, in case it is removed meanwhile; `opened` is what the window
       started from, to tell whether anything was typed. */
    var id = e.id, kept = JSON.parse(JSON.stringify(e)), opened = null;
    function current() { return self.find(id) || kept; }
    function entered() { var ta = wrap.querySelector('textarea'), sel = wrap.querySelector('[data-m="lang"]'); return ta ? JSON.stringify([ta.value, sel ? sel.value : '']) : null; }
    function touched() { var now = entered(); return now !== null && now !== opened; }
    function render(m) {
      var e = current(), lang = e.lang || 'auto', h = '<div class="cv-modal"><div class="cv-modal-head"><strong>Code block</strong>';
      if (m === 'edit') h += '<select class="cv-sel" data-m="lang" aria-label="Language">' + LANGS.map(function (l) { return '<option value="' + l[0] + '"' + (l[0] === lang ? ' selected' : '') + '>' + l[1] + '</option>'; }).join('') + '</select>';
      else h += '<span class="cv-lang">' + esc(lang === 'auto' ? 'Auto' : langLabel(lang)) + '</span>';
      h += '<select class="cv-sel" data-m="theme" aria-label="Colour theme">' + CODE_THEME_ORDER.map(function (k) { return '<option value="' + (k === 'auto' ? '' : k) + '"' + ((e.cth || '') === (k === 'auto' ? '' : k) ? ' selected' : '') + '>' + codeThemeName(k) + '</option>'; }).join('') + '</select>';
      h += '<span class="cv-grow"></span>';
      if (m === 'edit') h += '<button class="cv-op" data-m="cancel">Cancel</button><button class="cv-op on" data-m="save" title="Ctrl or Cmd + Enter">Save</button>';
      else h += '<button class="cv-op" data-m="copy">Copy</button><button class="cv-op" data-m="edit">Edit</button><button class="cv-op on" data-m="close">Close</button>';
      h += '</div><div class="cv-modal-body">';
      h += m === 'edit' ? '<textarea class="cv-code-ta" data-nospell spellcheck="false" wrap="off" aria-label="Code" placeholder="Paste or type your code here"></textarea>' : '<pre class="cv-code-view" tabindex="0" aria-label="Code, full text"><code>' + (e.text ? codeHtml(e.text, lang) : '<span class="tk-c">Nothing here yet. Choose Edit to add code.</span>') + '</code></pre>';
      wrap.innerHTML = h + '</div></div>';
      self.codeVars(wrap, e);
      var ta = wrap.querySelector('textarea');
      if (ta) { ta.value = e.text || ''; setTimeout(function () { ta.focus(); }, 0); }
      else { var pre = wrap.querySelector('pre'); if (pre) setTimeout(function () { pre.focus(); }, 0); }
      opened = entered();
    }
    function save() {
      var ta = wrap.querySelector('textarea'), sel = wrap.querySelector('[data-m="lang"]'); if (!ta) return;
      var text = ta.value, lang = sel ? sel.value : null;
      self.snap();
      var e = self.find(id) || self.add(JSON.parse(JSON.stringify(kept)));
      e.text = text; if (lang !== null) e.lang = lang; self.pendingNew = null; self.closeCode(); self.changed();
    }
    this.codeBox = {
      touched: touched,
      save: save,
      colour: function () { self.codeVars(wrap, current()); },
      reload: function () {
        var now = self.find(id);
        if (!now) {
          if (touched()) self.toast('This code block was removed elsewhere. Save puts it back.');
          else self.closeCode();
          return;
        }
        kept = JSON.parse(JSON.stringify(now));
        if (!touched()) render(wrap.querySelector('textarea') ? 'edit' : 'view'); else self.codeVars(wrap, now);
      }
    };
    wrap.addEventListener('change', function (ev) {
      var t = ev.target;
      if (t.getAttribute && t.getAttribute('data-m') === 'theme') { self.snap(); var e = current(); e.cth = t.value; self.defaults.cth = t.value; self.codeVars(wrap, e); self.changed(); }
    });
    wrap.addEventListener('click', function (ev) {
      if (ev.target === wrap) { if (!wrap.querySelector('textarea')) self.closeCode(); return; }
      var b = ev.target.closest('[data-m]'); if (!b) return; var a = b.getAttribute('data-m');
      if (a === 'close' || a === 'cancel') self.closeCode();
      else if (a === 'edit') render('edit');
      else if (a === 'save') save();
      else if (a === 'copy') { try { navigator.clipboard.writeText(current().text || '').then(function () { self.toast('Code copied'); }, function () { self.toast('Copy was blocked. Select the text and copy it yourself.'); }); } catch (x) { self.toast('Copy was blocked. Select the text and copy it yourself.'); } }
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
    if (e.type === 'pen' || e.type === 'image') return;
    if (e.type === 'code') { this.openCode(e, 'edit'); return; }
    if (this.editing) this.commitEdit();
    var s = styleOf(e, this.T), b = bb(e), sc = this.screen(b.x, b.y), z = this.zoom, self = this;
    var ta = document.createElement('textarea'); ta.className = 'cv-edit'; ta.value = e.text || ''; ta.setAttribute('aria-label', 'Edit text');
    var onLine = isLinear(e), isShape = !onLine && e.type !== 'text';
    var center = onLine || (isShape && e.type !== 'sticky');
    ta.style.font = (s.fsz * z) + 'px ' + s.font; ta.style.color = s.tc; ta.style.lineHeight = '1.25'; ta.style.textAlign = center ? 'center' : 'left';
    ta.style.left = sc.x + 'px'; ta.style.top = sc.y + 'px';
    ta.style.width = Math.max(isShape ? b.w * z : 120, 40) + 'px'; ta.style.height = (isShape ? b.h * z : s.fsz * 1.25 * z + 4) + 'px';
    ta.style.padding = (e.type === 'sticky' ? 12 * z : isShape ? 0 : 2 * z) + 'px';
    if (onLine) ta.style.background = this.T.bg;
    var ed = this.editing = { id: e.id, el: ta, isNew: !!(this.pendingNew === e.id), before: this.cur(), original: e.text || '', keep: JSON.parse(JSON.stringify(e)) };
    this.root.appendChild(ta);
    function sizeIt() {
      /* found by its id each time: the board may arrive afresh while this is open. The zoom is read each time
         too, so the box follows every zoom and pan (it used to keep the zoom it started with). */
      var el = self.find(ed.id) || e, b = bb(el), sc = self.screen(b.x, b.y), z = self.zoom;
      ta.style.font = (s.fsz * z) + 'px ' + s.font;
      ta.style.padding = (e.type === 'sticky' ? 12 * z : isShape ? 0 : 2 * z) + 'px';
      if (isShape) { ta.style.width = Math.max(b.w * z, 40) + 'px'; ta.style.height = Math.max(b.h * z, 24) + 'px'; }
      if (!onLine) { ta.style.left = sc.x + 'px'; ta.style.top = sc.y + 'px'; }
      if (el.type === 'text') {
        el.text = ta.value; self.fitText(el);
        ta.style.width = Math.max(el.w * z, 60) + 'px'; ta.style.height = Math.max(el.h * z, 24) + 'px';
      } else if (onLine) {
        /* the box stays centred half way along the line, and covers it while typing */
        var L = layoutText(Object.assign({}, el, { text: ta.value }), s), m = midOf(el), at = self.screen(m[0], m[1]);
        var wide = Math.max(120, L.w * z + 24), high = Math.max(1, L.lines.length) * L.lh * z + 6;
        ta.style.width = wide + 'px'; ta.style.height = high + 'px'; ta.style.left = at.x - wide / 2 + 'px'; ta.style.top = at.y - high / 2 + 'px';
      } else if (center) {
        var lines = ta.value.split('\n').length, lh = s.fsz * 1.25 * z;
        ta.style.paddingTop = Math.max(0, (b.h * z - lines * lh) / 2) + 'px';
      }
    }
    ed.size = sizeIt;
    sizeIt();
    ta.addEventListener('input', sizeIt);
    ta.addEventListener('keydown', function (ev) { ev.stopPropagation(); if (ev.key === 'Escape') { self.commitEdit(); } else if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) { self.commitEdit(); } });
    ta.addEventListener('blur', function () { self.commitEdit(); });
    ta.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
    ta.addEventListener('wheel', function (ev) { self.onWheel(ev); }, { passive: false });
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
    if (isLinear(e) && !val.trim()) val = '';
    /* compared with what editing started from: a text object already holds what was typed */
    var changed = ed.original !== val;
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
    var els = this.selEls(); if (!els.length) return;
    this.snap(); var ids = this.sel.slice();
    this.board.els = this.board.els.filter(function (e) { return ids.indexOf(e.id) < 0; });
    this.board.links = this.board.links.filter(function (l) { return ids.indexOf(l[0]) < 0 && ids.indexOf(l[1]) < 0; });
    this.board.els = tidyGroups(this.board.els);
    this.sel = []; this.changed();
  };
  P.cloneEls = function (els, dx, dy) {
    var map = {}, gmap = {}, out = els.map(function (e) { var c = JSON.parse(JSON.stringify(e)); c.id = uid(); if (c.dk) c.dk = newDk(); c.seed = 1 + Math.floor(Math.random() * 2e9); c.x += dx; c.y += dy; map[e.id] = c.id; if (c.g) { if (!gmap[c.g]) gmap[c.g] = 'g' + uid(); c.g = gmap[c.g]; } return c; });
    rebind(out, map);
    var links = this.board.links.filter(function (l) { return map[l[0]] && map[l[1]]; }).map(function (l) { return [map[l[0]], map[l[1]]].concat(l.slice(2)); });
    return { els: out, links: links };
  };
  /* copies sit just above what they copy. Copying part of a group adds to that group. */
  P.dupSel = function (dx, dy) {
    var els = this.selEls(); if (!els.length) return null;
    var c = this.cloneEls(els, dx === undefined ? 20 : dx, dy === undefined ? 20 : dy), all = this.board.els.slice(), sel = this.sel;
    els.forEach(function (e, i) {
      if (!e.g) return;
      if (!all.every(function (x) { return x.g !== e.g || sel.indexOf(x.id) >= 0; })) c.els[i].g = e.g;
      else if (e.gn) c.els[i].gn = (e.gn + ' copy').slice(0, 80);
    });
    var out = this.board.els.slice();
    els.forEach(function (e, i) { out.splice(out.indexOf(e) + 1, 0, c.els[i]); });
    this.board.els = arrange(out);
    var self = this; c.links.forEach(function (l) { self.board.links.push(l); });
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
    te.text = t; this.fitText(te); this.add(te); this.sel = [te.id]; this.tool = 'select'; this.changed();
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
    this.snap(); var g = 'g' + uid(); els.forEach(function (e) { e.g = g; delete e.gn; delete e.gs; });
    this.board.els = arrange(tidyGroups(this.board.els));
    this.changed(); this.toast('Grouped ' + els.length + ' elements. Ctrl+Shift+G ungroups.');
  };
  P.ungroup = function () {
    var els = this.selEls().filter(function (e) { return e.g; }); if (!els.length) { this.toast('Nothing selected is grouped.'); return; }
    this.snap(); els.forEach(function (e) { delete e.g; delete e.gn; delete e.gs; });
    this.board.els = arrange(tidyGroups(this.board.els));
    this.changed(); this.toast('Ungrouped');
  };
  P.layer = function (mode) {
    if (!this.selEls().length) return;
    var next = stepLayers(this.board.els, this.sel, mode);
    if (next.every(function (e, i) { return e === this.board.els[i]; }, this)) return;
    this.snap(); this.board.els = next; this.changed();
  };
  P.align = function (how) {
    var els = this.selEls(); if (els.length < 2) return; this.snap(); var u = union(els);
    loosen(this.board.els, this.sel);
    els.forEach(function (e) {
      var b = bb(e), dx = 0, dy = 0;
      if (how === 'l') dx = u.x - b.x; if (how === 'r') dx = u.x + u.w - (b.x + b.w); if (how === 'c') dx = u.x + u.w / 2 - (b.x + b.w / 2);
      if (how === 't') dy = u.y - b.y; if (how === 'b') dy = u.y + u.h - (b.y + b.h); if (how === 'm') dy = u.y + u.h / 2 - (b.y + b.h / 2);
      e.x += dx; e.y += dy;
    });
    this.changed();
  };
  /* 'one' or 'both' for the arrows given, or for the next arrow drawn; '' when they differ */
  P.headsValue = function (arrows) {
    if (!arrows.length) return this.defaults.ah0 ? 'both' : 'one';
    var both = arrows.filter(function (e) { return e.ah0; }).length;
    return both === arrows.length ? 'both' : both ? '' : 'one';
  };
  P.setHeads = function (v) {
    var both = v === 'both', arrows = this.selEls().filter(function (e) { return e.type === 'arrow'; });
    this.defaults.ah0 = both ? 'arrow' : '';
    if (!arrows.length) { this.renderPanel(); return; }
    this.snap();
    arrows.forEach(function (e) { e.ah0 = both ? e.ah0 || 'arrow' : ''; if (e.ah1 === '') e.ah1 = 'arrow'; });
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
  /* an older connector turns into an ordinary arrow, which can be written on, styled and re-attached */
  P.adopt = function (i) {
    var b = this.board, l = b.links[i], byId = {}; b.els.forEach(function (e) { byId['~' + e.id] = e; });
    var arrow = adoptLink(l, byId['~' + l[0]], byId['~' + l[1]]);
    this.snap(); b.links.splice(i, 1); b.els.push(arrow);
    return arrow;
  };
  /* what a line’s tip at p would hold; Shift, Ctrl or Cmd draws without attaching */
  P.holdAt = function (ev, x, y, ox, oy) { return ev.shiftKey || ev.ctrlKey || ev.metaKey ? null : bindingAt(this.board.els, x, y, ox, oy, 12 / this.zoom); };
  /* ----- bends: choosing, adding, moving and removing the points between the ends of a line or arrow ----- */
  P.bendEl = function () { var els = this.selEls(); return els.length === 1 && canBend(els[0]) ? els[0] : null; };
  /* index of the chosen point (0 is the start, the last is the end), or -1 */
  P.pickIndex = function (e) { return this.pick && e && this.pick.id === e.id && this.pick.i >= 0 && this.pick.i < e.pts.length ? this.pick.i : -1; };
  P.pickedBend = function () { var e = this.bendEl(), i = e ? this.pickIndex(e) : -1; return e && i > 0 && i < e.pts.length - 1 ? { el: e, i: i } : null; };
  P.setPick = function (e, i) {
    this.pick = i === null ? null : { id: e.id, i: i };
    if (this.pick) { var n = e.pts.length; this.toast(i === 0 ? 'Start' : i === n - 1 ? 'End' : 'Bend ' + i + ' of ' + (n - 2)); }
    this.renderPanel(); this.draw();
  };
  /* add a bend at x, y on the selected line; false at the limit */
  P.addBendAt = function (x, y) {
    var e = this.bendEl(); if (!e) return false;
    var before = JSON.stringify([e.pts, e.cp, e.bow, e.smooth]);
    this.snap();
    var i = bendInsert(e, x, y, this.board.els);
    if (i < 0) { this.hist().past.pop(); this.refreshBars(); this.toast('An arrow can have up to ' + MAX_BENDS + ' bends.'); return false; }
    settle(this.board.els);
    this.justBent = { id: e.id, before: before, t: Date.now() };
    this.pick = { id: e.id, i: i };
    this.changed(); this.renderPanel(); this.toast('Bend ' + i + ' of ' + (e.pts.length - 2));
    return true;
  };
  /* the bend the first click of a double-click added is taken back, so the second can edit the words */
  P.undoJustBent = function () {
    var jb = this.justBent; this.justBent = null;
    if (!jb || Date.now() - jb.t > 600) return false;
    var e = this.board.els.filter(function (x) { return x.id === jb.id; })[0]; if (!e) return false;
    var old = JSON.parse(jb.before); e.pts = old[0]; ['cp', 'bow', 'smooth'].forEach(function (k, n) { if (old[n + 1] === undefined || old[n + 1] === null) delete e[k]; else e[k] = old[n + 1]; });
    resync(e, this.board.els); settle(this.board.els); this.hist().past.pop(); this.pick = null; this.changed(); this.renderPanel();
    return true;
  };
  P.removeBend = function (e, i) {
    if (!(i > 0 && i < e.pts.length - 1)) return false;
    this.snap(); bendRemove(e, i, this.board.els); settle(this.board.els);
    this.pick = null; this.changed(); this.renderPanel(); this.toast('Bend removed');
    return true;
  };
  /* B: a bend in the middle of the piece after the chosen point, or of the longest piece when none is chosen */
  P.addBendKey = function () {
    var e = this.bendEl(); if (!e) return;
    var n = e.pts.length, k = this.pickIndex(e), a, best = -1;
    if (k >= 0) a = k >= n - 1 ? n - 2 : k;
    else for (var j = 0; j < n - 1; j++) { var l = Math.hypot(e.pts[j + 1][0] - e.pts[j][0], e.pts[j + 1][1] - e.pts[j][1]); if (l > best) { best = l; a = j; } }
    var mid = e.cp && n === 2 ? qpt([0, 0], e.cp, e.pts[1], 0.5) : [(e.pts[a][0] + e.pts[a + 1][0]) / 2, (e.pts[a][1] + e.pts[a + 1][1]) / 2];
    this.justBent = null; this.addBendAt(e.x + mid[0], e.y + mid[1]);
  };
  /* what the pointer is over, for the cursor and the dot that shows where a click would add a bend */
  P.hover = function (ev) {
    if (this.tool !== 'select') return;
    var e = this.bendEl(), hint = null, cur = '';
    if (e) {
      var p = this.world(ev), hd = this.handleAt(p);
      if (hd && hd.bendpt) cur = 'grab';
      else if (!hd) { var ht = this.bendClickHit(e, p); if (ht) { hint = ht; cur = 'copy'; } }
    }
    var moved = !!hint !== !!this.bendHint || (hint && this.bendHint && (Math.abs(hint.x - this.bendHint.x) > 0.5 || Math.abs(hint.y - this.bendHint.y) > 0.5));
    this.bendHint = hint;
    if (cur !== (this.hoverCur || '')) { this.hoverCur = cur; this.svg.style.cursor = cur || 'default'; }
    if (moved) this.draw();
  };
  /* where on the line of e a click at p would add a bend; null near an end or a bend, or off the line */
  P.bendClickHit = function (e, p) {
    var ht = lineHit(e, p.x, p.y, 4 / this.zoom + (e.sw || 2) / 2 + 2); if (!ht) return null;
    var far = 14 / this.zoom;
    for (var i = 0; i < e.pts.length; i++) if (Math.hypot(ht.x - (e.x + e.pts[i][0]), ht.y - (e.y + e.pts[i][1])) < far) return null;
    return ht;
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
    if (ev.button === 0 && tool === 'select' && ld && now - ld.t < 350 && Math.hypot(ev.clientX - ld.x, ev.clientY - ld.y) < 6) { this.lastDown = null; this.undoJustBent(); this.onDbl(ev); return; }
    if (ev.button === 1 || this.space || tool === 'hand') { this.drag = { kind: 'pan', sx: ev.clientX, sy: ev.clientY, ox: this.px, oy: this.py }; this.draw(); return; }
    if (tool === 'zoomin' || tool === 'zoomout') {
      if (ev.button !== 0) return;
      this.drag = { kind: 'zoomrect', x0: p.x, y0: p.y, x1: p.x, y1: p.y, sx: ev.clientX, sy: ev.clientY, moved: false, out: (tool === 'zoomout') !== !!ev.altKey };
      return;
    }
    if (tool === 'select') {
      var hd = this.handleAt(p);
      this.pendingAdd = null; this.justBent = null;
      if (!hd) { var be0 = this.bendEl(); if (be0 && !ev.shiftKey && ev.button === 0) { var bh = this.bendClickHit(be0, p); if (bh) this.pendingAdd = { id: be0.id, x: bh.x, y: bh.y }; } }
      if (hd) {
        var els = this.selEls();
        if (hd.bendpt) { this.pick = { id: els[0].id, i: hd.i }; this.drag = { kind: 'bendpt', el: els[0], i: hd.i, orig: JSON.stringify(els[0].pts), moved: false, snapped: false }; this.renderPanel(); this.draw(); return; }
        if (hd.id === 'p0' || hd.id === 'p1') { this.pick = { id: els[0].id, i: hd.id === 'p0' ? 0 : els[0].pts.length - 1 }; this.renderPanel(); }
        if (hd.id === 'cp') { this.snap(); this.drag = { kind: 'bend', el: els[0], moved: true, cx: ev.clientX, cy: ev.clientY, hx: hd.x, hy: hd.y, still: true }; return; }
        if (hd.round) { this.snap(); this.drag = { kind: 'ep', which: hd.id, el: els[0], moved: true }; return; }
        this.snap();
        this.drag = { kind: 'resize', h: hd.id, box: union(els), orig: els.map(function (e) { return { el: e, x: e.x, y: e.y, w: e.w, h: e.h, fs: e.type === 'text' ? styleOf(e, self.T).fsz : 0, pts: e.pts ? JSON.parse(JSON.stringify(e.pts)) : null, cp: e.cp ? e.cp.slice() : null }; }), moved: true };
        return;
      }
      var hit = this.topHit(p, tol);
      if (hit && !ev.shiftKey && codeMoreHit(hit, p.x, p.y)) { this.sel = [hit.id]; this.renderPanel(); this.draw(); this.openCode(hit, 'view'); return; }
      if (hit) {
        if (ev.shiftKey) {
          var members = (ev.metaKey || ev.ctrlKey) ? [hit.id] : this.groupIds([hit.id]), already = this.sel.indexOf(hit.id) >= 0;
          if (already) this.sel = this.sel.filter(function (x) { return members.indexOf(x) < 0; }); else members.forEach(function (x) { if (this.sel.indexOf(x) < 0) this.sel.push(x); }, this);
          this.renderPanel(); this.draw(); return;
        }
        if (this.sel.indexOf(hit.id) < 0) { this.sel = (ev.metaKey || ev.ctrlKey) ? [hit.id] : this.groupIds([hit.id]); this.renderPanel(); }
        var dup = ev.altKey; var els2 = this.selEls();
        this.drag = { kind: 'move', sx: p.x, sy: p.y, items: null, moved: false, dup: dup, hit: hit };
        this.draw(); return;
      }
      var li = this.linkHit(p, tol);
      if (li >= 0) { this.sel = [this.adopt(li).id]; this.changed(); return; }
      if (!ev.shiftKey) { this.sel = []; this.renderPanel(); }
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
    this.drag = { kind: 'create', tool: tool, x0: this.sn(p.x), y0: this.sn(p.y), rx: p.x, ry: p.y, el: null, moved: false, snapped: false };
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
    var d = this.drag; if (!d) { this.hover(ev); return; }
    var p = this.world(ev);
    if (d.kind === 'bendpt') {
      var e0 = d.el, tx = this.sn(p.x), ty = this.sn(p.y);
      if (!d.moved && Math.abs(p.x - (e0.x + e0.pts[d.i][0])) + Math.abs(p.y - (e0.y + e0.pts[d.i][1])) < 2 / this.zoom) return;
      if (!d.snapped) { this.snap(); d.snapped = true; }
      if (ev.shiftKey) { var q0 = bendSnap(e0, d.i, p.x, p.y, 8 / this.zoom); tx = q0[0]; ty = q0[1]; }
      d.moved = true;
      bendMove(e0, d.i, tx, ty, this.board.els); settle(this.board.els);
      this.draw(); return;
    }
    if (this.pendingAdd && d.kind === 'move' && Math.hypot(ev.clientX - (this.lastDown ? this.lastDown.x : ev.clientX), ev.clientY - (this.lastDown ? this.lastDown.y : ev.clientY)) > 4) this.pendingAdd = null;
    if (d.kind === 'pan') { this.px = d.ox + ev.clientX - d.sx; this.py = d.oy + ev.clientY - d.sy; this.updateBg(); this.draw(); return; }
    if (d.kind === 'zoomrect') { d.x1 = p.x; d.y1 = p.y; if (Math.hypot(ev.clientX - d.sx, ev.clientY - d.sy) > 5) d.moved = true; if (d.moved) this.draw(); return; }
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
        loosen(this.board.els, this.sel);
        d.items = this.selEls().map(function (e) { return { el: e, ox: e.x, oy: e.y }; });
      }
      var self = this;
      d.items.forEach(function (it) { it.el.x = self.sn(it.ox + dx); it.el.y = self.sn(it.oy + dy); });
      this.draw(); return;
    }
    if (d.kind === 'resize') {
      if (!d.loose) { d.loose = true; loosen(this.board.els, this.sel); }
      var b = d.box, h = d.h, nx = b.x, ny = b.y, nr = b.x + b.w, nb = b.y + b.h;
      var px = this.sn(p.x), py = this.sn(p.y);
      if (h.indexOf('w') >= 0) nx = Math.min(px, nr - 8); if (h.indexOf('e') >= 0) nr = Math.max(px, nx + 8);
      if (h.indexOf('n') >= 0) ny = Math.min(py, nb - 8); if (h.indexOf('s') >= 0) nb = Math.max(py, ny + 8);
      var sx = (nr - nx) / Math.max(b.w, 1), sy = (nb - ny) / Math.max(b.h, 1);
      /* pictures keep their shape when dragged by a corner (hold Shift to stretch); other things do with Shift */
      var pictures = d.orig.every(function (o) { return o.el.type === 'image'; });
      if (h.length === 2 && (pictures ? !ev.shiftKey : ev.shiftKey)) { var s = Math.max(sx, sy); sx = sy = s; if (h.indexOf('w') >= 0) nx = nr - b.w * s; if (h.indexOf('n') >= 0) ny = nb - b.h * s; }
      /* text on its own changes size, and the opposite edge stays put */
      if (d.orig.length === 1 && d.orig[0].el.type === 'text') {
        var o0 = d.orig[0], t = o0.el;
        t.fs = textSize(o0.fs, h, sx, sy); this.fitText(t);
        t.x = h.indexOf('w') >= 0 ? o0.x + o0.w - t.w : o0.x; t.y = h.indexOf('n') >= 0 ? o0.y + o0.h - t.h : o0.y;
        this.draw(); return;
      }
      var self2 = this;
      d.orig.forEach(function (o) {
        var e = o.el;
        if (o.pts) { delete e.bow; var ob = { x: o.x, y: o.y }; e.pts = o.pts.map(function (q) { return [q[0] * sx, q[1] * sy]; }); if (o.cp) e.cp = [o.cp[0] * sx, o.cp[1] * sy]; e.x = nx + (o.x - b.x) * sx; e.y = ny + (o.y - b.y) * sy; }
        else { e.x = nx + (o.x - b.x) * sx; e.y = ny + (o.y - b.y) * sy; e.w = Math.max(e.type === 'code' ? 200 : 8, o.w * sx); e.h = Math.max(e.type === 'code' ? 110 : 8, o.h * sy); if (e.type === 'text') { e.fs = textSize(o.fs, 'se', Math.sqrt(sx * sy), Math.sqrt(sx * sy)); self2.fitText(e); } }
      });
      this.draw(); return;
    }
    if (d.kind === 'bend') {
      var be = d.el, P0 = [be.x + be.pts[0][0], be.y + be.pts[0][1]], last0 = be.pts[be.pts.length - 1], P2 = [be.x + last0[0], be.y + last0[1]];
      var sm = [(P0[0] + P2[0]) / 2, (P0[1] + P2[1]) / 2];
      delete be.bow;
      if (Math.hypot(p.x - sm[0], p.y - sm[1]) < 6 / this.zoom) delete be.cp;
      else be.cp = [2 * p.x - 0.5 * (P0[0] + P2[0]) - be.x, 2 * p.y - 0.5 * (P0[1] + P2[1]) - be.y];
      this.draw(); return;
    }
    if (d.kind === 'ep') {
      var e = d.el, px2 = this.sn(p.x), py2 = this.sn(p.y), last = e.pts.length - 1;
      if (ev.shiftKey) { var ox = d.which === 'p1' ? e.x + e.pts[0][0] : e.x + e.pts[last][0], oy = d.which === 'p1' ? e.y + e.pts[0][1] : e.y + e.pts[last][1]; var q = this.angleSnap(ox, oy, px2, py2); px2 = q[0]; py2 = q[1]; }
      var mine = d.which === 'p1' ? 'b1' : 'b0', theirs = d.which === 'p1' ? 'b0' : 'b1', far = d.which === 'p1' ? 0 : last;
      var hold = this.holdAt(ev, p.x, p.y, e.x + e.pts[far][0], e.y + e.pts[far][1]);
      if (hold && e[theirs] && e[theirs].id === hold.id) hold = null;
      if (hold) e[mine] = hold; else delete e[mine];
      delete e.bow; d.hover = hold ? [hold] : [];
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
      if (linear) {
        e3.x = d.x0; e3.y = d.y0; e3.pts = [[0, 0], [x1 - d.x0, y1 - d.y0]]; e3.w = Math.abs(x1 - d.x0); e3.h = Math.abs(y1 - d.y0);
        /* each tip takes hold of the object it is on or near */
        var h0 = this.holdAt(ev, d.rx, d.ry, p.x, p.y), h1 = this.holdAt(ev, p.x, p.y, d.rx, d.ry);
        if (h0 && h1 && h0.id === h1.id) h0 = h1 = null;
        if (h0) e3.b0 = h0; else delete e3.b0;
        if (h1) e3.b1 = h1; else delete e3.b1;
        d.hover = [h0, h1].filter(Boolean);
      }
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
    if (d.kind === 'zoomrect') {
      var rr = this.svg.getBoundingClientRect();
      if (d.moved && Math.abs(d.x1 - d.x0) * this.zoom > 8 && Math.abs(d.y1 - d.y0) * this.zoom > 8) this.zoomToArea(d.x0, d.y0, d.x1, d.y1, d.out);
      else this.setZoom(this.zoomStep(d.out ? -1 : 1), ev.clientX - rr.left, ev.clientY - rr.top);
      return;
    }
    if (d.kind === 'marquee') { this.renderPanel(); this.draw(); return; }
    if (d.kind === 'bendpt') { if (d.moved) this.changed(); this.renderPanel(); this.draw(); return; }
    if (d.kind === 'move') {
      if (d.moved) { this.changed(); }
      else if (this.pendingAdd && d.hit && this.pendingAdd.id === d.hit.id && ev.button === 0) { var pa = this.pendingAdd; this.pendingAdd = null; this.addBendAt(pa.x, pa.y); return; }
      this.pendingAdd = null;
      this.draw(); return;
    }
    if (d.kind === 'erase') { if (!Object.keys(d.gone).length) this.hist().past.pop(); this.changed(); return; }
    /* a click on the curve handle, without a drag, adds a bend where the handle is (the middle of the line) */
    if (d.kind === 'bend' && d.still && Math.hypot(ev.clientX - d.cx, ev.clientY - d.cy) < 4) { this.hist().past.pop(); this.refreshBars(); this.justBent = null; this.addBendAt(d.hx, d.hy); return; }
    if (d.kind === 'resize' || d.kind === 'ep' || d.kind === 'bend') { this.changed(); return; }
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
        if (e2.b0 && e2.b1) this.toast('Connected. The ends follow the objects when you move them.');
      } else if (e2.w < 8 || e2.h < 8 || t === 'code') { e2.w = Math.max(e2.w, t === 'code' ? 240 : 120); e2.h = Math.max(e2.h, t === 'code' ? 140 : 70); }
      this.afterCreate(e2);
      if (t === 'sticky' || t === 'code') { this.pendingNew = e2.id; this.changed(); this.startEdit(e2); return; }
      this.changed(); return;
    }
  };
  /* What a double click means: a line or other mark exactly under the pointer, otherwise the smallest shape around
     it, so that the middle of an empty shape counts. Shapes hidden under a filled one are left alone. */
  P.writeTarget = function (p, tol) {
    var exact = this.topHit(p, tol);
    if (exact && !SHAPES[exact.type]) return exact;
    var els = this.board.els, best = null;
    for (var i = els.length - 1; i >= 0; i--) {
      var e = els[i], q = unturned(e, [p.x, p.y]);
      if (!SHAPES[e.type] || !inside(e, q[0], q[1], tol)) continue;
      if (!best || e.w * e.h < best.w * best.h) best = e;
      if (styleOf(e, this.T).fill) break;
    }
    return best || exact;
  };
  P.onDbl = function (ev) {
    if (this.tool !== 'select') return;
    var p = this.world(ev), tol = 4 / this.zoom;
    var bh = this.handleAt(p);
    if (bh && bh.bendpt) { var be = this.bendEl(); if (be) { this.removeBend(be, bh.i); return; } }
    var hit = this.writeTarget(p, tol);
    if (!hit) { var li = this.linkHit(p, tol); if (li >= 0) hit = this.adopt(li); }
    if (hit) {
      if (hit.type === 'pen' || hit.type === 'image') return;
      this.sel = [hit.id]; this.renderPanel(); this.snapBeforeEdit = true; this.startEdit(hit); return;
    }
    // double click on empty space: add text there
    this.snap(); var te = this.newEl('text', this.sn(p.x), this.sn(p.y), 40, 24); this.add(te); this.pendingNew = te.id; this.sel = [te.id]; this.renderPanel(); this.startEdit(te);
  };
  P.onWheel = function (ev) {
    ev.preventDefault();
    var r = this.svg.getBoundingClientRect();
    if (ev.ctrlKey || ev.metaKey) {
      /* a pinch arrives as Ctrl + wheel. Windows reports it in lines or in tiny steps, a mouse wheel in big ones: normalise to pixels and keep each step sane */
      var dy = ev.deltaY * (ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 100 : 1);
      if (!dy) dy = ev.deltaX;
      var pinch = Math.abs(dy) < 40;
      dy = clamp(dy, -60, 60);
      this.setZoom(this.zoom * Math.exp(-dy * (pinch ? 0.02 : 0.01) * this.zoomSens()), ev.clientX - r.left, ev.clientY - r.top);
    }
    else { this.px -= ev.shiftKey && !ev.deltaX ? ev.deltaY : ev.deltaX; this.py -= ev.shiftKey && !ev.deltaX ? 0 : ev.deltaY; this.updateBg(); this.draw(); }
  };

  /* ----- keyboard ----- */
  P.typing = function (t) { return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); };
  P.onKey = function (ev) {
    if (!this.root.isConnected || this.typing(ev.target)) return;
    if (document.querySelector('.modal-overlay, .wd-ask, .wd-setup')) return;
    if (this.crop) {
      if (ev.key === 'Escape') { ev.preventDefault(); this.finishCrop('cancel'); }
      else if (ev.key === 'Enter' && !(ev.target && ev.target.tagName === 'BUTTON')) { ev.preventDefault(); this.finishCrop('png'); }
      return;
    }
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
      if (k === '=' || k === '+') { ev.preventDefault(); this.setZoom(this.zoomStep(1)); return; }
      if (k === '-') { ev.preventDefault(); this.setZoom(this.zoomStep(-1)); return; }
      if (k === '0') { ev.preventDefault(); this.setZoom(1); return; }
      if (k === "'") { ev.preventDefault(); this.grid = !this.grid; this.updateBg(); this.refreshBars(); return; }
      return;
    }
    if (k === 'Escape' && this.drag && this.drag.kind === 'bendpt') { var bd = this.drag; this.drag = null; if (bd.moved) { bd.el.pts = JSON.parse(bd.orig); resync(bd.el, this.board.els); settle(this.board.els); } if (bd.snapped) this.hist().past.pop(); this.refreshBars(); this.draw(); return; }
    if (k === 'Escape' && this.pick && this.bendEl() && this.pickIndex(this.bendEl()) >= 0) { this.pick = null; this.renderPanel(); this.draw(); return; }
    if (k === 'Escape') { if (this.drag) { var dr = this.drag; this.drag = null; if (dr.moved && dr.kind !== 'pan' && dr.kind !== 'marquee' && dr.kind !== 'zoomrect') this.changed(); } if (this.tool !== 'select') this.setTool('select'); else { this.select([]); } this.closeMenus(); return; }
    var pb = this.pickedBend();
    if ((k === 'Delete' || k === 'Backspace') && pb) { ev.preventDefault(); this.removeBend(pb.el, pb.i); return; }
    var bel = this.bendEl();
    if (bel) {
      if (k === '[' || k === ']') { ev.preventDefault(); var cur0 = this.pickIndex(bel), nn = bel.pts.length; this.setPick(bel, cur0 < 0 ? (k === ']' ? 0 : nn - 1) : (cur0 + (k === ']' ? 1 : -1) + nn) % nn); return; }
      if (lk === 'b') { ev.preventDefault(); this.addBendKey(); return; }
      if ((lk === 'h' || lk === 'v') && pb) {
        ev.preventDefault();
        var pv = pb.el.pts[pb.i - 1], at = pb.el.pts[pb.i];
        this.snap(); bendMove(pb.el, pb.i, pb.el.x + (lk === 'v' ? pv[0] : at[0]), pb.el.y + (lk === 'h' ? pv[1] : at[1]), this.board.els); settle(this.board.els); this.changed(); return;
      }
    }
    if (k === 'Delete' || k === 'Backspace') { if (this.sel.length) { ev.preventDefault(); this.deleteSel(); } return; }
    if (k === 'Enter') { var one = this.selEls(); if (one.length === 1 && one[0].type !== 'pen') { ev.preventDefault(); this.startEdit(one[0]); } return; }
    if (k.indexOf('Arrow') === 0 && this.sel.length) {
      ev.preventDefault(); var st = ev.shiftKey ? 20 : 2; var dx = k === 'ArrowLeft' ? -st : k === 'ArrowRight' ? st : 0, dy = k === 'ArrowUp' ? -st : k === 'ArrowDown' ? st : 0;
      if (!this.nudged) { this.snap(); this.nudged = true; var self = this; clearTimeout(this.nudgeT); }
      clearTimeout(this.nudgeT); var me = this; this.nudgeT = setTimeout(function () { me.nudged = false; }, 600);
      var nb = this.pickedBend();
      if (nb) { bendMove(nb.el, nb.i, nb.el.x + nb.el.pts[nb.i][0] + dx, nb.el.y + nb.el.pts[nb.i][1] + dy, this.board.els); settle(this.board.els); this.changed(); return; }
      loosen(this.board.els, this.sel);
      this.selEls().forEach(function (e) { if (ev.altKey && !isLinear(e)) { e.w = Math.max(8, e.w + dx); e.h = Math.max(8, e.h + dy); } else { e.x += dx; e.y += dy; } });
      this.changed(); return;
    }
    if (ev.shiftKey && (k === '!' || k === '1')) { ev.preventDefault(); this.fit(false); return; }
    if (ev.shiftKey && (k === '@' || k === '2')) { ev.preventDefault(); this.fit(true); return; }
    if (k === '?') { this.showHelp(); return; }
    if (lk === 'q') { this.locked = !this.locked; this.refreshBars(); return; }
    if (lk === 'z' && !ev.ctrlKey && !ev.metaKey) { this.setTool(this.tool === 'zoomin' ? 'zoomout' : 'zoomin'); return; }
    for (var i = 0; i < TOOLS.length; i++) if (TOOLS[i][2] === lk || String(TOOLS[i][3]) === k) { this.setTool(TOOLS[i][0]); return; }
  };
  P.onKeyUp = function (ev) { if (ev.key === ' ' && this.space) { this.space = false; this.draw(); } };

  /* ----- menus: export and help ----- */
  P.closeMenus = function () { this.resetArmed = false; var m = this.root.querySelectorAll('.cv-menu'); Array.prototype.forEach.call(m, function (n) { n.remove(); }); if (this.menuKind) { this.menuKind = ''; this.buildBars(); } };
  P.openMenu = function (kind, cls, html) {
    var was = this.menuKind === kind;
    var old = this.root.querySelectorAll('.cv-menu'); Array.prototype.forEach.call(old, function (n) { n.remove(); });
    this.menuKind = '';
    if (was) { this.buildBars(); return null; }
    var m = document.createElement('div'); m.className = 'cv-menu ' + cls; m.setAttribute('role', 'menu'); m.innerHTML = html;
    this.root.appendChild(m); this.menuKind = kind; this.buildBars(); this.fixBg(m); return m;
  };
  function mi(act, icon, label, key, extra) { return '<button class="cv-mi' + (extra && extra.on ? ' on' : '') + (extra && extra.danger ? ' danger' : '') + '" role="menuitem" data-act="' + act + '"' + (extra && extra.id !== undefined ? ' data-id="' + esc(extra.id) + '"' : '') + (extra && extra.v !== undefined ? ' data-v="' + esc(extra.v) + '"' : '') + '>' + (icon ? ic(icon, 17) : '') + '<span class="cv-grow">' + label + '</span>' + (key ? '<span class="cv-key">' + key + '</span>' : '') + '</button>'; }
  P.mainMenu = function () {
    var T = this.T, self = this, h = '';
    h += mi('open', 'open', 'Open file…', 'Ctrl+O') + mi('savefile', 'save', 'Save board to file…') + mi('exportmenu', 'image', 'Export image…', 'Shift+Ctrl+E') + mi('help', 'help', 'Help', '?') +
      mi('reset', 'trash', this.resetArmed ? 'Click again to clear everything' : 'Reset the canvas', '', { danger: true });
    h += '<hr><h5>Preferences</h5><div class="cv-seg"><button class="cv-op' + (!T.dark ? ' on' : '') + '" data-act="theme" data-v="light">Light</button><button class="cv-op' + (T.dark ? ' on' : '') + '" data-act="theme" data-v="dark">Dark</button></div>';
    h += '<h5>Canvas background</h5><div class="cv-sws">' + BGS[T.dark ? 'dark' : 'light'].map(function (c, i) { return '<button class="cv-sw' + (self.bgIdx === i ? ' on' : '') + '" data-act="bgcolor" data-v="' + i + '" data-bg="' + c + '" aria-label="Canvas background ' + (i + 1) + '"></button>'; }).join('') + '</div>';
    h += mi('grid', 'grid', 'Show grid', "Ctrl+'", { on: this.grid }) + mi('snap', 'snap', 'Snap to grid', '', { on: this.snapOn });
    h += '<hr><h5>Zoom sensitivity</h5><div class="cv-sens"><input type="range" data-act="zoomsens" min="0.25" max="3" step="0.25" value="' + this.zoomSens() + '" aria-label="Zoom sensitivity" aria-valuetext="' + this.zoomSens() + ' times"><output>' + this.zoomSens() + '×</output><button class="cv-op" data-act="zoomsensreset" title="Back to the usual speed">Reset</button></div>';
    this.openMenu('main', 'cv-main', h);
  };

  /* ask before something that cannot be undone */
  P.ask = function (title, message, run) {
    var W = window.WD;
    if (!W || !W.confirm) { run(); return; }
    W.confirm({ title: title, message: message }).then(function (yes) { if (yes) run(); });
  };

  /* ----- boards panel: naming, organising and switching boards ----- */
  /* the toolbar needs room beside the panel and the button label; narrower canvases lay the panel over the drawing */
  P.layout = function () {
    var w = this.root.clientWidth;
    this.wide = w >= 900;
    this.root.classList.toggle('cv-wide', this.wide);
    this.root.classList.toggle('cv-labels', w >= 1000);
    this.root.classList.toggle('cv-roomy', w >= 1280);
    this.fitToolbar();
  };
  /* The toolbar sits between the corner buttons. When it does not fit there, it takes a row of its own,
     wrapping if it must, and what is below it moves down. */
  P.fitToolbar = function () {
    var root = this.root, top = this.topBar, wide = this.wide;
    if (!top || !root.clientWidth) return;
    root.classList.remove('cv-stacked');
    var box = root.getBoundingClientRect(), bar = top.getBoundingClientRect();
    var left = [this.menuBtn, this.boardsBtn].reduce(function (m, el) { return el.offsetWidth ? Math.max(m, el.offsetLeft + el.offsetWidth) : m; }, 0);
    /* where the buttons on the right will be: they may still be sliding there */
    var right = box.width - (wide && (this.libOpen || this.layersOpen) ? 312 : 12) - this.tr.offsetWidth;
    if (top.scrollWidth <= top.clientWidth + 1 && bar.left - box.left >= left + 4 && bar.right - box.left <= right - 4) return;
    root.classList.add('cv-stacked');
    root.style.setProperty('--cv-under', top.offsetTop + top.offsetHeight + 10 + 'px');
  };
  P.updateBoardsButton = function () {
    var name = (this.api && this.api.boardName) || (this.api ? 'Untitled board' : 'Boards');
    var h = '<button class="cv-b cv-boards-toggle" data-act="boards" title="Boards: rename, organise and switch" aria-label="Boards. Current board: ' + esc(name) + '" aria-expanded="' + !!this.boardsOpen + '">' + ic('folder', 18) + '<span class="cv-boards-name">' + esc(name) + '</span><span class="cv-boards-chev">' + ic('chev', 14) + '</span></button>';
    if (h !== this.boardsBtnHtml) { this.boardsBtnHtml = h; this.boardsBtn.innerHTML = h; }
  };
  /* open or close, without remembering the choice */
  P.showBoards = function (open) {
    if (open === this.boardsOpen) return;
    this.endDrag();
    if (!open) this.finishRename(true);
    this.boardsOpen = open;
    if (this.boardsEl) { this.boardsEl.remove(); this.boardsEl = null; }
    if (open) {
      var self = this, d = document.createElement('aside');
      d.className = 'cv-boards'; d.setAttribute('aria-label', 'Boards');
      d.innerHTML = '<div class="cv-side-head"><strong>Boards</strong><button class="cv-b" data-act="boards" title="Close" aria-label="Close boards">' + ic('x') + '</button></div><div class="cv-side-body"><div class="cv-bd-this"></div><div class="cv-bd-list"></div></div>';
      d.addEventListener('keydown', function (ev) { self.boardsKey(ev); });
      d.addEventListener('pointerdown', function (ev) { self.boardsDown(ev); });
      /* leaving a name box keeps what was typed */
      d.addEventListener('focusout', function (ev) { if (ev.target.classList.contains('cv-rename')) self.finishRename(true); });
      this.root.appendChild(d); this.boardsEl = d; this.thisSig = this.listSig = ''; this.renaming = null;
      this.addGrip(d, 'r', 'boards', 280, 'Resize boards panel');
      this.renderBoards();
    }
    this.buildBars();
  };
  /* a drag handle on the inner edge of a side panel: wider than usual up to a limit, kept on this computer, a key does the same */
  P.addGrip = function (panel, edge, key, usual, label) {
    var self = this, name = 'wd-cv-' + key + '-w', pref = window.WD && window.WD.pref, setPref = window.WD && window.WD.setPref;
    function limit() { return Math.max(usual, Math.min(520, Math.floor(self.root.clientWidth * 0.6))); }
    function clampW(w) { return Math.max(usual, Math.min(limit(), Math.round(w))); }
    var width = clampW(pref ? pref(name, usual, usual, 520) : usual);
    var g = document.createElement('div'); g.className = 'cv-grip cv-grip-' + edge; g.setAttribute('role', 'separator'); g.setAttribute('aria-orientation', 'vertical'); g.tabIndex = 0; g.setAttribute('aria-label', label);
    function apply(w, keep) {
      width = clampW(w); panel.style.width = width + 'px';
      g.setAttribute('aria-valuemin', usual); g.setAttribute('aria-valuemax', limit()); g.setAttribute('aria-valuenow', width);
      if (keep && setPref) setPref(name, width);
    }
    var drag = null;
    g.addEventListener('pointerdown', function (ev) { if (ev.button > 0) return; ev.preventDefault(); ev.stopPropagation(); try { g.setPointerCapture(ev.pointerId); } catch (e) {} drag = { x: ev.clientX, w: width }; g.classList.add('on'); });
    g.addEventListener('pointermove', function (ev) { if (drag) apply(drag.w + (edge === 'r' ? ev.clientX - drag.x : drag.x - ev.clientX), false); });
    function end(ev) { if (!drag) return; drag = null; g.classList.remove('on'); try { g.releasePointerCapture(ev.pointerId); } catch (e) {} apply(width, true); }
    g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
    g.addEventListener('dblclick', function () { apply(usual, true); });
    g.addEventListener('keydown', function (ev) {
      var k = ev.key, grow = edge === 'r' ? 'ArrowRight' : 'ArrowLeft', shrink = edge === 'r' ? 'ArrowLeft' : 'ArrowRight';
      if (k !== grow && k !== shrink && k !== 'Home' && k !== 'End' && k !== 'Enter') return;
      ev.preventDefault(); ev.stopPropagation();
      apply(k === grow ? width + 16 : k === shrink ? width - 16 : k === 'End' ? limit() : usual, true);
    });
    panel.appendChild(g); apply(width, false);
  };
  P.toggleBoards = function (open) {
    if (open === undefined) open = !this.boardsOpen;
    this.closeMenus();
    if (open && !this.wide && this.libOpen) this.toggleLibrary();
    if (open && !this.wide && this.layersOpen) this.showLayers(false);
    this.showBoards(open);
    try { window.localStorage.setItem('wd-boards-open', open ? '1' : '0'); } catch (e) {}
    var next = this.root.querySelector(open ? '.cv-boards [data-act="boards"]' : '.cv-boards-toggle');
    if (next) next.focus({ preventScroll: true });
  };
  /* on a narrow canvas the panel covers the board, so it gets out of the way once one is chosen */
  P.boardChosen = function () { if (!this.wide) this.toggleBoards(false); };
  /* replace a part of the panel and put the keyboard focus back where it was */
  function redraw(box, html) {
    var f = document.activeElement, had = f && box.contains(f), key = had ? [f.id, f.getAttribute('data-act'), f.getAttribute('data-id')] : null;
    box.innerHTML = html;
    if (!key) return;
    var all = box.querySelectorAll('button, input, select');
    for (var i = 0; i < all.length; i++) { var n = all[i]; if (key[0] ? n.id === key[0] : n.getAttribute('data-act') === key[1] && n.getAttribute('data-id') === key[2]) { n.focus({ preventScroll: true }); return; } }
  }
  function option(value, label, selected) { return '<option value="' + esc(value) + '"' + (selected ? ' selected' : '') + '>' + esc(label) + '</option>'; }
  function iconButton(act, icon, label, id) { return '<button class="cv-x" data-act="' + act + '" data-id="' + esc(id) + '" title="' + esc(label) + '" aria-label="' + esc(label) + '">' + ic(icon, 14) + '</button>'; }
  P.renderBoards = function () {
    var el = this.boardsEl, a = this.api; if (!el || !a) return;
    /* rebuilding while the pointer is down would take away the thing being clicked or dragged */
    if (this.holding) return;
    var self = this, boards = a.boards || [], colls = a.collections || [], tpls = a.templates || [], tasks = a.tasks || [], renaming = this.renaming;
    var cur = boards.filter(function (b) { return b.current; })[0] || {};

    var thisBox = el.querySelector('.cv-bd-this'), sig = JSON.stringify([cur.id, a.boardTask, tasks, a.boardOrigin]);
    if (sig !== this.thisSig) {
      this.thisSig = sig;
      redraw(thisBox, '<h5>This board</h5><div class="cv-field"><label for="cv-btask">Linked task</label><select id="cv-btask" data-field="boardtask">' + option('', 'No task linked', !a.boardTask) + tasks.map(function (t) { return option(t.id, t.label, t.id === a.boardTask); }).join('') + '</select></div>' +
        (a.boardOrigin === 'agent' ? '<p class="cv-bd-note"><span class="cv-agent">Drawn by an agent</span></p>' : '') +
        '<div class="cv-bd-actions"><button class="cv-op" data-act="dupboard">Duplicate</button><button class="cv-op" data-act="savetpl">Save as template</button>' + (a.boardOrigin === 'agent' ? '<button class="cv-op" data-act="clearagent">Remove agent mark</button>' : '') + '</div>');
    }

    /* every board, by collection, then the templates. Names are edited where they are shown. */
    var open = el.querySelector('.cv-rename');
    if (renaming && open && open.getAttribute('data-kind') === renaming.kind && open.getAttribute('data-id') === renaming.id) return;
    var listSig = JSON.stringify([boards, colls, tpls, this.collClosed, renaming, window.WD && window.WD.pref ? window.WD.pref('wd-cv-tpl-open', false) : false]);
    if (listSig === this.listSig) return;
    this.listSig = listSig;
    function nameBox(kind, id, value, label) { return '<input type="text" data-nospell class="cv-rename" data-kind="' + kind + '" data-id="' + esc(id) + '" value="' + esc(value) + '" placeholder="' + label + '" aria-label="' + label + '">'; }
    function editing(kind, id) { return !!renaming && renaming.kind === kind && renaming.id === id; }
    function boardRow(b, indent) {
      var label = b.name || 'Untitled', hint = (b.current ? 'Click to rename' : 'Open') + '. Drag to move it, or press Alt and the up or down arrow.';
      return '<div class="cv-r cv-bd-row' + (indent ? ' cv-indent' : '') + '" data-board="' + esc(b.id) + '">' +
        (editing('board', b.id) ? nameBox('board', b.id, b.name || '', 'Board name')
          : '<button class="cv-mi' + (b.current ? ' on' : '') + '" data-act="board" data-id="' + esc(b.id) + '" title="' + hint + '"' + (b.current ? ' aria-current="true"' : '') + '><span class="cv-grow">' + esc(label) + '</span>' + (b.origin === 'agent' ? '<span class="cv-agent" title="Drawn by an agent">Agent</span>' : '') + (b.current ? '<span class="cv-pencil">' + ic('edit', 14) + '</span>' : '') + '</button>' +
            (a.archiveBoard ? iconButton('archboard', 'archive', 'Archive board ' + label, b.id) : '') +
            (boards.length > 1 ? iconButton('delboard', 'x', 'Delete board ' + label, b.id) : '')) + '</div>';
    }
    var inColl = {}, loose = ''; colls.forEach(function (c) { inColl['~' + c.id] = []; });
    boards.forEach(function (b) { if (b.collection && inColl['~' + b.collection]) inColl['~' + b.collection].push(b); else loose += boardRow(b, false); });
    var h = '<h5>All boards</h5><div class="cv-bd-actions"><button class="cv-op" data-act="newboard">+ New board</button><button class="cv-op" data-act="newcoll">+ New collection</button></div>' +
      '<div class="cv-bd-group" data-drop="">' + loose + '<p class="cv-bd-out">Drop here to take it out of its collection</p></div>';
    if (editing('newcoll', '')) h += '<div class="cv-r">' + nameBox('newcoll', '', '', 'Collection name') + '</div>';
    colls.forEach(function (c) {
      var open = !self.collClosed[c.id], inside = inColl['~' + c.id];
      h += '<div class="cv-bd-group" data-drop="' + esc(c.id) + '"><div class="cv-r cv-collhead"><button class="cv-x" data-act="togglecoll" data-id="' + esc(c.id) + '" aria-expanded="' + open + '" title="' + (open ? 'Collapse ' : 'Expand ') + esc(c.name) + '" aria-label="' + (open ? 'Collapse ' : 'Expand ') + 'collection ' + esc(c.name) + '">' + ic(open ? 'folderopen' : 'folder', 17) + '</button>' +
        (editing('coll', c.id) ? nameBox('coll', c.id, c.name, 'Collection name')
          : '<button class="cv-mi" data-act="renamecoll" data-id="' + esc(c.id) + '" title="Click to rename"><span class="cv-grow">' + esc(c.name) + '</span><span class="cv-key">' + inside.length + '</span></button>' + (a.archiveCollection ? iconButton('archcoll', 'archive', 'Archive collection ' + c.name, c.id) : '') + iconButton('delcoll', 'x', 'Delete collection ' + c.name, c.id)) + '</div>';
      if (open) { inside.forEach(function (b) { h += boardRow(b, true); }); if (!inside.length) h += '<p class="cv-muted cv-indent">Empty. Drag a board here.</p>'; }
      h += '</div>';
    });
    var tplOpen = window.WD && window.WD.pref ? window.WD.pref('wd-cv-tpl-open', false) === true : false;
    h += '<hr><button class="cv-mi cv-tpl-head" data-act="tpltoggle" aria-expanded="' + tplOpen + '" aria-controls="cv-tpl-list"><span class="cv-grow"><b>Templates (' + tpls.length + ')</b></span><span class="cv-key">' + (tplOpen ? 'Hide' : 'Show') + '</span></button>';
    if (tplOpen) h += '<div id="cv-tpl-list"><p class="cv-muted cv-bd-note">Choose one to start a new board from it.</p>';
    if (tplOpen) tpls.forEach(function (t, i) { h += '<div class="cv-r"><button class="cv-mi" data-act="tpl" data-id="' + i + '"><span class="cv-grow">' + esc(t.name) + '</span><span class="cv-key">' + esc(t.tag) + '</span></button>' + (t.canDelete ? iconButton('deltpl', 'x', 'Delete template ' + t.name, i) : '') + '</div>'; });
    if (tplOpen) h += '</div>';
    var body = el.querySelector('.cv-side-body'), keep = body.scrollTop;
    redraw(el.querySelector('.cv-bd-list'), h);
    body.scrollTop = keep;
  };

  /* ----- renaming in place ----- */
  P.startRename = function (kind, id) {
    this.finishRename(true);
    this.renaming = { kind: kind, id: id }; this.listSig = ''; this.renderBoards();
    var input = this.root.querySelector('.cv-rename'); if (input) { input.focus(); input.select(); }
  };
  /* close the name box, keeping the new name if asked and it is not blank */
  P.finishRename = function (keep, refocus) {
    var r = this.renaming, input = this.boardsEl && this.boardsEl.querySelector('.cv-rename');
    if (!r) return;
    this.renaming = null;
    var a = this.api || {}, value = input ? input.value.trim() : '';
    var list = r.kind === 'board' ? a.boards : a.collections, item = (list || []).filter(function (x) { return x.id === r.id; })[0];
    if (keep && value) {
      if (r.kind === 'newcoll') { if (a.createCollection) a.createCollection(value); }
      else if (item && value !== item.name) {
        item.name = value;   /* shown at once; the page sends the full list again after saving */
        if (r.kind === 'board') { if (a.renameBoard) a.renameBoard(r.id, value); } else if (a.renameCollection) a.renameCollection(r.id, value);
      }
    }
    this.renderBoards();
    if (refocus) { var b = this.root.querySelector('.cv-boards [data-act="' + (r.kind === 'board' ? 'board' : r.kind === 'coll' ? 'renamecoll' : 'newcoll') + '"]' + (r.id ? '[data-id="' + r.id.replace(/["\\]/g, '') + '"]' : '')); if (b) b.focus(); }
  };

  /* ----- moving boards between collections ----- */
  P.saveColl = function () { if (window.WD && window.WD.setPref) window.WD.setPref('wd-cv-coll-closed', this.collClosed); };
  P.moveBoardTo = function (id, collection) {
    var a = this.api || {}, board = (a.boards || []).filter(function (b) { return b.id === id; })[0];
    if (!board || (board.collection || '') === collection) return;
    var target = (a.collections || []).filter(function (c) { return c.id === collection; })[0];
    if (collection && !target) return;
    board.collection = collection; delete this.collClosed[collection]; this.saveColl();
    if (a.moveBoard) a.moveBoard(id, collection);
    this.renderBoards();
    this.toast(target ? 'Moved to ' + target.name : 'Taken out of its collection');
  };
  /* ----- pressing and dragging in the panels ----- */
  /* While the pointer is down the panels are not rebuilt. With a spec, moving drags:
     { name, scroller, start(), over(element) -> { key, ... } or null, mark(target, on), drop(target), finish() } */
  P.press = function (ev, spec) {
    var self = this;
    this.endDrag();
    this.holding = true;
    this.dragging = spec ? Object.assign({ x: ev.clientX, y: ev.clientY, dragging: false, target: null }, spec) : null;
    this.onDragMove = function (e) { self.dragMove(e); };
    this.onDragUp = function (e) { self.dragUp(e.type === 'pointerup'); };
    this.onDragKey = function (e) {
      if (e.key !== 'Escape' || !self.dragging || !self.dragging.dragging) return;
      e.preventDefault(); e.stopPropagation();
      window.addEventListener('pointerup', function () { self.suppressClick(); }, { once: true, capture: true });
      self.endDrag(); self.renderPanels();
    };
    window.addEventListener('pointermove', this.onDragMove);
    window.addEventListener('pointerup', this.onDragUp);
    window.addEventListener('pointercancel', this.onDragUp);
    window.addEventListener('keydown', this.onDragKey, true);
  };
  P.renderPanels = function () { this.renderBoards(); this.renderLayers(); };
  P.dragMove = function (ev) {
    var p = this.dragging; if (!p) return;
    if (!p.dragging) {
      if (Math.hypot(ev.clientX - p.x, ev.clientY - p.y) < 6) return;
      p.dragging = true;
      p.ghost = document.createElement('div'); p.ghost.className = 'cv-bd-ghost'; p.ghost.textContent = p.name; p.ghost.setAttribute('aria-hidden', 'true');
      this.root.appendChild(p.ghost); this.root.classList.add('cv-dragging');
      p.start();
    }
    var box = this.root.getBoundingClientRect();
    p.ghost.style.left = ev.clientX - box.left + 12 + 'px'; p.ghost.style.top = ev.clientY - box.top + 8 + 'px';
    /* near the top or bottom, scroll the list along */
    var area = p.scroller.getBoundingClientRect();
    if (ev.clientY < area.top + 36) p.scroller.scrollTop -= 12; else if (ev.clientY > area.bottom - 36) p.scroller.scrollTop += 12;
    var under = document.elementFromPoint(ev.clientX, ev.clientY), target = under ? p.over(under, ev) : null;
    if ((p.target && p.target.key) !== (target && target.key)) { if (p.target) p.mark(p.target, false); if (target) p.mark(target, true); }
    p.target = target;
  };
  /* the release that ends a drag must not also count as a click on the row */
  P.suppressClick = function () { var self = this; this.dragged = true; setTimeout(function () { self.dragged = false; }, 50); };
  P.dragUp = function (dropped) {
    var self = this, p = this.dragging, target = null;
    if (p && p.dragging) { this.suppressClick(); if (dropped) target = p.target; }
    this.endDrag();
    if (target) p.drop(target);
    /* after the click that follows this release */
    setTimeout(function () { self.renderPanels(); }, 0);
  };
  P.endDrag = function () {
    var p = this.dragging; this.dragging = null; this.holding = false;
    if (this.onDragMove) {
      window.removeEventListener('pointermove', this.onDragMove); window.removeEventListener('pointerup', this.onDragUp);
      window.removeEventListener('pointercancel', this.onDragUp); window.removeEventListener('keydown', this.onDragKey, true);
      this.onDragMove = null;
    }
    if (!p || !p.dragging) return;
    p.ghost.remove(); this.root.classList.remove('cv-dragging');
    if (p.target) p.mark(p.target, false);
    p.finish();
  };
  P.boardsDown = function (ev) {
    /* a native list can swallow the release, and text boxes select text: neither starts a hold */
    if (ev.button !== 0 || (ev.target.closest && ev.target.closest('select, input'))) return;
    var self = this, el = this.boardsEl, hit = ev.target.closest && ev.target.closest('.cv-bd-row [data-act="board"]'), id = hit && hit.getAttribute('data-id');
    var board = id && ((this.api || {}).boards || []).filter(function (b) { return b.id === id; })[0];
    if (!board) { this.press(ev); return; }
    var from = board.collection || '';
    this.press(ev, {
      name: board.name || 'Untitled', scroller: el.querySelector('.cv-side-body'),
      start: function () {
        if (from) el.classList.add('cv-dragging-out');
        Array.prototype.forEach.call(el.querySelectorAll('.cv-bd-row'), function (r) { if (r.getAttribute('data-board') === id) r.classList.add('cv-lifted'); });
      },
      over: function (under) {
        var group = under.closest && under.closest('.cv-bd-group'), to = group && el.contains(group) ? group.getAttribute('data-drop') : null;
        return to === null || to === from ? null : { key: 'c' + to, el: group, to: to };
      },
      mark: function (t, on) { t.el.classList.toggle('cv-over-drop', on); },
      drop: function (t) { self.moveBoardTo(id, t.to); },
      finish: function () { el.classList.remove('cv-dragging-out'); Array.prototype.forEach.call(el.querySelectorAll('.cv-lifted'), function (r) { r.classList.remove('cv-lifted'); }); }
    });
  };

  P.boardsKey = function (ev) {
    var t = ev.target;
    if (t.classList.contains('cv-rename')) {
      if (ev.key === 'Enter') { ev.preventDefault(); this.finishRename(true, true); }
      else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); this.finishRename(false, true); }
      return;
    }
    var row = t.getAttribute && (t.getAttribute('data-act') === 'board' || t.getAttribute('data-act') === 'renamecoll') ? t : null;
    if (row && ev.key === 'F2') { ev.preventDefault(); this.startRename(row.getAttribute('data-act') === 'board' ? 'board' : 'coll', row.getAttribute('data-id')); return; }
    /* the keyboard's way of dragging: step through "no collection" and then each collection */
    if (row && row.getAttribute('data-act') === 'board' && ev.altKey && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')) {
      ev.preventDefault(); ev.stopPropagation();
      var a = this.api || {}, id = row.getAttribute('data-id'), board = (a.boards || []).filter(function (b) { return b.id === id; })[0];
      if (!board) return;
      var places = [''].concat((a.collections || []).map(function (c) { return c.id; })), at = Math.max(0, places.indexOf(board.collection || ''));
      this.moveBoardTo(id, places[clamp(at + (ev.key === 'ArrowDown' ? 1 : -1), 0, places.length - 1)]);
      var moved = this.root.querySelector('.cv-boards [data-act="board"][data-id="' + id.replace(/["\\]/g, '') + '"]'); if (moved) moved.focus();
      return;
    }
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); this.toggleBoards(false); }
  };

  /* ----- pictures ----- */
  /* a picture's entry: { state: 'loading' | 'ok' | 'missing', url, blob, ready } */
  P.asset = function (name) {
    var a = this.assets[name]; if (a) return a;
    var self = this, W = window.WD;
    a = this.assets[name] = { state: 'loading', url: '' };
    function done(blob) {
      if (blob) { a.blob = blob; a.url = URL.createObjectURL(blob); a.state = 'ok'; } else a.state = 'missing';
      self.draw(); return a;
    }
    a.ready = Promise.resolve(W && W.images ? W.images.get(name) : null).then(done, function () { return done(null); });
    return a;
  };
  /* a picture that was missing is looked for again: its file may have arrived since */
  P.retryPictures = function () {
    var assets = this.assets, found = false;
    Object.keys(assets).forEach(function (name) { if (assets[name].state === 'missing') { delete assets[name]; found = true; } });
    return found;
  };
  /* one picture, centred on the point given or on the middle of the view */
  P.addPicture = function (file, at) {
    var self = this, W = window.WD, board = this.board;
    if (!W || !W.images) return;
    if (file.size > W.images.MAX) { this.toast('That image is larger than 20 MB.'); return; }
    W.images.prepare(file).then(function (p) {
      return W.images.put(p.blob, p.ext).then(function (name) {
        if (self.board !== board) { self.toast('The image was not added because the board changed.'); return; }
        var old = self.assets[name];
        if (!old || old.state !== 'ok') self.assets[name] = { state: 'ok', blob: p.blob, url: URL.createObjectURL(p.blob), ready: null };
        var r = self.svg.getBoundingClientRect(), k = Math.min(1, r.width * 0.6 / self.zoom / p.w, r.height * 0.6 / self.zoom / p.h);
        /* a small drawing such as an icon has no fixed size, so it starts large enough to work with */
        if (p.ext === 'svg') k = Math.min(Math.max(k, 200 / Math.max(p.w, p.h)), r.width * 0.6 / self.zoom / p.w, r.height * 0.6 / self.zoom / p.h);
        var w = p.w * k, h = p.h * k, cx = at ? at.x : (r.width / 2 - self.px) / self.zoom, cy = at ? at.y : (r.height / 2 - self.py) / self.zoom;
        if (self.editing) self.commitEdit();
        var e = { id: uid(), type: 'image', asset: name, x: cx - w / 2, y: cy - h / 2, w: w, h: h, text: '', color: 'none', stroke: '', op: 100, rough: 0, seed: 1 };
        self.snap(); self.add(e); self.tool = 'select'; self.sel = [e.id]; self.changed(); self.root.focus({ preventScroll: true });
      }, function (err) { self.toast('Could not save the image: ' + (err && err.message || err)); });
    }, function () { self.toast('Dayplait cannot read that image.'); });
  };
  /* files that were pasted, dropped or chosen: one image at a time, or libraries and scenes */
  P.addFiles = function (files, at, pasted) {
    var list = Array.prototype.slice.call(files || []);
    if (!list.length) return;
    if (list.some(function (f) { return window.WD && window.WD.images && window.WD.images.isPicture(f); })) { if (list.length > 1) this.toast('Add one image at a time.'); else this.addPicture(list[0], at); }
    else if (pasted) this.toast('Only an image or text can be pasted.');
    else this.handleFiles(list, at);
  };
  P.onPaste = function (ev) {
    if (!this.root.isConnected || this.typing(ev.target) || this.crop || this.codeEl) return;
    if (ev.target !== document.body && !this.root.contains(ev.target)) return;
    if (document.querySelector('.modal-overlay, .wd-ask, .wd-setup')) return;
    var data = ev.clipboardData, t = data && data.getData('text/plain'), files = data ? data.files : [];
    clearTimeout(this.pasteTimer); ev.preventDefault();
    var ours = !!t && t === this.clipMark;
    if (!ours && files && files.length) this.addFiles(files, null, true);
    else if (!ours && t && SVG_TEXT.test(t)) this.addPicture(new File([t], 'pasted.svg', { type: 'image/svg+xml' }));
    else if (this.clip && (!t || !this.clipMark || ours)) this.paste();
    else if (t && t.indexOf('dayplait-canvas:') !== 0) this.pasteText(t);
  };

  /* ----- layers panel, on the right ----- */
  var KIND = { image: 'Image', rect: 'Rectangle', ellipse: 'Ellipse', diamond: 'Diamond', sticky: 'Sticky note', text: 'Text', line: 'Line', arrow: 'Arrow', pen: 'Drawing', code: 'Code block' };
  function layerName(e) { var line = String(e.text || '').trim().split('\n')[0]; return line ? (line.length > 60 ? line.slice(0, 60) + '…' : line) : KIND[e.type] || 'Element'; }
  /* what a thumbnail depends on: everything but where the element is */
  function thumbKey(e, dark, picture) { return JSON.stringify([picture, e.asset, dark, e.id, e.type, e.text, e.color, e.stroke, e.fillStyle, e.sw, e.dash, e.op, e.a, e.rough, e.seed, e.ff, e.fs, e.cfs, e.lang, e.cth, e.ah0, e.ah1, Math.round(e.w), Math.round(e.h), e.pts && [e.pts.length, e.pts[0], e.pts[e.pts.length - 1]], e.cp]); }
  P.thumb = function (e, key) {
    if (this.thumbs[e.id] && this.thumbs[e.id].key === key) return this.thumbs[e.id].svg;
    var copy = Object.assign({}, e, { id: 'thumb-' + e.id }), u = drawnBounds([copy]), defs = {}, body = renderEl(copy, this.T, null, defs, this.href), pad = 4;
    var svg = '<svg viewBox="' + f(u.x - pad) + ' ' + f(u.y - pad) + ' ' + f(Math.max(u.w, 1) + pad * 2) + ' ' + f(Math.max(u.h, 1) + pad * 2) + '" aria-hidden="true"><defs>' + Object.keys(defs).map(function (k) { return defs[k]; }).join('') + '</defs>' + body + '</svg>';
    this.thumbs[e.id] = { key: key, svg: svg };
    return svg;
  };
  P.showLayers = function (open) {
    if (open === this.layersOpen) return;
    this.endDrag(); this.finishGroupName(true);
    if (open && this.libOpen) this.toggleLibrary();
    this.layersOpen = open;
    if (this.layersEl) { this.layersEl.remove(); this.layersEl = null; }
    if (open) {
      var self = this, d = document.createElement('aside');
      d.className = 'cv-layers'; d.setAttribute('aria-label', 'Layers');
      function tool(act, icon, label, v) { return '<button class="cv-b" data-act="' + act + '"' + (v ? ' data-v="' + v + '"' : '') + ' title="' + label + '" aria-label="' + label.replace(/ \(.*/, '') + '">' + ic(icon, 17) + '</button>'; }
      d.innerHTML = '<div class="cv-side-head"><strong>Layers</strong><button class="cv-b" data-act="layers" title="Close" aria-label="Close layers">' + ic('x') + '</button></div>' +
        '<div class="cv-ly-tools" role="toolbar" aria-label="Arrange the selected layers">' + tool('layer', 'front', 'Bring to front (Ctrl Shift ])', 'front') + tool('layer', 'up', 'Bring forward (Ctrl ])', 'forward') + tool('layer', 'down', 'Send backward (Ctrl [)', 'backward') + tool('layer', 'backmost', 'Send to back (Ctrl Shift [)', 'back') +
        '<span class="cv-sep"></span>' + tool('group', 'group', 'Group (Ctrl G)') + tool('ungroup', 'ungroup', 'Ungroup (Ctrl Shift G)') + tool('dup', 'copy', 'Duplicate (Ctrl D)') + tool('del', 'trash', 'Delete (Del)') + '</div>' +
        '<div class="cv-side-body"><div class="cv-ly-list"></div></div>';
      d.addEventListener('keydown', function (ev) { self.layersKey(ev); });
      d.addEventListener('pointerdown', function (ev) { self.layersDown(ev); });
      d.addEventListener('focusout', function (ev) { if (ev.target.classList.contains('cv-rename')) self.finishGroupName(true); });
      this.root.appendChild(d); this.layersEl = d; this.lySig = ''; this.lySel = '';
      this.addGrip(d, 'l', 'layers', 300, 'Resize layers panel');
      this.renderLayers();
    }
    this.buildBars();
  };
  P.toggleLayers = function (open) {
    if (open === undefined) open = !this.layersOpen;
    this.closeMenus();
    if (open && !this.wide && this.boardsOpen) this.showBoards(false);
    this.showLayers(open);
    try { window.localStorage.setItem('wd-layers-open', open ? '1' : '0'); } catch (e) {}
    var next = this.root.querySelector(open ? '.cv-layers [data-act="layers"]' : '.cv-tr [data-act="layers"]');
    if (next) next.focus({ preventScroll: true });
  };
  P.renderLayers = function () {
    var el = this.layersEl; if (!el || !this.board || this.holding) return;
    var self = this, T = this.T, els = this.board.els, sel = this.sel, keys = {};
    els.forEach(function (e) { keys[e.id] = thumbKey(e, T.dark, e.type === 'image' ? self.href(e.asset) : ''); });
    var renaming = this.groupRename;
    if (renaming && !els.some(function (e) { return e.g === renaming; })) renaming = this.groupRename = '';
    /* a name being typed is never rebuilt underneath the person typing it */
    var box = el.querySelector('.cv-rename'); if (renaming && box && box.getAttribute('data-id') === renaming) return;
    var sig = JSON.stringify([this.board.id, sel, this.lyClosed, renaming, this.board.links.length > 0, els.map(function (e) { return [keys[e.id], e.g, e.gn]; })]);
    if (sig === this.lySig) return;
    this.lySig = sig;
    var chosen = this.selEls();
    Array.prototype.forEach.call(el.querySelectorAll('.cv-ly-tools [data-act]'), function (b) {
      var a = b.getAttribute('data-act');
      b.disabled = !chosen.length || (a === 'group' && (chosen.length < 2 || chosen.every(function (e) { return e.g && e.g === chosen[0].g; }))) || (a === 'ungroup' && !chosen.some(function (e) { return e.g; }));
    });
    var order = this.lyOrder = [], groupNo = 0, tree = layerTree(els);
    var groups = tree.filter(function (n) { return n.g; }).length;
    function only(g) { return self.groupSelected(g); }
    function row(e, indent) {
      var on = sel.indexOf(e.id) >= 0, name = layerName(e);
      order.push(e.id);
      return '<div class="cv-ly-row' + (indent ? ' cv-ly-child' : '') + '" data-layer="' + esc(e.id) + '"><button class="cv-mi' + (on ? ' on' : '') + '" data-act="layerpick" data-id="' + esc(e.id) + '" aria-pressed="' + on + '" title="' + (KIND[e.type] || '') + '"><span class="cv-ly-thumb">' + self.thumb(e, keys[e.id]) + '</span><span class="cv-grow">' + esc(name) + '</span></button></div>';
    }
    var h = tree.map(function (n) {
      if (n.el) return row(n.el, false);
      /* numbered from the bottom, so a new group on top does not renumber the others */
      var number = 'Group ' + (groups - groupNo++), label = groupName(n.items, n.g) || number, open = !self.lyClosed[n.g], on = n.items.every(function (e) { return sel.indexOf(e.id) >= 0; });
      self.lyLabels[n.g] = label;
      return '<div class="cv-ly-row cv-ly-group' + (n.items[0].gs === 'library' ? ' cv-ly-lib' : '') + '" data-group="' + esc(n.g) + '"><button class="cv-x" data-act="layertoggle" data-id="' + esc(n.g) + '" aria-expanded="' + open + '" aria-label="' + (open ? 'Collapse ' : 'Expand ') + esc(label) + '"><span class="cv-chev">' + ic('chev', 14) + '</span></button>' +
        (renaming === n.g ? '<input type="text" data-nospell class="cv-rename" data-id="' + esc(n.g) + '" value="' + esc(label) + '" maxlength="80" aria-label="Group name">'
          : '<button class="cv-mi' + (on ? ' on' : '') + '" data-act="layergroup" data-id="' + esc(n.g) + '" aria-pressed="' + on + '" title="' + (only(n.g) ? 'Click to rename' : 'Select the group. Click again to rename') + '">' + ic('folder', 16) + '<span class="cv-grow">' + esc(label) + '</span>' + (n.items[0].gs === 'library' ? '<span class="cv-badge-lib">Library</span>' : '') + (only(n.g) ? '<span class="cv-pencil">' + ic('edit', 14) + '</span>' : '') + '<span class="cv-key">' + n.items.length + '</span></button>') + '</div>' +
        (open ? n.items.map(function (e) { return row(e, true); }).join('') : '');
    }).join('');
    if (!els.length) h = '<p class="cv-muted">Nothing on this board yet. Draw a shape and it appears here.</p>';
    else h += '<p class="cv-muted">The top of the list is the front. Drag to reorder, or onto a group to add to it. Click a selected group to rename it.' + (this.board.links.length ? ' Connectors are always drawn in front.' : '') + '</p>';
    var body = el.querySelector('.cv-side-body'), keep = body.scrollTop;
    redraw(el.querySelector('.cv-ly-list'), h);
    body.scrollTop = keep;
    /* show what was just picked on the drawing */
    if (sel.join() !== this.lySel && !el.contains(document.activeElement)) { var first = el.querySelector('.cv-ly-row .cv-mi.on'); if (first) first.scrollIntoView({ block: 'nearest' }); }
    this.lySel = sel.join();
  };
  P.members = function (g) { return this.board.els.filter(function (e) { return e.g === g; }).map(function (e) { return e.id; }); };
  /* is this group, and nothing else, selected? */
  P.groupSelected = function (g) { var ids = this.members(g), sel = this.sel; return ids.length > 0 && ids.length === sel.length && ids.every(function (i) { return sel.indexOf(i) >= 0; }); };
  /* ----- naming a group, in place ----- */
  P.startGroupName = function (g) {
    this.finishGroupName(true);
    this.groupRename = g; this.lySig = ''; this.renderLayers();
    var input = this.layersEl && this.layersEl.querySelector('.cv-rename'); if (input) { input.focus(); input.select(); }
  };
  /* close the name box, keeping the new name if asked and it is not blank */
  P.finishGroupName = function (keep, refocus) {
    var g = this.groupRename, input = this.layersEl && this.layersEl.querySelector('.cv-rename');
    if (!g) return;
    this.groupRename = '';
    var value = input ? input.value.trim().slice(0, 80) : '', members = this.board.els.filter(function (e) { return e.g === g; });
    if (keep && value && members.length && value !== this.lyLabels[g]) {
      this.snap(); members.forEach(function (e) { e.gn = value; }); this.lyLabels[g] = value; this.changed();
    }
    this.lySig = ''; this.renderLayers();
    if (refocus) { var b = this.layersEl && this.layersEl.querySelector('[data-act="layergroup"][data-id="' + g.replace(/["\\]/g, '') + '"]'); if (b) b.focus(); }
  };
  /* Click picks, Ctrl or Cmd adds and removes, Shift picks everything between */
  P.pickLayers = function (ids, ev) {
    if (this.editing) this.commitEdit();
    var sel = this.sel, next, order = this.lyOrder || [];
    var from = order.indexOf(this.lyAnchor), to = order.indexOf(ids[0]);
    if (ev.shiftKey && from >= 0 && to >= 0) next = order.slice(Math.min(from, to), Math.max(from, to) + 1);
    else if (ev.metaKey || ev.ctrlKey) {
      var all = ids.every(function (i) { return sel.indexOf(i) >= 0; });
      next = all ? sel.filter(function (i) { return ids.indexOf(i) < 0; }) : sel.concat(ids.filter(function (i) { return sel.indexOf(i) < 0; }));
    } else next = ids.slice();
    if (!ev.shiftKey) this.lyAnchor = ids[0];
    this.tool = 'select'; this.select(next); this.refreshBars();
  };
  P.layersDown = function (ev) {
    if (ev.button !== 0 || (ev.target.closest && ev.target.closest('input'))) return;
    var self = this, el = this.layersEl, hit = ev.target.closest && ev.target.closest('.cv-ly-row .cv-mi');
    if (!hit) { this.press(ev); return; }
    var id = hit.getAttribute('data-id'), isGroup = hit.getAttribute('data-act') === 'layergroup', mine = isGroup ? this.members(id) : [id], sel = this.sel;
    /* dragging something that is selected takes the whole selection with it */
    var ids = mine.every(function (i) { return sel.indexOf(i) >= 0; }) && sel.length > mine.length ? sel.slice() : mine;
    var headerOnly = isGroup && ids.length === mine.length;
    var first = this.board.els.filter(function (e) { return e.id === mine[0]; })[0];
    function lifted(on) { Array.prototype.forEach.call(el.querySelectorAll('.cv-ly-row'), function (r) { var g = r.getAttribute('data-group'); if (ids.indexOf(r.getAttribute('data-layer')) >= 0 || (g && self.members(g).every(function (i) { return ids.indexOf(i) >= 0; }))) r.classList.toggle('cv-lifted', on); }); }
    this.press(ev, {
      name: isGroup && headerOnly ? this.lyLabels[id] : ids.length > 1 ? ids.length + ' layers' : layerName(first),
      scroller: el.querySelector('.cv-side-body'),
      start: function () { lifted(true); },
      over: function (under, e) {
        if (!el.contains(under)) return null;
        var row = under.closest('.cv-ly-row'), to = null, mark = row;
        if (!row) { var body = under.closest('.cv-side-body'); if (!body) return null; var rows = el.querySelectorAll('.cv-ly-row'); mark = rows[rows.length - 1]; if (!mark || e.clientY < mark.getBoundingClientRect().bottom) return null; to = { end: true }; }
        else {
          var box = row.getBoundingClientRect(), part = (e.clientY - box.top) / box.height, g = row.getAttribute('data-group'), layer = row.getAttribute('data-layer');
          if (g) to = { group: g, place: headerOnly ? (part < 0.5 || !self.lyClosed[g] ? 'above' : 'below') : part < 0.3 ? 'above' : part > 0.7 && self.lyClosed[g] ? 'below' : 'into' };
          else {
            var inGroup = self.board.els.filter(function (x) { return x.id === layer; })[0].g;
            /* groups do not nest, so a dragged group goes beside another group */
            to = headerOnly && inGroup ? { group: inGroup, place: 'above' } : { id: layer, place: part < 0.5 ? 'above' : 'below' };
            if (headerOnly && inGroup) mark = el.querySelector('.cv-ly-group[data-group="' + inGroup.replace(/["\\]/g, '') + '"]') || row;
          }
        }
        var result = moveLayers(self.board.els, ids, to);
        return result ? { key: JSON.stringify(to), el: mark, side: to.end ? 'below' : to.place, result: result } : null;
      },
      mark: function (t, on) { t.el.classList.toggle('cv-drop-' + t.side, on); },
      drop: function (t) { self.snap(); self.board.els = t.result; self.sel = ids; self.tool = 'select'; self.changed(); },
      finish: function () { lifted(false); }
    });
  };
  P.layersKey = function (ev) {
    var t = ev.target, act = t.getAttribute && t.getAttribute('data-act');
    if (t.classList.contains('cv-rename')) {
      if (ev.key === 'Enter') { ev.preventDefault(); this.finishGroupName(true, true); }
      else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); this.finishGroupName(false, true); }
      return;
    }
    if (act === 'layergroup' && ev.key === 'F2') { ev.preventDefault(); this.startGroupName(t.getAttribute('data-id')); return; }
    if ((act === 'layerpick' || act === 'layergroup') && ev.altKey && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')) {
      ev.preventDefault(); ev.stopPropagation();
      var id = t.getAttribute('data-id'), ids = act === 'layergroup' ? this.members(id) : [id], sel = this.sel;
      if (!ids.every(function (i) { return sel.indexOf(i) >= 0; })) this.select(ids);
      this.layer(ev.key === 'ArrowUp' ? 'forward' : 'backward'); this.renderLayers();
      return;
    }
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); this.toggleLayers(false); }
  };

  P.moreMenu = function () {
    this.openMenu('more', 'cv-more', mi('library', 'library', 'Library', '', { on: this.libOpen }) + mi('grid', 'grid', 'Show grid', "Ctrl+'", { on: this.grid }) + mi('snap', 'snap', 'Snap to grid', '', { on: this.snapOn }) + mi('lock', 'lock', 'Keep tool active', 'Q', { on: this.locked }) + '<hr>' + mi('fit', 'fit', 'Fit everything', 'Shift+1') + mi('fitsel', 'fit', 'Fit selection', 'Shift+2'));
  };
  P.showHelp = function () {
    var rows = [['Tools', 'H hand · V select · R rectangle · D diamond · O ellipse · A arrow · L line · P draw · T text · S sticky note · E eraser (or the numbers 0–9)'],
      ['Draw', 'Drag on the canvas. Hold <kbd>Shift</kbd> for a square, a circle or a straight angle'], ['Curve', 'Select an arrow or line and drag the filled dot in its middle to curve it; drag it back to straighten'], ['Bends', 'Select an arrow or line and click its line to add a sharp bend; drag a bend to move it (<kbd>Shift</kbd> lines it up), double-click or <kbd>Del</kbd> to remove it. By keyboard: <kbd>[</kbd> <kbd>]</kbd> choose a point, <kbd>B</kbd> add, arrow keys move, <kbd>H</kbd> <kbd>V</kbd> square the corner while one is chosen'],
      ['Edit text', 'Double-click a shape, line, arrow or empty space, or select one and press <kbd>Enter</kbd>'], ['Connect', 'Draw or drag the tip of a line or arrow onto an object. Near its edge the tip stays on that spot; further inside it faces the other end. Attached tips follow when the object moves. Hold <kbd>Shift</kbd>, <kbd>Ctrl</kbd> or <kbd>Cmd</kbd> not to attach; drag the line itself to detach it'], ['Arrowheads', 'Under Edges, choose one end or both'], ['Code block', 'Press <kbd>C</kbd> and drag. Double-click to edit. If the code is longer than the block, use <b>More…</b> to read all of it in a popup'], ['Move', 'Drag. <kbd>Alt</kbd>+drag duplicates. Arrow keys nudge, <kbd>Shift</kbd> nudges more'],
      ['Pan', 'Hold <kbd>Space</kbd> and drag, use the hand tool, or scroll'], ['Zoom', '<kbd>Z</kbd> magnifier (press again to switch between + and −): drag a box to zoom to it, <kbd>Alt</kbd> flips · <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + scroll or pinch · <kbd>Ctrl +</kbd> <kbd>Ctrl -</kbd> <kbd>Ctrl 0</kbd>'],
      ['Fit', '<kbd>Shift 1</kbd> everything · <kbd>Shift 2</kbd> selection'], ['Select', 'Click, <kbd>Shift</kbd>-click, drag a box, <kbd>Ctrl A</kbd> for all'],
      ['Edit', '<kbd>Ctrl C</kbd> <kbd>X</kbd> <kbd>V</kbd> · <kbd>Ctrl D</kbd> duplicate · <kbd>Del</kbd> delete · <kbd>Ctrl Z</kbd> undo'], ['Groups', '<kbd>Ctrl G</kbd> group · <kbd>Ctrl Shift G</kbd> ungroup. Clicking one member selects the whole group; <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+click picks a single element'], ['Layers', '<kbd>Ctrl ]</kbd> forward · <kbd>Ctrl [</kbd> backward · add <kbd>Shift</kbd> for front / back'],
      ['Boards', 'The button beside the menu opens the panel. Click the open board’s name to rename it (or press <kbd>F2</kbd>). Drag a board onto a collection to move it, or press <kbd>Alt</kbd> and the up or down arrow'], ['Images', 'Paste a copied image or image file, drop one on the board, or use Open file. One at a time, including SVG. Drag a corner to resize; hold <kbd>Shift</kbd> to stretch'], ['Resize text', 'Select the text and drag a handle'], ['Export', 'Export saves the whole drawing, or choose <b>an area</b> and drag a box around what you want'], ['Layers panel', 'The layers button at the top right lists everything on the board, front first. Click to select, drag to reorder or into a group; click a selected group (or press <kbd>F2</kbd>) to rename it; <kbd>Alt</kbd> and the up or down arrow also moves a layer'], ['Library', 'Drop a <b>.excalidrawlib</b> file on the window, or open the Library and choose Import. Free libraries: libraries.excalidraw.com'], ['Other', '<kbd>Q</kbd> keep tool active']];
    var old = this.root.querySelector('.cv-help-wrap'); if (old) old.remove();
    var d = document.createElement('div'); d.className = 'cv-help-wrap'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Help and keyboard shortcuts');
    d.innerHTML = '<div class="cv-help"><div class="cv-help-head"><strong>Help and shortcuts</strong><button class="cv-op" data-act="closehelp">Close</button></div><table>' + rows.map(function (r) { return '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>'; }).join('') + '</table></div>';
    this.root.appendChild(d);
  };
  /* everything on the board, measured as drawn: text that spills out, bent connectors and arrowheads included */
  P.drawingArea = function () {
    var els = this.board.els, u = drawnBounds(els); if (!u) return null;
    var probe = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), sc = this.sceneSvg(els, this.board.links, null);
    probe.setAttribute('class', 'cv-probe'); probe.innerHTML = sc.defs + '<g>' + sc.body + '</g>'; this.root.appendChild(probe);
    var g = null; try { g = probe.lastChild.getBBox(); } catch (e) {} probe.remove();
    if (g && g.width + g.height > 0) u = union([{ type: 'rect', x: u.x, y: u.y, w: u.w, h: u.h }, { type: 'rect', x: g.x, y: g.y, w: g.width, h: g.height }]);
    var pad = 24;
    return { x: Math.floor(u.x - pad), y: Math.floor(u.y - pad), w: Math.ceil(u.w + pad * 2), h: Math.ceil(u.h + pad * 2) };
  };
  /* -> { svg, w, h } for an area of the drawing; pictures maps each picture's name to a data address */
  P.exportSvg = function (area, css, pictures) {
    var sc = this.sceneSvg(this.board.els, this.board.links, null, function (name) { return (pictures && pictures[name]) || false; });
    var at = ' x="' + f(area.x) + '" y="' + f(area.y) + '" width="' + f(area.w) + '" height="' + f(area.h) + '"';
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + f(area.w) + '" height="' + f(area.h) + '" viewBox="' + f(area.x) + ' ' + f(area.y) + ' ' + f(area.w) + ' ' + f(area.h) + '">' + (css ? '<style>' + css + '</style>' : '') + sc.defs + '<rect' + at + ' fill="' + this.T.bg + '"/>' + sc.body + '</svg>';
    return { svg: svg, w: area.w, h: area.h };
  };
  /* load the board's pictures, put them inside the export, and find how much detail the PNG needs */
  P.buildExport = function (area) {
    var self = this, els = this.board.els.filter(function (e) { return e.type === 'image'; }), pictures = {}, detail = 0;
    return Promise.all(els.map(function (e) {
      var a = self.asset(e.asset);
      return Promise.resolve(a.ready).then(function () {
        if (!a.blob) return;
        var inside = e.x < area.x + area.w && e.x + e.w > area.x && e.y < area.y + area.h && e.y + e.h > area.y;
        return new Promise(function (resolve) { var r = new FileReader(); r.onload = function () { pictures[e.asset] = r.result; resolve(); }; r.onerror = resolve; r.readAsDataURL(a.blob); })
          .then(function () { if (inside && !/\.svg$/.test(e.asset)) return decode(a.blob).then(function (img) { detail = Math.max(detail, img.naturalWidth / Math.max(e.w, 1), img.naturalHeight / Math.max(e.h, 1)); }, function () {}); });
      });
    })).then(function () { return new Promise(function (resolve) { self.fontCss(resolve); }); })
      .then(function (css) { var out = self.exportSvg(area, css, pictures); out.detail = detail; return out; });
  };
  /* -> { blob, scale }; tries again smaller if the system cannot make an image that large */
  P.renderPng = function (ex, scale) {
    var self = this;
    return decode(new Blob([ex.svg], { type: 'image/svg+xml;charset=utf-8' })).then(function (img) {
      var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(ex.w * scale)); c.height = Math.max(1, Math.round(ex.h * scale));
      var g = c.getContext('2d'); g.scale(scale, scale); g.drawImage(img, 0, 0, ex.w, ex.h);
      return new Promise(function (resolve) { c.toBlob(resolve, 'image/png'); });
    }).then(function (blob) {
      if (blob) return { blob: blob, scale: scale };
      if (scale > 0.25) return self.renderPng(ex, scale / 2);
      throw new Error('too large');
    });
  };
  P.safeName = function () { return ((this.board && this.board.name) || 'board').replace(/[^\p{L}\p{M}\p{N}_\- ]+/gu, '').trim().replace(/\s+/g, '-') || 'board'; };
  P.exportMenu = function () {
    this.endCrop();
    this.openMenu('export', 'cv-export', '<h5>Whole drawing</h5>' + mi('exp-png', 'image', 'Save as PNG') + mi('exp-svg', 'image', 'Save as SVG') + mi('exp-copy', 'copy', 'Copy PNG to clipboard') + '<hr>' + mi('exp-area', 'crop', 'Choose an area…'));
  };
  /* kind: png, svg or copy. area: a part of the drawing, or null for all of it */
  P.doExport = function (kind, area) {
    var self = this, name = this.safeName() + (area ? '-area' : '');
    this.closeMenus();
    area = area || (this.board.els.length ? this.drawingArea() : null);
    if (!area) { this.toast('Nothing to export yet.'); return; }
    var built = this.buildExport(area);
    if (kind === 'svg') { built.then(function (ex) { self.save(name + '.svg', ex.svg, 'image/svg+xml'); }, function () { self.toast('Could not export.'); }); return; }
    var png = built.then(function (ex) { return self.renderPng(ex, exportScale(ex.w, ex.h, ex.detail)); });
    function reduced(p) { return p.scale < 1 ? ' at reduced resolution, because the area is very large' : ''; }
    function blocked() { self.toast('Copy was blocked. Use Save as PNG instead.'); }
    if (kind === 'copy') {
      /* the clipboard must be asked during the click itself, with the image to follow */
      try { navigator.clipboard.write([new ClipboardItem({ 'image/png': png.then(function (p) { return p.blob; }) })]).then(function () { return png.then(function (p) { self.toast('PNG copied to the clipboard' + reduced(p)); }); }).catch(blocked); } catch (e) { png.catch(function () {}); blocked(); }
      return;
    }
    png.then(function (p) { if (p.scale < 1) self.toast('Saving' + reduced(p) + '. Save as SVG keeps full detail.'); self.save(name + '.png', p.blob, 'image/png'); }, function () { self.toast('Could not make the PNG. Save as SVG instead.'); });
  };

  /* ----- choosing the area to export ----- */
  P.startCrop = function () {
    var self = this;
    this.closeMenus(); this.endCrop();
    if (this.editing) this.commitEdit();
    if (!this.board.els.length) { this.toast('Nothing to export yet.'); return; }
    var u = this.sel.length ? drawnBounds(this.selEls()) : null;
    this.crop = u ? { x: u.x - 12, y: u.y - 12, w: u.w + 24, h: u.h + 24 } : { x: 0, y: 0, w: 0, h: 0 };
    var d = document.createElement('div'); d.className = 'cv-crop'; d.tabIndex = -1; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Choose the area to export');
    d.innerHTML = '<div class="cv-crop-box">' + ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map(function (h) { return '<span class="cv-crop-h" data-h="' + h + '"></span>'; }).join('') + '</div>' +
      '<div class="cv-crop-bar"><span class="cv-crop-note" role="status"></span><button class="cv-primary" data-crop="png">Save PNG</button><button class="cv-op" data-crop="svg">Save SVG</button><button class="cv-op" data-crop="copy">Copy</button><button class="cv-op" data-crop="cancel">Cancel</button></div>';
    this.root.appendChild(d); this.cropEl = d;
    var drag = null;
    d.addEventListener('pointerdown', function (ev) {
      if (ev.target.closest('.cv-crop-bar') || ev.button !== 0) return;
      ev.preventDefault(); d.setPointerCapture(ev.pointerId);
      var p = self.world(ev), c = self.crop, h = ev.target.getAttribute('data-h');
      if (h) drag = { h: h, x0: c.x, y0: c.y, x1: c.x + c.w, y1: c.y + c.h };
      else if (ev.target.classList.contains('cv-crop-box')) drag = { move: true, dx: p.x - c.x, dy: p.y - c.y };
      else drag = { h: 'se', x0: p.x, y0: p.y, x1: p.x, y1: p.y };
    });
    d.addEventListener('pointermove', function (ev) {
      if (!drag) return;
      var p = self.world(ev), c = self.crop;
      if (drag.move) { c.x = p.x - drag.dx; c.y = p.y - drag.dy; }
      else {
        if (drag.h.indexOf('w') >= 0) drag.x0 = p.x; if (drag.h.indexOf('e') >= 0) drag.x1 = p.x;
        if (drag.h.indexOf('n') >= 0) drag.y0 = p.y; if (drag.h.indexOf('s') >= 0) drag.y1 = p.y;
        c.x = Math.min(drag.x0, drag.x1); c.y = Math.min(drag.y0, drag.y1); c.w = Math.abs(drag.x1 - drag.x0); c.h = Math.abs(drag.y1 - drag.y0);
      }
      self.placeCrop();
    });
    function stop() { drag = null; var c = self.crop; if (c && (c.w * self.zoom < 6 || c.h * self.zoom < 6)) { c.w = c.h = 0; self.placeCrop(); } }
    d.addEventListener('pointerup', stop); d.addEventListener('pointercancel', stop);
    d.addEventListener('wheel', function (ev) { self.onWheel(ev); self.placeCrop(); }, { passive: false });
    d.addEventListener('click', function (ev) {
      ev.stopPropagation();
      var b = ev.target.closest('[data-crop]'); if (b) self.finishCrop(b.getAttribute('data-crop'));
    });
    this.placeCrop(); d.focus({ preventScroll: true });
  };
  P.placeCrop = function () {
    var d = this.cropEl, c = this.crop; if (!d) return;
    var has = c.w > 0 && c.h > 0, box = d.querySelector('.cv-crop-box'), s = this.screen(c.x, c.y);
    d.classList.toggle('cv-crop-empty', !has); box.hidden = !has;
    box.style.left = s.x + 'px'; box.style.top = s.y + 'px'; box.style.width = c.w * this.zoom + 'px'; box.style.height = c.h * this.zoom + 'px';
    d.querySelector('.cv-crop-note').textContent = has ? Math.round(c.w) + ' × ' + Math.round(c.h) : 'Drag to choose the area';
    Array.prototype.forEach.call(d.querySelectorAll('[data-crop]'), function (b) { b.disabled = !has && b.getAttribute('data-crop') !== 'cancel'; });
  };
  P.finishCrop = function (kind) {
    var c = this.crop;
    if (kind !== 'cancel' && !(c && c.w > 0 && c.h > 0)) return;
    var area = c && { x: Math.round(c.x), y: Math.round(c.y), w: Math.max(1, Math.round(c.w)), h: Math.max(1, Math.round(c.h)) };
    this.endCrop();
    if (kind !== 'cancel') this.doExport(kind, area);
  };
  P.endCrop = function () { if (this.cropEl) { this.cropEl.remove(); this.cropEl = null; this.root.focus({ preventScroll: true }); } this.crop = null; };
  P.save = function (name, data, mime) {
    var self = this;
    if (this.opts.saveFile) { this.opts.saveFile(name, data, mime).then(function (r) { self.toast(r && r.ok ? (r.path ? 'Saved to ' + r.path : 'Saved ' + name) : 'Could not save: ' + ((r && r.error) || 'blocked')); }); return; }
    try { var b = data instanceof Blob ? data : new Blob([data], { type: mime }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); this.toast('Saved ' + name); } catch (e) { this.toast('Could not save.'); }
  };


  /* ----- library panel ----- */
  P.toggleLibrary = function () {
    /* the library and the layers share the right-hand side */
    if (!this.libOpen && this.layersOpen) this.showLayers(false);
    this.libOpen = !this.libOpen;
    if (this.libOpen && !this.wide && this.boardsOpen) this.showBoards(false);
    var old = this.root.querySelector('.cv-side'); if (old) old.remove();
    if (this.libOpen) {
      var d = document.createElement('aside'); d.className = 'cv-side'; d.setAttribute('aria-label', 'Library');
      d.innerHTML = '<div class="cv-side-head"><strong>Library</strong><button class="cv-op" data-act="libimport" title="Import .excalidrawlib files">Import…</button><button class="cv-b" data-act="library" aria-label="Close library">' + ic('x') + '</button></div><input class="cv-side-search" type="search" data-act="libsearch" placeholder="Search library" aria-label="Search library"><div class="cv-side-body"></div>';
      this.root.appendChild(d); this.libEl = d; this.libQ = ''; this.loadLibraries();
      this.addGrip(d, 'l', 'library', 300, 'Resize library panel');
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
  P.insertConverted = function (src, cx, cy, name) {
    var conv = fromExcalidraw(src);
    if (!conv.els.length) { this.toast(conv.skipped ? 'Nothing to insert: images and frames are not supported.' : 'That item is empty.'); return; }
    var r = this.svg.getBoundingClientRect();
    if (cx === undefined) { cx = (r.width / 2 - this.px) / this.zoom; cy = (r.height / 2 - this.py) / this.zoom; }
    placeAt(conv.els, cx, cy);
    /* a library item with several parts is placed as one group, named after the item and numbered when it is placed again */
    if (name && conv.els.length > 1) {
      var base = String(name).trim().slice(0, 70) || 'Library item', used = {};
      this.board.els.forEach(function (e) { if (e.gn) used[e.gn] = 1; });
      var n = 1, gname = base; while (used[gname]) { n++; gname = base + ' ' + n; }
      var gid = 'g' + uid();
      conv.els.forEach(function (e) { e.g = gid; e.gn = gname.slice(0, 80); e.gs = 'library'; });
    }
    this.snap(); var self = this; conv.els.forEach(function (e) { self.board.els.push(e); });
    this.tool = 'select'; this.sel = conv.els.map(function (e) { return e.id; });
    this.changed(); this.root.focus({ preventScroll: true });
    if (conv.skipped) this.toast('Inserted. ' + conv.skipped + ' image/frame element(s) were skipped.');
  };
  P.saveBoardFile = function () {
    var self = this, W = window.WD, file = { type: 'dayplait-board', version: 1, els: this.board.els, links: this.board.links }, name = this.safeName() + '.dayplait-board.json';
    Promise.resolve(W && W.images ? W.images.pack({ boards: [this.board] }) : {}).then(function (pictures) {
      if (Object.keys(pictures).length) file.images = pictures;
      self.save(name, JSON.stringify(file, null, 2), 'application/json');
    });
  };
  P.insertNative = function (o) {
    var self0 = this, W = window.WD;
    if (o.images && W && W.images) { W.images.unpack(o.images).then(function () { self0.retryPictures(); self0.insertNative({ els: o.els, links: o.links }); }, function () { self0.toast('Could not save the pictures in that file.'); }); return; }
    var src = cleanBoard(JSON.parse(JSON.stringify({ els: o.els, links: o.links }))), map = {}, groups = {};
    var els = src.els.map(function (c) { var nid = uid(); map[c.id] = nid; c.id = nid; if (c.dk) c.dk = newDk(); if (c.g) { if (!own(groups, c.g)) groups[c.g] = 'g' + uid(); c.g = groups[c.g]; } return c; });
    var links = src.links.map(function (l) { return [map[l[0]], map[l[1]]].concat(l.slice(2)); });
    rebind(els, map);
    if (!els.length) return; this.snap(); var self = this;
    els.forEach(function (e) { self.board.els.push(e); }); links.forEach(function (l) { self.board.links.push(l); });
    this.sel = els.map(function (e) { return e.id; }); this.changed(); this.toast('Inserted ' + els.length + ' element(s)');
  };
  P.insertLibItem = function (li, ii, cx, cy) { var lib = this.libs && this.libs[li], it = lib && lib.items[ii]; if (it) this.insertConverted(it.elements, cx, cy, it.name || (lib && lib.name) || 'Library item'); };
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
    /* WebView2 can zoom the whole page on a pinch before the wheel event reaches us: stop that anywhere over the board */
    this.root.addEventListener('wheel', function (e) { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
    /* Safari-style pinch events (macOS WebKit) */
    var gz = 1;
    this.svg.addEventListener('gesturestart', function (e) { e.preventDefault(); gz = self.zoom / (e.scale || 1); });
    this.svg.addEventListener('gesturechange', function (e) { e.preventDefault(); var r = self.svg.getBoundingClientRect(); self.setZoom(gz * (e.scale || 1), e.clientX - r.left, e.clientY - r.top); });
    /* the zoom buttons must not take focus from a text box being typed in: that would finish the edit */
    this.root.addEventListener('mousedown', function (ev) { if (self.editing && ev.target.closest && ev.target.closest('[data-act="zoomin"],[data-act="zoomout"],[data-act="zoomreset"],[data-act="tzoomin"],[data-act="tzoomout"]')) ev.preventDefault(); });
    this.root.addEventListener('input', function (ev) {
      var t = ev.target;
      if (!t || !t.matches || !t.matches('[data-act="zoomsens"]')) return;
      var v = clamp(parseFloat(t.value) || 1, 0.25, 3);
      if (window.WD && window.WD.setPref) window.WD.setPref('wd-cv-zoom-sens', v);
      t.setAttribute('aria-valuetext', v + ' times');
      var o = t.parentNode.querySelector('output'); if (o) o.textContent = v + '×';
    });
    this.svg.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    this.root.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-tool],[data-act]'); if (!b || !self.root.contains(b)) return;
      if (b.hasAttribute('data-tool')) { self.setTool(b.getAttribute('data-tool')); return; }
      var a = b.getAttribute('data-act'), v = b.getAttribute('data-v'), id = b.getAttribute('data-id'), api = self.api || {};
      if (!b.closest('.cv-menu') && a !== 'mainmenu' && a !== 'more' && a !== 'exportmenu' && self.menuKind) self.closeMenus();
      var keepOpen = ['theme', 'bgcolor', 'reset', 'grid', 'snap', 'lock'];
      var closeAfter = !!b.closest('.cv-menu') && keepOpen.indexOf(a) < 0;
      switch (a) {
        case 'mainmenu': self.resetArmed = false; self.mainMenu(); break;
        case 'more': self.moreMenu(); break;
        case 'open': { var fi0 = self.root.querySelector('.cv-file'); if (fi0) fi0.click(); break; }
        case 'savefile': self.saveBoardFile(); break;
        case 'reset': if (!self.resetArmed) { self.resetArmed = true; self.mainMenu(); } else { self.resetArmed = false; self.snap(); self.board.els = []; self.board.links = []; self.sel = []; self.changed(); self.toast('Canvas cleared. You can undo this.'); } break;
        case 'boards': self.toggleBoards(); break;
        /* another board opens; the open board's name becomes editable */
        case 'board': {
          if (self.dragged) break;
          var open = (api.boards || []).filter(function (x) { return x.id === id; })[0];
          if (open && open.current) self.startRename('board', id); else { if (api.switchBoard) api.switchBoard(id); self.boardChosen(); }
          break;
        }
        case 'archcoll': { if (self.api && self.api.archiveCollection) self.api.archiveCollection(id); break; }
        case 'archboard': { if (self.api && self.api.archiveBoard) self.api.archiveBoard(id); break; }
        case 'delboard': { var db = (api.boards || []).filter(function (x) { return x.id === id; })[0]; self.ask('Delete this board?', (db && db.name) || 'Untitled', function () { if (self.api && self.api.deleteBoard) self.api.deleteBoard(id); }); break; }
        case 'newboard': if (api.newBoard) api.newBoard(); self.boardChosen(); break;
        case 'newcoll': self.startRename('newcoll', ''); break;
        case 'renamecoll': self.startRename('coll', id); break;
        case 'togglecoll': self.collClosed[id] = !self.collClosed[id]; self.saveColl(); self.renderBoards(); break;
        case 'delcoll': { var dc = (api.collections || []).filter(function (x) { return x.id === id; })[0]; self.ask('Delete this collection?', ((dc && dc.name) || 'Untitled') + '. ' + collectionKept(api.collectionUse && api.collectionUse(id)), function () { if (self.api && self.api.deleteCollection) self.api.deleteCollection(id); }); break; }
        case 'layers': self.toggleLayers(); break;
        case 'layerpick': if (!self.dragged) self.pickLayers([id], ev); break;
        /* the first click selects the group; clicking it again renames it */
        case 'layergroup': { if (self.dragged) break; if (self.groupSelected(id) && !(ev.shiftKey || ev.metaKey || ev.ctrlKey)) self.startGroupName(id); else self.pickLayers(self.members(id), ev); break; }
        case 'layertoggle': self.lyClosed[id] = !self.lyClosed[id]; self.renderLayers(); break;
        case 'tpl': if (api.useTemplate) api.useTemplate(parseInt(id, 10)); self.boardChosen(); break;
        case 'deltpl': { var dt = (api.templates || [])[parseInt(id, 10)]; self.ask('Delete this template?', dt && dt.name, function () { if (self.api && self.api.deleteTemplate) self.api.deleteTemplate(parseInt(id, 10)); }); break; }
        case 'savetpl': if (api.saveTemplate) { api.saveTemplate(); self.toast('Saved as a template'); } break;
        case 'dupboard': if (api.dupBoard) api.dupBoard(); break;
        case 'clearagent': if (api.clearAgentMark) { api.clearAgentMark(); self.toast('Agent mark removed'); } break;
        case 'theme': if (api.setDark) api.setDark(v === 'dark'); break;
        case 'bgcolor': self.bgIdx = parseInt(v, 10) || 0; try { window.localStorage.setItem('wd-canvas-bg', String(self.bgIdx)); } catch (e) {} self.T.bg = self.bgColor(self.T.dark); self.updateBg(); self.draw(); self.mainMenu(); self.mainMenu(); break;
        case 'fitsel': self.fit(true); break;
        case 'lock': self.locked = !self.locked; self.refreshBars(); if (self.menuKind === 'more') { self.menuKind = ''; self.moreMenu(); } break;
        case 'zoomin': case 'tzoomin': self.setZoom(self.zoomStep(1)); break; case 'zoomout': case 'tzoomout': self.setZoom(self.zoomStep(-1)); break; case 'zoomreset': self.setZoom(1); break;
        case 'tpltoggle': { var wo = window.WD && window.WD.pref ? window.WD.pref('wd-cv-tpl-open', false) === true : false; if (window.WD && window.WD.setPref) window.WD.setPref('wd-cv-tpl-open', !wo); self.renderBoards(); break; }
        case 'zoomsensreset': if (window.WD && window.WD.setPref) window.WD.setPref('wd-cv-zoom-sens', 1); self.menuKind = ''; self.mainMenu(); break;
        case 'undo': self.undo(); break; case 'redo': self.redo(); break;
        case 'grid': self.grid = !self.grid; self.updateBg(); self.refreshBars(); if (self.menuKind === 'more') { self.menuKind = ''; self.moreMenu(); } else if (self.menuKind === 'main') { self.menuKind = ''; self.mainMenu(); } break;
        case 'snap': self.snapOn = !self.snapOn; self.refreshBars(); self.toast(self.snapOn ? 'Snap to grid on' : 'Snap to grid off'); if (self.menuKind === 'more') { self.menuKind = ''; self.moreMenu(); } else if (self.menuKind === 'main') { self.menuKind = ''; self.mainMenu(); } break;
        case 'fit': self.fit(false); break;
        case 'exportmenu': self.exportMenu(); break;
        case 'exp-png': self.doExport('png'); break; case 'exp-svg': self.doExport('svg'); break; case 'exp-copy': self.doExport('copy'); break; case 'exp-area': self.startCrop(); break;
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
        case 'heads': self.setHeads(v); break;
        case 'ff': self.style('ff', v); break;
        case 'fs': self.style('fs', parseInt(v, 10)); break;
        case 'layer': self.layer(v); break;
        case 'align': self.align(v); break;
        case 'dup': if (self.sel.length) { self.snap(); self.dupSel(); self.changed(); } break;
        case 'addbend': self.addBendKey(); break;
        case 'rmbend': { var rb = self.pickedBend(); if (rb) self.removeBend(rb.el, rb.i); break; }
        case 'del': self.deleteSel(); break;
      }
      if (closeAfter && self.menuKind && ['reset', 'exportmenu'].indexOf(a) < 0 && a !== 'deltpl') self.closeMenus();
    });
    /* the linked task list is a field, not a button, so clicking it does nothing else */
    this.root.addEventListener('change', function (ev) {
      var t = ev.target, api = self.api || {};
      if (t.getAttribute && t.getAttribute('data-field') === 'boardtask' && api.setTask) api.setTask(t.value);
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
    fileIn.addEventListener('change', function () { self.addFiles(fileIn.files); fileIn.value = ''; });
    function hasFiles(e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0; }
    this.root.addEventListener('dragstart', function (ev) { var b = ev.target.closest && ev.target.closest('[data-act="libitem"]'); if (!b) return; self.dragLib = [parseInt(b.getAttribute('data-lib'), 10), parseInt(b.getAttribute('data-i'), 10)]; try { ev.dataTransfer.setData('text/plain', 'wd-lib'); ev.dataTransfer.effectAllowed = 'copy'; } catch (e) {} });
    this.root.addEventListener('dragend', function () { self.dragLib = null; });
    this.root.addEventListener('dragover', function (ev) { if (hasFiles(ev) || self.dragLib) { ev.preventDefault(); if (hasFiles(ev)) self.root.classList.add('cv-over'); } });
    this.root.addEventListener('dragleave', function (ev) { if (!self.root.contains(ev.relatedTarget)) self.root.classList.remove('cv-over'); });
    this.root.addEventListener('drop', function (ev) {
      self.root.classList.remove('cv-over');
      if (self.dragLib) { ev.preventDefault(); ev._wdHandled = true; var p = self.world(ev), d = self.dragLib; self.dragLib = null; self.insertLibItem(d[0], d[1], p.x, p.y); return; }
      if (hasFiles(ev)) {
        ev.preventDefault(); ev._wdHandled = true;
        var folder = Array.prototype.some.call(ev.dataTransfer.items || [], function (item) { var entry = item.webkitGetAsEntry && item.webkitGetAsEntry(); return !!entry && entry.isDirectory; });
        if (folder) self.toast('Folders cannot be added. Drop a single image file.'); else self.addFiles(ev.dataTransfer.files, self.world(ev));
      } else if (Array.prototype.indexOf.call(ev.dataTransfer.types || [], 'text/uri-list') >= 0) { ev.preventDefault(); self.toast('To add an image from a web page, copy it and paste it here.'); }
    });
    this.kd = function (e) { self.onKey(e); }; this.ku = function (e) { self.onKeyUp(e); };
    window.addEventListener('keydown', this.kd); window.addEventListener('keyup', this.ku);
    if (window.ResizeObserver) { this.ro = new ResizeObserver(function () { self.layout(); self.draw(); }); this.ro.observe(this.root); }
    this.pasteHandler = function (e) { self.onPaste(e); };
    document.addEventListener('paste', this.pasteHandler);
    /* coming back to the window, a picture file may have arrived from elsewhere */
    this.focusHandler = function () { if (self.board && self.retryPictures()) self.draw(); };
    window.addEventListener('focus', this.focusHandler);
  };
  P.destroy = function () { this.endDrag(); this.endCrop(); document.removeEventListener('paste', this.pasteHandler); window.removeEventListener('focus', this.focusHandler); var assets = this.assets; Object.keys(assets).forEach(function (k) { if (assets[k].url) URL.revokeObjectURL(assets[k].url); }); window.removeEventListener('keydown', this.kd); window.removeEventListener('keyup', this.ku); if (this.ro) this.ro.disconnect(); if (this.root.parentNode) this.root.remove(); };

  window.WDCanvas = {
    create: function (host, opts) { return new Editor(host, opts); },
    _t: { lineHit: lineHit, bendNear: bendNear, bendInsert: bendInsert, bendMove: bendMove, bendRemove: bendRemove, bendSnap: bendSnap, canBend: canBend, bindingAt: bindingAt, pinPoint: pinPoint, settle: settle, syncArrow: syncArrow, syncArrows: syncArrows, endsFromOld: endsFromOld, fingerprint: fingerprint, loosen: loosen, rebind: rebind, adoptLink: adoptLink, linkGeom: linkGeom, renderEl: renderEl, textSize: textSize, exportScale: exportScale, arrange: arrange, stepLayers: stepLayers, moveLayers: moveLayers, cleanEl: cleanEl, cleanBoard: cleanBoard, newDk: newDk, SAFE_DK: SAFE_DK, layoutText: layoutText, curvePts: curvePts, copyEls: function (els) { return P.cloneEls.call({ board: { links: [] } }, els, 10, 10).els; }, drawnBounds: drawnBounds, CODE_THEMES: CODE_THEMES, codeLayout: codeLayout, tokenize: tokenize, codeMoreHit: codeMoreHit, fromExcalidraw: fromExcalidraw, bb: bb, union: union, inside: inside, hitTest: hitTest, edgePoint: edgePoint, polyPath: polyPath, wrapText: wrapText, styleOf: styleOf, penPath: penPath, cleanPath: cleanPath, theme: theme }
  };
})();

'use strict';
// Mermaid flowchart text -> a diagram description. Only flowcharts, and only what Dayplait can draw;
// anything else is refused with the line and column (Principle III: the text is data, never run).

const DIRECTIONS = { LR: 'right', RL: 'right', TD: 'down', TB: 'down', BT: 'down' };
const KEY_OK = /^[A-Za-z0-9_.-]{1,60}$/;
const NODE_SHAPES = [
  [/^\(\[/, /\]\)/, 'start'], [/^\[\(/, /\)\]/, 'store'], [/^\(\(/, /\)\)/, 'start'],
  [/^\[/, /\]/, 'step'], [/^\(/, /\)/, 'step'], [/^\{/, /\}/, 'decision'],
];
const UNSUPPORTED = /^(style|classDef|class|click|linkStyle|direction|accTitle|accDescr|title)\b/;

class MermaidError extends Error { constructor(faults) { super('The Mermaid text is not supported, so nothing was drawn.'); this.faults = faults; } }

function parse(text) {
  const lines = String(text).replace(/\r/g, '').split('\n');
  const faults = [], parts = new Map(), groups = [], conns = [];
  let direction = 'right', seenHeader = false, group = null;
  const fail = (ln, col, problem, hint) => { const f = { path: `line ${ln}, column ${col}`, problem }; if (hint) f.hint = hint; faults.push(f); };

  const node = (s, i, ln, base) => {
    const m = /^[A-Za-z0-9_]+/.exec(s.slice(i));
    if (!m) { fail(ln, base + i + 1, 'expected a node name'); return null; }
    const id = m[0]; let j = i + id.length, label = null, kind = null;
    for (const [open, close, k] of NODE_SHAPES) {
      const o = open.exec(s.slice(j)); if (!o) continue;
      const rest = s.slice(j + o[0].length), q = /^"([^"]*)"/.exec(rest);
      let body, used;
      if (q) { body = q[1]; used = q[0].length; if (!close.test(rest.slice(used))) { fail(ln, base + j + o[0].length + used + 1, 'the shape is not closed'); return null; } const c = close.exec(rest.slice(used)); used += c.index + c[0].length; }
      else { const c = close.exec(rest); if (!c) { fail(ln, base + j + 1, 'the shape is not closed'); return null; } body = rest.slice(0, c.index); used = c.index + c[0].length; }
      label = body.replace(/<br\s*\/?>/gi, ' ').replace(/\s+/g, ' ').trim(); kind = k; j += o[0].length + used; break;
    }
    if (/^[>\\/]/.test(s.slice(j))) { fail(ln, base + j + 1, 'this node shape is not supported', 'use [text], (text), {text}, ([text]), [(text)] or ((text))'); return null; }
    if (!KEY_OK.test(id)) { fail(ln, base + i + 1, `"${id}" cannot be used as a name`); return null; }
    if (label !== null && !label) { fail(ln, base + i + 1, 'the label is empty'); return null; }
    let p = parts.get(id);
    if (!p) { p = { key: id, label: label !== null ? label : id, kind: kind || 'step' }; parts.set(id, p); }
    else if (label !== null && !p.__set) { p.label = label; p.kind = kind; }
    if (label !== null) p.__set = true;
    if (group && !p.group) p.group = group.key;
    return { id, end: j };
  };

  lines.forEach((raw, idx) => {
    const ln = idx + 1;
    const noComment = raw.replace(/%%.*$/, '');
    if (!noComment.trim()) return;
    if (!seenHeader) {
      const h = /^\s*(flowchart|graph)(?:\s+([A-Za-z]{2}))?\s*;?\s*$/.exec(noComment);
      if (!h) { fail(ln, (noComment.length - noComment.trimStart().length) + 1, 'only flowchart text is supported', 'start with "flowchart LR" or "flowchart TD"'); throw new MermaidError(faults); }
      if (h[2] && !DIRECTIONS[h[2].toUpperCase()]) { fail(ln, noComment.indexOf(h[2]) + 1, `the direction "${h[2]}" is not known`, 'use LR, RL, TD, TB or BT'); throw new MermaidError(faults); }
      else if (h[2]) direction = DIRECTIONS[h[2].toUpperCase()];
      seenHeader = true; return;
    }
    let offset = 0;
    noComment.split(';').forEach((stmtRaw) => {
      const base = offset; offset += stmtRaw.length + 1;
      const lead = stmtRaw.length - stmtRaw.trimStart().length, s = stmtRaw.trim(), c0 = base + lead;
      if (!s) return;
      const word = /^[A-Za-z]+/.exec(s);
      if (/^end$/i.test(s)) { if (!group) fail(ln, c0 + 1, '"end" without a subgraph'); group = null; return; }
      if (word && /^subgraph$/i.test(word[0])) {
        if (group) { fail(ln, c0 + 1, 'a subgraph inside a subgraph is not supported', 'Dayplait draws one level of groups'); return; }
        const m = /^subgraph\s+([A-Za-z0-9_.-]+)(?:\s*\[\s*"?([^\]"]*)"?\s*\])?\s*$/i.exec(s) || /^subgraph\s+"?([^"]+?)"?\s*$/i.exec(s);
        if (!m) { fail(ln, c0 + 1, 'could not read this subgraph line', 'write: subgraph name [Label]'); return; }
        const key = (m[1].match(/^[A-Za-z0-9_.-]+$/) ? m[1] : m[1].replace(/[^A-Za-z0-9_.-]+/g, '_')).slice(0, 57) || 'group';
        group = { key, label: (m[2] || m[1]).trim() }; groups.push(group); return;
      }
      if (UNSUPPORTED.test(s)) { fail(ln, c0 + 1, `"${word[0]}" is not supported`, 'remove the line; Dayplait chooses colours and styles itself'); return; }
      if (/&/.test(s)) { fail(ln, c0 + 1 + s.indexOf('&'), '"&" (several nodes at once) is not supported', 'write each connection on its own'); return; }
      let cur = node(s, 0, ln, c0); if (!cur) return;
      let i = cur.end;
      for (;;) {
        const sp = /^\s*/.exec(s.slice(i))[0].length; i += sp;
        if (i >= s.length) break;
        const rest = s.slice(i);
        let m = /^(-->|---|-\.->|==>)(?:\|([^|]*)\|)?/.exec(rest), style = 'solid', label = '', len;
        if (m) { style = m[1] === '-.->' ? 'dashed' : 'solid'; label = (m[2] || '').trim(); len = m[0].length; }
        else if ((m = /^(?:--|==|-\.)\s+([^-=.|>][^]*?)\s+(-->|==>|\.->)/.exec(rest))) { style = m[2] === '.->' ? 'dashed' : 'solid'; label = m[1].trim(); len = m[0].length; }
        else { fail(ln, c0 + i + 1, 'expected a connection such as -->, ---, -.-> or ==>'); return; }
        i += len;
        i += /^\s*/.exec(s.slice(i))[0].length;
        const next = node(s, i, ln, c0); if (!next) return;
        conns.push({ from: cur.id, to: next.id, label: label.slice(0, 80), style, line: ln });
        cur = next; i = next.end;
      }
    });
  });
  if (!seenHeader) fail(1, 1, 'there is no diagram text', 'start with "flowchart LR"');
  else if (!parts.size && !faults.length) fail(1, 1, 'the flowchart has no nodes');
  if (faults.length) throw new MermaidError(faults);
  const usedGroups = groups.filter((g, i) => groups.findIndex((x) => x.key === g.key) === i).filter((g) => [...parts.values()].some((p) => p.group === g.key));
  return {
    direction,
    parts: [...parts.values()].map((p) => { const o = { key: p.key, label: p.label, kind: p.kind }; if (p.group) o.group = p.group; return o; }),
    groups: usedGroups,
    connections: conns.map((c) => { const o = { from: c.from, to: c.to }; if (c.label) o.label = c.label; if (c.style === 'dashed') o.style = 'dashed'; return o; }),
  };
}

module.exports = { parse, MermaidError };

/**
 * Notes are stored as Markdown. This turns stored text into the editor's blocks and back, keeping
 * the stored text of everything a person did not change. No DOM is used.
 *
 * The rules are in specs/001-wysiwyg-note-editor/contracts/markdown-format.md.
 */
import './shims.mjs';
import { Lexer } from 'marked';

/* ---------- the block grammar: one line is one block ---------- */
const TICKS = /^```/;
const TILDES = /^(~{3,})([A-Za-z0-9{][\s\S]*)$/;
/* shown exactly as written: headings below level 3, nested quotes, raw markup and footnotes */
const PLAIN = [/^#{4,}\s/, /^>\s*>/, /^<(?:!--|\/?[A-Za-z][A-Za-z0-9-]*(?=[\s/>]|$))/, /^\[\^[^\]]+\]:/];
const HEADING = /^(#{1,3}) ([\s\S]*)$/;
const TODO = /^(\s*)([-*]) \[([ xX])\] ([\s\S]*)$/;
const BULLET = /^(\s*)([-*]) ([\s\S]*)$/;
const ORDERED = /^(\s*)(\d+)\. ([\s\S]*)$/;
const QUOTE = /^> ?([\s\S]*)$/;
const DIVIDER = /^(?:-{3,}|\*{3,})[ \t]*$/;
const PICTURE = /^!\[((?:\\[\s\S]|[^\\\]])*)\]\(Images\/([a-f0-9]{32,64}\.(?:png|jpg|gif|webp|svg|bmp))(?: "width=(\d{1,5})")?\)[ \t]*$/;
/* a sub page: one line, `::page[<noteId>]` (specs/002-lite-notion-note-page/contracts/page-marker.md) */
const PAGE = /^::page\[([A-Za-z0-9_-]+)\]$/;
/* a toggle: `<details>` and `<summary>` on two lines, closed by `</details>`
   (specs/003-toggle-blocks/contracts/toggle-marker.md) */
const TOGGLE_OPEN = /^<details>$/;
const TOGGLE_TITLE = /^<summary>(?:<h([1-4])>([\s\S]*)<\/h\1>|([\s\S]*))<\/summary>$/;
const TOGGLE_END = /^<\/details>$/;
const MAX_DEPTH = 4;
/** How many toggles may sit inside each other. */
export const MAX_TOGGLES = 4;

const isBlank = (text) => /^\s*$/.test(text);

/** Every line with its text and its own line ending. */
function toLines(body) {
  return (body.match(/[^\n]*\n|[^\n]+$/g) || []).map((raw) => {
    const eol = raw.endsWith('\r\n') ? '\r\n' : raw.endsWith('\n') ? '\n' : '';
    return { raw, eol, text: raw.slice(0, raw.length - eol.length) };
  });
}

/* the cells of one table line; "\|" is a character of the cell, not a border */
function cells(line) {
  const out = [];
  let cell = '';
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\' && i + 1 < line.length) {
      cell += line[i + 1] === '|' ? '|' : line[i] + line[i + 1];
      i++;
    } else if (line[i] === '|') {
      out.push(cell);
      cell = '';
    } else cell += line[i];
  }
  out.push(cell);
  if (out.length && !out[0].trim()) out.shift();
  if (out.length && !out[out.length - 1].trim()) out.pop();
  return out.map((c) => c.trim());
}

const isTableRule = (line) => line.startsWith('|') && cells(line).length > 0 && cells(line).every((c) => /^:?-+:?$/.test(c));

const tildeLanguage = (rest) => rest === 'text' ? '' : /^text [^A-Za-z0-9{]/.test(rest) ? rest.slice(5) : rest;

const unescapeAll = (text) => text.replace(/\\([!-/:-@[-`{-~])/g, '$1');

function describeLine(text) {
  let m;
  if ((m = PAGE.exec(text))) return { type: 'page', id: m[1] };
  if (PLAIN.some((re) => re.test(text))) return { type: 'plain', text };
  if ((m = HEADING.exec(text))) return { type: 'heading', level: m[1].length, content: inline(m[2]) };
  if ((m = TODO.exec(text))) return { type: 'item', kind: 'todo', depth: 1, indent: m[1], marker: m[2], number: null, checked: m[3] !== ' ', content: inline(m[4]) };
  if ((m = BULLET.exec(text))) return { type: 'item', kind: 'bullet', depth: 1, indent: m[1], marker: m[2], number: null, checked: false, content: inline(m[3]) };
  if ((m = ORDERED.exec(text))) return { type: 'item', kind: 'ordered', depth: 1, indent: m[1], marker: null, number: m[2], checked: false, content: inline(m[3]) };
  if ((m = QUOTE.exec(text))) return { type: 'quote', content: inline(m[1]) };
  if (DIVIDER.test(text)) return { type: 'divider' };
  if ((m = PICTURE.exec(text))) return { type: 'picture', name: m[2], alt: unescapeAll(m[1]), width: m[3] ? Number(m[3]) : null };
  return { type: 'paragraph', content: inline(text) };
}

/* the block starting at lines[i], and the line after it. Read from top to bottom: nothing that
   comes later changes how an earlier closed block reads. */
function readBlockAt(lines, i) {
  const first = lines[i].text;
  const tilde = TILDES.exec(first);
  if (TICKS.test(first) || tilde) {
    const closes = tilde ? (t) => t === tilde[1] : (t) => TICKS.test(t);
    let end = i + 1;
    while (end < lines.length && !closes(lines[end].text)) end++;
    const closed = end < lines.length;
    const text = lines.slice(i + 1, end).map((l) => l.text).join('\n');
    return { node: { type: 'codeBlock', info: tilde ? tildeLanguage(tilde[2]) : first.slice(3), fence: tilde ? tilde[1] : '```', closed, text }, end: closed ? end + 1 : end };
  }
  if (TOGGLE_OPEN.test(first) && i + 1 < lines.length) {
    const m = TOGGLE_TITLE.exec(lines[i + 1].text);
    if (m) return { node: { type: 'toggle', level: m[1] ? Number(m[1]) : 0, content: inline(m[1] ? m[2] : m[3]) }, end: i + 2 };
  }
  if (TOGGLE_END.test(first)) return { node: { type: 'toggleEnd' }, end: i + 1 };
  if (first.startsWith('|') && i + 1 < lines.length && isTableRule(lines[i + 1].text)) {
    let end = i + 2;
    while (end < lines.length && lines[end].text.startsWith('|')) end++;
    const align = cells(lines[i + 1].text).map((c) => c.startsWith(':') ? (c.endsWith(':') ? 'center' : 'left') : c.endsWith(':') ? 'right' : null);
    const rows = [i, ...Array.from({ length: end - i - 2 }, (_, k) => i + 2 + k)].map((k) => cells(lines[k].text).map((c) => inline(c)));
    /* every row as wide as the widest, which is how the table is shown */
    const n = Math.max(1, align.length, ...rows.map((r) => r.length));
    const full = (list, empty) => Array.from({ length: n }, (_, c) => (list[c] === undefined ? empty() : list[c]));
    return { node: { type: 'table', align: full(align, () => null), rows: rows.map((r) => full(r, () => [])) }, end };
  }
  return { node: describeLine(first), end: i + 1 };
}

/* ---------- pasted text ---------- */
/* the signs that pasted text is meant as Markdown; a lone "*" or "_" is not one */
const LINE_MARK = /^(?:#{1,3} |```|<details>$|[ \t]*(?:[-*] |\d+\. |> ))/;
const PAIRED = /\*\*(?![\s*])(?:[^*\n]*[^\s*])?\*\*|~~(?![\s~])(?:[^~\n]*[^\s~])?~~|`[^`\n]+`/;
const WRITTEN_LINK = /(?:!\[[^\][\n]*\]|\[[^\][\n]+\])\((?:[^()\s]|\([^()\s]*\))+(?:[ \t]+"[^"\n]*")?\)/;

/** Whether plain text from the clipboard should be read as Markdown. */
export function looksLikeMarkdown(text) {
  const lines = String(text || '').split(/\r?\n/);
  const tildes = new Set();
  return lines.some((line, i) => {
    if (LINE_MARK.test(line) || PAIRED.test(line) || WRITTEN_LINK.test(line)) return true;
    if (line.startsWith('|') && i + 1 < lines.length && isTableRule(lines[i + 1])) return true;
    /* a tilde fence counts together with its closing line */
    if (tildes.has(line)) return true;
    const fence = TILDES.exec(line);
    if (fence) tildes.add(fence[1]);
    return false;
  });
}

/* ---------- list depth ---------- */
const width = (indent) => { let w = 0; for (const c of indent) w = c === '\t' ? w + 4 - (w % 4) : w + 1; return w; };

/* takes the indents of the items above in this list and returns how deep an item with this one is */
export function depthAfter(stack, indent) {
  const w = width(indent);
  while (stack.length && w < stack[stack.length - 1]) stack.pop();
  if (!stack.length || w > stack[stack.length - 1]) stack.push(w);
  return stack.length;
}

const emptyParagraph = () => ({ type: 'paragraph', content: [] });

/* ---------- reading ---------- */

/** The stored text cut into one piece per block, keeping every character:
    all `gap + raw` in order, then `tail`, equals the body. */
export function split(body, balanced = true) {
  const lines = toLines(String(body || ''));
  const segments = [];
  const stack = [];
  let gap = '';
  for (let i = 0; i < lines.length;) {
    if (isBlank(lines[i].text)) {
      gap += lines[i++].raw;
      continue;
    }
    const { node, end } = readBlockAt(lines, i);
    if (node.type === 'item') node.depth = Math.min(depthAfter(stack, node.indent), MAX_DEPTH);
    else stack.length = 0;
    node.sid = segments.length + 1;
    segments.push({ sid: node.sid, gap, raw: lines.slice(i, end).map((l) => l.raw).join(''), node });
    gap = '';
    i = end;
  }
  if (balanced) pairToggles(segments);
  return { segments, tail: gap };
}

/* A toggle and its closing line count only as a pair, within the depth allowed. Any other
   `<details>` or `</details>` is shown as written, so no text is lost. */
function pairToggles(segments) {
  const open = [];
  const pair = new Map();
  const bad = new Set();
  segments.forEach((s, i) => {
    if (s.node.type === 'toggle') {
      if (open.length >= MAX_TOGGLES) bad.add(i);
      open.push(i);
    } else if (s.node.type === 'toggleEnd') {
      if (open.length) { const from = open.pop(); pair.set(i, from); } else bad.add(i);
    }
  });
  open.forEach((i) => bad.add(i));
  pair.forEach((from, to) => { if (bad.has(from)) bad.add(to); });
  bad.forEach((i) => {
    const s = segments[i];
    s.node = { type: 'plain', text: s.raw.replace(/\r?\n$/, '').split(/\r?\n/).join('\n'), sid: s.sid };
  });
}

const countLines = (text) => toLines(text).length;
/* blank lines shown as empty lines: all of them at either end, all but the first between blocks */
const emptiesBetween = (gap) => Math.max(0, countLines(gap) - 1);

/** The blocks of a note, including the empty lines a person sees. */
export function read(body) {
  const { segments, tail } = split(body);
  const out = [];
  const add = (n) => { for (let i = 0; i < n; i++) out.push(emptyParagraph()); };
  segments.forEach((s, i) => {
    add(i ? emptiesBetween(s.gap) : countLines(s.gap));
    out.push(s.node);
  });
  add(countLines(tail));
  return out;
}

/* ---------- inline formatting ---------- */
/* Each match is hidden behind one of these symbols while the rest is read, so that the rules about
   punctuation next to * and _ still apply. A task reference ends in a digit, so a second hidden
   character that counts as a letter follows its symbol. */
const HIDE_FROM = 0x2800, HIDE_TO = 0x2AFF, LETTER = '\uF8FF';
const HIDDEN = /[\u2800-\u2AFF]/;
const RESERVED = /[\u2800-\u2AFF\uF8FF]/;
const PUNCT = /[!-/:-@[-`{-~]/;
/* where web addresses are: the address of a written link, and addresses standing on their own */
const DESTINATION = /\]\(\s*(<[^<>]*>|(?:\\.|\([^()\s]*\)|[^()\s\\])*)/g;
const ADDRESS = /\bhttps?:\/\/[^\s<>]*|\bwww\.[^\s<>]*|<[A-Za-z][A-Za-z0-9+.-]*:[^\s<>]*>/gi;
const BOLD = /\*\*[^*]+\*\*/y;
const NOTE = /\[\[[^\]]+\]\]/y;
const TASK = /#TASK-\d+/y;
/* a new line inside a block, which stays one stored line */
const BREAK = /^<br\s*\/?>$/i;

function urlSpans(text) {
  const spans = [];
  let m;
  DESTINATION.lastIndex = 0;
  while ((m = DESTINATION.exec(text))) {
    const from = m.index + m[0].length - m[1].length;
    spans.push([from, from + m[1].length]);
  }
  ADDRESS.lastIndex = 0;
  while ((m = ADDRESS.exec(text))) {
    /* the address of a written link ends at its bracket, not at the next space */
    if (!spans.some(([a, b]) => m.index >= a && m.index <= b)) spans.push([m.index, m.index + m[0].length]);
  }
  return spans;
}

/* Bold, inline code, note links and task references as the old preview found them: from left to
   right, the earliest match wins. Anything else is left for the Markdown reader. */
function scan(text) {
  const spans = urlSpans(text);
  const inAddress = (i) => spans.some(([a, b]) => i >= a && i < b);
  const found = [];
  const at = (re, i) => { re.lastIndex = i; const m = re.exec(text); return m && m[0]; };
  for (let i = 0; i < text.length;) {
    const c = text[i];
    if (c === '\\' && i + 1 < text.length && PUNCT.test(text[i + 1])) { i += 2; continue; }
    if (RESERVED.test(c)) { found.push({ kind: 'char', from: i, to: i + 1 }); i++; continue; }
    if (inAddress(i)) { i++; continue; }
    let m = null;
    if (c === '`') {
      let run = 1;
      while (text[i + run] === '`') run++;
      if (run === 1) {
        const close = text.indexOf('`', i + 1);
        if (close > i + 1) { found.push({ kind: 'code', from: i, to: close + 1, inner: text.slice(i + 1, close) }); i = close + 1; continue; }
        i++;
        continue;
      }
      /* a longer run: skip to its partner, so nothing inside it is taken for one of ours */
      const re = /`+/g;
      re.lastIndex = i + run;
      let partner;
      while ((partner = re.exec(text)) && partner[0].length !== run);
      i = partner ? partner.index + run : i + run;
      continue;
    }
    if (c === '*' && (m = at(BOLD, i))) found.push({ kind: 'bold', from: i, to: i + m.length, inner: m.slice(2, -2) });
    else if (c === '[' && (m = at(NOTE, i))) found.push({ kind: 'note', from: i, to: i + m.length, inner: m.slice(2, -2) });
    else if (c === '#' && (m = at(TASK, i))) found.push({ kind: 'task', from: i, to: i + m.length, inner: m.slice(1) });
    if (m) i += m.length;
    else i++;
  }
  return found;
}

const MARKS = ['bold', 'italic', 'strike', 'code', 'link', 'linkTitle'];
const sameMarks = (a, b) => MARKS.every((m) => (a[m] || false) === (b[m] || false));
const isText = (n) => n.noteLink === undefined && n.taskRef === undefined;

/* In a block's pieces a line break is a "\n". It is never bold, italic, struck or code, only part of
   a link that runs over it. */
const lineBreak = (marks) => Object.assign({ text: '\n' }, marks.link ? { link: marks.link } : {}, marks.linkTitle ? { linkTitle: marks.linkTitle } : {});

/* neighbouring text with the same formatting is one piece */
function merge(nodes) {
  const out = [];
  for (const n of nodes) {
    if (isText(n) && !n.text) continue;
    const last = out[out.length - 1];
    if (last && isText(last) && isText(n) && sameMarks(last, n)) last.text += n.text;
    else out.push(Object.assign({}, n));
  }
  return out;
}

function readInline(source, marks) {
  const found = scan(source).slice(0, HIDE_TO - HIDE_FROM + 1);
  let masked = '', done = 0;
  found.forEach((f, k) => {
    masked += source.slice(done, f.from) + String.fromCharCode(HIDE_FROM + k) + (f.kind === 'task' ? LETTER : '');
    done = f.to;
  });
  masked += source.slice(done);
  const out = [];
  const matchOf = (c) => HIDDEN.test(c) ? found[c.charCodeAt(0) - HIDE_FROM] : undefined;
  const original = (text) => text.replace(/\uF8FF/g, '').replace(/[\u2800-\u2AFF]/g, (c) => { const f = matchOf(c); return f ? source.slice(f.from, f.to) : c; });
  const literal = (text, m) => out.push(Object.assign({ text }, m));

  const emit = (text, m) => {
    for (const part of text.split(/([\u2800-\u2AFF])/)) {
      const piece = part.replace(/\uF8FF/g, '');
      if (!piece) continue;
      const f = piece.length === 1 ? matchOf(piece) : undefined;
      if (!f) literal(piece, m);
      else if (f.kind === 'bold') readInline(f.inner, Object.assign({}, m, { bold: true })).forEach((n) => out.push(n));
      else if (f.kind === 'code') literal(f.inner, Object.assign({}, m, { code: true }));
      else if (f.kind === 'note') out.push(Object.assign({ noteLink: f.inner }, m));
      else if (f.kind === 'task') out.push(Object.assign({ taskRef: f.inner }, m));
      else literal(source.slice(f.from, f.to), m);
    }
  };

  const walk = (tokens, m) => {
    for (const t of tokens) {
      if (t.type === 'escape') emit(t.text, m);
      else if (t.type === 'strong') walk(t.tokens, Object.assign({}, m, { bold: true }));
      else if (t.type === 'em') walk(t.tokens, Object.assign({}, m, { italic: true }));
      else if (t.type === 'del') {
        if (t.raw.startsWith('~~')) walk(t.tokens, Object.assign({}, m, { strike: true }));
        else { literal('~', m); walk(t.tokens, m); literal('~', m); }
      } else if (t.type === 'codespan') literal(original(t.text), Object.assign({}, m, { code: true }));
      else if (t.type === 'html' && BREAK.test(t.raw)) out.push(lineBreak(m));
      /* a link with nothing to show, or nowhere to lead, stays as written */
      else if (t.type === 'link' && (!(t.text || '').trim() || !original(t.href).trim())) emit(t.raw, m);
      else if (t.type === 'link') {
        const bare = !t.raw.startsWith('[') && !t.raw.startsWith('<');
        if (bare && /^mailto:/i.test(t.href)) { emit(t.raw, m); continue; }
        if (bare) {
          /* an address written on its own ends where one of ours begins */
          const cut = t.raw.split('').findIndex((c) => { const f = matchOf(c); return !!f && f.kind !== 'char'; });
          const address = cut < 0 ? t.raw : t.raw.slice(0, cut);
          if (address) { const plainAddress = original(address); literal(plainAddress, Object.assign({}, m, { link: /^www\./i.test(plainAddress) ? 'http://' + plainAddress : plainAddress })); }
          if (cut >= 0) emit(t.raw.slice(cut), m);
          continue;
        }
        const linked = Object.assign({}, m, { link: original(t.href) });
        if (t.title) linked.linkTitle = original(t.title);
        if (t.raw.startsWith('<')) literal(original(t.raw.slice(1, -1)), linked);
        else walk(t.tokens, linked);
      } else if (t.type === 'text') {
        if (t.tokens) walk(t.tokens, m);
        else emit(t.raw, m);
      } else emit(t.raw, m); /* markup, pictures and anything else stay as written */
    }
  };
  walk(Lexer.lexInline(masked, { gfm: true }), marks);
  return merge(out);
}

const cache = new Map();
/** The formatting inside one line. */
export function inline(source) {
  let nodes = cache.get(source);
  if (!nodes) {
    nodes = readInline(source, {});
    /* a line with characters in it never reads as nothing: it shows them as they are */
    if (source.trim() && !nodes.some((n) => !isText(n) || n.text.trim())) nodes = [{ text: source }];
    if (cache.size > 4000) cache.clear();
    cache.set(source, nodes);
  }
  return nodes.map((n) => Object.assign({}, n));
}

/** Where the note links and task references are in a line that is shown as written. */
export function plainLinks(text, offset = 0) {
  const out = [];
  for (const f of scan(text)) {
    if (f.kind === 'note') out.push({ from: offset + f.from, to: offset + f.to, noteLink: f.inner });
    else if (f.kind === 'task') out.push({ from: offset + f.from, to: offset + f.to, taskRef: f.inner });
    else if (f.kind === 'bold') out.push(...plainLinks(f.inner, offset + f.from + 2));
  }
  return out;
}

/* ---------- line breaks inside a block ---------- */
const separated = (content) => merge((content || []).flatMap((n) => !isText(n) || !n.text.includes('\n') ? [n]
  : n.text.split(/\r?\n/).flatMap((part, i) => [...(i ? [lineBreak(n)] : []), Object.assign({}, n, { text: part })])));

/* without the line breaks, and the spaces beyond them, at one end of a block */
function trimBreaks(pieces, atEnd) {
  const list = atEnd ? pieces.slice().reverse() : pieces;
  let cut = null;
  for (let i = 0; i < list.length && isText(list[i]); i++) {
    const text = list[i].text;
    const space = (atEnd ? /\s*$/ : /^\s*/).exec(text)[0];
    const at = atEnd ? space.indexOf('\n') : space.lastIndexOf('\n');
    if (at >= 0) cut = { i, text: atEnd ? text.slice(0, text.length - space.length + at) : text.slice(at + 1) };
    if (space.length < text.length) break;
  }
  if (!cut) return pieces;
  const rest = [Object.assign({}, list[cut.i], { text: cut.text }), ...list.slice(cut.i + 1)].filter((n) => !isText(n) || n.text);
  return atEnd ? rest.reverse() : rest;
}

/* a block's pieces as they can be stored: a line break at the very start or end is not kept */
const laidOut = (content) => trimBreaks(trimBreaks(separated(content), false), true);

/* ---------- comparing blocks ---------- */
const bareAddress = (n) => isText(n) && n.link && !n.linkTitle && (n.text === n.link || 'http://' + n.text === n.link);

/* what a person can tell apart: whether a space is bold, or a bare address already a link, is not */
function seen(content) {
  const nodes = merge(laidOut(content).map((n) => {
    const copy = Object.assign({}, n);
    if (bareAddress(copy)) delete copy.link;
    return copy;
  }));
  const parts = [];
  for (const n of nodes) {
    if (!isText(n) || n.code) { parts.push(n); continue; }
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(n.text);
    const plain = Object.assign({}, n);
    delete plain.bold; delete plain.italic; delete plain.strike;
    if (m[1]) parts.push(Object.assign({}, plain, { text: m[1] }));
    if (m[2]) parts.push(Object.assign({}, n, { text: m[2] }));
    if (m[3]) parts.push(Object.assign({}, plain, { text: m[3] }));
  }
  return merge(parts).map((n) => [n.noteLink !== undefined ? 'note' : n.taskRef !== undefined ? 'task' : 'text', n.noteLink ?? n.taskRef ?? n.text, ...MARKS.map((k) => n[k] || false)]);
}

/** Whether a block is an empty line. */
export function isEmpty(block) {
  return block.type === 'paragraph' && !(block.content || []).some((n) => !isText(n) || n.text.trim());
}

function meaning(b) {
  switch (b.type) {
    case 'paragraph': return isEmpty(b) ? ['empty'] : ['paragraph', seen(b.content)];
    case 'plain': return ['plain', b.text];
    case 'heading': return ['heading', b.level, seen(b.content)];
    case 'item': return ['item', b.kind, b.depth, b.kind === 'ordered' ? String(b.number) : null, b.kind === 'todo' && !!b.checked, seen(b.content)];
    case 'quote': return ['quote', seen(b.content)];
    case 'codeBlock': return ['codeBlock', b.info === 'text' ? '' : b.info || '', b.text || ''];
    case 'divider': return ['divider'];
    case 'table': return ['table', Array.from({ length: columns(b) }, (_, i) => (b.align || [])[i] || null), b.rows.map((r) => Array.from({ length: columns(b) }, (_, i) => seen(trimmed(r[i]))))];
    case 'picture': return ['picture', b.name, b.alt || '', b.width || null];
    case 'page': return ['page', b.id];
    case 'toggle': return ['toggle', b.level || 0, seen(b.content)];
    default: return [b.type];
  }
}
const columns = (table) => Math.max(1, (table.align || []).length, ...table.rows.map((r) => r.length));
/* the spaces at either end of a table cell are not stored */
function trimmed(content) {
  const out = merge(content || []);
  if (out.length && isText(out[0])) out[0].text = out[0].text.replace(/^\s+/, '');
  const last = out[out.length - 1];
  if (last && isText(last)) last.text = last.text.replace(/\s+$/, '');
  return merge(out);
}

/** Whether two blocks look the same to a person. */
export function same(a, b) {
  return JSON.stringify(meaning(a)) === JSON.stringify(meaning(b));
}

/* every property, in any order, so that an untouched block is recognised */
const stable = (v) => Array.isArray(v) ? v.map(stable) : v && typeof v === 'object'
  ? Object.keys(v).sort().reduce((o, k) => { if (k !== 'sid' && v[k] !== undefined && v[k] !== false) o[k] = stable(v[k]); return o; }, {}) : v;
const untouched = (block, node) => JSON.stringify(stable(block)) === JSON.stringify(stable(node));

/* ---------- writing formatting ---------- */
function escapeText(text, level) {
  if (level === 0) return text;
  if (level >= 2) return text.replace(/[!-/:-@[-`{-~]/g, '\\$&');
  return text
    .replace(/\\(?=[!-/:-@[-`{-~]|$)/g, '\\\\')
    .replace(/[`*~[\]<]/g, '\\$&')
    .replace(/_/g, (u, i, all) => /[A-Za-z0-9]/.test(all[i - 1] || '') && /[A-Za-z0-9]/.test(all[i + 1] || '') ? u : '\\_')
    .replace(/#(?=TASK-\d)/g, '\\#');
}

function codeSpan(text) {
  if (!text.includes('`')) return '`' + text + '`';
  const ticks = '`'.repeat(Math.max(...text.match(/`+/g).map((r) => r.length)) + 1);
  return ticks + ' ' + text + ' ' + ticks;
}

const destination = (href) => /[\s()<>]/.test(href) ? '<' + href.replace(/</g, '%3C').replace(/>/g, '%3E') + '>' : href;

/* the mark a node carries, as a value that tells one link from another */
const valueOf = (n, mark) => mark === 'link' ? n.link && JSON.stringify([n.link, n.linkTitle || '']) : n[mark] ? '1' : '';

function writeRuns(nodes, level, signs, open) {
  let out = '';
  for (let i = 0; i < nodes.length;) {
    const n = nodes[i];
    /* the mark covering the longest stretch goes outermost, so marks nest properly */
    let best = null;
    for (const mark of signs.linkInside ? ['bold', 'italic', 'strike', 'link'] : ['link', 'bold', 'italic', 'strike']) {
      if (open[mark] || !valueOf(n, mark)) continue;
      let length = 1;
      while (i + length < nodes.length && valueOf(nodes[i + length], mark) === valueOf(n, mark)) length++;
      if (!best || length > best.length) best = { mark, length };
    }
    if (!best) {
      if (n.noteLink !== undefined) out += '[[' + n.noteLink + ']]';
      else if (n.taskRef !== undefined) out += '#' + n.taskRef;
      else out += n.code ? codeSpan(n.text) : n.text.split('\n').map((part) => escapeText(part, level)).join('<br>');
      i++;
      continue;
    }
    const group = nodes.slice(i, i + best.length);
    i += best.length;
    if (best.mark === 'link' && group.length === 1 && bareAddress(n) && !n.code && !n.bold && !n.italic && !n.strike) { out += n.text; continue; }
    const inner = writeRuns(group, level, signs, Object.assign({}, open, { [best.mark]: true }));
    if (best.mark === 'link') {
      const title = n.linkTitle ? ' "' + n.linkTitle.replace(/["\\]/g, '\\$&') + '"' : '';
      out += '[' + inner + '](' + destination(n.link) + title + ')';
      continue;
    }
    const sign = best.mark === 'strike' ? '~~' : signs[best.mark];
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner);
    out += m[2] ? m[1] + sign + m[2] + sign + m[3] : inner;
  }
  return out;
}

const writeInline = (content, level, signs) => writeRuns(laidOut(content), level, signs, {});

/* a line must not begin like another kind of block */
function escapeStart(text) {
  return text
    .replace(/^(\s*)(?=#{1,}(?:\s|$)|[-*] |>|\||<|!\[|```|~~~|---|\*\*\*\s*$)/, '$1\\')
    .replace(/^(\s*\d+)(?=\. )/, '$1\\');
}

/* a table border inside a cell is written "\|" */
const cellText = (text) => text.replace(/(\\*)\|/g, (all, slashes) => slashes.length % 2 ? all : slashes + '\\|');

function codeLines(block, eol) {
  const content = block.text ? block.text.split('\n') : [];
  const info = block.info || '';
  let fence = '```', first;
  if (content.some((l) => l.startsWith('```')) || String(block.fence || '').startsWith('~')) {
    const longest = Math.max(0, ...content.map((l) => /^~*/.exec(l)[0].length));
    fence = '~'.repeat(Math.max(3, longest + 1));
    first = fence + (!info ? 'text' : /^[A-Za-z0-9{]/.test(info) ? info : 'text ' + info);
  } else first = '```' + info;
  return [first, ...content, ...(block.closed === false ? [] : [fence])].join(eol);
}

/* one block in the standard form, without its final line ending */
function serialise(b, level, signs, eol) {
  const text = () => writeInline(b.content, level, signs);
  const guard = (t) => level ? escapeStart(t) : t;
  switch (b.type) {
    case 'paragraph': return guard(text());
    case 'plain': return String(b.text || '').replace(/\r?\n/g, eol);
    case 'heading': return '#'.repeat(b.level) + ' ' + text();
    case 'quote': { const t = text(); return '> ' + (level ? t.replace(/^(\s*)(?=>)/, '$1\\') : t); }
    case 'item': return (b.indent || '') + (b.kind === 'ordered' ? b.number + '.' : b.marker || '-') + ' ' + (b.kind === 'todo' ? `[${b.checked ? 'x' : ' '}] ` : '') + text();
    case 'divider': return '---';
    case 'page': return `::page[${b.id}]`;
    case 'toggleEnd': return '</details>';
    case 'toggle': return `<details>${eol}<summary>${b.level ? `<h${b.level}>` : ''}${text()}${b.level ? `</h${b.level}>` : ''}</summary>`;
    case 'picture': return `![${String(b.alt || '').replace(/\r?\n/g, ' ').replace(/[\\[\]]/g, '\\$&')}](Images/${b.name}${b.width ? ` "width=${Math.round(b.width)}"` : ''})`;
    case 'codeBlock': return codeLines(b, eol);
    case 'table': {
      const n = columns(b);
      const row = (r) => '|' + Array.from({ length: n }, (_, i) => { const t = cellText(writeInline(trimmed(r[i]), level, signs)); return t ? ' ' + t + ' |' : ' |'; }).join('');
      const rule = '|' + Array.from({ length: n }, (_, i) => ({ left: ' :--- |', center: ' :---: |', right: ' ---: |' }[(b.align || [])[i]] || ' --- |')).join('');
      return [row(b.rows[0] || []), rule, ...b.rows.slice(1).map(row)].join(eol);
    }
    default: return guard(escapeText(String(b.text || ''), level));
  }
}

/* what a block holds as bare characters, so that none are lost when its shape cannot be stored */
function characters(b) {
  const flat = (nodes) => (nodes || []).map((n) => n.noteLink !== undefined ? `[[${n.noteLink}]]` : n.taskRef !== undefined ? '#' + n.taskRef : n.link && !bareAddress(n) ? `${n.text} (${n.link})` : n.text).join('');
  if (b.type === 'table') return b.rows.map((r) => r.map(flat).join(' | ')).join('\n');
  if (b.type === 'picture') return `${b.alt || ''} (Images/${b.name})`;
  if (b.type === 'page') return `::page[${b.id}]`;
  if (b.type === 'toggleEnd') return '</details>';
  return b.content ? flat(b.content) : String(b.text || '');
}
const asPlainText = (b, eol) => characters(b).split('\n').filter((l) => l.trim()).map((l) => escapeStart(escapeText(l, 2))).join(eol + eol);

/* the ways of writing bold, italic and the order of marks around a link, in the order they are tried */
const SIGNS = [false, true].flatMap((linkInside) => ['**', '__'].flatMap((bold) => ['*', '_'].map((italic) => ({ bold, italic, linkInside }))));

/* the first standard form that reads back as the block; null when none does */
function standardForm(b, eol) {
  if (b.type === 'plain') return serialise(b, 0, SIGNS[0], eol);
  const levels = b.type === 'codeBlock' || b.type === 'divider' || b.type === 'picture' || b.type === 'page' || b.type === 'toggleEnd' ? [0] : [0, 1, 2];
  for (const level of levels) {
    for (const signs of SIGNS) {
      const text = serialise(b, level, signs, eol);
      /* on its own, a toggle or its closing line has no partner */
      const p = split(text, false);
      if (p.segments.length !== 1 || p.segments[0].gap || p.tail) continue;
      const node = p.segments[0].node;
      /* on its own, an item is always at the first level */
      if (same(b.type === 'item' ? Object.assign({}, b, { depth: node.depth }) : b, node)) return text;
    }
  }
  return null;
}

/* ---------- what is remembered about stored text ---------- */
const START = '^', END = '$';
const between = (a, b) => a + '>' + b;

/**
 * Remembers a body: the stored text of each block by its number, and the spacing seen between two
 * blocks. An editor keeps this for as long as a note is open, so that Undo finds the old text again.
 */
export function remember(body) {
  const text = String(body || '');
  const memory = { body: text, pieces: new Map(), gaps: new Map(), tails: new Map(), eol: commonEnding(text), ends: text.endsWith('\n'), next: 1 };
  const { segments, tail } = split(text);
  segments.forEach((s, i) => {
    memory.pieces.set(s.sid, { raw: s.raw, node: s.node });
    memory.gaps.set(between(i ? segments[i - 1].sid : START, s.sid), s.gap);
  });
  if (segments.length) memory.tails.set(between(segments[segments.length - 1].sid, END), { tail, ends: memory.ends });
  memory.tail = tail;
  memory.count = segments.length;
  memory.next = segments.length + 1;
  return memory;
}

/* ---------- writing a note ---------- */
function commonEnding(body) {
  const crlf = (body.match(/\r\n/g) || []).length;
  return crlf > (body.match(/\n/g) || []).length - crlf ? '\r\n' : '\n';
}

/* the closing line a text needs when something is about to follow it */
function missingFence(text) {
  const { segments } = split(text);
  const last = segments.length && segments[segments.length - 1].node;
  return last && last.type === 'codeBlock' && !last.closed ? last.fence : '';
}

/* the indent an item needs to be read at `depth`, given the items above it in its list */
function indentFor(depth, above) {
  if (depth === 1) return '';
  let parent = null;
  for (let i = above.length - 1; i >= 0; i--) {
    if (above[i].depth === depth) return above[i].indent;
    if (above[i].depth < depth) { parent = above[i]; break; }
  }
  if (!parent) return '';
  return parent.indent + (parent.indent.includes('\t') ? '\t' : ' '.repeat(parent.markerWidth));
}

function assemble(blocks, memory, plainly, spaced) {
  const { eol, tail } = memory;
  const used = new Set();

  const items = [];
  let empties = 0;
  blocks.forEach((block, at) => {
    if (isEmpty(block)) { empties++; return; }
    const segment = block.sid !== undefined && !used.has(block.sid) ? memory.pieces.get(block.sid) : undefined;
    if (segment) used.add(block.sid);
    /* an item that only came to another depth keeps its words as stored; its indent is seen to below */
    const asStored = segment && block.type === 'item' && segment.node.type === 'item' ? Object.assign({}, block, { depth: segment.node.depth, indent: segment.node.indent }) : block;
    items.push({ block, at, before: empties, segment, sid: segment ? block.sid : null, kept: !!segment && !plainly.has(at) && untouched(asStored, segment.node) });
    empties = 0;
  });

  if (!items.length) {
    if (!memory.count && (empties === countLines(tail) || (!tail && empties <= 1))) return { out: memory.body, pieces: [], trailing: empties };
    return { out: empties > 1 ? eol.repeat(empties) : '', pieces: [], trailing: empties };
  }

  let out = '';
  let list = []; /* the items above in the current list */
  let stack = [];
  const pieces = [];
  items.forEach((item, i) => {
    const { segment } = item;
    let block = item.block;
    const previous = items[i - 1];
    const followed = i < items.length - 1 || empties > 0;
    /* the spacing seen before between these two, if they have been neighbours */
    const seenGap = item.sid && (i === 0 || previous.sid) ? memory.gaps.get(between(i === 0 ? START : previous.sid, item.sid)) : undefined;
    const stayed = seenGap !== undefined;
    const own = segment && /\r?\n$/.exec(segment.raw);
    const ending = own ? own[0] : eol;

    /* numbers and list depth */
    if (block.type === 'item') {
      const depth = Math.max(1, Math.min(block.depth || 1, MAX_DEPTH, list.length ? list[list.length - 1].depth + 1 : 1));
      block = Object.assign({}, block, { depth });
      if (block.kind === 'ordered' && !block.number) {
        let number = 1;
        for (let k = list.length - 1; k >= 0 && list[k].depth >= depth; k--) {
          if (list[k].depth === depth) { if (list[k].number) number = Number(list[k].number) + 1; break; }
        }
        block.number = String(number);
        item.kept = false;
      }
      const given = block.indent;
      const reads = typeof given === 'string' && Math.min(depthAfter(stack.slice(), given), MAX_DEPTH) === depth;
      const orphan = !list.length && given && !stayed; /* moved or new, with no item above */
      if (!reads || orphan) block.indent = indentFor(depth, list);
    }

    /* a to-do that was only ticked or unticked changes only its mark, as the old preview did */
    const ticked = !item.kept && !plainly.has(item.at) && !!segment && block.type === 'item' && block.kind === 'todo' && segment.node.kind === 'todo'
      && untouched(Object.assign({}, item.block, { checked: segment.node.checked }), segment.node);
    if (ticked) item.kept = true;

    let text;
    if (item.kept) {
      text = segment.raw.replace(/\r?\n$/, '');
      if (ticked) text = text.replace(/^(\s*[-*] )\[[ xX]\]/, (all, start) => `${start}[${block.checked ? 'x' : ' '}]`);
      if (block.type === 'item' && block.indent !== segment.node.indent) text = block.indent + text.replace(/^\s*/, '');
    } else {
      /* a changed code block keeps its own line endings */
      const inner = segment && /\r\n/.test(segment.raw) ? '\r\n' : segment && own ? '\n' : eol;
      text = plainly.has(item.at) ? null : standardForm(block, inner);
      if (text === null) { text = asPlainText(block, eol); plainly.add(item.at); }
    }

    /* the space before it */
    let gap;
    if (i === 0) gap = stayed && item.before === countLines(seenGap) ? seenGap : eol.repeat(item.before);
    else if (stayed && item.before === emptiesBetween(seenGap)) {
      gap = seenGap;
      /* a block that became another kind is set apart, so other Markdown readers keep it so */
      const retyped = (x, b) => x.segment && x.segment.node.type !== 'plain' && x.segment.node.type !== b.type;
      if (!countLines(gap) && !(block.type === 'item' && previous.block.type === 'item') && (retyped(item, block) || retyped(previous, previous.block))) gap = eol;
    } else if (item.before === 0) gap = block.type === 'item' && previous.block.type === 'item' ? '' : eol;
    else gap = eol.repeat(item.before + 1);

    if (i && spaced.has(item.at) && isBlank(gap) && !countLines(gap)) gap = eol;

    if (followed) { const fence = missingFence(text); if (fence) text += eol + fence; }
    const known = item.sid ? memory.tails.get(between(item.sid, END)) : undefined;
    const terminator = followed || (known ? known.ends : memory.ends) ? ending : '';
    out += gap + text + terminator;
    pieces.push({ item, block, text, start: out.length - terminator.length - text.length, tight: i > 0 && !countLines(gap) });

    if (block.type === 'item' && !plainly.has(item.at)) {
      const indent = /^\s*/.exec(text)[0];
      const depth = Math.min(depthAfter(stack, indent), MAX_DEPTH);
      list.push({ depth, indent, number: block.kind === 'ordered' ? block.number : null, markerWidth: block.kind === 'ordered' ? String(block.number).length + 2 : 2 });
    } else { list = []; stack = []; }
  });

  const last = items[items.length - 1];
  const known = last.sid ? memory.tails.get(between(last.sid, END)) : undefined;
  out += known && empties === countLines(known.tail) ? known.tail : eol.repeat(empties);
  return { out, pieces, trailing: empties };
}

/* the first block of the result that does not read as the editor shows it, or -1 */
function firstDifference(out, pieces) {
  const expected = [];
  for (const p of pieces) {
    const { at } = p.item;
    /* what was typed into a plain line may read as another kind of block; that is no mismatch */
    if (p.block.type === 'plain' || p.written) split(p.text).segments.forEach((s) => expected.push({ at, block: s.node, loose: true }));
    else expected.push({ at, block: p.block });
  }
  const found = split(out).segments.map((s) => s.node);
  for (let i = 0; i < Math.max(found.length, expected.length); i++) {
    const want = expected[i], got = found[i];
    if (!want) return expected.length ? expected[expected.length - 1].at : -1;
    if (!got) return want.at;
    const ok = want.loose ? same(Object.assign({}, want.block, want.block.type === 'item' ? { depth: got.depth } : {}), got) : same(want.block, got);
    if (!ok) return want.at;
  }
  return -1;
}

/**
 * The new stored text for the editor's blocks. `original` is the loaded body, or what `remember`
 * returned for it. Blocks that did not change keep their stored text.
 * Returns { body, fellBack }: `fellBack` lists the positions of blocks that could not be stored as
 * shown and were stored as plain characters instead.
 */
export function write(blocks, original) {
  const memory = original && typeof original === 'object' ? original : remember(original);
  const plainly = new Set(), spaced = new Set();
  for (let attempt = 0; ; attempt++) {
    const { out, pieces } = assemble(blocks, memory, plainly, spaced);
    const result = () => ({ body: out, fellBack: [...plainly].sort((a, b) => a - b), pieces });
    if (out === memory.body) return result();
    pieces.forEach((p) => { p.written = plainly.has(p.item.at); });
    const at = firstDifference(out, pieces);
    if (at < 0) return result();
    /* first try keeping the block apart from its neighbours */
    const k = pieces.findIndex((p) => p.item.at === at);
    const close = [pieces[k], pieces[k + 1]].filter((p) => p && p.tight && !spaced.has(p.item.at));
    if (close.length) { close.forEach((p) => spaced.add(p.item.at)); continue; }
    if (!plainly.has(at)) { plainly.add(at); continue; }
    /* already plain and still not as expected: store every changed block as characters */
    const rest = pieces.filter((p) => !p.item.kept && p.block.type !== 'plain' && !plainly.has(p.item.at));
    if (!rest.length || attempt > blocks.length * 3) return result();
    rest.forEach((p) => plainly.add(p.item.at));
  }
}

/** The body with one block's text replaced by what was typed in its Markdown view. `count` is the
    number of stored blocks the text stands for, normally one. */
export function replace(body, sid, typed, count = 1) {
  const { segments, tail } = split(body);
  const index = segments.findIndex((s) => s.sid === sid);
  if (index < 0) return String(body || '');
  const eol = commonEnding(String(body || ''));
  const parts = segments.map((s) => ({ gap: s.gap, raw: s.raw }));
  if (count > 1) {
    const run = parts.splice(index, count);
    parts.splice(index, 0, { gap: run[0].gap, raw: run.map((p, i) => (i ? p.gap : '') + p.raw).join('') });
    segments.splice(index + 1, count - 1);
    segments[index] = { sid, raw: parts[index].raw };
  }
  let text = String(typed || '').replace(/\r?\n/g, eol);
  if (!text.trim()) {
    /* an emptied block is removed, along with one of the blank lines that set it apart */
    const [gone] = parts.splice(index, 1);
    if (index < parts.length) parts[index].gap = index ? parts[index].gap || gone.gap : gone.gap;
    /* nothing left: a single empty line and an empty note are the same */
    else if (!parts.length) return countLines(tail) > 1 ? eol.repeat(countLines(tail)) : '';
    let out = parts.map((p) => p.gap + p.raw).join('') + tail;
    if (index === parts.length && !String(body).endsWith('\n')) out = out.replace(/\r?\n$/, '');
    return out;
  }
  const ownEnding = /\r?\n$/.exec(segments[index].raw);
  const followed = index < parts.length - 1 || !!tail;
  const closed = text.endsWith(eol);
  if (followed) {
    const fence = missingFence(text);
    if (fence) text += (closed ? '' : eol) + fence;
  }
  if (!text.endsWith(eol) && (followed || ownEnding)) text += ownEnding ? ownEnding[0] : eol;
  parts[index].raw = text;
  return parts.map((p) => p.gap + p.raw).join('') + tail;
}

/**
 * Opens the Markdown view of the block at `index`: the whole body as it is stored now, which of its
 * stored blocks stand for that block, and their text. Null for an empty line.
 */
export function openBlock(blocks, memory, index) {
  const { body, pieces } = write(blocks, memory);
  const piece = pieces.find((p) => p.item.at === index);
  if (!piece) return null;
  const { segments } = split(body);
  let offset = 0, first = -1, count = 0;
  segments.forEach((s, i) => {
    offset += s.gap.length;
    if (offset >= piece.start && offset < piece.start + piece.text.length) { if (first < 0) first = i; count++; }
    offset += s.raw.length;
  });
  if (first < 0) return null;
  return { base: body, sid: segments[first].sid, count, index, text: piece.text.replace(/\r\n/g, '\n') };
}

/**
 * The editor's blocks after a Markdown view is applied: the block it showed is replaced by what the
 * new body holds in its place. Every block is remembered as it is now stored, so the typed text is
 * kept exactly, while what was remembered before stays for Undo. Returns null when the two cannot be
 * matched up, in which case the editor loads the new body afresh.
 */
export function applyBlock(memory, blocks, view, body) {
  const before = split(view.base).segments.length, after = split(body).segments;
  const first = view.sid - 1, added = after.length - (before - view.count);
  const others = blocks.map((b, i) => ({ b, i })).filter((x) => x.i !== view.index && !isEmpty(x.b));
  const above = others.filter((x) => x.i < view.index), below = others.filter((x) => x.i > view.index);
  if (added < 0 || above.length !== first || above.length + below.length + added !== after.length) return null;
  const result = [];
  const numbers = [];
  const started = memory.next; /* numbers from here on are new, so nothing was remembered about them */
  const empties = (n) => { for (let i = 0; i < n; i++) result.push(emptyParagraph()); };
  after.forEach((segment, i) => {
    empties(i ? emptiesBetween(segment.gap) : countLines(segment.gap));
    const kept = i < first ? above[i].b : i >= first + added ? below[i - first - added].b : null;
    /* what is stored wins: typed text may change how a neighbour reads, such as a list item's depth */
    const unchanged = kept && same(kept, segment.node);
    let block = unchanged ? kept : segment.node;
    const old = unchanged && kept.sid !== undefined && !numbers.includes(kept.sid) ? memory.pieces.get(kept.sid) : undefined;
    let sid = old && untouched(kept, old.node) && old.raw.replace(/\r?\n$/, '') === segment.raw.replace(/\r?\n$/, '') ? kept.sid : null;
    if (sid === null) {
      sid = memory.next++;
      block = Object.assign({}, block, { sid });
      memory.pieces.set(sid, { raw: segment.raw, node: block });
    }
    numbers.push(sid);
    result.push(block);
  });
  const { tail } = split(body);
  empties(countLines(tail));
  /* nothing is changed or added about blocks that had a number already, or Undo could not return to
     an earlier state exactly: wherever something new has to be remembered, the block gets a new number */
  const renumber = (i) => {
    const k = result.findIndex((b) => b.sid === numbers[i]);
    const sid = memory.next++;
    result[k] = Object.assign({}, result[k], { sid });
    memory.pieces.set(sid, { raw: after[i].raw, node: result[k] });
    numbers[i] = sid;
  };
  const ending = { tail, ends: body.endsWith('\n') };
  after.forEach((segment, i) => {
    const previous = i ? numbers[i - 1] : START;
    const isNew = () => numbers[i] >= started || previous >= started;
    if (!isNew() && memory.gaps.get(between(previous, numbers[i])) !== segment.gap) renumber(i);
    if (i === after.length - 1 && numbers[i] < started) {
      const known = memory.tails.get(between(numbers[i], END));
      if (!known || known.tail !== ending.tail || known.ends !== ending.ends) renumber(i);
    }
    if (isNew()) memory.gaps.set(between(previous, numbers[i]), segment.gap);
  });
  if (after.length && numbers[numbers.length - 1] >= started) memory.tails.set(between(numbers[numbers.length - 1], END), ending);
  return result;
}

/* ---------- derived values ---------- */
const texts = new Map();
const words = (nodes) => (nodes || []).map((n) => n.noteLink !== undefined ? n.noteLink : n.taskRef !== undefined ? '#' + n.taskRef : n.text).join('');

/** A note's text as a person sees it, without formatting symbols. Used by search. */
export function plain(body) {
  const key = String(body || '');
  let out = texts.get(key);
  if (out === undefined) {
    out = split(key).segments.map(({ node: b }) => b.type === 'table' ? b.rows.map((r) => r.map(words).join('\t')).join('\n')
      : b.type === 'picture' ? b.alt : b.type === 'page' || b.type === 'toggleEnd' ? '' : b.content ? words(b.content) : b.text || '').filter(Boolean).join('\n');
    if (texts.size > 500) texts.clear();
    texts.set(key, out);
  }
  return out;
}

/** The body for an exported file: picture addresses lead from where the file is saved.
    `to` is a prefix such as "../", or a function from a picture's name to its address. */
export function exportBody(body, to) {
  const { segments, tail } = split(body);
  return segments.map(({ gap, raw, node }) => gap + (node.type === 'picture'
    ? raw.replace(`](Images/${node.name}`, () => '](' + (typeof to === 'function' ? to(node.name) : to + 'Images/' + node.name)) : raw)).join('') + tail;
}

if (typeof window !== 'undefined') window.WDNotes = Object.assign(window.WDNotes || {}, { plain, exportBody });

/**
 * Pasting, copying and cutting. Formatted text is read in a detached document, which runs and loads
 * nothing, and only what a note can hold is taken from it. Nothing is ever fetched.
 * See specs/001-wysiwyg-note-editor/contracts/markdown-format.md "Pasted plain text" and research.md R5.
 */
import { Plugin, Selection, TextSelection, NodeSelection } from '@tiptap/pm/state';
import { closeHistory } from '@tiptap/pm/history';
import { CellSelection } from '@tiptap/pm/tables';
import { blockToDoc, blockFromDoc, toggleSpan } from './schema.mjs';
import { read, looksLikeMarkdown, isEmpty } from './markdown.mjs';
import { addPictures, pictureData, leftOut, AT_ONCE } from './blocks.mjs';

const MAX_DEPTH = 4;
const PICTURE_NAME = /^[a-f0-9]{32,64}\.(png|jpg|gif|webp|svg|bmp)$/;
const NO_TEXT_HERE = 'Only text can be pasted here.';

/* ---------- reading formatted text ---------- */
/* never read: they run, load or ask for something, or are not shown */
const SKIPPED = new Set(['script', 'style', 'head', 'title', 'meta', 'link', 'base', 'template', 'noscript', 'iframe', 'frame', 'object', 'embed', 'applet', 'video', 'audio', 'source', 'track', 'canvas', 'svg', 'math', 'input', 'button', 'select', 'textarea', 'option', 'map', 'area', 'dialog']);
const BLOCKS = new Set(['address', 'article', 'aside', 'blockquote', 'body', 'caption', 'center', 'dd', 'details', 'div', 'dl', 'dt', 'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'li', 'main', 'menu', 'nav', 'ol', 'p', 'section', 'summary', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'ul']);

/* Styles are kept as a plain attribute: they are read, and never applied. */
function detached(html) {
  const text = String(html)
    .replace(/<style\b[\s\S]*?(?:<\/style\s*>|$)/gi, '')
    .replace(/<[a-zA-Z][^<>]*>/g, (tag) => tag.replace(/([\s/"'])style(\s*=)/gi, '$1data-wd-style$2'));
  return new DOMParser().parseFromString(text, 'text/html');
}

const styleOf = (element) => (element.getAttribute('data-wd-style') || element.getAttribute('style') || '').toLowerCase();
const styleValue = (style, name) => {
  const m = new RegExp('(?:^|;)\\s*' + name + '\\s*:\\s*([^;]+)').exec(style);
  return m ? m[1].trim() : '';
};
const isHidden = (element, style) => element.hasAttribute('hidden') || styleValue(style, 'display') === 'none' || styleValue(style, 'visibility') === 'hidden';

/* an address a pasted link may keep: not a script, and not one that only meant something on its page */
function address(href) {
  const clean = String(href || '').replace(/[\u0000-\u0020]+/g, (all, at) => (at ? all : ''));
  const bare = clean.replace(/[\u0000-\u0020]/g, '');
  if (/^(?:javascript|vbscript|data):/i.test(bare)) return '';
  if (bare.startsWith('//')) return 'https:' + clean.trim();
  return /^[a-z][a-z0-9+.-]*:/i.test(bare) ? clean.trim() : '';
}

function marksFor(element, tag, style, marks) {
  const next = { ...marks };
  const weight = styleValue(style, 'font-weight');
  if (tag === 'b' || tag === 'strong') next.bold = true;
  if (/^(bold|bolder|[6-9]00)/.test(weight)) next.bold = true;
  else if (/^(normal|lighter|[1-4]00)/.test(weight)) delete next.bold;
  if (tag === 'i' || tag === 'em' || /^(italic|oblique)/.test(styleValue(style, 'font-style'))) next.italic = true;
  if (tag === 's' || tag === 'strike' || tag === 'del' || /line-through/.test(styleValue(style, 'text-decoration') + styleValue(style, 'text-decoration-line'))) next.strike = true;
  if (tag === 'code' || tag === 'kbd' || tag === 'samp' || tag === 'tt') next.code = true;
  if (tag === 'a') {
    const href = address(element.getAttribute('data-wd-href') || element.getAttribute('href'));
    if (href) {
      next.link = href;
      if (element.getAttribute('title')) next.linkTitle = element.getAttribute('title');
    }
  }
  return next;
}

/* one line's pieces with the spacing a page shows: runs of space are one, and none at either end */
function tidy(run) {
  const out = [];
  let space = true;
  for (const piece of run) {
    if (piece.text === undefined) { out.push(piece); space = false; continue; }
    let text = piece.text;
    if (space) text = text.replace(/^ +/, '');
    if (!text) continue;
    space = text.endsWith(' ');
    out.push({ ...piece, text });
  }
  const last = out[out.length - 1];
  if (last && last.text !== undefined) {
    last.text = last.text.replace(/ +$/, '');
    if (!last.text) out.pop();
  }
  return out.map((p) => (p.text === undefined ? p : { ...p, text: p.text.replace(/\u00a0/g, ' ') }));
}
const shows = (content) => content.some((p) => p.text === undefined || p.text.trim());

/**
 * What a note takes from formatted text. Returns { blocks, count, pictureOnly }: pictures carried in
 * the text are blocks with `data`, to be saved; `count` is what was changed or left out.
 */
export function htmlToBlocks(html) {
  const doc = detached(html);
  const blocks = [];
  const count = { web: 0, local: 0 };
  let words = false;
  let run = [];

  const flush = (spec) => {
    const content = tidy(run);
    run = [];
    if (!shows(content)) return;
    if (spec.type === 'item') {
      /* one item holds one line; anything further in it follows as ordinary lines */
      if (spec.used) { blocks.push({ type: 'paragraph', content }); return; }
      spec.used = true;
      const { used, ...item } = spec;
      blocks.push({ ...item, content });
    } else blocks.push({ ...spec, content });
  };

  function picture(element, spec) {
    const alt = (element.getAttribute('alt') || '').replace(/\s+/g, ' ').trim();
    const name = element.getAttribute('data-wd-picture');
    const src = (element.getAttribute('src') || '').trim();
    if (name !== null && PICTURE_NAME.test(name)) {
      flush(spec);
      blocks.push({ type: 'picture', name, alt, width: Number(element.getAttribute('data-wd-width')) || null });
    } else if (/^data:image\//i.test(src)) {
      flush(spec);
      blocks.push({ type: 'picture', data: src, alt, width: null });
    } else if (/^(?:https?:)?\/\//i.test(src)) {
      /* a picture on a website is not fetched: it becomes a link to it */
      const url = address(src);
      count.web++;
      run.push({ text: alt || url, link: url });
    } else if (src) count.local++;
  }

  /* the text of something that must fit one line, such as a table cell */
  function oneLine(element, marks) {
    const outer = run, kept = blocks.length;
    run = [];
    children(element, marks, { type: 'paragraph' }, true);
    const content = tidy(run);
    const inner = blocks.splice(kept);
    run = outer;
    return { content, pictures: inner.filter((b) => b.type === 'picture') };
  }

  function table(element, marks, spec) {
    const rows = Array.from(element.rows || []);
    const cells = rows.map((row) => Array.from(row.cells));
    if (!cells.some((r) => r.length)) return;
    /* a single box is only layout */
    if (cells.length === 1 && cells[0].length === 1) { flush(spec); children(cells[0][0], marks, spec); flush(spec); return; }
    flush(spec);
    const align = [];
    const after = [];
    const made = cells.filter((r) => r.length).map((row) => row.flatMap((cell, i) => {
      const found = (cell.getAttribute('align') || styleValue(styleOf(cell), 'text-align') || '').toLowerCase();
      if (!align[i] && ['left', 'center', 'right'].includes(found)) align[i] = found;
      const line = oneLine(cell, marks);
      after.push(...line.pictures);
      const span = Math.min(Number(cell.getAttribute('colspan')) || 1, 50);
      return [line.content, ...Array.from({ length: span - 1 }, () => [])];
    }));
    const width = Math.max(...made.map((r) => r.length));
    blocks.push({
      type: 'table',
      align: Array.from({ length: width }, (_, i) => align[i] || null),
      rows: made.map((r) => Array.from({ length: width }, (_, i) => r[i] || [])),
    }, ...after);
  }

  /* a list item as word processors write one: a paragraph that names its level and draws its own sign */
  function wordItem(element, style) {
    const level = /mso-list:[^;]*\blevel(\d+)/.exec(style);
    if (!level) return null;
    const sign = Array.from(element.querySelectorAll('[data-wd-style]')).find((e) => /mso-list:\s*ignore/.test(styleOf(e)));
    const ordered = /^\s*(?:\d+|[a-z]|[ivx]+)[.)]/i.exec(sign ? sign.textContent : '');
    return {
      type: 'item', kind: ordered ? 'ordered' : 'bullet', depth: Math.min(Number(level[1]) || 1, MAX_DEPTH), indent: null, marker: null,
      number: ordered ? String(parseInt(ordered[0], 10) || 1) : null, checked: false,
    };
  }

  function visit(node, marks, spec, flat, list) {
    if (node.nodeType === 3) {
      const text = node.nodeValue.replace(/[ \t\r\n\f]+/g, ' ');
      if (text.trim()) words = true;
      if (text) run.push({ ...marks, text });
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = node.localName;
    const style = styleOf(node);
    if (SKIPPED.has(tag) || isHidden(node, style) || /mso-list:\s*ignore/.test(style)) return;
    if (node.hasAttribute('data-wd-note')) { words = true; run.push({ ...marks, noteLink: node.getAttribute('data-wd-note') }); return; }
    if (node.hasAttribute('data-wd-task')) {
      const id = node.getAttribute('data-wd-task');
      if (/^TASK-\d+$/.test(id)) { words = true; run.push({ ...marks, taskRef: id }); return; }
    }
    if (tag === 'img') { picture(node, spec); return; }
    /* a line break copied from a note stays one; other pages' breaks are read as before */
    if (tag === 'br' && node.hasAttribute('data-wd-break')) { run.push({ ...marks, text: '\n' }); return; }
    const next = marksFor(node, tag, style, marks);
    if (flat) {
      /* inside one line, a new block or line is only a space */
      if (tag === 'br' || BLOCKS.has(tag)) run.push({ ...marks, text: ' ' });
      children(node, next, spec, true);
      if (BLOCKS.has(tag)) run.push({ ...marks, text: ' ' });
      return;
    }
    if (tag === 'br') { flush(spec); return; }
    if (node.hasAttribute('data-wd-empty')) { flush(spec); blocks.push({ type: 'paragraph', content: [] }); return; }
    if (node.hasAttribute('data-wd-plain')) { flush(spec); words = true; blocks.push({ type: 'plain', text: node.textContent }); return; }
    if (tag === 'hr') { flush(spec); words = true; blocks.push({ type: 'divider' }); return; }
    if (tag === 'details') {
      /* a toggle: its title, what is inside it, and the marker that closes it */
      flush(spec);
      const summary = Array.from(node.children).find((c) => c.localName === 'summary');
      const level = Number(node.getAttribute('data-wd-level')) || 0;
      const title = summary ? oneLine(summary, next).content : [];
      words = true;
      blocks.push({ type: 'toggle', level: level >= 1 && level <= 4 ? level : 0, content: title });
      for (const child of node.childNodes) if (child !== summary) visit(child, next, spec, false, list);
      flush(spec);
      blocks.push({ type: 'toggleEnd' });
      return;
    }
    if (tag === 'pre') {
      flush(spec);
      const copy = node.cloneNode(true);
      copy.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
      const text = copy.textContent.replace(/\r\n?/g, '\n').replace(/\n$/, '');
      const language = /(?:^|\s)language-([A-Za-z0-9_+#.-]+)/.exec((node.className || '') + ' ' + (node.querySelector('code')?.className || ''));
      if (text) { words = true; blocks.push({ type: 'codeBlock', info: language ? language[1] : '', fence: '```', closed: true, text }); }
      return;
    }
    if (tag === 'table') { words = true; table(node, next, spec); return; }
    if (tag === 'ul' || tag === 'ol' || tag === 'menu') {
      flush(spec);
      const inner = { depth: (list?.depth || 0) + 1, ordered: tag === 'ol', number: Number(node.getAttribute('start')) || 1 };
      children(node, next, spec, false, inner);
      flush(spec);
      return;
    }
    let own = null;
    if (tag === 'li') {
      const box = node.querySelector(':scope > input[type="checkbox"], :scope > p > input[type="checkbox"]');
      const todo = node.getAttribute('data-wd-todo') || node.getAttribute('data-checked') || node.getAttribute('aria-checked') || (box ? String(box.hasAttribute('checked')) : '');
      const depth = Math.min(list?.depth || Number(node.getAttribute('aria-level')) || 1, MAX_DEPTH);
      const kind = todo ? 'todo' : list?.ordered ? 'ordered' : 'bullet';
      own = { type: 'item', kind, depth, indent: null, marker: null, number: kind === 'ordered' ? String(list.number++) : null, checked: todo === 'true' || todo === 'checked' };
    } else if (/^h[1-3]$/.test(tag)) own = { type: 'heading', level: Number(tag[1]) };
    else if (/^h[4-6]$/.test(tag)) own = { type: 'paragraph' };
    else if (tag === 'blockquote') own = { type: 'quote' };
    else if (BLOCKS.has(tag)) {
      /* a paragraph inside an item or a quote is that item's or quote's line */
      own = wordItem(node, style) || (spec.type === 'item' || spec.type === 'quote' ? spec : { type: 'paragraph' });
    }
    if (!own) { children(node, next, spec, false, list); return; }
    flush(spec);
    children(node, next, own, false, list);
    flush(own);
  }

  function children(node, marks, spec, flat, list) {
    for (const child of node.childNodes) visit(child, marks, spec, flat, list);
  }

  const body = { type: 'paragraph' };
  children(doc.body, {}, body, false, null);
  flush(body);
  /* a picture and nothing else: no words were written beside it */
  const pictureOnly = !words && !!doc.body.querySelector('img') && doc.body.querySelectorAll('img').length === 1;
  return { blocks, count, pictureOnly };
}

/* ---------- plain text ---------- */
const linesOf = (text) => String(text).replace(/\r\n?/g, '\n');
const literalBlocks = (text) => linesOf(text).replace(/\n$/, '').split('\n').map((line) => ({ type: 'paragraph', content: line ? [{ text: line }] : [] }));

const REMOTE_OR_LOCAL = /!\[([^\][\n]*)\]\(((?:[^()\s]|\([^()\s]*\))+)(?:[ \t]+"[^"\n]*")?\)/g;
/* Markdown as blocks; a picture on a website becomes a link, and one on the computer is left out */
function markdownBlocks(text) {
  const count = { web: 0, local: 0 };
  const pictures = (content) => content.flatMap((piece) => {
    if (piece.text === undefined || piece.code || piece.link) return [piece];
    const out = [];
    let done = 0;
    for (const m of piece.text.matchAll(REMOTE_OR_LOCAL)) {
      out.push({ ...piece, text: piece.text.slice(done, m.index) });
      if (/^(?:https?:)?\/\//i.test(m[2])) {
        count.web++;
        const url = address(m[2]);
        out.push({ ...piece, text: m[1] || url, link: url });
      } else if (/^data:image\//i.test(m[2])) out.push({ data: m[2], alt: m[1] });
      else count.local++;
      done = m.index + m[0].length;
    }
    out.push({ ...piece, text: piece.text.slice(done) });
    return out.filter((p) => p.data || p.text);
  });
  const blocks = read(text).flatMap((b) => {
    if (b.type === 'table') return [{ ...b, rows: b.rows.map((r) => r.map((c) => pictures(c).filter((p) => !p.data))) }];
    if (!b.content || !b.content.length) return [b];
    const content = pictures(b.content);
    const carried = content.filter((p) => p.data).map((p) => ({ type: 'picture', data: p.data, alt: p.alt, width: null }));
    const rest = content.filter((p) => !p.data);
    return [...(shows(rest) ? [{ ...b, content: rest }] : []), ...carried];
  });
  return { blocks, count };
}

/* ---------- putting blocks into the document ---------- */
const inCell = ($pos) => /cell/.test($pos.parent.type.spec.tableRole || '');
const nodesOf = (schema, blocks) => blocks.map((b) => schema.nodeFromJSON(blockToDoc({ ...b, sid: undefined })));

const isVerbatim = (node) => node.type.name === 'codeBlock' || node.type.name === 'plain';

/* Takes out the selected text. Where it reaches from or into code, the two ends stay separate
   blocks, so that ordinary words never turn into code. */
function removeSelection(tr) {
  const { $from, $to } = tr.selection;
  if ($from.depth === 1 && $to.depth === 1 && $from.parent !== $to.parent && (isVerbatim($from.parent) || isVerbatim($to.parent))) {
    const head = $from.parent.copy($from.parent.content.cut(0, $from.parentOffset));
    const tail = $to.parent.copy($to.parent.content.cut($to.parentOffset));
    const at = $from.before(1);
    tr.replaceWith(at, $to.after(1), [head, tail]);
    tr.setSelection(TextSelection.create(tr.doc, at + head.nodeSize - 1));
  } else tr.deleteSelection();
}

/* the transaction that puts blocks where the selection is */
function insertion(state, blocks) {
  const { schema } = state;
  const tr = state.tr;
  if (tr.selection instanceof CellSelection) {
    const cell = tr.selection.$anchorCell;
    tr.setSelection(TextSelection.create(tr.doc, cell.pos + 1, cell.pos + cell.nodeAfter.nodeSize - 1));
  }
  if (inCell(tr.selection.$from)) {
    /* what is pasted stays in the cell: separate blocks and lines of code are joined with spaces,
       while line breaks inside a block are kept */
    const lines = blocks.flatMap((b) => (b.type === 'table' ? b.rows.flat() : [b.content || (b.text ? [{ text: b.text.replace(/\s*\n\s*/g, ' ') }] : [])])).filter((c) => c.length);
    const joined = lines.flatMap((content, i) => [...(i ? [{ text: ' ' }] : []), ...content]);
    const node = nodesOf(schema, [{ type: 'paragraph', content: joined }])[0];
    return tr.replaceSelection(node.slice(0, node.content.size)).scrollIntoView();
  }
  let nodes = nodesOf(schema, blocks);
  if (!nodes.length) return tr;
  if (tr.selection instanceof NodeSelection && tr.selection.node.isBlock) {
    const { from, to } = tr.selection;
    tr.replaceWith(from, to, nodes);
    return finish(tr, from, nodes);
  }
  if (!tr.selection.empty) removeSelection(tr);
  const { $from } = tr.selection;
  if ($from.depth !== 1) {
    /* between two blocks, as when everything was selected */
    const at = $from.depth ? $from.after(1) : $from.pos;
    tr.insert(at, nodes);
    return finish(tr, at, nodes);
  }
  const block = $from.parent;
  const pos = $from.before(1);
  /* code, and a line shown as written, take nothing but characters: what is pasted goes around them */
  const verbatim = isVerbatim(block);
  /* one line of ordinary text joins the line it is pasted into */
  if (!verbatim && nodes.length === 1 && nodes[0].type.name === 'paragraph') {
    const at = $from.pos;
    tr.insert(at, nodes[0].content);
    return tr.setSelection(TextSelection.create(tr.doc, at + nodes[0].content.size)).scrollIntoView();
  }
  const head = block.content.cut(0, $from.parentOffset);
  const tail = block.content.cut($from.parentOffset);
  const made = [];
  let cursor = null; /* where typing goes on: which block of `made`, and how far into it */
  if (head.size) {
    const joins = !verbatim && nodes[0].type.name === 'paragraph';
    made.push(block.copy(joins ? head.append(nodes[0].content) : head));
    if (joins) nodes = nodes.slice(1);
  }
  made.push(...nodes);
  if (tail.size) {
    const last = made[made.length - 1];
    if (!verbatim && nodes.length && last.type.name === 'paragraph') {
      cursor = [made.length - 1, last.content.size];
      made[made.length - 1] = last.copy(last.content.append(tail));
    } else {
      cursor = [made.length, 0];
      made.push(block.type.create({ ...block.attrs, sid: null }, tail));
    }
  }
  tr.replaceWith(pos, pos + block.nodeSize, made);
  if (cursor) {
    let at = pos;
    for (let i = 0; i < cursor[0]; i++) at += made[i].nodeSize;
    return tr.setSelection(TextSelection.create(tr.doc, at + 1 + cursor[1])).scrollIntoView();
  }
  return finish(tr, pos, made);
}

/* leaves the cursor at the end of what was put in, with a line to type on after a block that has none */
function finish(tr, from, nodes) {
  const end = from + nodes.reduce((n, b) => n + b.nodeSize, 0);
  const last = nodes[nodes.length - 1];
  if (!last.isTextblock) {
    const next = tr.doc.nodeAt(end);
    if (!next || !next.isTextblock) tr.insert(end, tr.doc.type.schema.nodes.paragraph.create());
    return tr.setSelection(TextSelection.create(tr.doc, end + 1)).scrollIntoView();
  }
  return tr.setSelection(Selection.near(tr.doc.resolve(end - 1), -1)).scrollIntoView();
}

/* one change of its own, which one Undo takes back */
function apply(view, tr) {
  view.dispatch(closeHistory(tr));
  view.dispatch(closeHistory(view.state.tr));
}

/* the text goes in as typed, and is then formatted as a second change, so Undo returns the text */
function asTyped(view, text, blocks) {
  const before = view.state;
  apply(view, insertion(before, literalBlocks(text)));
  const wanted = insertion(before, blocks);
  const now = view.state.doc, next = wanted.doc;
  let start = 0, from = 0;
  while (start < Math.min(now.childCount, next.childCount) && now.child(start).eq(next.child(start))) from += now.child(start++).nodeSize;
  let end = 0, to = now.content.size, until = next.content.size;
  while (end < Math.min(now.childCount, next.childCount) - start && now.child(now.childCount - 1 - end).eq(next.child(next.childCount - 1 - end))) {
    to -= now.child(now.childCount - 1 - end).nodeSize;
    until -= next.child(next.childCount - 1 - end++).nodeSize;
  }
  if (from === to && from === until) return;
  const tr = view.state.tr.replaceWith(from, to, next.slice(from, until).content);
  tr.setSelection(Selection.fromJSON(tr.doc, wanted.selection.toJSON()));
  apply(view, tr);
}

/* text that is to stay exactly as it is, as in a code block */
function exactly(view, text) {
  apply(view, view.state.tr.insertText(linesOf(text)).scrollIntoView());
}

/* ---------- pictures carried in what is pasted ---------- */
function fileFrom(data) {
  const m = /^data:(image\/[a-z0-9.+-]+)((?:;[^,;]*)*),([\s\S]*)$/i.exec(data);
  if (!m) return null;
  try {
    const raw = /;base64/i.test(m[2]) ? atob(m[3].replace(/\s+/g, '')) : decodeURIComponent(m[3]);
    const bytes = /;base64/i.test(m[2]) ? Uint8Array.from(raw, (c) => c.charCodeAt(0)) : new TextEncoder().encode(raw);
    return new File([bytes], 'pasted.' + (/svg/i.test(m[1]) ? 'svg' : 'png'), { type: m[1].toLowerCase() });
  } catch {
    return null;
  }
}

function notice(s, count) {
  const were = (n) => (n === 1 ? ' was' : ' were');
  const many = (n) => `${n} picture${n === 1 ? '' : 's'}`;
  const text = [
    count.web && `${many(count.web)} on other websites${were(count.web)} added as ${count.web === 1 ? 'a link' : 'links'}: nothing is downloaded.`,
    count.local && `${many(count.local)} on this computer could not be included and${were(count.local)} left out.`,
    leftOut({ offered: 0, extra: count.extra, large: count.large, unreadable: count.unreadable, unsaved: count.unsaved }),
  ].filter(Boolean).join(' ');
  if (text) s.options.notice?.(text);
}

/* saves the carried pictures, then puts everything in as one change */
async function withPictures(s, blocks, count, put) {
  const { editor } = s;
  const images = s.options.images;
  /* where it goes is followed through anything typed while the pictures are being saved */
  let place = editor.state.selection.getBookmark();
  const follow = ({ transaction }) => { place = place.map(transaction.mapping); };
  editor.on('transaction', follow);
  Object.assign(count, { extra: 0, large: 0, unreadable: 0, unsaved: '' });
  const out = [];
  let taken = 0;
  for (const block of blocks) {
    if (block.type !== 'picture' || block.data === undefined) { out.push(block); continue; }
    if (taken >= AT_ONCE) { count.extra++; continue; }
    taken++;
    let ready;
    try {
      const file = fileFrom(block.data);
      if (!file) throw new Error('unreadable');
      ready = await images.prepare(file);
    } catch (error) {
      if (error && error.tooLarge) count.large++; else count.unreadable++;
      continue;
    }
    try {
      out.push({ type: 'picture', name: await images.put(ready.blob, ready.ext), alt: block.alt || '', width: null });
    } catch (error) {
      count.unsaved = String((error && error.message) || error);
    }
  }
  if (!editor.isDestroyed) editor.off('transaction', follow);
  /* a note that has been left may have changed elsewhere since, so nothing is added to it */
  if (s.dead || s.options.readOnly || !s.root.isConnected) { s.options.notice?.('Nothing was pasted because the note changed.'); return; }
  notice(s, count);
  if (!out.length) return;
  editor.view.dispatch(editor.state.tr.setSelection(place.resolve(editor.state.doc)));
  put(out);
}

/* ---------- pasting ---------- */
/** Puts what a clipboard holds, `{ html, text, files }`, into the note. */
export function pasteContent(s, { html = '', text = '', files = [] }, { plain = false } = {}) {
  if (s.dead || s.options.readOnly) return;
  const view = s.editor.view;
  const { selection } = view.state;
  const kind = selection.$from.parent.type.name;
  const images = s.options.images;
  const pictures = images ? files.filter((f) => images.isPicture(f)) : [];
  /* in a code block, and in a line shown as written, everything is text */
  if ((kind === 'codeBlock' || kind === 'plain') && selection.$from.parent === selection.$to.parent) {
    const words = text || (html ? detached(html).body.textContent : '');
    if (words) exactly(view, words);
    else if (files.length) s.options.notice?.(NO_TEXT_HERE);
    return;
  }
  if (plain) {
    const words = text || (html ? detached(html).body.textContent : '');
    if (words) apply(view, insertion(view.state, literalBlocks(words)));
    return;
  }
  const formatted = html ? htmlToBlocks(html) : null;
  /* a picture on its own is added as a picture, even when formatted text describes it */
  if (pictures.length && (!formatted || formatted.pictureOnly || !formatted.blocks.length)) { addPictures(s, { files }); return; }
  const put = (blocks) => {
    const { $from: at } = view.state.selection;
    const pictureBlocks = inCell(at) ? blocks.filter((b) => b.type === 'picture') : [];
    if (!pictureBlocks.length) { apply(view, insertion(view.state, blocks)); return; }
    /* a cell holds one line of text, so pictures go after the table */
    const table = at.before(1);
    const tr = insertion(view.state, blocks.filter((b) => b.type !== 'picture'));
    const after = table + tr.doc.nodeAt(table).nodeSize;
    tr.insert(after, nodesOf(view.state.schema, pictureBlocks));
    if (after + tr.doc.nodeAt(after).nodeSize >= tr.doc.content.size) tr.insert(tr.doc.content.size, view.state.schema.nodes.paragraph.create());
    apply(view, tr);
  };
  if (formatted && formatted.blocks.length) {
    const { blocks, count } = formatted;
    if (blocks.some((b) => b.data !== undefined)) withPictures(s, blocks, count, put);
    else { notice(s, count); put(blocks); }
    return;
  }
  if (formatted) notice(s, formatted.count);
  if (text) {
    if (!looksLikeMarkdown(text)) { put(literalBlocks(text)); return; }
    const { blocks, count } = markdownBlocks(linesOf(text));
    if (blocks.every(isEmpty)) { put(literalBlocks(text)); return; }
    if (blocks.some((b) => b.data !== undefined)) withPictures(s, blocks, count, put);
    else { notice(s, count); asTyped(view, text, blocks); }
    return;
  }
  if (files.length) s.options.notice?.('Only text and pictures can be pasted.');
}

/* ---------- copying ---------- */
const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const OPENABLE = /^(?:https?:|mailto:)/i;

function inlineHtml(content) {
  return (content || []).map((p) => {
    let out = p.noteLink !== undefined ? `<span data-wd-note="${escape(p.noteLink)}">${escape(p.noteLink)}</span>`
      : p.taskRef !== undefined ? `<span data-wd-task="${escape(p.taskRef)}">#${escape(p.taskRef)}</span>` : escape(p.text).replace(/\n/g, '<br data-wd-break>');
    for (const [mark, tag] of [['code', 'code'], ['strike', 's'], ['italic', 'em'], ['bold', 'strong']]) if (p[mark]) out = `<${tag}>${out}</${tag}>`;
    if (p.link) {
      const title = p.linkTitle ? ` title="${escape(p.linkTitle)}"` : '';
      out = `<a ${OPENABLE.test(p.link) ? 'href' : 'data-wd-href'}="${escape(p.link)}"${title}>${out}</a>`;
    }
    return out;
  }).join('');
}
const inlineText = (content) => (content || []).map((p) => (p.noteLink !== undefined ? p.noteLink : p.taskRef !== undefined ? '#' + p.taskRef : p.text)).join('');

function blockHtml(b) {
  switch (b.type) {
    case 'heading': return `<h${b.level}>${inlineHtml(b.content)}</h${b.level}>`;
    case 'quote': return `<blockquote><p>${inlineHtml(b.content)}</p></blockquote>`;
    case 'codeBlock': return `<pre><code${b.info ? ` class="language-${escape(b.info)}"` : ''}>${escape(b.text)}</code></pre>`;
    case 'divider': return '<hr>';
    case 'page': return `<p data-wd-plain>::page[${escape(b.id)}]</p>`;
    case 'toggle': return `<details data-wd-level="${b.level || 0}"><summary>${inlineHtml(b.content)}</summary>`;
    case 'plain': return `<p data-wd-plain>${escape(b.text)}</p>`;
    case 'picture': {
      const data = pictureData(b.name);
      return `<p><img${data ? ` src="${data}"` : ''} alt="${escape(b.alt || '')}" data-wd-picture="${escape(b.name)}"${b.width ? ` data-wd-width="${b.width}" width="${b.width}"` : ''}></p>`;
    }
    case 'table': {
      const row = (cells, tag) => '<tr>' + cells.map((c, i) => `<${tag}${b.align[i] ? ` align="${b.align[i]}"` : ''}>${inlineHtml(c)}</${tag}>`).join('') + '</tr>';
      return '<table>' + b.rows.map((r, i) => row(r, i ? 'td' : 'th')).join('') + '</table>';
    }
    default: return b.content && b.content.length ? `<p>${inlineHtml(b.content)}</p>` : '<p data-wd-empty><br></p>';
  }
}

/* list items become lists inside lists, as other applications expect them */
function toHtml(blocks) {
  let out = '';
  const open = [];
  const close = (to) => { while (open.length > to) out += `</li></${open.pop()}>`; };
  let toggles = 0;
  for (const b of blocks) {
    if (b.type === 'toggleEnd') { close(0); if (toggles) { toggles--; out += '</details>'; } continue; }
    if (b.type === 'toggle') toggles++;
    if (b.type !== 'item') { close(0); out += blockHtml(b); continue; }
    const tag = b.kind === 'ordered' ? 'ol' : 'ul';
    close(b.depth);
    if (open.length === b.depth && open[b.depth - 1] !== tag) close(b.depth - 1);
    else if (open.length === b.depth) out += '</li>';
    while (open.length < b.depth) {
      out += tag === 'ol' && b.number && String(b.number) !== '1' ? `<ol start="${escape(b.number)}">` : `<${tag}>`;
      open.push(tag);
      if (open.length < b.depth) out += '<li>';
    }
    const todo = b.kind === 'todo';
    out += todo ? `<li data-wd-todo="${b.checked ? 'checked' : 'open'}"><input type="checkbox" disabled${b.checked ? ' checked' : ''}> ` : '<li>';
    out += inlineHtml(b.content);
  }
  close(0);
  return out + '</details>'.repeat(toggles);
}

/* the words as a person reads them: lists keep a dash or number, and table cells are set apart by tabs */
function toText(blocks) {
  return blocks.filter((b) => b.type !== 'toggleEnd').map((b) => {
    if (b.type === 'item') return '  '.repeat(b.depth - 1) + (b.kind === 'ordered' ? b.number + '. ' : '- ') + inlineText(b.content);
    if (b.type === 'table') return b.rows.map((r) => r.map(inlineText).join('\t')).join('\n');
    if (b.type === 'picture') return b.alt || '';
    if (b.type === 'divider') return '';
    if (b.type === 'page') return `::page[${b.id}]`;
    return b.content ? inlineText(b.content) : b.text || '';
  }).join('\n');
}

/* what the selection holds, in the two forms a clipboard takes; null when nothing is selected */
function copied(state) {
  const { selection, doc } = state;
  if (selection.empty) return null;
  if (selection instanceof CellSelection) {
    const rows = [];
    selection.content().content.forEach((node) => {
      const cells = (row) => { const out = []; row.forEach((c) => out.push(c)); return out; };
      if (node.type.name === 'table') node.forEach((row) => rows.push(cells(row)));
      else if (node.type.name === 'tableRow') rows.push(cells(node));
    });
    const block = {
      type: 'table',
      align: (rows[0] || []).map((c) => c.attrs.align),
      rows: rows.map((r) => r.map((c) => blockFromDoc(state.schema.nodes.paragraph.create(null, c.content)).content)),
    };
    return { html: toHtml([block]), text: toText([block]) };
  }
  if (selection instanceof NodeSelection) {
    if (selection.node.type.name === 'toggle') {
      /* a toggle is copied with everything inside it, up to its closing marker */
      const [from, to] = toggleSpan(doc, selection.from);
      const list = [];
      doc.nodesBetween(from, to, (node, pos) => { if (pos >= from && pos < to) list.push(blockFromDoc(node)); return false; });
      return { html: toHtml(list), text: toText(list) };
    }
    if (selection.node.isBlock) { const b = blockFromDoc(selection.node); return { html: toHtml([b]), text: toText([b]) }; }
    const content = blockFromDoc(state.schema.nodes.paragraph.create(null, selection.node)).content;
    return { html: `<span>${inlineHtml(content)}</span>`, text: inlineText(content) };
  }
  const { from, to, $from, $to } = selection;
  if ($from.parent === $to.parent && $from.parent.inlineContent) {
    const part = $from.parent.content.cut($from.parentOffset, $to.parentOffset);
    const name = $from.parent.type.name;
    if (name === 'codeBlock' || name === 'plain') {
      const text = part.textBetween(0, part.size);
      return { html: `<span>${escape(text).replace(/\n/g, '<br>')}</span>`, text };
    }
    const content = blockFromDoc(state.schema.nodes.paragraph.create(null, part)).content;
    return { html: `<span>${inlineHtml(content)}</span>`, text: inlineText(content) };
  }
  const blocks = [];
  doc.forEach((node, pos) => {
    const start = pos + 1, end = pos + node.nodeSize - 1;
    if (to <= pos || from >= pos + node.nodeSize) return;
    if (!node.isTextblock) { blocks.push(blockFromDoc(node)); return; }
    const a = Math.max(from, start), b = Math.min(to, end);
    /* a selection that only touches the end or start of a line takes none of it */
    if (b < a || (b === a && node.content.size)) return;
    blocks.push(blockFromDoc(node.copy(node.content.cut(a - start, b - start))));
  });
  return blocks.length ? { html: toHtml(blocks), text: toText(blocks) } : null;
}

function copy(s, view, event, cut) {
  const got = event.clipboardData && copied(view.state);
  if (!got) return false;
  event.preventDefault();
  event.clipboardData.setData('text/html', '<meta charset="utf-8">' + got.html);
  event.clipboardData.setData('text/plain', got.text);
  if (cut && view.editable) {
    const { selection } = view.state;
    const whole = selection instanceof NodeSelection && selection.node.type.name === 'toggle';
    const [from, to] = whole ? toggleSpan(view.state.doc, selection.from) : [0, 0];
    apply(view, (whole ? view.state.tr.delete(from, to) : view.state.tr.deleteSelection()).scrollIntoView());
  }
  return true;
}

/* Ctrl/Cmd + Shift + V: not every web view pastes on it, so the clipboard is read if nothing comes */
const WAIT = 600;

export function clipboardPlugin(s) {
  let plain = null;
  const done = () => { if (plain) clearTimeout(plain); plain = null; };
  return new Plugin({
    props: {
      handleKeyDown(view, event) {
        if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || event.key.toLowerCase() !== 'v' || !view.editable) return false;
        done();
        plain = setTimeout(() => {
          plain = null;
          Promise.resolve(navigator.clipboard?.readText?.()).then((text) => { if (text) pasteContent(s, { text }, { plain: true }); })
            .catch(() => s.options.notice?.('Dayplait could not read the clipboard.'));
        }, WAIT);
        return false;
      },
      handleDOMEvents: {
        paste(view, event) {
          const data = event.clipboardData;
          if (!data) return false;
          event.preventDefault();
          const asText = !!plain;
          done();
          pasteContent(s, { html: data.getData('text/html'), text: data.getData('text/plain'), files: Array.from(data.files || []) }, { plain: asText });
          return true;
        },
        copy: (view, event) => copy(s, view, event, false),
        cut: (view, event) => copy(s, view, event, true),
        /* text dragged in from elsewhere arrives as a paste does */
        drop(view, event) {
          const data = event.dataTransfer;
          if (view.dragging || !data || data.files?.length) return false;
          const html = data.getData('text/html'), text = data.getData('text/plain') || data.getData('text/uri-list');
          if (!html && !text) return false;
          event.preventDefault();
          const hit = view.posAtCoords({ left: event.clientX, top: event.clientY });
          if (!hit || !view.editable) return true;
          view.dispatch(view.state.tr.setSelection(Selection.near(view.state.doc.resolve(hit.pos))));
          view.focus();
          pasteContent(s, { html, text });
          return true;
        },
      },
    },
    view: () => ({ destroy: done }),
  });
}

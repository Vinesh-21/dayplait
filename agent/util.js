'use strict';
// Small helpers shared by the ability files.

const DATE = '^\\d{4}-\\d{2}-\\d{2}$';
const isDay = (v) => {
  if (typeof v !== 'string' || !new RegExp(DATE).test(v)) return false;
  const [y, m, d] = v.split('-').map(Number), t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
};

/** A page that is switched off shows as hidden wherever another page links to it (FR-005). */
const pageOn = (settings, page) => !(settings && settings.pages && settings.pages[page] === false);
const link = (settings, page, value) => (pageOn(settings, page) ? value : { hidden: true });

const clip = (text, n) => { const t = String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const limitOf = (v, def, max) => Math.max(1, Math.min(max, Number.isInteger(v) ? v : def));

/** Plain words from Markdown, enough to search and to show a snippet. */
const plain = (md) => String(md || '')
  .replace(/^::page\[[^\]]*\]\s*$/gm, '')
  .replace(/```[a-z]*\n?|```/g, '')
  .replace(/!?\[\[([^\]]*)\]\]/g, '$1').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.|- \[[ xX]\])\s+/gm, '')
  .replace(/[*_`~]+/g, '').replace(/<\/?details>|<\/?summary>/g, '');

module.exports = { DATE, isDay, pageOn, link, clip, limitOf, plain };

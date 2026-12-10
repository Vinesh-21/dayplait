// Every function in the usage guide has an agent ability, or a written reason it is left out (FR-034).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const registry = require('../agent/registry');

const root = path.join(__dirname, '..');
const coverage = JSON.parse(fs.readFileSync(path.join(root, 'agent', 'coverage.json'), 'utf8'));
const headings = fs.readFileSync(path.join(root, 'docs', 'USAGE.md'), 'utf8').split('\n').map((l) => /^#{2,3} (.+)$/.exec(l)).filter(Boolean).map((m) => m[1].trim());
const names = () => { registry._reset(); for (const k of Object.keys(require.cache)) if (/[\\/]agent[\\/]abilities[\\/]/.test(k)) delete require.cache[k]; require('../agent/abilities'); return registry.all().map((a) => a.name); };

test('every heading of the usage guide is covered or has a reason', () => {
  const missing = headings.filter((h) => !coverage[h]);
  assert.deepEqual(missing, [], 'Add these headings of docs/USAGE.md to agent/coverage.json, with abilities or a reason: ' + missing.join('; '));
});

test('every entry names real abilities or gives a reason, and no heading is left over', () => {
  const have = new Set(names());
  for (const [h, c] of Object.entries(coverage)) {
    assert.ok(headings.includes(h), `"${h}" is not a heading of the usage guide any more`);
    assert.ok((Array.isArray(c.abilities) && c.abilities.length) || (typeof c.reason === 'string' && c.reason.length > 10), `"${h}" needs abilities or a reason`);
    for (const a of c.abilities || []) assert.ok(have.has(a), `"${h}" names ${a}, which is not an ability`);
  }
});

test('every ability is used by at least one entry', () => {
  const used = new Set(Object.values(coverage).flatMap((c) => c.abilities || []));
  const unused = names().filter((n) => !used.has(n));
  assert.deepEqual(unused, [], 'These abilities are not mapped to any part of the usage guide: ' + unused.join(', '));
});

test('what an assistant may never do is not an ability', () => {
  const have = new Set(names());
  for (const { name } of registry.HUMAN_ONLY) assert.equal(have.has(name), false, name);
});

test('the ability table in docs/AGENTS.md is the registry\'s own list', () => {
  names();
  const text = fs.readFileSync(path.join(root, 'docs', 'AGENTS.md'), 'utf8');
  const table = text.slice(text.indexOf('<!-- abilities:start -->'), text.indexOf('<!-- abilities:end -->'));
  for (const a of registry.all()) assert.ok(table.includes('`' + a.name + '`'), a.name + ' is missing from docs/AGENTS.md. Run npm run build:agent.');
  assert.equal((table.match(/^\| `/gm) || []).length, registry.all().length);
});

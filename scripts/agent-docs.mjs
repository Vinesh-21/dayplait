// Writes the ability table in docs/AGENTS.md from the registry, between the two marker comments.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const registry = require(path.join(root, 'agent', 'registry.js'));
require(path.join(root, 'agent', 'abilities'));

const PAGE = { today: 'Today', tasks: 'Tasks', doubts: 'Doubts', notes: 'Notes', canvas: 'Canvas', review: 'Review' };
const first = (t) => String(t).split(/(?<=\.)\s/)[0].replace(/\|/g, '\\|');
const rows = registry.all().map((a) => `| \`${a.name}\` | ${a.page ? PAGE[a.page] : 'System'} | ${a.access === 'write' ? 'change' : 'read'} | ${first(a.description)} |`);
const table = ['| Ability | Page | Level | What it does |', '|---|---|---|---|', ...rows].join('\n');
const file = path.join(root, 'docs', 'AGENTS.md');
const text = fs.readFileSync(file, 'utf8');
const A = '<!-- abilities:start -->', B = '<!-- abilities:end -->';
const i = text.indexOf(A), j = text.indexOf(B);
if (i < 0 || j < i) throw new Error('docs/AGENTS.md needs the two ability markers.');
const next = text.slice(0, i + A.length) + '\n' + table + '\n' + text.slice(j);
if (next !== text) fs.writeFileSync(file, next);
console.log(next === text ? 'docs/AGENTS.md is up to date.' : 'docs/AGENTS.md updated (' + rows.length + ' abilities).');

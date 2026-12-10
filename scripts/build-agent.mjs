// Packs the agent host into one file, dist-agent/dayplait-agent.mjs, so it runs with plain Node and no
// node_modules. It follows the host's own `require` calls and embeds the app scripts the host loads.
// A small packer instead of a bundler plugin: the host needs no dependencies, so nothing is added (Principle VI).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outFile = path.join(root, 'dist-agent', 'dayplait-agent.mjs');
const EMBED = ['tauri-bridge.js', 'store.js', 'canvas-editor.js', 'diagram.js'];

const modules = new Map();
function add(file) {
  const key = './' + path.relative(root, file).split(path.sep).join('/');
  if (modules.has(key)) return key;
  let code = fs.readFileSync(file, 'utf8').replace(/^#!.*\n/, '');
  modules.set(key, code);
  for (const m of code.matchAll(/require\(\s*['"](\.[^'"]+)['"]\s*\)/g)) {
    const base = path.resolve(path.dirname(file), m[1]);
    const found = [base, base + '.js', path.join(base, 'index.js')].find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
    if (!found) throw new Error(`${key} needs ${m[1]}, which does not exist.`);
    add(found);
  }
  return key;
}
const entry = add(path.join(root, 'agent', 'dayplait-agent.js'));

const table = [...modules].map(([k, code]) => `${JSON.stringify(k)}: function (module, exports, require, __dirname, __filename) {\n${code}\n}`).join(',\n');
const libraryFiles = fs.readdirSync(path.join(root, 'libraries')).filter((f) => /\.(excalidrawlib|json)$/i.test(f)).map((f) => 'libraries/' + f);
const sources = Object.fromEntries(EMBED.concat(libraryFiles).map((n) => [n, fs.readFileSync(path.join(root, n), 'utf8')]));

const out = `#!/usr/bin/env node
// Dayplait agent host. Built by scripts/build-agent.mjs. Needs Node 18 or newer and nothing else.
import { createRequire } from 'node:module';
import nodePath from 'node:path';
const nodeRequire = createRequire(import.meta.url);
globalThis.__DAYPLAIT_SOURCES__ = ${JSON.stringify(sources)};
const table = {
${table}
};
const cache = {};
function load(key) {
  if (cache[key]) return cache[key].exports;
  const module = { exports: {} }; cache[key] = module;
  const here = nodePath.posix.dirname(key);
  const req = (name) => {
    if (!name.startsWith('.')) return nodeRequire(name);
    const joined = nodePath.posix.normalize(nodePath.posix.join(here, name));
    const base = joined.startsWith('.') ? joined : './' + joined;
    const hit = [base, base + '.js', base + '/index.js'].find((k) => table[k]);
    if (!hit) throw new Error('Missing module ' + name);
    return load(hit);
  };
  table[key].call(module.exports, module, module.exports, req, '/', key);
  return module.exports;
}
load(${JSON.stringify(entry)});
`;
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, out);
console.log(`Wrote ${path.relative(root, outFile)} (${(out.length / 1024).toFixed(0)} KB, ${modules.size} modules)`);

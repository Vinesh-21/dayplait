'use strict';
// Talks to Dayplait's own file code (`Dayplait --io`) and runs the app's own scripts in a sandbox, so
// an assistant's change is made by the same code that makes the person's changes.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { spawn } = require('child_process');

const KEY = 'dayplait-store-v1';
const SCRIPTS = ['store.js', 'canvas-editor.js', 'diagram.js'];

/** Start `Dayplait --io` and return invoke(cmd, args) -> Promise, as the app's bridge does. */
function spawnIo(opts) {
  const env = (opts && opts.env) || process.env;
  const app = (opts && opts.app) || env.DAYPLAIT_APP;
  if (!app) throw new Error('Dayplait\'s program was not found. Set DAYPLAIT_APP to its path (Settings, Agent access shows it).');
  const dataDir = (opts && opts.dataDir) || env.DAYPLAIT_DATA_DIR || '';
  /* tests and try-outs must never touch the person's real data */
  if (!dataDir && env.NODE_TEST_CONTEXT) throw new Error('Tests must set DAYPLAIT_DATA_DIR to a throwaway folder.');
  const child = spawn(app, ['--io'].concat(dataDir ? ['--data-dir', dataDir] : []), { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  const waiting = new Map();
  let next = 1, buffer = '', closed = null;
  const fail = (why) => { closed = why; for (const w of waiting.values()) { clearTimeout(w.timer); w.reject(new Error(why)); } waiting.clear(); };
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    let at;
    while ((at = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, at).trim(); buffer = buffer.slice(at + 1);
      if (!line) continue;
      let m; try { m = JSON.parse(line); } catch (e) { continue; }
      const w = waiting.get(m.id); if (!w) continue;
      waiting.delete(m.id); clearTimeout(w.timer);
      if (m.error !== undefined) w.reject(new Error(String(m.error))); else w.resolve(m.ok);
    }
  });
  child.on('error', (e) => fail('Dayplait\'s program could not be started: ' + e.message));
  child.on('exit', () => fail('Dayplait\'s program stopped.'));
  const invoke = (cmd, args) => new Promise((resolve, reject) => {
    if (closed) return reject(new Error(closed));
    const id = next++;
    const timer = setTimeout(() => { waiting.delete(id); reject(new Error('Dayplait did not answer in time.')); }, (opts && opts.timeout) || 30000);
    waiting.set(id, { resolve, reject, timer });
    child.stdin.write(JSON.stringify(Object.assign({ id, cmd }, args || {})) + '\n');
  });
  return { invoke, close() { try { child.stdin.end(); } catch (e) { /* already gone */ } } };
}

const sourceFrom = (root) => (name) => {
  const bundled = typeof globalThis !== 'undefined' && globalThis.__DAYPLAIT_SOURCES__;
  if (bundled && bundled[name] !== undefined) return bundled[name];
  return fs.readFileSync(path.join(root, name), 'utf8');
};

function memoryStorage() {
  const data = Object.create(null);
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } };
}

/**
 * A fresh copy of the app's scripts, loaded with the person's data as it is on disk right now.
 * Fresh each time, so a long session never works from stale data. Resolves to { WD, d, text, rev, info }.
 */
async function openStore(invoke, opts) {
  const info = await invoke('storage_info');
  if (!info || !info.configured) throw new Error('Open Dayplait once and choose a data folder.');
  if (info.available === false) throw new Error(info.error || 'Dayplait\'s data folder is not available.');
  const text = await invoke('read_data');
  if (text === null || text === undefined) throw new Error('Dayplait has no data yet. Open Dayplait once so it can set itself up.');
  let parsed;
  try { parsed = JSON.parse(text); } catch (e) { throw new Error('The data file is damaged (it is not valid JSON). Open Dayplait to recover it.'); }
  const source = (opts && opts.source) || sourceFrom((opts && opts.root) || path.join(__dirname, '..'));
  const window = { localStorage: memoryStorage(), sessionStorage: memoryStorage(), addEventListener() {}, __TAURI_INTERNALS__: {} };
  /* the sandbox reads the text already read here, and never writes: writing is done by the guard */
  const sandboxInvoke = (cmd, args) => {
    if (cmd === 'read_data') return Promise.resolve(text);
    if (cmd === 'write_data') return Promise.reject(new Error('The agent host saves through its own guarded path.'));
    /* a read writes nothing: the copy kept before the first collection split is the guard's restore point when it changes something */
    if (cmd === 'save_backup' && args && /^pre-collection-split-/.test(String(args.label))) return Promise.resolve('');
    return invoke(cmd, args);
  };
  const context = vm.createContext({
    window, console: { warn() {}, error() {}, log() {} }, setTimeout, clearTimeout, TextEncoder, Blob, btoa, atob, Uint8Array, ArrayBuffer,
    /* the libraries that ship with the app are read from what was packed with the host, never from the network */
    fetch: async (url) => {
      const name = decodeURIComponent(String(url).replace(/^\.\//, ''));
      let text;
      try { text = /^libraries\/[^/]+$/.test(name) ? source(name) : undefined; } catch (e) { text = undefined; }
      if (text === undefined) return { ok: false, text: async () => '', json: async () => { throw new Error('not found'); } };
      return { ok: true, text: async () => text, json: async () => JSON.parse(text) };
    },
    crypto: require('crypto').webcrypto, invoke: sandboxInvoke, open: null, document: { createElement: () => ({ getContext: () => null }) },
  });
  vm.runInContext(source('tauri-bridge.js').replace(/^import .*$/gm, '').replace('export const', 'const'), context, { filename: 'tauri-bridge.js' });
  for (const name of SCRIPTS) vm.runInContext(source(name), context, { filename: name });
  const WD = window.WD;
  WD.load();
  await WD.flush();
  const st = WD.status();
  if (st.state !== 'ready') throw new Error(st.message || 'Dayplait could not read its data file.');
  return { WD, window, d: WD.load(), text, rev: String(parsed.rev || parsed.savedAt || ''), info };
}

module.exports = { spawnIo, openStore, KEY };

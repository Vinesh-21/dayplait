// Loads the app's scripts into a sandbox with a fake browser and an in-memory data folder.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const source = (name) => fs.readFileSync(path.join(root, name), 'utf8');

function storage(initial) {
  const data = Object.assign(Object.create(null), initial);
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } };
}
const ident = (text) => { const d = JSON.parse(text); return String(d.rev || d.savedAt || ''); };

/** A stand-in for the Rust commands, with the same rules. */
function backend({ file = null, readError = null } = {}) {
  const disk = { file, readError, backups: {}, images: {}, writes: 0, failWrites: null, failBackups: null };
  disk.invoke = async (cmd, args) => {
    switch (cmd) {
      case 'storage_info': return { configured: true, available: true, dir: '/data' };
      case 'read_data': if (disk.readError) throw disk.readError; return disk.file;
      case 'write_data': {
        if (disk.failWrites) throw disk.failWrites;
        if (disk.file !== null && !args.accept.includes(ident(disk.file))) return { written: false, current: disk.file };
        disk.file = args.json; disk.writes++; return { written: true, current: null };
      }
      case 'save_backup': { if (disk.failBackups) throw disk.failBackups; const name = args.label + '.json'; disk.backups[name] = args.text; return '/data/Backups/' + name; }
      case 'save_image': disk.images[args.name] = disk.images[args.name] || args.data; return '';
      case 'read_image': { if (!(args.name in disk.images)) throw new Error('missing'); const b = Buffer.from(disk.images[args.name], 'base64'); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }
      case 'set_aside_data': disk.backups[args.label + '.json'] = disk.file; disk.file = null; return '';
      default: throw new Error('unexpected command ' + cmd);
    }
  };
  return disk;
}

/** Start a "page": desktop when a backend is given, browser otherwise. `cache` survives between pages. */
function page({ disk = null, cache = storage(), session = storage() } = {}) {
  const window = { localStorage: cache, sessionStorage: session, addEventListener() {} };
  if (disk) window.__TAURI_INTERNALS__ = {};
  const context = vm.createContext({ window, console: { warn() {}, error() {}, log() {} }, setTimeout, clearTimeout, TextEncoder, Blob, btoa, atob, Uint8Array, ArrayBuffer, crypto: require('crypto').webcrypto, invoke: disk ? disk.invoke : null, open: null });
  if (disk) vm.runInContext(source('tauri-bridge.js').replace(/^import .*$/gm, '').replace('export const', 'const'), context);
  vm.runInContext(source('store.js'), context);
  const WD = window.WD;
  return { WD, window, cache, session, settle: async () => { WD.load(); for (let i = 0; i < 6; i++) { await new Promise((r) => setTimeout(r, 1)); await WD.flush(); } } };
}

/** Plain copy of a value that came out of the sandbox. */
const plain = (v) => JSON.parse(JSON.stringify(v));
const day = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const data = (extra) => Object.assign({ v: 2, sampleRemoved: true, rev: 'r1', savedAt: 1000, dark: null, dayLogs: {}, tasks: [], plan: [], doubts: [], notes: [], boards: [], templates: [], collections: [] }, extra);
const task = (n, extra) => Object.assign({ id: 'TASK-' + n, title: 'Task ' + n, status: 'todo', logs: [], createdAt: '2026-01-01T00:00:00.000Z' }, extra);

module.exports = { page, backend, storage, plain, day, data, task, source, root };

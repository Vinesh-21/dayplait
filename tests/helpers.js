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
function backend({ file = null, readError = null, agent = null, configured = true } = {}) {
  const disk = { file, readError, backups: {}, images: {}, writes: 0, failWrites: null, failBackups: null, agent, activity: [], conflicts: 0, exports: {}, configured, log: [] };
  disk.invoke = async (cmd, args) => {
    disk.log.push(cmd);
    switch (cmd) {
      case 'storage_info': return { configured: disk.configured, available: true, dir: '/data' };
      case 'read_data': if (disk.readError) throw disk.readError; return disk.file;
      case 'write_data': {
        if (disk.failWrites) throw disk.failWrites;
        if (disk.conflicts > 0) { disk.conflicts--; const o = JSON.parse(disk.file); o.rev = 'other' + disk.writes + disk.conflicts; disk.file = JSON.stringify(o); return { written: false, current: disk.file }; }
        if (disk.file !== null && !args.accept.includes(ident(disk.file))) return { written: false, current: disk.file };
        disk.file = args.json; disk.writes++; disk.stamp = (disk.stamp || 0) + 1; return { written: true, current: null };
      }
      case 'save_backup': { if (disk.failBackups) throw disk.failBackups; const name = args.label + '.json'; disk.backups[name] = args.text; return '/data/Backups/' + name; }
      case 'save_image': disk.images[args.name] = disk.images[args.name] || args.data; return '';
      case 'read_image': { if (!(args.name in disk.images)) throw new Error('missing'); const b = Buffer.from(disk.images[args.name], 'base64'); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }
      case 'data_stamp': return disk.file === null ? null : { modified: disk.stamp || 0, size: disk.file.length };
      case 'agent_settings_read': return disk.agent;
      case 'agent_settings_write': disk.agent = args.text; return null;
      case 'agent_activity_append': disk.activity.unshift(args.line); return null;
      case 'agent_activity_list': return disk.activity.slice(0, args.limit);
      case 'list_backups': return Object.keys(disk.backups).map((name) => ({ name }));
      case 'read_backup': return disk.backups[args.name];
      case 'save_text': disk.exports[args.name] = args.text; return '/data/' + args.subdir + '/' + args.name;
      case 'set_aside_data': disk.backups[args.label + '.json'] = disk.file; disk.file = null; return '';
      default: throw new Error('unexpected command ' + cmd);
    }
  };
  return disk;
}

/** Start a "page": desktop when a backend is given, browser otherwise. `cache` survives between pages. */
function page({ disk = null, cache = storage(), session = storage(), document = undefined } = {}) {
  const window = { localStorage: cache, sessionStorage: session, addEventListener() {} };
  if (disk) window.__TAURI_INTERNALS__ = {};
  const context = vm.createContext({ window, console: { warn() {}, error() {}, log() {} }, setTimeout, clearTimeout, TextEncoder, Blob, btoa, atob, Uint8Array, ArrayBuffer, crypto: require('crypto').webcrypto, invoke: disk ? disk.invoke : null, open: null, document });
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

/** agent-access.json text for a test: key "k1" unless given. */
function agentSettings(extra = {}, key = 'k1') {
  const salt = 'ab12cd34';
  const keyHash = require('crypto').createHash('sha256').update(salt + key).digest('hex');
  return JSON.stringify(Object.assign({ v: 1, enabled: true, level: 'write', pages: { today: true, tasks: true, doubts: true, notes: true, canvas: true, review: true }, keySalt: salt, keyHash, keyMadeAt: '2026-12-10T10:00:00Z' }, extra));
}

/** A host context over the stand-in backend, with a clock you can move. */
function agentCtx(opts = {}) {
  const disk = backend({ file: JSON.stringify(data(opts.data)), agent: opts.agent === undefined ? agentSettings(opts.settings) : opts.agent });
  const clock = { t: new Date('2026-12-10T10:00:00').getTime() };
  if (!require('../agent/registry').all().length) require('../agent/abilities');
  const ctx = require('../agent/run').makeContext({ invoke: disk.invoke, key: opts.key === undefined ? 'k1' : opts.key, now: () => new Date(clock.t) });
  return { disk, ctx, clock };
}
/** Data as it was before the collection split (spec 006): notes-only, boards-only, mixed, empty and the agent collection. */
function splitData(extra) { return Object.assign(data(JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'fixtures', 'pre-split-data.json'), 'utf8'))), extra); }
/** Data with urgent plan items made before they also became tasks. */
function urgentData(extra) { return Object.assign(data(JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'fixtures', 'urgent-plan.json'), 'utf8'))), extra); }
module.exports.splitData = splitData;
module.exports.urgentData = urgentData;
module.exports.agentSettings = agentSettings;
module.exports.agentCtx = agentCtx;
/** Twelve tasks with ratings in every state (spec 007): one per group, half rated, invalid values, finished and reopened ones. */
function ratedData(extra) { return Object.assign(data(JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'fixtures', 'rated-tasks.json'), 'utf8'))), extra); }
module.exports.ratedData = ratedData;

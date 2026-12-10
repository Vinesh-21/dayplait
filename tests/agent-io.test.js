// The real program in `--io` mode, and the packed host on top of it, against a throwaway data folder.
// Needs the desktop program built first: `cargo build --manifest-path src-tauri/Cargo.toml` (CI builds it).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, spawn } = require('child_process');
const { spawnIo } = require('../agent/host');
const { agentSettings, data } = require('./helpers');

const root = path.join(__dirname, '..');
const exeName = process.platform === 'win32' ? 'dayplait.exe' : 'dayplait';
/* the newest build wins: an older release build has no --io mode and made this test hang */
const built = ['release', 'debug'].map((m) => path.join(root, 'src-tauri', 'target', m, exeName)).filter((p) => fs.existsSync(p)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
const app = process.env.DAYPLAIT_APP || built[0];
const missing = !app && !process.env.CI ? 'the desktop program is not built here' : false;
if (!app && process.env.CI) throw new Error('The desktop program was not built, so the --io check cannot run.');

const throwaway = () => fs.mkdtempSync(path.join(os.tmpdir(), 'dayplait-io-'));
const newest = () => { spawnSync(process.execPath, [path.join(root, 'scripts', 'build-agent.mjs')], { stdio: 'ignore' }); return path.join(root, 'dist-agent', 'dayplait-agent.mjs'); };

test('--io answers ping, reads and writes the data file, and refuses what only the app may do', { skip: missing }, async () => {
  const dir = throwaway();
  const io = spawnIo({ app, dataDir: dir });
  try {
    assert.equal(await io.invoke('ping'), 'pong');
    assert.equal(await io.invoke('read_data'), null);
    const first = await io.invoke('write_data', { json: JSON.stringify(data({ rev: 'a' })), accept: [], day: '2026-12-10' });
    assert.equal(first.written, true);
    assert.equal(JSON.parse(await io.invoke('read_data')).rev, 'a');
    const stale = await io.invoke('write_data', { json: JSON.stringify(data({ rev: 'b' })), accept: ['not-a'], day: '2026-12-10' });
    assert.equal(stale.written, false);
    await assert.rejects(io.invoke('agent_settings_write', { text: '{}' }), /cannot do agent_settings_write/);
    await assert.rejects(io.invoke('open_link', { url: 'https://example.com' }), /cannot do/);
    await io.invoke('agent_activity_append', { line: JSON.stringify({ at: 'x', ability: 'a' }) });
    assert.equal((await io.invoke('agent_activity_list', { limit: 5 })).length, 1);
  } finally { io.close(); }
});

test('the packed host runs with no node_modules and lists its abilities', { skip: missing }, async () => {
  const dir = throwaway(), lone = throwaway();
  fs.writeFileSync(path.join(dir, 'dayplait-data.json'), JSON.stringify(data({ rev: 'a' })));
  fs.writeFileSync(path.join(dir, 'agent-access.json'), agentSettings());
  const copy = path.join(lone, 'dayplait-agent.mjs');
  fs.copyFileSync(newest(), copy);
  const env = { PATH: process.env.PATH, DAYPLAIT_APP: app, DAYPLAIT_DATA_DIR: dir, DAYPLAIT_KEY: 'k1', NODE_TEST_CONTEXT: '1' };
  const r = spawnSync(process.execPath, [copy, '--list'], { env, cwd: lone, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).map((a) => a.name).slice(0, 2), ['list_abilities', 'get_status']);
  const wrong = spawnSync(process.execPath, [copy, 'get_status'], { env: { ...env, DAYPLAIT_KEY: 'nope' }, cwd: lone, encoding: 'utf8' });
  assert.equal(wrong.status, 2);
  assert.match(JSON.parse(wrong.stdout).refused, /key/);
});

test('the packed host speaks the protocol over real pipes', { skip: missing }, async () => {
  const dir = throwaway();
  fs.writeFileSync(path.join(dir, 'dayplait-data.json'), JSON.stringify(data({ rev: 'a' })));
  fs.writeFileSync(path.join(dir, 'agent-access.json'), agentSettings());
  const child = spawn(process.execPath, [newest(), '--mcp'], { env: { PATH: process.env.PATH, DAYPLAIT_APP: app, DAYPLAIT_DATA_DIR: dir, DAYPLAIT_KEY: 'k1', NODE_TEST_CONTEXT: '1' }, stdio: ['pipe', 'pipe', 'inherit'] });
  let out = ''; child.stdout.setEncoding('utf8'); child.stdout.on('data', (c) => { out += c; });
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }) + '\n');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_status', arguments: {} } }) + '\n');
  child.stdin.end();
  await new Promise((r) => child.on('exit', r));
  const lines = out.trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(lines.length, 2);
  assert.equal(lines[0].result.serverInfo.name, 'dayplait');
  assert.equal(JSON.parse(lines[1].result.content[0].text).data.level, 'write');
});

test('tests refuse to run the host against the real data folder', () => {
  assert.throws(() => spawnIo({ app: process.execPath, env: { NODE_TEST_CONTEXT: '1' } }), /throwaway/);
  assert.throws(() => spawnIo({ env: {} }), /DAYPLAIT_APP/);
});

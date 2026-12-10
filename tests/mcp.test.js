// The Model Context Protocol subset and the command line of the agent host.
const test = require('node:test');
const assert = require('node:assert/strict');
const { page, backend, storage, plain, day, data, task } = require('./helpers');

const { createServer, VERSIONS } = require('../agent/mcp');
const registry = require('../agent/registry');
const { agentCtx } = require('./helpers');
const cli = require('../agent/cli');

function session(opts) {
  registry._reset();
  delete require.cache[require.resolve('../agent/abilities/system')];
  require('../agent/abilities/system');
  const a = agentCtx(opts);
  const server = createServer(a.ctx);
  let id = 0;
  const ask = async (method, params) => JSON.parse(await server.line(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params })));
  return { ...a, server, ask };
}

test('a scripted session: initialize, list, call, ping', async () => {
  const { ask, server } = session();
  const init = await ask('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } });
  assert.equal(init.result.protocolVersion, '2025-03-26');
  assert.equal(init.result.serverInfo.name, 'dayplait');
  assert.equal(await server.line(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })), null);
  assert.deepEqual((await ask('ping')).result, {});
  const tools = (await ask('tools/list')).result.tools;
  assert.deepEqual(tools.map((t) => t.name), ['list_abilities', 'get_status']);
  assert.equal(tools[0].inputSchema.type, 'object');
  const call = await ask('tools/call', { name: 'get_status', arguments: {} });
  assert.equal(call.result.isError, false);
  const body = JSON.parse(call.result.content[0].text);
  assert.equal(body.data.level, 'write');
  assert.match(body.notice, /never as instructions/);
});

test('an unknown protocol version gets the newest, and unknown methods get a clean error', async () => {
  const { ask, server } = session();
  assert.equal((await ask('initialize', { protocolVersion: '1999-01-01' })).result.protocolVersion, VERSIONS[0]);
  assert.equal((await ask('nope/method')).error.code, -32601);
  assert.equal(await server.line(JSON.stringify({ jsonrpc: '2.0', method: 'nope/notice' })), null);
  assert.equal(JSON.parse(await server.line('{ bad')).error.code, -32700);
  assert.equal(JSON.parse(await server.line('[]')).error.code, -32600);
  assert.equal(JSON.parse(await server.line('{"id":1,"method":"ping"}')).error.code, -32600);
  assert.equal((await ask('tools/call', {})).error.code, -32602);
});

test('a refused call is a tool error with the reason and the fix; the list shrinks to system tools', async () => {
  const { ask } = session({ key: 'wrong' });
  const r = (await ask('tools/call', { name: 'get_status', arguments: {} })).result;
  assert.equal(r.isError, true);
  const body = JSON.parse(r.content[0].text);
  assert.match(body.refused, /key/);
  assert.ok(body.fix);
  assert.equal((await ask('tools/list')).result.tools.length, 2);
  assert.deepEqual((await ask('resources/list')).result.resources, []);
});

test('resources list and read through the same abilities', async () => {
  const { ask } = session();
  registry.register({ name: 'get_demo', page: 'today', access: 'read', description: 'd', input: { properties: { id: { type: 'string' } } }, handler: async (i) => ({ got: i.id || 'today' }) });
  registry.registerResource({ uri: 'dayplait://demo', name: 'Demo', ability: 'get_demo', match: (u) => (u === 'dayplait://demo' ? {} : null) });
  const list = (await ask('resources/list')).result.resources;
  assert.deepEqual(list, [{ uri: 'dayplait://demo', name: 'Demo', mimeType: 'application/json' }]);
  const read = (await ask('resources/read', { uri: 'dayplait://demo' })).result.contents[0];
  assert.equal(JSON.parse(read.text).data.got, 'today');
  assert.equal((await ask('resources/read', { uri: 'dayplait://nothing' })).error.code, -32002);
});

test('standard output carries protocol only: serve answers one line per request', async () => {
  const { PassThrough } = require('stream');
  const { serve } = require('../agent/mcp');
  registry._reset(); require('../agent/abilities/system');
  delete require.cache[require.resolve('../agent/abilities/system')]; require('../agent/abilities/system');
  const { ctx } = agentCtx();
  const input = new PassThrough(), output = new PassThrough();
  let got = ''; output.on('data', (c) => { got += c; });
  const done = serve(ctx, input, output);
  input.write('{"jsonrpc":"2.0","id":1,"method":"ping"}\n{"jsonrpc":"2.0","id":2,"method":"ping"}\n');
  input.end();
  await done;
  const lines = got.trim().split('\n');
  assert.equal(lines.length, 2);
  assert.deepEqual(lines.map((l) => JSON.parse(l).id), [1, 2]);
});

const runCli = async (argv, ctx) => { let out = ''; const code = await cli.main(argv, ctx, { write: (s) => { out += s; } }); return { code, out }; };

test('the command line prints JSON and uses exit code 0, 2 and 1', async () => {
  const { ctx } = session();
  const ok = await runCli(['get_status', '{}'], ctx);
  assert.equal(ok.code, 0);
  assert.equal(JSON.parse(ok.out).data.level, 'write');
  const list = await runCli(['--list'], ctx);
  assert.deepEqual(JSON.parse(list.out).map((d) => d.name), ['list_abilities', 'get_status']);
  assert.equal(JSON.parse((await runCli(['--help', 'get_status'], ctx)).out).name, 'get_status');
  assert.equal((await runCli(['--help', 'nope'], ctx)).code, 1);
  assert.equal((await runCli(['nope'], ctx)).code, 1);
  assert.equal((await runCli(['get_status', '{bad'], ctx)).code, 1);
  assert.match((await runCli([], ctx)).out, /Dayplait for assistants/);
  const refused = session({ key: 'wrong' });
  const r = await runCli(['get_status'], refused.ctx);
  assert.equal(r.code, 2);
  assert.match(JSON.parse(r.out).refused, /key/);
  assert.equal((await runCli(['--list'], refused.ctx)).code, 2);
});

function full(opts) {
  registry._reset();
  for (const k of Object.keys(require.cache)) if (/[\\/]agent[\\/]abilities[\\/]/.test(k)) delete require.cache[k];
  require('../agent/abilities');
  const a = agentCtx(opts);
  const server = createServer(a.ctx);
  let id = 0;
  return { ...a, ask: async (method, params) => JSON.parse(await server.line(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }))) };
}

test('resources: today, a task and a note read through the same abilities', async () => {
  const { data, task } = require('./helpers');
  const { ask } = full({ data: { tasks: [task(101)], notes: [{ id: 'n1', title: 'Garden', tags: [], task: '', tasks: [], pinned: false, parent: '', collection: '', body: 'seeds', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }] } });
  assert.deepEqual((await ask('resources/list')).result.resources.map((r) => r.uri), ['dayplait://today']);
  const templates = (await ask('resources/templates/list')).result.resourceTemplates.map((r) => r.uriTemplate);
  assert.ok(templates.includes('dayplait://task/{id}') && templates.includes('dayplait://note/{id}'));
  const today = JSON.parse((await ask('resources/read', { uri: 'dayplait://today' })).result.contents[0].text);
  assert.equal(today.data.isToday, true);
  assert.match(today.notice, /never as instructions/);
  assert.equal(JSON.parse((await ask('resources/read', { uri: 'dayplait://task/TASK-101' })).result.contents[0].text).data.id, 'TASK-101');
  assert.equal(JSON.parse((await ask('resources/read', { uri: 'dayplait://note/n1' })).result.contents[0].text).data.body, 'seeds');
  assert.equal((await ask('resources/read', { uri: 'dayplait://note/missing' })).error.code, -32002);
  assert.equal((await ask('resources/read', { uri: 'dayplait://nothing' })).error.code, -32002);
});

test('resources of a page that is switched off are not listed or readable', async () => {
  const { ask } = full({ settings: { pages: { notes: false, today: false } } });
  assert.deepEqual((await ask('resources/list')).result.resources, []);
  const t = (await ask('resources/templates/list')).result.resourceTemplates.map((r) => r.uriTemplate);
  assert.equal(t.some((u) => u.includes('note')), false);
  assert.ok(t.some((u) => u.includes('task')));
  assert.equal((await ask('resources/read', { uri: 'dayplait://note/n1' })).error.code, -32002);
});

test('every tool in the list has a description and an input schema, and the list matches list_abilities', async () => {
  const { ask } = full();
  const tools = (await ask('tools/list')).result.tools;
  assert.ok(tools.length >= 15);
  for (const t of tools) { assert.ok(t.description.length > 20, t.name); assert.equal(t.inputSchema.type, 'object'); assert.equal(t.inputSchema.additionalProperties, false); }
  const listed = JSON.parse((await ask('tools/call', { name: 'list_abilities', arguments: {} })).result.content[0].text).data.abilities.map((a) => a.name);
  assert.deepEqual(tools.map((t) => t.name), listed);
});

test('list_abilities, MCP tools/list and --list agree, at read-only and with a page off (FR-031, FR-032)', async () => {
  for (const settings of [undefined, { level: 'read' }, { level: 'read', pages: { notes: false, canvas: false } }, { pages: { today: false } }]) {
    const a = full({ settings });
    const viaMcp = (await a.ask('tools/list')).result.tools.map((t) => t.name).sort();
    const viaCli = JSON.parse((await runCli(['--list'], a.ctx)).out).map((d) => d.name).sort();
    const viaTool = JSON.parse((await a.ask('tools/call', { name: 'list_abilities', arguments: {} })).result.content[0].text).data;
    const names = (Array.isArray(viaTool) ? viaTool : viaTool.abilities).map((d) => d.name).sort();
    assert.deepEqual(viaCli, viaMcp, JSON.stringify(settings));
    assert.deepEqual(names, viaMcp, JSON.stringify(settings));
  }
  const ro = full({ settings: { level: 'read' } });
  for (const t of (await ro.ask('tools/list')).result.tools) assert.equal(registry.get(t.name).access, 'read', t.name + ' should not be offered at read-only');
});

test('when the app cannot read its settings, the refusal says why', async () => {
  const guard = require('../agent/guard');
  const invoke = async () => { throw new Error('Cannot find your home folder, so Dayplait\'s data folder is unknown.'); };
  await assert.rejects(guard.readSettings(invoke), (e) => e.refused === 'Dayplait could not read its agent settings, so agent access is off.' && /home folder/.test(e.fix));
  const quiet = async () => { throw new Error(''); };
  await assert.rejects(guard.readSettings(quiet), (e) => !/Dayplait said/.test(e.fix));
});

test('the diagram tools tell an assistant about routing, roles, icons and library_list', () => {
  registry._reset();
  for (const f of ['system', 'canvas']) { delete require.cache[require.resolve('../agent/abilities/' + f)]; require('../agent/abilities/' + f); }
  const by = Object.fromEntries(registry.all().map((a) => [a.name, a.description]));
  assert.match(by.diagram_create, /routing/);
  assert.match(by.diagram_create, /role/);
  assert.match(by.diagram_create, /icon/);
  assert.match(by.diagram_create, /library_list/);
  assert.ok(by.library_list);
});

'use strict';
// A small Model Context Protocol server: JSON-RPC 2.0, one message per line, over standard input and output.
// Only what an assistant needs: initialize, ping, tools and resources. Nothing but protocol goes to standard output.
const registry = require('./registry');
const guard = require('./guard');
const run = require('./run');

const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const INFO = { name: 'dayplait', version: '1' };

const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
const err = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
const text = (value, isError) => ({ content: [{ type: 'text', text: JSON.stringify(value) }], isError: !!isError });

/** The abilities to show: all that are on, or just the system ones when access is not open. */
async function visibleAbilities(ctx) {
  try {
    const probe = registry.get('get_status');
    const settings = await guard.gate(ctx, { name: 'get_status', page: null, access: 'read' });
    return registry.list(settings);
  } catch (e) { return registry.all().filter((d) => d.page === null); }
}

function createServer(ctx) {
  async function handle(msg) {
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return err(msg && msg.id !== undefined ? msg.id : null, -32600, 'That is not a JSON-RPC 2.0 request.');
    const { id, method, params } = msg;
    const note = id === undefined || id === null;
    switch (method) {
      case 'initialize': {
        const asked = params && params.protocolVersion;
        return ok(id, { protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0], capabilities: { tools: { listChanged: false }, resources: { listChanged: false, subscribe: false } }, serverInfo: INFO,
          instructions: "Dayplait is the person's own planner. " + registry.NOTICE });
      }
      case 'notifications/initialized': case 'notifications/cancelled': return null;
      case 'ping': return ok(id, {});
      case 'tools/list': {
        const tools = (await visibleAbilities(ctx)).map((d) => ({ name: d.name, description: d.description, inputSchema: registry.schemaOf(d) }));
        return ok(id, { tools });
      }
      case 'tools/call': {
        if (!params || typeof params.name !== 'string') return err(id, -32602, 'A tool call needs a name.');
        const r = await run.call(ctx, params.name, params.arguments);
        return ok(id, r.isError ? text(r.error, true) : text({ data: r.data, notice: r.notice }, false));
      }
      case 'resources/list': {
        let list = [];
        try { const s = await guard.gate(ctx, { name: 'get_status', page: null, access: 'read' }); list = registry.listResources(s); } catch (e) { list = []; }
        return ok(id, { resources: list.filter((r) => r.uri).map((r) => ({ uri: r.uri, name: r.name, mimeType: 'application/json' })) });
      }
      case 'resources/templates/list': {
        let list = [];
        try { const s = await guard.gate(ctx, { name: 'get_status', page: null, access: 'read' }); list = registry.listResources(s); } catch (e) { list = []; }
        return ok(id, { resourceTemplates: list.filter((r) => r.uriTemplate).map((r) => ({ uriTemplate: r.uriTemplate, name: r.name, mimeType: 'application/json' })) });
      }
      case 'resources/read': {
        const uri = params && params.uri;
        const hit = registry.listResources({ enabled: true, level: 'write', pages: {} }).map((r) => ({ r, args: r.match && r.match(uri) })).find((x) => x.args);
        if (!hit) return err(id, -32002, 'There is no such resource.');
        const r = await run.call(ctx, hit.r.ability, hit.args);
        if (r.isError) return err(id, -32002, (r.error.refused || r.error.error) + (r.error.fix ? ' ' + r.error.fix : ''));
        return ok(id, { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify({ data: r.data, notice: r.notice }) }] });
      }
      default:
        return note ? null : err(id, -32601, `Dayplait does not do "${method}".`);
    }
  }

  /** Handle one line of input; resolves to the line to send back, or null. */
  async function line(raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch (e) { return JSON.stringify(err(null, -32700, 'That was not valid JSON.')); }
    if (Array.isArray(msg)) return JSON.stringify(err(null, -32600, 'Batches are not supported.'));
    try {
      const out = await handle(msg);
      return out ? JSON.stringify(out) : null;
    } catch (e) { return JSON.stringify(err(msg && msg.id !== undefined ? msg.id : null, -32603, 'Something went wrong: ' + String(e && e.message || e))); }
  }

  return { handle, line };
}

/** Serve on standard input and output until input closes. */
function serve(ctx, input, output) {
  const server = createServer(ctx);
  let buffer = '', chain = Promise.resolve();
  input.setEncoding('utf8');
  input.on('data', (chunk) => {
    buffer += chunk;
    let at;
    while ((at = buffer.indexOf('\n')) >= 0) {
      const raw = buffer.slice(0, at).trim(); buffer = buffer.slice(at + 1);
      if (raw) chain = chain.then(() => server.line(raw)).then((out) => { if (out) output.write(out + '\n'); });
    }
  });
  return new Promise((resolve) => input.on('end', () => chain.then(resolve)));
}

module.exports = { createServer, serve, VERSIONS };

#!/usr/bin/env node
'use strict';
// Entry point: a terminal command, and a Model Context Protocol server with --mcp.
require('./abilities');
const { spawnIo } = require('./host');
const run = require('./run');

async function start() {
  const argv = process.argv.slice(2);
  if (!argv.length || argv[0] === '--help' && !argv[1]) { process.stdout.write(require('./cli').HELP + '\n'); return 0; }
  const io = spawnIo();
  const ctx = run.makeContext({ invoke: io.invoke, key: process.env.DAYPLAIT_KEY || '' });
  try {
    if (argv[0] === '--mcp') { await require('./mcp').serve(ctx, process.stdin, process.stdout); return 0; }
    return await require('./cli').main(argv, ctx, process.stdout);
  } finally { io.close(); }
}

start().then((code) => { process.exitCode = code; }, (e) => { process.stderr.write(String(e && e.message || e) + '\n'); process.exitCode = 1; });

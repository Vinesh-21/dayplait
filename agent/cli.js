'use strict';
// The same abilities from a terminal: dayplait-agent <ability> '<json>'. JSON on standard output.
// Exit code: 0 done, 2 refused (access off, wrong key, read-only, page off), 1 anything else.
const registry = require('./registry');
const guard = require('./guard');
const run = require('./run');

const HELP = `Dayplait for assistants

  dayplait-agent <ability> '<json inputs>'   run an ability
  dayplait-agent --list                       list the abilities that are on
  dayplait-agent --help <ability>             show one ability's inputs
  dayplait-agent --mcp                        serve the Model Context Protocol on standard input and output

Set DAYPLAIT_KEY to the access key from Dayplait, Settings, Agent access.
Set DAYPLAIT_APP to the Dayplait program (the setup text in Settings shows it).`;

async function main(argv, ctx, out) {
  const write = (v) => out.write(JSON.stringify(v, null, 2) + '\n');
  const [a, b] = argv;
  if (!a || a === '--help' && !b) { out.write(HELP + '\n'); return 0; }
  if (a === '--list') {
    try {
      const s = await guard.gate(ctx, { name: 'get_status', page: 'today', access: 'read' });
      write(registry.list(s).map((d) => ({ name: d.name, page: d.page, access: d.access, description: d.description })));
      return 0;
    } catch (e) {
      if (e instanceof guard.Refusal) { write({ refused: e.refused, fix: e.fix }); return 2; }
      write({ error: String(e.message || e) }); return 1;
    }
  }
  if (a === '--help') {
    const def = registry.get(b);
    if (!def) { write({ error: `There is no ability called "${b}".` }); return 1; }
    write(registry.summary(def)); return 0;
  }
  let input = {};
  if (b !== undefined) { try { input = JSON.parse(b); } catch (e) { write({ error: 'The inputs must be JSON, for example \'{"id":"TASK-101"}\'.' }); return 1; } }
  const r = await run.call(ctx, a, input);
  if (r.isError) { write(r.error); return r.refused ? 2 : 1; }
  write({ data: r.data, notice: r.notice });
  return 0;
}

module.exports = { main, HELP };

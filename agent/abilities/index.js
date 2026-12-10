'use strict';
// Every ability file is loaded here, so the registry is complete wherever it is used.
const registry = require('../registry');
require('./system');
require('./today');
require('./tasks');
require('./doubts');
require('./notes');
require('./review');
require('./canvas');

/* what an assistant can attach without a call */
registry.registerResource({ uri: 'dayplait://today', name: "Today's plan", ability: 'get_today', match: (u) => (u === 'dayplait://today' ? {} : null) });
const tpl = (prefix, name, ability) => registry.registerResource({
  uriTemplate: `dayplait://${prefix}/{id}`, name, ability,
  match: (u) => { const m = new RegExp(`^dayplait://${prefix}/([A-Za-z0-9_-]{1,80})$`).exec(u || ''); return m ? { id: m[1] } : null; },
});
tpl('task', 'A task', 'task_get');
tpl('note', 'A note', 'note_get');
tpl('board', 'A board', 'board_get');

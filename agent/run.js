'use strict';
// Runs one ability: check the input, pass the gate, run the handler, wrap the result.
const registry = require('./registry');
const guard = require('./guard');
const { openStore } = require('./host');

/** ctx: { invoke, key, now?, root?, source? } */
function makeContext(ctx) {
  const c = Object.assign({}, ctx);
  c.openStore = () => openStore(c.invoke, { root: c.root, source: c.source });
  return c;
}

async function call(ctx, name, input) {
  const def = registry.get(name);
  if (!def) return { isError: true, error: { error: `There is no ability called "${name}". Use list_abilities to see what is on.` } };
  const bad = registry.check(input === undefined ? {} : input, { type: 'object', properties: def.input.properties, required: def.input.required });
  if (bad) return { isError: true, error: { error: bad } };
  try {
    const settings = await guard.gate(ctx, def);
    const api = {
      settings,
      /** Read: fn(d, WD, store) -> value, on a fresh copy of the data. */
      read: async (fn) => { const st = await ctx.openStore(); return fn(st.d, st.WD, st); },
      /** Change: fn(d, WD) -> { result, summary, ids } or null. One save, or none. */
      write: (fn) => guard.withWrite(ctx, def, settings, fn),
      invoke: ctx.invoke,
    };
    const data = await def.handler(input || {}, api);
    return { isError: false, data, notice: registry.NOTICE };
  } catch (e) {
    if (e instanceof guard.Refusal) return { isError: true, refused: true, error: { refused: e.refused, fix: e.fix } };
    if (e && e.faults) return { isError: true, error: { error: String(e.message), faults: e.faults } };
    return { isError: true, error: { error: String(e && e.message || e) } };
  }
}

module.exports = { call, makeContext };

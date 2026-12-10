'use strict';
// The gate and the write path. Everything an assistant does goes through here (FR-007, FR-013, FR-014, FR-015).
const crypto = require('crypto');

const BURST_MS = 30 * 60 * 1000;
const TRIES = 3;

/** A refusal: nothing was changed, and the person can do something about it. */
class Refusal extends Error {
  constructor(refused, fix) { super(refused); this.name = 'Refusal'; this.refused = refused; this.fix = fix; }
}

const hashKey = (salt, key) => crypto.createHash('sha256').update(String(salt) + String(key)).digest('hex');
const hex = /^[0-9a-f]+$/;

function sameHash(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || !hex.test(a) || !hex.test(b)) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

/** What agent-access.json says, read fresh each time. Anything wrong means access is off. */
async function readSettings(invoke) {
  let text;
  try { text = await invoke('agent_settings_read'); } catch (e) { throw new Refusal('Dayplait could not read its agent settings, so agent access is off.', 'Open Dayplait, go to Settings and check Agent access.' + (e && e.message ? ' Dayplait said: ' + String(e.message).slice(0, 200) : '')); }
  if (text === null || text === undefined) throw new Refusal('Agent access is off.', 'Turn it on in Dayplait, Settings.');
  let s;
  try { s = JSON.parse(text); } catch (e) { s = null; }
  if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Refusal('Dayplait could not read its agent settings, so agent access is off.', 'Open Dayplait, go to Settings and check Agent access.');
  return { enabled: s.enabled === true, level: s.level === 'write' ? 'write' : 'read', pages: s.pages && typeof s.pages === 'object' ? s.pages : {}, keySalt: s.keySalt || '', keyHash: s.keyHash || '' };
}

/** Is this caller allowed to run this ability now? Returns the settings, or throws a Refusal. */
async function gate(ctx, def) {
  const s = await readSettings(ctx.invoke);
  if (!s.enabled) throw new Refusal('Agent access is off.', 'Turn it on in Dayplait, Settings.');
  if (!s.keyHash) throw new Refusal('No access key has been made yet.', 'Make one in Dayplait, Settings, Agent access.');
  if (!ctx.key) throw new Refusal('No access key was given.', 'Set the DAYPLAIT_KEY setting to the key shown in Dayplait, Settings.');
  if (!sameHash(hashKey(s.keySalt, ctx.key), s.keyHash)) throw new Refusal('The access key is not the current one.', 'Copy the current key from Dayplait, Settings, Agent access. A new key stops the old one working.');
  if (def.page !== null) {
    if (s.pages[def.page] === false) throw new Refusal(`The ${def.page} page is switched off for agents.`, 'Switch it on in Dayplait, Settings, Agent access.');
    if (def.access === 'write' && s.level !== 'write') throw new Refusal('Dayplait is set to read only for agents.', 'Choose "Read and change" in Dayplait, Settings, Agent access.');
  }
  return s;
}

const pad = (n) => String(n).padStart(2, '0');
const stampOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const newRev = () => 'r' + Date.now().toString(36) + crypto.randomBytes(5).toString('hex');
const short = (v, n) => String(v === undefined || v === null ? '' : v).replace(/\s+/g, ' ').slice(0, n);

async function lastActivity(invoke) {
  try {
    const lines = await invoke('agent_activity_list', { limit: 1 });
    return lines && lines[0] ? JSON.parse(lines[0]) : null;
  } catch (e) { return null; }
}

/**
 * Change the data: load, let `fn` change it, check it, save it with the app's compare-and-swap.
 * If the file changed meanwhile, start again from what is there now (up to 3 times).
 * One file write per call, so a change is whole or absent. `fn(d, WD, store)` returns { result, summary, ids } or null for "nothing changed".
 */
async function withWrite(ctx, def, settings, fn) {
  const clock = ctx.now || (() => new Date());
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    const st = await ctx.openStore();
    const { WD, d, text, rev } = st;
    const out = await fn(d, WD, st);
    if (!out) return { result: null, changed: false };
    const next = WD.migrate(JSON.parse(JSON.stringify(d)));
    next.rev = newRev(); next.savedAt = Date.now();
    if (!WD.isBackup(next)) throw new Error('The change would leave Dayplait data in a shape it cannot use, so nothing was changed.');
    const last = await lastActivity(ctx.invoke);
    const now = clock();
    const fresh = !last || !(now.getTime() - Date.parse(last.at) <= BURST_MS);
    let burst = fresh ? now.toISOString() : String(last.burst || last.at);
    if (fresh) await ctx.invoke('save_backup', { label: 'agent-' + stampOf(now), text });
    const r = await ctx.invoke('write_data', { json: JSON.stringify(next), accept: [rev], day: dayOf(now) });
    if (!r || !r.written) continue;
    const line = { at: now.toISOString(), ability: def.name, page: def.page, summary: short(out.summary || def.name, 200), ids: (out.ids || []).slice(0, 20).map((x) => short(x, 60)), level: settings.level, burst };
    try { await ctx.invoke('agent_activity_append', { line: JSON.stringify(line) }); } catch (e) { /* the change is saved; the record is a convenience */ }
    return { result: out.result, changed: true };
  }
  throw new Error('Dayplait\'s data kept changing while this was being saved, so nothing was changed. Try again in a moment.');
}

module.exports = { Refusal, hashKey, readSettings, gate, withWrite, newRev, BURST_MS, TRIES };

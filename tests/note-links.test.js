// Which addresses a link in a note may open (specs/001-wysiwyg-note-editor/contracts/open-link.md).
// The desktop app checks the same table (src-tauri/src/lib.rs), so the two rules cannot drift apart.
const test = require('node:test');
const assert = require('node:assert/strict');
const cases = require('./fixtures/links.json');

let links;
test.before(async () => { links = await import('../note-editor/links.mjs'); });
const address = (c) => (c.pad ? c.url + 'a'.repeat(c.pad - c.url.length) : c.url);

test('every address in the shared table is allowed or refused as listed', () => {
  assert.ok(cases.length > 60);
  for (const c of cases) assert.equal(links.allowed(address(c)), c.opens, JSON.stringify(c));
});

test('anything that is not text is refused', () => {
  for (const value of [null, undefined, 5, {}, ['https://example.com']]) assert.equal(links.allowed(value), false, String(value));
});

test('a host with non-English characters is shown encoded; other addresses as written', () => {
  assert.equal(links.shown('https://bücher.example/ä?q=1'), 'https://xn--bcher-kva.example/ä?q=1');
  assert.equal(links.shown('http://аррӏе.com'), 'http://xn--80ak6aa92e.com');
  assert.equal(links.shown('https://Example.com/Path'), 'https://Example.com/Path');
  assert.equal(links.shown('mailto:a@example.com'), 'mailto:a@example.com');
  assert.equal(links.shown('file:///x'), 'file:///x');
});

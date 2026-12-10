// Mermaid flowchart text becomes a description, or is refused with the line and column.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const mermaid = require('../agent/mermaid');
const read = (n) => fs.readFileSync(path.join(__dirname, 'fixtures', 'mermaid', n), 'utf8');
const bad = (text) => { try { mermaid.parse(text); } catch (e) { assert.ok(e instanceof mermaid.MermaidError); return e.faults; } assert.fail('should have been refused'); };

test('a flowchart with every supported shape, arrow, label and a subgraph', () => {
  const d = mermaid.parse(read('checkout.mmd'));
  assert.equal(d.direction, 'right');
  const kind = Object.fromEntries(d.parts.map((p) => [p.key, p.kind]));
  assert.deepEqual(kind, { cart: 'step', login: 'decision', pay: 'step', signin: 'start', db: 'store', done: 'start' });
  assert.equal(d.parts.find((p) => p.key === 'pay').label, 'Payment API');
  assert.deepEqual(d.parts.filter((p) => p.group).map((p) => p.key).sort(), ['db', 'pay']);
  assert.deepEqual(d.groups, [{ key: 'backend', label: 'Backend' }]);
  const c = (a, b) => d.connections.find((x) => x.from === a && x.to === b);
  assert.equal(c('login', 'pay').label, 'yes');
  assert.equal(c('login', 'signin').label, 'no');
  assert.equal(c('pay', 'db').style, 'dashed');
  assert.ok(c('pay', 'done'));
});

test('graph TD, chains, semicolons, and back links', () => {
  const d = mermaid.parse(read('pipeline.mmd'));
  assert.equal(d.direction, 'down');
  assert.equal(d.parts.length, 5);
  assert.equal(d.connections.length, 5);
  assert.deepEqual(d.connections.find((x) => x.to === 'A'), { from: 'C', to: 'A', label: 'fail' });
});

test('directions', () => {
  for (const [h, dir] of [['LR', 'right'], ['RL', 'right'], ['TD', 'down'], ['TB', 'down'], ['BT', 'down']]) assert.equal(mermaid.parse(`flowchart ${h}\nA-->B`).direction, dir);
  assert.equal(mermaid.parse('flowchart\nA-->B').direction, 'right');
});

test('quoted labels and line breaks keep their words', () => {
  const d = mermaid.parse('flowchart TD\nA["Hello, (world)"] --> B[two<br/>lines]');
  assert.equal(d.parts[0].label, 'Hello, (world)');
  assert.equal(d.parts[1].label, 'two lines');
});

test('markup in a label stays text', () => {
  const d = mermaid.parse('flowchart TD\nA["<img src=x onerror=alert(1)>"] --> B');
  assert.equal(d.parts[0].label, '<img src=x onerror=alert(1)>');
});

test('other diagram kinds and unsupported lines are refused with where they are', () => {
  assert.equal(bad('sequenceDiagram\nA->>B: hi')[0].path, 'line 1, column 1');
  assert.equal(bad('flowchart TD\nA --> B\nstyle A fill:#f00')[0].path, 'line 3, column 1');
  assert.match(bad('flowchart TD\nA --> B & C')[0].problem, /&/);
  assert.equal(bad('flowchart TD\nA --> B & C')[0].path, 'line 2, column 9');
  assert.match(bad('flowchart TD\nA[open --> B')[0].problem, /not closed/);
  assert.match(bad('flowchart TD\nA>flag] --> B')[0].problem, /not supported/);
  assert.match(bad('flowchart TD\nA --> B\nsubgraph x\nsubgraph y\nend\nend')[0].problem, /inside a subgraph/);
  assert.match(bad('flowchart XY\nA-->B')[0].problem, /direction/);
  assert.match(bad('flowchart TD\nA --x B')[0].problem, /expected a connection/);
  assert.match(bad('')[0].problem, /no diagram text/);
  assert.match(bad('flowchart TD\n')[0].problem, /no nodes/);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { source, plain, root } = require('./helpers');

const window = { React: { Component: class {} } };
vm.runInContext(source('_runtime/dc.js'), vm.createContext({ window, document: { addEventListener() {} } }));
const { parse, render, styleObject } = window.WDRuntime;
const h = (tag, props, ...children) => ({ tag, props, children });
const show = (template, values) => plain(render(parse(template), values, h, 'F'));

test('keeps attribute names as written and decodes entities', () => {
  const [n] = show('<div tabIndex="-1" title="a &amp; b" class="x">1 &lt; 2</div>', {});
  assert.deepEqual(n.props, { key: 0, tabIndex: '-1', title: 'a & b', className: 'x' });
  assert.deepEqual(n.children, ['1 < 2']);
});

test('a lone placeholder passes the value, mixed text becomes a string', () => {
  const [n] = render(parse('<button onClick="{{go}}" disabled="{{ off }}" title="Hi {{a.b}}{{missing}}">x</button>'), { go: String, off: 0, a: { b: 'there' } }, h, 'F');
  assert.equal(n.props.onClick, String);
  assert.equal(n.props.disabled, false);
  assert.equal(n.props.title, 'Hi there');
});

test('two styles placed side by side both apply', () => {
  const [n] = show('<b style="{{x}}{{y}}">.</b>', { x: 'height: 1px; color: red;', y: 'height: 2px;' });
  assert.deepEqual(n.props.style, { color: 'red', height: '2px' });
});

test('style text with quotes, brackets and custom properties', () => {
  assert.deepEqual(plain(styleObject("font-family:'A;B', serif; background: url(a;b); --my-x: 1; -webkit-mask: none")),
    { fontFamily: "'A;B', serif", background: 'url(a;b)', '--my-x': '1', WebkitMask: 'none' });
});

test('sc-for and sc-if', () => {
  const out = show('<ul>\n<sc-for list="{{rows}}" as="r">\n<sc-if value="{{r.on}}"><li>{{r.name}} {{suffix}}</li></sc-if>\n</sc-for>\n</ul>', { rows: [{ name: 'a', on: true }, { name: 'b' }], suffix: '!' });
  assert.equal(JSON.stringify(out).includes('"a !"'), true);
  assert.equal(JSON.stringify(out).includes('"b !"'), false);
});

test('reports unbalanced markup', () => {
  assert.throws(() => parse('<div><span></div>'), /does not close/);
  assert.throws(() => parse('<div>'), /not closed/);
});

test('every page template parses', () => {
  const pages = fs.readdirSync(root).filter((f) => f.endsWith('.dc.html'));
  assert.equal(pages.length, 8);
  for (const p of pages) {
    const m = /<script type="text\/x-wd-template" id="wd-template">([\s\S]*?)<\/script>/.exec(fs.readFileSync(path.join(root, p), 'utf8'));
    assert.doesNotThrow(() => parse(m[1]), p);
  }
});

test('nothing is loaded from other websites', () => {
  for (const f of fs.readdirSync(root).filter((x) => /\.(html|css)$/.test(x)).concat('fonts/ui/ui.css')) {
    assert.doesNotMatch(source(f), /(src|href)="https?:|url\(['"]?https?:/, f);
  }
});

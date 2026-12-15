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

test('every page has the same sidebar and head script', () => {
  const pages = fs.readdirSync(root).filter((f) => f.endsWith('.dc.html'));
  const part = (p, re) => { const m = re.exec(source(p)); assert.ok(m, p); return m[0]; };
  for (const re of [/<nav class="app-nav"[\s\S]*?<\/nav>/, /<script>try\{[\s\S]*?<\/script>/]) {
    const first = part(pages[0], re);
    for (const p of pages) assert.equal(part(p, re), first, p);
  }
  const nav = part(pages[0], /<nav class="app-nav"[\s\S]*?<\/nav>/);
  // collapsed, an icon is all that shows, so each control needs a tooltip and text for screen readers
  for (const control of nav.match(/<(a|button)\b[\s\S]*?<\/\1>/g)) {
    assert.match(control, /data-tip="[^"]+"/);
    assert.match(control, /class="nav-label"|aria-label="/);
  }
  assert.match(part(pages[0], /<script>try\{[\s\S]*?<\/script>/), /dayplait-nav[\s\S]*wd-nav-collapsed/);
});

/* the canvas page's own logic, run against a stand-in store */
function canvasPage(ids) {
  const d = { tasks: [], boards: ids.map((id) => ({ id, name: id, els: [], links: [] })) };
  let made = 0;
  const WD = { load: () => d, save() {}, isDark: () => false, theme: () => ({}), nav: () => [], captureVals: () => ({}), uid: (p) => p + '-new' + (++made), takeFocus: () => null, onChange() {}, pref: (k, f) => f, setPref() {} };
  const context = vm.createContext({
    WD, window: {}, setTimeout() {},
    DCLogic: class { constructor(props) { this.props = props; } setState(s) { Object.assign(this.state, s); } forceUpdate() {} }
  });
  const script = [...source('Canvas.dc.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('class Component'));
  const page = vm.runInContext(script + '\nnew Component({})', context);
  const api = () => { page.renderVals(); return page.curApi; };
  return { api, data: d, open: () => api().boards.filter((b) => b.current).map((b) => b.id).join(), all: () => d.boards.map((b) => b.id).join() };
}

test('deleting another board leaves the open board open', () => {
  const p = canvasPage(['one', 'two', 'three']);
  p.api().switchBoard('three');
  p.api().deleteBoard('two');
  assert.equal(p.all(), 'one,three');
  assert.equal(p.open(), 'three');
});

test('deleting the open board opens the first one left', () => {
  const p = canvasPage(['one', 'two', 'three']);
  p.api().switchBoard('two');
  p.api().deleteBoard('two');
  assert.equal(p.open(), 'one');
});

test('a duplicated board keeps its arrows on its own objects', () => {
  const p = canvasPage(['one']);
  const board = () => p.api().boards.length && p.data.boards;
  p.data.boards[0].els = [{ id: 'a', type: 'rect' }, { id: 'l', type: 'arrow', pts: [], b0: { id: 'a', u: 1, v: 0 }, b1: { id: 'missing' } }];
  p.api().dupBoard();
  const [box, line] = board()[1].els;
  assert.notEqual(box.id, 'a');
  assert.equal(line.b0.id, box.id);
  assert.equal(line.b1, undefined);
  assert.equal(p.data.boards[0].els[1].b0.id, 'a');
});

test('the review shows what was written in each day log', () => {
  const d = { tasks: [], doubts: [], notes: [], plan: [], dayLogs: { '2026-01-06': 'Traced the retry loop.', '2026-01-07': '   ' } };
  const WD = { load: () => d, isDark: () => false, theme: () => ({}), nav: () => [], captureVals: () => ({}), onChange() {}, todayKey: () => '2026-01-07', weekStart: () => '2026-01-05',
    weekStats: () => { const keys = ['2026-01-05', '2026-01-06', '2026-01-07']; return { keys, days: keys.map((key) => ({ key, items: [], done: 0, moved: 0 })), total: 0, done: 0, unplanned: 0, reasons: {} }; },
    fmtDay: (k) => k, dayKey: () => '2026-01-01', addDays: (k) => k,
    doneInWeek: () => ({ none: 0 }), priorityGroup: () => '', rating: () => '', PRIORITY: [] };
  const context = vm.createContext({ WD, window: {}, setTimeout() {}, DCLogic: class { constructor(props) { this.props = props; } setState() {} forceUpdate() {} } });
  const script = [...source('Day.dc.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('class Component'));
  const days = vm.runInContext(script + '\nnew Component({})', context).renderVals().days;
  assert.deepEqual(plain(days.map((x) => [x.hasLog, x.log])), [[false, ''], [true, 'Traced the retry loop.'], [false, '']]);
  assert.match(source('Day.dc.html'), /<sc-if value="\{\{x\.hasLog\}\}">/);
});

test('every page loads the note converter the same way, so search can use it', () => {
  const pages = fs.readdirSync(root).filter((f) => f.endsWith('.dc.html'));
  assert.equal(pages.length, 8);
  const line = '<script src="./store.js"></script>\n<script type="module" src="./note-editor/markdown.mjs"></script>\n';
  for (const name of pages) assert.equal(source(name).replace(/\r\n/g, '\n').split(line).length, 2, name);
});


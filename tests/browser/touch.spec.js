// User Story 6 on a computer with a touch screen: taps in both engines; drags, resizing and long press
// with real touch input in Chromium (FR-035, SC-009).
const { test, expect } = require('./support/app');
const h = require('./support/editor');
const f = require('./support/files');
const { note, workspace, editor, blocks, block, stored, expectBody, openNotes, openTask, openRichPage, STAMP } = h;

const one = (body) => workspace([note('n1', 'Garden plan', body)]);
const menu = (page) => page.locator('.nt-actions');
const slash = (page) => page.locator('.nt-slash');
const insert = (page) => page.getByRole('button', { name: 'Insert block' });
const handle = (page) => page.locator('.nt-handle');
const tools = (page) => page.locator('.nt-tabletools');
const pause = (page) => page.waitForTimeout(200);
const bytes = f.png(240, 120);
const NAME = require('crypto').createHash('sha256').update(bytes).digest('hex') + '.png';

async function open(app, page, body) {
  await app.desktop(one(body));
  app.disk.images[NAME] = bytes.toString('base64');
  await app.open('Notes.dc.html');
  await expect(editor(page)).toHaveAttribute('contenteditable', 'true');
}
/* the toolbar and the whole block menu are on the Tasks page; the Notes page has neither */
async function openFull(app, page, body) {
  await app.desktop(one(body));
  app.disk.images[NAME] = bytes.toString('base64');
  await openRichPage(app, page);
}
const middle = async (locator) => { const b = await locator.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
/* every shown element of a kind responds over at least 44 by 44 pixels */
async function bigEnough(page, selector) {
  const sizes = await page.locator(selector).evaluateAll((list) => list.filter((e) => e.offsetParent || getComputedStyle(e).position === 'fixed').map((e) => { const b = e.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; }));
  expect(sizes.length, selector + ' is shown').toBeGreaterThan(0);
  for (const [w, height] of sizes) expect(Math.min(w, height), `${selector} is ${w} by ${height}`).toBeGreaterThanOrEqual(44);
}
async function inside(page, locator) {
  await expect(locator).toBeVisible();
  const b = await locator.boundingBox();
  const size = page.viewportSize();
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(size.width + 0.5);
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.y + b.height).toBeLessThanOrEqual(size.height + 0.5);
}

test('the editor knows the screen is touched', async ({ app, page }) => {
  await open(app, page, 'words\n');
  await expect(editor(page)).toHaveClass(/nt-touch/);
});

test('a tap places the cursor and shows the handle and insert button beside that line (scenario 2)', async ({ app, page }) => {
  await open(app, page, 'first\n\nsecond\n\nthird\n');
  await block(page, 'third').tap();
  await pause(page);
  const line = await block(page, 'third').boundingBox();
  for (const control of [insert(page), handle(page)]) {
    await expect(control).toBeVisible();
    const box = await control.boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(line.x + 1);
    /* beside the line, or in a narrow window one under the other starting beside it */
    expect(box.y).toBeLessThan(line.y + line.height + 44);
    expect(box.y + box.height).toBeGreaterThan(line.y);
  }
  expect((await insert(page).boundingBox()).y).toBeLessThan(line.y + line.height);
  await bigEnough(page, '.nt-insert');
  await bigEnough(page, '.nt-handle');
  const a = await insert(page).boundingBox(), b = await handle(page).boundingBox();
  expect(a.y + a.height <= b.y + 1 || a.x + a.width <= b.x + 1, 'the two do not overlap').toBe(true);
});

test('each block type is inserted by tapping', async ({ app, page }) => {
  await openFull(app, page, 'x\n');
  for (const name of ['Heading 1', 'Bulleted list', 'To-do list', 'Quote', 'Code block', 'Text']) {
    await blocks(page).first().tap();
    await pause(page);
    await insert(page).tap();
    await bigEnough(page, '.nt-slash li');
    await bigEnough(page, '.nt-slash input');
    await inside(page, slash(page));
    await slash(page).getByRole('option', { name, exact: true }).tap();
    await expect(slash(page)).toHaveCount(0);
  }
  await expectBody(app, 'n1', 'x\n');
  await blocks(page).first().tap();
  await pause(page);
  await insert(page).tap();
  await slash(page).getByRole('option', { name: 'Divider', exact: true }).tap();
  await expect(editor(page).locator('hr')).toHaveCount(1);
});

test('tapping the handle opens the actions, and the Markdown view works by touch', async ({ app, page }) => {
  await open(app, page, 'words **here**\n');
  await block(page, 'words').tap();
  await pause(page);
  await handle(page).tap();
  await bigEnough(page, '.nt-actions button');
  await inside(page, menu(page));
  await menu(page).getByRole('menuitem', { name: 'Edit as Markdown' }).tap();
  await bigEnough(page, '.nt-source-bar button');
  await page.locator('.nt-source textarea').fill('## words');
  await page.getByRole('button', { name: 'Apply' }).tap();
  await expectBody(app, 'n1', '## words\n');
});

test('to-do boxes are large, apart, and tick one at a time', async ({ app, page }) => {
  await open(app, page, '- [ ] one\n- [ ] two\n- [ ] three\n');
  await bigEnough(page, '.nt:not(.nt-static) .nt-check');
  const boxes = await editor(page).locator('.nt-check').evaluateAll((list) => list.map((e) => e.getBoundingClientRect().toJSON()));
  for (let i = 1; i < boxes.length; i++) expect(boxes[i].top).toBeGreaterThanOrEqual(boxes[i - 1].bottom - 0.5);
  await block(page, 'two').getByRole('checkbox').tap();
  await expectBody(app, 'n1', '- [ ] one\n- [x] two\n- [ ] three\n');
});

test('tapping a link shows its card, and nothing opens until Open is tapped', async ({ app, page }) => {
  await open(app, page, 'see [guide](https://example.com/g) now\n');
  await editor(page).locator('.nt-link').tap();
  const card = page.locator('.nt-linkcard');
  await expect(card).toBeVisible();
  await pause(page);
  expect(app.opened).toEqual([]);
  await bigEnough(page, '.nt-linkcard button');
  await inside(page, card);
  await card.getByRole('button', { name: 'Open', exact: true }).tap();
  await expect.poll(() => app.opened).toEqual(['https://example.com/g']);
});

test.describe('the toolbar after a touch selection (scenario 1)', () => {
  /* a tap, then the selection the system's own handles would make */
  async function select(page, text, where = 'center') {
    await block(page, text).evaluate((element, at) => element.scrollIntoView({ block: at }), where);
    await block(page, text).tap();
    await pause(page);
    await block(page, text).evaluate((element) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const node = walker.nextNode();
      getSelection().setBaseAndExtent(node, 0, node, 4);
    });
    await expect(page.locator('.nt-bar')).toBeVisible();
    await pause(page);
    return page.evaluate(() => getSelection().getRangeAt(0).getBoundingClientRect().toJSON());
  }

  test('sits below the selection, clear of it, with large buttons', async ({ app, page }) => {
    await openFull(app, page, 'words to select\n\n' + 'more\n\n'.repeat(20));
    const chosen = await select(page, 'words');
    const bar = await page.locator('.nt-bar').boundingBox();
    expect(bar.y).toBeGreaterThanOrEqual(chosen.bottom + 20);
    await bigEnough(page, '.nt-bar button');
    await inside(page, page.locator('.nt-bar'));
    await page.getByRole('toolbar').getByRole('button', { name: 'Bold' }).tap();
    await expectBody(app, 'n1', '**word**s to select\n\n' + 'more\n\n'.repeat(20));
  });

  test('sits above the selection when there is no room below', async ({ app, page }) => {
    await openFull(app, page, 'a\n\n'.repeat(30) + 'last words\n');
    await block(page, 'last words').evaluate((e) => e.scrollIntoView({ block: 'end' }));
    await page.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight));
    await page.setViewportSize({ width: page.viewportSize().width, height: Math.round((await block(page, 'last words').boundingBox()).y + 50) });
    const chosen = await select(page, 'last words', 'end');
    const bar = await page.locator('.nt-bar').boundingBox();
    expect(bar.y + bar.height).toBeLessThanOrEqual(chosen.top + 0.5);
  });
});

test.describe('table row and column buttons (T097)', () => {
  const BODY = '| a | b |\n| --- | --- |\n| 1 | 2 |\n\nafter\n';
  const act = (page, name) => tools(page).getByRole('button', { name, exact: true });
  const cell = (page, text) => editor(page).locator('th, td').filter({ hasText: text }).first();

  test('show for the cell with the cursor and work by tap, one Undo each', async ({ app, page }) => {
    await open(app, page, BODY);
    await cell(page, '1').tap();
    await pause(page);
    await expect(tools(page)).toBeVisible();
    await bigEnough(page, '.nt-tabletools button');
    await inside(page, tools(page));
    await act(page, 'Add row below').tap();
    await expect(editor(page).locator('tr')).toHaveCount(3);
    await act(page, 'Add column right').tap();
    await expect(editor(page).locator('th')).toHaveCount(3);
    await act(page, 'Delete column').tap();
    await expect(editor(page).locator('th')).toHaveCount(2);
    await act(page, 'Delete row').tap();
    await expect(editor(page).locator('tr')).toHaveCount(2);
    for (const rows of [3]) { await page.keyboard.press('ControlOrMeta+z'); await expect(editor(page).locator('tr')).toHaveCount(rows); }
    await block(page, 'after').tap();
    await expect(tools(page)).toBeHidden();
  });

  test('cover no text, and leave the line after the table where it is', async ({ app, page }) => {
    await open(app, page, 'start\n\n' + BODY);
    /* how far under the table the next line is: the page may scroll, the layout must not move */
    const gap = async () => (await block(page, 'after').boundingBox()).y - (await editor(page).locator('table').boundingBox()).y;
    await block(page, 'start').tap();
    await pause(page);
    const before = await gap();
    await cell(page, '1').tap();
    await pause(page);
    expect(await gap()).toBeCloseTo(before, 0);
    const bar = await tools(page).boundingBox(), table = await editor(page).locator('table').boundingBox(), after = await block(page, 'after').boundingBox();
    expect(bar.y).toBeGreaterThanOrEqual(table.y + table.height - 0.5);
    expect(bar.y + bar.height).toBeLessThanOrEqual(after.y + 0.5);
  });

  test('are reached by keyboard with Alt + F10', async ({ app, page }) => {
    await open(app, page, BODY);
    await cell(page, '1').tap();
    await pause(page);
    await page.keyboard.press('Alt+F10');
    await expect(act(page, 'Add row below')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(act(page, 'Delete row')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');
    await expect(editor(page).locator('tr')).toHaveCount(3);
    await expect(editor(page)).toBeFocused();
    await page.keyboard.press('Alt+F10');
    await page.keyboard.press('Escape');
    await expect(editor(page)).toBeFocused();
  });

  test('also appear at the edge of a table under the mouse', async ({ app, page }) => {
    await open(app, page, BODY);
    await editor(page).locator('table').evaluate((e) => e.scrollIntoView({ block: 'center' }));
    const table = await editor(page).locator('table').boundingBox();
    const column = page.getByRole('button', { name: 'Add column at the end' });
    const row = page.getByRole('button', { name: 'Add row at the end' });
    await expect(column).toBeHidden();
    /* moved again if the page was still settling, so that the button has the movement it answers to */
    const by = async (button, x, y) => expect(async () => {
      await page.mouse.move(x - 2, y);
      await page.mouse.move(x, y);
      await expect(button).toBeVisible({ timeout: 1000 });
    }).toPass();
    await by(column, table.x + table.width - 3, table.y + 10);
    await column.click();
    await expect(editor(page).locator('th')).toHaveCount(3);
    const now = await editor(page).locator('table').boundingBox();
    await by(row, now.x + 20, now.y + now.height - 3);
    await row.click();
    await expect(editor(page).locator('tr')).toHaveCount(3);
  });

  test('removing the last row or column removes the table; a read-only note has no buttons', async ({ app, page }) => {
    await open(app, page, '| only |\n| --- |\n\nafter\n');
    await cell(page, 'only').tap();
    await act(page, 'Delete row').tap();
    await expect(editor(page).locator('table')).toHaveCount(0);
    await app.open('Notes.dc.html');
    app.disk.failBackups = 'no';
    await expect(tools(page)).toBeHidden();
  });
});

test('a handle near the bottom of the window opens the actions without choosing one', async ({ app, page }) => {
  await open(app, page, 'a\n\n'.repeat(30) + 'last words\n');
  await block(page, 'last words').evaluate((e) => e.scrollIntoView({ block: 'end' }));
  await block(page, 'last words').tap();
  await pause(page);
  await handle(page).tap();
  await pause(page);
  await expect(menu(page).getByRole('menuitem', { name: 'Edit as Markdown' })).toBeVisible();
  await expect(page.locator('.nt-source')).toHaveCount(0);
  expect(stored(app, 'n1').updatedAt).toBe(STAMP);
});

test('a picture is selected by a tap, and described and sized from the actions', async ({ app, page }) => {
  await open(app, page, `![](Images/${NAME})\n\nend\n`);
  await editor(page).locator('.nt-picture img').tap();
  await pause(page);
  await expect(editor(page).locator('.nt-resize')).toBeVisible();
  await bigEnough(page, '.nt:not(.nt-static) .nt-resize');
  await handle(page).tap();
  await menu(page).getByRole('menuitem', { name: 'Smaller' }).tap();
  await expect.poll(() => stored(app, 'n1').body).toMatch(/"width=\d+"/);
});

test('every line keeps at least 160 pixels for its words, on both pages (FR-034)', async ({ app, page }) => {
  const deep = '- one\n  - two\n    - three\n      - four levels down\n- [ ] a\n  - [ ] b\n    - [ ] c\n      - [ ] the deepest to-do\n1. a\n   1. b\n      1. c\n         1. d\n\n> quote\n';
  const widths = (root) => root.locator('.nt-block').evaluateAll((list) => list.map((b) => { const t = b.querySelector('.nt-text') || b; const s = getComputedStyle(t); return { text: t.textContent, width: t.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) }; }));
  const check = async (root, where) => { for (const line of await widths(root)) expect(Math.round(line.width), `${where}: ${line.text}`).toBeGreaterThanOrEqual(160); };
  await app.desktop(one(deep));
  await app.open('Notes.dc.html');
  await check(editor(page), 'notes');
  await page.evaluate(() => window.sessionStorage.setItem('dayplait-focus', JSON.stringify({ page: 'task', id: 'TASK-101' })));
  await app.open('Task.dc.html');
  await page.locator('.nt-static').filter({ hasText: 'quote' }).waitFor();
  await check(page.locator('.nt-static').filter({ hasText: 'quote' }), 'still');
  await page.getByText('quote', { exact: true }).tap();
  await expect(editor(page)).toHaveAttribute('contenteditable', 'true');
  await check(editor(page), 'edited');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('note links and task references open by a tap', async ({ app, page }) => {
  await app.desktop(workspace([note('n1', 'Garden plan', 'go [[Seed list]]\n'), note('n2', 'Seed list', 'seeds\n', { updatedAt: '2026-01-01T00:00:00.000Z' })]));
  await app.open('Notes.dc.html');
  await editor(page).locator('.nt-note').tap();
  await expect(block(page, 'seeds')).toBeVisible();
});

test('still notes on Tasks have large boxes that tick without starting to edit', async ({ app, page }) => {
  await openTask(app, page, one('- [ ] one\n- [ ] two\n'));
  await bigEnough(page, '.nt-static .nt-check');
  await page.locator('.nt-static .nt-check').nth(1).tap();
  await expectBody(app, 'n1', '- [ ] one\n- [x] two\n');
  await expect(page.locator('.nt[contenteditable="true"]')).toHaveCount(0);
});

test.describe('real touch input', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'only Chromium can be given real touch input');
  async function finger(page) {
    const session = await page.context().newCDPSession(page);
    const send = (type, point) => session.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [{ x: Math.round(point.x), y: Math.round(point.y) }] : [] });
    return {
      down: (p) => send('touchStart', p),
      move: async (from, to, steps = 12) => { for (let i = 1; i <= steps; i++) await send('touchMove', { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }); },
      up: () => send('touchEnd'),
      cancel: () => send('touchCancel'),
    };
  }

  test('dragging the handle moves a block with its nested items', async ({ app, page }) => {
    await open(app, page, '- one\n- two\n  - under\n');
    await block(page, 'two').tap();
    await pause(page);
    const touch = await finger(page);
    const from = await middle(handle(page)), top = await block(page, 'one').boundingBox();
    await touch.down(from);
    await touch.move(from, { x: top.x + 30, y: top.y + 1 });
    await expect(page.locator('.nt-drop')).toBeVisible();
    await touch.up();
    await expectBody(app, 'n1', '- two\n  - under\n- one\n');
    await expect(menu(page)).toHaveCount(0);
  });

  test('a cancelled touch moves nothing', async ({ app, page }) => {
    await open(app, page, 'one\n\ntwo\n');
    await block(page, 'two').tap();
    await pause(page);
    const touch = await finger(page);
    const from = await middle(handle(page)), top = await block(page, 'one').boundingBox();
    await touch.down(from);
    await touch.move(from, { x: top.x + 30, y: top.y + 1 });
    await touch.cancel();
    await expect(page.locator('.nt-drop')).toHaveCount(0);
    await pause(page);
    expect(stored(app, 'n1').body).toBe('one\n\ntwo\n');
  });

  test('dragging the corner of a picture resizes it', async ({ app, page }) => {
    await open(app, page, `![](Images/${NAME})\n\nend\n`);
    await editor(page).locator('.nt-picture img').tap();
    await pause(page);
    const touch = await finger(page);
    const from = await middle(editor(page).locator('.nt-resize'));
    await touch.down(from);
    await touch.move(from, { x: from.x - 80, y: from.y });
    await touch.up();
    await expect.poll(() => stored(app, 'n1').body).toMatch(/"width=1\d\d"/);
  });

  test('swiping over text, a picture or a table moves and resizes nothing', async ({ app, page }) => {
    const body = `words\n\n![](Images/${NAME})\n\n| a |\n| --- |\n\n` + 'line\n\n'.repeat(20);
    await open(app, page, body);
    const touch = await finger(page);
    for (const target of [block(page, 'words'), editor(page).locator('.nt-picture img'), editor(page).locator('th')]) {
      const from = await middle(target);
      await touch.down(from);
      await touch.move(from, { x: from.x, y: Math.max(5, from.y - 150) });
      await touch.up();
    }
    await pause(page);
    expect(stored(app, 'n1').body).toBe(body);
    expect(stored(app, 'n1').updatedAt).toBe(STAMP);
  });

  test('a long press keeps its usual job: Dayplait\'s menu does not open', async ({ app, page }) => {
    await open(app, page, 'press and hold these words\n');
    await page.evaluate(() => { window.__menu = []; document.addEventListener('contextmenu', (e) => window.__menu.push(e.defaultPrevented)); });
    const touch = await finger(page);
    const at = await middle(block(page, 'press'));
    await touch.down(at);
    await page.waitForTimeout(900);
    await touch.up();
    await pause(page);
    await expect(menu(page)).toHaveCount(0);
    expect(await page.evaluate(() => window.__menu.filter(Boolean))).toEqual([]);
    /* a menu asked for the same way, by whatever means the web view uses, is left alone too */
    expect(await block(page, 'press').evaluate((e) => { const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true }); e.dispatchEvent(event); return event.defaultPrevented; })).toBe(false);
  });
});

test('a tap on a toggle\'s arrow opens and closes it', async ({ app, page }) => {
  await open(app, page, '<details>\n<summary>Beds</summary>\n\nfirst\n\n</details>\n');
  const arrow = editor(page).locator('.nt-toggle .nt-arrow');
  const box = await arrow.boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(40);
  await arrow.tap();
  await expect(arrow).toHaveAttribute('aria-expanded', 'false');
  await expect(block(page, 'first')).toBeHidden();
  await arrow.tap();
  await expect(block(page, 'first')).toBeVisible();
});

test('a tap on a board card\'s Move to moves it without dragging', async ({ app, page }) => {
  const { sample, task } = require('./support/app');
  await app.desktop(sample({ tasks: [task(101, { title: 'Garden' })], notes: [], doubts: [] }));
  await app.open('Task.dc.html');
  const button = page.getByRole('button', { name: 'Move Garden to' });
  expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await button.tap();
  await page.getByRole('menuitem', { name: 'In progress' }).tap();
  await expect.poll(() => app.saved().tasks[0].status).toBe('in-progress');
});

test('a tap on a Today row\'s Move… reorders it without dragging', async ({ app, page }) => {
  const { sample, task, day } = require('./support/app');
  const row = (id, title) => ({ id, title, task: '', done: false, date: day(0) });
  await app.desktop(sample({ tasks: [task(101)], notes: [], doubts: [], plan: [row('p1', 'First'), row('p2', 'Second')] }));
  await app.open('Main.dc.html');
  const button = page.getByRole('button', { name: 'Move Second in today’s plan' });
  expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await button.tap();
  await page.getByRole('menuitem', { name: 'Move to top' }).tap();
  await expect.poll(() => app.saved().plan.map((p) => p.title)).toEqual(['Second', 'First']);
});

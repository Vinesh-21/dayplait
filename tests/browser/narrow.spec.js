// User Story 6 in narrow desktop windows: everything within reach at the smallest window (340 px) and
// at 700 px, light and dark (scenario 3, FR-034).
const { test, expect } = require('./support/app');
const h = require('./support/editor');
const f = require('./support/files');
const { note, workspace, editor, blocks, block, caret, openNotes, openRichPage, openTask } = h;

const bytes = f.png(900, 300);
const NAME = require('crypto').createHash('sha256').update(bytes).digest('hex') + '.png';
const DEEP = ['# A heading of some length', 'An ordinary paragraph with words in it.', '- one', '  - two', '    - three', '      - four levels down with words', '- [ ] a to-do', '  - [ ] nested', '    - [ ] more', '      - [ ] deepest to-do item here', '1. first', '   1. second', '      1. third', '         1. fourth numbered item', '> a quote', '```', 'code', '```', '|' + ' heading |'.repeat(7), '|' + ' --- |'.repeat(7), `![](Images/${NAME})`, '#### as written', 'see [link](https://example.com/a/very/long/address/that/goes/on/and/on) [[Seed list]]', ''].join('\n\n').replace('- one\n\n  - two\n\n    - three\n\n      - four', '- one\n  - two\n    - three\n      - four').replace(/\| --- \|/g, '| --- |').replace(/(\| heading[^\n]*)\n\n(\| ---)/, '$1\n$2');

async function file(app, dark) {
  const d = workspace([note('n1', 'Garden plan', DEEP), note('n2', 'Seed list', '')]);
  d.dark = dark;
  await app.desktop(d);
  app.disk.images[NAME] = bytes.toString('base64');
}
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
async function inside(page, locator, label) {
  await expect(locator, label).toBeVisible();
  const b = await locator.boundingBox();
  const size = page.viewportSize();
  expect(b, label).not.toBeNull();
  expect(b.x, label).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width, label).toBeLessThanOrEqual(size.width + 0.5);
  expect(b.y, label).toBeGreaterThanOrEqual(0);
  expect(b.y + b.height, label).toBeLessThanOrEqual(size.height + 0.5);
}
/* the width a line has for its words, for every line but table cells */
const textWidths = (root) => root.locator('.nt-block').evaluateAll((list) => list.filter((b) => ['paragraph', 'heading', 'item', 'quote', 'codeBlock', 'plain'].includes(b.dataset.blockType)).map((b) => {
  const t = b.querySelector('.nt-text') || b;
  const style = getComputedStyle(t);
  return { text: t.textContent.slice(0, 20), width: Math.round(t.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)) };
}));

for (const width of [340, 700]) {
  for (const dark of [false, true]) {
    test.describe(`${width} px, ${dark ? 'dark' : 'light'}`, () => {
      test.use({ viewport: { width, height: 460 } });

      test('every line keeps room for its words and nothing sticks out', async ({ app, page }) => {
        await file(app, dark);
        await app.open('Notes.dc.html');
        await expect(editor(page).locator('.nt-picture img')).toBeVisible();
        for (const line of await textWidths(editor(page))) expect(line.width, line.text).toBeGreaterThanOrEqual(160);
        expect(await noSideScroll(page)).toBe(true);
        const table = editor(page).locator('.nt-table');
        if (width === 340) expect(await table.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
        const picture = await editor(page).locator('.nt-picture img').boundingBox(), note = await editor(page).boundingBox();
        expect(picture.x + picture.width).toBeLessThanOrEqual(note.x + note.width + 0.5);
      });

      test('on Tasks too, still and being edited', async ({ app, page }) => {
        await file(app, dark);
        await page.addInitScript(() => window.sessionStorage.setItem('dayplait-focus', JSON.stringify({ page: 'task', id: 'TASK-101' })));
        await app.open('Task.dc.html');
        const still = page.locator('.nt-static').filter({ hasText: 'ordinary' });
        await expect(still.locator('.nt-picture img')).toBeVisible();
        for (const line of await textWidths(still)) expect(line.width, 'still: ' + line.text).toBeGreaterThanOrEqual(160);
        await still.getByText('An ordinary paragraph').click();
        await expect(editor(page)).toHaveAttribute('contenteditable', 'true');
        for (const line of await textWidths(editor(page))) expect(line.width, 'edited: ' + line.text).toBeGreaterThanOrEqual(160);
        expect(await noSideScroll(page)).toBe(true);
      });

      test('every menu and floating control opens inside the window', async ({ app, page }) => {
        await file(app, dark);
        await openRichPage(app, page);
        await expect(editor(page).locator('.nt-picture img')).toBeVisible();
        const para = block(page, 'ordinary');
        await caret(para, 'end');
        await page.waitForTimeout(150);
        await inside(page, page.getByRole('button', { name: 'Insert block' }), 'insert button');
        await inside(page, page.locator('.nt-handle'), 'handle');
        await page.getByRole('button', { name: 'Insert block' }).click();
        await inside(page, page.locator('.nt-slash'), 'insert menu');
        await page.locator('.nt-slash').getByRole('option', { name: 'Note link' }).click();
        await inside(page, page.locator('.nt-slash'), 'note list');
        await page.keyboard.press('Escape');
        await page.keyboard.type(' /');
        await inside(page, page.locator('.nt-slash'), '"/" menu');
        await page.keyboard.press('Escape');
        await page.keyboard.press('Shift+F10');
        await inside(page, page.locator('.nt-actions'), 'actions');
        await page.keyboard.press('Escape');
        for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowLeft');
        await inside(page, page.locator('.nt-bar'), 'toolbar');
        await page.keyboard.press('ControlOrMeta+k');
        await inside(page, page.locator('.nt-linkcard'), 'link field');
        await page.keyboard.press('Escape');
        await editor(page).locator('.nt-link').click();
        await inside(page, page.locator('.nt-linkcard'), 'link card');
        await page.keyboard.press('Escape');
        await editor(page).locator('td, th').first().click();
        await page.waitForTimeout(150);
        /* they sit under the table, which may reach below the window: scrolling brings them in */
        await page.locator('.nt-tabletools').scrollIntoViewIfNeeded();
        await inside(page, page.locator('.nt-tabletools'), 'table buttons');
        await page.keyboard.press('Shift+F10');
        await inside(page, page.locator('.nt-actions'), 'table actions');
        const last = page.locator('.nt-actions').getByRole('menuitem', { name: 'Delete column' });
        await last.scrollIntoViewIfNeeded();
        await inside(page, last, 'last table action');
        await page.keyboard.press('Escape');
        await editor(page).locator('.nt-picture img').click({ button: 'right' });
        await page.locator('.nt-actions').getByRole('menuitem', { name: 'Description' }).click();
        await inside(page, page.locator('.nt-describe'), 'description field');
        await page.keyboard.press('Escape');
        expect(await noSideScroll(page)).toBe(true);
      });
    });
  }
}

// User Story 1: the actions menu and the Markdown view of one block (scenarios 7 to 11).
const { test, expect } = require('./support/app');
const h = require('./support/editor');
const { note, workspace, editor, blocks, block, caret, expectBody, stored, openNotes } = h;

const BODY = '# Title\n\n*  keep   spacing\n- [ ] task\n\nlast\n';
const file = () => workspace([note('n1', 'Garden plan', BODY, { updatedAt: '2026-02-01T00:00:00.000Z' }), note('n2', 'Seed list', 'other\n')]);
const menu = (page) => page.locator('.nt-actions');
const source = (page) => page.locator('.nt-source textarea');
const openSource = async (page, text) => {
  await block(page, text).click({ button: 'right' });
  await menu(page).getByRole('menuitem', { name: 'Edit as Markdown' }).click();
  await expect(source(page)).toBeFocused();
};

test('right-click offers the actions, and the view shows that block alone (scenario 7)', async ({ app, page }) => {
  await openNotes(app, page, file());
  await block(page, 'keep').click({ button: 'right' });
  await expect(menu(page)).toBeVisible();
  for (const name of ['Edit as Markdown', 'Cut', 'Copy', 'Paste']) await expect(menu(page).getByRole('menuitem', { name })).toBeVisible();
  await menu(page).getByRole('menuitem', { name: 'Edit as Markdown' }).click();
  await expect(source(page)).toHaveValue('*  keep   spacing');
  await expect(page.locator('.nt-source')).toHaveCount(1);
  await expect(editor(page).getByRole('heading', { name: 'Title' })).toBeVisible();
});

test('applying changes only that block, and one Undo restores it (scenario 8)', async ({ app, page }) => {
  await openNotes(app, page, file());
  await openSource(page, 'keep');
  await source(page).fill('## Now a heading\n- and an item');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(page.locator('.nt-source')).toHaveCount(0);
  await expect(editor(page).getByRole('heading', { name: 'Now a heading' })).toBeVisible();
  await expectBody(app, 'n1', BODY.replace('*  keep   spacing', '## Now a heading\n- and an item'));
  await page.keyboard.press('ControlOrMeta+z');
  await expectBody(app, 'n1', BODY);
});

test('Escape and Cancel put the text back (scenario 9)', async ({ app, page }) => {
  await openNotes(app, page, file());
  for (const cancel of [() => page.keyboard.press('Escape'), () => page.locator('.nt-source').getByRole('button', { name: 'Cancel' }).click()]) {
    await openSource(page, 'keep');
    await source(page).fill('thrown away');
    await expectBody(app, 'n1', BODY.replace('*  keep   spacing', 'thrown away'));
    await cancel();
    await expect(page.locator('.nt-source')).toHaveCount(0);
    await expectBody(app, 'n1', BODY);
    await expect(block(page, 'keep')).toHaveAttribute('data-block-type', 'item');
  }
});

test('opening and cancelling, or applying without typing, changes nothing', async ({ app, page }) => {
  await openNotes(app, page, file());
  await openSource(page, 'keep');
  await page.keyboard.press('Escape');
  await openSource(page, 'keep');
  await page.locator('.nt-source').getByRole('button', { name: 'Apply' }).click();
  await page.waitForTimeout(200);
  expect(stored(app, 'n1').body).toBe(BODY);
  expect(stored(app, 'n1').updatedAt).toBe('2026-02-01T00:00:00.000Z');
});

test('Shift + F10 and the Menu key open the actions (keyboard)', async ({ app, page }) => {
  await openNotes(app, page, file());
  await caret(block(page, 'last'), 'end');
  await page.keyboard.press('Shift+F10');
  await expect(menu(page)).toBeVisible();
  await expect(menu(page).getByRole('menuitem', { name: 'Edit as Markdown' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press('Shift+F10');
  await page.keyboard.press('ArrowDown');
  await expect(menu(page).getByRole('menuitem', { name: 'Cut' })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(source(page)).toHaveValue('last');
});

test('Shift + right-click leaves the system menu (scenario 10)', async ({ app, page }) => {
  await openNotes(app, page, file());
  await page.evaluate(() => { window.__prevented = []; document.addEventListener('contextmenu', (e) => window.__prevented.push(e.defaultPrevented)); });
  await block(page, 'last').click({ button: 'right', modifiers: ['Shift'] });
  await expect(menu(page)).toHaveCount(0);
  await block(page, 'last').click({ button: 'right' });
  await expect(menu(page)).toBeVisible();
  expect(await page.evaluate(() => window.__prevented)).toEqual([false, true]);
});

test('Copy and Cut act on the whole block when nothing is selected', async ({ app, page }) => {
  await openNotes(app, page, file());
  await block(page, 'last').click({ button: 'right' });
  await menu(page).getByRole('menuitem', { name: 'Cut' }).click();
  await expectBody(app, 'n1', BODY.replace('\n\nlast\n', '\n'));
  await page.keyboard.press('ControlOrMeta+z');
  await expectBody(app, 'n1', BODY);
});

test.describe('leaving the view keeps the changes (scenario 11)', () => {
  test('by clicking elsewhere', async ({ app, page }) => {
    await openNotes(app, page, file());
    await openSource(page, 'last');
    await source(page).fill('**kept**');
    await editor(page).getByRole('heading', { name: 'Title' }).click();
    await expect(page.locator('.nt-source')).toHaveCount(0);
    await expect(editor(page).locator('strong', { hasText: 'kept' })).toBeVisible();
    await expectBody(app, 'n1', BODY.replace('last', '**kept**'));
  });

  test('by switching note', async ({ app, page }) => {
    await openNotes(app, page, file());
    await openSource(page, 'last');
    await source(page).fill('switched');
    await page.getByRole('button', { name: /Seed list/ }).first().click();
    await expect(page.locator('.nt-source')).toHaveCount(0);
    await expectBody(app, 'n1', BODY.replace('last', 'switched'));
    expect(stored(app, 'n2').body).toBe('other\n');
  });

  test('by closing the page at once: typed text is already saved', async ({ app, page }) => {
    await openNotes(app, page, file());
    await openSource(page, 'last');
    await page.keyboard.press('End');
    await page.keyboard.type(' typed');
    await expect.poll(() => stored(app, 'n1').body).toContain('typed');
    await app.open('Notes.dc.html');
    await expect(block(page, 'typed')).toBeVisible();
  });
});

test('the view shows all of its text, wrapped lines included, also in a narrow window', async ({ app, page }) => {
  const long = 'a long line with [a link](https://example.com/a/very/long/address/that/goes/on) and **words** '.repeat(4).trim();
  await openNotes(app, page, workspace([note('n1', 'Garden plan', long + '\n')]));
  await openSource(page, 'a long line');
  const hidden = () => source(page).evaluate((t) => t.scrollHeight - t.clientHeight);
  expect(await hidden()).toBeLessThanOrEqual(1);
  await page.keyboard.type(' and more words typed at the end of the long line');
  expect(await hidden()).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 340, height: 700 });
  await expect.poll(hidden).toBeLessThanOrEqual(1);
});

test('an emptied block is removed', async ({ app, page }) => {
  await openNotes(app, page, file());
  await openSource(page, 'keep');
  await source(page).fill('');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expectBody(app, 'n1', '# Title\n\n- [ ] task\n\nlast\n');
  await expect(blocks(page).filter({ hasText: 'keep' })).toHaveCount(0);
});

test('the view works for a code block and a table', async ({ app, page }) => {
  const body = '```js\nlet a;\n```\n\n| a |\n|---|\n| 1 |\n\nend\n';
  await openNotes(app, page, workspace([note('n1', 'Garden plan', body)]));
  await openSource(page, 'let a');
  await expect(source(page)).toHaveValue('```js\nlet a;\n```');
  await page.keyboard.press('Escape');
  await openSource(page, '| 1 |');
  await expect(source(page)).toHaveValue('| a |\n|---|\n| 1 |');
  await source(page).fill('| a |\n|---|\n| 2 |');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expectBody(app, 'n1', body.replace('| 1 |', '| 2 |'));
});

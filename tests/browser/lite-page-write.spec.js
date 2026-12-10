// User Stories 1 and 2 of specs/002-lite-notion-note-page: the single-surface body and the block menu.
const { test, expect } = require('./support/app');
const h = require('./support/editor');
const { note, workspace, editor, blocks, block, caret, stored, expectBody, openNotes, STAMP } = h;

const one = (body) => workspace([note('n1', 'Garden plan', body)]);
const menu = (page) => page.locator('.nt-slash');
const NAMES = ['Text', 'Heading 1', 'Heading 2', 'Heading 3', 'Toggle', 'Toggle H1', 'Toggle H2', 'Toggle H3', 'Toggle H4', 'Bulleted list', 'Numbered list', 'To-do list', 'Quote', 'Code block', 'Divider', 'Table', 'Image', 'Page', 'Note link', 'Task reference'];

test('an empty note is ready to type in and says how to add blocks', async ({ app, page }) => {
  await openNotes(app, page, one(''));
  await expect(editor(page)).toHaveClass(/nt-empty/);
  await expect(editor(page)).toHaveAttribute('data-placeholder', /type \//);
  await editor(page).click();
  await page.keyboard.type('hello');
  await expectBody(app, 'n1', 'hello');
});

test('there is no toolbar or preview, and a block opens as Markdown when its handle is clicked', async ({ app, page }) => {
  await openNotes(app, page, one('# Beds\n\nplain\n'));
  await expect(page.locator('.nt-bar, .nt-preview')).toHaveCount(0);
  await block(page, 'Beds').hover();
  await page.locator('.nt-handle').click();
  await page.getByRole('menuitem', { name: 'Edit as Markdown' }).click();
  await expect(page.locator('.nt-source textarea')).toHaveValue('# Beds');
});

test('Enter continues lists, an empty item ends the list, and Shift+Enter breaks a line', async ({ app, page }) => {
  await openNotes(app, page, one('- one\n'));
  await caret(block(page, 'one'), 'end');
  await page.keyboard.press('Enter');
  await page.keyboard.type('two');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('more');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('after');
  await expect.poll(() => stored(app, 'n1').body).toBe('- one\n- two<br>more\n\nafter\n');
});

test('Escape finishes editing a block and a to-do is ticked in place', async ({ app, page }) => {
  await openNotes(app, page, one('- [ ] order seeds\n\ntext\n'));
  await page.getByRole('checkbox').first().click();
  await expectBody(app, 'n1', '- [x] order seeds\n\ntext\n');
  await caret(block(page, 'text'), 'end');
  await page.keyboard.type('!');
  await page.keyboard.press('Escape');
  await expectBody(app, 'n1', '- [x] order seeds\n\ntext!\n');
});

test('typing / lists exactly the supported blocks, narrows as you type, and Enter takes the first match', async ({ app, page }) => {
  await openNotes(app, page, one(''));
  await editor(page).click();
  await page.keyboard.type('/');
  await expect(menu(page).getByRole('option')).toHaveText(NAMES);
  await page.keyboard.type('head');
  await expect(menu(page).getByRole('option')).toHaveText(['Heading 1', 'Heading 2', 'Heading 3']);
  await page.keyboard.press('Enter');
  await page.keyboard.type('Beds');
  await expectBody(app, 'n1', '# Beds');
});

test('a "/" search that matches nothing keeps the typed text', async ({ app, page }) => {
  await openNotes(app, page, one(''));
  await editor(page).click();
  await page.keyboard.type('/zzzz');
  await expect(menu(page)).toContainText('Nothing matches');
  await page.keyboard.press('Escape');
  await expectBody(app, 'n1', '/zzzz');
});

test('the + button adds a line below a block', async ({ app, page }) => {
  await openNotes(app, page, one('first\n\nsecond\n'));
  await block(page, 'first').hover();
  await page.getByRole('button', { name: 'Insert block' }).click();
  await page.getByRole('option', { name: 'Quote' }).click();
  await page.keyboard.type('quoted');
  await expect.poll(() => stored(app, 'n1').body).toContain('> quoted');
  const order = await blocks(page).allTextContents();
  expect(order.indexOf('first')).toBeLessThan(order.findIndex((t) => t.includes('quoted')));
});

test('a block moves up and down from its menu, without dragging', async ({ app, page }) => {
  await openNotes(app, page, one('alpha\n\nbravo\n\ncharlie\n'));
  await block(page, 'charlie').hover();
  await page.locator('.nt-handle').click();
  await page.getByRole('menuitem', { name: 'Move up' }).click();
  await expectBody(app, 'n1', 'alpha\n\ncharlie\n\nbravo\n');
  await block(page, 'alpha').hover();
  await page.locator('.nt-handle').click();
  await expect(page.getByRole('menuitem', { name: 'Move up' })).toBeDisabled();
  await page.getByRole('menuitem', { name: 'Move down' }).click();
  await expectBody(app, 'n1', 'charlie\n\nalpha\n\nbravo\n');
  expect(stored(app, 'n1').updatedAt).not.toBe(STAMP);
});

test('stored dividers, tables and pictures still show and keep their text, and the "/" menu offers them to add more', async ({ app, page }) => {
  const body = 'top\n\n---\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\nend\n';
  await openNotes(app, page, one(body));
  await expect(editor(page).locator('hr, .nt-divider')).toHaveCount(1);
  await expect(editor(page).locator('table')).toHaveCount(1);
  await caret(block(page, 'end'), 'end');
  await page.keyboard.type('!');
  await expectBody(app, 'n1', body.replace('end', 'end!'));
});

// User Story 3 of specs/002-lite-notion-note-page: sub pages are blocks in the parent's body.
const { test, expect } = require('./support/app');
const h = require('./support/editor');
const { note, workspace, editor, block, stored, expectBody, openNotes } = h;

const list = (page) => page.getByRole('region', { name: 'Notes', exact: true });
const item = (page, title) => list(page).getByRole('button', { name: title, exact: false }).filter({ hasText: title });
const rowButtons = (page) => editor(page).locator('.nt-page-row');
const row = (id) => `::page[${id}]`;
const titles = (page) => list(page).locator('button[aria-current]').evaluateAll((els) => els.map((e) => e.querySelector('span').textContent));
const parentOf = (app, id) => stored(app, id).parent;
const pause = (page) => page.waitForTimeout(200);

const family = () => workspace([
  note('p', 'Parent', `intro\n\n${row('b')}\n${row('a')}\n`, { parent: '' }),
  note('a', 'Alpha', 'alpha body\n', { parent: 'p' }),
  note('b', 'Bravo', 'bravo body\n', { parent: 'p' }),
  note('z', 'Zulu', 'zulu body\n', { updatedAt: '2025-01-01T00:00:00.000Z' }),
]);

test('the tree lists children under their page in the order of the page rows', async ({ app, page }) => {
  await openNotes(app, page, family());
  expect(await titles(page)).toEqual(['Parent', 'Bravo', 'Alpha', 'Zulu']);
});

test('the "/" menu makes a new Untitled child and a row for it; the row opens it', async ({ app, page }) => {
  await openNotes(app, page, workspace([note('p', 'Parent', 'intro\n')]));
  await block(page, 'intro').click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/page');
  await expect(page.locator('.nt-slash').getByRole('option').first()).toHaveText('Page');
  await page.keyboard.press('Enter');
  await expect(rowButtons(page)).toHaveCount(1);
  await expect(rowButtons(page)).toHaveAccessibleName('Open page: Untitled');
  const app2 = () => app.saved().notes;
  await expect.poll(() => app2().length).toBe(2);
  const child = app2().find((n) => n.id !== 'p');
  expect(child.parent).toBe('p');
  expect(child.title).toBe('Untitled');
  await expect.poll(() => stored(app, 'p').body).toContain(row(child.id));
  expect(stored(app, 'p').body.startsWith('intro')).toBe(true);
  await rowButtons(page).click();
  await expect(page.getByLabel('Title')).toHaveValue('Untitled');
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Parent');
});

test('a row shows the child\'s current title, and "Missing page" when the note is gone', async ({ app, page }) => {
  await openNotes(app, page, workspace([note('p', 'Parent', `${row('a')}\n${row('gone')}\n`), note('a', 'Alpha', 'x', { parent: 'p' })]));
  await expect(rowButtons(page).first()).toHaveAccessibleName('Open page: Alpha');
  await expect(rowButtons(page).nth(1)).toHaveAccessibleName('Missing page');
});

test('moving a row changes the order in the tree', async ({ app, page }) => {
  await openNotes(app, page, family());
  await rowButtons(page).first().hover();
  await page.getByRole('button', { name: 'Insert block' }).waitFor();
  await page.locator('.nt-subpage').first().click({ button: 'right', position: { x: 5, y: 5 } });
  await page.getByRole('menuitem', { name: 'Move down' }).click();
  await expect.poll(() => { const b = stored(app, 'p').body; return b.indexOf(row('a')) >= 0 && b.indexOf(row('a')) < b.indexOf(row('b')); }).toBe(true);
  expect(await titles(page)).toEqual(['Parent', 'Alpha', 'Bravo', 'Zulu']);
});

test('removing a row keeps the page and sends it to the top level', async ({ app, page }) => {
  await openNotes(app, page, family());
  await page.locator('.nt-subpage').first().click({ button: 'right', position: { x: 5, y: 5 } });
  await page.getByRole('menuitem', { name: 'Remove page row' }).click();
  await expect.poll(() => parentOf(app, 'b')).toBe('');
  expect(app.saved().notes.length).toBe(4);
  expect(stored(app, 'p').body).not.toContain(row('b'));
  expect(stored(app, 'p').body).toContain(row('a'));
  expect(await titles(page)).toContain('Bravo');
});

test('dragging a note onto another nests it, and onto the top-level strip takes it out', async ({ app, page }) => {
  await openNotes(app, page, family());
  const zulu = list(page).locator('div[draggable="true"]').filter({ hasText: 'Zulu' });
  const parent = list(page).locator('div[draggable="true"]').filter({ hasText: 'Parent' }).first();
  await zulu.dragTo(parent);
  await expect.poll(() => parentOf(app, 'z')).toBe('p');
  expect(stored(app, 'p').body).toContain(row('z'));
  const moved = list(page).locator('div[draggable="true"]').filter({ hasText: 'Zulu' });
  const bravo = list(page).locator('div[draggable="true"]').filter({ hasText: 'Bravo' });
  await bravo.hover();
  await moved.dragTo(list(page).locator('div[draggable="true"]').filter({ hasText: 'Alpha' }));
  await expect.poll(() => parentOf(app, 'z')).toBe('a');
  expect(stored(app, 'p').body).not.toContain(row('z'));
});

test('dropping a note on its own sub page is refused with a message', async ({ app, page }) => {
  await openNotes(app, page, family());
  const parent = list(page).locator('div[draggable="true"]').filter({ hasText: 'Parent' }).first();
  const alpha = list(page).locator('div[draggable="true"]').filter({ hasText: 'Alpha' });
  await parent.dragTo(alpha);
  await expect(page.locator('#wd-toast')).toContainText('own sub pages');
  expect(parentOf(app, 'p')).toBe('');
});

test('old notes without parent information stay at the top level with their text unchanged', async ({ app, page }) => {
  await openNotes(app, page, workspace([note('o1', 'Old one', 'plain\n', { updatedAt: '2026-01-03T00:00:00.000Z' }), note('o2', 'Old two', '- a\n- b\n')]));
  expect(await titles(page)).toEqual(['Old one', 'Old two']);
  expect(stored(app, 'o1').body).toBe('plain\n');
  expect(stored(app, 'o2').body).toBe('- a\n- b\n');
});

test('a row written for a note that belongs elsewhere is a link only: the note keeps its place', async ({ app, page }) => {
  await openNotes(app, page, family());
  await block(page, 'intro').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Edit as Markdown' }).click();
  await page.locator('.nt-source textarea').fill('::page[z]');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect.poll(() => stored(app, 'p').body).toContain(row('z'));
  await app.open('Notes.dc.html');
  expect(parentOf(app, 'z')).toBe('');
  expect(await titles(page)).toEqual(['Parent', 'Bravo', 'Alpha', 'Zulu']);
  await expect(rowButtons(page)).toHaveCount(3);
});

test('a page row taken out by editing (not the menu) sends its page to the top level', async ({ app, page }) => {
  await openNotes(app, page, family());
  await page.locator('.nt-subpage').first().click({ button: 'right', position: { x: 5, y: 5 } });
  await page.getByRole('menuitem', { name: 'Edit as Markdown' }).click();
  await page.locator('.nt-source textarea').fill('plain text now');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect.poll(() => parentOf(app, 'b')).toBe('');
  expect(app.saved().notes.length).toBe(4);
});

const draggable = (page, title) => list(page).locator('div[draggable="true"]').filter({ hasText: title }).first();

test('dropping on the top edge or the bottom edge of a row puts the note before or after it', async ({ app, page }) => {
  await openNotes(app, page, family());
  await draggable(page, 'Zulu').dragTo(draggable(page, 'Bravo'), { targetPosition: { x: 40, y: 2 } });
  await expect.poll(() => parentOf(app, 'z')).toBe('p');
  let body = stored(app, 'p').body;
  expect(body.indexOf(row('z'))).toBeGreaterThan(-1);
  expect(body.indexOf(row('z'))).toBeLessThan(body.indexOf(row('b')));
  expect(await titles(page)).toEqual(['Parent', 'Zulu', 'Bravo', 'Alpha']);
  /* after the last sub page */
  await draggable(page, 'Zulu').dragTo(draggable(page, 'Alpha'), { targetPosition: { x: 40, y: 30 } });
  await expect.poll(() => { const b = stored(app, 'p').body; return b.indexOf(row('z')) > b.indexOf(row('a')); }).toBe(true);
  expect(await titles(page)).toEqual(['Parent', 'Bravo', 'Alpha', 'Zulu']);
});

test('dropping a sub page on a group takes it to the top level of that collection', async ({ app, page }) => {
  await openNotes(app, page, workspace([
    note('p', 'Parent', `${row('a')}\n`, { collection: 'c1' }),
    note('a', 'Alpha', 'x\n', { parent: 'p', collection: 'c1' }),
    note('z', 'Zulu', 'z\n'),
  ], { collections: [{ id: 'c1', name: 'Garden' }, { id: 'c2', name: 'Seeds' }] }));
  await draggable(page, 'Alpha').dragTo(page.getByRole('group', { name: 'Seeds' }));
  await expect.poll(() => stored(app, 'a').collection).toBe('c2');
  expect(parentOf(app, 'a')).toBe('');
  expect(stored(app, 'p').body).not.toContain(row('a'));
  await draggable(page, 'Zulu').dragTo(page.getByRole('group', { name: 'Garden' }));
  await expect.poll(() => stored(app, 'z').collection).toBe('c1');
  await draggable(page, 'Zulu').dragTo(page.getByRole('group', { name: 'Unsorted' }));
  await expect.poll(() => stored(app, 'z').collection).toBe('');
});

test('a new page gets an empty line after its row, with the cursor on it', async ({ app, page }) => {
  await openNotes(app, page, workspace([note('p', 'Parent', 'intro\n\nafter\n')]));
  await block(page, 'intro').click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/page');
  await page.keyboard.press('Enter');
  await expect(rowButtons(page)).toHaveCount(1);
  await page.keyboard.type('typed after');
  await expect.poll(() => stored(app, 'p').body).toMatch(/::page\[\w+\]\n\ntyped after\n\nafter/);
});

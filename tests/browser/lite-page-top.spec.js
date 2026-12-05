// User Story 4 of specs/002-lite-notion-note-page: top bar, title, properties, collections, empty states.
const { test, expect } = require('./support/app');
const h = require('./support/editor');
const { note, workspace, editor, stored, openNotes } = h;

const list = (page) => page.getByRole('region', { name: 'Notes', exact: true });
const entry = (page, title) => list(page).locator('button[aria-current]').filter({ hasText: title });
const crumbs = (page) => page.getByRole('navigation', { name: 'Breadcrumb' });
const row = (id) => `::page[${id}]`;
const ask = (page) => page.locator('.wd-ask');
const COLL = [{ id: 'c1', name: 'Garden' }, { id: 'c2', name: 'Empty one' }];

const nested = () => workspace([
  note('p', 'Parent', `${row('a')}\n`, { collection: 'c1' }),
  note('a', 'Alpha', `${row('b')}\n`, { parent: 'p', collection: 'c1' }),
  note('b', 'Bravo', 'deep\n', { parent: 'a', collection: 'c1' }),
  note('t', 'Task note', 'x\n', { task: 'TASK-101', updatedAt: '2025-01-01T00:00:00.000Z' }),
], { collections: COLL });

test('the breadcrumb shows collection and parent pages, and each part opens its page', async ({ app, page }) => {
  await openNotes(app, page, nested());
  await entry(page, 'Bravo').click();
  /* the collection (or Unsorted) is a label; the pages above are buttons */
  await expect(crumbs(page).getByRole('button')).toHaveText(['Parent', 'Alpha']);
  await expect(crumbs(page)).toContainText('Garden');
  await expect(crumbs(page).locator('[aria-current="page"]')).toHaveText('Bravo');
  await crumbs(page).getByRole('button', { name: 'Alpha' }).click();
  await expect(page.getByLabel('Title')).toHaveValue('Alpha');
});

test('the title is a borderless serif field that saves at once and updates the breadcrumb, list and rows', async ({ app, page }) => {
  await openNotes(app, page, nested());
  const title = page.getByLabel('Title');
  expect(await title.evaluate((el) => [getComputedStyle(el).borderTopWidth, getComputedStyle(el).fontFamily.includes('Newsreader')])).toEqual(['0px', true]);
  await title.fill('Renamed');
  await expect.poll(() => app.saved().notes.some((n) => n.title === 'Renamed')).toBe(true);
  await expect(crumbs(page).locator('[aria-current="page"]')).toHaveText('Renamed');
  await expect(entry(page, 'Renamed')).toBeVisible();
});

test('Delete asks first and says how many pages go with the note', async ({ app, page }) => {
  await openNotes(app, page, nested());
  await entry(page, 'Parent').click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(ask(page)).toContainText('"Parent" will be deleted along with its 2 sub pages');
  await ask(page).getByRole('button', { name: 'Cancel' }).click();
  expect(app.saved().notes.length).toBe(4);
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await ask(page).getByRole('button', { name: 'Delete note and sub pages' }).click();
  await expect.poll(() => app.saved().notes.map((n) => n.id)).toEqual(['t']);
  /* several notes went at once: a copy was kept and Undo is offered */
  expect(Object.keys(app.disk.backups).some((n) => n.startsWith('before-delete-note-'))).toBe(true);
  await page.locator('#wd-toast').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => app.saved().notes.map((n) => n.id).sort()).toEqual(['a', 'b', 'p', 't']);
  expect(stored(app, 'a').parent).toBe('p');
  expect(stored(app, 'p').body).toContain(row('a'));
});

test('deleting a note without pages says so and deletes only it, and removes its row from the parent', async ({ app, page }) => {
  await openNotes(app, page, nested());
  await entry(page, 'Bravo').click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(ask(page)).toContainText('"Bravo" will be deleted');
  await expect(ask(page)).not.toContainText('sub page');
  await ask(page).getByRole('button', { name: 'Delete note', exact: true }).click();
  await expect.poll(() => app.saved().notes.length).toBe(3);
  expect(stored(app, 'a').body).not.toContain(row('b'));
});

test('the properties list every linked task; one is added through a picker and a confirmation, and unlinking asks first', async ({ app, page }) => {
  await openNotes(app, page, nested());
  await entry(page, 'Task note').click();
  const props = page.getByRole('group', { name: 'Properties' });
  await expect(props).toContainText('TASK-101');
  /* the collection is shown, not chosen */
  await expect(page.locator('#ncoll')).toHaveText('Unsorted');
  await expect(page.getByRole('group', { name: 'Properties' }).locator('select')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /pin/i })).toHaveCount(0);
  /* link a second task: pick it, then confirm; Back returns to the picker */
  await props.getByRole('button', { name: 'Link another task' }).click();
  const dialog = page.getByRole('dialog', { name: 'Link a task' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: /TASK-101/ })).toHaveCount(0);
  await dialog.getByRole('textbox', { name: 'Search tasks' }).fill('zzzz');
  await dialog.getByRole('textbox', { name: 'Search tasks' }).press('Tab');
  await expect(dialog).toContainText('No tasks match.');
  await dialog.getByRole('textbox', { name: 'Search tasks' }).fill('');
  await dialog.getByRole('textbox', { name: 'Search tasks' }).press('Tab');
  await dialog.getByRole('button', { name: /TASK-102/ }).click();
  const confirm = page.getByRole('dialog', { name: 'Link this note to a task?' });
  await expect(confirm).toContainText('already has 1 linked task');
  await confirm.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('dialog', { name: 'Link a task' }).getByRole('button', { name: /TASK-102/ }).click();
  await page.getByRole('button', { name: 'Link task', exact: true }).click();
  await expect.poll(() => stored(app, 't').tasks).toEqual(['TASK-101', 'TASK-102']);
  expect(stored(app, 't').task).toBe('TASK-101');
  /* unlinking the first makes the second the main one */
  await props.getByRole('button', { name: 'Unlink TASK-101' }).click();
  await expect(ask(page)).toContainText('TASK-101');
  await expect(ask(page)).toContainText('both kept');
  await ask(page).getByRole('button', { name: 'Cancel' }).click();
  expect(stored(app, 't').tasks).toEqual(['TASK-101', 'TASK-102']);
  await props.getByRole('button', { name: 'Unlink TASK-101' }).click();
  await ask(page).getByRole('button', { name: 'Unlink' }).click();
  await expect.poll(() => stored(app, 't').tasks).toEqual(['TASK-102']);
  expect(stored(app, 't').task).toBe('TASK-102');
});

test('the sidebar groups notes by collection with counts, and Unsorted holds the rest', async ({ app, page }) => {
  await openNotes(app, page, nested());
  /* the count is the main pages in the collection; the pages inside them are not added */
  await expect(page.getByRole('group', { name: 'Garden' })).toContainText('1');
  await expect(page.getByRole('group', { name: 'Garden' })).not.toContainText('3');
  await expect(page.getByRole('group', { name: 'Empty one' })).toContainText('0');
  await expect(page.getByRole('group', { name: 'Unsorted' })).toContainText('Task note');
  await page.getByRole('button', { name: 'Collapse Garden' }).click();
  await expect(page.getByRole('group', { name: 'Garden' }).getByRole('button', { name: /Parent/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Expand Garden' }).click();
  await expect(entry(page, 'Parent')).toBeVisible();
  /* the filter shows matches in their group only */
  await page.getByLabel('Filter notes').fill('Task');
  await page.getByLabel('Filter notes').press('Tab');
  await expect(page.getByRole('group', { name: 'Garden' })).toHaveCount(0);
  await expect(entry(page, 'Task note')).toBeVisible();
});

test('the sidebar closes and opens again', async ({ app, page }) => {
  await openNotes(app, page, nested());
  await page.getByRole('button', { name: 'Collapse notes sidebar' }).click();
  await expect(page.getByRole('complementary', { name: 'Notes sidebar' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Open notes sidebar' }).click();
  await expect(page.getByRole('complementary', { name: 'Notes sidebar' })).toBeVisible();
});

test('collections: a new one is named in place, renamed in place, and deleting one keeps its notes', async ({ app, page }) => {
  await openNotes(app, page, nested());
  await page.getByRole('button', { name: 'Delete Garden' }).click();
  await expect(ask(page)).toContainText('"Garden" will be removed');
  await expect(ask(page)).toContainText('1 main page and the 2 pages inside them in it will move to Unsorted and will not be deleted');
  await ask(page).getByRole('button', { name: 'Cancel' }).click();
  expect(app.saved().collections.length).toBe(2);
  await page.getByRole('button', { name: 'Delete Garden' }).click();
  await ask(page).getByRole('button', { name: 'Delete collection' }).click();
  await expect.poll(() => app.saved().collections.map((c) => c.id)).toEqual(['c2']);
  expect(app.saved().notes.length).toBe(4);
  expect(app.saved().notes.every((n) => n.collection === '')).toBe(true);
  await page.getByRole('button', { name: 'New collection' }).click();
  await page.getByRole('textbox', { name: 'Collection name' }).fill('Fresh');
  await page.getByRole('textbox', { name: 'Collection name' }).press('Enter');
  await expect.poll(() => app.saved().collections.map((c) => c.name)).toEqual(['Empty one', 'Fresh']);
  await page.getByRole('button', { name: 'Rename Fresh' }).click();
  await page.getByRole('textbox', { name: 'Collection name' }).fill('Seeds');
  await page.getByRole('textbox', { name: 'Collection name' }).press('Enter');
  await expect.poll(() => app.saved().collections.map((c) => c.name)).toEqual(['Empty one', 'Seeds']);
  /* an empty name is not kept */
  await page.getByRole('button', { name: 'Rename Seeds' }).click();
  await page.getByRole('textbox', { name: 'Collection name' }).fill('');
  await page.getByRole('textbox', { name: 'Collection name' }).press('Enter');
  await expect.poll(() => app.saved().collections.map((c) => c.name)).toEqual(['Empty one', 'Untitled collection']);
});

test('an empty collection says so, and its + adds a note that goes into it', async ({ app, page }) => {
  await openNotes(app, page, nested());
  await expect(list(page).getByText('This collection is empty.')).toBeVisible();
  await page.getByRole('button', { name: 'Add a note to Empty one' }).click();
  await expect.poll(() => app.saved().notes.filter((n) => n.collection === 'c2').length).toBe(1);
  await expect(page.getByLabel('Title')).toHaveValue('Untitled');
});

test('with no notes at all, the page says so and offers a first note', async ({ app, page }) => {
  await app.desktop(workspace([]));
  await app.open('Notes.dc.html');
  await expect(list(page).getByText('No notes yet. Create your first note.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Note', exact: true })).toContainText('No notes yet');
  await list(page).getByRole('button', { name: 'New note' }).last().click();
  await expect(page.getByLabel('Title')).toHaveValue('Untitled');
  await expect(editor(page)).toHaveAttribute('data-placeholder', /type \//);
});

test('there is no toolbar when text is selected, and tags are no longer shown but stay stored', async ({ app, page }) => {
  await openNotes(app, page, workspace([note('n1', 'Plain', 'water the beds\n', { tags: ['garden'] })]));
  await page.getByText('water the beds').dblclick();
  await expect(page.locator('.nt-bar')).toHaveCount(0);
  await expect(page.getByPlaceholder(/Tags/)).toHaveCount(0);
  await page.getByLabel('Title').fill('Plain 2');
  await expect.poll(() => stored(app, 'n1').title).toBe('Plain 2');
  expect(stored(app, 'n1').tags).toEqual(['garden']);
});

test('a task shows every note linked to it, not only the notes whose first task it is', async ({ app, page }) => {
  await h.openTask(app, page, workspace([note('m', 'Shared note', 'seen from both tasks\n', { tasks: ['TASK-101', 'TASK-102'], task: 'TASK-101' })]), 'TASK-102');
  await expect(page.getByText('seen from both tasks')).toBeVisible();
});

test('the chosen collection, tasks and order survive a reload', async ({ app, page }) => {
  await openNotes(app, page, workspace([note('a', 'A', 'a\n', { tasks: ['TASK-101', 'TASK-102'], task: 'TASK-101' }), note('b', 'B', 'b\n')]));
  await expect(page.getByRole('group', { name: 'Properties' })).toContainText('TASK-102');
  await app.open('Notes.dc.html');
  expect(stored(app, 'a').tasks).toEqual(['TASK-101', 'TASK-102']);
});

test('a note with pages inside shows how many, and a note without shows nothing', async ({ app, page }) => {
  await openNotes(app, page, nested());
  await expect(entry(page, 'Parent').locator('[aria-label="1 page inside"]')).toHaveText('1');
  await expect(entry(page, 'Task note').locator('[aria-label$="inside"]')).toHaveCount(0);
});

test('the count is a rounded badge on a main page and a light plain number on a page inside', async ({ app, page }) => {
  await openNotes(app, page, nested());
  const look = (title) => entry(page, title).locator('[aria-label$="inside"]').evaluate((e) => ({ radius: getComputedStyle(e).borderTopLeftRadius, bg: getComputedStyle(e).backgroundColor }));
  const main = await look('Parent'), inner = await look('Alpha');
  expect(main.radius).not.toBe('0px');
  expect(main.bg).not.toBe('rgba(0, 0, 0, 0)');
  expect(inner.bg).toBe('rgba(0, 0, 0, 0)');
});

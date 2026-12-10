// User Story 5 of specs/002-lite-notion-note-page: [[Note title]] links and "Linked from".
const { test, expect } = require('./support/app');
const h = require('./support/editor');
const { note, workspace, editor, stored, openNotes } = h;

const list = (page) => page.getByRole('region', { name: 'Notes', exact: true });
const entry = (page, title) => list(page).locator('button[aria-current]').filter({ hasText: title });
const linked = (page) => page.getByRole('heading', { name: 'Linked from' }).locator('..');

const files = () => workspace([
  note('a', 'Plan', 'see [[Target]] and [[Nowhere]]\n', { updatedAt: '2026-01-05T00:00:00.000Z' }),
  note('c', 'Other', 'also [[target]]\n', { updatedAt: '2026-01-04T00:00:00.000Z' }),
  note('t', 'Target', 'the target\n', { updatedAt: '2026-01-03T00:00:00.000Z' }),
  note('lone', 'Lonely', 'nothing\n', { updatedAt: '2026-01-02T00:00:00.000Z' }),
]);

test('a link opens its note, and Linked from lists every note that links to it', async ({ app, page }) => {
  await openNotes(app, page, files());
  await editor(page).locator('.nt-note', { hasText: 'Target' }).click();
  await expect(page.getByLabel('Title')).toHaveValue('Target');
  await expect(linked(page).getByRole('button')).toHaveText(['Plan', 'Other']);
  await linked(page).getByRole('button', { name: 'Other' }).click();
  await expect(page.getByLabel('Title')).toHaveValue('Other');
});

test('a note nothing links to says so', async ({ app, page }) => {
  await openNotes(app, page, files());
  await entry(page, 'Lonely').click();
  await expect(linked(page).getByRole('status')).toContainText('No other note links here yet');
});

test('a link to a title two notes share opens the oldest', async ({ app, page }) => {
  await openNotes(app, page, workspace([
    note('src', 'Source', '[[Twin]]\n', { updatedAt: '2026-01-05T00:00:00.000Z' }),
    note('new', 'Twin', 'newer\n', { createdAt: '2026-01-04T00:00:00.000Z' }),
    note('old', 'Twin', 'older\n', { createdAt: '2026-01-01T00:00:00.000Z' }),
  ]));
  await editor(page).locator('.nt-note', { hasText: 'Twin' }).click();
  await expect(editor(page)).toContainText('older');
});

test('renaming a note updates Linked from, and never rewrites other notes', async ({ app, page }) => {
  await openNotes(app, page, files());
  await entry(page, 'Target').click();
  await page.getByLabel('Title').fill('Goal');
  await expect.poll(() => stored(app, 't').title).toBe('Goal');
  await expect(linked(page).getByRole('status')).toContainText('No other note links here yet');
  expect(stored(app, 'a').body).toBe('see [[Target]] and [[Nowhere]]\n');
  expect(stored(app, 'c').body).toBe('also [[target]]\n');
});

// Spec 006, story 2: Notes and Canvas collections are separate pages' lists.
const { test, expect } = require('./support/app');
const { workspace } = require('./support/editor');

const extra = { collSplit: 1, urgentBackfill: 1, collections: [{ id: 'cn', name: 'Only for notes' }], boardCollections: [{ id: 'cb', name: 'Only for boards' }], boards: [{ id: 'b1', name: 'A', task: '', collection: 'cb', els: [], links: [] }] };

test('a Notes collection is not on Canvas, and a Canvas collection is not on Notes', async ({ app, page }) => {
  await app.desktop(workspace([], extra));
  await app.open('Canvas.dc.html');
  await page.locator('.cv-svg').waitFor();
  await page.locator('.cv-boards-toggle').click();
  await expect(page.locator('.cv-boards')).toContainText('Only for boards');
  await expect(page.locator('.cv-boards')).not.toContainText('Only for notes');
  await app.open('Notes.dc.html');
  await expect(page.locator('.notes-side')).toContainText('Only for notes');
  await expect(page.locator('.notes-side')).not.toContainText('Only for boards');
});

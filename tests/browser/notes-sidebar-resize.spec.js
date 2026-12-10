// Spec 006, story 5: the Notes sidebar is widened by dragging its edge, floats above the notes, and is remembered.
const { test, expect } = require('./support/app');
const { workspace } = require('./support/editor');

const note = (id, title, extra) => Object.assign({ id, title, tags: [], task: '', tasks: [], parent: '', collection: '', pinned: false, body: 'Some words', createdAt: '2026-01-02T10:00:00.000Z', updatedAt: '2026-01-02T10:00:00.000Z' }, extra);
const open = async (app, page, notes = [note('n1', 'A note')], extra) => {
  await app.desktop(workspace(notes, extra));
  await app.open('Notes.dc.html');
  await page.locator('.notes-grip').waitFor({ state: 'attached' });
};
const grip = (page) => page.getByRole('separator', { name: 'Resize notes sidebar' });
const now = async (page) => parseInt(await grip(page).getAttribute('aria-valuenow'), 10);
const sideWidth = async (page) => Math.round((await page.locator('.notes-side').boundingBox()).width);
const dragBy = async (page, dx) => {
  const b = await grip(page).boundingBox(), y = b.y + 200, x = b.x + b.width / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx / 2, y); await page.mouse.move(x + dx, y); await page.mouse.up();
};

test('dragging the edge widens and narrows the sidebar within its limits', async ({ app, page }) => {
  await open(app, page);
  expect(await now(page)).toBe(288);
  await dragBy(page, 100);
  await expect.poll(() => now(page)).toBe(388);
  expect(await sideWidth(page)).toBeGreaterThan(380);
  await dragBy(page, -500);
  await expect.poll(() => now(page)).toBe(220);
  await dragBy(page, 2000);
  const max = parseInt(await grip(page).getAttribute('aria-valuemax'), 10);
  await expect.poll(() => now(page)).toBe(max);
  expect(max).toBeLessThanOrEqual(520);
});

test('a widened sidebar sits above the notes and does not move them', async ({ app, page }) => {
  await open(app, page);
  const main = page.locator('main.notes-main');
  const before = await main.boundingBox();
  await dragBy(page, 150);
  await expect.poll(() => now(page)).toBe(438);
  const after = await main.boundingBox();
  expect(Math.round(after.x)).toBe(Math.round(before.x));
  expect(Math.round(after.width)).toBe(Math.round(before.width));
  expect(await page.locator('.notes-slot').evaluate((e) => getComputedStyle(e).zIndex)).toBe('999');
  /* at a point of the notes area that the wider sidebar now covers, the sidebar is what is there */
  const covered = await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y).closest('.notes-slot'), { x: before.x + 60, y: before.y + 300 });
  expect(covered).toBe(true);
});

test('arrow keys, Home, End and Enter work, and the width is kept on reload', async ({ app, page }) => {
  await open(app, page);
  await grip(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => now(page)).toBe(304);
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
  await expect.poll(() => now(page)).toBe(272);
  await page.keyboard.press('Home');
  await expect.poll(() => now(page)).toBe(220);
  await page.keyboard.press('End');
  const max = parseInt(await grip(page).getAttribute('aria-valuemax'), 10);
  await expect.poll(() => now(page)).toBe(max);
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => now(page)).toBe(max - 16);
  await page.reload();
  await grip(page).waitFor({ state: 'attached' });
  expect(await now(page)).toBe(max - 16);
  await grip(page).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => now(page)).toBe(288);
});

test('a width saved for a bigger window is cut to fit a smaller one', async ({ app, page }) => {
  await open(app, page);
  await grip(page).focus(); await page.keyboard.press('End');
  const big = await now(page);
  await page.setViewportSize({ width: 900, height: 700 });
  await expect.poll(() => now(page)).toBe(450);
  expect(big).toBeGreaterThan(450);
});

test('the empty states still resize and stay readable', async ({ app, page }) => {
  await open(app, page, [], { collections: [{ id: 'c1', name: 'Empty one' }] });
  await dragBy(page, 120);
  await expect.poll(() => now(page)).toBe(408);
  await expect(page.getByText('This collection is empty', { exact: false })).toBeVisible();
  await expect(page.getByText('No notes yet', { exact: false }).first()).toBeVisible();
});

test('below 860 px the sidebar is stacked and there is no handle', async ({ app, page }) => {
  await page.setViewportSize({ width: 800, height: 700 });
  await open(app, page);
  await expect(page.locator('.notes-grip')).toBeHidden();
  expect((await page.locator('.notes-slot').boundingBox()).width).toBeGreaterThan(700);
});

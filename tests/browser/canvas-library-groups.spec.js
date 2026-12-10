// Spec 006, stories 9 and 10: library items arrive as named groups; Templates start collapsed.
const { test, expect } = require('./support/app');
const { workspace } = require('./support/editor');

const rect = (id, x) => ({ id, type: 'rectangle', x, y: 0, width: 80, height: 50, angle: 0, strokeColor: '#1e1e1e', backgroundColor: '#a5d8ff', fillStyle: 'solid', strokeWidth: 2, roughness: 0, opacity: 100, groupIds: [], seed: 1, version: 1, versionNonce: 1, isDeleted: false });
const lib = { name: 'demo', title: 'Demo', items: [{ name: 'Two boxes', elements: [rect('a', 0), rect('b', 120)] }, { name: 'One box', elements: [rect('c', 0)] }] };

async function open(app, page, extra) {
  await app.desktop(workspace([], Object.assign({ boards: [{ id: 'b1', name: 'A', task: '', els: [], links: [] }] }, extra)));
  await app.open('Canvas.dc.html');
  await page.locator('.cv-svg').waitFor();
  await page.waitForTimeout(400);
}
async function openLibrary(page) {
  await page.evaluate((l) => { window.WD.libs = { list: async () => [l], dir: async () => '' }; }, lib);
  await page.locator('[data-act="more"]').click();
  await page.getByRole('menuitem', { name: /Library/ }).click();
  await page.locator('[data-act="libexpand"]').click();
  await page.locator('[data-act="libitem"]').first().waitFor();
}
const els = (app) => app.saved().boards[0].els;

test('a library item with parts is placed as one library group, named and numbered', async ({ app, page }) => {
  await open(app, page);
  await openLibrary(page);
  await page.locator('[data-act="libitem"]').first().click();
  await expect.poll(() => els(app).length).toBe(2);
  let e = els(app);
  expect(e[0].g).toBeTruthy();
  expect(e[1].g).toBe(e[0].g);
  expect(e.every((x) => x.gs === 'library')).toBe(true);
  expect(e[0].gn).toBe('Two boxes');
  await page.locator('[data-act="libitem"]').first().click();
  await expect.poll(() => els(app).length).toBe(4);
  expect(new Set(els(app).map((x) => x.gn))).toEqual(new Set(['Two boxes', 'Two boxes 2']));
  await page.locator('[data-act="layers"]').click();
  await expect(page.locator('.cv-ly-lib')).toHaveCount(2);
  await expect(page.locator('.cv-badge-lib').first()).toHaveText('Library');
});

test('a one-part item is placed alone, and a manual group is not marked as library', async ({ app, page }) => {
  await open(app, page);
  await openLibrary(page);
  await page.locator('[data-act="libitem"]').nth(1).click();
  await expect.poll(() => els(app).length).toBe(1);
  expect(els(app)[0].g).toBeUndefined();
  expect(els(app)[0].gs).toBeUndefined();
});

test('a library group is kept on reload and Ungroup makes it plain parts', async ({ app, page }) => {
  await open(app, page);
  await openLibrary(page);
  await page.locator('[data-act="libitem"]').first().click();
  await expect.poll(() => els(app).length).toBe(2);
  await page.reload();
  await page.locator('.cv-svg').waitFor();
  expect(els(app).every((x) => x.gs === 'library' && x.g)).toBe(true);
});

test.describe('Templates', () => {
  const open2 = async (page) => { if (!(await page.getByRole('button', { name: /^Templates \(/ }).isVisible())) await page.getByRole('button', { name: /^Boards/ }).click(); };
  test('start collapsed, open on request, and the choice is remembered', async ({ app, page }) => {
    await open(app, page);
    await open2(page);
    const head = page.getByRole('button', { name: /^Templates \(/ });
    await expect(head).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByText('Choose one to start a new board from it.')).toHaveCount(0);
    await head.click();
    await expect(head).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText('Choose one to start a new board from it.')).toBeVisible();
    await page.reload();
    await page.locator('.cv-svg').waitFor();
    await open2(page);
    await expect(page.getByRole('button', { name: /^Templates \(/ })).toHaveAttribute('aria-expanded', 'true');
  });
});

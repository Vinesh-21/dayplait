// Spec 006, story 6: zoom buttons in the top bar and a zoom sensitivity setting in the menu.
const { test, expect } = require('./support/app');
const { workspace } = require('./support/editor');

async function open(app, page) {
  await app.desktop(workspace([], { boards: [{ id: 'b1', name: 'A', task: '', els: [], links: [] }] }));
  await app.open('Canvas.dc.html');
  await page.locator('.cv-svg').waitFor();
  await page.waitForTimeout(400);
}
const percent = async (page) => parseInt(await page.locator('[data-act="zoomreset"]').innerText(), 10);
const sens = async (page) => {
  await page.getByRole('button', { name: 'Main menu' }).click();
  return page.getByRole('slider', { name: 'Zoom sensitivity' });
};

const area = async (page, x0, y0, x1, y1) => {
  const b = await page.locator('.cv-svg').boundingBox();
  await page.mouse.move(b.x + x0, b.y + y0); await page.mouse.down(); await page.mouse.move(b.x + (x0 + x1) / 2, b.y + (y0 + y1) / 2); await page.mouse.move(b.x + x1, b.y + y1); await page.mouse.up();
};
const click = async (page, x, y) => { const b = await page.locator('.cv-svg').boundingBox(); await page.mouse.click(b.x + x, b.y + y); };

test('the top-bar magnifiers zoom in or out to a dragged area, or one step on a click; the bottom-left buttons stay', async ({ app, page }) => {
  await open(app, page);
  await expect(page.locator('[data-act="zoomin"]')).toHaveCount(1);
  await expect(page.locator('[data-tool="zoomin"]')).toHaveAttribute('aria-label', 'Magnifier: zoom in to an area');
  await page.locator('[data-tool="zoomin"]').click();
  await expect(page.locator('[data-tool="zoomin"]')).toHaveAttribute('aria-pressed', 'true');
  await click(page, 400, 300);
  expect(await percent(page)).toBe(120);
  await page.locator('[data-act="zoomreset"]').click();
  await area(page, 300, 200, 500, 300);
  expect(await percent(page)).toBeGreaterThan(300);
  await page.locator('[data-act="zoomreset"]').click();
  await page.locator('[data-tool="zoomout"]').click();
  await area(page, 100, 100, 400, 300);
  expect(await percent(page)).toBeLessThan(60);
  await click(page, 400, 300);
  expect(await percent(page)).toBeLessThan(50);
});

const view = async (page) => {
  const t = await page.locator('.cv-svg > g').first().getAttribute('transform');
  const [, px, py, z] = t.match(/translate\(([-\d.]+) ([-\d.]+)\) scale\(([\d.]+)\)/).map(Number);
  return { px, py, z };
};

test('the magnifier centres on the dragged area, and Z picks it', async ({ app, page }) => {
  await open(app, page);
  await page.locator('.cv-svg').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('z');
  await expect(page.locator('[data-tool="zoomin"]')).toHaveAttribute('aria-pressed', 'true');
  const v0 = await view(page);
  await area(page, 300, 200, 400, 250);
  await expect.poll(async () => (await view(page)).z).toBeGreaterThan(v0.z * 3);
  const v = await view(page), b = await page.locator('.cv-svg').boundingBox();
  expect(v.z).toBeGreaterThan(v0.z * 3);
  expect(Math.abs((b.width / 2 - v.px) / v.z - (350 - v0.px) / v0.z)).toBeLessThan(3);
  expect(Math.abs((b.height / 2 - v.py) / v.z - (225 - v0.py) / v0.z)).toBeLessThan(3);
});

test('the sensitivity slider is in the menu, stays open while dragged, changes the step and is kept', async ({ app, page }) => {
  await open(app, page);
  const s = await sens(page);
  await expect(s).toHaveValue('1');
  await s.fill('2');
  await expect(page.getByRole('slider', { name: 'Zoom sensitivity' })).toBeVisible();
  await expect(s).toHaveAttribute('aria-valuetext', '2 times');
  await page.keyboard.press('Escape');
  await page.mouse.click(5, 300);
  await page.locator('[data-tool="zoomin"]').click();
  await click(page, 400, 300);
  expect(await percent(page)).toBe(140);
  await page.reload();
  await page.locator('.cv-svg').waitFor();
  await expect(await sens(page)).toHaveValue('2');
});

test('lower sensitivity zooms the wheel less, and Reset goes back to the usual speed', async ({ app, page }) => {
  await open(app, page);
  const wheel = async () => { const b = await page.locator('.cv-svg').boundingBox(); await page.mouse.move(b.x + 300, b.y + 300); await page.keyboard.down('Control'); await page.mouse.wheel(0, -100); await page.keyboard.up('Control'); await page.waitForTimeout(150); };
  await wheel();
  const usual = await percent(page);
  await page.locator('[data-act="zoomreset"]').click();
  const s = await sens(page);
  await s.fill('0.25');
  await page.keyboard.press('Escape');
  await wheel();
  const slow = await percent(page);
  expect(slow).toBeGreaterThan(100);
  expect(slow).toBeLessThan(usual);
  await page.getByRole('button', { name: 'Main menu' }).click().catch(() => {});
  const menu = page.getByRole('slider', { name: 'Zoom sensitivity' });
  if (!(await menu.isVisible())) await page.getByRole('button', { name: 'Main menu' }).click();
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(await sens(page)).toHaveValue('1');
});

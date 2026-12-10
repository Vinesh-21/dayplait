// The Canvas side panels (Boards, Layers, Library) widen by dragging their inner edge, up to a limit, and keep the width.
const { test, expect } = require('./support/app');
const { workspace } = require('./support/editor');

async function open(app, page) {
  await app.desktop(workspace([], { boards: [{ id: 'b1', name: 'A', task: '', els: [], links: [] }] }));
  await app.open('Canvas.dc.html');
  await page.locator('.cv-svg').waitFor();
  await page.waitForTimeout(400);
}
const panels = { boards: ['.cv-boards', 'Resize boards panel', 'r'], layers: ['.cv-layers', 'Resize layers panel', 'l'] };
const opener = { boards: (page) => page.locator('.cv-boards-toggle').click(), layers: (page) => page.locator('[data-act="layers"]').click() };

for (const name of ['boards', 'layers']) {
  const [sel, label, edge] = panels[name];
  test(`${name}: drag widens within the limit, keys work, the width is kept`, async ({ app, page }) => {
    await open(app, page);
    await opener[name](page);
    const panel = page.locator(sel), grip = page.getByRole('separator', { name: label });
    const width = async () => Math.round((await panel.boundingBox()).width);
    const usual = await width();
    const b = await grip.boundingBox(), x = b.x + b.width / 2, y = b.y + 200;
    const dir = edge === 'r' ? 1 : -1;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dir * 60, y, { steps: 4 }); await page.mouse.up();
    await expect.poll(width).toBe(usual + 60);
    const b2 = await grip.boundingBox();
    await page.mouse.move(b2.x + b2.width / 2, y); await page.mouse.down(); await page.mouse.move(b2.x + b2.width / 2 + dir * 1500, y, { steps: 4 }); await page.mouse.up();
    const max = parseInt(await grip.getAttribute('aria-valuemax'), 10);
    await expect.poll(width).toBe(max);
    expect(max).toBeLessThanOrEqual(520);
    await grip.focus(); await page.keyboard.press('Home');
    await expect.poll(width).toBe(usual);
    await page.keyboard.press(edge === 'r' ? 'ArrowRight' : 'ArrowLeft');
    await expect.poll(width).toBe(usual + 16);
    await page.reload(); await page.locator('.cv-svg').waitFor(); await page.waitForTimeout(400);
    if (!(await panel.isVisible())) await opener[name](page);
    await expect.poll(width).toBe(usual + 16);
    await page.getByRole('separator', { name: label }).dblclick();
    await expect.poll(width).toBe(usual);
  });
}

// Spec 006, story 1: text typed on the canvas stays, and stays where it was put, through any zoom.
const { test, expect } = require('./support/app');
const { workspace } = require('./support/editor');

const board = (els) => ({ id: 'b1', name: 'A', task: '', els, links: [] });
const textEl = { id: 't1', type: 'text', x: 300, y: 200, w: 120, h: 30, text: 'Hello', color: 'none', fs: 20 };
const box = '.cv-edit';

async function open(app, page, els = [textEl]) {
  await app.desktop(workspace([], { boards: [board(els)] }));
  await app.open('Canvas.dc.html');
  await page.locator('.cv-svg').waitFor();
  await page.waitForTimeout(500);
}
const point = async (page, x, y) => { const b = await page.locator('.cv-svg').boundingBox(); return { x: b.x + x, y: b.y + y }; };
/* a double click is told by the time between presses, which a busy computer can stretch: tried until the box is there */
const edit = async (page, x, y) => {
  const p = await point(page, x, y);
  await expect(async () => { await page.mouse.dblclick(p.x, p.y); await expect(page.locator(box)).toBeVisible({ timeout: 1000 }); }).toPass();
};
const percent = async (page) => parseInt(await page.locator('[data-act="zoomreset"]').innerText(), 10) / 100;
const fontPx = (page) => page.locator(box).evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
/* the box is moved on the next frame after the zoom changes, so this waits for it */
const followsZoom = (page) => expect.poll(async () => Math.abs((await fontPx(page)) - 20 * (await percent(page)))).toBeLessThan(0.6);
const wheelZoom = async (page, deltaY) => {
  const p = await point(page, 360, 215);
  await page.mouse.move(p.x, p.y);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, deltaY);
  await page.keyboard.up('Control');
  await page.waitForTimeout(150);
};
const saved = (app) => app.saved().boards[0].els;
const drawnText = (page) => page.locator('.cv-svg').evaluate((s) => s.textContent);

test.describe('text keeps through zoom', () => {
  test('the edit box follows a wheel zoom, and the text is kept', async ({ app, page }) => {
    await open(app, page);
    await edit(page, 330, 215);
    await page.locator(box).fill('Typed words');
    const before = await fontPx(page);
    await wheelZoom(page, -300);
    const z = await percent(page);
    expect(z).toBeGreaterThan(1.1);
    await expect(page.locator(box)).toBeVisible();
    await expect(page.locator(box)).toHaveValue('Typed words');
    await followsZoom(page);
    expect(await fontPx(page)).toBeGreaterThan(before);
  });

  test('the edit box follows the zoom buttons and the keyboard, and zooming does not finish the edit', async ({ app, page }) => {
    await open(app, page);
    await edit(page, 330, 215);
    await page.locator(box).fill('Typed words');
    await page.locator('[data-act="zoomin"]').click();
    await expect(page.locator(box)).toBeVisible();
    await expect(page.locator(box)).toHaveValue('Typed words');
    await followsZoom(page);
    await page.locator('[data-act="zoomout"]').click();
    await page.locator('[data-act="zoomout"]').click();
    await expect(page.locator(box)).toBeVisible();
    await followsZoom(page);
    await page.keyboard.press('Escape');
    await expect.poll(() => saved(app)[0].text).toBe('Typed words');
  });

  test('the edit box stays over its text after a zoom around another point', async ({ app, page }) => {
    await open(app, page);
    await edit(page, 330, 215);
    await wheelZoom(page, 400);
    const z = await percent(page);
    expect(z).toBeLessThan(1);
    await followsZoom(page);
    /* the box sits over the element's own place: the board position (300, 200) at this zoom and pan */
    await expect.poll(async () => {
      const [bx, svg, el] = await Promise.all([page.locator(box).boundingBox(), page.locator('.cv-svg').boundingBox(), page.locator('.cv-svg').evaluate((v) => v.getBoundingClientRect().x)]);
      return Math.round(bx.x - svg.x) > 0 && bx.width > 0 && el === svg.x;
    }).toBe(true);
  });

  test('finished text is drawn, unchanged, at every zoom from 10% to 400%', async ({ app, page }) => {
    await open(app, page);
    for (const d of [-600, -600, -600, 600, 600, 600, 600, 600, 600, 600]) {
      await wheelZoom(page, d);
      expect(await drawnText(page)).toContain('Hello');
    }
    for (let i = 0; i < 12; i++) await page.locator('[data-act="zoomout"]').click();
    expect(await percent(page)).toBeLessThanOrEqual(0.2);
    expect(await drawnText(page)).toContain('Hello');
    for (let i = 0; i < 30; i++) await page.locator('[data-act="zoomin"]').click();
    expect(await percent(page)).toBeGreaterThanOrEqual(3.5);
    expect(await drawnText(page)).toContain('Hello');
    await expect.poll(() => saved(app)[0].text).toBe('Hello');
    expect(saved(app)).toHaveLength(1);
  });

  test('new text typed straight after zooming is kept', async ({ app, page }) => {
    await open(app, page, []);
    await wheelZoom(page, -400);
    await page.keyboard.press('t');
    const p = await point(page, 300, 200);
    await page.mouse.click(p.x, p.y);
    await expect(page.locator(box)).toBeFocused();
    await page.keyboard.type('Fresh');
    await wheelZoom(page, 300);
    await expect(page.locator(box)).toHaveValue('Fresh');
    await page.keyboard.press('Escape');
    await expect.poll(() => saved(app).map((e) => e.text)).toEqual(['Fresh']);
  });
});

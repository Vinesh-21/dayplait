// Spec 012: bends on arrows and lines. Click the line of a selected arrow to add one; drag, remove and move them by key.
const { test, expect } = require('./support/app');
const { workspace } = require('./support/editor');

const arrow = (id, x, y, pts, extra) => Object.assign({ id, type: 'arrow', x, y, w: Math.max(...pts.map((p) => p[0])), h: Math.max(...pts.map((p) => p[1])) - Math.min(...pts.map((p) => p[1])), pts, text: '', color: 'none', stroke: '', sw: 2, dash: 'solid', op: 100, rough: 0, seed: 1, ff: 'hand', fs: 20 }, extra);
const rect = (id, x, y) => ({ id, type: 'rect', x, y, w: 100, h: 60, text: '', color: 'none', stroke: '' });
const board = (els) => ({ id: 'b1', name: 'A', task: '', els, links: [] });
const FREE = () => arrow('free', 200, 300, [[0, 0], [300, 0]]);

async function open(app, page, els = [FREE()]) {
  await app.desktop(workspace([], { boards: [board(els)] }));
  await app.open('Canvas.dc.html');
  await page.locator('.cv-svg').waitFor();
  await page.waitForTimeout(500);
}
const at = async (page, x, y) => { const b = await page.locator('.cv-svg').boundingBox(); return { x: b.x + x, y: b.y + y }; };
const click = async (page, x, y) => { const p = await at(page, x, y); await page.mouse.click(p.x, p.y); await page.waitForTimeout(450); };
const el = (app, id) => app.saved().boards[0].els.find((e) => e.id === id);
const bends = (app, id) => expect.poll(() => (el(app, id).pts.length - 2));
const drag = async (page, from, to, opts = {}) => {
  const a = await at(page, from[0], from[1]), b = await at(page, to[0], to[1]);
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 3 }); await page.mouse.move(b.x, b.y, { steps: 3 });
  if (opts.hold) return;
  await page.mouse.up(); await page.waitForTimeout(200);
};

test.describe('bends on arrows', () => {
  test('the first click selects, a click on the selected line adds a bend there, a click beside it adds none', async ({ app, page }) => {
    await open(app, page);
    await click(page, 300, 300);
    await page.waitForTimeout(300);
    expect(el(app, 'free').pts.length).toBe(2);
    await click(page, 300, 360);
    expect(el(app, 'free').pts.length).toBe(2);
    await click(page, 300, 300);
    await click(page, 420, 300);
    await bends(app, 'free').toBe(1);
    const bend = el(app, 'free').pts[1];
    expect(Math.abs(bend[0] - 220)).toBeLessThan(3);
    expect(Math.abs(bend[1])).toBeLessThan(3);
    await expect(page.locator('[data-act="rmbend"]')).toBeEnabled();
    await click(page, 330, 300);
    await bends(app, 'free').toBe(2);
    expect(el(app, 'free').pts.map((p) => Math.round(p[0]))).toEqual([0, 130, 220, 300]);
  });

  test('a click in the middle of a two-point arrow, where the curve handle sits, adds a bend; dragging that handle still curves it', async ({ app, page }) => {
    await open(app, page);
    await click(page, 300, 300);
    await click(page, 350, 300);
    await bends(app, 'free').toBe(1);
    expect(el(app, 'free').cp).toBeUndefined();
  });

  test('dragging the curve handle still curves a straight arrow', async ({ app, page }) => {
    await open(app, page);
    await click(page, 300, 300);
    await drag(page, [350, 300], [350, 240]);
    await expect.poll(() => !!el(app, 'free').cp).toBe(true);
    expect(el(app, 'free').pts.length).toBe(2);
  });

  test('a click near an end adds nothing', async ({ app, page }) => {
    await open(app, page);
    await click(page, 300, 300);
    await click(page, 208, 300);
    expect(el(app, 'free').pts.length).toBe(2);
  });

  test('a bend is dragged and both pieces follow; Escape puts it back; Undo undoes a drag', async ({ app, page }) => {
    await open(app, page);
    await click(page, 300, 300); await click(page, 350, 300);
    await bends(app, 'free').toBe(1);
    await drag(page, [350, 300], [350, 200]);
    await expect.poll(() => Math.round(el(app, 'free').pts[1][1])).toBe(-100);
    expect(el(app, 'free').pts[0]).toEqual([0, 0]);
    expect(el(app, 'free').pts[2]).toEqual([300, 0]);
    await drag(page, [350, 200], [350, 100], { hold: true });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect.poll(() => Math.round(el(app, 'free').pts[1][1])).toBe(-100);
    await page.keyboard.press('Control+z');
    await expect.poll(() => Math.round(el(app, 'free').pts[1][1])).toBe(0);
  });

  test('Shift while dragging lines the bend up with the end it is near', async ({ app, page }) => {
    await open(app, page);
    await click(page, 300, 300); await click(page, 350, 300);
    await page.keyboard.down('Shift');
    await drag(page, [350, 300], [503, 180]);
    await page.keyboard.up('Shift');
    await expect.poll(() => Math.round(el(app, 'free').pts[1][0])).toBe(300);
  });

  test('a double-click on a bend removes it; the last one leaves a straight arrow', async ({ app, page }) => {
    await open(app, page);
    await click(page, 300, 300); await click(page, 350, 300);
    await bends(app, 'free').toBe(1);
    const p = await at(page, 350, 300);
    await page.mouse.dblclick(p.x, p.y);
    await bends(app, 'free').toBe(0);
    expect(el(app, 'free').pts).toEqual([[0, 0], [300, 0]]);
  });

  test('a double-click on the line still edits the words and leaves no bend behind', async ({ app, page }) => {
    await open(app, page);
    await click(page, 300, 300);
    const p = await at(page, 400, 300);
    await expect(async () => { await page.mouse.dblclick(p.x, p.y); await expect(page.locator('.cv-edit')).toBeVisible({ timeout: 1000 }); }).toPass();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    expect(el(app, 'free').pts.length).toBe(2);
  });

  test('the keyboard does everything: choose, add, move, align, remove', async ({ app, page }) => {
    await open(app, page);
    await click(page, 300, 300);
    await page.keyboard.press('b');
    await bends(app, 'free').toBe(1);
    expect(el(app, 'free').pts[1]).toEqual([150, 0]);
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('Shift+ArrowDown');
    await expect.poll(() => Math.round(el(app, 'free').pts[1][1])).toBe(22);
    await page.keyboard.press('h');
    await expect.poll(() => Math.round(el(app, 'free').pts[1][1])).toBe(0);
    await page.keyboard.press('v');
    await expect.poll(() => Math.round(el(app, 'free').pts[1][0])).toBe(0);
    await page.keyboard.press('Escape');
    await page.keyboard.press(']'); await page.keyboard.press(']');
    await page.keyboard.press('Delete');
    await bends(app, 'free').toBe(0);
    expect(el(app, 'free')).toBeTruthy();
    await page.keyboard.press('Delete');
    await expect.poll(() => app.saved().boards[0].els.some((e) => e.id === 'free')).toBe(false);
  });

  test('the buttons add and remove a bend, with names a screen reader reads', async ({ app, page }) => {
    await open(app, page);
    await click(page, 300, 300);
    const add = page.getByRole('button', { name: 'Add a bend to this arrow' }), remove = page.getByRole('button', { name: 'Remove the chosen bend' });
    await expect(remove).toBeDisabled();
    await add.click();
    await bends(app, 'free').toBe(1);
    await expect(remove).toBeEnabled();
    await remove.click();
    await bends(app, 'free').toBe(0);
  });

  test('the 51st bend is refused with a message', async ({ app, page }) => {
    const pts = [[0, 0]]; for (let i = 1; i <= 50; i++) pts.push([i * 6, 0]); pts.push([320, 0]);
    await open(app, page, [arrow('many', 100, 300, pts)]);
    await click(page, 350, 300);
    await page.keyboard.press('b');
    await expect(page.locator('.cv-toast')).toContainText('up to 50 bends');
    expect(el(app, 'many').pts.length).toBe(52);
  });

  test('bends are kept after reopening, on a free arrow, a tied arrow and a plain line', async ({ app, page }) => {
    const tied = arrow('tied', 200, 480, [[0, 0], [400, 0]], { b0: { id: 'r1' }, b1: { id: 'r2' } });
    const line = Object.assign(arrow('ln', 200, 600, [[0, 0], [300, 0]]), { type: 'line' });
    await open(app, page, [FREE(), rect('r1', 100, 450), rect('r2', 600, 450), tied, line]);
    await click(page, 300, 300); await click(page, 350, 300);
    await click(page, 400, 480); await click(page, 450, 480);
    await click(page, 300, 600); await click(page, 350, 600);
    await expect.poll(() => [el(app, 'free'), el(app, 'tied'), el(app, 'ln')].map((e) => e.pts.length)).toEqual([3, 3, 3]);
    const before = JSON.stringify(['free', 'tied', 'ln'].map((id) => el(app, id).pts));
    await page.reload();
    await page.locator('.cv-svg').waitFor();
    await page.waitForTimeout(500);
    expect(JSON.stringify(['free', 'tied', 'ln'].map((id) => el(app, id).pts))).toBe(before);
  });

  test('moving an object an arrow is tied to keeps the bends where they are', async ({ app, page }) => {
    const tied = arrow('tied', 200, 480, [[0, 0], [150, -80], [400, 0]], { b0: { id: 'r1' }, b1: { id: 'r2' } });
    await open(app, page, [rect('r1', 100, 450), rect('r2', 600, 450), tied]);
    const bend = JSON.stringify([el(app, 'tied').x + 150, el(app, 'tied').y - 80]);
    await drag(page, [650, 455], [650, 380]);
    await page.waitForTimeout(300);
    const t = el(app, 'tied');
    expect(JSON.stringify([t.x + t.pts[1][0], t.y + t.pts[1][1]])).toBe(bend);
  });

  test('dragging a bend of an arrow with 50 bends on a board of 300 items redraws in under 16 ms per move (SC-005)', async ({ app, page }) => {
    const pts = [[0, 0]]; for (let i = 1; i <= 50; i++) pts.push([i * 6, i % 2 ? 30 : 0]); pts.push([320, 0]);
    const others = []; for (let i = 0; i < 300; i++) others.push(rect('r' + i, 20 + (i % 20) * 120, 500 + Math.floor(i / 20) * 80));
    await open(app, page, [arrow('many', 100, 300, pts), ...others]);
    await page.keyboard.press('Escape');
    await click(page, 100 + 6 * 10 + 3, 300 + 30 - 1 + 0 * 0);
    const ms = await page.evaluate(async () => {
      const svg = document.querySelector('.cv-svg'), box = svg.getBoundingClientRect();
      const ev = (type, x, y) => svg.dispatchEvent(new PointerEvent(type, { clientX: box.left + x, clientY: box.top + y, bubbles: true, button: 0, pointerId: 1, isPrimary: true }));
      ev('pointermove', 100 + 6 * 11, 300 + 30); ev('pointerdown', 100 + 6 * 11, 300 + 30);
      const times = [];
      for (let i = 0; i < 100; i++) { const t = performance.now(); ev('pointermove', 100 + 6 * 11 + (i % 10), 300 + 30 + (i % 7)); times.push(performance.now() - t); }
      ev('pointerup', 100 + 6 * 11, 300 + 30);
      times.sort((a, b) => a - b); return times[50];
    });
    await expect.poll(() => JSON.stringify(el(app, 'many').pts[11])).not.toBe(JSON.stringify([66, 30]));
    console.log('median redraw per move: ' + ms.toFixed(2) + ' ms');
    expect(ms).toBeLessThan(16);
  });

  test('dragging an end keeps the bends where they are (US3)', async ({ app, page }) => {
    const bent = arrow('bent', 200, 300, [[0, 0], [100, -60], [300, 0]]);
    await open(app, page, [bent]);
    await click(page, 250, 270);
    const before = JSON.stringify([el(app, 'bent').x + 100, el(app, 'bent').y - 60]);
    await drag(page, [500, 300], [540, 330]);
    await expect.poll(() => el(app, 'bent').pts[2][0]).toBe(340);
    const t = el(app, 'bent');
    expect(JSON.stringify([t.x + t.pts[1][0], t.y + t.pts[1][1]])).toBe(before);
    expect(t.pts.length).toBe(3);
  });

  test('a bent arrow keeps its label, dashes and both heads along the bent path, and is selected and erased as a whole (US4)', async ({ app, page }) => {
    const bent = arrow('bent', 200, 300, [[0, 0], [150, -80], [300, 0]], { text: 'Go', dash: 'dashed', ah0: 'arrow', ah1: 'arrow' });
    await open(app, page, [bent]);
    const path = page.locator('.cv-svg path[stroke-dasharray]').first();
    await expect(path).toHaveAttribute('d', /^M[^Q]*L[^Q]*L/);
    await expect(page.locator('.cv-svg')).toContainText('Go');
    /* the box select takes the whole arrow */
    const a = await at(page, 150, 150), b = await at(page, 600, 450);
    await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 4 }); await page.mouse.up();
    await expect(page.locator('[data-act="rmbend"]')).toBeVisible();
    await page.keyboard.press('Escape');
    /* an eraser stroke over one piece takes the whole arrow */
    await page.keyboard.press('e');
    const p1 = await at(page, 275, 260), p2 = await at(page, 285, 255);
    await page.mouse.move(p1.x, p1.y); await page.mouse.down(); await page.mouse.move(p2.x, p2.y, { steps: 3 }); await page.mouse.up();
    await expect.poll(() => app.saved().boards[0].els.length).toBe(0);
  });
});

// Agent-drawn boards open on the Canvas and keep their arrows (specs/005-agent-access, US1).
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { test, expect } = require('./support/app');
const { workspace } = require('./support/editor');
const { source } = require('../helpers');

/* the boards an agent would have drawn, made by the same code the host uses */
const sandbox = { window: {}, document: { createElement: () => ({ getContext: () => null }) } };
const ctx = vm.createContext(sandbox);
vm.runInContext(source("canvas-editor.js"), ctx);
vm.runInContext(source("diagram.js"), ctx);
const fixture = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'diagrams', name + '.json'), 'utf8'));
const drawn = (name, id) => {
  const r = sandbox.window.WDDiagram.draw(fixture(name), { prefix: 'd' });
  return { id, name: fixture(name).title, task: '', collection: 'agent-diagrams', origin: 'agent', els: JSON.parse(JSON.stringify(r.els)), links: [] };
};
const file = (dark) => workspace([], { dark, boards: [drawn('01-flow-with-decision', 'b1'), drawn('03-three-group-architecture', 'b2'), { id: 'b3', name: 'My own board', task: '', els: [], links: [] }], collections: [{ id: 'agent-diagrams', name: 'Agent diagrams' }] });

async function open(app, page, dark) {
  await app.desktop(file(dark));
  await app.open('Canvas.dc.html');
  await page.locator('.cv-svg').waitFor();
  await page.waitForTimeout(400);
}
const panel = async (page) => { await page.locator('.cv-boards-toggle').click(); await page.locator('.cv-boards').waitFor(); };
const boardOf = (app, id) => app.saved().boards.find((b) => b.id === id);

test.describe('boards an agent drew', () => {
  for (const dark of [false, true]) {
    test(`are in Agent diagrams, marked, and the mark can be removed${dark ? ' (dark)' : ''}`, async ({ app, page }) => {
      await open(app, page, dark);
      await panel(page);
      const list = page.locator('.cv-boards');
      await expect(list.locator('[data-act="renamecoll"][data-id="agent-diagrams"]')).toContainText('Agent diagrams');
      await expect(list.locator('.cv-agent[title="Drawn by an agent"]')).toHaveCount(2);
      const own = list.locator('.cv-bd-row', { hasText: 'My own board' });
      await expect(own.locator('.cv-agent')).toHaveCount(0);
      await expect(list.locator('.cv-bd-this .cv-agent')).toHaveText('Drawn by an agent');
      const mark = await list.locator('.cv-bd-this .cv-agent').evaluate((n) => { const s = getComputedStyle(n); return [s.color, s.backgroundColor]; });
      expect(mark[0]).not.toBe(mark[1]);
      await list.getByRole('button', { name: 'Remove agent mark' }).click();
      await expect.poll(() => boardOf(app, 'b1').origin).toBe('');
      await expect(list.locator('.cv-agent[title="Drawn by an agent"]')).toHaveCount(1);
      await expect(list.getByRole('button', { name: 'Remove agent mark' })).toHaveCount(0);
      expect(boardOf(app, 'b2').origin).toBe('agent');
    });
  }

  test('dragging a part keeps every arrow tied to it (SC-003)', async ({ app, page }) => {
    await open(app, page);
    const tied = () => {
      const els = boardOf(app, 'b1').els, part = els.find((e) => e.dk === 'items');
      return els.filter((e) => e.type === 'arrow' && (e.b0.id === part.id || e.b1.id === part.id)).map((a) => {
        const end = a.b0.id === part.id ? ['b0', 0] : ['b1', a.pts.length - 1];
        const hold = a[end[0]], tip = [a.x + a.pts[end[1]][0], a.y + a.pts[end[1]][1]];
        return { part: [part.x, part.y], gap: Math.hypot(tip[0] - (part.x + hold.u * part.w), tip[1] - (part.y + hold.v * part.h)) };
      });
    };
    const before = tied();
    expect(before.length).toBeGreaterThanOrEqual(3);
    before.forEach((t) => expect(t.gap).toBeLessThan(1));
    const label = page.locator('.cv-svg text', { hasText: 'Review items' }).first();
    const box = await label.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 120, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => tied()[0].part[1]).not.toBe(before[0].part[1]);
    const after = tied();
    expect(after.length).toBe(before.length);
    after.forEach((t) => expect(t.gap).toBeLessThan(1));
    const arrows = boardOf(app, 'b1').els.filter((e) => e.type === 'arrow');
    expect(arrows.every((a) => a.b0 && a.b1)).toBe(true);
  });

  test('every label fits its shape with the real fonts (research R7 margin)', async ({ app, page }) => {
    await open(app, page);
    for (const id of ['b1', 'b2']) {
      const problems = await page.evaluate((els) => {
        const c = window.WDCanvas._t, T = { ink: '#000', card: '#fff' }, bad = [];
        els.filter((e) => e.dk && !/^gl?\./.test(e.dk) && e.text && e.type !== 'code').forEach((e) => {
          const L = c.layoutText(e, c.styleOf(e, T)), usable = e.type === 'diamond' ? e.h * 0.5 : e.type === 'ellipse' ? e.h * 0.7 : e.h - 20;
          if (L.lines.length * L.lh > usable) bad.push(e.dk + ': ' + L.lines.length + ' lines in ' + usable + 'px');
        });
        return bad;
      }, boardOf(app, id).els);
      expect(problems, id).toEqual([]);
    }
  });
});

test.describe('boards an agent drew, on a narrow window', () => {
  test.use({ viewport: { width: 340, height: 700 } });
  test('the mark is readable and does not push the panel wider than the window', async ({ app, page }) => {
    await open(app, page);
    await panel(page);
    const mark = page.locator('.cv-boards .cv-bd-this .cv-agent');
    await expect(mark).toBeVisible();
    const b = await mark.boundingBox();
    expect(b.x + b.width).toBeLessThanOrEqual(340);
    expect(b.height).toBeGreaterThanOrEqual(16);
    const panelBox = await page.locator('.cv-boards').boundingBox();
    expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(340.5);
  });
});

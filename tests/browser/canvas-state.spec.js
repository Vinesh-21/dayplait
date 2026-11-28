// The canvas must not act on state that has gone stale: after the data file changes elsewhere, after
// switching theme or board, and when a picture arrives late.
const { test, expect } = require('./support/app');
const { workspace, changeElsewhere } = require('./support/editor');
const f = require('./support/files');

const el = (id, type, x, y, w, h, text, extra) => Object.assign({ id, type, x, y, w, h, text: text || '', color: 'none' }, extra);
const board = (id, name, els) => ({ id, name, task: '', els, links: [] });
const textEl = (text) => el('t1', 'text', 300, 200, 120, 30, text, { fs: 20 });
const codeEl = (text) => el('c1', 'code', 250, 150, 320, 160, text, { lang: 'auto' });
const pause = (page) => page.waitForTimeout(500);

async function open(app, page, boards) {
  await app.desktop(workspace([], { boards }));
  await app.open('Canvas.dc.html');
  await page.locator('.cv-svg').waitFor();
  await pause(page);
}
/* double-clicks a point of the drawing, given in the board's own coordinates */
const point = async (page, x, y) => { const b = await page.locator('.cv-svg').boundingBox(); return { x: b.x + x, y: b.y + y }; };
/* The canvas tells a double click by the time between the two presses, which a busy test computer can
   stretch: tried again until the text box is there. */
const edit = async (page, x, y) => {
  const p = await point(page, x, y);
  await expect(async () => {
    await page.mouse.dblclick(p.x, p.y);
    await expect(page.locator('textarea.cv-edit, .cv-modal-wrap textarea')).toBeVisible({ timeout: 1000 });
  }).toPass();
};
const els = (app, id = 'b1') => app.saved().boards.find((b) => b.id === id).els;
const texts = (app, id) => els(app, id).map((e) => e.text);
const expectTexts = (app, expected, id) => expect.poll(() => texts(app, id)).toEqual(expected);
const elsewhere = async (app, page, change) => { await changeElsewhere(app, page, change); await pause(page); };
const unrelated = (d) => { d.notes.push({ id: 'x' + Math.random(), title: 'unrelated', tags: [], task: '', pinned: false, body: '', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }); };
const added = { id: 'n1', type: 'rect', x: 500, y: 350, w: 80, h: 60, text: 'added elsewhere', color: 'none' };
const undo = async (page) => { await page.locator('.cv').focus(); await page.keyboard.press('ControlOrMeta+z'); };

test.describe('editing while the data changes elsewhere', () => {
  for (const [what, change] of [['a note', unrelated], ['the same board', (d) => d.boards[0].els.push(added)]]) {
    test(`typed code is kept when ${what} changes`, async ({ app, page }) => {
      await open(app, page, [board('b1', 'A', [codeEl('old code')])]);
      await edit(page, 330, 220);
      await page.locator('.cv-modal-wrap textarea').fill('my new code');
      await elsewhere(app, page, change);
      await expect(page.locator('.cv-modal-wrap textarea')).toHaveValue('my new code');
      await page.locator('.cv-modal-wrap [data-m="save"]').click();
      await expect.poll(() => els(app)[0].text).toBe('my new code');
      expect(els(app)).toHaveLength(what === 'a note' ? 1 : 2);
    });
  }

  test('a code window left unchanged shows the newer code, and Save keeps it', async ({ app, page }) => {
    await open(app, page, [board('b1', 'A', [codeEl('old code')])]);
    await edit(page, 330, 220);
    await elsewhere(app, page, (d) => { d.boards[0].els[0].text = 'newer code'; });
    await expect(page.locator('.cv-modal-wrap textarea')).toHaveValue('newer code');
    await page.locator('.cv-modal-wrap [data-m="save"]').click();
    await expectTexts(app, ['newer code']);
  });

  test('code typed into a block removed elsewhere is not thrown away', async ({ app, page }) => {
    await open(app, page, [board('b1', 'A', [codeEl('old code')])]);
    await edit(page, 330, 220);
    await page.locator('.cv-modal-wrap textarea').fill('worth keeping');
    await elsewhere(app, page, (d) => { d.boards[0].els = []; });
    await page.locator('.cv-modal-wrap [data-m="save"]').click();
    await expectTexts(app, ['worth keeping']);
  });

  test('typed text is kept, and Undo removes only what was typed', async ({ app, page }) => {
    await open(app, page, [board('b1', 'A', [textEl('original')])]);
    await edit(page, 330, 214);
    await page.locator('textarea.cv-edit').fill('typed here');
    await elsewhere(app, page, (d) => { d.boards[0].els[0].text = 'changed elsewhere'; d.boards[0].els.push(added); });
    await expect(page.locator('textarea.cv-edit')).toHaveValue('typed here');
    await page.keyboard.press('Escape');
    await expectTexts(app, ['typed here', 'added elsewhere']);
    await undo(page);
    await expectTexts(app, ['changed elsewhere', 'added elsewhere']);
  });

  test('text left unchanged takes the newer words', async ({ app, page }) => {
    await open(app, page, [board('b1', 'A', [textEl('original')])]);
    await edit(page, 330, 214);
    await elsewhere(app, page, (d) => { d.boards[0].els[0].text = 'changed elsewhere'; });
    await expect(page.locator('textarea.cv-edit')).toHaveValue('changed elsewhere');
    await page.keyboard.press('Escape');
    await pause(page);
    expect(texts(app)).toEqual(['changed elsewhere']);
  });

  test('typing goes on after the reload, and text of a removed shape is not thrown away', async ({ app, page }) => {
    await open(app, page, [board('b1', 'A', [textEl('original')])]);
    await edit(page, 330, 214);
    await page.locator('textarea.cv-edit').fill('first');
    await elsewhere(app, page, (d) => { d.boards[0].els = [added]; });
    await page.locator('textarea.cv-edit').pressSequentially(' second');
    await page.keyboard.press('Escape');
    await expectTexts(app, ['added elsewhere', 'first second']);
  });

  test('a change to something else keeps the board\'s Undo history', async ({ app, page }) => {
    await open(app, page, [board('b1', 'A', [el('r1', 'rect', 300, 200, 150, 90, 'mine', { color: 'mint' })])]);
    const p = await point(page, 340, 220);
    await page.mouse.click(p.x, p.y);
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => els(app)[0].x).toBe(302);
    await elsewhere(app, page, unrelated);
    await undo(page);
    await expect.poll(() => els(app)[0].x).toBe(300);
  });

  for (const open2 of ['stays open', 'is not open']) {
    test(`Undo cannot remove what arrived from elsewhere while the board ${open2}`, async ({ app, page }) => {
      await open(app, page, [board('b2', 'B', [el('r1', 'rect', 300, 200, 150, 90, 'mine', { color: 'mint' })]), board('b1', 'A', [])]);
      const p = await point(page, 340, 220);
      await page.mouse.click(p.x, p.y);
      await page.keyboard.press('ArrowRight');
      await pause(page);
      const pick = async (id) => {
        const row = page.locator(`.cv-boards [data-act="board"][data-id="${id}"]`);
        if (!(await row.isVisible())) await page.locator('[data-act="boards"]').first().click();
        await row.click();
        await pause(page);
      };
      if (open2 === 'is not open') await pick('b1');
      await elsewhere(app, page, (d) => { d.boards.find((b) => b.id === 'b2').els.push(added); });
      if (open2 === 'is not open') await pick('b2');
      await undo(page);
      await pause(page);
      expect(texts(app, 'b2')).toEqual(['mine', 'added elsewhere']);
    });
  }
});

test('an edit to existing text can be undone and redone', async ({ app, page }) => {
  await open(app, page, [board('b1', 'A', [textEl('original')])]);
  await edit(page, 330, 214);
  await page.locator('textarea.cv-edit').fill('rewritten');
  await page.keyboard.press('Escape');
  await expectTexts(app, ['rewritten']);
  await undo(page);
  await expectTexts(app, ['original']);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expectTexts(app, ['rewritten']);
});

test.describe('after a switch between light and dark', () => {
  const LIGHT = ['#ffffff', '#f8f9fa', '#f5faff', '#fffce8', '#fdf8f6'];
  const DARK = ['#121212', '#161718', '#13171c', '#181605', '#1b1615'];
  const menu = (page) => page.evaluate(() => ({
    swatches: [...document.querySelectorAll('.cv-menu [data-act="bgcolor"]')].map((b) => b.getAttribute('data-bg')),
    chosen: [...document.querySelectorAll('.cv-menu [data-act="bgcolor"]')].findIndex((b) => b.classList.contains('on')),
    theme: [...document.querySelectorAll('.cv-menu [data-act="theme"].on')].map((b) => b.dataset.v),
    menus: document.querySelectorAll('.cv-menu').length,
  }));
  for (const way of ['its own buttons', 'the sidebar']) {
    test(`the open menu shows the new theme's backgrounds (by ${way})`, async ({ app, page }) => {
      await open(app, page, [board('b1', 'A', [])]);
      await page.locator('[data-act="mainmenu"]').click();
      await page.locator('.cv-menu [data-act="bgcolor"][data-v="2"]').click();
      expect((await menu(page)).swatches).toEqual(LIGHT);
      const swap = async (to) => {
        if (way === 'the sidebar') await page.getByRole('button', { name: to === 'dark' ? 'Dark mode' : 'Light mode' }).click();
        /* by keyboard, so that the focus can be followed in every browser */
        else { await page.locator(`.cv-menu [data-act="theme"][data-v="${to}"]`).focus(); await page.keyboard.press('Enter'); }
      };
      await swap('dark');
      await expect.poll(() => menu(page)).toEqual({ swatches: DARK, chosen: 2, theme: ['dark'], menus: 1 });
      await expect(page.locator('.cv')).toHaveCSS('background-color', 'rgb(19, 23, 28)');
      if (way === 'its own buttons') await expect(page.locator('.cv-menu [data-act="theme"][data-v="dark"]')).toBeFocused();
      await swap('light');
      await expect.poll(() => menu(page)).toEqual({ swatches: LIGHT, chosen: 2, theme: ['light'], menus: 1 });
    });
  }

  test('an open code window takes the new colours', async ({ app, page }) => {
    await open(app, page, [board('b1', 'A', [codeEl('let a = 1;')])]);
    await edit(page, 330, 220);
    const colours = () => page.evaluate(() => [document.querySelector('.cv-modal-wrap').style.getPropertyValue('--code-bg'), document.querySelector('.cv').style.getPropertyValue('--code-bg')]);
    await page.getByRole('button', { name: 'Dark mode' }).click();
    await expect.poll(async () => { const [inside, outside] = await colours(); return inside === outside && inside === '#282c34'; }).toBe(true);
  });
});

for (const [label, act, value] of [['edges', 'rough', '2'], ['font', 'ff', 'mono'], ['font size', 'fs', '36']]) {
  test(`the layer thumbnail follows a change of ${label}`, async ({ app, page }) => {
    await open(app, page, [board('b1', 'A', [el('r1', 'rect', 300, 200, 220, 130, 'Hi', { color: 'mint', rough: 0, ff: 'sans', fs: 20, seed: 5 })])]);
    await page.locator('[data-act="layers"]').first().click();
    const p = await point(page, 320, 215);
    await page.mouse.click(p.x, p.y);
    await pause(page);
    const thumb = () => page.locator('.cv-ly-thumb').innerHTML();
    const before = await thumb();
    await page.locator(`.cv-panel [data-act="${act}"][data-v="${value}"]`).click();
    await expect.poll(thumb).not.toBe(before);
  });
}

test.describe('a picture whose file arrives late', () => {
  const bytes = f.png(60, 40);
  const name = require('crypto').createHash('sha256').update(bytes).digest('hex') + '.png';
  const missing = (page) => page.evaluate(() => (document.querySelector('.cv-svg').textContent.match(/Image not found/g) || []).length);
  const start = async (app, page) => {
    await open(app, page, [board('b1', 'A', [el('i1', 'image', 300, 200, 120, 80, '', { asset: name })])]);
    await expect.poll(() => missing(page)).toBe(1);
    app.disk.images[name] = bytes.toString('base64');
  };

  test('shows when the data is loaded again', async ({ app, page }) => {
    await start(app, page);
    await elsewhere(app, page, (d) => { d.boards[0].name = 'A synced'; });
    await expect.poll(() => missing(page)).toBe(0);
  });

  test('shows when the window is returned to, with nothing else changed', async ({ app, page }) => {
    await start(app, page);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect.poll(() => missing(page)).toBe(0);
  });

  test('shows when a board file that carries it is imported', async ({ app, page }) => {
    await open(app, page, [board('b1', 'A', [el('i1', 'image', 300, 200, 120, 80, '', { asset: name })])]);
    await expect.poll(() => missing(page)).toBe(1);
    await page.locator('.cv-file').setInputFiles({ name: 'x.dayplait-board.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ type: 'dayplait-board', version: 1, els: [{ id: 'z', type: 'image', x: 10, y: 10, w: 60, h: 40, asset: name }], links: [], images: { [name]: bytes.toString('base64') } })) });
    await expect.poll(() => els(app).length).toBe(2);
    await expect.poll(() => missing(page)).toBe(0);
  });
});

test.describe('switching boards', () => {
  const two = () => [board('b2', 'B', [el('r1', 'rect', 300, 200, 150, 90, 'mine', { color: 'mint' })]), board('b1', 'A', [])];
  const pick = async (page, id) => {
    const row = page.locator(`.cv-boards [data-act="board"][data-id="${id}"]`);
    if (!(await row.isVisible())) await page.locator('[data-act="boards"]').first().click();
    await row.click();
    await pause(page);
  };
  const nudge = async (app, page) => {
    const p = await point(page, 340, 220);
    await page.mouse.click(p.x, p.y);
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => els(app, 'b2')[0].x).toBe(302);
    await pause(page);
  };

  for (const change of [false, true]) {
    test(`keeps a board's Undo history${change ? ' when only other things changed elsewhere' : ''}`, async ({ app, page }) => {
      await open(app, page, two());
      await nudge(app, page);
      await pick(page, 'b1');
      if (change) await elsewhere(app, page, (d) => { d.boards.find((b) => b.id === 'b1').els.push(added); unrelated(d); });
      await pick(page, 'b2');
      await undo(page);
      await expect.poll(() => els(app, 'b2')[0].x).toBe(300);
    });
  }

  test('says so when the board being typed on was removed elsewhere', async ({ app, page }) => {
    await open(app, page, [board('b2', 'B', [textEl('original')]), board('b1', 'A', [])]);
    await edit(page, 330, 214);
    await page.locator('textarea.cv-edit').fill('typed here');
    await changeElsewhere(app, page, (d) => { d.boards = d.boards.filter((b) => b.id !== 'b2'); });
    await expect(page.locator('.cv-toast')).toContainText('removed elsewhere');
    await expect(page.locator('textarea.cv-edit')).toHaveCount(0);
    await pause(page);
    expect(app.saved().boards.map((b) => b.id)).toEqual(['b1']);
    expect(els(app, 'b1')).toEqual([]);
  });
});

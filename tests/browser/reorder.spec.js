// User Story 5: moving blocks by the handle and by keyboard (acceptance scenarios 1 to 4, FR-006,
// FR-017, FR-020).
const { test, expect } = require('./support/app');
const h = require('./support/editor');
const f = require('./support/files');
const { note, workspace, editor, blocks, block, caret, stored, expectBody, openNotes, openTask, STAMP } = h;

const one = (body) => workspace([note('n1', 'Garden plan', body)]);
const handle = (page) => page.locator('.nt-handle');
const line = (page) => page.locator('.nt-drop');
const menu = (page) => page.locator('.nt-actions');
const pause = (page) => page.waitForTimeout(150);
const untouched = async (app, page, body) => { await pause(page); expect(stored(app, 'n1').body).toBe(body); expect(stored(app, 'n1').updatedAt).toBe(STAMP); };

/* shows the handle of a block and picks it up */
async function lift(page, from) {
  await from.hover({ position: { x: 20, y: 5 } });
  const box = await handle(page).boundingBox();
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  return at;
}
/* drags a block so that it lands before or after another */
async function drag(page, from, to, where = 'before') {
  await lift(page, from);
  const box = await to.boundingBox();
  await page.mouse.move(box.x + 40, where === 'before' ? box.y + 1 : box.y + box.height - 1, { steps: 8 });
  await expect(line(page)).toBeVisible();
  await page.mouse.up();
}

const PLAIN = 'alpha\n\nbravo\n\ncharlie\n';

test.describe('dragging (scenarios 1 to 3)', () => {
  test('a line shows where the block will land, and releasing moves it there', async ({ app, page }) => {
    await openNotes(app, page, one(PLAIN));
    await lift(page, block(page, 'charlie'));
    const top = await block(page, 'alpha').boundingBox();
    await page.mouse.move(top.x + 40, top.y + 1, { steps: 8 });
    await expect(line(page)).toBeVisible();
    const mark = await line(page).boundingBox();
    expect(Math.abs(mark.y - top.y)).toBeLessThan(8);
    await untouched(app, page, PLAIN);
    await page.mouse.up();
    await expect(line(page)).toHaveCount(0);
    await expectBody(app, 'n1', 'charlie\n\nalpha\n\nbravo\n');
    await expect(menu(page)).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+z');
    await expectBody(app, 'n1', PLAIN);
  });

  test('nested items move with their parent (scenario 2)', async ({ app, page }) => {
    const body = '- one\n  - under\n    - deeper\n- two\n- three\n';
    await openNotes(app, page, one(body));
    await drag(page, block(page, 'one'), block(page, 'three'), 'after');
    await expectBody(app, 'n1', '- two\n- three\n- one\n  - under\n    - deeper\n');
  });

  test('an item moved to the top loses its indent, and other blocks keep their text', async ({ app, page }) => {
    await openNotes(app, page, one('*  odd __spacing__\n    * child\n\nend\n'));
    await drag(page, block(page, 'child'), block(page, 'odd'), 'before');
    await expectBody(app, 'n1', '* child\n*  odd __spacing__\n\nend\n');
    await expect(block(page, 'child')).toHaveAttribute('data-depth', '1');
  });

  for (const [name, body, pick, expected] of [
    ['a heading', 'top\n\n## Head\n', 'Head', '## Head\n\ntop\n'],
    ['a to-do', 'top\n\n- [x] done\n', 'done', '- [x] done\n\ntop\n'],
    ['a quote', 'top\n\n>  said\n', 'said', '>  said\n\ntop\n'],
    ['a code block', 'top\n\n```js\n  let a;\n```\n', 'let a', '```js\n  let a;\n```\n\ntop\n'],
    ['a table', 'top\n\n|a|\n|-|\n', 'a', '|a|\n|-|\n\ntop\n'],
    ['a line shown as written', 'top\n\n#### small\n', 'small', '#### small\n\ntop\n'],
  ]) {
    test(`${name} moves with its stored text unchanged`, async ({ app, page }) => {
      await openNotes(app, page, one(body));
      await drag(page, blocks(page).last(), block(page, 'top'), 'before');
      await expectBody(app, 'n1', expected);
      await expect(blocks(page).first()).toContainText(pick);
    });
  }

  test('Escape changes nothing', async ({ app, page }) => {
    await openNotes(app, page, one(PLAIN));
    await lift(page, block(page, 'charlie'));
    const top = await block(page, 'alpha').boundingBox();
    await page.mouse.move(top.x + 40, top.y + 1, { steps: 5 });
    await page.keyboard.press('Escape');
    await expect(line(page)).toHaveCount(0);
    await page.mouse.up();
    await expect(menu(page)).toHaveCount(0);
    await expect(page.locator('.modal-dialog')).toHaveCount(0);
    await untouched(app, page, PLAIN);
  });

  test('releasing outside the note changes nothing', async ({ app, page }) => {
    await openNotes(app, page, one(PLAIN));
    await lift(page, block(page, 'charlie'));
    const heading = await page.locator('h1').first().boundingBox();
    await page.mouse.move(heading.x + 5, heading.y + 5, { steps: 8 });
    await expect(line(page)).toBeHidden();
    await page.mouse.up();
    await untouched(app, page, PLAIN);
  });

  test('a cancelled pointer changes nothing', async ({ app, page }) => {
    await openNotes(app, page, one(PLAIN));
    await lift(page, block(page, 'charlie'));
    const top = await block(page, 'alpha').boundingBox();
    await page.mouse.move(top.x + 40, top.y + 1, { steps: 5 });
    await handle(page).dispatchEvent('pointercancel', { pointerId: 1, bubbles: true });
    await expect(line(page)).toHaveCount(0);
    await page.mouse.up();
    await untouched(app, page, PLAIN);
  });

  test('the note scrolls when a block is held near the edge of the window', async ({ app, page }) => {
    await page.setViewportSize({ width: 1000, height: 600 });
    const body = Array.from({ length: 60 }, (_, i) => `line ${i}`).join('\n\n') + '\n';
    await openNotes(app, page, one(body));
    await block(page, 'line 0').scrollIntoViewIfNeeded();
    const where = () => block(page, 'line 0').evaluate((el) => el.getBoundingClientRect().top);
    await lift(page, block(page, 'line 0'));
    const before = await where();
    await page.mouse.move(600, 590, { steps: 5 });
    await expect.poll(where).toBeLessThan(before - 150);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await untouched(app, page, body);
  });
});

test.describe('the handle (FR-037)', () => {
  test('a press with little movement opens the block actions', async ({ app, page }) => {
    await openNotes(app, page, one(PLAIN));
    const at = await lift(page, block(page, 'bravo'));
    await page.mouse.move(at.x + 3, at.y + 3);
    await page.mouse.up();
    await expect(menu(page).getByRole('menuitem', { name: 'Edit as Markdown' })).toBeVisible();
    await menu(page).getByRole('menuitem', { name: 'Edit as Markdown' }).click();
    await expect(page.locator('.nt-source textarea')).toHaveValue('bravo');
    await expect(handle(page)).toBeHidden();
  });

  test('is a labelled button that opens the actions by keyboard', async ({ app, page }) => {
    await openNotes(app, page, one(PLAIN));
    await caret(block(page, 'bravo'), 'end');
    const button = page.getByRole('button', { name: 'Move block, or open its actions' });
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await untouched(app, page, PLAIN);
  });

  test('sits beside the line with the cursor, and beside the line under the mouse', async ({ app, page }) => {
    await openNotes(app, page, one(PLAIN));
    for (const text of ['charlie', 'alpha']) {
      await block(page, text).hover();
      const a = await handle(page).boundingBox(), b = await block(page, text).boundingBox();
      expect(Math.abs(a.y + a.height / 2 - (b.y + b.height / 2))).toBeLessThan(b.height);
      expect(a.x + a.width).toBeLessThanOrEqual(b.x + 1);
    }
  });

  test('is not offered in a read-only note', async ({ app, page }) => {
    await app.desktop(one(PLAIN));
    app.disk.failBackups = 'The disk is full';
    await app.open('Notes.dc.html');
    await block(page, 'bravo').hover();
    await expect(handle(page)).toBeHidden();
  });

  test('moves only within the note being edited on Tasks (several notes)', async ({ app, page }) => {
    await openTask(app, page, workspace([note('n1', 'First', 'a1\n\na2\n'), note('n2', 'Second', 'b1\n\nb2\n')]));
    await expect(handle(page)).toHaveCount(0);
    await page.locator('.nt-static').filter({ hasText: 'a1' }).click();
    await expect(handle(page)).toHaveCount(1);
    await drag(page, block(page, 'a2'), block(page, 'a1'), 'before');
    await expectBody(app, 'n1', 'a2\n\na1\n');
    expect(stored(app, 'n2').body).toBe('b1\n\nb2\n');
  });
});

test.describe('Alt + Up and Alt + Down (scenario 4)', () => {
  test('move the block and keep the cursor with it', async ({ app, page }) => {
    await openNotes(app, page, one(PLAIN));
    await caret(block(page, 'bravo'), 'end');
    await pause(page);
    await page.keyboard.press('Alt+ArrowUp');
    await page.keyboard.type('!');
    await expectBody(app, 'n1', 'bravo!\n\nalpha\n\ncharlie\n');
    await page.waitForTimeout(600);
    await page.keyboard.press('Alt+ArrowDown');
    await page.keyboard.press('Alt+ArrowDown');
    await page.keyboard.type('?');
    await expectBody(app, 'n1', 'alpha\n\ncharlie\n\nbravo!?\n');
  });

  test('do nothing at the top or bottom', async ({ app, page }) => {
    await openNotes(app, page, one(PLAIN));
    await caret(block(page, 'alpha'), 'end');
    await pause(page);
    await page.keyboard.press('Alt+ArrowUp');
    await caret(block(page, 'charlie'), 'end');
    await pause(page);
    await page.keyboard.press('Alt+ArrowDown');
    await untouched(app, page, PLAIN);
  });

  test('take an item\'s nested items, step over another item\'s, and undo exactly', async ({ app, page }) => {
    const body = '*  a\n    * a1\n*  b\n    * b1\n';
    await openNotes(app, page, one(body));
    await caret(blocks(page).nth(2), 'end');
    await pause(page);
    await page.keyboard.press('Alt+ArrowUp');
    await expectBody(app, 'n1', '*  b\n    * b1\n*  a\n    * a1\n');
    await page.keyboard.press('ControlOrMeta+z');
    await expectBody(app, 'n1', body);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expectBody(app, 'n1', '*  b\n    * b1\n*  a\n    * a1\n');
  });

  test('move a whole table from one of its cells, keeping the cell', async ({ app, page }) => {
    await openNotes(app, page, one('top\n\n| a |\n| --- |\n| x |\n'));
    await editor(page).locator('td').click({ position: { x: 60, y: 10 } });
    await pause(page);
    await page.keyboard.press('Alt+ArrowUp');
    await page.keyboard.type('y');
    await expectBody(app, 'n1', '| a |\n| --- |\n| xy |\n\ntop\n');
  });

  test('move a selected picture or divider, keeping it selected', async ({ app, page }) => {
    const bytes = f.png(40, 20);
    const name = require('crypto').createHash('sha256').update(bytes).digest('hex') + '.png';
    await app.desktop(one(`top\n\nmid\n\n![](Images/${name})\n`));
    app.disk.images[name] = bytes.toString('base64');
    await app.open('Notes.dc.html');
    await editor(page).locator('.nt-picture img').click();
    await pause(page);
    await page.keyboard.press('Alt+ArrowUp');
    await page.keyboard.press('Alt+ArrowUp');
    await expectBody(app, 'n1', `![](Images/${name})\n\ntop\n\nmid\n`);
    await expect(editor(page).locator('.ProseMirror-selectednode')).toHaveCount(1);
  });

  test('move every block a selection reaches', async ({ app, page }) => {
    await openNotes(app, page, one('one\n\ntwo\n\nthree\n'));
    await caret(block(page, 'one'), 'start');
    await pause(page);
    await block(page, 'two').click({ modifiers: ['Shift'] });
    await pause(page);
    await page.keyboard.press('Alt+ArrowDown');
    await expectBody(app, 'n1', 'three\n\none\n\ntwo\n');
  });
});

test.describe('an unclosed code block (quickstart 15)', () => {
  test('gets only its closing line when moved up', async ({ app, page }) => {
    await openNotes(app, page, one('first  \n\n```\ncode\n  more'));
    await caret(block(page, 'code'), 'end');
    await pause(page);
    await page.keyboard.press('Alt+ArrowUp');
    await expectBody(app, 'n1', '```\ncode\n  more\n```\n\nfirst  ');
  });
});

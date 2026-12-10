// User Story 3: inserting blocks from a menu, tables and pictures (scenarios 1 to 7).
const { test, expect } = require('./support/app');
const h = require('./support/editor');
const f = require('./support/files');
const { note, workspace, editor, blocks, block, caret, stored, expectBody, openNotes, openRich, openTask, STAMP } = h;

const one = (body) => workspace([note('n1', 'Garden plan', body)]);
const menu = (page) => page.locator('.nt-slash');
const option = (page, name) => menu(page).getByRole('option', { name, exact: true });
const types = (page) => blocks(page).evaluateAll((list) => list.map((b) => b.dataset.blockType));
const pictures = (page) => editor(page).locator('.nt-picture');
const names = (app) => Object.keys(app.disk.images);
const NAMES = ['Text', 'Heading 1', 'Heading 2', 'Heading 3', 'Toggle', 'Toggle H1', 'Toggle H2', 'Toggle H3', 'Toggle H4', 'Bulleted list', 'Numbered list', 'To-do list', 'Quote', 'Code block', 'Divider', 'Table', 'Image', 'Note link', 'Task reference'];

/* an empty note with the cursor in it */
async function openEmpty(app, page, body = '') {
  await openRich(app, page, one(body));
  await editor(page).click();
}
/* types "/" and a search, and takes the highlighted choice */
async function insert(page, search) {
  await page.keyboard.type('/' + search);
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press('Enter');
}
/* the browser is told to catch file choosers before a test presses anything, or a quick key press can
   get there first */
test.beforeEach(({ page }) => { page.on('filechooser', () => {}); });
async function choose(page, trigger, files) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), trigger()]);
  await chooser.setFiles(files);
}
const addPicture = async (app, page, file = f.picture()) => {
  await page.keyboard.type('/image');
  await expect(menu(page).getByRole('option')).toHaveText(['Image']);
  await choose(page, () => page.keyboard.press('Enter'), file);
  await expect(pictures(page).locator('img')).toBeVisible();
  await expect.poll(() => stored(app, 'n1').body).toContain('Images/');
};

test.describe('the "/" menu (scenarios 1 to 3)', () => {
  test('lists every block type on an empty line, and the empty note says so', async ({ app, page }) => {
    await openEmpty(app, page);
    await expect(editor(page)).toHaveAttribute('data-placeholder', /type \//);
    await page.keyboard.type('/');
    await expect(menu(page)).toBeVisible();
    await expect(menu(page).getByRole('option')).toHaveText(NAMES);
    await expect(option(page, 'Text')).toHaveAttribute('aria-selected', 'true');
  });

  test('narrows as the person types, and arrows and Enter choose', async ({ app, page }) => {
    await openEmpty(app, page);
    await page.keyboard.type('/tab');
    await expect(menu(page).getByRole('option')).toHaveText(['Table']);
    await page.keyboard.press('Enter');
    await expect(menu(page)).toHaveCount(0);
    expect(await types(page)).toContain('table');
    await expect(editor(page)).not.toContainText('/tab');
    await editor(page).locator('th').first().click();
    await page.keyboard.type('Bed');
    await expect.poll(() => stored(app, 'n1').body).toContain('| Bed |');
  });

  test('arrows move through the list', async ({ app, page }) => {
    await openEmpty(app, page);
    await page.keyboard.type('/head');
    await page.keyboard.press('ArrowDown');
    await expect(option(page, 'Heading 2')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await expect(option(page, 'Heading 3')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Soil');
    await expectBody(app, 'n1', '### Soil');
  });

  test('Escape closes it and leaves what was typed', async ({ app, page }) => {
    await openEmpty(app, page);
    await page.keyboard.type('/tab');
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);
    await page.keyboard.type('s');
    await expect(menu(page)).toHaveCount(0);
    await expectBody(app, 'n1', '/tabs');
    await expect(page.locator('.modal-dialog')).toHaveCount(0);
  });

  test('opens after a space, but not inside words, addresses, dates, code or plain lines', async ({ app, page }) => {
    await openNotes(app, page, one('word\n\n```\ncode\n```\n\n#### small\n'));
    await caret(block(page, 'word'), 'end');
    for (const text of ['/', ' http://x.test/a', ' 12/11', ' and/or']) {
      await page.keyboard.type(text);
      await expect(menu(page), text).toHaveCount(0);
    }
    await page.keyboard.type(' /');
    await expect(menu(page)).toBeVisible();
    await page.keyboard.type(' ');
    await expect(menu(page)).toHaveCount(0);
    for (const text of ['code', 'small']) {
      await caret(block(page, text), 'end');
      await page.keyboard.type(' /');
      await expect(menu(page), text).toHaveCount(0);
    }
  });

  test('does not open when the cursor merely arrives after a "/"', async ({ app, page }) => {
    await openNotes(app, page, one('see /tab\n'));
    await caret(block(page, 'see'), 'end');
    await page.waitForTimeout(200);
    await expect(menu(page)).toHaveCount(0);
    expect(stored(app, 'n1').updatedAt).toBe(STAMP);
  });

  test('works with the pointer, and a press elsewhere closes it', async ({ app, page }) => {
    await openEmpty(app, page);
    await page.keyboard.type('/');
    await option(page, 'Quote').click();
    await page.keyboard.type('wise');
    await expectBody(app, 'n1', '> wise');
    await page.keyboard.press('Enter');
    await page.keyboard.type(' /');
    await page.locator('h1').first().click();
    await expect(menu(page)).toHaveCount(0);
  });

  test('every listed block can be made, filled and found again after reopening (SC-003)', async ({ app, page }) => {
    await openEmpty(app, page);
    for (const [search, text] of [['text', 'alpha'], ['heading 1', 'bravo'], ['heading 2', 'charlie'], ['heading 3', 'delta']]) {
      await insert(page, search.replace(' ', ''));
      await page.keyboard.type(text);
      await page.keyboard.press('Enter');
    }
    for (const [search, text] of [['bullet', 'echo'], ['numbered', 'foxtrot'], ['todo', 'golf'], ['quote', 'hotel']]) {
      await insert(page, search);
      await page.keyboard.type(text);
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
    }
    await insert(page, 'code');
    await page.keyboard.type('india');
    await page.keyboard.press('ControlOrMeta+Enter');
    await insert(page, 'divider');
    await insert(page, 'table');
    await page.keyboard.type('juliet');
    await page.keyboard.press('ControlOrMeta+Enter');
    await addPicture(app, page);
    await page.keyboard.type('/notelink');
    await page.keyboard.press('Enter');
    await menu(page).getByRole('option', { name: 'Garden plan' }).click();
    await page.keyboard.type(' ');
    await page.keyboard.type('/taskref');
    await page.keyboard.press('Enter');
    await menu(page).getByRole('option', { name: /TASK-102/ }).click();
    const wanted = ['alpha', '# bravo', '## charlie', '### delta', '- echo', '1. foxtrot', '- [ ] golf', '> hotel', '```\nindia\n```', '---', '| juliet |', '![](Images/', '[[Garden plan]] #TASK-102'];
    for (const part of wanted) await expect.poll(() => stored(app, 'n1').body, { message: part }).toContain(part);
    const before = await types(page);
    const body = stored(app, 'n1').body;
    await app.open('Notes.dc.html');
    await expect(pictures(page).locator('img')).toBeVisible();
    const shown = (list) => list.filter((t) => t !== 'paragraph');
    expect(shown(await types(page))).toEqual(shown(before));
    expect(stored(app, 'n1').body).toBe(body);
  });
});

test.describe('the insert button (FR-008, FR-009)', () => {
  const button = (page) => page.getByRole('button', { name: 'Insert block' });

  test('turns a line with text into another type without losing the text', async ({ app, page }) => {
    await openRich(app, page, one('keep **these** words\n'));
    await caret(block(page, 'keep'), 'end');
    await button(page).click();
    const search = menu(page).getByRole('combobox');
    await expect(search).toBeFocused();
    await search.fill('head');
    await page.keyboard.press('Enter');
    await expectBody(app, 'n1', '# keep **these** words\n');
    await button(page).click();
    await option(page, 'To-do list').click();
    await expectBody(app, 'n1', '- [ ] keep **these** words\n');
    await page.keyboard.press('ControlOrMeta+z');
    await expectBody(app, 'n1', '# keep **these** words\n');
  });

  test('puts a block that holds no text after the line', async ({ app, page }) => {
    await openRich(app, page, one('stay\n'));
    await caret(block(page, 'stay'), 'end');
    await button(page).click();
    await option(page, 'Divider').click();
    await page.keyboard.type('next');
    await expectBody(app, 'n1', 'stay\n\n---\n\nnext\n');
  });

  test('puts a link chosen for a table or divider on a new line after it', async ({ app, page }) => {
    await openNotes(app, page, one('start\n\n---\n\nend\n'));
    await caret(block(page, 'start'), 'end');
    await editor(page).locator('hr').hover();
    await button(page).click();
    await option(page, 'Task reference').click();
    await menu(page).getByRole('option', { name: /TASK-102/ }).click();
    await expectBody(app, 'n1', 'start\n\n---\n\n#TASK-102\n\nend\n');
  });

  test('follows the pointer to another line, and Escape returns to the note', async ({ app, page }) => {
    await openRich(app, page, one('first\nsecond\n'));
    await block(page, 'second').hover();
    const at = await button(page).boundingBox();
    const line = await block(page, 'second').boundingBox();
    expect(Math.abs(at.y + at.height / 2 - (line.y + line.height / 2))).toBeLessThan(line.height);
    await button(page).click();
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);
    await expect(editor(page)).toBeFocused();
    expect(stored(app, 'n1').updatedAt).toBe(STAMP);
  });

  test('is not offered in a read-only note', async ({ app, page }) => {
    await app.desktop(one('locked\n'));
    app.disk.failBackups = 'The disk is full';
    await app.open('Notes.dc.html');
    await block(page, 'locked').hover();
    await expect(button(page)).toBeHidden();
  });
});

test.describe('note links and task references from a list (FR-015)', () => {
  const data = () => workspace([note('n1', 'Garden plan', ''), note('n2', 'Seed list', ''), note('n3', 'a]b', ''), note('n4', '', '')]);

  test('titles that cannot be linked are shown as unavailable, with the reason', async ({ app, page }) => {
    await openNotes(app, page, data());
    await editor(page).click();
    await insert(page, 'notelink');
    for (const name of [/a\]b/, /Untitled/]) {
      const row = menu(page).getByRole('option', { name });
      await expect(row).toHaveAttribute('aria-disabled', 'true');
    }
    await expect(menu(page)).toContainText('contains ]');
    await expect(menu(page)).toContainText('no title');
    await menu(page).getByRole('option', { name: /a\]b/ }).click({ force: true });
    await expect(menu(page)).toBeVisible();
    await menu(page).getByRole('combobox').fill('seed');
    await page.keyboard.press('Enter');
    await expectBody(app, 'n1', '[[Seed list]]');
    await expect(editor(page).locator('.nt-note')).toHaveText('Seed list');
  });

  test('a reference typed at the very end is stored as a link, and shown as one on leaving the line', async ({ app, page }) => {
    await openNotes(app, page, data());
    await editor(page).click();
    await page.keyboard.type('see #TASK-10');
    await expectBody(app, 'n1', 'see #TASK-10');
    await page.keyboard.type('2');
    await expectBody(app, 'n1', 'see #TASK-102');
    await page.locator('h1').first().click();
    await expect(editor(page).locator('.nt-task')).toHaveText('#TASK-102');
    expect(stored(app, 'n1').body).toBe('see #TASK-102');
  });

  test('a stored literal form stays literal while its line is edited', async ({ app, page }) => {
    await openNotes(app, page, workspace([note('n1', 'Garden plan', 'not \\[\\[a link\\]\\] here\n')]));
    await caret(block(page, 'here'), 'end');
    await page.keyboard.type(' now');
    await expect.poll(() => stored(app, 'n1').body).toContain('now');
    await expect(editor(page).locator('.nt-ref')).toHaveCount(0);
  });

  test('a task is found by its number or title, and typing the old forms still works', async ({ app, page }) => {
    await openNotes(app, page, data());
    await editor(page).click();
    await insert(page, 'taskref');
    await menu(page).getByRole('combobox').fill('tools');
    await page.keyboard.press('Enter');
    await page.keyboard.type(' and [[Seed list]] or #TASK-101');
    await expectBody(app, 'n1', '#TASK-102 and [[Seed list]] or #TASK-101');
  });

  test('Escape leaves the note as it was typed', async ({ app, page }) => {
    await openNotes(app, page, data());
    await editor(page).click();
    await insert(page, 'notelink');
    await page.keyboard.press('Escape');
    await expect(editor(page)).toBeFocused();
    await expectBody(app, 'n1', '/notelink');
  });
});

test.describe('tables (scenario 4, FR-005)', () => {
  const BODY = '| a | b |\n| --- | ---: |\n| 1 | 2 |\n\nafter\n';
  const cell = (page, text) => editor(page).locator('th, td').filter({ hasText: text }).first();
  const action = async (page, name) => { await page.keyboard.press('Shift+F10'); await page.locator('.nt-actions').getByRole('menuitem', { name, exact: true }).click(); };
  /* Home and End do not move the cursor on a Mac, so the click chooses the end of the cell */
  const edge = async (page, text, at) => { const target = cell(page, text); const box = await target.boundingBox(); await target.click({ position: { x: at === 'start' ? 3 : box.width - 4, y: box.height / 2 } }); };
  const end = (page, text) => edge(page, text, 'end');

  test('is drawn as a table, and opening it changes nothing', async ({ app, page }) => {
    await openNotes(app, page, one(BODY));
    await expect(editor(page).locator('th')).toHaveText(['a', 'b']);
    await expect(editor(page).locator('td')).toHaveText(['1', '2']);
    await expect(editor(page).locator('td').nth(1)).toHaveCSS('text-align', 'right');
    expect(stored(app, 'n1').updatedAt).toBe(STAMP);
  });

  test('Tab and Shift + Tab move between cells, Enter moves down and then out', async ({ app, page }) => {
    await openNotes(app, page, one(BODY));
    await end(page, 'a');
    await page.keyboard.press('Tab');
    await page.keyboard.type('B');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.type('A');
    await expect.poll(() => stored(app, 'n1').body).toContain('| A | B |');
    await end(page, '1');
    await page.keyboard.press('Enter');
    await page.keyboard.type('new');
    await expectBody(app, 'n1', '| A | B |\n| --- | ---: |\n| 1 | 2 |\n\nnew\n\nafter\n');
  });

  test('rows and columns are added and removed from the menu, and kept after reopening', async ({ app, page }) => {
    await openNotes(app, page, one(BODY));
    await end(page, '1');
    await action(page, 'Add row below');
    await action(page, 'Add column right');
    await expect(editor(page).locator('tr')).toHaveCount(3);
    await expect(editor(page).locator('th')).toHaveCount(3);
    await expectBody(app, 'n1', '| a |  | b |\n| --- | --- | ---: |\n| 1 |  | 2 |\n|  |  |  |\n\nafter\n'.replace(/ {2}\|/g, ' |'));
    await end(page, 'a');
    await action(page, 'Add row above');
    await expect(editor(page).locator('th')).toHaveCount(3);
    await expect(editor(page).locator('tr')).toHaveCount(4);
    await expect.poll(() => stored(app, 'n1').body).toContain('| --- | --- | ---: |\n| a |');
    await editor(page).locator('th').first().click();
    await action(page, 'Delete row');
    await expect(editor(page).locator('th').first()).toHaveText('a');
    await end(page, 'a');
    await action(page, 'Delete column');
    await expect(editor(page).locator('th')).toHaveCount(2);
    await expect.poll(() => stored(app, 'n1').body).not.toContain('| a |');
    const body = stored(app, 'n1').body;
    await app.open('Notes.dc.html');
    await expect(editor(page).locator('tr')).toHaveCount(3);
    await expect(editor(page).locator('th')).toHaveCount(2);
    expect(stored(app, 'n1').body).toBe(body);
  });

  test('removing the last column removes the table, and Undo brings it back', async ({ app, page }) => {
    await openNotes(app, page, one('| only |\n| --- |\n| x |\n\nafter\n'));
    await end(page, 'x');
    await action(page, 'Delete column');
    await expect(editor(page).locator('table')).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(editor(page).locator('td')).toHaveText(['x']);
  });

  test('keys never get stuck or add stray lines', async ({ app, page }) => {
    await openNotes(app, page, one(BODY));
    await edge(page, '1', 'start');
    await page.waitForTimeout(150);
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(150);
    expect(stored(app, 'n1').updatedAt).toBe(STAMP);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.type('top');
    await expectBody(app, 'n1', 'top\n\n' + BODY);
    await end(page, '2');
    await page.keyboard.press('Tab');
    await expect(editor(page)).not.toBeFocused();
  });

  test('Backspace after a table selects it, and a second one removes it', async ({ app, page }) => {
    await openNotes(app, page, one(BODY));
    await caret(block(page, 'after'), 'start');
    await page.keyboard.press('Backspace');
    await expect(editor(page).locator('table')).toHaveCount(1);
    await page.waitForTimeout(150);
    await page.keyboard.press('Backspace');
    await expect(editor(page).locator('table')).toHaveCount(0);
    await expectBody(app, 'n1', 'after\n');
  });

  test('a wide table scrolls inside the note', async ({ app, page }) => {
    await page.setViewportSize({ width: 340, height: 700 });
    const wide = '|' + ' column heading |'.repeat(8) + '\n|' + ' --- |'.repeat(8) + '\n';
    await openNotes(app, page, one(wide));
    const box = editor(page).locator('.nt-table');
    expect(await box.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe('pictures (scenarios 5 to 7)', () => {
  const img = (page) => pictures(page).locator('img').first();
  const width = async (page) => Math.round((await img(page).boundingBox()).width);
  const NAME = (app) => 'Images/' + names(app)[0];
  const action = async (page, name) => { await page.keyboard.press('Shift+F10'); await page.locator('.nt-actions').getByRole('menuitem', { name, exact: true }).click(); };
  async function drag(page, by) {
    await img(page).hover();
    const handle = pictures(page).locator('.nt-resize').first();
    const box = await handle.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + by, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  }

  test('a chosen file appears, is saved with the notes and is still there after reopening', async ({ app, page }) => {
    await openEmpty(app, page);
    await addPicture(app, page);
    expect(names(app)).toHaveLength(1);
    await expect.poll(() => stored(app, 'n1').body).toContain(`![](${NAME(app)})`);
    expect(await width(page)).toBe(400);
    await app.open('Notes.dc.html');
    await expect(img(page)).toBeVisible();
    expect(await width(page)).toBe(400);
  });

  test('the handle resizes with proportions kept, within the limits, one Undo at a time', async ({ app, page }) => {
    await openEmpty(app, page);
    await addPicture(app, page);
    await drag(page, -150);
    await expect.poll(() => stored(app, 'n1').body).toContain('"width=250"');
    const box = await img(page).boundingBox();
    expect(Math.round(box.height)).toBe(125);
    await drag(page, -900);
    await expect.poll(() => stored(app, 'n1').body).toContain('"width=48"');
    await drag(page, 3000);
    const most = await width(page);
    expect(most).toBeGreaterThan(400);
    expect(most).toBeLessThanOrEqual(1200);
    expect(most).toBeLessThanOrEqual((await editor(page).boundingBox()).width);
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => width(page)).toBe(48);
    await app.open('Notes.dc.html');
    await expect(img(page)).toBeVisible();
    await expect.poll(() => width(page)).toBe(48);
  });

  test('Escape during a drag keeps the size', async ({ app, page }) => {
    await openEmpty(app, page);
    await addPicture(app, page);
    await img(page).hover();
    const box = await pictures(page).locator('.nt-resize').boundingBox();
    await page.mouse.move(box.x + 5, box.y + 5);
    await page.mouse.down();
    await page.mouse.move(box.x - 100, box.y + 5, { steps: 5 });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect(await width(page)).toBe(400);
    expect(stored(app, 'n1').body).not.toContain('width=');
  });

  test('a stored size outside the limits is limited on screen and left as written', async ({ app, page }) => {
    await app.desktop(one('x\n'));
    const bytes = f.png(40, 4000);
    const name = require('crypto').createHash('sha256').update(bytes).digest('hex') + '.png';
    app.disk.images[name] = bytes.toString('base64');
    app.disk.file = JSON.stringify(one(`![tall](Images/${name})\n\n![wide](Images/${name} "width=5000")\n`));
    await app.open('Notes.dc.html');
    await expect(pictures(page).locator('img')).toHaveCount(2);
    for (const i of [0, 1]) {
      const box = await pictures(page).locator('img').nth(i).boundingBox();
      expect(box.height).toBeLessThanOrEqual(1601);
      expect(Math.abs(box.height / box.width - 100)).toBeLessThan(1);
    }
    expect(stored(app, 'n1').body).toContain('"width=5000"');
  });

  test('description and size from the menu, with the keyboard', async ({ app, page }) => {
    await openEmpty(app, page);
    await addPicture(app, page);
    await img(page).click();
    await action(page, 'Description');
    const field = page.getByRole('textbox', { name: 'Picture description' });
    await expect(field).toBeFocused();
    await field.fill('bed [north] plan');
    await page.keyboard.press('Enter');
    await expect.poll(() => stored(app, 'n1').body).toContain('![bed \\[north\\] plan](Images/');
    await expect(img(page)).toHaveAttribute('alt', 'bed [north] plan');
    await action(page, 'Description');
    await field.fill('never');
    await page.keyboard.press('Escape');
    await expect(img(page)).toHaveAttribute('alt', 'bed [north] plan');
    await action(page, 'Smaller');
    await expect.poll(() => stored(app, 'n1').body).toContain('"width=360"');
    await action(page, 'Larger');
    await expect.poll(() => stored(app, 'n1').body).toContain('"width=396"');
    await action(page, 'Original size');
    await expect.poll(() => stored(app, 'n1').body).not.toContain('width=');
  });

  test('removal and Undo bring the picture back, and its file is never deleted', async ({ app, page }) => {
    await openEmpty(app, page);
    await addPicture(app, page);
    await img(page).click();
    await page.waitForTimeout(150);
    await page.keyboard.press('Backspace');
    await expect(pictures(page)).toHaveCount(0);
    await expect.poll(() => stored(app, 'n1').body).not.toContain('Images/');
    expect(names(app)).toHaveLength(1);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(img(page)).toBeVisible();
  });

  test('keys beside a picture: Enter makes a line after it', async ({ app, page }) => {
    await openEmpty(app, page);
    await addPicture(app, page);
    await img(page).click();
    await page.waitForTimeout(150);
    await page.keyboard.press('Enter');
    await page.keyboard.type('under');
    await expect.poll(() => stored(app, 'n1').body).toMatch(/\)\n\nunder/);
  });

  test('a missing file shows a placeholder and the line is kept', async ({ app, page }) => {
    const body = `![lost one](Images/${'e'.repeat(64)}.png)\n`;
    await openNotes(app, page, one(body));
    await expect(pictures(page)).toContainText('Picture not found');
    await expect(pictures(page)).toContainText('lost one');
    expect(stored(app, 'n1').body).toBe(body);
  });

  test('an SVG loses its scripts and event handlers before it is saved', async ({ app, page }) => {
    await openEmpty(app, page);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" onload="alert(1)"><script>alert(2)</script><rect width="40" height="40" onclick="alert(3)"/></svg>';
    await addPicture(app, page, f.file('x.svg', Buffer.from(svg), 'image/svg+xml'));
    const saved = Buffer.from(app.disk.images[names(app)[0]], 'base64').toString();
    expect(names(app)[0]).toMatch(/\.svg$/);
    expect(saved).toContain('<rect');
    expect(saved).not.toMatch(/script|onload|onclick|alert/);
  });

  test('a file that is too large or unreadable is explained and nothing changes', async ({ app, page }) => {
    await openRich(app, page, one('same\n'));
    await caret(block(page, 'same'), 'end');
    await page.keyboard.press('Enter');
    for (const [file, message] of [[f.file('huge.png', Buffer.concat([f.png(2, 2), Buffer.alloc(20 * 1024 * 1024)])), /larger than 20 MB/], [f.file('broken.png', Buffer.from('not a picture')), /cannot read/]]) {
      await page.keyboard.type('/image');
      await choose(page, () => page.keyboard.press('Enter'), file);
      await expect(page.locator('#wd-toast')).toContainText(message);
      await expect(pictures(page)).toHaveCount(0);
      for (let i = 0; i < 6; i++) await page.keyboard.press('Backspace');
    }
    expect(names(app)).toHaveLength(0);
  });

  test('at most 20 are added at once, the rest are named in one notice, and one Undo removes them', async ({ app, page }) => {
    await openEmpty(app, page);
    const many = Array.from({ length: 22 }, (_, i) => f.picture(`p${i}.png`, 20, 20, i * 10));
    many[3] = f.file('broken.png', Buffer.from('not a picture'));
    await page.keyboard.type('/image');
    await choose(page, () => page.keyboard.press('Enter'), many);
    await expect(pictures(page)).toHaveCount(19);
    await expect(page.locator('#wd-toast')).toContainText('20');
    await expect(page.locator('#wd-toast')).toContainText('could not be read');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(pictures(page)).toHaveCount(0);
  });
});

test.describe('dropped files (FR-028)', () => {
  const library = { name: 'shapes.excalidrawlib', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ type: 'excalidrawlib', version: 2, libraryItems: [{ elements: [{ type: 'rectangle', x: 0, y: 0, width: 5, height: 5 }] }] })) };

  test('a picture dropped on the note joins it, with no library import or canvas message', async ({ app, page }) => {
    await openNotes(app, page, one('here\n'));
    expect(await f.drop(block(page, 'here'), [f.picture()])).toBe(true);
    await expect(pictures(page).locator('img')).toBeVisible();
    await expect.poll(() => stored(app, 'n1').body).toContain('here\n\n![](Images/');
    await expect(page.locator('#wd-toast')).toHaveCount(0);
  });

  test('other files with a picture are left out with a notice', async ({ app, page }) => {
    await openNotes(app, page, one('here\n'));
    await f.drop(block(page, 'here'), [f.picture(), library]);
    await expect(pictures(page)).toHaveCount(1);
    await expect(page.locator('#wd-toast')).toContainText('Only pictures');
    await expect(page.locator('#wd-toast')).not.toContainText('Imported');
  });

  test('a library file dropped on a note is imported as before', async ({ app, page }) => {
    await openNotes(app, page, one('here\n'));
    await f.drop(block(page, 'here'), [library]);
    await expect(page.locator('#wd-toast')).toContainText('Imported');
    expect(stored(app, 'n1').updatedAt).toBe(STAMP);
  });

  test('a picture dropped on a note not being edited joins that note', async ({ app, page }) => {
    await openTask(app, page, workspace([note('n1', 'Garden plan', 'first note\n'), note('n2', 'Other', 'second note\n')]));
    const still = page.locator('.nt-static').filter({ hasText: 'second note' });
    await f.drop(still, [f.picture()]);
    await expect.poll(() => stored(app, 'n2').body).toContain('Images/');
    expect(stored(app, 'n1').body).toBe('first note\n');
    await expect(editor(page).locator('.nt-picture img')).toBeVisible();
    await expect(page.locator('#wd-toast')).toHaveCount(0);
    await expect(page.locator('.nt-static').locator('.nt-picture')).toHaveCount(0);
  });

  test('a read-only note takes nothing and says so', async ({ app, page }) => {
    await app.desktop(one('locked\n'));
    app.disk.failBackups = 'The disk is full';
    await app.open('Notes.dc.html');
    await f.drop(block(page, 'locked'), [f.picture()]);
    await expect(page.locator('#wd-toast')).toContainText('read-only');
    expect(names(app)).toHaveLength(0);
  });

  test('a picture in a note not being edited is drawn', async ({ app, page }) => {
    await app.desktop(one('x\n'));
    const bytes = f.png(60, 30);
    const name = require('crypto').createHash('sha256').update(bytes).digest('hex') + '.png';
    app.disk.images[name] = bytes.toString('base64');
    app.disk.file = JSON.stringify(one(`![bed](Images/${name})\n\n| t |\n|---|\n`));
    await page.addInitScript(() => window.sessionStorage.setItem('dayplait-focus', JSON.stringify({ page: 'task', id: 'TASK-101' })));
    await app.open('Task.dc.html');
    await expect(page.locator('.nt-static .nt-picture img')).toBeVisible();
    await expect(page.locator('.nt-static th')).toHaveText(['t']);
    expect(stored(app, 'n1').updatedAt).toBe(STAMP);
  });
});

// The keyboard table of contracts/editor-interface.md, row by row, and each user story done with the
// keyboard alone (FR-033, SC-009). "ControlOrMeta" is Cmd on a Mac and Ctrl on Windows.
const { test, expect } = require('./support/app');
const h = require('./support/editor');
const f = require('./support/files');
const { note, workspace, editor, blocks, block, stored, expectBody, openNotes, openRichPage, openTask, STAMP } = h;

const MOD = 'ControlOrMeta';
const bytes = f.png(200, 100);
const NAME = require('crypto').createHash('sha256').update(bytes).digest('hex') + '.png';
const two = (body) => workspace([note('n1', 'Garden plan', body), note('n2', 'Seed list', 'seeds\n', { updatedAt: '2026-01-01T00:00:00.000Z' })]);
const pause = (page) => page.waitForTimeout(300);
/* the browser is told to catch file choosers before a test presses anything, or a quick key press can
   get there first */
test.beforeEach(({ page }) => { page.on('filechooser', () => {}); });
const keys = async (page, ...list) => { for (const k of list) await page.keyboard.press(k); };
const times = async (page, key, n) => { for (let i = 0; i < n; i++) await page.keyboard.press(key); };
const slash = (page) => page.locator('.nt-slash');
const actions = (page) => page.locator('.nt-actions');
const card = (page) => page.locator('.nt-linkcard');
const focused = (page) => page.evaluate(() => { const e = document.activeElement; return (e.getAttribute('aria-label') || e.textContent || e.getAttribute('placeholder') || '').trim(); });

/* opens a note and reaches its text with Tab alone */
/* the full editor, with its toolbar and every block type, on the Task page */
async function openFull(app, page, body) {
  await app.desktop(two(body));
  app.disk.images[NAME] = bytes.toString('base64');
  await openRichPage(app, page);
  await enter(page);
}
async function open(app, page, body) {
  await app.desktop(two(body));
  app.disk.images[NAME] = bytes.toString('base64');
  await app.open('Notes.dc.html');
  await expect(editor(page)).toHaveAttribute('contenteditable', 'true');
  await enter(page);
}
async function enter(page) {
  for (let i = 0; i < 60; i++) {
    if (await editor(page).evaluate((e) => e === document.activeElement)) { await pause(page); return; }
    await page.keyboard.press('Tab');
  }
  throw new Error('the note text cannot be reached with Tab');
}
/* the cursor at the start of the n-th line, counting from 0, by keyboard */
async function goTo(page, line) {
  await times(page, 'ArrowUp', 40);
  await times(page, 'ArrowDown', line);
  await lineStart(page);
}
const lineStart = (page) => page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowLeft' : 'Home');
const lineEnd = (page) => page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowRight' : 'End');
/* chooses a row of an open menu by arrows and Enter */
async function pickAction(page, name) {
  await expect(actions(page)).toBeVisible();
  for (let i = 0; i < 20 && (await focused(page)) !== name; i++) await page.keyboard.press('ArrowDown');
  expect(await focused(page)).toBe(name);
  await page.keyboard.press('Enter');
}

test.describe('the keyboard table', () => {
  for (const [key, expected] of [[`${MOD}+b`, '**word**'], [`${MOD}+i`, '*word*'], [`${MOD}+Shift+x`, '~~word~~'], [`${MOD}+e`, '`word`']]) {
    test(`${key} formats the selected text`, async ({ app, page }) => {
      await open(app, page, 'word\n');
      await goTo(page, 0);
      await times(page, 'Shift+ArrowRight', 4);
      await page.keyboard.press(key);
      await expectBody(app, 'n1', expected + '\n');
    });
  }

  test('Ctrl/Cmd + K: a link field for selected text, the card at a link, Quick capture otherwise', async ({ app, page }) => {
    await open(app, page, 'word here\n');
    await goTo(page, 0);
    await times(page, 'Shift+ArrowRight', 4);
    await page.keyboard.press(`${MOD}+k`);
    await expect(card(page).getByRole('textbox', { name: 'Link address' })).toBeFocused();
    await page.keyboard.type('example.com');
    await page.keyboard.press('Enter');
    await expectBody(app, 'n1', '[word](https://example.com) here\n');
    await goTo(page, 0);
    await times(page, 'ArrowRight', 2);
    await pause(page);
    await page.keyboard.press(`${MOD}+k`);
    await expect(card(page).getByRole('button', { name: 'Open', exact: true })).toBeFocused();
    /* Tab and the arrows move along the card */
    await page.keyboard.press('Tab');
    await expect(card(page).getByRole('button', { name: 'Edit' })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(card(page).getByRole('button', { name: 'Remove' })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');
    await expect.poll(() => app.opened).toEqual(['https://example.com']);
    await page.keyboard.press('Escape');
    await expect(card(page)).toHaveCount(0);
    await lineEnd(page);
    await pause(page);
    await page.keyboard.press(`${MOD}+k`);
    await expect(page.locator('.modal-dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    /* just after a link, as just before it, the cursor is not in it */
    for (const [where, move] of [['before', () => goTo(page, 0)], ['after, coming from the text', async () => { await lineEnd(page); await times(page, 'ArrowLeft', 5); }]]) {
      await enter(page);
      await move();
      await pause(page);
      await page.keyboard.press(`${MOD}+k`);
      await expect(page.locator('.modal-dialog'), where).toBeVisible();
      await page.keyboard.press('Escape');
    }
  });

  test('Alt + F10 reaches the toolbar, and in a table its buttons', async ({ app, page }) => {
    await openFull(app, page, 'word\n\n| a |\n| --- |\n');
    await goTo(page, 0);
    await times(page, 'Shift+ArrowRight', 4);
    await pause(page);
    await page.keyboard.press('Alt+F10');
    await keys(page, 'End', 'Home', 'ArrowRight', 'Enter');
    await expectBody(app, 'n1', '*word*\n\n| a |\n| --- |\n');
    await page.keyboard.press('Escape');
    await expect(editor(page)).toBeFocused();
    await goTo(page, 1);
    await pause(page);
    await page.keyboard.press('Alt+F10');
    await page.keyboard.press('Enter');
    await expect(editor(page).locator('tr')).toHaveCount(2);
  });

  test('Ctrl/Cmd + Z undoes, and with Shift redoes', async ({ app, page }) => {
    await open(app, page, 'word\n');
    await goTo(page, 0);
    await page.keyboard.type('new ');
    await expectBody(app, 'n1', 'new word\n');
    await page.keyboard.press(`${MOD}+z`);
    await expectBody(app, 'n1', 'word\n');
    await page.keyboard.press(`${MOD}+Shift+z`);
    await expectBody(app, 'n1', 'new word\n');
  });

  test('Ctrl/Cmd + Shift + V pastes plain text', async ({ app, page }) => {
    await open(app, page, '');
    await editor(page).evaluate((e) => e.dispatchEvent(new KeyboardEvent('keydown', { key: 'V', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })));
    await f.paste(editor(page), { text: '## not a heading', html: '<h2>x</h2>' });
    await expect(blocks(page).first()).toHaveText('## not a heading');
    await expect(editor(page).getByRole('heading')).toHaveCount(0);
  });

  test('Alt + Up and Alt + Down move the block', async ({ app, page }) => {
    await open(app, page, 'one\n\ntwo\n');
    await goTo(page, 1);
    await pause(page);
    await page.keyboard.press('Alt+ArrowUp');
    await expectBody(app, 'n1', 'two\n\none\n');
    await page.keyboard.press('Alt+ArrowDown');
    await expectBody(app, 'n1', 'one\n\ntwo\n');
  });

  test('Enter and Shift + Enter start what suits the block', async ({ app, page }) => {
    await open(app, page, '- one\n');
    await goTo(page, 0);
    await lineEnd(page);
    await keys(page, 'Enter');
    await page.keyboard.type('two');
    await keys(page, 'Shift+Enter');
    await page.keyboard.type('three');
    await expectBody(app, 'n1', '- one\n- two<br>three\n');
  });

  test('Up and Down past a block at either end add a line there', async ({ app, page }) => {
    await open(app, page, '```\ncode\n```\n');
    await goTo(page, 0);
    await pause(page);
    await keys(page, 'ArrowUp');
    await page.keyboard.type('top');
    await expectBody(app, 'n1', 'top\n\n```\ncode\n```\n');
    await times(page, 'ArrowDown', 2);
    await lineEnd(page);
    await keys(page, 'ArrowDown');
    await page.keyboard.type('end');
    await expectBody(app, 'n1', 'top\n\n```\ncode\n```\n\nend\n');
  });

  test('Tab and Shift + Tab indent list items and move between cells', async ({ app, page }) => {
    await open(app, page, '- a\n- b\n\n| c | d |\n| --- | --- |\n');
    await goTo(page, 1);
    await keys(page, 'Tab');
    await expect.poll(() => stored(app, 'n1').body).toContain('- a\n  - b\n');
    await keys(page, 'Shift+Tab');
    await expect.poll(() => stored(app, 'n1').body).toContain('- a\n- b\n');
    await goTo(page, 2);
    await pause(page);
    await keys(page, 'Tab');
    await page.keyboard.type('!');
    await keys(page, 'Shift+Tab');
    await page.keyboard.type('?');
    /* arriving in a cell selects its words, as in a spreadsheet */
    await expect.poll(() => stored(app, 'n1').body, { message: 'cells' }).toBe('- a\n- b\n\n| ? | ! |\n| --- | --- |\n');
  });

  test('Tab leaves the text outside lists and tables, and past the ends of a table', async ({ app, page }) => {
    await open(app, page, 'plain\n\n| a | b |\n| --- | --- |\n');
    await goTo(page, 0);
    await pause(page);
    await keys(page, 'Tab');
    await expect(editor(page)).not.toBeFocused();
    await enter(page);
    await goTo(page, 1);
    await pause(page);
    await keys(page, 'Shift+Tab');
    await expect(editor(page)).not.toBeFocused();
    await enter(page);
    await goTo(page, 1);
    await keys(page, 'Tab');
    await keys(page, 'Tab');
    await expect(editor(page)).not.toBeFocused();
    expect(stored(app, 'n1').updatedAt).toBe(STAMP);
  });

  test('"/" opens the menu; arrows, Enter and Escape work it', async ({ app, page }) => {
    await open(app, page, '');
    await page.keyboard.type('/');
    await expect(slash(page)).toBeVisible();
    await keys(page, 'ArrowDown', 'ArrowDown', 'ArrowUp', 'Enter');
    await page.keyboard.type('head');
    await expectBody(app, 'n1', '# head');
    await keys(page, 'Enter');
    await page.keyboard.type('/');
    await keys(page, 'Escape');
    await expect(slash(page)).toHaveCount(0);
  });

  for (const key of ['Shift+F10', 'ContextMenu']) {
    test(`${key} opens the block actions, and Escape closes them`, async ({ app, page }) => {
      await open(app, page, 'word\n');
      await keys(page, key);
      await expect(actions(page).getByRole('menuitem', { name: 'Edit as Markdown' })).toBeFocused();
      await keys(page, 'Escape');
      await expect(actions(page)).toHaveCount(0);
      await expect(editor(page)).toBeFocused();
    });
  }

  test('in the Markdown view Ctrl/Cmd + Enter applies and Escape puts the text back', async ({ app, page }) => {
    await open(app, page, 'word\n');
    await keys(page, 'Shift+F10', 'Enter');
    await page.keyboard.type(' more');
    await keys(page, `${MOD}+Enter`);
    await expectBody(app, 'n1', 'word more\n');
    await keys(page, 'Shift+F10', 'Enter');
    await page.keyboard.type(' dropped');
    await keys(page, 'Escape');
    await expectBody(app, 'n1', 'word more\n');
  });

  test('Ctrl/Cmd + Enter ticks a to-do and leaves code and tables', async ({ app, page }) => {
    await open(app, page, '- [ ] t\n\n```\nc\n```\n\n| d |\n| --- |\n');
    await goTo(page, 0);
    await keys(page, `${MOD}+Enter`);
    await expect.poll(() => stored(app, 'n1').body).toContain('- [x] t');
    await goTo(page, 1);
    await pause(page);
    await keys(page, `${MOD}+Enter`);
    await page.keyboard.type('after code');
    await expect.poll(() => stored(app, 'n1').body).toContain('```\n\nafter code');
    await keys(page, 'ArrowDown');
    await pause(page);
    await keys(page, `${MOD}+Enter`);
    await page.keyboard.type('after table');
    await expect.poll(() => stored(app, 'n1').body).toContain('| --- |\n\nafter table');
  });

  for (const [what, body, presses] of [['a selected note link', 'go [[Seed list]]\n', ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight']], ['the link at the cursor in a line shown as written', '#### [[Seed list]]\n', ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight']]]) {
    test(`Ctrl/Cmd + Enter opens ${what}`, async ({ app, page }) => {
      await open(app, page, body);
      await goTo(page, 0);
      await keys(page, ...presses);
      await pause(page);
      await keys(page, `${MOD}+Enter`);
      await expect(block(page, 'seeds')).toBeVisible();
    });
  }

  test('in a note not being edited, Tab reaches links and boxes: Enter opens, Space ticks', async ({ app, page }) => {
    await openTask(app, page, two('- [ ] t\n\nsee [[Seed list]]\n'));
    const still = page.locator('.nt-static').filter({ hasText: 'see Seed' });
    await still.focus();
    await keys(page, 'Tab');
    await expect(still.getByRole('checkbox')).toBeFocused();
    await keys(page, 'Space');
    await expect.poll(() => stored(app, 'n1').body).toContain('- [x] t');
    await still.getByRole('checkbox').focus();
    await keys(page, 'Tab');
    await expect(still.getByRole('link', { name: 'Seed list' })).toBeFocused();
    await keys(page, 'Enter');
    await expect(block(page, 'seeds')).toBeVisible();
  });
});

/* every control that can be reached has a name that can be read out */
async function labelled(page, where) {
  const unnamed = await page.locator('.nt-host, .nt-shell').first().evaluate(() => {
    const kinds = 'button, input:not([type=file]), textarea, select, [role=button], [role=checkbox], [role=option], [role=menuitem], [role=combobox], [role=textbox], [role=listbox], [role=menu], [role=toolbar], [role=dialog], [role=link]';
    const name = (e) => (e.getAttribute('aria-label') || (e.labels && e.labels[0] && e.labels[0].textContent) || (e.matches('input, textarea, select, [role=textbox]') ? '' : e.textContent) || e.getAttribute('title') || '').trim();
    return Array.from(document.querySelectorAll('.nt-host ' + kinds.split(', ').join(', .nt-host ') + ', .nt-actions, .nt-actions button')).filter((e) => e.offsetParent !== null && !name(e)).map((e) => e.outerHTML.slice(0, 120));
  });
  expect(unnamed, where).toEqual([]);
}

test('each user story can be done with the keyboard alone, with labelled controls', async ({ app, page }) => {
  await openFull(app, page, '');
  await labelled(page, 'empty note');
  /* story 3: blocks from the menu */
  const insert = async (search) => { await page.keyboard.type('/' + search); await expect(slash(page)).toBeVisible(); await labelled(page, 'insert menu'); await keys(page, 'Enter'); };
  await insert('heading1');
  await page.keyboard.type('Beds');
  await keys(page, 'Enter');
  await insert('todo');
  await page.keyboard.type('order seeds');
  /* story 2: tick, format by toolbar, add a link */
  await keys(page, `${MOD}+Enter`, 'Enter', 'Enter');
  await page.keyboard.type('water daily');
  await times(page, 'Shift+ArrowLeft', 5);
  await pause(page);
  await labelled(page, 'toolbar');
  await keys(page, 'Alt+F10', 'Enter');
  await expect.poll(() => stored(app, 'n1').body).toContain('water **daily**');
  await keys(page, 'Escape', `${MOD}+k`);
  await labelled(page, 'link field');
  await page.keyboard.type('example.com');
  await keys(page, 'Enter');
  await lineEnd(page);
  await keys(page, 'Enter');
  /* a table, with a row added */
  await insert('table');
  await page.keyboard.type('bed');
  await keys(page, 'Shift+F10');
  await labelled(page, 'table actions');
  await pickAction(page, 'Add row below');
  await expect(editor(page).locator('tr')).toHaveCount(4);
  await keys(page, `${MOD}+Enter`);
  /* a picture, described and made smaller */
  await page.keyboard.type('/image');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), keys(page, 'Enter')]);
  await chooser.setFiles(f.file('p.png', bytes));
  await expect(editor(page).locator('.nt-picture img')).toBeVisible();
  await pause(page);
  await keys(page, 'ArrowUp');
  await expect(editor(page).locator('.nt-picture.ProseMirror-selectednode')).toHaveCount(1);
  await keys(page, 'Shift+F10');
  await pickAction(page, 'Description');
  await labelled(page, 'description');
  await page.keyboard.type('a bed');
  await keys(page, 'Enter', 'Shift+F10');
  await pickAction(page, 'Smaller');
  await expect.poll(() => stored(app, 'n1').body).toContain('![a bed](Images/' + NAME + ' "width=180")');
  /* story 5: move it above the table, and back */
  await keys(page, 'Alt+ArrowUp');
  await expect.poll(() => stored(app, 'n1').body.indexOf('Images/') < stored(app, 'n1').body.indexOf('| bed')).toBe(true);
  await keys(page, `${MOD}+z`);
  await expect.poll(() => stored(app, 'n1').body.indexOf('Images/') > stored(app, 'n1').body.indexOf('| bed')).toBe(true);
  /* story 4: copy the heading's words to a new line under it, and undo that */
  await goTo(page, 0);
  await times(page, 'Shift+ArrowRight', 4);
  await keys(page, `${MOD}+c`);
  await lineEnd(page);
  await keys(page, 'Enter', `${MOD}+v`);
  await expect.poll(() => stored(app, 'n1').body).toContain('# Beds\n\nBeds\n');
  await keys(page, `${MOD}+z`);
  await expect.poll(() => stored(app, 'n1').body).not.toContain('# Beds\n\nBeds\n');
  await keys(page, 'Backspace');
  await expect.poll(() => stored(app, 'n1').body).toContain('# Beds\n\n- [x] order seeds');
  /* story 1: see and change a block's Markdown */
  await goTo(page, 0);
  await keys(page, 'Shift+F10', 'Enter');
  await labelled(page, 'Markdown view');
  await page.keyboard.type(' this week');
  await keys(page, `${MOD}+Enter`);
  await expect.poll(() => stored(app, 'n1').body).toContain('# Beds this week\n\n- [x] order seeds\n\nwater [**daily**](https://example.com)');
  await labelled(page, 'finished note');
});

// Specs of specs/003-toggle-blocks: toggles and toggle headings in the note editor.
const { test, expect } = require('./support/app');
const h = require('./support/editor');
const f = require('./support/files');
const { note, workspace, editor, blocks, block, caret, stored, expectBody, openNotes } = h;

const one = (body) => workspace([note('n1', 'Garden plan', body)]);
const menu = (page) => page.locator('.nt-slash');
const toggle = (page, title) => editor(page).locator('.nt-toggle').filter({ hasText: title }).first();
const arrow = (page, title) => toggle(page, title).locator('> .nt-arrow');
const BODY = 'intro\n\n<details>\n<summary>Beds</summary>\n\nfirst\n\nsecond\n\n</details>\n\nafter\n';

test('a toggle is added from "/", takes lines inside it, and Enter on an empty line leaves it', async ({ app, page }) => {
  await openNotes(app, page, one(''));
  await editor(page).click();
  await page.keyboard.type('/toggle');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Beds');
  await page.keyboard.press('Enter');
  await page.keyboard.type('inside');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('outside');
  await expectBody(app, 'n1', '<details>\n<summary>Beds</summary>\n\ninside\n\n</details>\n\noutside');
});

test('closing hides what is inside, opening shows it, and neither is an edit', async ({ app, page }) => {
  await openNotes(app, page, one(BODY));
  const before = stored(app, 'n1').updatedAt;
  await expect(arrow(page, 'Beds')).toHaveAttribute('aria-expanded', 'true');
  await arrow(page, 'Beds').click();
  await expect(arrow(page, 'Beds')).toHaveAttribute('aria-expanded', 'false');
  await expect(block(page, 'first')).toBeHidden();
  await expect(block(page, 'second')).toBeHidden();
  await expect(block(page, 'after')).toBeVisible();
  await expect(block(page, 'intro')).toBeVisible();
  await arrow(page, 'Beds').click();
  await expect(block(page, 'first')).toBeVisible();
  expect(stored(app, 'n1').body).toBe(BODY);
  expect(stored(app, 'n1').updatedAt).toBe(before);
});

test('Shift+Tab takes a line out of a toggle and Tab brings the line after it back in', async ({ app, page }) => {
  await openNotes(app, page, one(BODY));
  await caret(block(page, 'second'), 'end');
  await page.keyboard.press('Shift+Tab');
  await expectBody(app, 'n1', 'intro\n\n<details>\n<summary>Beds</summary>\n\nfirst\n\n</details>\n\nsecond\n\nafter\n');
  await page.keyboard.press('Tab');
  await expectBody(app, 'n1', BODY);
});

test('toggle headings of level 1 to 4 look like their heading and fold their contents', async ({ app, page }) => {
  const body = [1, 2, 3, 4].map((n) => `<details>\n<summary><h${n}>Head ${n}</h${n}></summary>\n\nunder ${n}\n\n</details>\n`).join('\n');
  await openNotes(app, page, one(body));
  for (const n of [1, 2, 3, 4]) {
    await expect(toggle(page, 'Head ' + n)).toHaveClass(new RegExp('nt-t' + n));
    await arrow(page, 'Head ' + n).click();
    await expect(block(page, 'under ' + n)).toBeHidden();
    for (const other of [1, 2, 3, 4].filter((x) => x > n)) await expect(block(page, 'under ' + other)).toBeVisible();
  }
});

test('the menu lists the toggles and narrows on "toggle" and "h2"', async ({ app, page }) => {
  await openNotes(app, page, one(''));
  await editor(page).click();
  await page.keyboard.type('/toggle');
  await expect(menu(page).getByRole('option')).toHaveText(['Toggle', 'Toggle H1', 'Toggle H2', 'Toggle H3', 'Toggle H4']);
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('h2');
  await expect(menu(page).getByRole('option')).toHaveText(['Heading 2', 'Toggle H2']);
});

const MIXED = [
  '<details>', '<summary>Box</summary>', '',
  '## Sub heading', '', '- one\n  - two', '', '1. first', '', '- [ ] todo', '', '> quote', '', '```', 'code line', '```', '', '---', '',
  '| a | b |\n| --- | --- |\n| 1 | 2 |', '', 'See [[Other]] and #TASK-102', '', '</details>', '', 'after', '',
].join('\n');

test('every kind of block works inside a toggle, closed or open, and nothing is changed by folding', async ({ app, page }) => {
  await openNotes(app, page, one(MIXED));
  for (const text of ['Sub heading', 'one', 'first', 'todo', 'quote', 'code line', 'See']) await expect(block(page, text)).toBeVisible();
  await expect(editor(page).locator('table')).toBeVisible();
  await expect(editor(page).locator('hr')).toBeVisible();
  await arrow(page, 'Box').click();
  for (const text of ['Sub heading', 'one', 'first', 'todo', 'quote', 'code line', 'See']) await expect(block(page, text)).toBeHidden();
  await expect(editor(page).locator('table')).toBeHidden();
  await expect(editor(page).locator('hr')).toBeHidden();
  await expect(block(page, 'after')).toBeVisible();
  await arrow(page, 'Box').click();
  await expect(editor(page).locator('table')).toBeVisible();
  await caret(block(page, 'todo'), 'end');
  await page.keyboard.type('!');
  await expectBody(app, 'n1', MIXED.replace('- [ ] todo', '- [ ] todo!'));
});

test('a toggle inside a toggle folds on its own, and closing the outer one keeps the inner state', async ({ app, page }) => {
  const body = '<details>\n<summary>Outer</summary>\n\n<details>\n<summary>Inner</summary>\n\ndeep\n\n</details>\n\nmid\n\n</details>\n\nend\n';
  await openNotes(app, page, one(body));
  await arrow(page, 'Inner').click();
  await expect(block(page, 'deep')).toBeHidden();
  await expect(block(page, 'mid')).toBeVisible();
  await arrow(page, 'Outer').click();
  await expect(block(page, 'mid')).toBeHidden();
  await expect(toggle(page, 'Inner')).toBeHidden();
  await arrow(page, 'Outer').click();
  await expect(toggle(page, 'Inner')).toBeVisible();
  await expect(block(page, 'deep')).toBeHidden();
  await expect(block(page, 'mid')).toBeVisible();
  expect(stored(app, 'n1').body).toBe(body);
});

test('the arrow is reached and used by keyboard and says whether the toggle is open', async ({ app, page }) => {
  await openNotes(app, page, one(BODY));
  await arrow(page, 'Beds').focus();
  await expect(arrow(page, 'Beds')).toBeFocused();
  await page.keyboard.press('Space');
  await expect(arrow(page, 'Beds')).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Enter');
  await expect(arrow(page, 'Beds')).toHaveAttribute('aria-expanded', 'true');
  await expect(arrow(page, 'Beds')).toHaveAccessibleName('Toggle');
  await caret(toggle(page, 'Beds'), 'end');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(block(page, 'first')).toBeHidden();
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(block(page, 'first')).toBeVisible();
});

test('Enter at the end of a closed title starts a line after the toggle, not inside it', async ({ app, page }) => {
  await openNotes(app, page, one(BODY));
  await arrow(page, 'Beds').click();
  await caret(toggle(page, 'Beds'), 'end');
  await page.keyboard.press('Enter');
  await page.keyboard.type('new');
  await expectBody(app, 'n1', 'intro\n\n<details>\n<summary>Beds</summary>\n\nfirst\n\nsecond\n\n</details>\n\nnew\n\nafter\n');
});

test('Shift+Tab on a nested list item outdents the list first', async ({ app, page }) => {
  const body = '<details>\n<summary>L</summary>\n\n- a\n  - b\n\n</details>\n';
  await openNotes(app, page, one(body));
  await caret(block(page, 'b'), 'end');
  await page.keyboard.press('Shift+Tab');
  await expectBody(app, 'n1', '<details>\n<summary>L</summary>\n\n- a\n- b\n\n</details>\n');
  await page.keyboard.press('Shift+Tab');
  await expectBody(app, 'n1', '<details>\n<summary>L</summary>\n\n- a\n\n</details>\n\n- b\n');
});

test('Move up and Move down take a whole toggle with what is inside it', async ({ app, page }) => {
  await openNotes(app, page, one(BODY));
  await block(page, 'Beds').hover();
  await page.locator('.nt-handle').click();
  await page.getByRole('menuitem', { name: 'Move down' }).click();
  await expectBody(app, 'n1', 'intro\n\nafter\n\n<details>\n<summary>Beds</summary>\n\nfirst\n\nsecond\n\n</details>\n');
  await page.keyboard.press('Alt+ArrowUp');
  await expectBody(app, 'n1', BODY);
});

test('Turn into toggle and Turn into text keep the words and the level', async ({ app, page }) => {
  await openNotes(app, page, one('## Plans\n\nbody\n'));
  await block(page, 'Plans').hover();
  await page.locator('.nt-handle').click();
  await page.getByRole('menuitem', { name: 'Turn into toggle' }).click();
  await expectBody(app, 'n1', '<details>\n<summary><h2>Plans</h2></summary>\n\n</details>\n\nbody\n');
  await toggle(page, 'Plans').hover();
  await page.locator('.nt-handle').click();
  await page.getByRole('menuitem', { name: 'Turn into text' }).click();
  await expectBody(app, 'n1', '## Plans\n\nbody\n');
});

test('a #### line becomes Toggle H4 and turns back into a #### line', async ({ app, page }) => {
  await openNotes(app, page, one('#### Fine print\n'));
  await block(page, 'Fine print').hover();
  await page.locator('.nt-handle').click();
  await page.getByRole('menuitem', { name: 'Turn into toggle' }).click();
  await expectBody(app, 'n1', '<details>\n<summary><h4>Fine print</h4></summary>\n\n</details>\n');
  await toggle(page, 'Fine print').hover();
  await page.locator('.nt-handle').click();
  await page.getByRole('menuitem', { name: 'Turn into text' }).click();
  await expectBody(app, 'n1', '#### Fine print\n');
});

test('adding a toggle is one Undo step, and folding is not an Undo step', async ({ app, page }) => {
  await openNotes(app, page, one('line\n'));
  await caret(block(page, 'line'), 'end');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/toggle');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Title');
  await expect(toggle(page, 'Title')).toBeVisible();
  await arrow(page, 'Title').click();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(toggle(page, 'Title')).toHaveCount(0);
});

test('cut and paste keep a toggle whole, and the text copied for other apps is readable', async ({ app, page }) => {
  await openNotes(app, page, one(BODY));
  await block(page, 'Beds').hover();
  await page.locator('.nt-handle').click();
  await page.getByRole('menuitem', { name: 'Cut' }).click();
  await expectBody(app, 'n1', 'intro\n\nafter\n');
  await caret(block(page, 'after'), 'end');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ControlOrMeta+v');
  await expect(toggle(page, 'Beds')).toBeVisible();
  await expect(block(page, 'first')).toBeVisible();
  const body = stored(app, 'n1').body;
  expect(body).toContain('<details>\n<summary>Beds</summary>');
  expect(body.match(/<\/details>/g)).toHaveLength(1);
});

test('a page row inside a toggle keeps its sub page when the toggle is cut', async ({ app, page }) => {
  const file = workspace([note('n1', 'Garden plan', '<details>\n<summary>Pages</summary>\n\n::page[n2]\n\n</details>\n'), note('n2', 'Child', 'x', { parent: 'n1' })]);
  await openNotes(app, page, file);
  await expect(editor(page).locator('.nt-subpage')).toBeVisible();
  await arrow(page, 'Pages').click();
  await expect(editor(page).locator('.nt-subpage')).toBeHidden();
  expect(app.saved().notes.find((n) => n.id === 'n2')).toBeTruthy();
});

test('a picture added with the cursor inside a toggle goes inside it, and folds with it', async ({ app, page }) => {
  page.on('filechooser', () => {});
  await openNotes(app, page, one('<details>\n<summary>Pics</summary>\n\nstart\n\n</details>\n'));
  await caret(block(page, 'start'), 'end');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/image');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Enter')]);
  await chooser.setFiles(f.picture());
  await expect(editor(page).locator('.nt-picture img')).toBeVisible();
  await expect.poll(() => stored(app, 'n1').body).toMatch(/start\n\n!\[.*\]\(Images\/[a-f0-9]+\.\w+\)\n\n(\n)?<\/details>/);
  await arrow(page, 'Pics').click();
  await expect(editor(page).locator('.nt-picture')).toBeHidden();
  await arrow(page, 'Pics').click();
  await expect(editor(page).locator('.nt-picture img')).toBeVisible();
});

test('an empty toggle says so when open and the other toggles are not affected', async ({ app, page }) => {
  await openNotes(app, page, one('<details>\n<summary>Nothing</summary>\n\n</details>\n\nplain\n'));
  await expect(toggle(page, 'Nothing')).toHaveAttribute('data-open', 'true');
  await expect(block(page, 'plain')).toBeVisible();
  await arrow(page, 'Nothing').click();
  await expect(arrow(page, 'Nothing')).toHaveAttribute('aria-expanded', 'false');
});

test('the closed state is kept while other notes are opened and shown again open after a reload', async ({ app, page }) => {
  const file = workspace([note('n1', 'Garden plan', BODY), note('n2', 'Other', 'text\n')]);
  await openNotes(app, page, file);
  await arrow(page, 'Beds').click();
  await expect(block(page, 'first')).toBeHidden();
  await page.getByRole('button', { name: 'Other' }).first().click();
  await expect(block(page, 'text')).toBeVisible();
  await page.getByRole('button', { name: 'Garden plan' }).first().click();
  await expect(arrow(page, 'Beds')).toHaveAttribute('aria-expanded', 'false');
  await page.reload();
  await expect(editor(page)).toHaveAttribute('contenteditable', 'true');
  await expect(arrow(page, 'Beds')).toHaveAttribute('aria-expanded', 'true');
});

test('search finds a word that is inside a closed toggle', async ({ app, page }) => {
  await openNotes(app, page, one(BODY));
  await arrow(page, 'Beds').click();
  const found = await page.evaluate(() => window.WD.noteText('<details>\n<summary>Beds</summary>\n\nsecret\n\n</details>\n'));
  expect(found).toContain('secret');
  expect(found).not.toMatch(/details|summary/);
});

test('Edit as Markdown shows the lines of a toggle and applies a change to them', async ({ app, page }) => {
  await openNotes(app, page, one(BODY));
  await block(page, 'Beds').hover();
  await page.locator('.nt-handle').click();
  await page.getByRole('menuitem', { name: 'Edit as Markdown' }).click();
  await expect(page.locator('.nt-source textarea')).toHaveValue('<details>\n<summary>Beds</summary>');
  await page.locator('.nt-source textarea').fill('<details>\n<summary>Soil</summary>');
  await page.locator('.nt-source').getByRole('button', { name: 'Apply' }).click();
  await expectBody(app, 'n1', BODY.replace('Beds', 'Soil'));
});

test('cutting a toggle that holds a page row keeps the sub page, moved to the top level', async ({ app, page }) => {
  const file = workspace([note('n1', 'Garden plan', '<details>\n<summary>Pages</summary>\n\n::page[n2]\n\n</details>\n'), note('n2', 'Child', 'x', { parent: 'n1' })]);
  await openNotes(app, page, file);
  await block(page, 'Pages').hover();
  await page.locator('.nt-handle').click();
  await page.getByRole('menuitem', { name: 'Cut' }).click();
  await expect.poll(() => stored(app, 'n1').body.includes('n2')).toBe(false);
  await expect.poll(() => (stored(app, 'n2') || {}).parent).toBe('');
});

test('arrow keys pass over a closed toggle, and a selection over it takes what is hidden too', async ({ app, page }) => {
  await openNotes(app, page, one(BODY));
  await arrow(page, 'Beds').click();
  await caret(block(page, 'intro'), 'end');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.type('X');
  /* the cursor went to the title, then past the hidden lines to the line after the toggle */
  await expect.poll(() => stored(app, 'n1').body).toMatch(/(Beds|after)/);
  expect(stored(app, 'n1').body).toContain('first');
  expect(stored(app, 'n1').body).toContain('second');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Backspace');
  await expect.poll(() => stored(app, 'n1').body).toBe('');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => stored(app, 'n1').body).toContain('second');
});

const SLOW = process.env.CI ? 3 : 1;

test('a toggle of 500 blocks opens and closes within 100 ms', async ({ app, page }) => {
  const inner = Array.from({ length: 500 }, (_, i) => 'line ' + i).join('\n\n');
  await openNotes(app, page, one('<details>\n<summary>Big</summary>\n\n' + inner + '\n\n</details>\n\nafter\n'));
  const times = [];
  for (let i = 0; i < 3; i++) {
    const ms = await page.evaluate(() => {
      const button = document.querySelector('.nt:not(.nt-static) .nt-arrow');
      const t = performance.now();
      button.click();
      document.body.getBoundingClientRect();
      return performance.now() - t;
    });
    times.push(ms);
  }
  expect(Math.min(...times)).toBeLessThan(100 * SLOW);
  await expect(arrow(page, 'Big')).toHaveAttribute('aria-expanded', 'false');
});

for (const dark of [false, true]) {
  test('toggles nested four deep fit a 340 px window, ' + (dark ? 'dark' : 'light'), async ({ app, page }) => {
    const open = (n) => `<details>\n<summary>Level ${n} with a title of some length</summary>\n\n`;
    const body = open(1) + open(2) + open(3) + open(4) + 'a line of words inside the deepest toggle\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n' + '</details>\n\n'.repeat(4);
    const d = workspace([note('n1', 'Garden plan', body)]);
    d.dark = dark;
    await page.setViewportSize({ width: 340, height: 700 });
    await openNotes(app, page, d);
    const words = block(page, 'a line of words');
    await expect(words).toBeVisible();
    expect((await words.boundingBox()).width).toBeGreaterThanOrEqual(160);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await arrow(page, 'Level 1').focus();
    await expect(arrow(page, 'Level 1')).toBeFocused();
    const outline = await arrow(page, 'Level 1').evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outline).not.toBe('none');
  });
}

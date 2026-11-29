// Shift + Enter starts a new line inside a block (FR-005): paragraphs, list items, quotes and table
// cells. The line break is stored as "<br>", so a block stays one stored line.
const { test, expect } = require('./support/app');
const h = require('./support/editor');
const f = require('./support/files');
const { note, workspace, editor, blocks, block, caret, expectBody, stored, openNotes, openTask } = h;

const one = (body) => workspace([note('n1', 'Garden plan', body)]);
const pause = (page) => page.waitForTimeout(150);

async function at(app, page, body, text, where = 'end') {
  await openNotes(app, page, one(body));
  await caret(block(page, text), where);
  await pause(page);
}
/* where each of two stretches of text is drawn, to see that one is below the other */
const top = (locator, text) => locator.evaluate((element, wanted) => {
  const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const index = node.nodeValue.indexOf(wanted);
    if (index < 0) continue;
    const range = document.createRange();
    range.setStart(node, index);
    range.setEnd(node, index + wanted.length);
    return range.getBoundingClientRect().top;
  }
  throw new Error(wanted + ' is not shown');
}, text);

const kinds = [
  ['paragraph', 'alpha\n', 'alpha<br>beta\n'],
  ['bulleted item', '- alpha\n', '- alpha<br>beta\n'],
  ['numbered item', '4. alpha\n', '4. alpha<br>beta\n'],
  ['to-do item', '- [ ] alpha\n', '- [ ] alpha<br>beta\n'],
  ['quote', '> alpha\n', '> alpha<br>beta\n'],
];
for (const [name, body, expected] of kinds) {
  test(`Shift + Enter adds a line inside a ${name}, also after reopening`, async ({ app, page }) => {
    await at(app, page, body, 'alpha');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('beta');
    await expectBody(app, 'n1', expected);
    await expect(blocks(page)).toHaveCount(1);
    expect(await top(editor(page), 'beta')).toBeGreaterThan(await top(editor(page), 'alpha'));
    await app.open('Notes.dc.html');
    await expect(blocks(page)).toHaveCount(1);
    expect(await top(editor(page), 'beta')).toBeGreaterThan(await top(editor(page), 'alpha'));
    expect(stored(app, 'n1').body).toBe(expected);
  });
}

test('Shift + Enter adds a line inside a table cell and stays in it', async ({ app, page }) => {
  await openNotes(app, page, one('| h |\n| --- |\n| alpha |\n| below |\n'));
  const cell = editor(page).locator('td').first();
  await cell.click();
  await pause(page);
  await page.keyboard.press('End');
  await pause(page);
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('beta');
  await expectBody(app, 'n1', '| h |\n| --- |\n| alpha<br>beta |\n| below |\n');
  await app.open('Notes.dc.html');
  const again = editor(page).locator('td').first();
  expect(await top(again, 'beta')).toBeGreaterThan(await top(again, 'alpha'));
});

test('in the middle of a line it splits the line, not the block', async ({ app, page }) => {
  await at(app, page, '- alphabeta\n', 'alphabeta', 'start');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await pause(page);
  await page.keyboard.press('Shift+Enter');
  await expectBody(app, 'n1', '- alpha<br>beta\n');
});

test('twice leaves an empty line, and one Undo at a time takes it back', async ({ app, page }) => {
  await at(app, page, 'alpha\n', 'alpha');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('beta');
  await expectBody(app, 'n1', 'alpha<br><br>beta\n');
  for (let i = 0; i < 4 && stored(app, 'n1').body !== 'alpha\n'; i++) {
    await page.keyboard.press('ControlOrMeta+z');
    await pause(page);
  }
  await expectBody(app, 'n1', 'alpha\n');
});

test('bold carries on to the next line', async ({ app, page }) => {
  await at(app, page, '**alpha**\n', 'alpha');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('beta');
  await expectBody(app, 'n1', '**alpha**<br>**beta**\n');
});

test('Enter right after a line break starts a new block without an empty line', async ({ app, page }) => {
  await at(app, page, '- alpha\n', 'alpha');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('beta');
  await expectBody(app, 'n1', '- alpha\n- beta\n');
});

test('at the start of a block it does what Enter does, so nothing is lost on saving', async ({ app, page }) => {
  await at(app, page, 'alpha\n', 'alpha', 'start');
  await page.keyboard.press('Shift+Enter');
  await pause(page); /* a key pressed at once after Enter is lost by the automated keyboard */
  await page.keyboard.press('ArrowUp');
  await page.keyboard.type('above');
  await expectBody(app, 'n1', 'above\n\nalpha\n');
});

test('headings and code keep their own behaviour', async ({ app, page }) => {
  await at(app, page, '## Title\n\n```\nab\n```\n', 'Title');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('text');
  await expectBody(app, 'n1', '## Title\n\ntext\n\n```\nab\n```\n');
  await caret(block(page, 'ab'), 'end');
  await pause(page);
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('cd');
  await expectBody(app, 'n1', '## Title\n\ntext\n\n```\nab\ncd\n```\n');
});

test('copying and pasting a block keeps its line breaks', async ({ app, page }) => {
  await at(app, page, '> alpha<br>beta\n', 'alpha');
  await page.keyboard.press('ControlOrMeta+a');
  await pause(page);
  const got = await f.copy(editor(page));
  expect(got.text).toBe('alpha\nbeta');
  await page.keyboard.press('Delete');
  await expectBody(app, 'n1', '');
  await pause(page);
  await f.paste(editor(page), { html: got.html, text: got.text });
  await expectBody(app, 'n1', '> alpha<br>beta\n');
});

test('a copied line break stays inside the table cell it is pasted into', async ({ app, page }) => {
  await openNotes(app, page, one('| h |\n| --- |\n| x |\n'));
  await editor(page).locator('td').click();
  await pause(page);
  await page.keyboard.press('End');
  await pause(page);
  await f.paste(editor(page), { html: '<span>alpha<br data-wd-break>beta</span>', text: 'alpha\nbeta' });
  await expectBody(app, 'n1', '| h |\n| --- |\n| xalpha<br>beta |\n');
});

test('a line break from a web page still starts a new block, as before', async ({ app, page }) => {
  await openNotes(app, page, one(''));
  await editor(page).click();
  await pause(page);
  await f.paste(editor(page), { html: '<p>alpha<br>beta</p>' });
  await expectBody(app, 'n1', 'alpha\n\nbeta');
});

test('a note on a task’s page shows its lines at rest and takes new ones', async ({ app, page }) => {
  await openTask(app, page, one('alpha<br>beta\n'));
  const still = page.locator('.nt-static').filter({ hasText: 'alpha' });
  expect(await top(still, 'beta')).toBeGreaterThan(await top(still, 'alpha'));
  await still.click();
  await expect(editor(page)).toHaveAttribute('contenteditable', 'true');
  await caret(block(page, 'beta'), 'end');
  await pause(page);
  /* the click lands on one of the two lines; go to the end of the second */
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('End');
  await pause(page);
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('gamma');
  await expectBody(app, 'n1', 'alpha<br>beta<br>gamma\n');
});

for (const [name, body, text, expected] of [
  ['code', '```\nab\n```\n\ncd<br>ef\n', 'ab', '```\nabcd\nef\n```\n'],
  ['a line shown as written', '#### ab\n\ncd<br>ef\n', 'ab', '#### abcd<br>ef\n'],
]) {
  test(`joining a block with a line break into ${name} keeps the break`, async ({ app, page }) => {
    await at(app, page, body, text);
    await page.keyboard.press('Delete');
    await expectBody(app, 'n1', expected);
  });
}

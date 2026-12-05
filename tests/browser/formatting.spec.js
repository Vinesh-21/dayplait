// User Story 2: formatting by toolbar, shortcut and typing, and to-dos (scenarios 1 to 6 and 9).
const { test, expect } = require('./support/app');
const h = require('./support/editor');
const { note, workspace, editor, blocks, block, caret, stored, expectBody, openNotes, openRich, openTask, STAMP } = h;

const one = (body) => workspace([note('n1', 'Garden plan', body)]);
const bar = (page) => page.locator('.nt-bar');
const tool = (page, name) => bar(page).getByRole('button', { name, exact: true });

/* selects `length` characters, `skip` characters into the block that holds `text`, with the keyboard */
async function select(page, text, skip, length) {
  await caret(block(page, text), 'start');
  await page.waitForTimeout(80);
  for (let i = 0; i < skip; i++) await page.keyboard.press('ArrowRight');
  for (let i = 0; i < length; i++) await page.keyboard.press('Shift+ArrowRight');
}

const FORMATS = [
  ['Bold', 'ControlOrMeta+b', 'strong', 'water the **beds** now\n'],
  ['Italic', 'ControlOrMeta+i', 'em', 'water the *beds* now\n'],
  ['Strikethrough', 'ControlOrMeta+Shift+x', 's', 'water the ~~beds~~ now\n'],
  ['Code', 'ControlOrMeta+e', 'code', 'water the `beds` now\n'],
];

for (const [name, keys, tag, expected] of FORMATS) {
  test(`${name} from the toolbar shows at once, and the toolbar shows it as active (scenarios 1 and 2)`, async ({ app, page }) => {
    await openRich(app, page, one('water the beds now\n'));
    await select(page, 'water', 10, 4);
    await expect(bar(page)).toBeVisible();
    await expect(tool(page, name)).toHaveAttribute('aria-pressed', 'false');
    await tool(page, name).click();
    await expect(editor(page).locator(tag, { hasText: 'beds' })).toBeVisible();
    await expect(tool(page, name)).toHaveAttribute('aria-pressed', 'true');
    await expect(editor(page)).not.toContainText(/[*~`]/);
    await expectBody(app, 'n1', expected);
    await tool(page, name).click();
    await expectBody(app, 'n1', 'water the beds now\n');
  });

  test(`${name} by its shortcut, and one Undo takes it back`, async ({ app, page }) => {
    await openNotes(app, page, one('water the beds now\n'));
    await select(page, 'water', 10, 4);
    await page.keyboard.press(keys);
    await expectBody(app, 'n1', expected);
    await expect(page.locator('.modal-dialog')).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+z');
    await expectBody(app, 'n1', 'water the beds now\n');
  });
}

test('formats combined on the same text look the same after reopening (FR-004)', async ({ app, page }) => {
  await openRich(app, page, one('water the beds now\n'));
  await select(page, 'water', 10, 4);
  for (const [, keys] of FORMATS) await page.keyboard.press(keys);
  await tool(page, 'Link').click();
  await page.getByRole('textbox', { name: 'Link address' }).fill('https://example.com/beds');
  await page.keyboard.press('Enter');
  const check = async () => {
    for (const tag of ['strong', 'em', 's', 'code', '.nt-link']) await expect(editor(page).locator(tag, { hasText: 'beds' }).first()).toBeVisible();
    await expect(blocks(page).first()).toHaveText('water the beds now');
  };
  await check();
  await expect.poll(() => stored(app, 'n1').body).toContain('https://example.com/beds');
  await app.open('Notes.dc.html');
  await check();
});

test('a link can be added from the toolbar and by Ctrl or Cmd + K (scenario 3)', async ({ app, page }) => {
  await openRich(app, page, one('read the guide now\n'));
  await select(page, 'read', 9, 5);
  await tool(page, 'Link').click();
  const field = page.getByRole('textbox', { name: 'Link address' });
  await expect(field).toBeFocused();
  await field.fill('https://example.com/g');
  await page.keyboard.press('Enter');
  await expectBody(app, 'n1', 'read the [guide](https://example.com/g) now\n');
  await page.keyboard.press('ControlOrMeta+z');
  await expectBody(app, 'n1', 'read the guide now\n');
  await select(page, 'read', 0, 4);
  await page.keyboard.press('ControlOrMeta+k');
  await expect(field).toBeFocused();
  await expect(page.locator('.modal-dialog')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(editor(page)).toBeFocused();
  await expectBody(app, 'n1', 'read the guide now\n');
});

test('with text selected in code, Ctrl or Cmd + K does neither (FR-012)', async ({ app, page }) => {
  await openNotes(app, page, one('```\nsome code\n```\n'));
  await select(page, 'some code', 0, 4);
  await page.keyboard.press('ControlOrMeta+k');
  await page.waitForTimeout(250);
  await expect(page.locator('.modal-dialog')).toHaveCount(0);
  await expect(page.locator('.nt-linkcard')).toHaveCount(0);
  await expect(bar(page)).toHaveCount(0);
});

test('Ctrl or Cmd + K with nothing selected opens Quick capture, as before (scenario 9)', async ({ app, page }) => {
  await openNotes(app, page, one('plain text here\n'));
  await caret(block(page, 'plain'), 'end');
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.locator('.modal-dialog')).toBeVisible();
  await expect(page.locator('.nt-linkcard')).toHaveCount(0);
  expect(stored(app, 'n1').updatedAt).toBe(STAMP);
});

test('the toolbar is reached with Alt + F10, moved along with arrows and left with Escape', async ({ app, page }) => {
  await openRich(app, page, one('water the beds now\n'));
  await select(page, 'water', 10, 4);
  await page.keyboard.press('Alt+F10');
  await expect(tool(page, 'Bold')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(tool(page, 'Italic')).toBeFocused();
  await page.keyboard.press('Enter');
  await expectBody(app, 'n1', 'water the *beds* now\n');
  await page.keyboard.press('Escape');
  await expect(editor(page)).toBeFocused();
});

test('the toolbar stays inside a narrow window and goes away with the selection', async ({ app, page }) => {
  await page.setViewportSize({ width: 340, height: 700 });
  await openRich(app, page, one('water\n'));
  await select(page, 'water', 0, 5);
  const box = await bar(page).boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(340);
  expect(box.y).toBeGreaterThanOrEqual(0);
  await page.keyboard.press('ArrowRight');
  await expect(bar(page)).toHaveCount(0);
});

test.describe('typing shortcuts (scenarios 4 and 5, FR-013)', () => {
  const cases = [
    ['# ', 'heading', '# word\n'], ['## ', 'heading', '## word\n'], ['### ', 'heading', '### word\n'], ['- ', 'item', '- word\n'], ['* ', 'item', '* word\n'],
    ['1. ', 'item', '1. word\n'], ['[] ', 'item', '- [ ] word\n'], ['> ', 'quote', '> word\n'], ['```', 'codeBlock', '```\nword\n```\n'],
  ];
  for (const [typed, type, expected] of cases) {
    test(`"${typed}" becomes a ${type}, and one Undo gives the characters back`, async ({ app, page }) => {
      await openNotes(app, page, one('x\n'));
      await caret(block(page, 'x'), 'end');
      await page.keyboard.press('Backspace');
      await page.keyboard.type(typed);
      await expect(blocks(page).first()).toHaveAttribute('data-block-type', type);
      await expect(blocks(page).first()).not.toContainText(typed.trim());
      await page.keyboard.press('ControlOrMeta+z');
      await expect(blocks(page).first()).toHaveAttribute('data-block-type', 'paragraph');
      await expect(blocks(page).first()).toHaveText(typed);
      await page.keyboard.press('ControlOrMeta+Shift+z');
      await expect(blocks(page).first()).toHaveAttribute('data-block-type', type);
      await page.keyboard.type('word');
      await expectBody(app, 'n1', expected);
    });
  }

  test('"---" becomes a divider with a line to type on after it', async ({ app, page }) => {
    await openNotes(app, page, one('a\n\nx\n'));
    await caret(block(page, 'x'), 'end');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('---word');
    await expectBody(app, 'n1', 'a\n\n---\n\nword\n');
  });

  test('nothing converts in the middle of a line, in code or in a line shown as written', async ({ app, page }) => {
    await openNotes(app, page, one('mid\n\n```\ncode\n```\n\n#### x\n'));
    await caret(block(page, 'mid'), 'end');
    await page.keyboard.type(' # - > ``` ---');
    await expect(blocks(page).first()).toHaveAttribute('data-block-type', 'paragraph');
    await expect(blocks(page).first()).toHaveText('mid # - > ``` ---');
    await caret(block(page, 'code'), 'start');
    await page.keyboard.type('# ');
    await expect(block(page, 'code')).toHaveAttribute('data-block-type', 'codeBlock');
  });

  test('characters being composed convert only once they are committed', async ({ app, page, browserName }) => {
    test.skip(browserName !== 'chromium', 'composed input can only be imitated in Chromium');
    await openNotes(app, page, one('x\n'));
    await caret(block(page, 'x'), 'end');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('#');
    const input = await page.context().newCDPSession(page);
    await input.send('Input.imeSetComposition', { text: ' ', selectionStart: 1, selectionEnd: 1 });
    await page.waitForTimeout(200);
    await expect(blocks(page).first()).toHaveAttribute('data-block-type', 'paragraph');
    await input.send('Input.insertText', { text: ' ' });
    await expect(blocks(page).first()).toHaveAttribute('data-block-type', 'heading');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(blocks(page).first()).toHaveAttribute('data-block-type', 'paragraph');
    await expect(blocks(page).first()).toHaveText('# ');
  });

  test('"[] " in a bulleted item makes it a to-do', async ({ app, page }) => {
    await openNotes(app, page, one('- x\n'));
    await caret(block(page, 'x'), 'start');
    await page.keyboard.type('[] ');
    await expectBody(app, 'n1', '- [ ] x\n');
  });
});

test.describe('to-dos (scenario 6)', () => {
  const BODY = '* [ ] water  __now__\n- [X] dig\n\nend\n';
  const box = (page, text) => block(page, text).getByRole('checkbox');

  test('a tick changes only its mark in the stored line, and stays after reopening', async ({ app, page }) => {
    await openNotes(app, page, one(BODY));
    await box(page, 'water').click();
    await expectBody(app, 'n1', BODY.replace('[ ]', '[x]'));
    expect(stored(app, 'n1').updatedAt).not.toBe(STAMP);
    await app.open('Notes.dc.html');
    await expect(box(page, 'water')).toHaveAttribute('aria-checked', 'true');
    await box(page, 'dig').click();
    await expectBody(app, 'n1', BODY.replace('[ ]', '[x]').replace('[X]', '[ ]'));
  });

  test('Ctrl or Cmd + Enter ticks and unticks, and Undo takes a tick back', async ({ app, page }) => {
    await openNotes(app, page, one(BODY));
    await caret(block(page, 'water'), 'end');
    await page.keyboard.press('ControlOrMeta+Enter');
    await expectBody(app, 'n1', BODY.replace('[ ]', '[x]'));
    await page.keyboard.press('ControlOrMeta+Enter');
    await expectBody(app, 'n1', BODY);
    await page.keyboard.press('ControlOrMeta+z');
    await expectBody(app, 'n1', BODY.replace('[ ]', '[x]'));
  });

  test('a note not being edited can be ticked by click or Space without starting to edit, and undone later', async ({ app, page }) => {
    await openTask(app, page, workspace([note('n1', 'Garden plan', BODY), note('n2', 'Other', '- [ ] other\n')]));
    const still = page.locator('.nt-static').filter({ hasText: 'water' });
    await expect(still).toBeVisible();
    await still.getByRole('checkbox').first().click();
    await expectBody(app, 'n1', BODY.replace('[ ]', '[x]'));
    await still.getByRole('checkbox').nth(1).focus();
    await page.keyboard.press('Space');
    await expectBody(app, 'n1', BODY.replace('[ ]', '[x]').replace('[X]', '[ ]'));
    await expect(page.locator('.nt[contenteditable="true"]')).toHaveCount(0);
    await still.locator('.nt-block').last().click();
    await expect(editor(page)).toHaveAttribute('contenteditable', 'true');
    await block(page, 'end').click();
    await page.keyboard.press('ControlOrMeta+z');
    await expectBody(app, 'n1', BODY.replace('[ ]', '[x]'));
    await page.keyboard.press('ControlOrMeta+z');
    await expectBody(app, 'n1', BODY);
    expect(stored(app, 'n2').body).toBe('- [ ] other\n');
  });

  for (const name of ['Notes', 'Task']) {
    test(`on the ${name} page nothing is ticked while the first-use copy cannot be made`, async ({ app, page }) => {
      await app.desktop(one(BODY));
      app.disk.failBackups = 'The disk is full';
      if (name === 'Task') await page.addInitScript(() => window.sessionStorage.setItem('dayplait-focus', JSON.stringify({ page: 'task', id: 'TASK-101' })));
      await app.open(name + '.dc.html');
      await expect(page.getByText(/read-only/i).first()).toBeVisible();
      await page.locator('.nt .nt-check').first().click();
      await page.waitForTimeout(300);
      expect(stored(app, 'n1').body).toBe(BODY);
    });
  }
});

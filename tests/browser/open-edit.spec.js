// User Story 1: existing notes open formatted and can be edited without altering anything else.
const { test, expect } = require('./support/app');
const h = require('./support/editor');
const { note, workspace, EVERYTHING, editor, blocks, block, caret, expectBody, stored, openNotes, openTask, firstUseCopies, STAMP } = h;

const two = (first, second = 'other\n') => workspace([note('n1', 'Garden plan', first, { updatedAt: '2026-02-01T00:00:00.000Z' }), note('n2', 'Seed list', second)]);
const one = (body) => workspace([note('n1', 'Garden plan', body)]);
const types = (page) => blocks(page).evaluateAll((list) => list.map((b) => b.dataset.blockType));

test.describe('opening', () => {
  test('a note appears formatted, with no symbols (scenario 1)', async ({ app, page }) => {
    await openNotes(app, page, two(EVERYTHING));
    expect(await types(page)).toEqual(['heading', 'heading', 'heading', 'paragraph', 'item', 'item', 'item', 'item', 'item', 'item', 'quote', 'codeBlock', 'paragraph', 'plain', 'plain', 'divider', 'table', 'paragraph', 'paragraph']);
    const formatted = (await blocks(page).evaluateAll((list) => list.filter((b) => !['plain', 'table', 'codeBlock'].includes(b.dataset.blockType)).map((b) => b.querySelector('.nt-text')?.textContent ?? b.textContent))).join('\n');
    expect(formatted).not.toMatch(/\*\*|`|\[\[|\]\]|^#|\[[ x]\]/m);
    await expect(editor(page).getByRole('heading', { name: 'Beds' })).toBeVisible();
    await expect(editor(page).locator('strong', { hasText: 'spring' })).toBeVisible();
    await expect(editor(page).locator('code', { hasText: 'compost' })).toBeVisible();
    await expect(editor(page).locator('.nt-note', { hasText: 'Seed list' }).first()).toBeVisible();
    await expect(editor(page).locator('.nt-task', { hasText: '#TASK-102' })).toBeVisible();
    await expect(block(page, 'cherry')).toHaveAttribute('data-depth', '2');
    await expect(block(page, 'water --twice')).toContainText('# not a heading');
    await expect(block(page, 'clean tools').getByRole('checkbox')).toHaveAttribute('aria-checked', 'true');
    // no separate preview, mode buttons or syntax buttons remain
    await expect(page.locator('textarea')).toHaveCount(0);
    for (const name of ['Edit', 'Split', 'Preview', 'Add heading']) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  });

  test('viewing changes neither the stored text nor the time (scenario 2)', async ({ app, page }) => {
    await openNotes(app, page, two(EVERYTHING));
    await block(page, 'tomatoes').click();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.getByRole('button', { name: /Seed list/ }).first().click();
    await page.getByRole('button', { name: /Garden plan/ }).first().click();
    await expect(block(page, 'tomatoes')).toBeVisible();
    await page.waitForTimeout(300);
    expect(stored(app, 'n1').body).toBe(EVERYTHING);
    expect(stored(app, 'n1').updatedAt).toBe('2026-02-01T00:00:00.000Z');
    expect(stored(app, 'n2').updatedAt).toBe(STAMP);
  });

  test('editing one block leaves every other block as stored (scenarios 3 and 4)', async ({ app, page }) => {
    await openNotes(app, page, two(EVERYTHING));
    await caret(block(page, 'tomatoes'), 'end');
    await page.keyboard.type(' and beans');
    await expectBody(app, 'n1', EVERYTHING.replace('- tomatoes', '- tomatoes and beans'));
    expect(stored(app, 'n1').updatedAt).not.toBe('2026-02-01T00:00:00.000Z');
  });

  test('lines typed one under the other stay separate (scenario 5)', async ({ app, page }) => {
    await openNotes(app, page, one('line one\nline two\n'));
    await expect(blocks(page)).toHaveCount(2);
    await caret(block(page, 'line two'), 'end');
    await page.keyboard.type('!');
    await expectBody(app, 'n1', 'line one\nline two!\n');
  });

  test('what is typed looks the same after reopening', async ({ app, page }) => {
    await openNotes(app, page, one('start\n'));
    await caret(block(page, 'start'), 'end');
    await page.keyboard.press('Enter');
    /* "# " at the start of a line makes a heading, and Undo gives the characters back */
    await page.keyboard.type('# ');
    await page.keyboard.press('ControlOrMeta+z');
    await page.keyboard.type('not a heading, *not italic*, [[ and a_b');
    await expect.poll(() => stored(app, 'n1').body).toContain('heading');
    await app.open('Notes.dc.html');
    await expect(blocks(page).nth(1)).toHaveAttribute('data-block-type', 'paragraph');
    await expect(blocks(page).nth(1)).toHaveText('# not a heading, *not italic*, [[ and a_b');
  });
});

test.describe('the first-use copy (FR-023)', () => {
  test('exists before the first change from the Notes page', async ({ app, page }) => {
    await openNotes(app, page, one('before\n'));
    expect(firstUseCopies(app)).toHaveLength(1);
    expect(JSON.parse(app.disk.backups[firstUseCopies(app)[0]]).notes[0].body).toBe('before\n');
    await caret(block(page, 'before'), 'end');
    await page.keyboard.type(' after');
    await expectBody(app, 'n1', 'before after\n');
    expect(firstUseCopies(app)).toHaveLength(1);
  });

  test('exists before the first change from the Tasks page', async ({ app, page }) => {
    await openTask(app, page, one('before\n'));
    const still = page.locator('.nt-static').filter({ hasText: 'before' });
    await still.click();
    await expect(editor(page)).toHaveAttribute('contenteditable', 'true');
    expect(firstUseCopies(app)).toHaveLength(1);
    await caret(block(page, 'before'), 'end');
    await page.keyboard.type(' after');
    await expectBody(app, 'n1', 'before after\n');
    expect(JSON.parse(app.disk.backups[firstUseCopies(app)[0]]).notes[0].body).toBe('before\n');
  });

  for (const name of ['Notes', 'Task']) {
    test(`notes on the ${name} page are read-only with the reason when the copy cannot be made`, async ({ app, page }) => {
      await app.desktop(one('locked\n'));
      app.disk.failBackups = 'The disk is full';
      if (name === 'Task') await page.addInitScript(() => window.sessionStorage.setItem('dayplait-focus', JSON.stringify({ page: 'task', id: 'TASK-101' })));
      await app.open(name + '.dc.html');
      await expect(page.getByText(/read-only.*The disk is full/i).first()).toBeVisible();
      if (name === 'Task') await page.locator('.nt-static').filter({ hasText: 'locked' }).click();
      await expect(page.locator('.nt[contenteditable="true"]').filter({ hasText: 'locked' })).toHaveCount(0);
      await page.keyboard.type('x');
      await page.waitForTimeout(300);
      expect(stored(app, 'n1').body).toBe('locked\n');
    });
  }
});

test.describe('Undo (FR-032)', () => {
  test('undo restores the stored text and redo brings the change back', async ({ app, page }) => {
    await openNotes(app, page, two(EVERYTHING));
    await caret(block(page, 'dig'), 'end');
    await page.keyboard.type(' deep');
    await expectBody(app, 'n1', EVERYTHING.replace('1. dig', '1. dig deep'));
    await page.keyboard.press('ControlOrMeta+z');
    await expectBody(app, 'n1', EVERYTHING);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expectBody(app, 'n1', EVERYTHING.replace('1. dig', '1. dig deep'));
  });

  test('each note keeps its own history while the page is open', async ({ app, page }) => {
    await openNotes(app, page, two('first\n', 'second\n'));
    await caret(block(page, 'first'), 'end');
    await page.keyboard.type(' A');
    await page.getByRole('button', { name: /Seed list/ }).first().click();
    await caret(block(page, 'second'), 'end');
    await page.keyboard.type(' B');
    await page.getByRole('button', { name: /Garden plan/ }).first().click();
    await block(page, 'first A').click();
    await page.keyboard.press('ControlOrMeta+z');
    await expectBody(app, 'n1', 'first\n');
    expect(stored(app, 'n2').body).toBe('second B\n');
    await page.keyboard.press('ControlOrMeta+z');
    await page.waitForTimeout(200);
    expect(stored(app, 'n1').body).toBe('first\n');
    expect(stored(app, 'n2').body).toBe('second B\n');
  });
});

test.describe('typing keys (FR-005, FR-006)', () => {
  const press = async (app, page, body, text, where, keys, expected) => {
    await openNotes(app, page, one(body));
    await caret(block(page, text), where);
    /* the editor settles the selection just after a click, and for a fifth of a second after it is
       focused takes a move to the very start for the browser's doing and puts the cursor back */
    await page.waitForTimeout(300);
    for (const key of keys) {
      if (key.startsWith('=')) await page.keyboard.type(key.slice(1));
      else await page.keyboard.press(key);
    }
    await expectBody(app, 'n1', expected);
  };
  const cases = [
    ['Enter in a paragraph starts another', 'alpha\n', 'alpha', 'end', ['Enter', '=beta'], 'alpha\n\nbeta\n'],
    ['Shift+Enter starts a new line in it', 'alpha\n', 'alpha', 'end', ['Shift+Enter', '=beta'], 'alpha<br>beta\n'],
    ['Enter after a heading starts a paragraph', '## Title\n', 'Title', 'end', ['Enter', '=text'], '## Title\n\ntext\n'],
    ['Enter at the start of a heading adds an empty line above', '# Title\n', 'Title', 'start', ['Enter', 'ArrowUp', '=above'], 'above\n\n# Title\n'],
    ['Enter in a list continues it', '- one\n', 'one', 'end', ['Enter', '=two'], '- one\n- two\n'],
    ['Enter in a numbered list counts on', '4. four\n', 'four', 'end', ['Enter', '=five'], '4. four\n5. five\n'],
    ['a new to-do is unticked', '- [x] done\n', 'done', 'end', ['Enter', '=next'], '- [x] done\n- [ ] next\n'],
    ['Enter on an empty item ends the list', '- one\n', 'one', 'end', ['Enter', 'Enter', '=after'], '- one\n\nafter\n'],
    ['Enter at the start of an item adds an empty one above', '- one\n', 'one', 'start', ['Enter', 'ArrowUp', '=zero'], '- zero\n- one\n'],
    ['Enter in a quote continues it', '> said\n', 'said', 'end', ['Enter', '=more'], '> said\n\n> more\n'],
    ['Enter on an empty quote line ends the quote', '> said\n', 'said', 'end', ['Enter', 'Enter', '=plain'], '> said\n\nplain\n'],
    ['Enter in code adds a line', '```\nab\n```\n', 'ab', 'end', ['Enter', '=cd'], '```\nab\ncd\n```\n'],
    ['Ctrl or Cmd + Enter leaves code', '```\nab\n```\n', 'ab', 'end', ['ControlOrMeta+Enter', '=out'], '```\nab\n```\n\nout\n'],
    ['Up past code at the start adds a line there', '```\nab\n```\n', 'ab', 'start', ['ArrowUp', '=top'], 'top\n\n```\nab\n```\n'],
    ['Down past code at the end adds a line there', '```\nab\n```\n', 'ab', 'end', ['ArrowDown', '=end'], '```\nab\n```\n\nend\n'],
    ['Backspace turns a heading into a paragraph first', '# Title\n', 'Title', 'start', ['Backspace'], 'Title\n'],
    ['Backspace turns an item into a paragraph first', '- a\n- b\n', 'b', 'start', ['Backspace'], '- a\n\nb\n'],
    ['Backspace at the start of a paragraph joins it upwards', 'ab\n\ncd\n', 'cd', 'start', ['Backspace'], 'abcd\n'],
    ['Delete at the end joins the next block on', 'ab\n\ncd\n', 'ab', 'end', ['Delete'], 'abcd\n'],
    ['joining into code keeps a note link as written', '```\nab\n```\n\n[[Seed list]]\n', 'ab', 'end', ['Delete'], '```\nab[[Seed list]]\n```\n'],
    ['joining a link up into a plain line keeps it', '#### ab\n\nsee #TASK-101\n', 'see', 'start', ['Backspace'], '#### absee #TASK-101\n'],
    ['Backspace below a divider selects it, and again removes it', 'a\n\n---\n\nb\n', 'b', 'start', ['Backspace', 'Backspace'], 'a\n\nb\n'],
    ['Tab indents a list item and Shift+Tab brings it back', '- a\n- b\n- c\n', 'b', 'end', ['Tab'], '- a\n  - b\n- c\n'],
    ['Shift+Tab outdents', '- a\n  - b\n', 'b', 'end', ['Shift+Tab'], '- a\n- b\n'],
    ['Tab does nothing on the first item', '- a\n', 'a', 'end', ['Tab', '=!'], '- a!\n'],
    ['indenting stops at four levels', '- a\n  - b\n    - c\n      - d\n      - e\n', 'e', 'end', ['Tab', '=!'], '- a\n  - b\n    - c\n      - d\n      - e!\n'],
  ];
  for (const [name, body, text, where, keys, expected] of cases) {
    test(name, async ({ app, page }) => press(app, page, body, text, where, keys, expected));
  }

  /* a divider is picked up as a whole */
  const whole = [
    ['Enter on a selected divider starts a paragraph after it', 'a\n\n---\n', 'divider', 'Enter', 'a\n\n---\n\nb\n'],
    ['Up past a divider that starts the note adds a line there', '---\n\na\n', 'divider', 'ArrowUp', 'b\n\n---\n\na\n'],
  ];
  for (const [name, body, type, key, expected] of whole) {
    test(name, async ({ app, page }) => {
      await openNotes(app, page, one(body));
      await editor(page).locator(`.nt-block[data-block-type="${type}"]`).click();
      await expect(editor(page).locator('.ProseMirror-selectednode')).toHaveCount(1);
      await page.waitForTimeout(150); /* the editor settles the selection just after a click */
      await page.keyboard.press(key);
      await page.keyboard.type('b');
      await expectBody(app, 'n1', expected);
    });
  }

  test('Down past a table that ends the note adds a line there', async ({ app, page }) => {
    await openNotes(app, page, one('a\n\n| h |\n| --- |\n'));
    await editor(page).locator('th').click();
    await page.waitForTimeout(150);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.type('b');
    await expectBody(app, 'n1', 'a\n\n| h |\n| --- |\n\nb\n');
  });

  test('Enter on a selected table starts a paragraph after it', async ({ app, page }) => {
    await openNotes(app, page, one('| h |\n|---|\n\nz\n'));
    await caret(block(page, 'z'), 'start');
    await page.waitForTimeout(150);
    await page.keyboard.press('Backspace');
    await expect(editor(page).locator('.ProseMirror-selectednode')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await page.keyboard.type('b');
    await expectBody(app, 'n1', '| h |\n|---|\n\nb\n\nz\n');
  });

  test('Enter in a line shown as written splits it', async ({ app, page }) => {
    await openNotes(app, page, one('#### ab\n'));
    await caret(block(page, 'ab'), 'end');
    await page.keyboard.press('Enter');
    await page.keyboard.type('cd');
    await expectBody(app, 'n1', '#### ab\n\ncd\n');
  });

  test('an empty code block becomes a paragraph on Backspace', async ({ app, page }) => {
    await openNotes(app, page, one('a\n\n```\n\n```\n'));
    await blocks(page).nth(1).click();
    await page.keyboard.press('Backspace');
    await page.keyboard.type('x');
    await expectBody(app, 'n1', 'a\n\nx\n');
  });
});

test.describe('plain lines and links', () => {
  test('a plain line becomes a heading once the cursor leaves it (FR-021)', async ({ app, page }) => {
    await openNotes(app, page, one('#### four\n\nend\n'));
    await caret(block(page, 'four'), 'start');
    await page.keyboard.press('Delete');
    await expectBody(app, 'n1', '### four\n\nend\n');
    await expect(blocks(page).first()).toHaveAttribute('data-block-type', 'plain');
    await caret(block(page, 'end'), 'end');
    await expect(blocks(page).first()).toHaveAttribute('data-block-type', 'heading');
    await expectBody(app, 'n1', '### four\n\nend\n');
  });

  test('note links and task references open from ordinary and plain lines', async ({ app, page }) => {
    await openNotes(app, page, two('see [[Seed list]]\n#### also [[Seed list]] and #TASK-102\n', 'seeds here\n'));
    await editor(page).locator('.nt-block[data-block-type="plain"] .nt-note').click();
    await expect(block(page, 'seeds here')).toBeVisible();
    await page.getByRole('button', { name: /Garden plan/ }).first().click();
    await editor(page).locator('.nt-block[data-block-type="paragraph"] .nt-note').click();
    await expect(block(page, 'seeds here')).toBeVisible();
    await page.getByRole('button', { name: /Garden plan/ }).first().click();
    await editor(page).locator('.nt-block[data-block-type="plain"] .nt-task').click();
    await page.waitForURL('**/Task.dc.html');
    await expect(page.getByRole('heading', { name: /Order tools/ }).or(page.locator('input[value="Order tools"]')).first()).toBeVisible();
  });

  test('the keyboard opens the selected link, and a link to a missing note creates it', async ({ app, page }) => {
    await openNotes(app, page, one('go [[New idea]]\n'));
    await caret(block(page, 'go'), 'end');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect.poll(() => app.saved().notes.map((n) => n.title)).toContain('New idea');
    await expect(page.locator('#ntitle')).toHaveValue('New idea');
  });

  test('web links have no address a click or menu could open (FR-042)', async ({ app, page }) => {
    await openNotes(app, page, one('[site](https://example.com/a)\n'));
    const link = editor(page).locator('.nt-link');
    await expect(link).toHaveAttribute('data-href', 'https://example.com/a');
    await expect(link).toHaveAttribute('title', 'https://example.com/a');
    await expect(editor(page).locator('a[href]')).toHaveCount(0);
    await link.click({ button: 'middle' });
    await page.waitForTimeout(100);
    expect(page.context().pages()).toHaveLength(1);
  });
});

test.describe('the Tasks page (scenario 6, FR-036)', () => {
  test('a note looks and edits the same, and the change shows on both pages', async ({ app, page }) => {
    await openTask(app, page, workspace([note('n1', 'Garden plan', EVERYTHING), note('n2', 'Second', 'stay still\n')]));
    const still = page.locator('.nt-static').filter({ hasText: 'tomatoes' });
    await expect(still.locator('strong', { hasText: 'spring' })).toBeVisible();
    await expect(page.locator('.nt[contenteditable="true"]').filter({ hasText: 'tomatoes' })).toHaveCount(0);
    await still.click();
    await expect(editor(page)).toHaveAttribute('contenteditable', 'true');
    await caret(block(page, 'tomatoes'), 'end');
    await page.keyboard.type(' ok');
    await expectBody(app, 'n1', EVERYTHING.replace('- tomatoes', '- tomatoes ok'));
    expect(stored(app, 'n2').body).toBe('stay still\n');
    // only one note is being edited at a time, and each keeps its history
    await page.locator('.nt-static').filter({ hasText: 'stay still' }).click();
    await caret(block(page, 'stay still'), 'end');
    await page.keyboard.type('!');
    await expect(page.locator('.nt:not(.nt-static)')).toHaveCount(1);
    await page.locator('.nt-static').filter({ hasText: 'tomatoes ok' }).click();
    await block(page, 'tomatoes ok').click();
    await page.keyboard.press('ControlOrMeta+z');
    await expectBody(app, 'n1', EVERYTHING);
    expect(stored(app, 'n2').body).toBe('stay still!\n');
    await app.open('Notes.dc.html');
    await expect(editor(page).locator('.nt-block').filter({ hasText: 'stay still!' }).or(page.getByRole('button', { name: /Second/ })).first()).toBeVisible();
  });

  test('a note can be reached and edited with the keyboard', async ({ app, page }) => {
    await openTask(app, page, one('keys\n'));
    await page.locator('.nt-static').filter({ hasText: 'keys' }).focus();
    await page.keyboard.press('Enter');
    await expect(editor(page)).toBeFocused();
    await page.keyboard.type('!');
    await expect.poll(() => stored(app, 'n1').body).toContain('!');
  });

  test('links in a note that is not being edited work by Tab and Enter, without starting to edit', async ({ app, page }) => {
    await openTask(app, page, workspace([note('n1', 'Garden plan', 'see [[Seed list]]\n#### and #TASK-102\n')]));
    const still = page.locator('.nt-static').filter({ hasText: 'see' });
    await still.focus();
    await page.keyboard.press('Tab');
    await expect(still.locator('.nt-note')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(still.locator('.nt-task')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('input[value="Order tools"]').or(page.getByRole('heading', { name: 'Order tools' })).first()).toBeVisible();
    await expect(page.locator('.nt[contenteditable="true"]')).toHaveCount(0);
    expect(stored(app, 'n1').updatedAt).toBe(STAMP);
  });

  test('a new note is stored exactly as written', async ({ app, page }) => {
    await openTask(app, page, one('old\n'));
    await page.locator('#nntitle').fill('Fresh');
    const draft = page.locator('.nt-draft');
    await draft.click();
    await expect(draft).toHaveAttribute('contenteditable', 'true');
    await page.keyboard.type('first');
    await page.keyboard.press('Enter');
    await page.keyboard.type('second');
    await page.waitForTimeout(200);
    expect(app.saved().notes).toHaveLength(1); // nothing is saved before Add note
    await page.getByRole('button', { name: 'Add note' }).click();
    await expect.poll(() => app.saved().notes.find((n) => n.title === 'Fresh')?.body).toBe('first\n\nsecond');
    await expect(draft).toHaveText('');
  });

  test('unsaved new-note text is not carried to another task', async ({ app, page }) => {
    await openTask(app, page, one('old\n'));
    await page.locator('.nt-draft').click();
    await expect(page.locator('.nt-draft')).toHaveAttribute('contenteditable', 'true');
    await page.keyboard.type('for the garden only');
    await page.getByRole('button', { name: /Order tools/ }).first().click();
    await expect(page.locator('.nt-draft')).toHaveText('');
    await page.locator('.nt-draft').click();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.locator('.nt-draft')).toHaveText('');
    expect(app.saved().notes).toHaveLength(1);
  });
});

test('leaving immediately after typing loses nothing (SC-007)', async ({ app, page }) => {
  await openNotes(app, page, two('a\n', 'b\n'));
  let expected = 'a';
  for (let i = 0; i < 6; i++) {
    await caret(block(page, expected), 'end');
    await page.keyboard.type(String(i));
    expected += i;
    if (i % 2) await app.open('Notes.dc.html');
    else await page.getByRole('button', { name: /Seed list/ }).first().click();
    await page.getByRole('button', { name: /Garden plan/ }).first().click();
    await expect(block(page, expected)).toBeVisible();
  }
  await expectBody(app, 'n1', expected + '\n');
});

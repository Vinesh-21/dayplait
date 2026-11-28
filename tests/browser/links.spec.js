// User Story 2: web links in notes (acceptance scenarios 7 and 8, FR-042).
const { test, expect } = require('./support/app');
const h = require('./support/editor');
const { note, workspace, editor, block, caret, stored, expectBody, openNotes, openTask, STAMP } = h;

const BODY = 'read the [seed guide](https://example.com/seeds) today\n';
const one = (body = BODY) => workspace([note('n1', 'Garden plan', body)]);
const link = (page) => editor(page).locator('.nt-link').first();
const card = (page) => page.locator('.nt-linkcard');
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const pause = (page) => page.waitForTimeout(250);

test('a click places the cursor and shows the card; nothing opens until Open (scenario 7)', async ({ app, page }) => {
  await openNotes(app, page, one());
  await link(page).click();
  await expect(card(page)).toBeVisible();
  await expect(card(page)).toContainText('https://example.com/seeds');
  for (const name of ['Open', 'Edit', 'Remove']) await expect(card(page).getByRole('button', { name, exact: true })).toBeVisible();
  await pause(page);
  expect(app.opened).toEqual([]);
  await card(page).getByRole('button', { name: 'Open', exact: true }).click();
  await expect.poll(() => app.opened).toEqual(['https://example.com/seeds']);
  expect(stored(app, 'n1').updatedAt).toBe(STAMP);
});

test('Edit changes the address and Remove takes the link away', async ({ app, page }) => {
  await openNotes(app, page, one());
  await link(page).click();
  await card(page).getByRole('button', { name: 'Edit' }).click();
  const field = card(page).getByRole('textbox', { name: 'Link address' });
  await expect(field).toHaveValue('https://example.com/seeds');
  await field.fill('https://example.com/other');
  await page.keyboard.press('Enter');
  await expectBody(app, 'n1', BODY.replace('/seeds', '/other'));
  await link(page).click();
  await card(page).getByRole('button', { name: 'Remove' }).click();
  await expectBody(app, 'n1', 'read the seed guide today\n');
  await expect(card(page)).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expectBody(app, 'n1', BODY.replace('/seeds', '/other'));
});

test('the card is reached and left by keyboard', async ({ app, page }) => {
  await openNotes(app, page, one());
  await link(page).click();
  await expect(card(page)).toBeVisible();
  await pause(page); /* the editor settles the selection just after a click */
  await page.keyboard.press('ControlOrMeta+k');
  await expect(card(page).getByRole('button', { name: 'Open', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(card(page).getByRole('button', { name: 'Edit' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(card(page)).toHaveCount(0);
  await expect(editor(page)).toBeFocused();
  await expect(page.locator('.modal-dialog')).toHaveCount(0);
});

test('the card and its field are put away by Escape or a press elsewhere, changing nothing', async ({ app, page }) => {
  await openNotes(app, page, one(BODY + '\nlast line\n'));
  await link(page).click();
  await expect(card(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card(page)).toHaveCount(0);
  await caret(block(page, 'last line'), 'end');
  await link(page).click();
  await card(page).getByRole('button', { name: 'Edit' }).click();
  await card(page).getByRole('textbox').fill('https://example.com/never');
  await caret(block(page, 'last line'), 'end');
  await expect(card(page)).toHaveCount(0);
  await link(page).click();
  await expect(card(page)).toBeVisible();
  await page.locator('h1').first().click();
  await expect(card(page)).toHaveCount(0);
  expect(stored(app, 'n1').body).toBe(BODY + '\nlast line\n');
});

test('a card put away straight after the click does not come back', async ({ app, page }) => {
  await openNotes(app, page, one());
  await link(page).click();
  await expect(card(page)).toBeVisible();
  await pause(page);
  /* the click and the key arrive together, before anything the click put off has happened */
  await link(page).evaluate((element) => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    element.closest('.nt').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  });
  await pause(page);
  await expect(card(page)).toHaveCount(0);
});

test('one click draws one card, which then stays', async ({ app, page }) => {
  await openNotes(app, page, one());
  await page.evaluate(() => {
    window.__cards = 0;
    new MutationObserver((changes) => changes.forEach((c) => c.addedNodes.forEach((n) => { if (n.classList?.contains('nt-linkcard')) window.__cards++; }))).observe(document.body, { childList: true, subtree: true });
  });
  await link(page).click();
  await expect(card(page)).toBeVisible();
  await pause(page);
  expect(await page.evaluate(() => window.__cards)).toBe(1);
});

test('Cmd or Ctrl + click opens at once and changes nothing (scenario 8)', async ({ app, page }) => {
  await openNotes(app, page, one());
  await link(page).click({ modifiers: [MOD] });
  await expect.poll(() => app.opened).toEqual(['https://example.com/seeds']);
  await pause(page);
  expect(stored(app, 'n1').body).toBe(BODY);
  expect(app.opened).toHaveLength(1);
});

test('the address shows on hover, and there is nothing a click or menu could follow', async ({ app, page }) => {
  await openNotes(app, page, one());
  await expect(link(page)).toHaveAttribute('title', 'https://example.com/seeds');
  await expect(page.locator('.nt a[href], .nt area[href]')).toHaveCount(0);
  await link(page).click({ button: 'middle' });
  await link(page).click({ modifiers: ['Shift'] });
  await link(page).click({ button: 'right', modifiers: ['Shift'] });
  await page.keyboard.press('Escape');
  await caret(block(page, 'today'), 'start');
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await pause(page);
  expect(app.opened).toEqual([]);
  expect(page.context().pages()).toHaveLength(1);
});

test('an address or a file dropped on the window opens nothing and stays on the page', async ({ app, page }) => {
  await openNotes(app, page, one());
  const prevented = await page.evaluate(() => ['text/uri-list', 'Files'].map((type) => {
    const data = new DataTransfer();
    if (type === 'Files') data.items.add(new File(['x'], 'x.html', { type: 'text/html' }));
    else data.setData('text/uri-list', 'https://example.com/dropped');
    return ['dragover', 'drop'].map((name) => {
      const event = new DragEvent(name, { bubbles: true, cancelable: true, dataTransfer: data });
      document.querySelector('h1').dispatchEvent(event);
      return event.defaultPrevented;
    });
  }));
  expect(prevented).toEqual([[true, true], [true, true]]);
  await pause(page);
  expect(app.opened).toEqual([]);
  expect(page.url()).toContain('Notes.dc.html');
});

test('a refused address is explained, offers Copy address and is never handed to the computer', async ({ app, page }) => {
  await openNotes(app, page, one('see [the file](file:///etc/passwd) or [mail](mailto:a@example.com?attach=x)\n'));
  for (const name of ['the file', 'mail']) {
    await editor(page).locator('.nt-link', { hasText: name }).click();
    await card(page).getByRole('button', { name: 'Open', exact: true }).click();
    await expect(card(page)).toContainText('Dayplait only opens web pages and ordinary email links.');
    await expect(card(page).getByRole('button', { name: 'Copy address' })).toBeVisible();
    await editor(page).locator('.nt-link', { hasText: name }).click({ modifiers: [MOD] });
    await pause(page);
    await page.keyboard.press('Escape');
  }
  expect(app.opened).toEqual([]);
});

test('when the computer cannot open a link, the person is told and can copy it', async ({ app, page }) => {
  await openNotes(app, page, one());
  app.failOpen = true;
  await link(page).click();
  await card(page).getByRole('button', { name: 'Open', exact: true }).click();
  await expect(card(page)).toContainText('Your computer could not open this link.');
  await expect(card(page).getByRole('button', { name: 'Copy address' })).toBeVisible();
});

test('the card stays inside the window when a message makes it taller', async ({ app, page }) => {
  await page.setViewportSize({ width: 900, height: 520 });
  await openNotes(app, page, one('a\n\n' + 'line\n'.repeat(12) + '[far down](file:///x)\n'));
  const far = editor(page).locator('.nt-link');
  await far.scrollIntoViewIfNeeded();
  await far.evaluate((el) => el.scrollIntoView({ block: 'end' }));
  await far.click();
  await card(page).getByRole('button', { name: 'Open', exact: true }).click();
  await expect(card(page)).toContainText('Dayplait only opens');
  const box = await card(page).boundingBox();
  const at = await far.boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(520);
  expect(box.y + box.height <= at.y || box.y >= at.y + at.height).toBe(true);
});

test('a look-alike host name is shown encoded', async ({ app, page }) => {
  await openNotes(app, page, one('[apple](https://аррӏе.com/x)\n'));
  await expect(link(page)).toHaveAttribute('title', 'https://xn--80ak6aa92e.com/x');
  await link(page).click();
  await expect(card(page)).toContainText('https://xn--80ak6aa92e.com/x');
});

test('a read-only note offers Open but no change', async ({ app, page }) => {
  await app.desktop(one());
  app.disk.failBackups = 'The disk is full';
  await app.open('Notes.dc.html');
  await link(page).click();
  await expect(card(page).getByRole('button', { name: 'Open', exact: true })).toBeEnabled();
  await expect(card(page).getByRole('button', { name: 'Edit' })).toBeDisabled();
  await expect(card(page).getByRole('button', { name: 'Remove' })).toBeDisabled();
  await page.locator('h1').first().click();
  await expect(card(page)).toHaveCount(0);
});

test('in a note that is not being edited: Cmd or Ctrl + click opens, a plain click starts editing with the card', async ({ app, page }) => {
  await openTask(app, page, one());
  const still = page.locator('.nt-static').filter({ hasText: 'seed guide' });
  await expect(still.locator('a[href]')).toHaveCount(0);
  await still.locator('.nt-link').click({ modifiers: [MOD] });
  await expect.poll(() => app.opened).toEqual(['https://example.com/seeds']);
  await expect(page.locator('.nt[contenteditable="true"]')).toHaveCount(0);
  await still.locator('.nt-link').click();
  await expect(editor(page)).toHaveAttribute('contenteditable', 'true');
  await expect(card(page)).toBeVisible();
  expect(app.opened).toHaveLength(1);
});

// A whole editing session under the desktop app's rules, cut off from the network: nothing may break
// the Content Security Policy or ask for anything outside the app (FR-029, FR-034). The harness fails
// a test for either; here every request is also listed.
const { test, expect } = require('./support/app');
const h = require('./support/editor');
const f = require('./support/files');
const { note, workspace, editor, block, caret, stored, expectBody, openNotes, openRichPage, EVERYTHING } = h;

const bytes = f.png(120, 60);
const NAME = require('crypto').createHash('sha256').update(bytes).digest('hex') + '.png';
const pause = (page) => page.waitForTimeout(300);
/* the browser is told to catch file choosers before a test presses anything, or a quick key press can
   get there first */
test.beforeEach(({ page }) => { page.on('filechooser', () => {}); });

test('a full editing session asks for nothing outside the app and breaks no rule', async ({ app, page }) => {
  const asked = [];
  page.on('request', (r) => asked.push(r.url()));
  await app.desktop(workspace([note('n1', 'Garden plan', EVERYTHING + `\n![bed](Images/${NAME})\n![web](https://example.com/web.png)\n[web](https://example.com/page)\n<img src="https://example.com/raw.png">\n`), note('n2', 'Seed list', 'seeds\n')]));
  app.disk.images[NAME] = bytes.toString('base64');
  await openRichPage(app, page);
  await expect(editor(page).locator('.nt-picture img')).toBeVisible();
  await page.context().setOffline(true);

  /* typing, formats and shortcuts */
  await caret(block(page, 'line two'), 'end');
  await pause(page);
  await page.keyboard.press('Enter');
  await page.keyboard.type('## Offline');
  await page.keyboard.press('Enter');
  await page.keyboard.type('typed [[Seed list]] and #TASK-101 ');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('ControlOrMeta+b');
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await page.keyboard.press('End');
  await caret(block(page, 'typed'), 'end');
  await page.keyboard.press('Enter');

  /* the menu, a table, a picture file, resizing and the actions */
  for (const search of ['table', 'divider']) { await page.keyboard.type('/' + search); await page.keyboard.press('Enter'); if (search === 'table') await page.keyboard.press('ControlOrMeta+Enter'); }
  await page.keyboard.type('/image');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Enter')]);
  await chooser.setFiles(f.picture('new.png', 90, 45));
  await expect(editor(page).locator('.nt-picture img')).toHaveCount(2);
  await editor(page).locator('.nt-picture img').last().click({ button: 'right' });
  await page.locator('.nt-actions').getByRole('menuitem', { name: 'Larger' }).click();

  /* pasting from a web page: its pictures and styles stay where they are */
  await caret(block(page, 'typed'), 'end');
  await pause(page);
  await f.paste(editor(page), { html: '<p style="background:url(https://example.com/bg.png)">pasted <img src="https://example.com/p.png"></p><link rel="stylesheet" href="https://example.com/s.css"><script src="https://example.com/s.js"></script>' });
  await f.paste(editor(page), { text: '![x](https://example.com/md.png) **bold**' });
  await f.copy(editor(page));

  /* links, the Markdown view, moving */
  await editor(page).locator('.nt-link').first().hover();
  await editor(page).locator('.nt-link').first().click();
  await expect(page.locator('.nt-linkcard')).toBeVisible();
  await page.keyboard.press('Escape');
  await block(page, 'Beds').click({ button: 'right' });
  await page.locator('.nt-actions').getByRole('menuitem', { name: 'Edit as Markdown' }).click();
  await page.locator('.nt-source textarea').fill('# Beds ![m](https://example.com/view.png)');
  await page.keyboard.press('ControlOrMeta+Enter');
  await caret(block(page, 'tomatoes'), 'end');
  await pause(page);
  await page.keyboard.press('Alt+ArrowUp');

  /* another note, the Tasks page with its still notes, and back */
  await page.context().setOffline(false);
  await expect.poll(() => stored(app, 'n1').body).toContain('Offline');
  await app.open('Notes.dc.html');
  await page.getByRole('button', { name: /Seed list/ }).first().click();
  await expect(block(page, 'seeds')).toBeVisible();
  await page.evaluate(() => window.sessionStorage.setItem('dayplait-focus', JSON.stringify({ page: 'task', id: 'TASK-101' })));
  await app.open('Task.dc.html');
  await expect(page.locator('.nt-static .nt-picture img').first()).toBeVisible();
  await page.context().setOffline(true);
  await page.locator('.nt-static .nt-check').first().click();
  await page.locator('[data-note="n2"] .nt-static').click();
  await expect(editor(page)).toHaveAttribute('contenteditable', 'true');
  await page.keyboard.type(' more');
  await pause(page);

  const outside = asked.filter((url) => !url.startsWith('https://app.test/') && !url.startsWith('blob:') && !url.startsWith('data:'));
  expect(outside).toEqual([]);
  expect(app.opened).toEqual([]);
  expect(stored(app, 'n1').body).toContain('https://example.com/raw.png');
});

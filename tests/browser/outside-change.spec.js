// The data file changes on another computer while a note is open (spec edge cases, FR-024, FR-036).
const { test, expect } = require('./support/app');
const h = require('./support/editor');
const { note, workspace, editor, block, caret, stored, openNotes, openTask, changeElsewhere } = h;

const file = () => workspace([note('n1', 'Garden plan', 'mine\n\nsecond\n')]);
const theirs = (data) => { data.notes[0].body = 'theirs\n\nsecond\n'; data.notes[0].updatedAt = new Date(Date.now() + 60000).toISOString(); };
const open = async (name, app, page) => {
  if (name === 'Notes') return openNotes(app, page, file());
  await openTask(app, page, file());
  await page.locator('.nt-static').filter({ hasText: 'mine' }).click();
  await expect(editor(page)).toHaveAttribute('contenteditable', 'true');
};
const shownBody = (app, page) => page.locator('.nt:not(.nt-draft)').filter({ hasText: 'theirs' }).first();
const copies = (app) => Object.entries(app.disk.backups).filter(([name]) => !name.startsWith('before-new-editor'));

for (const name of ['Notes', 'Task']) {
  test.describe(`on the ${name} page`, () => {
    test('the outside version shows, history is cleared and the old editor never writes over it', async ({ app, page }) => {
      await open(name, app, page);
      await caret(block(page, 'second'), 'end');
      await page.keyboard.type(' typed');
      await expect.poll(() => stored(app, 'n1').body).toBe('mine\n\nsecond typed\n');
      await changeElsewhere(app, page, theirs);
      await expect(shownBody(app, page)).toBeVisible();
      await expect(page.locator('.nt').filter({ hasText: 'mine' })).toHaveCount(0);
      const live = page.locator('.nt:not(.nt-static):not(.nt-draft)');
      if (!(await live.count())) await shownBody(app, page).click();
      await block(page, 'theirs').click();
      await page.keyboard.press('ControlOrMeta+z');
      await page.waitForTimeout(300);
      expect(stored(app, 'n1').body).toBe('theirs\n\nsecond\n');
      await caret(block(page, 'theirs'), 'end');
      await page.keyboard.type('!');
      await expect.poll(() => stored(app, 'n1').body).toBe('theirs!\n\nsecond\n');
    });

    test('an open Markdown view closes and does not write over the outside version', async ({ app, page }) => {
      await open(name, app, page);
      await block(page, 'second').click({ button: 'right' });
      await page.locator('.nt-actions').getByRole('menuitem', { name: 'Edit as Markdown' }).click();
      await page.locator('.nt-source textarea').fill('in the view');
      await expect.poll(() => stored(app, 'n1').body).toBe('mine\n\nin the view\n');
      await changeElsewhere(app, page, theirs);
      await expect(page.locator('.nt-source')).toHaveCount(0);
      await expect(shownBody(app, page)).toBeVisible();
      await page.waitForTimeout(300);
      expect(stored(app, 'n1').body).toBe('theirs\n\nsecond\n');
    });

    test('when the typed version could not be written first, a copy is kept and later keys write nothing', async ({ app, page }) => {
      await open(name, app, page);
      await caret(block(page, 'second'), 'end');
      await page.waitForTimeout(200);
      /* the other computer's version lands between this page's last read and its next write */
      const file_ = app.saved();
      theirs(file_); file_.rev = 'elsewhere'; file_.savedAt = Date.now() + 60000;
      const real = app.disk.invoke;
      let arrived = false;
      app.disk.invoke = async (command, args) => {
        if (command === 'write_data' && !arrived) { arrived = true; app.disk.file = JSON.stringify(file_); }
        return real(command, args);
      };
      /* typed at a person's pace, so the other version arrives while keys are still coming */
      await page.keyboard.type(' clash', { delay: 60 });
      await expect(shownBody(app, page)).toBeVisible();
      await expect.poll(() => copies(app).some(([n, text]) => n.startsWith('conflict') && JSON.parse(text).notes[0].body.startsWith('mine\n\nsecond '))).toBe(true);
      await page.waitForTimeout(300);
      expect(stored(app, 'n1').body).toBe('theirs\n\nsecond\n');
      await expect(page.locator('.nt:not(.nt-static):not(.nt-draft)')).not.toBeFocused();
    });
  });
}

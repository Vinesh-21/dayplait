// Shared helpers for the note editor's browser tests. Notes here are invented.
const { expect, day, task } = require('./app');
const { data } = require('../../helpers');

const STAMP = '2026-01-02T10:00:00.000Z';
const note = (id, title, body, extra) => Object.assign({ id, title, tags: [], task: 'TASK-101', pinned: false, body, createdAt: STAMP, updatedAt: STAMP }, extra);

/** A data file holding the given notes, newest first so the first one opens on the Notes page. */
function workspace(notes, extra) {
  return data(Object.assign({ tasks: [task(101, { title: 'Prepare the garden plan' }), task(102, { title: 'Order tools' })], notes }, extra));
}

/** Everything the old preview formatted, and things the editor shows as written. */
const EVERYTHING = [
  '# Beds', '## Spring', '### Week one', 'Plan for **spring** with `compost`.', '- tomatoes', '  - cherry', '1. dig', '7. water', '- [ ] order seeds', '- [x] clean tools',
  '> ask before cutting', '```', 'water --twice', '# not a heading', '```', 'See [[Seed list]] and #TASK-102.', '#### small print [[Seed list]]', '<br> raw **markup**',
  '---', '| a | b |', '|---|---|', '| 1 | 2 |', 'line one', 'line two', '',
].join('\n');

const editor = (page) => page.locator('.nt:not(.nt-static)').first();
const blocks = (page) => editor(page).locator('.nt-block');
const block = (page, text) => blocks(page).filter({ hasText: text }).first();

/* clicking at either end of a block's text puts the cursor there on every system */
async function caret(locator, where) {
  const text = locator.locator('.nt-text').first();
  const target = (await text.count()) ? text : locator;
  const box = await target.boundingBox();
  /* the middle of a one-line block is on its line, also where a code block has padding; a position is
     counted from inside the border, so it stays clear of the right edge */
  await target.click({ position: { x: where === 'start' ? 1 : box.width - 8, y: box.height / 2 } });
}

const stored = (app, id) => app.saved().notes.find((n) => n.id === id);
const expectBody = (app, id, body) => expect.poll(() => stored(app, id).body, { message: 'stored text of ' + id }).toBe(body);

/** Open the Notes page ready for typing. */
async function openNotes(app, page, file) {
  await app.desktop(file);
  await app.open('Notes.dc.html');
  await expect(editor(page)).toHaveAttribute('contenteditable', 'true');
}

async function openTaskPage(app, page, id = 'TASK-101') {
  await page.addInitScript((task) => { if (!window.sessionStorage.getItem('opened')) { window.sessionStorage.setItem('opened', '1'); window.sessionStorage.setItem('dayplait-focus', JSON.stringify({ page: 'task', id: task })); } }, id);
  await app.open('Task.dc.html');
}
async function openTask(app, page, file, id = 'TASK-101') {
  await app.desktop(file);
  await openTaskPage(app, page, id);
}

/** The full editor, with its toolbar and every block type, on the Task page (the Notes page has neither:
    specs/002-lite-notion-note-page). The data file is already in place; the first note is opened for typing. */
async function openRichPage(app, page) {
  await openTaskPage(app, page);
  await page.locator('.nt-static:not(.nt-draft)').first().locator('.nt-block').last().click();
  await expect(editor(page)).toHaveAttribute('contenteditable', 'true');
}
async function openRich(app, page, file) {
  await app.desktop(file);
  await openRichPage(app, page);
}

/** The names of the copies made before the editor first changed anything. */
const firstUseCopies = (app) => Object.keys(app.disk.backups).filter((n) => n.startsWith('before-new-editor-'));

/** Change the data file as another computer would, then let the app notice. */
async function changeElsewhere(app, page, change) {
  const file = app.saved();
  change(file);
  file.rev = 'elsewhere-' + Math.random().toString(36).slice(2);
  file.savedAt = Date.now() + 60000;
  app.disk.file = JSON.stringify(file);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
}

module.exports = { note, workspace, EVERYTHING, editor, blocks, block, caret, stored, expectBody, openNotes, openTask, openRich, openRichPage, firstUseCopies, changeElsewhere, STAMP };

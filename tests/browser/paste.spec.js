// User Story 4: pasting and copying (acceptance scenarios 1 to 5, FR-029 to FR-031, SC-008).
// The test harness fails any test that asks for something outside the app.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('./support/app');
const h = require('./support/editor');
const f = require('./support/files');
const { note, workspace, editor, blocks, block, caret, stored, expectBody, openNotes, STAMP } = h;

const sample = (name) => fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'paste', name), 'utf8');
const one = (body, extra) => workspace([note('n1', 'Garden plan', body), note('n2', 'Other', '')], extra);
const lines = (app, id = 'n1') => stored(app, id).body.split('\n').filter((l) => l.trim() !== '');
const expectLines = (app, expected, id) => expect.poll(() => lines(app, id), { message: 'stored lines' }).toEqual(expected);
const toast = (page) => page.locator('#wd-toast');
const pictures = (page) => editor(page).locator('.nt-picture');
const names = (app) => Object.keys(app.disk.images);
const pause = (page) => page.waitForTimeout(150);

/* an empty note is entered; otherwise a test places the cursor itself, since two clicks close
   together would select a word */
async function open(app, page, body = '') {
  await openNotes(app, page, one(body));
  if (!body) { await editor(page).click(); await pause(page); }
}
/* the editor learns of a cursor moved by the keyboard a moment later, as it does before any real paste */
const paste = async (page, given) => { await pause(page); return f.paste(editor(page), given); };

const WEB = ['# Planting calendar', 'Sow **beans** in *late spring*, not ~~winter~~. See the [full calendar](https://example.com/calendar).', '## Order of work', '- Clear the beds', '  - Lift the **old** roots', '- Add compost', '3. Sow', '4. Water', '### Seed amounts', '| Seed | Grams |', '| --- | ---: |', '| Beans | 50 |', '| Basil \\| dwarf | 5 |', '> Never sow into frozen soil.', '```sh', 'water --twice', '  # keep   spacing', '```', '---', 'Last words with `inline code`.', 'A second line.'];

test.describe('formatted text (scenario 1, SC-008)', () => {
  test('from a web page keeps its structure and drops other styling', async ({ app, page }) => {
    await open(app, page);
    expect(await paste(page, { html: sample('web.html'), text: 'the plain form' })).toBe(true);
    await expectLines(app, WEB);
    await expect(editor(page).locator('[style]:not(.nt-insert)')).toHaveCount(0);
    await expect(editor(page)).not.toContainText('the plain form');
    await page.keyboard.press('ControlOrMeta+z');
    await expectBody(app, 'n1', '');
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expectLines(app, WEB);
  });

  test('from a word processor keeps headings, lists, formats, links and tables', async ({ app, page }) => {
    await open(app, page);
    await paste(page, { html: sample('word.html') });
    await expectLines(app, ['# Shed inventory', 'Kept in the **east** corner, *mostly*.', '- Two spades', '  - one is bent', '1. Oil the shears', '| **Tool** | **Count** |', '| --- | --- |', '| Rake | 1 |', '[Where to buy](https://example.com/tools)']);
    await expect(toast(page)).toContainText('on this computer');
    expect(names(app)).toHaveLength(0);
  });

  test('from an online document reads bold, italic and strikethrough from its styles', async ({ app, page }) => {
    await open(app, page);
    await paste(page, { html: sample('docs.html') });
    await expectLines(app, ['## Harvest notes', 'The **first** crop was *small* ~~gone~~', '- pick early']);
  });

  test('a single paragraph joins the line it is pasted into', async ({ app, page }) => {
    await open(app, page, 'water  now\n');
    await caret(block(page, 'water'), 'start');
    await pause(page);
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
    await paste(page, { html: '<p>the <b>beds</b></p>' });
    await expectBody(app, 'n1', 'water the **beds** now\n');
    await page.keyboard.type('!');
    /* typing goes on in the format it follows */
    await expectBody(app, 'n1', 'water the **beds!** now\n');
  });

  test('several blocks split the line they are pasted into', async ({ app, page }) => {
    await open(app, page, 'before after\n');
    await caret(block(page, 'before'), 'start');
    await pause(page);
    for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight');
    await paste(page, { html: '<p>one</p><h2>two</h2><p>three </p>' });
    await expectLines(app, ['before one', '## two', 'threeafter']);
  });

  test('replaces a selection, and one Undo brings it back', async ({ app, page }) => {
    await open(app, page, 'old words here\n');
    await caret(block(page, 'old'), 'start');
    await pause(page);
    for (let i = 0; i < 9; i++) await page.keyboard.press('Shift+ArrowRight');
    await paste(page, { text: 'new' });
    await expectBody(app, 'n1', 'new here\n');
    await page.keyboard.press('ControlOrMeta+z');
    await expectBody(app, 'n1', 'old words here\n');
  });

  test('into a table cell stays on one line', async ({ app, page }) => {
    await open(app, page, '| a |\n| --- |\n| x |\n');
    await editor(page).locator('td').click({ position: { x: 60, y: 10 } });
    await pause(page);
    await paste(page, { text: ' one\ntwo\n\nthree' });
    await expectBody(app, 'n1', '| a |\n| --- |\n| x one two three |\n');
    await paste(page, { html: '<h2>four</h2><ul><li><b>five</b></li></ul>' });
    await expectBody(app, 'n1', '| a |\n| --- |\n| x one two threefour **five** |\n');
    await expect(editor(page).locator('tr')).toHaveCount(2);
  });
});

test.describe('plain text (scenario 2)', () => {
  test('Markdown appears formatted, and one Undo returns it as typed text', async ({ app, page }) => {
    await open(app, page);
    await paste(page, { text: sample('plan.md') });
    await expectLines(app, ['## Weekend', '- [ ] mend the **gate**', '- [x] sweep', '  - behind the shed', '1. dig', '2. rake', '> mind the bulbs', '| Bed | Crop |', '| --- | ---: |', '| 1 | peas |', '```sh', 'echo done', '```', '[guide](https://example.com/guide) and `code`']);
    await expect(editor(page).locator('table')).toHaveCount(1);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(editor(page).locator('table')).toHaveCount(0);
    await expect(block(page, 'Weekend')).toHaveText('## Weekend');
    await expect(block(page, 'mend')).toHaveText('- [ ] mend the **gate**');
    await expect(blocks(page).filter({ hasText: '```sh' })).toHaveAttribute('data-block-type', 'paragraph');
    await app.open('Notes.dc.html');
    await expect(block(page, 'Weekend')).toHaveText('## Weekend');
    await expect(editor(page).locator('table, strong, pre')).toHaveCount(0);
  });

  for (const text of ['5 * 3 * 2', 'a_b and *x* [[Plan]] #TASK-101', '#### four', 'C:\\temp\\*.txt']) {
    test(`without a marker stays literal: ${text}`, async ({ app, page }) => {
      await open(app, page);
      await paste(page, { text });
      await expect(blocks(page).first()).toHaveText(text);
      await expect.poll(() => stored(app, 'n1').body).not.toBe('');
      await app.open('Notes.dc.html');
      await expect(blocks(page).first()).toHaveText(text);
      await expect(editor(page).locator('strong, em, .nt-ref')).toHaveCount(0);
    });
  }

  test('several lines stay separate lines', async ({ app, page }) => {
    await open(app, page, 'start \n');
    await caret(block(page, 'start'), 'end');
    await pause(page);
    await paste(page, { text: 'one\r\ntwo\n\nfour' });
    await expect(blocks(page)).toContainText(['start one', 'two', '', 'four']);
    await page.keyboard.type('!');
    await expectLines(app, ['start one', 'two', 'four!']);
  });

  test('a "5 * 3" sum, then a heading, then one Undo (quickstart 16)', async ({ app, page }) => {
    await open(app, page);
    await paste(page, { text: '5 * 3 * 2' });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(600);
    await paste(page, { text: '## Plan' });
    await expect(editor(page).getByRole('heading', { name: 'Plan' })).toBeVisible();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(blocks(page).nth(1)).toHaveText('## Plan');
    await expect(blocks(page).first()).toHaveText('5 * 3 * 2');
  });
});

test.describe('never formatted (scenarios 3 and 4)', () => {
  const GIVEN = { text: '# not **this**\n  two  spaces', html: '<h1>other</h1>' };

  test('inside a code block, character for character', async ({ app, page }) => {
    await open(app, page, '```\ncode \n```\n');
    await caret(block(page, 'code'), 'end');
    await pause(page);
    await paste(page, GIVEN);
    await expectBody(app, 'n1', '```\ncode # not **this**\n  two  spaces\n```\n');
  });

  test('inside a line shown as written', async ({ app, page }) => {
    await open(app, page, '#### small \n');
    await caret(block(page, 'small'), 'end');
    await pause(page);
    await paste(page, { text: '**x**', html: '<b>x</b>' });
    await expectBody(app, 'n1', '#### small **x**\n');
  });

  test('with Ctrl or Cmd + Shift + V', async ({ app, page }) => {
    await open(app, page);
    /* the keys are made inside the page: pressed for real, some systems also paste whatever the
       computer's clipboard happens to hold */
    await editor(page).evaluate((element) => element.dispatchEvent(new KeyboardEvent('keydown', { key: 'V', code: 'KeyV', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })));
    await f.paste(editor(page), GIVEN);
    await expect(blocks(page).first()).toHaveText('# not **this**');
    await expect(blocks(page).nth(1)).toHaveText('  two  spaces');
    await expect(editor(page).locator('h1, strong, [role=heading]')).toHaveCount(0);
    await page.waitForTimeout(400);
    await expect(blocks(page)).toHaveCount(2);
    /* the next ordinary paste is formatted again */
    await page.keyboard.press('Enter');
    await paste(page, { html: '<h2>again</h2>' });
    await expect(editor(page).getByRole('heading', { name: 'again' })).toBeVisible();
  });
});

test.describe('pictures (FR-028, FR-029)', () => {
  test('a picture file alone is added', async ({ app, page }) => {
    await open(app, page);
    await paste(page, { files: [f.picture()] });
    await expect(pictures(page).locator('img')).toBeVisible();
    await expect.poll(() => stored(app, 'n1').body).toContain('![](Images/');
    await page.keyboard.press('ControlOrMeta+z');
    await expectBody(app, 'n1', '');
  });

  test('a picture on its own, even if formatted text describes it, is added as a picture', async ({ app, page }) => {
    await open(app, page);
    await paste(page, { files: [f.picture()], html: '<meta charset="utf-8"><img src="https://example.com/seen.png" alt="seen">', text: 'https://example.com/seen.png' });
    await expect(pictures(page)).toHaveCount(1);
    await expect.poll(() => stored(app, 'n1').body).toContain('Images/');
    expect(stored(app, 'n1').body).not.toContain('example.com');
  });

  test('formatted text wins over files and plain text when it holds more than a picture', async ({ app, page }) => {
    await open(app, page);
    await paste(page, { files: [f.picture()], html: '<p>words <b>here</b></p>', text: 'words here' });
    await expectBody(app, 'n1', 'words **here**');
    expect(names(app)).toHaveLength(0);
  });

  test('carried pictures are saved, web pictures become links, others are left out, with one notice', async ({ app, page }) => {
    await open(app, page);
    await paste(page, { html: sample('pictures.html') });
    await expect(pictures(page)).toHaveCount(1);
    await expect(pictures(page).locator('img')).toHaveAttribute('alt', 'carried picture');
    await expectLines(app, ['Before', `![carried picture](Images/${names(app)[0]})`, '[remote picture](https://example.com/remote.png)', 'http://example.com/second.png', 'After']);
    await expect(toast(page)).toHaveCount(1);
    for (const part of ['2 pictures on other websites', 'on this computer', 'could not be read']) await expect(toast(page)).toContainText(part);
    await page.keyboard.press('ControlOrMeta+z');
    await expectBody(app, 'n1', '');
  });

  test('at most 20 in one paste', async ({ app, page }) => {
    await open(app, page);
    await paste(page, { files: Array.from({ length: 23 }, (_, i) => f.picture(`p${i}.png`, 10, 10, i * 10)) });
    await expect(pictures(page)).toHaveCount(20);
    await expect(toast(page)).toContainText('At most 20');
  });

  test('a Markdown picture from a website becomes a link', async ({ app, page }) => {
    await open(app, page);
    await paste(page, { text: '![a rake](https://example.com/rake.png)' });
    await expectBody(app, 'n1', '[a rake](https://example.com/rake.png)');
    await expect(toast(page)).toContainText('website');
  });
});

test('hostile content runs nothing and asks for nothing (FR-031)', async ({ app, page }) => {
  await open(app, page);
  await paste(page, { html: sample('hostile.html') });
  await expect(editor(page)).toContainText('Safe words');
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__ran)).toBeUndefined();
  await expect(editor(page).locator('script, iframe, object, embed, style, link, video, audio, form, input, button, svg, meta, base, [onclick], [onerror]')).toHaveCount(0);
  const body = () => stored(app, 'n1').body;
  await expect.poll(body).toContain('a file');
  for (const gone of ['javascript:', 'data:text', 'invisible instruction', 'also hidden', 'templated', 'noscript text', 'Send', 'typed']) expect(body(), gone).not.toContain(gone);
  expect(body()).toContain('[a file](file:///etc/passwd)');
  expect(body()).toContain('kept text');
  expect(body()).toContain('styled');
  /* a picture on a website stays only as a link to it */
  await expect(editor(page).locator('.nt-link')).toHaveText(['outside', 'a file']);
});

test('formatted text dropped from elsewhere arrives the same way', async ({ app, page }) => {
  await open(app, page, 'here\n');
  await block(page, 'here').evaluate((element) => {
    const data = new DataTransfer();
    data.setData('text/html', '<p><b>dropped</b> words<img src="https://example.com/d.png" onerror="window.__ran=1"></p>');
    data.setData('text/plain', 'dropped words');
    const box = element.getBoundingClientRect();
    element.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data, clientX: box.right - 4, clientY: box.top + box.height / 2 }));
  });
  await expect.poll(() => stored(app, 'n1').body).toContain('**dropped** words');
  expect(await page.evaluate(() => window.__ran)).toBeUndefined();
});

test.describe('copying (scenario 5)', () => {
  const bytes = f.png(30, 20);
  const name = require('crypto').createHash('sha256').update(bytes).digest('hex') + '.png';
  const BODY = ['# Beds', 'Water **daily** with *care*, ~~never~~ `less` [guide](https://example.com/g) [[Other]] #TASK-101', '- one', '  - two', '3. three', '- [x] done', '> quote', '```js', 'let a = 1;', '  indented', '```', '---', '| a | b |', '| --- | ---: |', '| 1 | 2 |', `![bed plan](Images/${name} "width=25")`, '#### small', 'end'].join('\n\n').replace('- one\n\n  - two\n\n3. three\n\n- [x] done', '- one\n  - two\n3. three\n- [x] done').replace('```js\n\nlet a = 1;\n\n  indented\n\n```', '```js\nlet a = 1;\n  indented\n```').replace('| a | b |\n\n| --- | ---: |\n\n| 1 | 2 |', '| a | b |\n| --- | ---: |\n| 1 | 2 |') + '\n';

  async function openFull(app, page) {
    await app.desktop(one(BODY));
    app.disk.images[name] = bytes.toString('base64');
    await app.open('Notes.dc.html');
    await expect(editor(page)).toHaveAttribute('contenteditable', 'true');
    await expect(pictures(page).locator('img')).toBeVisible();
    await block(page, 'end').click();
    await pause(page);
  }
  const everything = async (page) => { await page.keyboard.press('ControlOrMeta+a'); await pause(page); return f.copy(editor(page)); };

  test('gives a formatted version with real addresses and a readable plain one', async ({ app, page }) => {
    await openFull(app, page);
    const got = await everything(page);
    expect(got.prevented).toBe(true);
    for (const part of ['<h1>Beds</h1>', '<strong>daily</strong>', '<em>care</em>', '<s>never</s>', '<code>less</code>', '<a href="https://example.com/g">guide</a>', '<ul>', '<ol start="3">', '<blockquote>', '<pre>', '<hr>', '<table>', '<th>a</th>', 'data:image/png;base64,', 'alt="bed plan"']) expect(got.html, part).toContain(part);
    expect(got.text).toBe(['Beds', 'Water daily with care, never less guide Other #TASK-101', '- one', '  - two', '3. three', '- done', 'quote', 'let a = 1;\n  indented', '', 'a\tb', '1\t2', 'bed plan', '#### small', 'end'].join('\n'));
    expect(stored(app, 'n1').updatedAt).toBe(STAMP);
  });

  test('pasted into another note arrives as it was', async ({ app, page }) => {
    await openFull(app, page);
    const got = await everything(page);
    await page.getByRole('button', { name: /Other/ }).first().click();
    await expect(editor(page)).toHaveAttribute('data-placeholder', /Write here/);
    await editor(page).click();
    await pause(page);
    await paste(page, got);
    await expect.poll(() => stored(app, 'n2').body.trim()).toBe(BODY.trim());
    expect(names(app)).toHaveLength(1);
  });

  test('part of a line is copied and pasted as part of a line', async ({ app, page }) => {
    await open(app, page, 'see **the beds** today\n\nthen \n');
    await caret(block(page, 'today'), 'start');
    await pause(page);
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    for (let i = 0; i < 8; i++) await page.keyboard.press('Shift+ArrowRight');
    await pause(page);
    const got = await f.copy(editor(page));
    expect(got.text).toBe('the beds');
    expect(got.html).toContain('<strong>the beds</strong>');
    await caret(block(page, 'then'), 'end');
    await pause(page);
    await paste(page, got);
    await expectBody(app, 'n1', 'see **the beds** today\n\nthen **the beds**\n');
  });

  test('text in a code block is copied character for character', async ({ app, page }) => {
    await open(app, page, '```\n**a**  b\n```\n');
    await caret(block(page, 'b'), 'start');
    await pause(page);
    for (let i = 0; i < 8; i++) await page.keyboard.press('Shift+ArrowRight');
    await pause(page);
    expect((await f.copy(editor(page))).text).toBe('**a**  b');
  });

  test('cut removes what it copies, and one Undo returns it', async ({ app, page }) => {
    await open(app, page, 'keep\n\n- gone\n\nlast\n');
    await caret(block(page, 'gone'), 'start');
    await pause(page);
    for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowRight');
    await pause(page);
    const got = await f.copy(editor(page), 'cut');
    expect(got.text).toBe('gone');
    await expect.poll(() => stored(app, 'n1').body).not.toContain('gone');
    await page.keyboard.press('ControlOrMeta+z');
    await expectBody(app, 'n1', 'keep\n\n- gone\n\nlast\n');
  });
});

test.describe('Paste in the actions menu (FR-037)', () => {
  const menuPaste = async (page, text) => { await block(page, text).click({ button: 'right' }); await page.locator('.nt-actions').getByRole('menuitem', { name: 'Paste' }).click(); };
  /* what the system's clipboard would hand over, or its refusal */
  const clipboard = (page, forms) => page.evaluate((given) => {
    const read = given ? async () => [{ types: Object.keys(given), getType: async (type) => new Blob([given[type]], { type }) }] : async () => { throw new DOMException('no', 'NotAllowedError'); };
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { read, readText: given ? async () => given['text/plain'] : read } });
  }, forms);

  test('takes the place of the whole block when nothing is selected', async ({ app, page }) => {
    await open(app, page, 'first\n\nsecond\n\nthird\n');
    await clipboard(page, { 'text/html': '<h2>pasted</h2>', 'text/plain': 'pasted' });
    await menuPaste(page, 'second');
    await expectBody(app, 'n1', 'first\n\n## pasted\n\nthird\n');
    await page.keyboard.press('ControlOrMeta+z');
    await expectBody(app, 'n1', 'first\n\nsecond\n\nthird\n');
  });

  test('says what to do when the system refuses, and changes nothing', async ({ app, page }) => {
    await open(app, page, 'stays\n');
    await clipboard(page, null);
    await menuPaste(page, 'stays');
    await expect(toast(page)).toContainText('Ctrl or Cmd + V');
    await page.waitForTimeout(200);
    expect(stored(app, 'n1').updatedAt).toBe(STAMP);
  });
});

test('a read-only note takes nothing', async ({ app, page }) => {
  await app.desktop(one('locked\n'));
  app.disk.failBackups = 'The disk is full';
  await app.open('Notes.dc.html');
  await block(page, 'locked').click();
  await paste(page, { text: 'no', files: [f.picture()] });
  await page.waitForTimeout(300);
  expect(stored(app, 'n1').body).toBe('locked\n');
  expect(names(app)).toHaveLength(0);
});

test.describe('selections that reach across kinds of block', () => {
  test('pasting over a selection that starts in code does not break the note', async ({ app, page }) => {
    await open(app, page, '```\ncode here\n```\n\nafter words\n');
    await caret(block(page, 'code'), 'start');
    await pause(page);
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    await block(page, 'after').click({ modifiers: ['Shift'], position: { x: 1, y: 10 } });
    await paste(page, { html: '<h2>new</h2><p><b>bold</b></p>' });
    await expectLines(app, ['```', 'code', '```', '## new', '**bold**', 'after words']);
    await page.keyboard.press('ControlOrMeta+z');
    await expectBody(app, 'n1', '```\ncode here\n```\n\nafter words\n');
  });

  test('copying chosen cells gives a table', async ({ app, page }) => {
    await open(app, page, '| a | b |\n| --- | --- |\n| 1 | 2 |\n');
    await editor(page).locator('th').first().click();
    await pause(page);
    await editor(page).locator('td').nth(1).click({ modifiers: ['Shift'] });
    await pause(page);
    const got = await f.copy(editor(page));
    expect(got.text).toBe('a\tb\n1\t2');
    expect(got.html).toContain('<table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table>');
  });

  test('a carried picture pasted into a cell goes after the table', async ({ app, page }) => {
    await open(app, page, '| a |\n| --- |\n| x |\n');
    await editor(page).locator('td').click({ position: { x: 60, y: 10 } });
    await pause(page);
    await paste(page, { html: `<p>word <img src="data:image/png;base64,${f.png(8, 8).toString('base64')}" alt="dot"></p>` });
    await expect(pictures(page)).toHaveCount(1);
    await expect.poll(() => stored(app, 'n1').body).toMatch(/\| x ?word \|\n\n!\[dot\]\(Images\//);
  });
});

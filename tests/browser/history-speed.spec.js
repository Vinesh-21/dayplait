// User Story 4: every change undoes and redoes, nothing typed is lost, and large notes stay quick
// (scenario 6, FR-032, SC-006, SC-007, SC-010). Times are for a recent laptop; shared test machines
// are slower and are given more.
const { test, expect } = require('./support/app');
const h = require('./support/editor');
const f = require('./support/files');
const { note, workspace, editor, blocks, block, caret, stored, expectBody, openNotes, openRichPage } = h;

const SLOW = process.env.CI ? 3 : 1;
const action = async (page, name) => { await page.keyboard.press('Shift+F10'); await page.locator('.nt-actions').getByRole('menuitem', { name, exact: true }).click(); };

test('each kind of change is undone and redone in order', async ({ app, page }) => {
  const bytes = f.png(300, 100);
  const name = require('crypto').createHash('sha256').update(bytes).digest('hex') + '.png';
  const start = `words here\n\n- [ ] task\n\n| a |\n| --- |\n| 1 |\n\n![](Images/${name})\n\nend\n`;
  await app.desktop(workspace([note('n1', 'Garden plan', start)]));
  app.disk.images[name] = bytes.toString('base64');
  await openRichPage(app, page);
  await expect(editor(page).locator('.nt-picture img')).toBeVisible();
  const seen = [start];
  /* waits for the change to be stored, then long enough for the next one to be a step of its own */
  const step = async (label, change) => {
    await change();
    await expect.poll(() => stored(app, 'n1').body, { message: label }).not.toBe(seen[seen.length - 1]);
    await page.waitForTimeout(650);
    seen.push(stored(app, 'n1').body);
  };
  await step('typing', async () => { await caret(block(page, 'words'), 'end'); await page.waitForTimeout(150); await page.keyboard.type(' typed'); });
  await step('formatting', async () => { for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowLeft'); await page.keyboard.press('ControlOrMeta+b'); });
  await step('block type', async () => { await caret(block(page, 'words'), 'end'); await page.waitForTimeout(150); await page.getByRole('button', { name: 'Insert block' }).click(); await page.locator('.nt-slash').getByRole('option', { name: 'Quote' }).click(); });
  await step('paste', async () => { await f.paste(editor(page), { html: '<p> and <i>pasted</i></p>' }); });
  await step('tick', () => block(page, 'task').getByRole('checkbox').click());
  await step('table row', async () => { await editor(page).locator('td').click(); await page.waitForTimeout(150); await action(page, 'Add row below'); });
  await step('picture size', async () => { await editor(page).locator('.nt-picture img').click(); await page.waitForTimeout(150); await action(page, 'Smaller'); });
  await step('description', async () => { await action(page, 'Description'); await page.getByRole('textbox', { name: 'Picture description' }).fill('bed'); await page.keyboard.press('Enter'); });
  await step('Markdown view', async () => { await block(page, 'end').click({ button: 'right' }); await page.locator('.nt-actions').getByRole('menuitem', { name: 'Edit as Markdown' }).click(); await page.locator('.nt-source textarea').fill('## end'); await page.keyboard.press('ControlOrMeta+Enter'); });
  await step('removal', async () => { await editor(page).locator('.nt-picture img').click(); await page.waitForTimeout(150); await page.keyboard.press('Backspace'); });
  for (let i = seen.length - 2; i >= 0; i--) {
    await page.keyboard.press('ControlOrMeta+z');
    await expectBody(app, 'n1', seen[i]);
  }
  for (let i = 1; i < seen.length; i++) {
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expectBody(app, 'n1', seen[i]);
  }
});

/* about 10,000 words, of every ordinary kind */
function long() {
  const words = 'water the beds early and mind the bulbs while the soil is still cool'.split(' ');
  const line = (i) => Array.from({ length: 14 }, (_, k) => words[(i + k) % words.length]).join(' ');
  const out = [];
  for (let i = 0; i < 720; i++) {
    out.push(i % 40 === 0 ? `## Week ${i / 40 + 1}` : i % 7 === 0 ? `- ${line(i)}` : i % 11 === 0 ? `${line(i)} **soon** [[Other]] #TASK-101` : line(i));
    if (i % 5 === 0) out.push('');
  }
  return out.join('\n') + '\n';
}
const LONG = long();
const report = (info, text) => info.annotations.push({ type: 'time', description: text });

test.describe('large notes', () => {
  /* timed alone, so that other tests do not slow them */
  test.describe.configure({ mode: 'serial' });

  test('a 10,000-word note opens within a second and typing stays quick (SC-006)', async ({ app, page }, info) => {
    expect(LONG.split(/\s+/).length).toBeGreaterThan(10000);
    await app.desktop(workspace([note('n1', 'Long', LONG), note('n2', 'Other', '')]));
    const began = Date.now();
    await app.open('Notes.dc.html');
    await expect(editor(page)).toHaveAttribute('contenteditable', 'true');
    await expect(blocks(page).last()).toBeAttached();
    const opened = Date.now() - began;
    report(info, `open ${opened} ms`);
    expect(opened).toBeLessThan(1000 * SLOW);
    await caret(blocks(page).nth(3), 'end');
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      window.__times = [];
      document.addEventListener('keydown', () => { const from = performance.now(); requestAnimationFrame(() => setTimeout(() => window.__times.push(performance.now() - from))); }, true);
    });
    for (const key of ' and then some more words') await page.keyboard.type(key, { delay: 20 });
    await page.waitForTimeout(300);
    const times = (await page.evaluate(() => window.__times)).sort((a, b) => a - b);
    const most = times[Math.floor(times.length * 0.95)];
    report(info, `typing: median ${times[times.length >> 1].toFixed(0)} ms, 95th ${most.toFixed(0)} ms`);
    expect(times.length).toBeGreaterThan(20);
    expect(most).toBeLessThan(100 * SLOW);
    await expect.poll(() => stored(app, 'n1').body).toContain('and then some more words');
  });

  for (const [form, given] of [['plain text', () => ({ text: LONG.replace(/[#*[\]-]/g, '') })], ['Markdown', () => ({ text: LONG })], ['formatted text', () => ({ html: LONG.split('\n').filter(Boolean).map((l) => `<p>${l}</p>`).join('') })]]) {
    test(`a 10,000-word paste of ${form} is shown, saved and accepting typing within a second (SC-010)`, async ({ app, page }, info) => {
      await openNotes(app, page, workspace([note('n1', 'Long', '')]));
      await editor(page).click();
      await page.waitForTimeout(200);
      const began = Date.now();
      await f.paste(editor(page), given());
      await page.keyboard.type('Q');
      await expect.poll(() => (stored(app, 'n1').body.match(/Q/g) || []).length, { intervals: [10, 20, 50] }).toBe(1);
      const took = Date.now() - began;
      report(info, `${form}: ${took} ms`);
      expect(stored(app, 'n1').body.split(/\s+/).length).toBeGreaterThan(9000);
      expect(took).toBeLessThan(1000 * SLOW);
    });
  }
});

test('nothing is lost in 50 trials of leaving straight after typing (SC-007)', async ({ app, page }) => {
  test.setTimeout(180000);
  await openNotes(app, page, workspace([note('n1', 'First note', 'one\n'), note('n2', 'Second note', 'two\n')]));
  const pick = (name) => page.getByRole('button', { name: new RegExp(name) }).first().click();
  const typed = { n1: [], n2: [] };
  for (let i = 0; i < 50; i++) {
    const id = i % 2 ? 'n2' : 'n1';
    const word = `w${i}x`;
    await pick(i % 2 ? 'Second note' : 'First note');
    await expect(editor(page)).toHaveAttribute('contenteditable', 'true');
    await caret(blocks(page).first(), 'end');
    await page.waitForTimeout(80);
    if (i % 5 === 4) {
      /* in the Markdown view, leaving without applying */
      await blocks(page).first().click({ button: 'right' });
      await page.locator('.nt-actions').getByRole('menuitem', { name: 'Edit as Markdown' }).click();
      await page.keyboard.type(' ' + word);
    } else await page.keyboard.type(' ' + word);
    typed[id].push(word);
    if (i % 10 === 9) {
      /* to another page at once, and back */
      await page.getByRole('link', { name: 'Tasks' }).click();
      await page.locator('.app-shell').waitFor();
      await page.getByRole('link', { name: 'Notes' }).click();
      await page.locator('.app-shell').waitFor();
    } else await pick(i % 2 ? 'First note' : 'Second note');
  }
  for (const id of ['n1', 'n2']) {
    await expect.poll(() => typed[id].filter((w) => !stored(app, id).body.includes(w)), { message: 'lost from ' + id }).toEqual([]);
  }
});

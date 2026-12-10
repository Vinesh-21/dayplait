// Review page of specs/004-workflow-pages-redesign: totals, interruptions, day stepper, standup sections, Export and Restore.
const { test, expect, sample, day, task } = require('./support/app');

const now = new Date().toISOString();
const item = (id, title, extra) => Object.assign({ id, title, task: '', done: false, date: day(0) }, extra);
const open = async (app, page, extra) => { await app.desktop(sample(Object.assign({ notes: [], doubts: [] }, extra))); await app.open('Day.dc.html'); };
const statValue = (page, label) => page.locator('span', { hasText: new RegExp('^' + label + '$') }).first().locator('xpath=following-sibling::span[1]');

test('the top numbers and the interruptions match the plan rows and the tagged log', async ({ app, page }) => {
  await open(app, page, {
    tasks: [task(101, { title: 'Garden', logs: [{ id: 'l1', at: now, text: 'x', tag: 'Blocked' }, { id: 'l2', at: now, text: 'y', tag: 'Moved out of today' }] })],
    plan: [item('a', 'One', { done: true }), item('b', 'Two', { unplanned: true, reason: 'Urgent' }), item('c', 'Three', { carriedOn: day(0) })],
  });
  await expect(statValue(page, 'Done')).toHaveText('1');
  await expect(statValue(page, 'Blocked')).toHaveText('1');
  await expect(statValue(page, 'Carried over')).toHaveText('1');
  const chart = page.locator('section', { has: page.getByRole('heading', { name: 'Interruptions' }) });
  await expect(chart).toContainText('Taken out of today');
  await expect(chart).toContainText('Urgent');
});

test('an empty week shows zeros and an empty chart without error', async ({ app, page }) => {
  await open(app, page, { tasks: [], plan: [] });
  await expect(statValue(page, 'Done')).toHaveText('0');
  await expect(page.getByText('No interruptions this week.')).toBeVisible();
  await expect(page.getByText('Nothing planned').first()).toBeVisible();
});

test('the day stepper shows one day at a time', async ({ app, page }) => {
  await open(app, page, { tasks: [], plan: [item('a', 'One')] });
  await expect(page.getByText('(today)')).toHaveCount(1);
  const before = await page.getByRole('heading', { name: 'Day by day' }).locator('xpath=ancestor::section').locator('span').first().textContent();
  const prev = page.getByRole('button', { name: 'Previous day' });
  if (await prev.isEnabled()) await prev.click(); else await page.getByRole('button', { name: 'Next day' }).click();
  const after = await page.getByRole('heading', { name: 'Day by day' }).locator('xpath=ancestor::section').locator('span').first().textContent();
  expect(after).not.toBe(before);
});

test('standup sections switch off and each has its own copy button', async ({ app, page }) => {
  await open(app, page, { tasks: [task(101, { status: 'blocked' })], plan: [item('a', 'Write')] });
  const draft = page.getByLabel('Standup draft');
  await expect(draft).toContainText('Blockers:');
  await draft.getByRole('checkbox', { name: 'Include Blockers' }).uncheck();
  await expect(draft).not.toContainText('is blocked');
  await draft.getByRole('checkbox', { name: 'Include Blockers' }).check();
  await expect(draft).toContainText('is blocked');
  await expect(draft.getByRole('button', { name: /^Copy / })).toHaveCount(3);
});

test('one Export menu offers JSON, Markdown and Restore; Restore asks first and cancelling changes nothing', async ({ app, page }) => {
  await open(app, page, { tasks: [task(101, { title: 'Garden' })], plan: [] });
  await page.getByRole('button', { name: /^Export/ }).click();
  await expect(page.getByRole('button', { name: 'Export JSON' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export Markdown' })).toBeVisible();
  await page.getByRole('button', { name: 'Restore from backup…' }).click();
  const backup = JSON.stringify(sample({ tasks: [task(201, { title: 'Other' })], notes: [] }));
  await page.getByLabel('Paste backup JSON').fill(backup);
  await page.getByRole('button', { name: 'Import pasted JSON' }).click();
  const ask = page.getByRole('alertdialog');
  await expect(ask).toContainText('Replace all your data?');
  await expect(ask).toContainText('1 task');
  await page.keyboard.press('Escape');
  await expect(ask).toBeHidden();
  expect(app.saved().tasks.map((x) => x.id)).toEqual(['TASK-101']);
  await page.getByRole('button', { name: 'Import pasted JSON' }).click();
  await page.getByRole('button', { name: 'Replace' }).click();
  await expect.poll(() => app.saved().tasks.map((x) => x.id)).toEqual(['TASK-201']);
  expect(Object.keys(app.disk.backups).length).toBeGreaterThan(0);
});

/* narrow windows, light and dark, and dialogs: the new controls on every page */
const { expect: ex } = require('@playwright/test');
for (const width of [340, 700]) {
  for (const dark of [false, true]) {
    test(`the four pages fit ${width} px, ${dark ? 'dark' : 'light'}`, async ({ app, page }) => {
      await page.setViewportSize({ width, height: 800 });
      const subs = [{ id: 's1', text: 'Buy seeds for the long bed', done: false }];
      const data = sample({
        dark,
        tasks: [task(101, { title: 'Prepare the garden plan with a rather long title', dateMode: 'single', date: day(-1), subs })],
        notes: [], plan: [item('a', 'A plan row with a long title', { task: 'TASK-101' })],
        doubts: [{ id: 'd1', text: 'A doubt asked of several people at once', task: 'TASK-101', askedTo: ['Ravi', 'Priya', 'Mei'], status: 'open', answer: '', askedAt: new Date(Date.now() - 3 * 86400000).toISOString() }],
      });
      await app.desktop(data);
      for (const name of ['Task', 'Main', 'Doubts', 'Day']) {
        await app.open(name + '.dc.html');
        await page.waitForTimeout(150);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), name).toBe(true);
        for (const b of await page.locator('main button:visible').all()) {
          const box = await b.boundingBox();
          if (box) { ex(box.x, name).toBeGreaterThanOrEqual(-0.5); ex(box.x + box.width, name + ' ' + (await b.textContent())).toBeLessThanOrEqual(width + 0.5); }
        }
      }
    });
  }
}

test('new controls have names and a visible focus ring', async ({ app, page }) => {
  await app.desktop(sample({ tasks: [task(101, { title: 'Garden' })], notes: [], plan: [item('a', 'Row')], doubts: [] }));
  await app.open('Task.dc.html');
  const nameless = await page.locator('main button:visible, main input:visible, main select:visible').evaluateAll((l) => l.filter((e) => !(e.getAttribute('aria-label') || e.textContent.trim() || (e.labels && e.labels.length) || e.getAttribute('placeholder'))).map((e) => e.outerHTML.slice(0, 80)));
  expect(nameless).toEqual([]);
  await page.getByRole('button', { name: 'Move Garden to' }).focus();
  const ring = await page.getByRole('button', { name: 'Move Garden to' }).evaluate((e) => { const s = getComputedStyle(e); return s.outlineStyle !== 'none' || s.boxShadow !== 'none'; });
  expect(ring).toBe(true);
});

test('500 tasks and 500 plan rows still reorder and move quickly', async ({ app, page }) => {
  const tasks = Array.from({ length: 500 }, (_, i) => task(101 + i, { title: 'Task ' + i }));
  const plan = Array.from({ length: 500 }, (_, i) => item('p' + i, 'Row ' + i));
  await app.desktop(sample({ tasks, notes: [], doubts: [], plan }));
  await app.open('Main.dc.html');
  await page.getByRole('button', { name: 'Move Row 499 in today’s plan' }).click();
  const start = Date.now();
  await page.getByRole('menuitem', { name: 'Move to top' }).click();
  await expect.poll(() => app.saved().plan[0].title).toBe('Row 499');
  expect(Date.now() - start).toBeLessThan(process.env.CI ? 3000 : 1500);
});

// Spec 007: the Review line counts what was finished this week by priority group
const doneAt = (n, title, effort, impact, extra) => task(n, Object.assign({ title, effort, impact, status: 'done', logs: [{ id: 'l' + n, at: new Date().toISOString(), text: 'x', tag: 'Done' }] }, extra));

test('Review says how many tasks finished this week in each group, leaving out zeros', async ({ app, page }) => {
  await open(app, page, { tasks: [doneAt(101, 'A', 'low', 'high'), doneAt(102, 'B', 'low', 'high'), doneAt(103, 'C', 'high', 'high'), doneAt(104, 'D'), task(105, { title: 'Open', effort: 'low', impact: 'low' })], plan: [] });
  await expect(page.getByText('Finished this week:')).toBeVisible();
  await expect(page.getByText('2 Quick Wins', { exact: true })).toBeVisible();
  await expect(page.getByText('1 Major Projects', { exact: true })).toBeVisible();
  await expect(page.getByText('1 not rated', { exact: true })).toBeVisible();
  await expect(page.getByText(/Fill Ins|Thankless/)).toHaveCount(0);
});

test('with no rated task the line is not shown', async ({ app, page }) => {
  await open(app, page, { tasks: [doneAt(101, 'A')], plan: [] });
  await expect(page.getByText('Finished this week:')).toHaveCount(0);
});

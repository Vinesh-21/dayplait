// Spec 006 SC-004: with 200 tasks (180 open, 20 done) the Tasks page lists only a short set until Older tasks is opened.
const { test, expect, sample, task } = require('./support/app');

test('200 tasks: 20 shown, Older tasks (180)', async ({ app, page }) => {
  const list = [];
  for (let i = 1; i <= 180; i++) list.push(task(1000 + i, { title: `Open ${i}`, createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString() }));
  for (let i = 1; i <= 20; i++) list.push(task(2000 + i, { title: `Done ${i}`, status: 'done' }));
  await app.desktop(sample({ tasks: list, notes: [], doubts: [] }));
  await app.open('Task.dc.html');
  await expect(page.getByRole('button', { name: 'Older tasks (180)' })).toBeVisible();
  await expect(page.getByRole('group', { name: /^Open \d+,/ })).toHaveCount(20);
});

// Spec 007 SC-004: with ratings on 200 tasks the Matrix opens and a move saves in under half a second.
test('200 rated tasks: the Matrix opens, and a move shows at once', async ({ app, page }) => {
  const list = [];
  const rate = [['low', 'high'], ['high', 'high'], ['low', 'low'], ['high', 'low'], [undefined, undefined]];
  for (let i = 1; i <= 200; i++) { const r = rate[i % 5]; list.push(task(1000 + i, { title: `Item ${i}`, effort: r[0], impact: r[1] })); }
  await app.desktop(sample({ tasks: list, notes: [], doubts: [] }));
  await app.open('Task.dc.html');
  const t0 = Date.now();
  await page.getByRole('button', { name: 'Matrix', exact: true }).click();
  await expect(page.getByRole('group', { name: /^Item \d+,/ })).toHaveCount(200);
  expect(Date.now() - t0).toBeLessThan(500);
  const t1 = Date.now();
  await page.getByLabel('Move Item 1 to').selectOption('thankless');
  await expect(page.getByText('TASK-1001 Item 1 moved to Thankless Tasks.')).toBeVisible();
  expect(Date.now() - t1).toBeLessThan(500);
});

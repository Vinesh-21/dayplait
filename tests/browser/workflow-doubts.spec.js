// Doubts page of specs/004-workflow-pages-redesign: grouping, filters, people, Mark as nudged, keeping an answer.
const { test, expect, sample, task } = require('./support/app');

const ago = (days) => new Date(Date.now() - days * 86400000 - 60000).toISOString();
const doubt = (id, text, extra) => Object.assign({ id, text, task: '', askedTo: ['Ravi'], status: 'open', answer: '', askedAt: ago(0.1) }, extra);
const open = async (app, page, doubts, extra) => { await app.desktop(sample(Object.assign({ tasks: [task(101, { title: 'Garden' })], notes: [], doubts }, extra))); await app.open('Doubts.dc.html'); };
const stored = (app, id) => app.saved().doubts.find((x) => x.id === id);

test('doubts regroup by Person, Task and Age, and the Learning and Stale filters narrow the list', async ({ app, page }) => {
  await open(app, page, [
    doubt('d1', 'Fresh one', { askedTo: ['Ravi', 'Priya'], task: 'TASK-101' }),
    doubt('d2', 'Old one', { askedAt: ago(3), learning: true }),
    doubt('d3', 'Nobody asked', { askedTo: [] }),
  ]);
  await expect(page.getByRole('heading', { name: 'Ravi' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Priya' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Not asked yet' })).toBeVisible();
  await page.getByRole('button', { name: 'Task', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'TASK-101 Garden' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'No task' })).toBeVisible();
  await page.getByRole('button', { name: 'Age', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '2 to 6 days' })).toBeVisible();
  await page.getByRole('button', { name: 'Stale only' }).click();
  await expect(page.getByText('Old one')).toBeVisible();
  await expect(page.getByText('Fresh one')).toHaveCount(0);
  await page.getByRole('button', { name: 'Learning only' }).click();
  await expect(page.getByText('Old one')).toBeVisible();
  await expect(page.getByText('Nobody asked')).toHaveCount(0);
});

test('people are shown as chips, each once, with names used before suggested', async ({ app, page }) => {
  await open(app, page, [doubt('d1', 'A question', { askedTo: ['Ravi', 'Priya'] })]);
  await page.getByLabel('Ask whom').or(page.locator('#nto')).first().fill('Mei, mei, Ravi');
  await page.getByPlaceholder(/Doubt|What|question/i).first().fill('Another');
  await page.getByRole('button', { name: 'Add doubt' }).click();
  await expect.poll(() => app.saved().doubts[0].askedTo).toEqual(['Mei', 'Ravi']);
  const names = await page.locator('datalist#people-list option').evaluateAll((l) => l.map((o) => o.value));
  expect(names.sort()).toEqual(['Mei', 'Priya', 'Ravi']);
  await expect(page.getByText('Another').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mei' })).toBeVisible();
});

test('Mark as nudged restarts the 2-day clock and keeps the asked date', async ({ app, page }) => {
  await open(app, page, [doubt('d1', 'Old question', { askedAt: ago(3) })]);
  await page.getByRole('button', { name: 'Stale only' }).click();
  await expect(page.getByText('Old question')).toBeVisible();
  await page.getByRole('button', { name: 'Nudge', exact: true }).click();
  await page.getByRole('button', { name: 'Mark as nudged' }).click();
  await expect.poll(() => stored(app, 'd1').nudgedAt).toBeTruthy();
  expect(Date.now() - Date.parse(stored(app, 'd1').askedAt)).toBeGreaterThan(2.9 * 86400000);
  await expect(page.getByText('Old question')).toHaveCount(0);
  await page.getByRole('button', { name: 'All doubts' }).click();
  await expect(page.getByText('Nudged')).toBeVisible();
});

test('an answer is kept as a note or in the task log, and answered doubts are in a collapsed section', async ({ app, page }) => {
  await open(app, page, [doubt('d1', 'Which seeds?', { task: 'TASK-101' })]);
  await page.getByRole('button', { name: 'Answer', exact: true }).click();
  await page.getByLabel('Answer', { exact: true }).fill('Basil');
  await page.getByRole('button', { name: 'Save answer' }).click();
  await expect.poll(() => stored(app, 'd1').answeredAt).toBeTruthy();
  await expect(page.getByText('Which seeds?')).toHaveCount(0);
  const toggle = page.getByRole('button', { name: 'Answered (1)' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await page.getByRole('button', { name: 'Save as note' }).click();
  await expect.poll(() => stored(app, 'd1').keptNote).toBeTruthy();
  expect(app.saved().notes[0].body).toContain('**Answer:** Basil');
  await expect(page.getByRole('button', { name: 'Saved as a note' })).toBeDisabled();
  await page.getByRole('button', { name: 'Add to task log' }).click();
  await expect.poll(() => stored(app, 'd1').keptLog).toBe('TASK-101');
  expect(app.saved().tasks[0].logs[0].tag).toBe('Progress');
});

test('with no doubts the page says so', async ({ app, page }) => {
  await open(app, page, []);
  await expect(page.getByText('No doubts in this view.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Answered (0)' })).toBeVisible();
});

// Spec 007: Effort and Impact ratings, the four groups and the Matrix view.
const { test, expect, sample, task } = require('./support/app');

const open = async (app, page, tasks, view) => {
  await app.desktop(sample({ tasks, notes: [], doubts: [] }));
  await app.open('Task.dc.html');
  if (view) await page.getByRole('button', { name: view, exact: true }).click();
};
const card = (page, title) => page.getByRole('group', { name: new RegExp('^' + title + ',') });
/* a card is picked up by its edge: the middle of a card is a select, which does not start a drag */
const grab = (page, title) => ({ dragTo: (to) => card(page, title).dragTo(to, { sourcePosition: { x: 8, y: 8 } }) });
const region = (page, name) => page.getByRole('region', { name, exact: true });
const stored = (app, n) => app.saved().tasks.find((t) => t.id === 'TASK-' + n);
const rated = (n, effort, impact, extra) => task(n, Object.assign({ title: 'Task ' + n, effort, impact }, extra));

test.describe('ratings', () => {
  test('a card has Effort and Impact selects, shows its group, and keeps the change after a reload', async ({ app, page }) => {
    await open(app, page, [task(101, { title: 'Alpha' })]);
    const c = card(page, 'Alpha');
    await expect(c.getByLabel('Effort of TASK-101')).toHaveValue('');
    await c.getByLabel('Effort of TASK-101').selectOption('low');
    await expect(c.getByText('Effort: Low', { exact: true })).toBeVisible();
    await expect(c.getByText('Quick Wins', { exact: true })).toHaveCount(0);
    await c.getByLabel('Impact of TASK-101').selectOption('high');
    await expect(c.getByText('Quick Wins', { exact: true })).toBeVisible();
    await expect.poll(() => [stored(app, 101).effort, stored(app, 101).impact]).toEqual(['low', 'high']);
    await page.reload();
    await expect(card(page, 'Alpha').getByText('Quick Wins', { exact: true })).toBeVisible();
    await card(page, 'Alpha').getByLabel('Impact of TASK-101').selectOption('low');
    await expect(card(page, 'Alpha').getByText('Fill Ins', { exact: true })).toBeVisible();
    await card(page, 'Alpha').getByLabel('Effort of TASK-101').selectOption('');
    await expect(card(page, 'Alpha').getByText('Fill Ins', { exact: true })).toHaveCount(0);
    await expect(card(page, 'Alpha').getByText('Impact: Low', { exact: true })).toBeVisible();
    await expect.poll(() => 'effort' in stored(app, 101)).toBe(false);
  });

  test('the task page has labelled selects and the hint, all reachable from the keyboard', async ({ app, page }) => {
    await open(app, page, [task(101, { title: 'Alpha' })], 'List');
    await expect(page.getByText('Effort High: more than about half a day.')).toBeVisible();
    const effort = page.getByLabel('Effort', { exact: true }), impact = page.getByLabel('Impact', { exact: true });
    await effort.focus();
    await expect(effort).toBeFocused();
    await effort.selectOption('high');
    await page.keyboard.press('Tab');
    await expect(impact).toBeFocused();
    await impact.selectOption('low');
    await expect(page.getByText('Thankless Tasks', { exact: true }).first()).toBeVisible();
    await expect.poll(() => [stored(app, 101).effort, stored(app, 101).impact]).toEqual(['high', 'low']);
  });

  test('the list row shows the group of a rated task', async ({ app, page }) => {
    await open(app, page, [rated(101, 'high', 'high', { title: 'Alpha' })], 'List');
    await expect(page.getByRole('button', { name: /Alpha/ }).getByText('Major Projects')).toBeVisible();
  });
});

test.describe('Matrix', () => {
  const six = () => [
    rated(101, 'low', 'high'), rated(102, 'high', 'high'), rated(103, 'low', 'low'), rated(104, 'high', 'low'),
    rated(105, 'high', undefined), task(106, { title: 'Task 106' }), rated(107, 'low', 'high', { status: 'done' })
  ];

  test('each open task is in one place and the counts add up; finished ones are hidden until asked', async ({ app, page }) => {
    await open(app, page, six(), 'Matrix');
    await expect(region(page, 'Quick Wins').getByRole('group', { name: /^Task 101,/ })).toBeVisible();
    await expect(region(page, 'Major Projects').getByRole('group', { name: /^Task 102,/ })).toBeVisible();
    await expect(region(page, 'Fill Ins').getByRole('group', { name: /^Task 103,/ })).toBeVisible();
    await expect(region(page, 'Thankless Tasks').getByRole('group', { name: /^Task 104,/ })).toBeVisible();
    await expect(region(page, 'Unrated').getByRole('group', { name: /^Task 105,/ })).toBeVisible();
    await expect(region(page, 'Unrated').getByRole('group', { name: /^Task 106,/ })).toBeVisible();
    await expect(page.getByRole('group', { name: /^Task 107,/ })).toHaveCount(0);
    const counts = await Promise.all(['Quick Wins', 'Major Projects', 'Fill Ins', 'Thankless Tasks', 'Unrated'].map(async (n) => parseInt(await region(page, n).locator('span').filter({ hasText: /^\d+$/ }).first().innerText(), 10)));
    expect(counts).toEqual([1, 1, 1, 1, 2]);
    await page.getByLabel('Show finished tasks').check();
    await expect(region(page, 'Quick Wins').getByRole('group', { name: /^Task 107,/ })).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Show finished tasks')).toBeChecked();
    await expect(page.getByRole('button', { name: 'Matrix', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });

  test('dragging a task onto a box sets both ratings; onto Unrated clears them; its own box changes nothing', async ({ app, page }) => {
    await page.setViewportSize({ width: 1280, height: 1200 });
    await open(app, page, [task(101, { title: 'Alpha' })], 'Matrix');
    await grab(page, 'Alpha').dragTo(region(page, 'Quick Wins'));
    await expect(region(page, 'Quick Wins').getByRole('group', { name: /^Alpha,/ })).toBeVisible();
    await expect.poll(() => [stored(app, 101).effort, stored(app, 101).impact]).toEqual(['low', 'high']);
    const writes = app.disk.writes;
    await grab(page, 'Alpha').dragTo(region(page, 'Quick Wins'));
    await page.waitForTimeout(500);
    expect(app.disk.writes).toBe(writes);
    await grab(page, 'Alpha').dragTo(region(page, 'Major Projects'));
    await expect.poll(() => [stored(app, 101).effort, stored(app, 101).impact]).toEqual(['high', 'high']);
    await grab(page, 'Alpha').dragTo(region(page, 'Unrated'));
    await expect(region(page, 'Unrated').getByRole('group', { name: /^Alpha,/ })).toBeVisible();
    await expect.poll(() => 'effort' in stored(app, 101) || 'impact' in stored(app, 101)).toBe(false);
  });

  test('Move to does the same as a drop, by keyboard, and says where the task went', async ({ app, page }) => {
    await open(app, page, [task(101, { title: 'Alpha' })], 'Matrix');
    const sel = card(page, 'Alpha').getByLabel('Move Alpha to');
    await sel.focus();
    await sel.selectOption('thankless');
    await expect(region(page, 'Thankless Tasks').getByRole('group', { name: /^Alpha,/ })).toBeVisible();
    await expect(page.getByText('TASK-101 Alpha moved to Thankless Tasks.')).toBeVisible();
    await expect.poll(() => [stored(app, 101).effort, stored(app, 101).impact]).toEqual(['high', 'low']);
    await card(page, 'Alpha').getByLabel('Move Alpha to').selectOption('none');
    await expect(region(page, 'Unrated').getByRole('group', { name: /^Alpha,/ })).toBeVisible();
  });

  test('an empty box says so, and no tasks at all shows the empty boxes and tray', async ({ app, page }) => {
    await open(app, page, [], 'Matrix');
    await expect(region(page, 'Quick Wins').getByText('No tasks here. Drag one in or use Move to.')).toBeVisible();
    await expect(region(page, 'Unrated').getByText('Every task is rated.')).toBeVisible();
  });

  test('Open goes to the task, and the view is remembered; a bad stored value opens Board', async ({ app, page }) => {
    await open(app, page, [rated(101, 'low', 'high', { title: 'Alpha' })], 'Matrix');
    await page.reload();
    await expect(region(page, 'Quick Wins')).toBeVisible();
    await card(page, 'Alpha').getByRole('button', { name: 'Open', exact: true }).click();
    await expect(page.getByLabel('Task title', { exact: true })).toHaveValue('Alpha');
    await page.evaluate(() => localStorage.setItem('wd-tasks-view', '"sideways"'));
    await page.reload();
    await expect(page.getByRole('button', { name: 'Board', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });

  test('a narrow window stacks the boxes and keeps every task reachable', async ({ app, page }) => {
    await page.setViewportSize({ width: 420, height: 800 });
    await open(app, page, six(), 'Matrix');
    const boxes = await Promise.all(['Quick Wins', 'Major Projects', 'Fill Ins', 'Thankless Tasks', 'Unrated'].map((n) => region(page, n).boundingBox()));
    for (let i = 1; i < boxes.length; i++) expect(boxes[i].y).toBeGreaterThan(boxes[i - 1].y);
    for (const b of boxes) expect(b.x + b.width).toBeLessThanOrEqual(420 + 1);
    await card(page, 'Task 104').getByLabel('Move Task 104 to').scrollIntoViewIfNeeded();
    await expect(card(page, 'Task 104').getByLabel('Move Task 104 to')).toBeVisible();
  });

  test('with no ratings anywhere the Board and the List look as they did', async ({ app, page }) => {
    await open(app, page, [task(101, { title: 'Alpha' })]);
    for (const n of ['Quick Wins', 'Major Projects', 'Fill Ins', 'Thankless Tasks']) await expect(page.getByText(n, { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'List', exact: true }).click();
    for (const n of ['Quick Wins', 'Major Projects', 'Fill Ins', 'Thankless Tasks']) await expect(page.getByText(n, { exact: true })).toHaveCount(0);
  });
});

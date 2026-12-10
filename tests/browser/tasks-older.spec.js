// Spec 006, stories 3, 4 and 11: the Unplanned tag, Older tasks, and the one-line linked note.
const { test, expect, sample, day, task } = require('./support/app');

const open = async (app, page, data) => { await app.desktop(data); await app.open('Task.dc.html'); };
const card = (page, title) => page.getByRole('group', { name: new RegExp('^' + title + ',') });
const stamp = (n) => `2026-02-${String(n).padStart(2, '0')}T10:00:00.000Z`;
/* 25 open tasks, made one a day, and 5 done ones */
const many = () => {
  const list = [];
  for (let i = 1; i <= 25; i++) list.push(task(100 + i, { title: `Open ${i}`, createdAt: stamp(i) }));
  for (let i = 1; i <= 5; i++) list.push(task(200 + i, { title: `Done ${i}`, status: 'done', createdAt: stamp(i) }));
  return list;
};
const older = (page) => page.getByRole('button', { name: /^Older tasks \(/ });

test.describe('Older tasks', () => {
  test('25 open and 5 done tasks show the 20 most recent and "Older tasks (10)", closed', async ({ app, page }) => {
    await open(app, page, sample({ tasks: many(), notes: [], doubts: [] }));
    await expect(older(page)).toHaveText('Older tasks (10)');
    await expect(older(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(card(page, 'Open 25')).toBeVisible();
    await expect(card(page, 'Open 6')).toBeVisible();
    await expect(card(page, 'Open 5')).toHaveCount(0);
    await expect(card(page, 'Done 1')).toHaveCount(0);
  });

  test('opening it shows the rest in the same form, and the choice is kept on reload', async ({ app, page }) => {
    await open(app, page, sample({ tasks: many(), notes: [], doubts: [] }));
    await older(page).click();
    await expect(older(page)).toHaveAttribute('aria-expanded', 'true');
    for (const t of ['Open 1', 'Open 5', 'Done 1', 'Done 5']) await expect(card(page, t)).toBeVisible();
    await page.reload();
    await expect(older(page)).toHaveAttribute('aria-expanded', 'true');
    await card(page, 'Open 1').getByRole('button', { name: 'Open', exact: true }).click();
    await expect(page.getByLabel('Task title', { exact: true })).toHaveValue('Open 1');
    expect(app.saved().tasks).toHaveLength(30);
  });

  test('a few tasks show no Older tasks button, and a task finished now stays where it was dropped', async ({ app, page }) => {
    await open(app, page, sample({ tasks: [task(101, { title: 'One' }), task(102, { title: 'Two' })], notes: [], doubts: [] }));
    await expect(older(page)).toHaveCount(0);
    await card(page, 'One').getByRole('button', { name: 'Move One to' }).click();
    await page.getByRole('menuitem', { name: 'Done' }).click();
    await expect(card(page, 'One')).toBeVisible();
    await expect(older(page)).toHaveCount(0);
    await page.reload();
    await expect(older(page)).toHaveText('Older tasks (1)');
    await expect(card(page, 'One')).toHaveCount(0);
  });

  test('a task chosen from elsewhere that is in Older tasks opens the group', async ({ app, page }) => {
    await app.desktop(sample({ tasks: many(), notes: [], doubts: [] }));
    await app.open('Task.dc.html');
    await page.evaluate(() => window.WD.setFocus('task', 'TASK-201'));
    await page.reload();
    await expect(page.getByLabel('Task title', { exact: true })).toHaveValue('Done 1');
    await expect(page.getByRole('button', { name: /^Older tasks \(/ })).toHaveAttribute('aria-expanded', 'true');
  });

  test('the list view has the same group', async ({ app, page }) => {
    await open(app, page, sample({ tasks: many(), notes: [], doubts: [] }));
    await page.getByRole('button', { name: 'List', exact: true }).click();
    await expect(older(page)).toHaveText('Older tasks (10)');
    await older(page).click();
    await expect(page.getByRole('button', { name: /Done 1/ })).toBeVisible();
  });
});

test.describe('Unplanned tag', () => {
  test('an urgent task is tagged once, on the card, in the list and on its page; planned ones are not', async ({ app, page }) => {
    const urgent = task(101, { title: 'Fix login', unplanned: true, reason: 'Urgent' });
    await open(app, page, sample({ tasks: [urgent, task(102, { title: 'Planned' })], notes: [], doubts: [] }));
    await expect(card(page, 'Fix login').getByText('Unplanned', { exact: true })).toHaveCount(1);
    await expect(card(page, 'Planned').getByText('Unplanned')).toHaveCount(0);
    await page.getByRole('button', { name: 'List', exact: true }).click();
    await expect(page.getByRole('button', { name: /Fix login/ }).getByText('Unplanned', { exact: true })).toHaveCount(1);
    await page.getByRole('button', { name: /Fix login/ }).click();
    await expect(page.getByText('Unplanned', { exact: true })).toHaveCount(2);
  });
});

test.describe('linked note on a card', () => {
  const note = (id, title, tasks) => ({ id, title, tags: [], task: tasks[0], tasks, parent: '', collection: '', pinned: false, body: '', createdAt: stamp(1), updatedAt: stamp(1) });
  test('one line with the first title and +N, a long title is cut, an empty title says so, the line opens the note', async ({ app, page }) => {
    const long = 'A very long note title that would not fit on one line of a narrow card';
    await open(app, page, sample({ tasks: [task(101, { title: 'Has notes' }), task(102, { title: 'Has one' }), task(103, { title: 'Untitled one' })],
      notes: [note('n1', 'First note', ['TASK-101']), note('n2', 'Second', ['TASK-101']), note('n3', long, ['TASK-102']), note('n4', '', ['TASK-103'])], doubts: [] }));
    await expect(card(page, 'Has notes').getByRole('button', { name: /Open the note First note/ })).toHaveText('↗ First note +1');
    const one = card(page, 'Has one').getByRole('button', { name: /Open the note/ });
    await expect(one).toHaveText('↗ ' + long);
    const box = await one.boundingBox();
    expect(box.height).toBeLessThan(24);
    await expect(card(page, 'Untitled one').getByRole('button', { name: /Open the note/ })).toHaveText('↗ Untitled note');
    await expect(page.getByText(/notes? linked/i)).toHaveCount(0);
    await card(page, 'Has notes').getByRole('button', { name: /Open the note First note/ }).click();
    await expect(page).toHaveURL(/Notes\.dc\.html/);
  });

  test('a task with no linked note shows no line', async ({ app, page }) => {
    await open(app, page, sample({ tasks: [task(101, { title: 'Alone' })], notes: [], doubts: [] }));
    await expect(card(page, 'Alone').getByRole('button', { name: /Open the note/ })).toHaveCount(0);
  });
});

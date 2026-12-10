// Today page of specs/004-workflow-pages-redesign: ordering without dragging, a reason to take work out, collapsed standup.
const { test, expect, sample, day, task } = require('./support/app');

const item = (id, title, extra) => Object.assign({ id, title, task: '', done: false, date: day(0) }, extra);
const plan = (rows, extra) => sample(Object.assign({ tasks: [task(101, { title: 'Garden' })], notes: [], doubts: [], plan: rows }, extra));
const open = async (app, page, data) => { await app.desktop(data); await app.open('Main.dc.html'); };
const titles = (page) => page.locator('li[draggable="true"] input[type=checkbox]').evaluateAll((l) => l.map((i) => i.getAttribute('aria-label')));
const order = (app) => app.saved().plan.filter((p) => p.date === day(0)).map((p) => p.title);
const rows3 = () => [item('p1', 'First'), item('p2', 'Second'), item('p3', 'Third')];

test('rows move by the Move… menu: up, down, to top and to bottom, kept on reload', async ({ app, page }) => {
  await open(app, page, plan(rows3()));
  await expect(page.getByRole('button', { name: 'Move up', exact: true })).toHaveCount(0);
  const menu = async (name, choice) => { await page.getByRole('button', { name: 'Move ' + name + ' in today’s plan' }).click(); await page.getByRole('menuitem', { name: choice }).click(); };
  await menu('Third', 'Move to top');
  await expect.poll(() => order(app)).toEqual(['Third', 'First', 'Second']);
  await menu('Third', 'Move down');
  await expect.poll(() => order(app)).toEqual(['First', 'Third', 'Second']);
  await menu('First', 'Move to bottom');
  await expect.poll(() => order(app)).toEqual(['Third', 'Second', 'First']);
  await menu('First', 'Move up');
  await expect.poll(() => order(app)).toEqual(['Third', 'First', 'Second']);
  await page.reload();
  expect(await titles(page)).toEqual(['Third', 'First', 'Second']);
  await page.getByRole('button', { name: 'Move Third in today’s plan' }).click();
  await expect(page.getByRole('menuitem', { name: 'Move up' })).toBeDisabled();
  await page.keyboard.press('Escape');
});

test('rows move with Alt + Up and Down and by drag', async ({ app, page }) => {
  await open(app, page, plan(rows3()));
  await page.getByRole('checkbox', { name: 'Second' }).focus();
  await page.keyboard.press('Alt+ArrowUp');
  await expect.poll(() => order(app)).toEqual(['Second', 'First', 'Third']);
  await expect(page.getByRole('checkbox', { name: 'Second' })).toBeFocused();
  await page.keyboard.press('Alt+ArrowDown');
  await expect.poll(() => order(app)).toEqual(['First', 'Second', 'Third']);
  await page.locator('li[draggable="true"]', { hasText: 'Third' }).dragTo(page.locator('li[draggable="true"]', { hasText: 'First' }));
  await expect.poll(() => order(app)).toEqual(['Third', 'First', 'Second']);
});

test('taking a task out of today needs a reason, can be cancelled, and is written to the task log', async ({ app, page }) => {
  await open(app, page, plan([item('p1', 'Garden', { task: 'TASK-101' })]));
  await page.getByRole('button', { name: /Move Garden out of today/ }).click();
  const ask = page.locator('.wd-ask');
  await expect(ask.getByRole('button', { name: 'Move out' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(ask).toBeHidden();
  expect(order(app)).toEqual(['Garden']);
  await page.getByRole('button', { name: /Move Garden out of today/ }).click();
  await ask.getByRole('button', { name: 'Higher priority came up' }).click();
  await ask.getByRole('button', { name: 'Move out' }).click();
  await expect.poll(() => order(app)).toEqual([]);
  const log = app.saved().tasks[0].logs[0];
  expect(log.tag).toBe('Moved out of today');
  expect(log.text).toBe('Higher priority came up');
});

test('a row with no task asks to confirm before it is removed', async ({ app, page }) => {
  await open(app, page, plan([item('p1', 'Call Ravi')]));
  await page.getByRole('button', { name: 'Remove Call Ravi' }).click();
  await page.keyboard.press('Escape');
  expect(order(app)).toEqual(['Call Ravi']);
  await page.getByRole('button', { name: 'Remove Call Ravi' }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect.poll(() => order(app)).toEqual([]);
});

test('a carried-over row shows where it started; the standup starts collapsed; ticking writes Done', async ({ app, page }) => {
  const rows = [item('a1', 'Garden', { task: 'TASK-101', date: day(-2), carriedOn: day(-1) }), item('a2', 'Garden', { task: 'TASK-101', date: day(-1), carriedOn: day(0), carried: true }), item('a3', 'Garden', { task: 'TASK-101', date: day(0), carried: true })];
  await open(app, page, plan(rows));
  await expect(page.locator('li[draggable="true"]').first()).toContainText('Carried over');
  await expect(page.locator('li[draggable="true"]').first()).toContainText(' from ');
  await expect(page.getByLabel('Standup text')).toBeHidden();
  await page.getByRole('button', { name: 'Show' }).click();
  await expect(page.getByLabel('Standup text')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Garden' }).check();
  await expect.poll(() => app.saved().tasks[0].status).toBe('done');
  expect(app.saved().tasks[0].logs[0].tag).toBe('Done');
});

test('an empty plan says so', async ({ app, page }) => {
  await open(app, page, plan([]));
  await expect(page.getByText('Nothing planned.')).toBeVisible();
});

test('on a desktop window each plan row keeps its title, tag and buttons on one line', async ({ app, page }) => {
  await page.setViewportSize({ width: 1100, height: 700 });
  await open(app, page, plan([item('a', 'Prepare the garden plan', { task: 'TASK-101' }), item('b', 'Write notes')]));
  for (const row of await page.locator('li[draggable="true"]').all()) {
    const title = (await row.locator('input[type=checkbox]').boundingBox());
    const move = await row.getByRole('button', { name: /^Move .* in today/ }).boundingBox();
    const remove = await row.getByRole('button', { name: /out of today|^Remove/ }).boundingBox();
    const mid = (b) => b.y + b.height / 2;
    expect(Math.abs(mid(move) - mid(remove))).toBeLessThan(4);
    expect(Math.abs(mid(move) - mid(title))).toBeLessThan(24);
  }
});

test('adding urgent work on Today also puts it in Tasks, tagged Unplanned, once', async ({ app, page }) => {
  await open(app, page, plan([]));
  await page.getByLabel('What came up').fill('Fix login');
  await page.getByLabel('Reason').selectOption('Urgent');
  await page.getByRole('button', { name: 'Add unplanned' }).click();
  await expect.poll(() => app.saved().tasks.filter((t) => t.title === 'Fix login').length).toBe(1);
  const t = app.saved().tasks.find((x) => x.title === 'Fix login');
  expect(t.unplanned).toBe(true);
  expect(app.saved().plan.find((p) => p.title === 'Fix login').task).toBe(t.id);
  await app.open('Task.dc.html');
  await expect(page.getByRole('group', { name: /^Fix login,/ }).getByText('Unplanned', { exact: true })).toHaveCount(1);
});

// Spec 007: the "Add to today" picker puts Quick Wins first and names each group
const picker = (page) => page.locator('section').filter({ has: page.getByRole('heading', { name: 'Add to today' }) });
const pickTitles = (page) => picker(page).locator('button').evaluateAll((l) => l.map((b) => (b.querySelector('span') || {}).textContent || '').filter((t) => /^(Zed|Task|Alpha|Beta|Gamma|Delta|Epsilon|Plain)/.test(t)));
const rated = (n, title, effort, impact) => task(n, { title, effort, impact });

test('the picker lists Quick Wins, Major Projects, Fill Ins, Thankless Tasks, then unrated, keeping the earlier order inside a group', async ({ app, page }) => {
  const tasks = [rated(101, 'Plain one'), rated(102, 'Delta', 'high', 'low'), rated(103, 'Beta', 'high', 'high'), rated(104, 'Alpha', 'low', 'high'), rated(105, 'Gamma', 'low', 'low'), rated(106, 'Epsilon', 'low', 'high'), rated(107, 'Plain two', 'high')];
  await open(app, page, plan([], { tasks }));
  await expect.poll(() => pickTitles(page)).toEqual(['Alpha', 'Epsilon', 'Beta', 'Gamma', 'Delta', 'Plain one', 'Plain two']);
  await expect(picker(page).getByRole('button', { name: /Alpha/ }).getByText('Quick Wins')).toBeVisible();
  await expect(picker(page).getByRole('button', { name: /Delta/ }).getByText('Thankless Tasks')).toBeVisible();
  await expect(picker(page).getByRole('button', { name: /Plain one/ }).getByText(/Wins|Projects|Fill|Thankless/)).toHaveCount(0);
  await picker(page).getByRole('button', { name: /Alpha/ }).click();
  await expect.poll(() => order(app)).toContain('Alpha');
});

test('with no ratings the picker keeps the order it had', async ({ app, page }) => {
  const tasks = [task(101, { title: 'Zed' }), task(102, { title: 'Task b' }), task(103, { title: 'Task c' })];
  await open(app, page, plan([], { tasks }));
  await expect.poll(() => pickTitles(page)).toEqual(['Zed', 'Task b', 'Task c']);
});

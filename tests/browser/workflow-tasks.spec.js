// Tasks page of specs/004-workflow-pages-redesign: dates as chips, subtasks, counts, Move to, tagged log.
const { test, expect, sample, day, task } = require('./support/app');

const file = (tasks, extra) => sample(Object.assign({ tasks, notes: [], doubts: [] }, extra));
const card = (page, title) => page.getByRole('group', { name: new RegExp('^' + title) });
const open = async (app, page, data) => { await app.desktop(data); await app.open('Task.dc.html'); };
const stored = (app, id) => app.saved().tasks.find((t) => t.id === id);
const pick = async (page, title, to) => { await card(page, title).getByRole('button', { name: 'Move ' + title + ' to' }).click(); await page.getByRole('menuitem', { name: to }).click(); };

test('a card shows the date chip, subtask progress and counts, and nothing when there are none', async ({ app, page }) => {
  const t1 = task(101, { title: 'Late one', dateMode: 'single', date: day(-2), subs: [{ id: 's1', text: 'a', done: true }, { id: 's2', text: 'b', done: false }] });
  const t2 = task(102, { title: 'Plain one' });
  const note = { id: 'n1', title: 'N', tags: [], task: 'TASK-101', tasks: ['TASK-101'], parent: '', collection: '', pinned: false, body: '', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  const doubt = { id: 'd1', text: 'why', task: 'TASK-101', askedTo: [], status: 'open', askedAt: new Date().toISOString() };
  await open(app, page, sample({ tasks: [t1, t2], notes: [note], doubts: [doubt], boards: [{ id: 'b1', name: 'B', task: 'TASK-101', els: [], links: [] }] }));
  const late = card(page, 'Late one');
  await expect(late).toContainText('Overdue');
  await expect(late).toContainText('1 of 2 subtasks');
  await expect(late).toContainText('↗ N');
  await expect(late).toContainText('1 open doubt');
  await expect(late).toContainText('1 board');
  const plain = card(page, 'Plain one');
  await expect(plain).not.toContainText('subtasks');
  await expect(plain).not.toContainText('note');
  await expect(plain).not.toContainText('Overdue');
});

test('an empty Tasks page says so without error', async ({ app, page }) => {
  await open(app, page, file([]));
  await expect(page.getByText('Drop a task here').first()).toBeVisible();
});

test('subtasks are added, ticked, edited and removed, and kept on reload', async ({ app, page }) => {
  await open(app, page, file([task(101, { title: 'Garden' })]));
  await card(page, 'Garden').getByRole('button', { name: 'Open' }).click();
  await page.getByLabel('New subtask').fill('Buy seeds');
  await page.getByRole('button', { name: 'Add subtask' }).click();
  await page.getByLabel('New subtask').fill('Dig beds');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Subtask text')).toHaveCount(2);
  await page.getByRole('checkbox', { name: 'Mark done: Buy seeds' }).check();
  await expect.poll(() => stored(app, 'TASK-101').subs.map((q) => q.done)).toEqual([true, false]);
  const second = page.getByLabel('Subtask text').nth(1);
  await second.fill('Dig two beds');
  await second.blur();
  await expect.poll(() => stored(app, 'TASK-101').subs[1].text).toBe('Dig two beds');
  await page.reload();
  await card(page, 'Garden').getByRole('button', { name: 'Open' }).click();
  await expect(page.getByLabel('Subtask text')).toHaveCount(2);
  await expect(page.getByLabel('Subtask text').first()).toHaveValue('Buy seeds');
  await page.getByRole('button', { name: 'Remove subtask Dig two beds' }).click();
  await expect.poll(() => stored(app, 'TASK-101').subs.length).toBe(1);
});

test('Blocked needs a reason and writes a Blocked entry; leaving it writes Unblocked', async ({ app, page }) => {
  await open(app, page, file([task(101, { title: 'Garden', status: 'in-progress' })]));
  await pick(page, 'Garden', 'Blocked');
  const ask = page.locator('.wd-ask');
  await expect(ask).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(ask).toBeHidden();
  expect(stored(app, 'TASK-101') ? stored(app, 'TASK-101').status : 'in-progress').toBe('in-progress');
  await pick(page, 'Garden', 'Blocked');
  await ask.locator('textarea, input').first().fill('waiting on Ravi');
  await ask.getByRole('button', { name: 'Mark as blocked' }).click();
  await expect.poll(() => stored(app, 'TASK-101').logs[0].tag).toBe('Blocked');
  expect(stored(app, 'TASK-101').logs[0].text).toBe('waiting on Ravi');
  await pick(page, 'Garden', 'In progress');
  await expect.poll(() => stored(app, 'TASK-101').logs[0].tag).toBe('Unblocked');
  expect(stored(app, 'TASK-101').logs).toHaveLength(2);
});

test('Done with an open subtask asks; Escape cancels, Tick them ticks, Leave them leaves', async ({ app, page }) => {
  const subs = [{ id: 's1', text: 'a', done: true }, { id: 's2', text: 'b', done: false }];
  await open(app, page, file([task(101, { title: 'Garden', status: 'in-progress', subs }), task(102, { title: 'Pots', status: 'in-progress', subs })]));
  await pick(page, 'Garden', 'Done');
  await page.keyboard.press('Escape');
  await expect(page.locator('.wd-ask')).toBeHidden();
  await expect(card(page, 'Garden')).toBeVisible();
  await pick(page, 'Garden', 'Done');
  await page.getByRole('button', { name: 'Tick them' }).click();
  await expect.poll(() => stored(app, 'TASK-101').status).toBe('done');
  expect(stored(app, 'TASK-101').subs.every((q) => q.done)).toBe(true);
  expect(stored(app, 'TASK-101').logs[0].tag).toBe('Done');
  await pick(page, 'Pots', 'Done');
  await page.getByRole('button', { name: 'Leave them' }).click();
  await expect.poll(() => stored(app, 'TASK-102').status).toBe('done');
  expect(stored(app, 'TASK-102').subs.map((q) => q.done)).toEqual([true, false]);
});

test('a card moves with Move to, with the arrow keys and by drag, and has no status dropdown', async ({ app, page }) => {
  await open(app, page, file([task(101, { title: 'Garden' })]));
  /* the only selects on a card are its Effort and Impact (spec 007), never a status */
  await expect(page.locator('select:not([aria-label^="Effort of"]):not([aria-label^="Impact of"])')).toHaveCount(0);
  await pick(page, 'Garden', 'In progress');
  await expect.poll(() => stored(app, 'TASK-101').status).toBe('in-progress');
  const c = card(page, 'Garden');
  await c.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.wd-ask')).toBeVisible();
  await page.locator('.wd-ask textarea, .wd-ask input').first().fill('why');
  await page.getByRole('button', { name: 'Mark as blocked' }).click();
  await expect.poll(() => stored(app, 'TASK-101').status).toBe('blocked');
  await card(page, 'Garden').focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => stored(app, 'TASK-101').status).toBe('in-progress');
  /* the middle of a card now holds Effort and Impact selects, which do not start a drag, so it is picked up by its edge */
  await card(page, 'Garden').dragTo(page.getByRole('region', { name: 'Done' }), { sourcePosition: { x: 8, y: 8 } });
  await expect.poll(() => stored(app, 'TASK-101').status).toBe('done');
});

test('the detail page keeps its status control and shows tags on the log; progress notes are tagged', async ({ app, page }) => {
  await open(app, page, file([task(101, { title: 'Garden' })]));
  await card(page, 'Garden').getByRole('button', { name: 'Open' }).click();
  await page.getByLabel('Progress update').fill('Dug the first bed');
  await page.getByRole('button', { name: 'Log progress' }).click();
  await expect.poll(() => stored(app, 'TASK-101').logs[0].tag).toBe('Progress');
  await expect(page.getByText('Progress', { exact: true }).first()).toBeVisible();
});

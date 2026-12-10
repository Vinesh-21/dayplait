// The Agent access section of Settings (specs/005-agent-access, US4).
const { test, expect, sample, task } = require('./support/app');

const withTrash = () => sample({
  trash: [{ id: 't1', kind: 'task', item: task(150, { title: 'Removed by an agent' }), refs: {}, deletedAt: new Date().toISOString(), by: 'agent' }],
});
async function open(app, page, file, dark) {
  await app.desktop(Object.assign({}, file || sample(), dark ? { dark: true } : {}));
  await app.open('Settings.dc.html');
  await page.locator('#agent-access').waitFor();
  await expect(page.locator('#agent-access').getByRole('button', { name: 'Agent access is off' })).toBeVisible();
}
const section = (page) => page.locator('#agent-access');
const settingsOf = (app) => JSON.parse(app.disk.agent);

test.describe('agent access settings', () => {
  for (const dark of [false, true]) {
    test(`off by default; a key is shown once, then access can be turned on${dark ? ' (dark)' : ''}`, async ({ app, page }) => {
      await open(app, page, null, dark);
      const s = section(page);
      await s.getByRole('button', { name: 'Agent access is off' }).click();
      await expect(s.getByRole('status')).toContainText('Make a key first');
      expect(app.disk.agent).toBeFalsy();
      await s.getByRole('button', { name: 'Make a key' }).click();
      const key = (await s.getByLabel('Access key').textContent()).trim();
      expect(key).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(app.disk.agent).not.toContain(key);
      expect(settingsOf(app).keyHash).toMatch(/^[0-9a-f]{64}$/);
      await s.getByRole('button', { name: 'Agent access is off' }).click();
      await expect(s.getByRole('button', { name: 'Agent access is on' })).toBeVisible();
      expect(settingsOf(app).enabled).toBe(true);
      await expect(s).toContainText('DAYPLAIT_APP=/apps/Dayplait/dayplait');
      await page.reload();
      await s.waitFor();
      await expect(s.getByLabel('Access key')).toHaveCount(0);
      await expect(s.getByRole('button', { name: 'Agent access is on' })).toBeVisible();
    });
  }

  test('a new key asks first, and the old one stops working', async ({ app, page }) => {
    await open(app, page);
    const s = section(page);
    await s.getByRole('button', { name: 'Make a key' }).click();
    const first = settingsOf(app).keyHash;
    await s.getByRole('button', { name: 'Make a new key' }).click();
    await page.locator('.wd-ask-cancel').click();
    expect(settingsOf(app).keyHash).toBe(first);
    await s.getByRole('button', { name: 'Make a new key' }).click();
    await page.locator('.wd-ask-ok').click();
    await expect.poll(() => settingsOf(app).keyHash).not.toBe(first);
  });

  test('changing things is only allowed after a confirmation, and each page has its own switch', async ({ app, page }) => {
    await open(app, page);
    const s = section(page);
    await s.getByRole('button', { name: 'Make a key' }).click();
    await expect(s.getByRole('button', { name: 'Read only' })).toHaveAttribute('aria-pressed', 'true');
    await s.getByRole('button', { name: 'Read and change' }).click();
    await page.locator('.wd-ask-cancel').click();
    expect(settingsOf(app).level).toBe('read');
    await s.getByRole('button', { name: 'Read and change' }).click();
    await page.locator('.wd-ask-ok').click();
    await expect.poll(() => settingsOf(app).level).toBe('write');
    await s.getByLabel('Notes').uncheck();
    await expect.poll(() => settingsOf(app).pages.notes).toBe(false);
    expect(settingsOf(app).pages.today).toBe(true);
    await s.getByRole('button', { name: 'Read only' }).click();
    await expect.poll(() => settingsOf(app).level).toBe('read');
  });

  test('what assistants changed is listed, newest first, and Turn off works', async ({ app, page }) => {
    await open(app, page);
    const at = (m) => new Date(Date.now() - m * 60000).toISOString();
    app.disk.activity.unshift(JSON.stringify({ at: at(30), ability: 'task_create', page: 'tasks', summary: 'Created TASK-9 "Older"' }));
    app.disk.activity.unshift(JSON.stringify({ at: at(2), ability: 'plan_add', page: 'today', summary: 'Planned TASK-9 for today' }));
    const s = section(page);
    await s.getByRole('button', { name: 'Make a key' }).click();
    await page.reload(); await s.waitFor();
    const rows = s.locator('text=/Planned TASK-9|Created TASK-9/');
    await expect(rows.first()).toContainText('Planned TASK-9');
    await s.getByRole('button', { name: 'Agent access is off' }).click();
    await s.getByRole('button', { name: 'Turn off agent access' }).click();
    await expect.poll(() => settingsOf(app).enabled).toBe(false);
  });

  test('recently deleted can be restored or deleted for good, and agent restore points are named plainly', async ({ app, page }) => {
    await open(app, page, withTrash());
    app.disk.backups['agent-2026-12-10-143000.json'] = '{}';
    const s = section(page);
    await expect(s).toContainText('TASK-150 Removed by an agent');
    await s.getByRole('button', { name: 'Restore TASK-150 Removed by an agent' }).click();
    await expect.poll(() => (app.saved().tasks || []).some((t) => t.id === 'TASK-150')).toBe(true);
    await expect(s).toContainText('Nothing deleted by an assistant');
    expect(app.saved().trash || []).toHaveLength(0);
    await page.getByRole('button', { name: 'Show backups' }).click();
    await expect(page.locator('body')).toContainText('Before agent changes, 14:30');
  });

  test('delete for good asks first and then forgets the item', async ({ app, page }) => {
    await open(app, page, withTrash());
    const s = section(page);
    await s.getByRole('button', { name: /Delete TASK-150 Removed by an agent for good/ }).click();
    await page.locator('.wd-ask-cancel').click();
    await expect(s).toContainText('TASK-150 Removed by an agent');
    await s.getByRole('button', { name: /Delete TASK-150 Removed by an agent for good/ }).click();
    await page.locator('.wd-ask-ok').click();
    await expect.poll(() => (app.saved().trash || []).length).toBe(0);
    expect(app.saved().tasks.some((t) => t.id === 'TASK-150')).toBe(false);
  });

  test('every control works from the keyboard', async ({ app, page }) => {
    await open(app, page);
    const key = section(page).getByRole('button', { name: 'Make a key' });
    await key.focus();
    await page.keyboard.press('Enter');
    await expect(section(page).getByLabel('Access key')).toBeVisible();
    await section(page).getByRole('button', { name: 'Read and change' }).focus();
    await page.keyboard.press('Enter');
    await page.locator('.wd-ask-ok').waitFor();
    await page.locator('.wd-ask-ok').focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => settingsOf(app).level).toBe('write');
  });

  for (const [name, size] of [['narrow', { width: 340, height: 700 }], ['full size', { width: 1280, height: 800 }]]) {
    test(`fits the window at ${name}`, async ({ app, page }) => {
      await page.setViewportSize(size);
      await open(app, page, withTrash());
      await section(page).getByRole('button', { name: 'Make a key' }).click();
      await expect(section(page).getByLabel('Access key')).toBeVisible();
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over).toBeLessThanOrEqual(1);
    });
  }
});

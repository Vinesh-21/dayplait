// Every page opens in the built app without breaking the rules the harness enforces.
const { test, expect, sample } = require('./support/app');

const PAGES = ['Main', 'Task', 'Doubts', 'Notes', 'Day', 'Canvas', 'Settings', 'Assistant'];

for (const name of PAGES) {
  test(`${name} opens in the desktop app`, async ({ app, page }) => {
    await app.desktop(sample());
    await app.open(name + '.dc.html');
    // the whiteboard has no page heading: it is ready when its editor has mounted
    await expect(page.locator(name === 'Canvas' ? '#cv-host .cv' : 'h1').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    // the note converter is bundled and ready on every page
    expect(await page.evaluate(() => window.WDNotes.plain('**a** [[b]] #TASK-1'))).toBe('a b #TASK-1');
  });
}

test('in the built app, the first use of the note editor keeps a copy', async ({ app, page }) => {
  await app.desktop(sample());
  await app.open('Notes.dc.html');
  await page.evaluate(() => window.WD.noteEditorReady());
  const copies = Object.keys(app.disk.backups).filter((name) => name.startsWith('before-new-editor-'));
  expect(copies).toHaveLength(1);
  await expect.poll(() => app.saved().noteEditor).toBe(1);
});

test('Notes opens in a browser and shows the notes', async ({ app, page }) => {
  await app.browser(sample());
  await app.open('Notes.dc.html');
  await expect(page.getByRole('button', { name: /Garden plan/ })).toBeVisible();
});

test('the harness notices what it must fail a test for', async ({ app, page }) => {
  await app.desktop(sample());
  await app.open('Notes.dc.html');
  await page.evaluate(async () => {
    const style = document.createElement('style');
    style.textContent = 'body{outline:1px solid red}';
    document.head.appendChild(style);
    await fetch('https://example.com/').catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, 200));
  });
  await expect.poll(() => app.problems.filter((p) => p.startsWith('policy violation')).length).toBeGreaterThanOrEqual(2);
  expect(app.problems.some((p) => /style-src/.test(p))).toBe(true);
  expect(app.problems.some((p) => /connect-src/.test(p))).toBe(true);
  app.problems.length = 0; // expected here
});

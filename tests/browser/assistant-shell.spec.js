// The Assistant page's own states: not set up, off, unusable, and in a browser (FR-017, FR-059,
// FR-064). The desktop commands are answered by the real Rust code.
const { test, expect, sample } = require('./support/app');

const heading = (page, name) => page.getByRole('heading', { name });
const settings = async (app) => {
  const reply = await app.assistant('harness_read_settings');
  return reply.value && JSON.parse(reply.value);
};
async function open(app, page, text) {
  await app.desktop(sample());
  if (text !== undefined) await app.assistant('harness_settings', { text });
  await app.open('Assistant.dc.html');
}

test('before set up it shows what the assistant is, says it is a beta and writes nothing', async ({ app, page }) => {
  await open(app, page);
  await expect(heading(page, 'Set up the assistant')).toBeVisible();
  await expect(page.getByText('Beta', { exact: true })).toBeVisible();
  await expect(page.locator('.app-main')).toContainText('Nothing is contacted until you add one and agree');
  // no microphone, message box or local models yet
  await expect(page.locator('.app-main textarea, .app-main input')).toHaveCount(0);
  await expect(page.locator('.app-main')).not.toContainText(/microphone|Ollama|on your computer/i);
  expect(await settings(app)).toBeNull();
});

test('it can be turned off and on again with the keyboard, and stays as left', async ({ app, page }) => {
  await open(app, page);
  await page.getByRole('button', { name: 'Turn off' }).focus();
  await page.keyboard.press('Enter');
  await expect(heading(page, 'The assistant is off')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Turn on' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Turn off' })).toHaveCount(0);
  expect((await settings(app)).enabled).toBe(false);
  await app.open('Assistant.dc.html');
  await expect(heading(page, 'The assistant is off')).toBeVisible();
  await page.getByRole('button', { name: 'Turn on' }).press('Enter');
  await expect(heading(page, 'Set up the assistant')).toBeVisible();
  expect((await settings(app)).enabled).toBe(true);
});

test('a damaged settings file is reported, kept, and read again on request', async ({ app, page }) => {
  await open(app, page, 'not settings');
  await expect(heading(page, 'The assistant can’t be used')).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('damaged');
  await expect(page.getByRole('alert')).toContainText('assistant.json');
  await expect(page.getByRole('button', { name: /^Turn / })).toHaveCount(0);
  expect((await app.assistant('harness_read_settings')).value).toBe('not settings');
  await app.assistant('harness_settings', { text: null });
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(heading(page, 'Set up the assistant')).toBeVisible();
});

test('a change that cannot be saved says so and leaves the page as it was', async ({ app, page }) => {
  await open(app, page);
  await expect(heading(page, 'Set up the assistant')).toBeVisible();
  await app.assistant('harness_settings', { text: 'damaged meanwhile' });
  await page.getByRole('button', { name: 'Turn off' }).click();
  await expect(page.getByRole('alert')).toContainText('damaged');
  await expect(heading(page, 'Set up the assistant')).toBeVisible();
});

test('the About window opens and closes with the keyboard', async ({ app, page }) => {
  await open(app, page);
  const about = page.getByRole('button', { name: 'About' });
  await about.press('Enter');
  await expect(page.getByRole('dialog', { name: 'About the assistant' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(about).toBeFocused();
});

test('the other pages never ask the assistant anything', async ({ app, page }) => {
  await app.desktop(sample());
  for (const name of ['Main', 'Task', 'Doubts', 'Notes', 'Day', 'Canvas', 'Settings']) await app.open(name + '.dc.html');
  expect(app.assistantProgram).toBeNull();
});

test('in a browser it says the desktop app is needed', async ({ app, page }) => {
  await app.browser(sample());
  await app.open('Assistant.dc.html');
  await expect(heading(page, 'The assistant needs the desktop app')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Turn / })).toHaveCount(0);
  expect(app.assistantProgram).toBeNull();
});

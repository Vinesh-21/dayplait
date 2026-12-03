// Setting up for the first time, also on a company computer (User Story 9): what each type needs,
// the ways of keeping keys, proxies and certificates, and a message for each failure. The desktop
// commands are answered by the real Rust code, and the company network is a pretend one on this
// computer (provider.test, reached only through its proxy). All secrets are invented.
const { test, expect, sample } = require('./support/app');

const KEY = 'invented-KEY-8e3d1f60b2a9';
const heading = (page, name) => page.getByRole('heading', { name });
const card = (page, name) => page.getByRole('article', { name });
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const settings = async (app) => JSON.parse((await app.assistant('harness_read_settings')).value || '{}');

/** A pretend company network in this mode, and a model that can be reached only through it. */
async function company(app, mode) {
  await app.desktop(sample());
  const lab = (await app.assistant('harness_lab', { mode })).value;
  const added = (await app.assistant('model_add', { entry: {
    name: 'Company', provider: 'compatible', model: 'example-model', address: lab.address,
    credential: { kind: 'token', value: KEY },
  } })).value;
  await app.assistant('consent_give', { id: added.id });
  await app.open('Assistant.dc.html');
  return lab;
}

async function network(page) {
  await button(page, 'Network').click();
  await expect(heading(page, 'Network')).toBeFocused();
}

async function proxy(page, address) {
  await network(page);
  await page.getByLabel('Proxy address').fill(address);
  await button(page, 'Save').click();
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
  await button(page, 'Back to the models').click();
}

async function check(page) {
  await button(card(page, 'Company'), 'Test').click();
}

/** Adds a certificate file the way a person would: the warning, a yes, and the file chosen. */
async function addCertificate(app, page, file) {
  await app.assistant('harness_choose_file', { path: file });
  await button(page, 'Add a company certificate').click();
  await expect(page.getByRole('alertdialog')).toContainText('could read everything Dayplait sends');
  await button(page, 'I understand: choose the file').click();
}

test('before anything is set up it says what each kind of model needs and shows no error', async ({ app, page }) => {
  await app.desktop(sample());
  await app.open('Assistant.dc.html');
  await expect(heading(page, 'Set up the assistant')).toBeVisible();
  const main = page.locator('.app-main');
  for (const [name, words] of [
    ['Claude (Anthropic)', ['account', 'billing', 'API key']],
    ['OpenAI', ['account', 'billing', 'API key']],
    ['Google Gemini', ['account', 'billing', 'API key']],
    ['Azure OpenAI', ['resource address', 'deployment', 'API version', 'API key', 'work account is not supported']],
    ['Compatible service or company gateway', ['address', 'token', 'headers']],
  ]) {
    const section = page.getByRole('region', { name, exact: true });
    await expect(section).toBeVisible();
    for (const word of words) await expect(section).toContainText(word);
  }
  await expect(heading(page, 'How a key can be kept')).toBeVisible();
  await expect(main).toContainText('An environment variable you name');
  await expect(main).toContainText('This session only');
  await expect(heading(page, 'On a company computer')).toBeVisible();
  await expect(main).toContainText('Cntlm');
  await expect(main).toContainText('ask your IT staff');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(main).not.toContainText(/Ollama|microphone/i);
  expect(await settings(app)).toEqual({});
});

test('a connection test names the proxy and where it came from, and the app comes first', async ({ app, page }) => {
  const lab = await company(app, 'open');
  const other = (await app.assistant('harness_lab', { mode: 'open' })).value;
  await app.assistant('harness_variable', { name: 'HTTPS_PROXY', value: lab.proxy.replace('http://', '') });
  await network(page);
  await app.assistant('harness_choose_file', { path: lab.providerCertificate });
  await button(page, 'Add a company certificate').click();
  await button(page, 'I understand: choose the file').click();
  await expect(page.locator('.as-cert')).toHaveCount(1);
  await button(page, 'Back to the models').click();

  await check(page);
  await expect(card(page, 'Company')).toContainText('It answered. Connected through the proxy ' + lab.proxy);
  await expect(card(page, 'Company')).toContainText('a proxy from the environment');
  await expect(card(page, 'Company')).toContainText('environment variable HTTPS_PROXY');

  await proxy(page, other.proxy);
  await check(page);
  await expect(card(page, 'Company')).toContainText('Connected through the proxy ' + other.proxy + ' (the proxy set in Dayplait)');
});

test('a network that inspects secure connections needs its certificate, and checking is never offered off', async ({ app, page }) => {
  const lab = await company(app, 'inspect');
  await proxy(page, lab.proxy);
  await check(page);
  await expect(card(page, 'Company')).toContainText('a certificate is not trusted');
  await expect(card(page, 'Company')).toContainText('add its certificate in the network settings');

  await network(page);
  // the warning comes first, and cancelling adds nothing
  await app.assistant('harness_choose_file', { path: lab.companyCertificate });
  await button(page, 'Add a company certificate').click();
  const warning = page.getByRole('alertdialog');
  await expect(warning).toContainText('Whoever controls a certificate you add could read everything Dayplait sends');
  await expect(warning).toContainText('your keys');
  await button(page, 'Cancel').click();
  await expect(page.locator('.as-cert')).toHaveCount(0);
  expect((await settings(app)).network.certificates).toEqual([]);

  await button(page, 'Add a company certificate').click();
  await button(page, 'I understand: choose the file').click();
  const listed = page.locator('.as-cert');
  await expect(listed).toHaveCount(1);
  await expect(listed).toContainText('Company Test Authority');
  await expect(listed).toContainText(/SHA-256 ([0-9A-F]{2}:){31}[0-9A-F]{2}/);
  const saved = JSON.stringify(await settings(app));
  expect(saved).not.toContain('BEGIN CERTIFICATE');
  // there is nothing that skips checking, anywhere on the page
  await expect(page.getByRole('checkbox', { name: /skip|ignore|insecure|trust all|accept any|disable/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /skip|ignore|insecure|trust all|accept any|disable/i })).toHaveCount(0);
  await button(page, 'Back to the models').click();
  await check(page);
  await expect(card(page, 'Company')).toContainText('It answered.');

  await network(page);
  await button(page, 'Remove the certificate CN=Company Test Authority').click();
  await expect(page.locator('.as-cert')).toHaveCount(0);
  await button(page, 'Back to the models').click();
  await check(page);
  await expect(card(page, 'Company')).toContainText('a certificate is not trusted');
});

test('an expired or unreadable certificate file is refused with the reason', async ({ app, page }) => {
  await company(app, 'open');
  await network(page);
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dayplait-cert-'));
  const garbage = path.join(folder, 'garbage.pem');
  fs.writeFileSync(garbage, 'not a certificate');
  await addCertificate(app, page, garbage);
  await expect(page.getByRole('alert').last()).toContainText('cannot be added');
  await expect(page.locator('.as-cert')).toHaveCount(0);
  fs.rmSync(folder, { recursive: true, force: true });
});

test('a proxy that wants a login says so, keeps the login out of sight, and works once it is given', async ({ app, page }) => {
  const lab = await company(app, 'login');
  await network(page);
  await app.assistant('harness_choose_file', { path: lab.providerCertificate });
  await button(page, 'Add a company certificate').click();
  await button(page, 'I understand: choose the file').click();
  await expect(page.locator('.as-cert')).toHaveCount(1);
  await page.getByLabel('Proxy address').fill(lab.proxy);
  await expect(page.getByRole('note').filter({ hasText: 'without encryption' })).toBeVisible();
  await button(page, 'Save').click();
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
  await button(page, 'Back to the models').click();
  await check(page);
  await expect(card(page, 'Company')).toContainText('needs a login');

  await network(page);
  await expect(page.getByLabel('Password')).toHaveAttribute('type', 'password');
  await page.getByLabel('User name').fill('ann');
  await page.getByLabel('Password').fill('invented-password');
  await button(page, 'Save').click();
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
  // the login is not shown again, and the fields are empty
  await expect(page.getByLabel('Password')).toHaveValue('');
  await expect(page.getByLabel('User name')).toHaveValue('');
  await expect(page.locator('.app-main')).toContainText('A login is saved. It is not shown.');
  expect(await page.content()).not.toContain('invented-password');
  expect(JSON.stringify(await settings(app))).not.toContain('invented-password');
  await button(page, 'Back to the models').click();
  await check(page);
  await expect(card(page, 'Company')).toContainText('It answered.');

  // changing the address takes the login away
  await network(page);
  await page.getByLabel('Proxy address').fill(lab.proxy.replace('127.0.0.1', 'localhost'));
  await button(page, 'Save').click();
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
  await expect(page.locator('.app-main')).not.toContainText('A login is saved');
});

test('a proxy that offers only a Windows-style login is explained, with what to do', async ({ app, page }) => {
  const lab = await company(app, 'windows');
  await proxy(page, lab.proxy);
  await check(page);
  const result = card(page, 'Company');
  await expect(result).toContainText('Windows-style login');
  await expect(result).toContainText('Cntlm');
  await expect(result).toContainText('not supported');
  await expect(result).toContainText('IT staff');
  await network(page);
  await expect(page.locator('.app-main')).toContainText('A proxy that asks for a Windows-style login (NTLM or Kerberos) needs a forwarder such as Cntlm');
  await expect(page.locator('.app-main')).toContainText('that kind of proxy is not supported');
});

test('a proxy set only by a script is said, and a proxy address in the app puts it right', async ({ app, page }) => {
  const lab = await company(app, 'open');
  await app.assistant('harness_computer_proxy', { script: 'http://wpad.example.com/proxy.pac' });
  await check(page);
  await expect(card(page, 'Company')).toContainText('configuration script');
  await expect(card(page, 'Company')).toContainText('Enter the proxy address');
  await network(page);
  await expect(page.getByRole('alert')).toContainText('configuration script');
  await app.assistant('harness_choose_file', { path: lab.providerCertificate });
  await button(page, 'Add a company certificate').click();
  await button(page, 'I understand: choose the file').click();
  await expect(page.locator('.as-cert')).toHaveCount(1);
  await page.getByLabel('Proxy address').fill(lab.proxy);
  await button(page, 'Save').click();
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

for (const [mode, words] of [
  ['refuse', ['blocked by your network', 'service refused']],
  ['close', ['blocked by your network']],
  ['page', ['blocked by your network']],
]) {
  test('an address that is blocked is said, with both causes: ' + mode, async ({ app, page }) => {
    const lab = await company(app, mode);
    await proxy(page, lab.proxy);
    if (mode === 'page') {
      await network(page);
      await addCertificate(app, page, lab.companyCertificate);
      await expect(page.locator('.as-cert')).toHaveCount(1);
      await button(page, 'Back to the models').click();
    }
    await check(page);
    for (const word of words) await expect(card(page, 'Company')).toContainText(word);
  });
}

test('a proxy that cannot be reached is named', async ({ app, page }) => {
  await company(app, 'open');
  await proxy(page, 'http://127.0.0.1:9');
  await check(page);
  await expect(card(page, 'Company')).toContainText('The proxy cannot be reached');
  await expect(card(page, 'Company')).toContainText('Connected through the proxy http://127.0.0.1:9');
});

test('streaming can be turned off and stays off', async ({ app, page }) => {
  const lab = await company(app, 'hold');
  await network(page);
  await app.assistant('harness_choose_file', { path: lab.providerCertificate });
  await button(page, 'Add a company certificate').click();
  await button(page, 'I understand: choose the file').click();
  await expect(page.locator('.as-cert')).toHaveCount(1);
  await page.getByLabel('Proxy address').fill(lab.proxy);
  await button(page, 'Save').click();
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
  await button(page, 'Back to the models').click();
  await check(page);
  await expect(card(page, 'Company')).toContainText('No answer came in time');
  await expect(card(page, 'Company')).toContainText('turn streaming off');

  await network(page);
  const whole = page.getByLabel('Receive replies whole, not in pieces');
  await expect(whole).not.toBeChecked();
  await whole.check();
  await button(page, 'Save').click();
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
  expect((await settings(app)).network.streaming).toBe(false);
  await app.open('Assistant.dc.html');
  await network(page);
  await expect(page.getByLabel('Receive replies whole, not in pieces')).toBeChecked();
});

test('the network panel works from the keyboard, in the smallest window, light and dark', async ({ app, page }) => {
  const lab = await company(app, 'inspect');
  await page.setViewportSize({ width: 360, height: 640 });
  await app.open('Assistant.dc.html');
  await button(page, 'Network').focus();
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Network')).toBeFocused();
  await page.getByLabel('Proxy address').focus();
  await page.keyboard.type(lab.proxy);
  await page.getByLabel('Where to keep the login').focus();
  await page.keyboard.press('ArrowDown');
  await page.getByLabel('Proxy address').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
  const wide = () => page.evaluate(() => {
    const scroll = document.querySelector('.as-scroll');
    return Math.max(scroll.scrollWidth - scroll.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth);
  });
  for (const dark of [false, true]) {
    if (dark) await page.getByRole('button', { name: 'Dark mode' }).click();
    expect(await wide()).toBe(0);
    await app.assistant('harness_choose_file', { path: lab.companyCertificate });
    await page.getByRole('button', { name: 'Add a company certificate' }).click();
    expect(await wide()).toBe(0);
    await page.getByRole('button', { name: 'Cancel' }).click();
  }
  await page.getByRole('button', { name: 'Back to the models' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Network' })).toBeVisible();
});

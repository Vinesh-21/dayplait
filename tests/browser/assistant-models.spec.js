// Adding models, agreeing, testing and switching (User Story 1, scenarios 1, 3 to 5, 7, 8, 10 and
// 12; SC-002; FR-042). The desktop commands are answered by the real Rust code; the model service
// is a pretend one on this computer. All keys are invented.
const { test, expect, sample } = require('./support/app');

const KEY = 'invented-KEY-4b1f9d2a7c6e';
const heading = (page, name) => page.getByRole('heading', { name });
const card = (page, name) => page.getByRole('article', { name });
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const settings = async (app) => JSON.parse((await app.assistant('harness_read_settings')).value || '{"models":[]}');
const state = async (app) => (await app.assistant('assistant_state')).value;
const received = async (app) => (await app.assistant('harness_received')).value;
const listing = { status: 200, headers: [['content-type', 'application/json']], pieces: [{ text: '{"data":[{"id":"example-model"},{"id":"other-model"}]}' }] };

async function open(app, page) {
  await app.desktop(sample());
  await app.open('Assistant.dc.html');
}

/** A pretend service on this computer giving these replies. */
async function service(app, replies) {
  return (await app.assistant('harness_provider', { replies })).value.address + '/v1';
}

/** Adds a model through the form, as far as saving it. */
async function fill(page, values) {
  await button(page, 'Add a model').click();
  await expect(heading(page, 'Add a model')).toBeFocused();
  if (values.provider) await page.getByLabel('Provider').selectOption({ label: values.provider });
  await page.getByLabel('Name you give it').fill(values.name);
  if (values.address) await page.getByLabel(/^(Resource|Service) address$/).fill(values.address);
  await page.getByLabel(/^Model( deployment)? name$/).fill(values.model || 'example-model');
  if (values.kind) await page.getByLabel('Sign in with').selectOption({ label: values.kind });
  if (values.key) await page.getByLabel(/^(API key|Access token)$/).fill(values.key);
  await button(page, 'Save').click();
}

/** A model that is there already, agreed to or not. */
async function seed(app, entry, agreed) {
  const added = (await app.assistant('model_add', { entry: Object.assign({ provider: 'anthropic', model: 'example-model', credential: { value: KEY } }, entry) })).value;
  if (agreed) await app.assistant('consent_give', { id: added.id });
  return added.id;
}

/** The key is nowhere a person or a page could read it. */
async function keyNowhere(app, page) {
  expect(await page.content()).not.toContain(KEY);
  expect(JSON.stringify(await settings(app))).not.toContain(KEY);
  expect(JSON.stringify(await state(app))).not.toContain(KEY);
  expect(JSON.stringify(app.saved())).not.toContain(KEY);
}

test('with no model it explains what one is for and offers to add one', async ({ app, page }) => {
  await open(app, page);
  await expect(heading(page, 'Set up the assistant')).toBeVisible();
  await expect(page.locator('.app-main')).toContainText('A model is the service that reads your update');
  await expect(button(page, 'Add a model')).toBeVisible();
  await expect(page.getByLabel('Model', { exact: true })).toHaveCount(0);
});

test('saving a cloud model says what would be sent, and nothing is sent before agreeing', async ({ app, page }) => {
  await open(app, page);
  const address = await service(app, [listing]);
  await fill(page, { provider: 'Compatible service or company gateway', name: 'Company', address, kind: 'An access token', key: KEY });

  await expect(heading(page, 'Before anything is sent')).toBeFocused();
  const screen = page.getByRole('region', { name: 'Before anything is sent' });
  await expect(screen).toContainText('the service at ' + new URL(address).origin);
  await expect(screen).toContainText(address + '/chat/completions');
  await expect(screen).toContainText('Numbers, titles, statuses and dates of the tasks');
  await expect(screen).toContainText('does not send the text of your notes, working notes or boards');
  await expect(screen).toContainText('You may be charged');
  await expect(screen).toContainText('proxy');
  await expect(screen).toContainText('against your company');
  await expect(screen).not.toContainText(/Ollama|local model/i);

  await button(page, 'Not now').click();
  await expect(card(page, 'Company')).toContainText('Not agreed: nothing is sent to it.');
  await expect(button(card(page, 'Company'), 'Test')).toHaveCount(0);
  expect(await received(app)).toEqual([]);

  await button(card(page, 'Company'), 'Read and agree').click();
  await button(page, 'Agree').click();
  await expect(card(page, 'Company')).toContainText('You have agreed');
  expect(await received(app)).toEqual([]);

  await button(card(page, 'Company'), 'Test').click();
  await expect(card(page, 'Company')).toContainText('It answered. Connected directly, without a proxy.');
  const asked = await received(app);
  expect(asked.map((r) => r.method + ' ' + r.path)).toEqual(['GET /v1/models']);
  expect(asked[0].body).toBe('');
  await keyNowhere(app, page);
});

test('the company rules warning is for the first agreement only', async ({ app, page }) => {
  await app.desktop(sample());
  await seed(app, { name: 'First' }, true);
  await seed(app, { name: 'Second', provider: 'openai' }, false);
  await app.open('Assistant.dc.html');
  await button(card(page, 'Second'), 'Read and agree').click();
  const screen = page.getByRole('region', { name: 'Before anything is sent' });
  await expect(screen).toContainText('OpenAI');
  await expect(screen).not.toContainText('against your company');
});

for (const [provider, address, extra] of [
  ['Claude (Anthropic)', null, {}],
  ['OpenAI', null, {}],
  ['Google Gemini', null, {}],
  ['Azure OpenAI', 'https://example.openai.azure.com', {}],
  ['Compatible service or company gateway', 'https://gateway.example.com/v1', { kind: 'An access token' }],
]) {
  test('a model can be added: ' + provider, async ({ app, page }) => {
    await open(app, page);
    await fill(page, Object.assign({ provider, name: 'Mine', address, key: KEY }, extra));
    await expect(heading(page, 'Before anything is sent')).toBeVisible();
    await button(page, 'Agree').click();
    await expect(card(page, 'Mine')).toContainText('Cloud');
    await expect(card(page, 'Mine')).toContainText('Key kept in this computer’s secure storage.');
    await expect(page.getByLabel('Model', { exact: true }).locator('option:checked')).toHaveText('Mine · Cloud');
    expect((await settings(app)).models).toHaveLength(1);
    await keyNowhere(app, page);
  });
}

test('an Azure deployment asks for its address, deployment, version and key', async ({ app, page }) => {
  await open(app, page);
  await button(page, 'Add a model').click();
  await page.getByLabel('Provider').selectOption({ label: 'Azure OpenAI' });
  await expect(page.getByLabel('Resource address')).toBeVisible();
  await expect(page.getByLabel('Model deployment name')).toBeVisible();
  await expect(page.getByLabel('API version')).toHaveValue('2024-10-21');
  await expect(page.getByLabel('API key')).toHaveAttribute('type', 'password');
  await expect(page.locator('.app-main')).toContainText('Signing in with a work account is not supported');
  await expect(page.getByLabel('Sign in with')).toHaveCount(0);
});

test('a gateway may use extra headers and no key', async ({ app, page }) => {
  await open(app, page);
  const address = await service(app, [listing]);
  await button(page, 'Add a model').click();
  await page.getByLabel('Provider').selectOption({ label: 'Compatible service or company gateway' });
  await page.getByLabel('Name you give it').fill('Headers');
  await page.getByLabel('Service address').fill(address);
  await page.getByLabel('Model name').fill('example-model');
  await page.getByLabel('Sign in with').selectOption({ label: 'Extra headers only' });
  await expect(page.getByLabel(/^(API key|Access token)$/)).toHaveCount(0);
  await button(page, 'Add a header').click();
  await button(page, 'Add a header').click();
  await page.getByLabel('Header name').nth(0).fill('X-Unwanted');
  await page.getByLabel('Header name').nth(1).fill('X-Team');
  await page.getByLabel('Value', { exact: true }).nth(1).fill(KEY);
  await button(page, 'Remove header X-Unwanted').click();
  await expect(page.getByLabel('Value', { exact: true })).toHaveValue(KEY);
  await button(page, 'Save').click();
  await button(page, 'Agree').click();
  await button(card(page, 'Headers'), 'Test').click();
  await expect(card(page, 'Headers')).toContainText('It answered.');
  const headers = Object.fromEntries((await received(app))[0].headers);
  expect(headers['x-team']).toBe(KEY);
  expect(headers.authorization).toBeUndefined();
  await keyNowhere(app, page);
});

test('switching takes one choice, shows the name and Cloud, and carries a conversation only if asked', async ({ app, page }) => {
  await app.desktop(sample());
  const first = await seed(app, { name: 'First' }, true);
  const second = await seed(app, { name: 'Second', provider: 'gemini' }, true);
  await app.open('Assistant.dc.html');
  const selector = page.getByLabel('Model', { exact: true });
  await expect(selector.locator('option:checked')).toHaveText('First · Cloud');
  // nothing to carry over yet
  await expect(selector.locator('option')).toHaveText(['First · Cloud', 'Second · Cloud']);
  await selector.selectOption({ label: 'Second · Cloud' });
  await expect(card(page, 'Second')).toContainText('In use');
  await expect(selector.locator('option:checked')).toHaveText('Second · Cloud');
  expect((await state(app)).selected).toBe(second);

  await app.assistant('harness_request', { text: 'An invented update' });
  await app.open('Assistant.dc.html');
  await expect(selector.locator('option')).toHaveText(['First · Cloud', 'Second · Cloud', 'First · Cloud, keeping the conversation']);
  await selector.selectOption({ label: 'First · Cloud, keeping the conversation' });
  await expect(card(page, 'First')).toContainText('In use');
  let now = await state(app);
  expect([now.selected, now.session.modelId, now.session.hasConversation]).toEqual([first, first, true]);

  await selector.selectOption({ label: 'Second · Cloud' });
  await expect(card(page, 'Second')).toContainText('In use');
  now = await state(app);
  // a new conversation; the request still waiting stays available
  expect([now.session.modelId, now.session.hasConversation, now.session.requests.length]).toEqual([second, false, 1]);
});

test('a model that cannot be reached says why, and no other is used', async ({ app, page }) => {
  await app.desktop(sample());
  const address = await service(app, [{ status: 401 }]);
  const first = await seed(app, { name: 'Failing', provider: 'compatible', address }, true);
  await seed(app, { name: 'Other' }, true);
  await app.open('Assistant.dc.html');
  await button(card(page, 'Failing'), 'Test').click();
  await expect(card(page, 'Failing')).toContainText('did not accept the key or token');
  await expect(card(page, 'Failing')).toContainText('Check that it is correct');
  expect((await state(app)).selected).toBe(first);
  expect(await received(app)).toHaveLength(1);
});

test('changing the address or key, or withdrawing, needs agreement again', async ({ app, page }) => {
  await app.desktop(sample());
  const address = await service(app, [listing, listing]);
  await seed(app, { name: 'Company', provider: 'compatible', address }, true);
  await app.open('Assistant.dc.html');
  const company = card(page, 'Company');

  // a new name changes nothing
  await button(company, 'Edit').click();
  await expect(page.getByLabel('API key')).toHaveValue('');
  await page.getByLabel('Name you give it').fill('Gateway');
  await button(page, 'Save').click();
  await expect(card(page, 'Gateway')).toContainText('You have agreed');

  // the service's names can be asked for once agreed
  await button(card(page, 'Gateway'), 'Edit').click();
  await button(page, 'Show the names the service offers').click();
  await expect(page.locator('#as-model-names option')).toHaveCount(2);

  await page.getByLabel('API key').fill(KEY + '-new');
  await button(page, 'Save').click();
  await expect(heading(page, 'Before anything is sent')).toBeVisible();
  await button(page, 'Not now').click();
  await expect(card(page, 'Gateway')).toContainText('Not agreed');

  await button(card(page, 'Gateway'), 'Read and agree').click();
  await button(page, 'Agree').click();
  await button(card(page, 'Gateway'), 'Edit').click();
  await page.getByLabel('Service address').fill(address.replace('/v1', '/v2'));
  await button(page, 'Save').click();
  await expect(heading(page, 'Before anything is sent')).toBeVisible();
  await button(page, 'Agree').click();

  await button(card(page, 'Gateway'), 'Withdraw agreement').click();
  await expect(card(page, 'Gateway')).toContainText('Agreement withdrawn');
  await expect(button(card(page, 'Gateway'), 'Test')).toHaveCount(0);
  expect(await received(app)).toHaveLength(1);
});

test('removing a model asks first and deletes its key', async ({ app, page }) => {
  await app.desktop(sample());
  const id = await seed(app, { name: 'First' }, true);
  await seed(app, { name: 'Second' }, true);
  await app.open('Assistant.dc.html');
  await button(card(page, 'First'), 'Remove').click();
  await expect(card(page, 'First')).toContainText('Remove “First” and delete its key?');
  await expect(button(card(page, 'First'), 'Keep it')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(button(card(page, 'First'), 'Remove')).toBeFocused();
  expect((await app.assistant('harness_stored')).value).toContain(id);

  await button(card(page, 'First'), 'Remove').click();
  await button(card(page, 'First'), 'Remove it').click();
  await expect(card(page, 'First')).toHaveCount(0);
  expect((await app.assistant('harness_stored')).value).not.toContain(id);
  // none is chosen in its place
  await expect(page.getByLabel('Model', { exact: true }).locator('option:checked')).toHaveText('Choose a model');
});

test('a failed save says why and empties the key field', async ({ app, page }) => {
  await app.desktop(sample());
  await seed(app, { name: 'Taken' }, true);
  await app.open('Assistant.dc.html');
  await fill(page, { name: 'taken', key: KEY });
  await expect(page.getByRole('alert')).toContainText('Another model already has this name');
  await expect(page.getByLabel('API key')).toHaveValue('');
  expect((await settings(app)).models).toHaveLength(1);
  await keyNowhere(app, page);
});

test('an address holding a key is used only after a yes', async ({ app, page }) => {
  await open(app, page);
  const address = 'https://gateway.example.com/secretpart1234567890abcdefgh/v1';
  const values = { provider: 'Compatible service or company gateway', name: 'Hidden', address, key: KEY };
  await fill(page, values);
  await expect(page.getByRole('alert')).toContainText('appears to contain a key');
  await expect(button(page, 'Use this address')).toBeFocused();
  await button(page, 'Change it').click();
  expect(await settings(app)).toEqual({ models: [] });

  await page.getByLabel('API key').fill(KEY);
  await button(page, 'Save').click();
  await button(page, 'Use this address').click();
  const screen = page.getByRole('region', { name: 'Before anything is sent' });
  await expect(screen).toContainText('https://gateway.example.com');
  await expect(screen).not.toContainText('secretpart');
  await button(page, 'Agree').click();
  await expect(card(page, 'Hidden')).toContainText('https://gateway.example.com');
  expect(await page.content()).not.toContain('secretpart');
  expect(JSON.stringify(await settings(app))).not.toContain('secretpart');
});

test('a blocked secure storage is said, and the other ways work', async ({ app, page }) => {
  await open(app, page);
  await app.assistant('harness_keys', { system: 'blocked' });
  await fill(page, { name: 'Mine', key: KEY });
  await expect(page.getByRole('alert')).toContainText('secure storage cannot be used');
  await page.getByLabel('Where to keep the key').selectOption({ label: 'This session only' });
  await page.getByLabel('API key').fill(KEY);
  await button(page, 'Save').click();
  await button(page, 'Agree').click();
  await expect(card(page, 'Mine')).toContainText('Key kept for this session only.');
});

test('a variable is named, not its value, and a missing one is reported', async ({ app, page }) => {
  await open(app, page);
  await button(page, 'Add a model').click();
  await page.getByLabel('Name you give it').fill('Variable');
  await page.getByLabel('Model name').fill('example-model');
  await page.getByLabel('Where to keep the key').selectOption({ label: 'An environment variable I name' });
  await expect(page.getByLabel('API key')).toHaveCount(0);
  await page.getByLabel('Variable holding the key').fill('EXAMPLE_KEY');
  await button(page, 'Save').click();
  await button(page, 'Agree').click();
  await button(card(page, 'Variable'), 'Test').click();
  await expect(card(page, 'Variable')).toContainText('EXAMPLE_KEY is unset or empty');
});

test('a model can be added, agreed to, tested and removed with the keyboard alone', async ({ app, page }) => {
  await open(app, page);
  const address = await service(app, [listing]);
  await button(page, 'Add a model').focus();
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Add a model')).toBeFocused();
  await page.getByLabel('Provider').focus();
  await page.getByLabel('Provider').selectOption({ label: 'Compatible service or company gateway' });
  await page.getByLabel('Name you give it').focus();
  await page.keyboard.type('Keys');
  await page.getByLabel('Service address').focus();
  await page.keyboard.type(address);
  await page.getByLabel('Model name').focus();
  await page.keyboard.type('example-model');
  await page.getByLabel('API key').focus();
  await page.keyboard.type(KEY);
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Before anything is sent')).toBeFocused();
  await button(page, 'Agree').press('Enter');
  await expect(card(page, 'Keys').getByRole('heading')).toBeFocused();
  await button(card(page, 'Keys'), 'Test').press('Enter');
  await expect(card(page, 'Keys')).toContainText('It answered.');
  await button(card(page, 'Keys'), 'Remove').press('Enter');
  await button(card(page, 'Keys'), 'Remove it').press('Enter');
  await expect(heading(page, 'Set up the assistant')).toBeVisible();
  await expect(button(page, 'Add a model')).toBeFocused();
});

test('turning it off hides the models and stops tests', async ({ app, page }) => {
  await app.desktop(sample());
  await seed(app, { name: 'First' }, true);
  await app.open('Assistant.dc.html');
  await button(page, 'Turn off').click();
  await expect(heading(page, 'The assistant is off')).toBeVisible();
  await expect(card(page, 'First')).toHaveCount(0);
  await expect(page.getByLabel('Model', { exact: true })).toHaveCount(0);
  await button(page, 'Turn on').click();
  await expect(card(page, 'First')).toBeVisible();
});

test('the screens fit the smallest window, light and dark', async ({ app, page }) => {
  await app.desktop(sample());
  await seed(app, { name: 'A model with a rather long name to be sure it wraps', provider: 'compatible', address: 'https://a-very-long-gateway-name.example.com/with/a/long/path/v1' }, false);
  await page.setViewportSize({ width: 360, height: 640 });
  await app.open('Assistant.dc.html');
  const wide = () => page.evaluate(() => {
    const scroll = document.querySelector('.as-scroll');
    return Math.max(scroll.scrollWidth - scroll.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth);
  });
  for (const dark of [false, true]) {
    if (dark) await page.getByRole('button', { name: 'Dark mode' }).click();
    expect(await wide()).toBe(0);
    await page.getByRole('button', { name: 'Read and agree' }).click();
    expect(await wide()).toBe(0);
    await button(page, 'Not now').click();
    await page.getByRole('button', { name: 'Edit' }).click();
    expect(await wide()).toBe(0);
    await button(page, 'Cancel').click();
  }
});

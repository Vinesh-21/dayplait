/**
 * What the Assistant page does, apart from drawing itself. All of the assistant's work happens in
 * the desktop app; this page only asks for it (specs/002-ai-assistant/contracts/commands.md).
 *
 * A key is read from its field, passed on once and the field cleared. Nothing sends one back.
 */
import { TauriBridge } from './tauri-bridge.js';

/* a command fails with { code, message, next }; anything else means it could not be asked */
const problemOf = (error) => (error && error.message && error.next ? error : {
  message: 'The assistant could not be reached.',
  next: 'Close Dayplait, open it again and try once more.',
});

async function ask(command) {
  try {
    const state = await command();
    return state && state.problem ? { problem: state.problem } : { state };
  } catch (error) {
    return { problem: problemOf(error) };
  }
}

/** Runs a command: { value } or { error }. */
async function run(command) {
  try {
    return { value: await command() };
  } catch (error) {
    return { error: problemOf(error) };
  }
}

const PROVIDERS = {
  anthropic: { label: 'Claude (Anthropic)', model: 'Model name', example: 'such as claude-opus-5-5' },
  openai: { label: 'OpenAI', model: 'Model name', example: 'as OpenAI writes it' },
  gemini: { label: 'Google Gemini', model: 'Model name', example: 'as Google writes it' },
  azure: { label: 'Azure OpenAI', model: 'Model deployment name', example: 'the name of your deployment', address: 'Resource address', addressExample: 'https://your-resource.openai.azure.com' },
  compatible: { label: 'Compatible service or company gateway', model: 'Model name', example: 'as the service writes it', address: 'Service address', addressExample: 'https://gateway.example.com/v1' },
};
/* offered for a new Azure model; the user may enter another */
const AZURE_VERSION = '2024-10-21';

const KEPT = {
  system: 'in this computer’s secure storage',
  'user-encrypted': 'encrypted for your Windows account, as the secure storage could not be used',
  env: 'in environment variables you named',
  session: 'for this session only',
};

const sentence = (problem) => problem.message + ' ' + problem.next;
const runsOn = (model) => (model.runs === 'cloud' ? 'Cloud' : 'This computer');

/** An empty form for a new model, or the one filled in for a saved model (never with a secret). */
function form(model) {
  const provider = model ? model.provider : 'anthropic';
  return {
    id: model ? model.id : null,
    wasAgreed: !!(model && model.agreed),
    provider,
    name: model ? model.name : '',
    model: model ? model.model : '',
    address: (model && model.address) || '',
    hiddenAddress: !!(model && model.server && !model.address && PROVIDERS[provider].address),
    apiVersion: (model && model.apiVersion) || AZURE_VERSION,
    kind: model ? model.credential : 'key',
    storage: !model ? 'automatic' : model.storage === 'env' || model.storage === 'session' ? model.storage : 'automatic',
    envCredential: '',
    envAddress: '',
    headers: model ? model.headerNames.map((name) => ({ name, saved: true, variable: '', removed: false })) : [],
  };
}

/**
 * What to send for a filled-in form. `secret(id)` takes the value of a secret field and empties it.
 */
function entry(f, secret) {
  const about = PROVIDERS[f.provider];
  const env = f.storage === 'env';
  const out = { name: f.name, model: f.model, storage: f.storage };
  const variables = {};
  const variable = (name, value) => { if (value.trim()) variables[name] = value.trim(); };
  if (!f.id) out.provider = f.provider;
  if (about.address && f.address.trim()) out.address = f.address.trim();
  if (f.provider === 'azure') out.apiVersion = f.apiVersion.trim();
  const credential = {};
  if (f.provider === 'compatible') credential.kind = f.kind;
  if (f.kind !== 'none') {
    if (env) variable('credential', f.envCredential);
    else {
      const value = secret('as-key');
      if (value) credential.value = value;
    }
  }
  out.credential = credential;
  if (f.provider === 'compatible') {
    out.headers = [];
    f.headers.forEach((header, i) => {
      if (header.removed) return;
      const name = header.name.trim();
      const one = { name };
      if (env) variable('header:' + name, header.variable);
      else {
        const value = secret('as-header-value-' + i);
        if (value) one.value = value;
      }
      out.headers.push(one);
    });
  }
  if (env) {
    if (about.address) variable('address', f.envAddress);
    if (Object.keys(variables).length) out.envNames = variables;
  }
  return out;
}

/** What a test found, in a sentence or two. */
function testText(result) {
  const proxy = result.proxy && result.proxy.server
    ? 'Connected through the proxy ' + result.proxy.server + ' (from the ' + result.proxy.source + ').'
    : 'Connected directly, without a proxy.';
  return (result.ok ? 'It answered. ' : sentence(result.error) + ' ') + proxy;
}

window.WDAssistant = {
  /** Whether this is the desktop app; in a browser nothing is asked or contacted. */
  desktop: TauriBridge.isTauri(),
  load: () => ask(() => TauriBridge.assistantState()),
  setEnabled: (enabled) => ask(() => TauriBridge.assistantSetEnabled(enabled)),
  /** Which of the page's states a result of `load` or `setEnabled` calls for. */
  view(result) {
    if (!this.desktop) return 'browser';
    if (!result) return 'loading';
    if (result.problem) return 'problem';
    if (!result.state.enabled) return 'off';
    return result.state.models.length ? 'ready' : 'setup';
  },

  add: (e) => run(() => TauriBridge.modelAdd(e)),
  update: (id, e) => run(() => TauriBridge.modelUpdate(id, e)),
  remove: (id) => run(() => TauriBridge.modelRemove(id)),
  select: (id, carryOver) => run(() => TauriBridge.modelSelect(id, carryOver)),
  describe: (id) => run(() => TauriBridge.consentDescribe(id)),
  agree: (id) => run(() => TauriBridge.consentGive(id)),
  withdraw: (id) => run(() => TauriBridge.consentWithdraw(id)),
  offered: (id) => run(() => TauriBridge.modelListRemote(id)),
  test: (id) => run(() => TauriBridge.modelTest(id)),

  providers: PROVIDERS,
  providerList: Object.keys(PROVIDERS).map((value) => ({ value, label: PROVIDERS[value].label })),
  form,
  entry,
  sentence,
  testText,
  named: (model) => model.name + ' · ' + runsOn(model),
  runsOn,
  keptText: (model) => (model.storage ? 'Key kept ' + KEPT[model.storage] + '.' : ''),

  /** The choices of the model selector. A conversation under way can be taken along. */
  choices(state) {
    const talking = !!(state.session && state.session.hasConversation);
    return {
      models: state.models.map((m) => ({ value: m.id, label: this.named(m) })),
      keeping: talking ? state.models.filter((m) => m.id !== state.selected).map((m) => ({ value: 'keep:' + m.id, label: this.named(m) + ', keeping the conversation' })) : [],
    };
  },
};

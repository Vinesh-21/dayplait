# Contract: commands between the page and Rust

The page holds only what it shows. It never calls a provider (the unchanged Content Security Policy
forbids it) and no command returns a key. All commands are `async`; none blocks the interface.

Errors are `{ code, message, next }`: `code` is stable, `message` says what happened and `next` what
the user can do (FR-060). Neither ever holds a secret or a full address.

| Code | Meaning |
|---|---|
| `off` | the assistant is off or no model is selected |
| `no-consent` | the selected cloud model has no valid agreement |
| `settings-damaged`, `settings-unwritable` | `assistant.json` is damaged and left as it is; it could not be saved |
| `confirm-secret-address` | the entered address appears to hold a key; send again with `secretAddressOk` |
| `no-key`, `store-blocked`, `store-locked`, `env-unset` | key missing or not matching; a way of keeping it fails; secure storage locked; variable unset |
| `bad-address`, `bad-header`, `bad-certificate` | refused input |
| `proxy-script`, `proxy-unreachable`, `proxy-auth` | proxy problems |
| `certificate`, `blocked`, `offline`, `timeout`, `stream-broken` | connection problems |
| `auth`, `billing`, `rate`, `model-missing`, `too-large`, `service` | reported by the provider |
| `ollama-missing`, `ollama-stopped`, `model-not-downloaded`, `local-not-local` | local model problems (stage 2) |
| `mic-denied`, `mic-missing`, `speech-model-missing`, `download-failed`, `model-damaged`, `model-wrong-file`, `disk-space` | voice problems; a failed download also gives a connection code as its cause |
| `unusable-reply` | nothing in the reply could be used, after the retry |
| `outdated` | data changed; proposals are shown again |
| `busy`, `cancelled`, `invalid` | a request is running; stopped by the user; bad argument |

When each connection code applies: [network.md](network.md) "Diagnosis".

## Settings, setup and models

| Command | Input | Result |
|---|---|---|
| `assistant_state` | | settings, network settings, models (where each runs, whether agreed, where its key is kept), current session; contacts nothing |
| `assistant_set_enabled` | `enabled` | state. Off cancels any request |
| `setup_info` | | what each type needs (stage 2: local models, listed first); the ways of keeping keys this computer offers and where the first falls back to; notes for company networks. Contacts nothing |
| `ollama_set_address` | `address` | state (stage 2) |
| `ollama_list` | | installed models, each marked local or "runs on Ollama's servers" (stage 2) |
| `model_add` | `entry`: `name, provider, model, address?, apiVersion?, credential? {kind?, value?}, headers? [{name, value?}], storage? (automatic, env, session), envNames?, secretAddressOk?` | the model and where its key went; contacts nothing in the cloud. The first model added is selected. An address that appears to hold a key returns `confirm-secret-address` until `secretAddressOk` |
| `model_update` | `id, entry` with any of the above but the provider, which is fixed; what is left out is kept | the model; agreement dropped when destination, key, header or variable name changes. A new server, or another way of keeping the key to or from variables, needs the keys, values or names again (`no-key`) |
| `model_remove` | `id` | state; deletes its secrets |
| `model_select` | `id, carryOver` | state; `carryOver` false starts a new session; requests still waiting stay available |
| `consent_describe` | `id` | kinds of data that can be sent (including any note, board or document text in a request), to whom, the cost warning, that a company network or proxy may be able to read it, and on the first agreement ever, the company-rules warning (stage 2: also the local alternative) |
| `consent_give` / `consent_withdraw` | `id` | the model |
| `model_list_remote` | `id` | the models offered, each `{ id, contextTokens }`; needs agreement. Azure gives no list (`invalid`) |
| `model_test` | `id` | `{ ok or error, proxy: { server, source, note }, storage }`; sends no workspace data; needs agreement for cloud |
| `assistant_warm` | | nothing; local selected model only, otherwise does nothing (stage 2) |

`session` in the state is `{ modelId, requests, hasConversation }`; `hasConversation` says whether
there is anything to carry over.

## Network

| Command | Input | Result |
|---|---|---|
| `network_get` | | `{ network, proxy: { server, source, note }, problem }`: the settings, and the proxy a request to the selected model's service would use, with its source (`app`, `environment`, `computer`, `none`) and a note. `problem` holds why none can be named, such as a configuration script |
| `network_set` | `edit`: `proxy?` (empty clears; a login typed into it is moved out), `login? {user, password}`, `loginStorage?` (`automatic`, `env`, `session`), `loginEnvNames? {user, password}`, `removeLogin?`, `streaming?` | the state; the login is never returned, and is deleted when it or the proxy address is cleared or changed |
| `certificate_add` | none: the file is chosen in a window the app opens, after the page's warning is confirmed; choosing nothing changes nothing | the certificates listed (`{ subject, fingerprint }`), or `bad-certificate` with the reason for an unreadable, expired or not yet valid file. At most 10 |
| `certificate_remove` | `fingerprint` | the certificates listed |

## Voice

| Command | Input | Result |
|---|---|---|
| `voice_info` | | the speech model: file name, size, source (and that the host may deliver it from other servers), state; contacts nothing |
| `voice_download` | `agreed, events` | progress, then ready; refuses unless `agreed`; checked before use |
| `voice_add_file` | file chosen in a dialog opened by Rust | ready, or `model-wrong-file`; contacts nothing |
| `voice_download_cancel` | | state; temporary file removed |
| `voice_remove` | | state; file removed |
| `voice_start` | `events` | recording begins (the system asks for the microphone the first time); events carry level, time, the warning near 2 minutes, and the text if the limit stops it |
| `voice_stop` | | the text; audio dropped |
| `voice_cancel` | | nothing kept |

The text returns to the page's message box. It reaches a model only through `assistant_send`.

## Requests

| Command | Input | Result |
|---|---|---|
| `assistant_send` | `text, data, events` | the finished Request |
| `assistant_answer` | `requestId, questionId, option? or text?, data, events` | the Request |
| `assistant_edit` | `requestId, changeId, fields? or removed, data` | the Request, validated again |
| `assistant_cancel` | `requestId` | the Request, state `cancelled`, text kept |
| `assistant_discard` | `requestId` | the Request, state `discarded` |
| `assistant_new_session` | | state |
| `assistant_sent` | `requestId` | its SentRecords |

`events` is a Tauri channel carrying, in order:

| Event | Contents |
|---|---|
| `state` | the Request's state (sent first, within one second of the command) |
| `change` | one proposed change as it arrives, marked `checking` |
| `retry` | earlier `change` events no longer count |
| `done` | the finished Request, with `notUsed` if only part of the answer could be used |

A page that is left and opened again calls `assistant_state`; the request keeps running in Rust.

## Apply and undo

| Command | Input | Result |
|---|---|---|
| `assistant_apply` | `requestId, data` | `{ data, record }`, or `outdated` with the Request showing current values |
| `assistant_applied` | `requestId, saved` | tells the session whether the file was written |
| `assistant_undo` | `recordId, data, preview` | preview: what will be put back, removed and skipped, with reasons; otherwise `{ data, record }` |

Neither command writes a file. The page does:

1. `await WD.flush()`, then read the data file again so outside changes are seen.
2. Call the command with the current data.
3. `WD.commit(newData)`: one write that succeeds only if the file still holds a version this app has
   seen. If the data changed during the call, start again at 1. If the write fails or conflicts,
   nothing from the result is kept, the proposals stay, and the user is told.
4. Report with `assistant_applied`.

`WD.commit` is new in `store.js`. Before step 2 the page makes the one-time `before-assistant-…`
backup, and runs `WD.noteEditorReady()` if a note is involved.

## Browser preview
Without the desktop app the page says the assistant needs the desktop app, and calls nothing.

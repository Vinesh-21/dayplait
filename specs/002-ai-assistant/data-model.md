# Data Model: AI Assistant, stage 1

Where each thing is kept:

| Kept in | Contents | Travels with the data file |
|---|---|---|
| `dayplait-data.json` (chosen folder) | entries, and `changeLog` | yes |
| `assistant.json` and `certificates/` (app settings folder) | settings, models, agreements, network settings, added certificates | no |
| System secure store, or Windows per-user encrypted files (app local data folder) | secrets | no |
| An environment variable the user names | a key (Dayplait saves only the name) | no |
| `speech/` (app local data folder) | the downloaded speech model | no |
| Memory, until the app quits | conversation, proposals, what was sent, session keys, audio being transcribed | no |

## AssistantConfig (`assistant.json`)
Written atomically. A missing file means "not set up". A damaged file is reported and not replaced.

| Field | Type | Rules |
|---|---|---|
| `AssistantConfig.version` | number | 1 |
| `AssistantConfig.enabled` | boolean | false: no connection of any kind is made |
| `AssistantConfig.ollamaAddress` | string | default `http://127.0.0.1:11434`; `http` to loopback only |
| `AssistantConfig.models` | list of Model | at most 20 |
| `AssistantConfig.selected` | string or null | an existing `Model.id`; null when none |
| `AssistantConfig.network` | NetworkSettings | defaults: no proxy, no certificates, streaming on |

## Model

| Field | Type | Rules |
|---|---|---|
| `Model.id` | string | random, never reused; 8–32 lower-case letters and digits. It names files, so a settings file with any other value is treated as damaged |
| `Model.name` | string | 1–60 characters, unique ignoring case |
| `Model.provider` | `ollama`, `anthropic`, `openai`, `gemini`, `azure`, `compatible` | fixed after adding |
| `Model.model` | string | 1–200 characters, no control characters; the model deployment name for `azure` |
| `Model.address` | string or null | required for `azure` (resource address) and `compatible`, null otherwise; `https`, or `http` to this computer. Null when `secretAddress` |
| `Model.secretAddress` | boolean | the entered address appears to hold a key: it is kept in the SecretBundle |
| `Model.server` | string or null | scheme, host and port, for display and binding |
| `Model.apiVersion` | string or null | `azure` only; `YYYY-MM-DD`, optionally followed by `-preview` |
| `Model.credential` | `key`, `token`, `none` | `token` and `none` for `compatible` only (`none` needs an extra header); `none` for `ollama` |
| `Model.headerNames` | list of string | `compatible` only; at most 10; names allowed by research.md R3 |
| `Model.storage` | `system`, `user-encrypted`, `env`, `session`, or null | where its secrets are; null when it has none |
| `Model.envNames` | map or null | for `env`: secret (`credential`, `header:<name>`, `address`) to variable name; names `[A-Za-z_][A-Za-z0-9_]*` |
| `Model.keyId` | string or null | random, written like `Model.id`; renewed whenever a secret or a variable name changes |
| `Model.contextTokens` | number or null | from the provider when known; 8192 for `ollama` |
| `Model.consent` | Consent or null | always null for `ollama` |

**Where it runs** is not stored: `ollama` means "This computer" (checked before every request), every
other provider means "Cloud".

## Consent

| Field | Type | Rules |
|---|---|---|
| `Consent.at` | time | when the user agreed |
| `Consent.provider` | string | equals `Model.provider` |
| `Consent.destination` | string | server and path that will receive data, with no query and leaving out a model name in the path (server only for a secret address); includes the deployment for `azure`, a secret address too |
| `Consent.keyId` | string or null | equals `Model.keyId` |
| `Consent.textVersion` | number | which agreement wording was shown |

Valid only while provider, destination and key number still match, and for a `session` model only in
the run of the app in which it was given. Withdrawing removes it.

## SecretBundle
One per model with secrets. In `system`: service `<app identifier>.assistant`, account `Model.id`.
In `user-encrypted`: file `secrets/<Model.id>.bin`, encrypted for the current user. In `session`:
memory. In `env`: not stored; values are read when needed.

| Field | Type | Rules |
|---|---|---|
| `SecretBundle.credential` | string or null | 1–4000 characters, no control characters |
| `SecretBundle.headers` | map | values of the extra headers, 1–2000 characters, no control characters |
| `SecretBundle.address` | string or null | only for a secret address |
| `SecretBundle.keyId` | string | equals `Model.keyId` |
| `SecretBundle.provider` | string | must match the model when read |
| `SecretBundle.server` | string | must match the request's server when read |

No secret is ever returned to the page. Removing a model deletes its bundle.

## NetworkSettings

| Field | Type | Rules |
|---|---|---|
| `NetworkSettings.proxy` | string or null | `http://` or `https://` host and port; no user name or password in it |
| `NetworkSettings.proxyLogin` | `{storage, keyId, envNames}` or null | needs a proxy; `envNames` holds `user` and `password`; user name and password kept like a SecretBundle; deleted when cleared, or when the proxy address is cleared or changed |
| `NetworkSettings.certificates` | list of `{file, subject, fingerprint}` | at most 10; files copied into `certificates/`. `file` is the certificate's SHA-256 fingerprint (64 hex characters) followed by `.pem`, built by the app; any other value is treated as damaged. An unreadable or expired certificate is not added |
| `NetworkSettings.streaming` | boolean | default true; cloud only |

## SpeechModel
Exactly one, fixed in the app (research.md R19); its file lives in `speech/`. Nothing about it is
stored in `assistant.json`: whether it is ready is told by the file.

| Field | Type | Rules |
|---|---|---|
| `SpeechModel.file` | string | the expected file name, shown to the user |
| `SpeechModel.bytes` | number | shown before download or adding |
| `SpeechModel.source` | string | fixed `https` address and revision, shown before download or adding |
| `SpeechModel.sha256` | string | fixed in the app; a file is used only if it matches |
| `SpeechModel.state` | `absent`, `downloading`, `adding`, `ready` | `downloading` and `adding` write a temporary file; failure, mismatch or cancel removes it |

Recording: `idle → recording → transcribing → text`; cancel from either of the middle two returns to
`idle` with nothing kept. At most 2 minutes: warned near the end, then `recording → transcribing` by
itself.

## Session (memory)

| Field | Type | Rules |
|---|---|---|
| `Session.modelId` | string | the model the conversation belongs to; switching starts a new session unless the user carries it over. Requests still waiting for approval or an answer stay available until approved, discarded, cancelled or the app quits |
| `Session.requests` | list of Request | newest last |

## Request

| Field | Type | Rules |
|---|---|---|
| `Request.id` | string | random |
| `Request.text` | string | 1–4000 characters after trimming |
| `Request.state` | see below | |
| `Request.changes` | list of ProposedChange | at most 30 |
| `Request.questions` | list of Question | at most 10 |
| `Request.notUsed` | list of string | what could not be used from a partly usable answer, in plain words |
| `Request.error` | message or null | plain words; no full addresses, no provider text, no secrets |
| `Request.sent` | list of SentRecord | one per call to the model |

```text
sending → receiving → checking → ready      → applying → applied
   │          │           ├────→ questions ──┘   └──→ ready (data changed: shown again)
   │          │           └────→ retrying → receiving (once)
   └──────────┴───────────────→ failed | cancelled          ready | questions → discarded
```
`ready` is the only state from which approval is possible; it may carry `notUsed` entries.

## ProposedChange

| Field | Type | Rules |
|---|---|---|
| `ProposedChange.id` | string | random |
| `ProposedChange.kind` | one of the kinds in `contracts/model-output.md` | |
| `ProposedChange.target` | entry reference or null | an entry that was sent, or `new-N` from the same request |
| `ProposedChange.fields` | named values | limits per kind in `contracts/model-output.md` |
| `ProposedChange.old` | named values | read from current data, for display and for the check at approval |
| `ProposedChange.status` | `checking`, `ready`, `needs-answer`, `removed`, `outdated` | `removed` is by the user; `outdated` when the entry changed |
| `ProposedChange.editedByUser` | boolean | |

## Question

| Field | Type | Rules |
|---|---|---|
| `Question.id` | string | |
| `Question.changeId` | string or null | the change waiting for it |
| `Question.field` | string or null | the value it fills |
| `Question.text` | string | 1–300 characters |
| `Question.options` | list of `{label, value}` or `{label, changes}` | 0–8 |
| `Question.required` | boolean | required ones block approval of their change; optional ones can be skipped |

## SentRecord

| Field | Type | Rules |
|---|---|---|
| `SentRecord.at` | time | |
| `SentRecord.modelName` | string | |
| `SentRecord.destination` | string | no query; server only for a secret address |
| `SentRecord.proxy` | string or null | proxy server and source, without login |
| `SentRecord.instructions` | string | the fixed instruction text |
| `SentRecord.data` | JSON | exactly the content sent; **no headers and no key** |

## ChangeLog (`dayplait-data.json`, field `changeLog`)
Absent until the first assistant change. Format and rules: [contracts/change-log.md](contracts/change-log.md).

| Field | Type | Rules |
|---|---|---|
| `ChangeRecord.id` | string | unique in the list |
| `ChangeRecord.at` | time | |
| `ChangeRecord.by` | `user`, `assistant` | |
| `ChangeRecord.model` | string or null | the model's name, for `assistant` |
| `ChangeRecord.items` | list of ChangeItem | |
| `ChangeRecord.undone` | `{at, skipped}` or null | `assistant` only |
| `ChangeItem.entity` | `task`, `log`, `doubt`, `note`, `plan` | |
| `ChangeItem.id` | string | the entry's identifier |
| `ChangeItem.parent` | string or null | the task number, for `log` |
| `ChangeItem.op` | `create`, `update`, `remove` | |
| `ChangeItem.fields` | list of names | |
| `ChangeItem.before` | values or null | `assistant` only |
| `ChangeItem.after` | values or null | `assistant` only |

Retention: newest 50 `assistant` records; newest 500 `user` records. "Delete all data" starts
without a log; restoring a backup replaces the log with the backup's, or none.

**The log is untrusted when read** (from the data file or a restored backup; FR-067): every value is
checked against the rules above and in [contracts/change-log.md](contracts/change-log.md)
"Reading a log" before it is shown or used.

## Existing entries (unchanged in shape)

| Entry | Fields the assistant may set |
|---|---|
| Task | `title`, `status`, `dateMode`, `date`, `start`, `end`, `link`, `desc` (added to), new tasks |
| Progress log entry | new entries (`text`, `at`, `tag`) |
| Doubt | `text`, `task`, `askedTo`, `learning`, `status`, `answer`, new doubts |
| Note | `body` (added to), new notes (`title`, `tags`, `task`, `body`) |
| Plan item | new items, `done`, removal when moved out of today, unplanned items with `reason` |
| Day log, board | not changed in stage 1 |

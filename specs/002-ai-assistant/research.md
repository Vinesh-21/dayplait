# Research: AI Assistant, stage 1

Checked on 2026-11-28. Items marked **Verify** were not confirmed from an official source, the
library's source or a real service, and must be confirmed by the task that builds them.

## R1. Where the assistant's logic lives

**Decision**: a new Rust library crate, `src-tauri/assistant/` (`dayplait-assistant`), with no Tauri
dependency. It holds providers, key storage, networking, context selection, validation, the reply
parser, apply, undo and the change log. The app crate adds thin commands that call it. Apply and
undo are **pure functions**: the page passes the app's current data in, receives the new data back,
and `store.js` writes it in one conditional write that either replaces the file or changes nothing.

**Rationale**: one writer of the data file stays (`store.js` through `write_data`), so its conflict
rules, daily backups and normalising keep working and are not copied into Rust. A crate without
Tauri builds quickly, is tested with `cargo test`, and can be run by the browser tests through a
small example program.

**Alternatives**: Rust reads and writes the file itself (two writers; `store.js` normalising and
day rollover would be copied); logic in JavaScript (the maintainer asked for Rust, and keys must
stay out of the page); a module inside the app crate (browser tests could not run the real rules).

**Cost**: a few app rules now exist twice (status changes, plan moves, task numbers). One shared
table, `tests/fixtures/assistant/rules.json`, is run by both `npm test` and `cargo test`, as
`links.json` is today.

## R2. HTTP and secure connections

**Decision**: `reqwest` 0.13.5, already in `Cargo.lock`, with features `rustls-no-provider`,
`http2`, `stream`; `rustls` 0.23 with the `ring` provider; certificates checked against the system's
trust store (`rustls-platform-verifier`) plus any the user added (R16). The library's own proxy
discovery is switched off: Dayplait chooses the proxy itself (R15).

**Checked**: the full planned list, including `windows-sys` and `system-configuration`, resolved in a
scratch copy of the project for the three release targets; every shipped crate passed
`scripts/check-licences.py` rules (`ring` is "Apache-2.0 AND ISC"). Crates compiled go from 223 to
263 on Apple Silicon and from 228 to 262 on Windows. The test-only crates are MIT or Apache-2.0. The
check was repeated when the crates were added (2026-11-29): 306 shipped crates pass, 46 of them new,
and no existing version changed.

**Alternatives**: `native-tls` (uses the system library, but on macOS that has no TLS 1.3); the
default `aws-lc-rs` provider (licence expression allowed, but builds a large C library).

## R3. Rules for every request

**Decision**
- Redirects are **never followed** for model requests. Otherwise a key in a provider's own header
  (`x-api-key`, `api-key`, `x-goog-api-key`) or an extra header could be sent to another host. The
  speech model download, which carries no key and is checked afterwards, may follow `https`
  redirects (R19).
- An address on the user's own computer (`127.0.0.0/8`, `::1`, or `localhost` resolved to loopback)
  is **never sent through a proxy**, whatever the settings say. Local models are reached only so.
- Other addresses must be `https`.
- Dayplait puts keys only in headers, never in an address (Gemini also allows a query key; not
  used). An address **the user enters** with a user name or password, a query, or a path part of 24
  characters or more mixing letters and digits (FR-047) is accepted after a warning, kept as a
  secret, and shown only as the server's name; errors are stripped of addresses. The rule may also
  flag a harmless account number; the only effect is the warning and hiding.
- Extra headers (compatible and gateway entries only): at most 10; ordinary header names of up
  to 100 characters; values
  without line breaks; `Host`, `Content-Length`, `Content-Type`, `Transfer-Encoding`, `Connection`,
  `Proxy-Authorization` and the header that carries the key are refused.
- No automatic retries on provider errors. The only retry is the one for an unusable reply (R8).
- Timeouts: 10 s to connect; streamed: 60 s without new data for cloud, 180 s before the first data
  from a local model (it may be loading); not streamed: 180 s; 5 minutes overall. The speech model
  download has the connect and no-new-data limits and no overall one. Every request is
  cancellable.

## R4. Ollama (local): stage 2

Built after the beta; recorded now so that stage 1 leaves room for it.

**Decision**: native API at `http://127.0.0.1:11434` (port can be changed, host stays loopback).
- List: `GET /api/tags`. Before **every** request, `POST /api/show`: an entry with `remote_model`
  or `remote_host` runs on Ollama's servers.
- Such models are listed as "Runs on Ollama's servers" and **cannot be added** (FR-002); one found
  so after adding receives nothing (FR-010). Ollama also documents that its cloud does not support
  structured output.
- Chat: `POST /api/chat`, streamed JSON lines, `format` = the output schema, `options.temperature`
  0, `options.num_ctx` 8192 (the default of 4096 is too small), `keep_alive` "10m", `think` false
  for models whose capabilities include thinking.
- Warm-up: the same call with `messages: []` and the same `num_ctx`, only when the Assistant page
  is open, the assistant is on and the selected model is local. It carries no user data.
- Telling failures apart: connection refused and Ollama found in its usual install places → "not
  running"; refused and not found → "not installed or not running"; the model missing from
  `/api/tags` → "not downloaded", showing the command the user can run. Dayplait runs nothing and
  downloads nothing.

**Verify**: the `remote_*` fields come from the server's source (`api/types.go`), not its API page;
confirm with a real cloud-tagged model. Confirm `format` with `anyOf` on the chosen small models,
and the usual install places on both systems.

**Risk**: Dayplait cannot know what another program listening on that port does with a request. The
usage guide says that "This computer" means Ollama on this computer.

## R5. Claude

**Decision**: `POST https://api.anthropic.com/v1/messages` with `x-api-key` and
`anthropic-version: 2026-10-21`; `stream` on unless turned off; `output_config.format` of type
`json_schema`; no sampling parameters and no `thinking` setting; `max_tokens` 16000. Read
`text_delta` events, ignore thinking deltas, and treat `stop_reason` `refusal` or `max_tokens` as
unusable. Models come from `GET /v1/models` (paged); only those whose capabilities report
structured outputs are offered. `output_config.effort: "low"` is sent only to models that report
effort support, learned from `GET /v1/models/{model}` before the first request with a model in a run
of the app. A model is tested with that same call, which costs nothing.

**Not used**: server-side refusal fallbacks. They answer with a different model, which FR-006 and
constitution II forbid. A refusal is reported to the user.

**Errors**: 401/403 key or access; 402 billing; 404 model; 413 too large; 429 rate or spend limit;
500/529 service.

**Schema limits**: no numeric or string length rules and `additionalProperties: false` on every
object, so those rules are checked in Rust.

**Confirmed** (2026-11-29, official documentation: structured outputs, streaming, list models, errors;
not tried with a real key):
- Request: `{"model", "max_tokens", "system", "messages", "stream", "output_config": {"format":
  {"type": "json_schema", "schema"}, "effort"?}}` with `anthropic-version: 2026-10-21`. No beta header.
- Stream: `content_block_delta` with `delta.type` `text_delta` carries text; `message_delta` carries
  `delta.stop_reason`; `message_stop` ends it; `ping` is ignored; `event: error` carries
  `{"type":"error","error":{"type","message"}}`.
- Stop reasons: `end_turn`, `stop_sequence` complete; `refusal` refused; any other is cut off.
- Models: `data[]` with `id`, `display_name`, `max_input_tokens`,
  `capabilities.structured_outputs.supported`, `capabilities.effort.low.supported`; paged with
  `limit`, `has_more`, `last_id`, `after_id`.

## R6. OpenAI, OpenAI-compatible, company gateways and Azure OpenAI

**Decision**: one Chat Completions adapter with three variants.

| Variant | Address | Key header |
|---|---|---|
| OpenAI | `https://api.openai.com/v1/chat/completions` | `Authorization: Bearer` |
| Compatible or gateway | entered base address + `/chat/completions` (any query kept at the end) | `Authorization: Bearer` with the key or token, plus extra headers |
| Azure | `{resource}/openai/deployments/{deployment}/chat/completions?api-version={v}` | `api-key` |

Streamed `data:` events ending in `[DONE]`, or one reply with streaming off; `response_format`
`json_schema` with `strict: true` (all properties required, no additional properties); a `refusal`
is unusable. No temperature. OpenAI and Azure get `max_completion_tokens`, compatible services
`max_tokens`. If a compatible service rejects `response_format`, the same model is asked again with
`json_object`, then with none; validation is unchanged. Models: `GET /v1/models` (compatible:
`{base}/models`, or typed by hand). Azure has no list: the deployment name is entered. Signing in
with a work account is not supported; the setup screen says so.

**Alternatives**: the Responses API (newer, but compatible services and the classic Azure address
use Chat Completions); Azure's v1 address, which needs no `api-version` (the specification asks for
resource address, deployment and API version).

A compatible service counts as rejecting the reply format when it answers 400 or 422 with an error
that names it (`response_format`, `json_schema`, `json_object`, "structured output" or "guided").
Other refusals are reported, not tried again.

**Confirmed** (2026-11-29, official documentation; not tried with a real key):
- Request: `{"model", "messages": [{"role": "system"|"user", "content"}], "stream",
  "response_format": {"type": "json_schema", "json_schema": {"name", "strict": true, "schema"}},
  "max_completion_tokens"}`. `max_tokens` is deprecated at OpenAI; `store` is off unless asked.
- Reply: `choices[0].message.content` or `.refusal`; streamed, `choices[0].delta.content` or
  `.refusal`; `finish_reason` `stop`, `length`, `content_filter`. A chunk's `choices` may be empty.
- Errors: 429 with `error.type` `insufficient_quota`, or a credit or spend-limit `error.code`, is
  billing; any other 429 is rate.
- Azure: deployment address with `api-version` and the `api-key` header; structured output from
  `2024-08-01-preview` on, so the suggested GA `2024-10-21` has it.

**Verify**: against a real OpenAI key and Azure deployment (quickstart); the `[DONE]` line that ends a
stream was not on the page read; whether Azure's v1 address works as a compatible service.

## R7. Gemini

**Decision**: `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent?alt=sse`
(`:generateContent` with streaming off) with `x-goog-api-key`; `systemInstruction`, `contents`, and
`generationConfig.responseFormat.text` (`mimeType` `APPLICATION_JSON`, `schema`). Models:
`GET /v1beta/models`, keeping those that support `generateContent`; the size limit comes from
`inputTokenLimit`.

**Confirmed** (2026-11-29, official documentation; not tried with a real key):
- `generationConfig.responseFormat.text` with `mimeType` `APPLICATION_JSON` and `schema` is the
  documented form; the instructions go in `system_instruction.parts[].text`.
- `:streamGenerateContent?alt=sse` with `x-goog-api-key`; each event is a whole response object, and
  the last carries `candidates[0].finishReason`.
- `finishReason` `STOP` is complete, `MAX_TOKENS` cut off, any other refused; with
  `promptFeedback.blockReason` there are no candidates (refused). Parts marked `thought` are left out.
- Model: `name` (`models/{id}`), `displayName`, `inputTokenLimit`, `supportedGenerationMethods`.

**Not shown on the pages read**: `anyOf` among the supported schema keywords (the Vertex list has
it); the list's paging (`pageSize`, `pageToken`, `nextPageToken`) and the error body of
`generateContent` (`error.status`, and `details[].reason` `API_KEY_INVALID` on a 400), written from
earlier knowledge. Check these with a real key (quickstart). The newer "Interactions" API is not used.

## R8. Reply format, streaming, retry and questions

**Decision**: the model returns one object, `changes`, then `questions`, then `message`
([contracts/model-output.md](contracts/model-output.md)). A small string-aware scanner emits each
finished element of `changes` as it arrives; the page shows it as "Checking", and nothing can be
approved until the whole reply has passed validation.

Outcomes of validation:
1. **Not usable in full** (not the shape, an unknown kind, an entry that was not sent, a value out
   of range, refusal, cut off): ask once more, telling the model what was wrong.
2. **Still partly usable** after that: show the changes that pass, with a notice above them listing
   in plain words what could not be used. **Nothing usable**: report it and propose nothing. The
   user's text is kept either way.
3. **Incomplete** (a required detail missing, such as the reason for blocking): no retry; the app
   asks the user.
4. **Ambiguous** (several entries could be meant and the user named no number): the model asks, and
   the app also asks when another entry shares as many of the request's words as the one chosen.

From a cut-off or broken reply, only changes that arrived complete can be kept. A change that
refers to a new entry whose own change was dropped is dropped too, and listed.

Answers chosen from offered options are filled in by the app without calling the model. A typed
answer that changes the meaning is sent to the same model as a follow-up.

## R9. What is sent, and hostile text

**Decision**: a fixed instruction, then one JSON object holding the request, today's date and
weekday, and a **selection** of entries: unfinished tasks (number, title, status, dates), today's
plan, open doubts, answered doubts and note titles only when the words match, and the names on the
doubts sent. Limits and ranking are in [contracts/model-output.md](contracts/model-output.md).
**Note bodies, working notes, progress logs, day logs, boards and pictures are never sent in stage
1** (FR-019). The assistant therefore only *adds* text to working notes and notes.

Protection against hostile text does not depend on the model obeying: the text travels only as
JSON values; a reply may use only the listed kinds and only entries that were sent; there is no
delete; and nothing is written without approval. Test: changing note bodies, logs and boards leaves
the request **byte for byte identical**; hostile titles stay inside JSON strings and any disallowed
change they provoke is rejected.

A request that cannot fit the model is refused with a message. Entries left out of the selection are
visible in "What was sent".

## R10. Keys and agreement

**Where a model's secrets are kept** (its key or token, extra header values, and an address that
holds a key), chosen per model:

| Way | How | Used |
|---|---|---|
| System secure store | `keyring-core` 1.1 with `apple-native-keyring-store` 1.0 or `windows-native-keyring-store` 1.1 | first, without asking |
| Per-user encrypted storage | Windows only: the system's per-user data protection (`CryptProtectData`, via `windows-sys`); one file per model in the app's local data folder, not the data folder, never in backups or exports | when the secure store fails, without asking, and said so |
| Environment variable | only variable names are saved; read at each request from the app's own environment | when the user chooses |
| Session | memory; gone when the app closes | only when the user chooses |

- The first way is proved by writing and reading back. A Mac whose secure store is blocked has only
  the last two. Dayplait never makes an encrypted store of its own, and never falls back to a
  readable file.
- The maintainers of `keyring` advise applications to use `keyring-core` and the store libraries
  rather than the `keyring` wrapper.
- A stored bundle carries the provider and server it was entered for and a random key number. A
  mismatch refuses to use it. For variables and sessions the binding is kept in the settings.
- Changing provider, address or key (including headers or a variable's **name**) asks for agreement
  again. A new **value** under the same name is not noticed, and the app says so when the variable
  is chosen. After a restart a session key is entered and agreed to again.
- A store that is only locked is reported as locked: the user unlocks it and tries again. The key
  is never moved or copied elsewhere for that reason (FR-007).
- The proxy login is kept in one of the same ways.
- Secret values have no `Debug` or serialising form; errors drop addresses; provider error bodies
  are never shown or logged. There is no crash reporter, and failure messages must not format
  secrets.
- **Nothing, not even a model list, is requested from a cloud provider before agreement.**

**Limit to state plainly**: the user types a key into the page. The page passes it once to Rust and
clears the field; no command ever returns it.

**Verify and risks**
- The macOS app is signed without a developer identity. macOS may ask the user to allow Keychain
  access again after each update. Test with two builds; document the result.
- How a blocked or locked store fails on each system, including policies that stop Windows
  Credential Manager.
- On Windows, other programs running as the same user can read stored secrets in both of the first
  two ways.

**Found while building** (2026-11-29, tasks T015 to T018)
- Windows Credential Manager holds at most 2560 bytes. A longer key or set of headers cannot be
  saved there, so it goes to per-user encryption, which FR-007's definition of "unavailable" covers.
- On a Mac, the status codes for "interaction not allowed" (-25308), "interaction required"
  (-25315) and "the user cancelled" (-128) are read as locked; every other failure as blocked. Not
  yet seen with a really locked keychain (quickstart scenario 26).

## R11. Change log, apply and undo

**Decision**: a new top-level list, `changeLog`, in the data file
([contracts/change-log.md](contracts/change-log.md)). Existing identifiers are already stable and
unique (`TASK-n`, and `uniqueIds` for logs, doubts, notes and plan items).

- Assistant records keep the values before and after, for undo: the newest 50 requests.
- The log **starts with the first approved assistant change** (FR-032). From then, `store.js` also
  records the user's changes: which entry, which fields, when. No old values. Edits to one entry
  within 10 minutes are merged; 500 at most.
- Before the first assistant change the app keeps a `before-assistant-…` backup; before a note
  change it also runs the existing note-editor safeguard.
- Undo compares each field with the value the assistant left. Unchanged fields are put back; changed
  ones are kept and reported. A created entry is removed only if unchanged and nothing outside the
  same request refers to it. Undo shows what it will remove and asks first.
- Deleting an entry by hand removes its stored values from the log.

Version 0.5.0 keeps unknown top-level fields, so an older app preserves the log but does not extend
it; undo stays safe because it compares current values. "Delete all data" starts without a log.

**Alternatives**: whole-file snapshots per request (cannot undo without overwriting later work); a
separate log file (a second file to keep in step with the data, across computers).

## R12. Models to recommend

**Decision**: recommend none until measured. A fixed set of 50 invented updates with expected
changes (`tests/fixtures/assistant/updates.json`) is run against at least one cloud model before the
beta, and against candidate 3B to 8B local models in stage 2. **The beta needs one cloud model at
90% or better; the stable release also one local model** (SC-003). Those that pass are named in the
usage guide and the setup screen with the computer or service used. Measuring a cloud model costs
money and is run only by the maintainer's choice.

**Verify** (stage 2): which local candidates are available, their licences and memory needs.

## R13. Testing

| Layer | How |
|---|---|
| Providers | `cargo test` against our own scripted server (`tests/support/mock.rs`), which can answer in pieces, late, cut off or not at all, with recorded shapes, streamed and not |
| Validation, context, parser, apply, undo | `cargo test`, with the shared rule table |
| Keys | the key store is an interface replaced in tests (working, blocked, locked); a marker key and marker proxy password must appear in no result, file, record, log or message; the Windows per-user way is tested on Windows |
| Company network | a test proxy written in the tests: login required, Windows-style login only, address blocked, a block page, cut and held-back streams, and one that inspects connections with a certificate made by `rcgen` |
| Proxy choice | table tests of app, environment, computer and exclusion settings, with system settings passed in |
| `store.js` change log and commit | `npm test` |
| Page: setup, agreement, approve, edit, undo, keyboard | Playwright; the stand-in forwards assistant commands to the crate's example program, so the real rules run with a scripted model and scripted failures |
| The computer's own secure storage | `tests/real_store.rs`, run only in CI (macOS and Windows), under a service name of its own |
| Real services, locked or blocked key stores and a managed laptop | manual, in `quickstart.md` |

CI changes: `cargo test --workspace` on **macOS and Windows** (today the test job is macOS only),
needed for SC-017; browser jobs need Rust and a cache.

**Verify**: that the system certificate verifiers accept an added test certificate on both CI
systems without network access.

**Found while building** (User Story 1): providers with a fixed address are tested through the
crate's `test-endpoints` feature, which lets tests and the browser tests' program send their requests
to a server on this computer, and nothing else. Only the crate's own development dependencies turn it
on; the app is built without it.

## R14. Leaving room for later stages

| Later need | Kept open by |
|---|---|
| Local models (stage 2) | the provider interface, "this computer" network rules, `ollama` already a provider value in the settings; R4 |
| Planning, reviews | more change kinds in one list; the same approval and undo |
| Questions about past work (fastembed-rs, sqlite-vec, FTS5) | a separate rebuildable index file outside the data file and backups, recording the embedding model; an `embed` ability added to the provider trait. A cloud embedding service needs separate agreement (FR-038) and **a constitution change** (notes sent in bulk). Licences of model files and SQLite pieces to be checked then |
| Notes help | sending note text is a new kind of data; decide whether agreement is asked again |
| Canvas | boards are not in the change log yet; its entry kinds are a list that can grow |

## R15. Proxies

**Decision**: Dayplait chooses the proxy for each cloud destination itself, so that it can follow
the required order and name the source ([contracts/network.md](contracts/network.md)).

- Order: the app's setting; then `HTTPS_PROXY` (or `https_proxy`), or where that is unset
  `HTTP_PROXY` (or `http_proxy`); then the computer's settings. Using `HTTP_PROXY` for encrypted
  connections goes beyond the usual convention, because company computers often set only that one
  (FR-050). The connection test names the variable used.
- Exclusions: `NO_PROXY` applies whatever supplies the proxy. The computer's own exclusion list
  applies when the computer supplies it.
- Computer settings: macOS through `system-configuration`; Windows through the current user's
  internet settings (`WinHttpGetIEProxyConfigForCurrentUser`, via `windows-sys`).
- Automatic configuration scripts are **not run** in stage 1. A script address with no fixed proxy
  gives a message asking for the address (FR-055). Automatic detection alone (often on by default on
  Windows) connects directly; the connection test says it is on and was not used.
- Login: user name and password (basic). `reqwest`'s tunnel reports "proxy authorization required"
  (checked in the library's source). To tell a Windows-style (NTLM or Kerberos) demand apart, a small
  probe sends `CONNECT` itself and reads the reply headers; the message then explains the local
  forwarder.

**Alternatives**: the HTTP library's own system-proxy support (cannot say where the proxy came from
or honour the app's setting first); asking the system to run scripts (more networks work, but more
to build and test on two systems).

**Found while building** (2026-12-03, tasks T048 to T052): macOS settings are read with
`SCDynamicStore` (`HTTPSProxy`, then `HTTPProxy`, `ExceptionsList`, `ProxyAutoConfigURLString`,
`ProxyAutoDiscoveryEnable`); Windows with `WinHttpGetIEProxyConfigForCurrentUser`, whose proxy text is
`host:port` or `http=…;https=…` and whose exceptions use `<local>` and `*` (the Windows code is
type-checked from a Mac, and runs for the first time in CI). The library reports a proxy's
"authorization required" and "unsuccessful" tunnel answers in its error chain, which is how a request
that has begun is read; the connection test asks the proxy itself first with a `CONNECT` (only for a
proxy reached without encryption), which is how a Windows-style login is told apart.

**Verify**: a loopback forwarder such as Cntlm as the proxy; the Windows settings on a real company
computer.

## R16. Certificates

**Decision**: the system's verifier, with added company certificates merged in
(`tls_certs_merge`; the library passes extra roots to the platform verifier, checked in its
source). The user picks a PEM or DER file; Dayplait checks that it parses, copies it into the app
settings folder, lists it by subject and fingerprint, and can remove it. Certificate checking is
never turned off: the library's "accept invalid" options are not used, and a test fails if they
appear in the code. Certificates apply to cloud connections only.
Before adding one the page warns what trusting it means; expired files are refused (FR-053).

**Chosen** (2026-12-03): `x509-parser` 0.18 (MIT or Apache-2.0, no optional features) reads the
subject and dates, the fingerprint is SHA-256 by `ring`, which rustls already uses, and a certificate
is kept as PEM text under its fingerprint. Merged roots work through the computer's own verifier on
macOS, checked with a test authority and a test inspecting proxy. macOS refuses a server certificate
that lasts long ("not standards compliant"), so the test certificates last 60 days.

**Verify**: merged roots on Windows (CI, and a real inspecting proxy).

## R17. Telling failures apart

**Decision**: a connection test runs in order: settings complete → key readable → proxy chosen →
proxy reachable and logged in → secure connection → provider answers a small request without user
data (a model list, or the smallest possible request where there is no list). Each step has its own
message; where evidence fits two causes, the message names both. The table is in
[contracts/network.md](contracts/network.md).

**Verify**: how each provider reports an expired key, no credit and a missing model; how common
company blocks appear (refused, reset, or a web page).

## R18. First-run setup

**Decision**: with no model, the Assistant page shows what each type needs, the local one first.
Nothing is contacted until the user chooses a type and acts. For local models it shows approximate
figures, labelled as such: about 2 GB to download and 8 GB of memory for a 3B model, about 5 GB and
16 GB for an 8B model, replaced by measured figures for recommended models.

**Verify**: the figures against the models actually measured.

## R19. Voice: speech into text on the computer

**Engine**: `whisper.cpp` with `ggml`, version `v1.9.6` (commit `96ec4d98`), kept unmodified in
`src-tauri/voice/vendor/whisper.cpp/` and compiled with CMake by the voice crate's build script
through our own `engine/CMakeLists.txt`. Only what the build needs is kept (`VERSION` there lists
it); no examples or bundled third-party tools. `scripts/check-licences.py` fails if a kept file
changes, appears or names another licence. For tests, the repository's own
`models/for-tests-ggml-tiny.en.bin` (586,836 bytes, to check that the engine runs, not its
accuracy) and `samples/jfk.wav` are kept under `src-tauri/voice/tests/data/`.
Rust calls five functions of a small C++ interface (`engine/shim.cpp`: load, transcribe, count and
read the text, free), so the engine's large parameter structures never cross into Rust. Engine
messages are silenced, since they can contain recognised words, and its debug mode, which writes
data made from the recording to a file, is off. **Checked**: both licences are MIT; some files name
further MIT copyright holders, listed in the notices.

**Alternatives**: the `whisper-rs` library (licence "Unlicense", not allowed by constitution V; the
maintainer chose not to allow it); a pure-Rust engine such as `candle` (allowed licences; not
chosen: the maintainer asked for `whisper.cpp`).

**Microphone**: read in Rust with `cpal` (Apache-2.0), converted to 16 kHz mono, held in memory,
dropped after transcription. **Checked**: `cpal`, `cmake` and what they bring in pass the
licence rules for all release targets. No audio file is written and the page never receives audio. macOS needs
a usage description in `Info.plist`; Windows has a privacy switch for desktop apps.

**Speech model**: exactly one, English, matching the typed requests. Candidates: `base.en` (about
142 MiB), used if it meets SC-020 and SC-021, otherwise `small.en` (about 466 MiB). The choice is
made by measurement before release and fixed in the app; users are not offered a choice. Source:
`https://huggingface.co/ggerganov/whisper.cpp` at a fixed revision. **Checked**: the repository is
marked MIT, as is OpenAI's Whisper. The app carries the file's SHA-256 and refuses any other file.
Downloads go to a temporary name, are checked, then renamed. Only the file request is sent. The
download uses the same proxy and certificate rules as cloud requests. The host may deliver the file
from another of its servers, which the agreement says (FR-061).

**Adding a file by hand** (FR-066): the setup screen shows the file's name, size and source. The user
picks a file in a dialog opened by Rust; it is copied to a temporary name while its SHA-256 is
computed, then renamed if it matches and removed if not. No connection is made.

**Recording limit**: 2 minutes; a warning 15 seconds before the end (the exact moment is this
plan's choice), then recording stops and is transcribed.

**Measuring** (`voice/examples/measure.rs`, not shipped): transcribes recordings kept on the
maintainer's computer, reports time per 30 seconds, and passes the texts to the assistant so that
proposed changes can be compared with those for the typed samples
(`tests/fixtures/assistant/spoken.json` holds the texts and expected changes; **no audio is
committed**). Comparing uses a cloud model and costs money.

### Findings from building it (2026-11-29, tasks T004 to T008)

| Question | Result |
|---|---|
| Apple Silicon | builds and passes its tests; graphics processor used, shaders built in |
| Intel Mac | builds; tests pass under Rosetta with `ROSETTA_ADVERTISE_AVX=1`; processor only. Not run or timed on an Intel Mac |
| Windows | builds and passes its tests in CI (Visual Studio generator, 64-bit) after the two fixes below |
| Oldest macOS | **10.15**. With 10.13 the build fails: the engine uses the C++ file system library. No other newer-system calls at 10.15 (Intel) or 11.0 (Apple Silicon) with them treated as errors. Not run on a 10.15 computer. The app declared 10.13; **the maintainer chose to raise its minimum to 10.15** (2026-11-29) |
| Intel and Windows processors | AVX2, FMA, F16C and BMI2 are required (about 2013 or newer on mainstream processors; some budget ones lack them). The engine checks first and refuses, so the app can say that speech is unavailable |
| Engine's own outside loading | whisper.cpp can load a library named in environment variables ("ANEForge"); that part is replaced by an empty one |
| Build prerequisite | CMake (built here with 4.5.1) |
| Build time and size | about 11 s from nothing on the M5; a stripped test program with the engine is 6.8 MB and uses only system libraries |

Time to turn 30 seconds of audio into text, Apple M5 with 16 GB, 4 threads, repeating an 11-second
sample; **not** the 8 GB laptop of SC-021:

| Model | Load | Graphics processor | Processor only | Peak memory |
|---|---|---|---|---|
| `base.en` | 0.1 s (4.4 s the first time on the graphics processor) | 0.15 s (0.37 s first run) | 0.32 s | about 350 MB |
| `small.en` | 0.1 to 0.3 s | 0.39 s (0.57 s first run) | 0.94 s | about 730 MB |

Both wrote the sample's words; `base.en` heard "ask" as "asked". Accuracy is judged later (SC-020).

Speech model files at revision `5359861c739e955e79d9a303bcbc70fb988958b1`:

| File | Bytes | SHA-256 (computed after download; equals the host's) |
|---|---|---|
| `ggml-base.en.bin` | 147,964,211 | `a03779c86df3323075f5e796cb2ce5029f00ec8869eee3fdfb897afe36c6d002` |
| `ggml-small.en.bin` | 487,614,201 | `c6138d6d58ecc8322097e0f987c32f1be8bb0a18532a3f88f734d1bbf9c41e5d` |

The download host answers with a redirect to another of its servers (seen: `us.aws.cdn.hf.co`),
which a company may block separately.

**Windows, found in CI** (2026-11-29; a virtual machine with 2 cores and 4 logical processors of an
AMD EPYC 9V45, a server processor; `base.en` only):

1. **No optimisation.** The `cmake` crate replaces CMake's release flags for Microsoft's compiler with
   ones without `/O2`: 30 s of audio took 11 s, and 1.05 s once `build.rs` sets the flags in full. The
   engine's interface now fails to compile without the release settings.
2. **Too many threads.** The engine's threads wait by spinning. Seconds for 30 s of audio:

| Other busy processes | 4 threads | 2 threads | 1 thread |
|---|---|---|---|
| none | 1.05 | 1.14 | 2.0 |
| 1 | 8.0 to 8.6 | 2.2 to 2.4 | 3.3 |
| 2 | 39 to 58, then over 120 | 2.9 to 3.3 | 4.4 to 4.8 |
| 4 | over 120 | 8.9 | 6.0 |

   Two transcriptions at once took 238 to 289 s each with 4 threads and 3.7 s with 2. **Decision**:
   half the logical processors, from 1 to 4. A fully loaded computer with few processors can still be
   much slower than an idle one.

The first load of the engine can be slow: 4.4 s the first time on the M5, and about 30 s on the
virtual Mac used in CI (probably starting its graphics processor; later loads were fast). The app
should load the model before the text is needed.

**Verify**: speed on an 8 GB laptop and an older one, and `small.en` on Windows; that an app containing
the engine still starts on a processor without AVX2 (nothing of the engine must run before the check);
microphone permission and any entitlement in an app without a developer identity.

## R20. Releasing a beta, then a stable version

**Decision**: beta versions `0.6.0-beta.N`, stable `0.6.0`. The release workflow publishes a version
containing `-` as a GitHub **pre-release**, which is not offered as the latest release. The Assistant
page shows "Beta". The beta does not offer local models. Settings, keys, speech model and data keep
their places and formats between the two (FR-065), so moving to the stable release needs no
migration.

**Verify**: that both installers accept a pre-release version string; whether macOS asks again for
Keychain and microphone access after the update.


---

description: "Task list for the AI Assistant, stage 1 (beta)"
---

# Tasks: AI Assistant, stage 1 (beta)

**Input**: Design documents from `/specs/002-ai-assistant/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Scope**: stage 1 only, released as a beta with cloud models: user stories 1, 2, 3, 4 and 9.
Everything marked "[Stage 2]" or "(stage 2)" (local models through Ollama) and stories 5 to 8 are
not in this list.

**Tests**: included. The maintainer asked for them, and constitution IV requires them. In each
phase write the tests first and see them fail before writing the code.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1, US2, US3, US4 or US9, as numbered in the specification
- **(manual)**: needs the maintainer, real hardware, a real account or people

## Rules for every task

- Never use real user data or real keys in tests; use invented data and marker keys.
- Try the desktop app only as a test copy with its own identifier and a throwaway data folder.
- Commit, push, open a pull request or release only when the maintainer asks.

---

## Phase 1: Setup

**Purpose**: the two new crates, the build of the voice engine (the least certain part) and CI.

- [x] T001 (manual) When the maintainer asks, open an issue on the project that describes the assistant's approach and releases, for agreement before building (constitution, Development Workflow): issue #3
- [x] T002 (manual) The maintainer approves constitution 2.0.0; remove the Sync Impact Report comment from `.specify/memory/constitution.md`; create branch `002-ai-assistant` from `main` and, when asked, commit the constitution and `specs/002-ai-assistant/`
- [X] T003 Make `src-tauri/Cargo.toml` a workspace and create the crate `src-tauri/assistant/` (`Cargo.toml`, `src/lib.rs`, name `dayplait-assistant`, licence MIT) with the dependencies and features in research.md R2, R10, R13, R15 and R16; make the app crate depend on it
- [X] T004 Create the crate `src-tauri/voice/` (`Cargo.toml`, `src/lib.rs`), put `whisper.cpp` with `ggml` at one fixed version under `src-tauri/voice/vendor/whisper.cpp/`, keeping only the parts named in research.md R19 with the licence file and a `VERSION` note, and compile them from `src-tauri/voice/build.rs` (research.md R19)
- [X] T005 Write the smallest interface to the engine (load a model, transcribe 16 kHz mono samples, read the text, free) in `src-tauri/voice/src/engine.rs`, with a test in `src-tauri/voice/tests/engine.rs` that runs the engine on `src-tauri/voice/tests/data/jfk.wav` with `for-tests-ggml-tiny.en.bin`, both copied from the engine's repository (this checks that it runs, not its accuracy)
- [X] T006 Extend `scripts/check-licences.py` and `scripts/third_party_notices.py` to cover the kept C and C++ sources and the speech model, then regenerate `THIRD-PARTY-NOTICES.md` and run both (constitution V; FR-009)
- [X] T007 Run `cargo test --workspace --locked` on macOS **and Windows** in `.github/workflows/test.yml`, give the browser jobs Rust and a Rust cache, and use `--workspace` in `.github/workflows/release.yml` (research.md R13)
- [X] T008 Add `src-tauri/voice/examples/measure.rs` (time to transcribe 30 seconds); build for Apple Silicon, Intel and Windows, find the oldest macOS the engine runs on, time `base.en` and `small.en` (downloaded by hand from the source in research.md R19, never committed) on the computers available, and record the results in `specs/002-ai-assistant/research.md` R19. **If the engine cannot be built for a supported system, stop and ask the maintainer**

**Checkpoint**: both crates build and are tested in CI on both systems; the voice engine is proven.

---

## Phase 2: Foundational

**Purpose**: settings, keys, safe networking, error messages and the page shell that every story
needs.

**⚠️ No story work starts before this phase is complete.**

### Tests

- [X] T009 [P] Write `src-tauri/assistant/tests/config.rs`: a missing file means not set up, a damaged file is reported and not replaced, writing is atomic, every limit in data-model.md for the settings, models, agreements and network settings including that an identifier or certificate file name of any other form (path parts, `..`, separators) makes the file damaged (FR-001, FR-008)
- [X] T010 [P] Write `src-tauri/assistant/tests/secrets.rs`: each way of keeping a key, the order of preference, a blocked secure store, a locked one that is waited for without moving the key, no per-user way on a Mac, a binding that does not match refuses the key, removal deletes it, and a marker key in no file, error or debug output (FR-007, FR-045, FR-046)
- [X] T011 [P] Write `src-tauri/assistant/tests/address.rs`: `https` required except to this computer, addresses that appear to hold a key are recognised, refused header names and values, no redirect is followed and no key is repeated to another host (FR-003, FR-047, research.md R3)

### Implementation

- [X] T012 [P] Define every error code with a plain `message` and `next` step in `src-tauri/assistant/src/errors.rs`, never holding a secret, a full address or provider text (contracts/commands.md; FR-043, FR-060)
- [X] T013 Implement `assistant.json` in `src-tauri/assistant/src/config.rs`: data-model.md `AssistantConfig.version`, `AssistantConfig.enabled`, `AssistantConfig.ollamaAddress` (stored with its default only; unused in stage 1), `AssistantConfig.models`, `AssistantConfig.selected`, `AssistantConfig.network`; `Model.id`, `Model.name`, `Model.provider` (stage 1 refuses `ollama`, FR-064), `Model.model`, `Model.address`, `Model.secretAddress`, `Model.server`, `Model.apiVersion`, `Model.credential`, `Model.headerNames`, `Model.storage`, `Model.envNames`, `Model.keyId`, `Model.contextTokens`, `Model.consent`; reject identifiers outside their stated form, since they name files; the file lives in the app settings folder and never travels with the data file (FR-008)
- [X] T014 Implement the stored shape and limits of agreements and network settings in `src-tauri/assistant/src/config.rs`: data-model.md `Consent.at`, `Consent.provider`, `Consent.destination`, `Consent.keyId`, `Consent.textVersion`, `NetworkSettings.proxy`, `NetworkSettings.proxyLogin`, `NetworkSettings.certificates`, `NetworkSettings.streaming`; certificate file names are accepted only in the stated form
- [X] T015 Implement the key store interface, the order of preference and the binding check in `src-tauri/assistant/src/secrets/mod.rs`: data-model.md `SecretBundle.credential`, `SecretBundle.headers`, `SecretBundle.address`, `SecretBundle.keyId`, `SecretBundle.provider`, `SecretBundle.server`; secret values have no debug or serialising form; a locked store reported as `store-locked` and the key never moved for it; no file fallback (FR-007, FR-045)
- [X] T016 [P] Implement the session and environment-variable ways in `src-tauri/assistant/src/secrets/session.rs` and `src-tauri/assistant/src/secrets/env.rs`, reading a variable at each request and naming it when unset or empty (FR-046)
- [X] T017 [P] Implement the system secure store with `keyring-core` and the macOS and Windows stores in `src-tauri/assistant/src/secrets/system.rs`, proving it by writing and reading back, with the service name taken from the app's identifier (research.md R10)
- [X] T018 [P] Implement Windows per-user encrypted files in `src-tauri/assistant/src/secrets/windows_user.rs` (app local data folder, never the data folder; file names built only from a checked `Model.id`, with a test that a hostile identifier is refused; not built on macOS) (research.md R10)
- [X] T019 [P] Implement address and header rules in `src-tauri/assistant/src/net/address.rs`: allowed addresses, this-computer test, secret-address detection, shown server name, extra header rules (FR-003, FR-047)
- [X] T020 Implement the shared connections in `src-tauri/assistant/src/net/mod.rs`: `rustls` with `ring` and the system's certificate verifier, no redirects, the library's own proxy discovery off, direct connection for addresses on this computer, timeouts from research.md R3, cancellation (FR-003, FR-051)
- [X] T021 [P] Write the scripted provider server used by tests in `src-tauri/assistant/tests/support/mock.rs`
- [X] T022 Create `src-tauri/src/assistant.rs` with the shared state and the commands `assistant_state` and `assistant_set_enabled` (off cancels any request and makes no connection), register it in `src-tauri/src/lib.rs`, and add the wrappers to `tauri-bridge.js` (FR-017)
- [X] T023 Create the test program `src-tauri/assistant/examples/harness.rs` (one JSON command per line, scripted model replies and failures) and forward assistant commands to it from `tests/browser/support/app.js` (research.md R13)
- [X] T024 Replace the mock in `Assistant.dc.html` with the shell of the real page and create `assistant-ui.mjs`: not set up, off and turn-off states, a "Beta" label, no local models offered, no microphone yet, and in a browser only "the assistant needs the desktop app"; keep `vite.config.js` and `tests/browser/smoke.spec.js` working (FR-017, FR-059, FR-064)

**Checkpoint**: settings and keys are tested; the page shows its empty and off states.

---

## Phase 3: User Story 1 - Add models and choose which one is used (Priority: P1) 🎯 MVP

**Goal**: add cloud models, agree, check them and switch between them.

**Independent Test**: add two cloud models, check both and switch between them; nothing is contacted
before agreeing.

### Tests for User Story 1

- [X] T025 [P] [US1] Write `src-tauri/assistant/tests/models.rs`: add, rename, edit, remove and select; the twenty-model limit; the key number renews when a key, header or variable name changes; agreement is dropped when provider, destination or key changes and for a session key after a restart; a gateway entry with headers only is accepted and one with neither headers nor key nor token is refused; changing only a model name keeps the agreement; testing and listing models send no workspace data; nothing is sent without it (FR-001, FR-004, FR-006, FR-011, FR-012, FR-046)
- [X] T026 [P] [US1] Write `src-tauri/assistant/tests/provider_anthropic.rs` with the cases in contracts/providers.md, streamed and not
- [X] T027 [P] [US1] Write `src-tauri/assistant/tests/provider_openai.rs` for OpenAI, compatible and gateway entries (key, token or headers only, extra headers) and Azure OpenAI (resource address, deployment, API version), with the cases in contracts/providers.md, including the weaker reply-format fallback
- [X] T028 [P] [US1] Write `src-tauri/assistant/tests/provider_gemini.rs` with the cases in contracts/providers.md; the key only in a header
- [X] T029 [P] [US1] Write `tests/browser/assistant-models.spec.js`: add each kind, agreement before anything is contacted, name and "Cloud" shown, switching in at most two actions, carry-over choice, removing a model (Story 1 scenarios 1, 3, 4, 7, 8, 10 and 12, and 5 for a model test; SC-002; 5 for a request and 9 need sending, in T066)

### Implementation for User Story 1

- [X] T030 [US1] Confirm the open **Verify** points for Claude, OpenAI, compatible, Azure OpenAI and Gemini against official documentation (research.md R5 to R7) and record the confirmed request, stream and error shapes in `specs/002-ai-assistant/research.md` and `specs/002-ai-assistant/contracts/providers.md`
- [X] T031 [US1] Define the provider interface, completion request, text pieces, stop reasons and the exact body sent (without headers) in `src-tauri/assistant/src/providers/mod.rs` (contracts/providers.md; FR-006)
- [X] T032 [P] [US1] Implement Claude in `src-tauri/assistant/src/providers/anthropic.rs`, without refusal fallbacks (research.md R5; FR-006)
- [X] T033 [P] [US1] Implement OpenAI, compatible and gateway entries, and Azure OpenAI in `src-tauri/assistant/src/providers/openai.rs` (research.md R6; FR-003)
- [X] T034 [P] [US1] Implement Gemini in `src-tauri/assistant/src/providers/gemini.rs` (research.md R7)
- [X] T035 [US1] Implement adding, editing, removing and selecting models, saving secrets and deleting them with the model, in `src-tauri/assistant/src/models.rs` (FR-001, FR-003, FR-004, FR-046)
- [X] T036 [US1] Implement what the agreement says, giving, withdrawing and checking it in `src-tauri/assistant/src/consent.rs`: the kinds of data (research.md R9, contracts/model-output.md "Sent"), who receives it, that note, board or document text in a request is covered, that stored note text, working notes and boards are not sent in these stages, the cost including a second attempt, that a company network or proxy may read it, and the first-time company-rules warning; no local alternative is mentioned in stage 1 (FR-011, FR-048)
- [X] T037 [US1] Start the in-memory conversation in `src-tauri/assistant/src/session.rs`: data-model.md `Session.modelId`, `Session.requests`; switching starts a new one unless carried over, with requests still waiting kept available; never written to the data file (FR-004, FR-029)
- [X] T038 [US1] Add the commands `model_add`, `model_update`, `model_remove`, `model_select`, `consent_describe`, `consent_give`, `consent_withdraw`, `model_list_remote`, `model_test` (direct connection for now; needs agreement; sends no workspace data) and `assistant_new_session` to `src-tauri/src/assistant.rs`, `src-tauri/assistant/examples/harness.rs` and `tauri-bridge.js` (contracts/commands.md; FR-011, FR-013)
- [X] T039 [US1] Build the model list, the add and edit forms for each provider, the agreement screen, the selector showing name and "Cloud", the test button and remove with confirmation in `Assistant.dc.html` and `assistant-ui.mjs`; a key field is passed once and cleared (FR-005, FR-007); every control is labelled and usable from the keyboard (FR-042)

**Checkpoint**: cloud models can be set up, agreed to, tested and switched without a proxy.

---

## Phase 4: User Story 9 - Set up for the first time, also on a company computer (Priority: P1)

**Goal**: the setup screen, the ways of keeping keys, proxies, certificates, no-streaming and a
specific message for every failure.

**Independent Test**: on a fresh test copy set up each cloud type, then reproduce each failure in
FR-056 and FR-058 with the test proxy and certificate and check its message.

### Tests for User Story 9

- [ ] T040 [P] [US9] Write the test proxy in `src-tauri/assistant/tests/support/proxy.rs`: login required, only Windows-style login offered, address refused, a block page, cut and held-back streams, and one that inspects secure connections
- [ ] T041 [P] [US9] Write test certificates in `src-tauri/assistant/tests/support/certs.rs`
- [ ] T042 [P] [US9] Write `src-tauri/assistant/tests/proxy_choice.rs`: every step of contracts/network.md "Choosing the proxy" with app, environment and computer settings passed in, `HTTP_PROXY` used where `HTTPS_PROXY` is unset, `NO_PROXY`, computer exclusions, script and automatic detection, logins never shown, the saved login deleted when it or the proxy address is cleared or changed, and no proxy for any address on this computer (FR-050, FR-051, FR-055)
- [ ] T043 [P] [US9] Write `src-tauri/assistant/tests/certificates.rs`: add, list and remove; unreadable and expired certificates refused; a hostile stored file name never reads or removes anything outside `certificates/`; a request through the inspecting proxy fails before and succeeds after adding the certificate; a check that no "accept invalid certificate" option appears anywhere in `src-tauri/` (FR-053, SC-014)
- [ ] T044 [P] [US9] Write `src-tauri/assistant/tests/diagnose.rs`: every row of contracts/network.md "Diagnosis" that applies to stage 1, the same names as FR-056, both causes named where they cannot be told apart, a locked store, the time limits of FR-056, and the proxy and its source stated (FR-056, FR-058, SC-012, SC-016)
- [ ] T045 [P] [US9] Write `src-tauri/assistant/tests/keys_never_leak.rs`: marker key, token, header value, secret address and proxy password absent from settings, certificates folder, secrets files, errors, sent records, test results, the data file, backups, JSON and Markdown exports, captured log output and panic messages (FR-045, FR-047, SC-008, SC-015)
- [ ] T046 [P] [US9] Write `tests/browser/assistant-setup.spec.js`: what each type needs, no error with no model, choosing how a key is kept, variable and session cases, address-with-key warning, gateway token and headers, proxy and certificate panels with the warning before adding and the unsupported-forwarder note with its suggestion, and messages for scripted failures (Story 9 scenarios 1 to 3 and 5 to 14; FR-057, FR-059, FR-060)
- [ ] T047 [US9] Add `src-tauri/assistant/examples/netlab.rs`, which runs the test proxy of `tests/support/proxy.rs` from the command line in each mode and writes its test certificate to a chosen folder, for the manual scenarios (quickstart.md prerequisites; SC-017)

### Implementation for User Story 9

- [ ] T048 [P] [US9] Read the computer's proxy, exclusions, script address and automatic detection on macOS and Windows in `src-tauri/assistant/src/net/system_proxy.rs` (research.md R15)
- [ ] T049 [US9] Choose the proxy for each destination and name its source (variable name included, with `HTTP_PROXY` as the fallback), with the app's login kept like a key and deleted when it or the proxy address is cleared or changed, in `src-tauri/assistant/src/net/proxy.rs`, and use it in `src-tauri/assistant/src/net/mod.rs` (data-model.md `NetworkSettings.proxy`, `NetworkSettings.proxyLogin`; FR-049, FR-050, FR-051, FR-055)
- [ ] T050 [US9] Add, check, copy, list and remove company certificates in `src-tauri/assistant/src/net/certs.rs` and merge them into the verifier in `src-tauri/assistant/src/net/mod.rs`; refuse expired ones, choosing the certificate reader and running the licence check (research.md R16); no way to turn checking off; copy and remove only file names the app built from the fingerprint (data-model.md `NetworkSettings.certificates`; FR-053)
- [ ] T051 [P] [US9] Write the proxy probe that reads the login demand, including Windows-style login, in `src-tauri/assistant/src/net/probe.rs` (FR-052, research.md R15)
- [ ] T052 [US9] Map each observed failure to its code and message in `src-tauri/assistant/src/net/diagnose.rs` (contracts/network.md; FR-056, FR-058, FR-060)
- [ ] T053 [US9] Turn streaming off for cloud requests when set, in `src-tauri/assistant/src/providers/anthropic.rs`, `openai.rs` and `gemini.rs` (data-model.md `NetworkSettings.streaming`; FR-054)
- [ ] T054 [US9] Implement what each model type needs, the ways of keeping keys this computer offers, and the ordered connection test in `src-tauri/assistant/src/setup.rs`; no local entries in stage 1; nothing contacted until the user acts (research.md R17, R18; FR-057, FR-058, FR-059)
- [ ] T055 [US9] Add the commands `setup_info`, `network_get`, `network_set`, `certificate_add` (file dialog opened by Rust) and `certificate_remove`, and the full `model_test` result, to `src-tauri/src/assistant.rs`, `src-tauri/assistant/examples/harness.rs` and `tauri-bridge.js` (contracts/commands.md)
- [ ] T056 [US9] Build the setup screen in `Assistant.dc.html` and `assistant-ui.mjs`: needs per type, Azure work-account note, the forwarder explanation, that such a proxy is unsupported without one and what to ask IT for, the choice of how keys are kept with the one in use shown, the notice that a new variable value is not noticed, session keys asked again after restart, and the address-with-key confirmation (FR-007, FR-046, FR-047, FR-052, FR-057); every control is labelled and usable from the keyboard (FR-042)
- [ ] T057 [US9] Build the network panel in `Assistant.dc.html` and `assistant-ui.mjs`: proxy and login (with the warning for an unencrypted proxy), certificates by subject and fingerprint with a warning and confirmation before adding, streaming off, and test results naming the proxy and its source (FR-050, FR-053, FR-054, FR-056); every control is labelled and usable from the keyboard (FR-042)

**Checkpoint**: stories 1 and 9 work on a plain network and through the test proxy.

---

## Phase 5: User Story 2 - Type an update and approve the changes (Priority: P1)

**Goal**: a typed update becomes proposed changes, with questions; only approval writes them.

**Independent Test**: with invented tasks, type updates and check proposals and questions; stored
data changes only after approval and only as shown.

### Tests for User Story 2

- [ ] T058 [P] [US2] Write the shared rule cases in `tests/fixtures/assistant/rules.json` from contracts/change-log.md "Apply" and hostile history cases from "Reading a log", and scripted replies (good, partly usable, unusable, cut off, hostile) under `tests/fixtures/assistant/replies/`
- [ ] T059 [P] [US2] Write `src-tauri/assistant/tests/context.rs`: what is selected, its order, ties, kept places, limits, cutting and what is left out first, nothing else included, and a request over 4,000 characters or too big for the model is refused without being cut (FR-012, FR-019, FR-043)
- [ ] T060 [P] [US2] Write `src-tauri/assistant/tests/hostile.rs`: changing note bodies, working notes, logs and boards leaves the request byte for byte the same; instructions in titles stay inside data and any disallowed change is rejected (FR-014, FR-015, SC-004)
- [ ] T061 [P] [US2] Write `src-tauri/assistant/tests/stream.rs`: finished changes appear from a reply split at awkward points, with quotes, braces and escapes inside text
- [ ] T062 [P] [US2] Write `src-tauri/assistant/tests/validate.rs`: every kind and limit in contracts/model-output.md, one retry, partly usable replies with `notUsed`, nothing usable, dependent changes dropped, questions for missing and ambiguous details, several possible matches, new and nearly matching names, the date rules of FR-021 including midnight and week boundaries, contradictions (FR-020 to FR-023)
- [ ] T063 [P] [US2] Write `src-tauri/assistant/tests/session.rs`: states in data-model.md, first state within one second, cancel keeps the text, a running request finishing with its model when the model changes, waiting proposals kept, sent records without headers or keys, nothing sent without a user action (FR-004, FR-012, FR-013, FR-028)
- [ ] T064 [P] [US2] Write `src-tauri/assistant/tests/apply.rs` running `rules.json`: every effect and side effect, task numbers never reused, text only added, all or nothing, outdated data (FR-019, FR-025 to FR-027)
- [ ] T065 [P] [US2] Write `tests/assistant-log.test.js` (run `rules.json` against `store.js`; user changes recorded only once `changeLog` exists, without old values, merged within ten minutes, at most 500; `WD.commit` writes once or changes nothing; a hostile or damaged `changeLog` from a loaded file or restored backup is never used) and add it to the `test` script in `package.json` (FR-027, FR-032, FR-067, SC-009)
- [ ] T066 [P] [US2] Write `tests/browser/assistant-requests.spec.js`: proposals, questions, edit and remove, the partly-usable notice, approve, discard, cancel, leaving the page, dependent changes dropped, links shown in full, edits checked, changed data, a failed save, "What was sent" (Story 2 scenarios 1 to 10; Story 1 scenarios 5, 6 and 9)

### Implementation for User Story 2

- [ ] T067 [US2] Define the reply schema and the request, change and question types in `src-tauri/assistant/src/schema.rs`: data-model.md `Request.id`, `Request.text`, `Request.state`, `Request.changes`, `Request.questions`, `Request.notUsed`, `Request.error`, `Request.sent`, `ProposedChange.id`, `ProposedChange.kind`, `ProposedChange.target`, `ProposedChange.fields`, `ProposedChange.old`, `ProposedChange.status`, `ProposedChange.editedByUser`, `Question.id`, `Question.changeId`, `Question.field`, `Question.text`, `Question.options`, `Question.required` (contracts/model-output.md)
- [ ] T068 [P] [US2] Write the fixed instructions and the selection of entries in `src-tauri/assistant/src/context.rs` (contracts/model-output.md "Sent", including the fixed list of common words, with the computer's date at sending; FR-012, FR-014, FR-018, FR-019)
- [ ] T069 [P] [US2] Implement the reading of finished changes from a partial reply in `src-tauri/assistant/src/stream.rs`
- [ ] T070 [US2] Implement checking, the single retry, partly usable replies, questions, ambiguity and name matching in `src-tauri/assistant/src/validate.rs` (contracts/model-output.md "Checking" and the date rules; FR-015, FR-020 to FR-023)
- [ ] T071 [US2] Implement sending, answering, editing, removing, discarding, cancelling and the sent records, dropping changes that depend on a removed one and never changing which entry a change applies to, in `src-tauri/assistant/src/session.rs`: data-model.md `SentRecord.at`, `SentRecord.modelName`, `SentRecord.destination`, `SentRecord.proxy`, `SentRecord.instructions`, `SentRecord.data`; text shown from a model is never treated as markup (FR-012, FR-013, FR-016, FR-022, FR-024, FR-028)
- [ ] T072 [US2] Implement apply as a pure function from current data and approved changes to new data and a record in `src-tauri/assistant/src/apply.rs`: data-model.md `ChangeRecord.id`, `ChangeRecord.at`, `ChangeRecord.by`, `ChangeRecord.model`, `ChangeRecord.items`, `ChangeItem.entity`, `ChangeItem.id`, `ChangeItem.parent`, `ChangeItem.op`, `ChangeItem.fields`, `ChangeItem.before`, `ChangeItem.after`; check against current data first (FR-019, FR-026, FR-027)
- [ ] T073 [US2] Add `WD.commit` (one conditional write; nothing kept on failure or conflict) and, once `changeLog` exists, the recording of the user's own changes with its retention, to `store.js`: data-model.md `ChangeRecord.by`, `ChangeRecord.undone` (null for user records), `ChangeItem.before` and `ChangeItem.after` (null for user records); loading, migrating, carry-over, restore and outside versions are not recorded (FR-027, FR-032)
- [ ] T074 [US2] Check the change history when data is loaded or restored in `store.js`, following contracts/change-log.md "Reading a log": leave failing records and items out of use and mark them as not undoable; never draw their values as markup (FR-067; constitution III)
- [ ] T075 [US2] Add `assistant_send`, `assistant_answer`, `assistant_edit`, `assistant_cancel`, `assistant_discard`, `assistant_sent`, `assistant_apply` and `assistant_applied`, with the event channel, to `src-tauri/src/assistant.rs`, `src-tauri/assistant/examples/harness.rs` and `tauri-bridge.js`; a request keeps running when the page is left (contracts/commands.md; FR-028)
- [ ] T076 [US2] Build the conversation in `Assistant.dc.html` and `assistant-ui.mjs`: message box, changes arriving as "Checking", questions, each change with old and new values and exact dates, edit and remove, proposed links in full, the notice of what could not be used above the changes, discard, cancel, new conversation, and "What was sent" (FR-018, FR-022 to FR-025); every control is labelled and usable from the keyboard (FR-042)
- [ ] T077 [US2] Implement approval in `assistant-ui.mjs`: flush and reread the data, make the one-time `before-assistant-…` backup (writing nothing if it fails), run `WD.noteEditorReady()` when a note is involved, apply, commit, retry if data changed, and report a failed save while keeping the proposals (contracts/commands.md "Apply and undo"; FR-025 to FR-027)

**Checkpoint**: an update can be typed, checked and approved; nothing is written without approval.

---

## Phase 6: User Story 3 - Undo what the assistant changed (Priority: P1)

**Goal**: undo an approved request in one step, now or later, without overwriting later work.

**Independent Test**: approve a request with several changes, undo it and compare the data.

### Tests for User Story 3

- [ ] T078 [P] [US3] Write `src-tauri/assistant/tests/undo.rs`: every row of contracts/change-log.md "Undo", side effects, carried plan items, task numbers not lowered, only once, partial undo reported, hostile history items refused, data exactly restored when untouched (FR-030, FR-031, FR-067, SC-006)
- [ ] T079 [P] [US3] Add to `tests/assistant-log.test.js`: deleting an entry by hand removes its stored values; the newest 50 assistant records are kept; delete-all clears the log and restore takes the backup's (data-model.md "ChangeLog")
- [ ] T080 [P] [US3] Write `tests/browser/assistant-undo.spec.js`: history with time and model, preview of what will be put back and removed, confirmation required, undo after reload, later edit kept and reported (Story 3 scenarios 1 to 3; FR-032)

### Implementation for User Story 3

- [ ] T081 [US3] Implement the preview and undo as pure functions in `src-tauri/assistant/src/undo.rs`: data-model.md `ChangeRecord.undone` checking each record again and changing only the entry and listed fields it names (FR-030, FR-031, FR-067)
- [ ] T082 [US3] Keep the newest 50 assistant records and clear stored values of entries the user deletes (delete-all clears the log, restore takes the backup's) in `store.js` (FR-030, FR-032)
- [ ] T083 [US3] Add `assistant_undo` to `src-tauri/src/assistant.rs`, `src-tauri/assistant/examples/harness.rs` and `tauri-bridge.js`
- [ ] T084 [US3] Build the history list and the undo preview with confirmation in `Assistant.dc.html` and `assistant-ui.mjs`, writing through the same commit steps as approval with nothing undone until confirmed, and records that failed the history check shown as "cannot be undone" (FR-030 to FR-032, FR-067; constitution I); every control is labelled and usable from the keyboard (FR-042)

**Checkpoint**: stories 1, 9, 2 and 3 form a complete, safe typed assistant.

---

## Phase 7: User Story 4 - Speak instead of typing (Priority: P1)

**Goal**: record up to two minutes, get editable text made on the computer, send it as a request.

**Independent Test**: speak a sample update, check the text, send it and compare the proposals with
those for the typed version.

### Tests for User Story 4

- [ ] T085 [P] [US4] Write `src-tauri/voice/tests/model.rs`: nothing downloaded without agreement, a redirect to another server of the host followed only over `https` and the file still checked, progress and cancel, damaged and wrong files refused and removed, not enough space, download through the test proxy with a certificate, adding a correct and a wrong file with no connection (FR-061, FR-062, FR-066)
- [ ] T086 [P] [US4] Write `src-tauri/voice/tests/capture.rs` with a fake microphone: conversion to 16 kHz mono, warning near two minutes, stop at two minutes with the text kept, cancel keeps nothing, no audio written to disk (FR-033, FR-063)
- [ ] T087 [P] [US4] Write `tests/browser/assistant-voice.spec.js` with a scripted voice: agreement showing size and source, progress, add a file, recording sign, stop and cancel by keyboard, warning, editable text, nothing sent before Send, refused or missing microphone (Story 4 scenarios 1 to 8)

### Implementation for User Story 4

- [ ] T088 [US4] Define the one speech model and implement download, check by SHA-256, adding by file, cancel and removal in `src-tauri/voice/src/model.rs`, using the assistant crate's connections: data-model.md `SpeechModel.file`, `SpeechModel.bytes`, `SpeechModel.source`, `SpeechModel.sha256`, `SpeechModel.state`; follow `https` redirects only for this download, apply its time limits (contracts/network.md) and send only the file request (research.md R3, R19; FR-009, FR-061, FR-062, FR-066)
- [ ] T089 [P] [US4] Read the microphone with `cpal`, convert, keep audio in memory only and enforce the two minute limit with its warning in `src-tauri/voice/src/capture.rs` (research.md R19; FR-033, FR-063)
- [ ] T090 [US4] Join capture and engine, dropping the audio after transcription and never blocking the interface and loading the model by the time recording stops, since a first load can be slow (research.md R19), in `src-tauri/voice/src/lib.rs` (FR-033)
- [ ] T091 [US4] Add `voice_info`, `voice_download`, `voice_add_file` (file dialog opened by Rust), `voice_download_cancel`, `voice_remove`, `voice_start`, `voice_stop` and `voice_cancel` in `src-tauri/src/voice.rs`, register them in `src-tauri/src/lib.rs`, add wrappers to `tauri-bridge.js` and scripted forms to `tests/browser/support/app.js`
- [ ] T092 [P] [US4] Add `src-tauri/Info.plist` saying why the microphone is used, check any entitlement a build without a developer identity needs, and give a clear message when Windows or macOS refuses the microphone (research.md R19; FR-033)
- [ ] T093 [US4] Build the microphone button, the agreement for the download with size, source and that the host may deliver it from other servers, adding a file, progress, the recording sign, stop and cancel, the two minute warning and the text placed in the message box in `Assistant.dc.html` and `assistant-ui.mjs`; typing works without a speech model (FR-061 to FR-063, FR-066); every control is labelled and usable from the keyboard (FR-042)

**Checkpoint**: every stage 1 story works.

---

## Phase 8: Polish and beta release

- [ ] T094 [P] Write `tests/browser/assistant-keyboard.spec.js`: every stage 1 task by keyboard only, labelled controls, smallest window, light and dark (FR-042, SC-010)
- [ ] T095 [P] Write `tests/browser/assistant-off.spec.js` and extend `tests/browser/policy.spec.js`: with no model or the assistant off nothing is connected to, no error appears, the data file gains nothing, the security policy is unchanged and all earlier tests pass (FR-017, FR-059, SC-009)
- [ ] T096 [P] Write the 50 invented updates with expected changes in `tests/fixtures/assistant/updates.json` and the texts and expected changes of 20 spoken samples in `tests/fixtures/assistant/spoken.json` (no audio), for the maintainer's approval (SC-003, SC-020)
- [ ] T097 Write `src-tauri/assistant/examples/evaluate.rs` (run updates against a chosen model and score them) and extend `src-tauri/voice/examples/measure.rs` to compare recordings kept outside the repository with the typed results (SC-003, SC-020, SC-021)
- [ ] T098 Add a `test-hooks` build feature to the app (`src-tauri/Cargo.toml`, `src-tauri/src/assistant.rs`, `src-tauri/src/voice.rs`), off by default: block secure storage and take scripted model replies from a file, only under a test identifier; add a check in `.github/workflows/release.yml` that release builds do not enable it (quickstart.md scenarios 26 and 29; constitution IV)
- [ ] T099 (manual) With the maintainer's own key (costs money), approve the sample set, run the 50 updates against at least one cloud model, adjust `src-tauri/assistant/src/context.rs` if below 90%, and record model and score in `specs/002-ai-assistant/research.md` R12 (SC-003)
- [ ] T100 (manual) Record the 20 spoken samples in a quiet room and, on an 8 GB laptop if one is available, measure both targets; use `base.en` if it meets SC-020 and SC-021, otherwise `small.en`; set it in `src-tauri/voice/src/model.rs` and record results in research.md R19. **If neither meets both, stop and ask the maintainer** (FR-033)
- [ ] T101 [P] Correct `README.md` with the wording in the specification's notes, add an Assistant section with pictures made from invented data to `docs/USAGE.md`, and update `SECURITY.md` and `CONTRIBUTING.md` (constitution II; C++ build tools, new tests)
- [ ] T102 [P] Rewrite the Assistant page's own notes in `Assistant.dc.html` to say what is sent, when and to whom
- [ ] T103 Make `.github/workflows/release.yml` publish a version containing `-` as a pre-release, so it is not offered as the latest release (research.md R20; FR-064)
- [ ] T104 Add `CHANGELOG.md` entry and `docs/releases/v0.6.0-beta.1.md`: it is a beta, that it needs macOS 10.15 or later, cloud models only, what is sent, company-computer limits, the computers and models used for the targets, everything not tried, any access prompts to expect later, how to open the unsigned installers on macOS and Windows, and where to find the published checksums (constitution, release gates) (FR-064, FR-065, SC-017, SC-021)
- [ ] T105 Set version `0.6.0-beta.1` in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and both lock files, and confirm both installers accept it
- [ ] T106 Run `python3 scripts/third_party_notices.py`, `python3 scripts/check-licences.py`, `npm test`, `npm run build`, `cargo test --workspace --locked --manifest-path src-tauri/Cargo.toml` and `npm run test:browser`
- [ ] T107 (manual) Run the stage 1 scenarios in `specs/002-ai-assistant/quickstart.md` in a macOS test copy (a `test-hooks` copy for 26 and 29), with VoiceOver; watch the network (SC-007 cloud part, SC-018); search for test keys (SC-008); time SC-001 and SC-005
- [ ] T108 (manual) Run the same scenarios on Windows 10 or 11 with Narrator
- [ ] T109 (manual) Run the company-computer scenarios 20 and 22 to 27 and 31 on macOS and Windows with `netlab` and a `test-hooks` test copy, and on a real managed laptop if one is available; otherwise say so in the release notes (SC-012, SC-014, SC-015, SC-017)
- [ ] T110 (manual) Install a newer test build over an older one with models, keys and the speech model set up, note any Keychain or microphone prompt, and confirm everything is kept (FR-065)
- [ ] T111 (manual) When the maintainer asks, open a pull request against `main` that states what changed, why and how it was checked, based on `docs/releases/v0.6.0-beta.1.md`; merge and tag only when asked

---

## Dependencies and Execution Order

### Phases

```text
Setup (T001–T008)
  └─► Foundational (T009–T024)
        └─► US1 models (T025–T039)
              ├─► US9 company computers (T040–T057)
              └─► US2 requests (T058–T077)
                    └─► US3 undo (T078–T084)
        US9 + US2 ─► US4 voice (T085–T093)
All stories ─► Polish and release (T094–T111)
```

- **US1** needs only the foundation.
- **US9** needs US1 (providers, models and the agreement).
- **US2** needs US1; it does not need US9.
- **US3** needs US2 (records to undo).
- **US4** needs US2 (the message box and requests) and US9 (proxy and certificates for the
  download). Its engine is already proven in Setup.
- The stories are all P1; this order follows what each depends on.
- In Setup, T001 and T002 come first. T006 needs the sources kept by T004, T007 needs both crates,
  and T008 needs T005. T096 can be written at any time.
- T099 should be done as soon as US2 works, because SC-003 blocks the release.

### Within each phase
- Tests first, failing, then code.
- `config.rs` (T013, T014) before anything that reads settings.
- `src-tauri/src/assistant.rs`, `harness.rs`, `tauri-bridge.js`, `Assistant.dc.html`,
  `assistant-ui.mjs` and `store.js` are shared by several tasks: tasks that touch the same one run
  one after another.

## Parallel Examples

```text
Foundation tests:  T009, T010, T011 together; then T016, T017, T018, T019 together after T015
US1:               tests T025–T029 together; adapters T032, T033, T034 together after T031
US9:               tests T040–T046 together; T048 and T051 together
US2:               tests T058–T066 together; T068 and T069 together after T067
US3:               tests T078–T080 together
US4:               tests T085–T087 together; T089 and T092 beside T088
Polish:            T094, T095, T096, T101, T102 together
```

US9 and US2 can be built side by side once US1 is done, if shared files are taken in turn.

## Implementation Strategy

### First proof
Setup, Foundational and US1: a cloud model can be added, agreed to and tested. Show it, then go on.

### First usable assistant (not releasable earlier)
US1, US2 and US3. The specification says the first stage is not safe to release without undo.

### Beta
Add US9 and US4, then Polish. The release gates in [plan.md](plan.md) must all pass: the
constitution committed, SC-003 with a cloud model, SC-012, SC-014, SC-015 and SC-017, SC-018,
SC-020 and SC-021.

### After the beta
Plan stage 2 (local models) as new tasks.

## Notes

- `checklists/assistant-safety.md` has unticked review items; `/speckit-implement` will ask before
  starting while any remain.
- SC-019 (everything kept from beta to stable) and SC-013 are due at the stable release, so no task
  here claims them; T110 rehearses the upgrade between two test builds.
- A task that finds a **Verify** point in research.md to be wrong updates the research and contract
  first, and tells the maintainer if it changes what the user sees.

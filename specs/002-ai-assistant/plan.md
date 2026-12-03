# Implementation Plan: AI Assistant, stage 1 (beta)

**Branch**: `002-ai-assistant` (not yet created) | **Date**: 2026-11-28 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/002-ai-assistant/spec.md`, and the maintainer's stack and
architecture instructions given with `/speckit-plan`. Updated on 2026-11-28 for two clarification
sessions, the corporate laptop requirements, the maintainer's release order and a clarification session
on voice.

## Summary

Two releases:

| Release | Contents |
|---|---|
| **Stage 1, beta** (planned here) | cloud models, typed **and spoken** requests, approval, undo, setup on company computers |
| **Stage 2, first stable** (planned after the beta) | adds models on the user's computer through Ollama |

Stage 1 replaces the mock Assistant page with a working one. All assistant logic is in a new Rust
crate called by thin Tauri commands. A model only proposes changes, as JSON checked against the
app's own rules; the app's existing save path writes them after approval, in one conditional write.
A change log in the data file makes undo possible. Claude, OpenAI, Gemini, Azure OpenAI and
OpenAI-compatible services, including company gateways, are cloud providers behind an agreement.
Speech is turned into text on the computer by the whisper.cpp engine, with one English speech model:
downloaded once after the user agrees, or added from a file they fetched themselves. A recording is
at most 2 minutes.

It must work on managed company computers: keys can be kept in four ways, cloud requests and the
download can go through a proxy and a network that inspects secure connections, a company
certificate can be added, and every failure during setup says what is wrong.

## Technical Context

**Language/Version**: Rust 2021 (1.88 or newer) on tokio for the assistant; JavaScript for the page,
as today.

**Primary Dependencies**: Tauri 2 (existing); `reqwest` 0.13.5 with `rustls` and `ring`;
`keyring-core` 1.1 with the Apple and Windows native stores; `windows-sys` (Windows) and
`system-configuration` (macOS) for per-user encryption and system proxy settings; `tokio`,
`tokio-util`, `futures-util`, `url`, `serde`, `serde_json`, `uuid`. Tests only: `rcgen`, `tokio-rustls`. Voice: `whisper.cpp` with `ggml` (C and C++, kept in the repository at a
fixed version, reached through our own small interface), `cpal` for the microphone, `sha2` for the
download check. No Python or Node sidecar. [research.md](research.md) R2, R10, R15, R16, R19.

**Storage**: `dayplait-data.json` (adds `changeLog`); `assistant.json` and added certificates in the
app settings folder; keys in the system secure store, in Windows per-user encrypted files, in an
environment variable the user names, or in memory; the speech model in the app's local data folder.
Audio is held in memory only.

**Testing**: `cargo test` on macOS and Windows (mock providers, a test proxy, test certificates, a
replaceable key store), `npm test`, Playwright with the real rules behind a scripted model, manual
checks with real services.

**Target Platform**: macOS 10.15 or later (Apple Silicon and Intel) and 64-bit Windows desktop app. The browser
preview shows that the assistant needs the desktop app.

**Project Type**: desktop app.

**Performance Goals**: progress shown within 1 s (FR-028); cancel takes effect within 1 s; apply and
undo under 200 ms and change logging under 5 ms per save with 2,000 entries; no blocking of the
interface. Time to the first proposal depends on the model and computer: measured, not promised. The
text of 30 seconds of speech within 10 seconds of stopping on an 8 GB laptop (SC-021).

**Constraints**: audio never leaves the computer; no connection when off or with no model, except a
speech model download the user agrees to; certificate checking always on; unchanged Content Security
Policy; data unchanged for people who never use the assistant. For stage 2: nothing leaves the
computer with a local model, and requests stay short enough for small local models (about 3B to 8B).

**Scale/Scope**: up to 20 models; recordings up to 2 minutes; workspaces of a few thousand entries; 30 changes per request.

No item is left as NEEDS CLARIFICATION. Facts still to confirm against real services or systems are
marked **Verify** in research.md and become tasks.

## Constitution Check

Checked against version 2.0.0, including the Principle II wording for cloud models, company networks
and the speech model download. The maintainer approved that amendment on 2026-11-28.

| Principle | Gate | How the design meets it | Before / after design |
|---|---|---|---|
| I. User data is never lost | No loss, backups, tests | Approval before any write; one conditional write, all or nothing; backup before the first assistant change; undo never overwrites later work and asks before removing; older versions keep the new field; tests for apply, undo and commit | Pass / Pass |
| II. Local and private | Local by default; cloud only on the stated conditions; nothing loaded from elsewhere | No connection before a model is added; agreement before any contact, asked again when provider, address or key changes; only on a user action; a selection, never the file; to the chosen address with no redirects and no project server, through a proxy only if set; TLS with certificate checking always on; "What was sent" without keys; local calls loopback and never proxied; Ollama's server-run models not offered; no automatic model change; stored keys only in protected storage, otherwise an environment variable or memory; nothing readable written; speech on the computer, audio never sent; the speech model is the only download, after agreement and checked; documents updated in this release | Pass / Pass |
| III. Imported content is untrusted | Validate, escape, policy | Model replies parsed to fixed types, limited kinds and sent identifiers only; shown as text; entries travel as data; headers, addresses and certificate files validated; policy not loosened | Pass / Pass |
| IV. Verified before shipped | Tests, running app, honesty | Automated layers on both systems, quickstart scenarios in a test copy, release gates below; anything not tried on a real system is stated in release notes | Pass / Pass |
| V. Free to use and share | Licences, notices | Rust crates resolve to allowed licences for all release targets (re-checked when added); `whisper.cpp`, `ggml` and the speech model are MIT; the unlicensed `whisper-rs` wrapper is not used; the notices script is extended to cover the kept C++ code and the speech model | Pass / Pass |
| VI. Small and usable | Justified dependencies, keyboard, window sizes | Each dependency below; keyboard and smallest window in quickstart; plain messages | Pass / Pass |

**New dependencies**

| Dependency | Why |
|---|---|
| `reqwest` (now direct) | talk to providers and proxies; already compiled into the dependency tree |
| `rustls`, `ring`, platform verifier | TLS 1.3 on both systems with the system's certificates plus an added one |
| `keyring-core` and two native stores | keys in the system's secure store |
| `windows-sys` (Windows), `system-configuration` (macOS) | per-user encryption on Windows; reading the computer's proxy settings and naming their source |
| `tokio`, `tokio-util`, `futures-util`, `url`, `uuid` | cancellation, streams, address checks, identifiers; mostly present already |
| `whisper.cpp`, `ggml` | turn speech into text on the computer |
| `cpal` | read the microphone in Rust, so audio never enters the page |
| `sha2` | check the speech model, downloaded or added by hand |
| a certificate reader, chosen when certificates are built | show a certificate's subject and refuse expired ones; must pass the licence check |
| `security-framework` (macOS) | tell a locked keychain from a blocked one |
| `rcgen`, `tokio-rustls` (tests only) | certificates and secure servers that misbehave on demand; the scripted services themselves are our own small test code |

## Release gates

**Beta** (version `0.6.0-beta.1`, published as a pre-release, FR-064):
- the constitution amendment is approved and committed;
- at least one cloud model scores 90% or better on the 50-update set, named with the service used
  (SC-003);
- SC-012, SC-014 and SC-015 pass under simulated company conditions on macOS and on Windows
  (SC-017); a real managed laptop is tried if available, otherwise the release notes say it was not;
- speech works without internet and sends nothing (SC-018);
- with the one speech model offered, at least 16 of 20 spoken samples give the same proposed changes
  as typing them, uncorrected (SC-020);
- on an 8 GB laptop, 30 seconds of speech become text within 10 seconds (SC-021). If no such laptop
  can be tried, the release notes say so; if one is tried and is slower, there is no beta;
- the app and release notes say it is a beta.

**Stable** (after stage 2): also at least one local model at 90% or better, SC-013 under simulated
conditions, and everything kept when moving from the beta (SC-019).

## Project Structure

### Documentation (this feature)

```text
specs/002-ai-assistant/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── commands.md        # page ↔ Rust, error codes
│   ├── model-output.md    # what is sent, what may come back
│   ├── providers.md       # the provider trait
│   ├── network.md         # proxies, certificates, diagnosing failures
│   └── change-log.md      # apply and undo
├── checklists/requirements.md
└── tasks.md               # made by /speckit-tasks
```

### Source Code (repository root)

```text
src-tauri/
├── Cargo.toml                  # becomes a workspace
├── assistant/                  # new crate, no Tauri dependency
│   ├── Cargo.toml
│   ├── src/
│   │   ├── lib.rs
│   │   ├── config.rs           # assistant.json: settings, models, agreements, network settings
│   │   ├── models.rs           # add, edit, remove, select
│   │   ├── consent.rs          # what the agreement says; giving, withdrawing, checking
│   │   ├── errors.rs           # codes, messages and next steps
│   │   ├── secrets/            # mod, system, windows_user (per-user encryption), env, session
│   │   ├── net/                # mod (clients), address, b64, proxy, system_proxy, probe, certs, diagnose
│   │   ├── providers/          # mod, sse, anthropic, openai (+ compatible, azure), gemini; ollama in stage 2
│   │   ├── service.rs          # what the page asks, shared by the app and the test program
│   │   ├── setup.rs            # what each type needs, connection test
│   │   ├── context.rs          # what is selected and sent
│   │   ├── schema.rs           # reply schema and types
│   │   ├── stream.rs           # finished items from a partial reply
│   │   ├── validate.rs         # rules, questions, retry, partial replies
│   │   ├── session.rs          # requests, cancel, sent records
│   │   ├── apply.rs            # approved changes → new data and record
│   │   └── undo.rs
│   ├── examples/               # harness.rs (browser tests), netlab.rs (test proxy by hand),
│   │                           # evaluate.rs (scores models); none shipped
│   └── tests/                  # includes support/proxy.rs and support/certs.rs
├── voice/                      # new crate, no Tauri dependency
│   ├── build.rs                # compiles the kept engine
│   ├── vendor/whisper.cpp/     # engine and ggml at a fixed version, with their licences
│   ├── src/                    # engine interface, capture, speech model download and check
│   └── tests/
├── src/
│   ├── lib.rs                  # existing; registers the new commands
│   ├── assistant.rs            # thin commands, channel
│   └── voice.rs                # thin commands
├── Info.plist                  # why the microphone is asked for (macOS)
Assistant.dc.html               # replaces the mock: setup, models, network, voice, requests, history
assistant-ui.mjs                # page logic: calls, apply flow, keyboard
store.js                        # WD.commit, change logging
tauri-bridge.js                 # command wrappers
tests/
├── assistant-log.test.js
├── fixtures/assistant/         # rules.json, updates.json, replies
└── browser/assistant*.spec.js  # with support/app.js forwarding to the harness
.github/workflows/              # cargo test --workspace on macOS and Windows; Rust cache; pre-releases
scripts/                        # licence check and notices also cover the kept engine and speech model
README.md, docs/USAGE.md, CHANGELOG.md, SECURITY.md, THIRD-PARTY-NOTICES.md
```

**Structure Decision**: keep the app's layout and add two Rust crates. The assistant crate holds
rules, key handling and networking, testable without the desktop shell and run by the browser tests.
The voice crate is separate so that only it needs the C++ engine.

## Design in brief

```text
Assistant page ──commands, channel──► assistant.rs ──► assistant crate
     │   data + request                                   │  context → provider → check
     │                                                    │              │
     │                                    secrets ────────┤        net: proxy, certificates
     │                                                    │              │
     │◄──────────── proposals, setup messages ────────────┘      local model │ chosen address
     │ approve
     ├─ assistant_apply(data) → new data + record     (nothing written yet)
     └─ WD.commit(new data) ──► write_data (existing) → file, daily backup
```

Order of building stage 1, each testable on its own:
1. **Prove the voice engine builds** and runs on macOS (both processors) and Windows in CI, and
   **measure the speed** of both candidate models (SC-021). The speech model is **chosen** once
   accuracy against typed results can be measured (SC-020, needing steps 6 and 9): the smaller one
   unless it fails either target. If neither meets both, stop and ask the maintainer. This is the
   least certain part.
2. Crate, configuration, the four ways of keeping keys (stories 1 and 9).
3. Network: addresses, proxy choice, certificates, diagnosis, with the test proxy (story 9).
4. Cloud providers: Claude and OpenAI first, then compatible, Azure and Gemini (story 1).
5. Setup screen, agreement screen, connection test (stories 9 and 1).
6. Context, schema, parser, validation, questions, partial replies (story 2).
7. Apply, change log, `WD.commit`, page (stories 2 and 3).
8. Undo and history (story 3).
9. Voice: speech model download and adding by file, microphone with the 2 minute limit,
   transcription, page (story 4).
10. Documents, licence notices, measurements, beta release.

Measure cloud models as soon as step 6 works: SC-003 gates the beta.

**Stage 2** (planned after the beta): the Ollama provider, local setup and diagnosis, the local
scenarios, measurement of local models, the stable release. The provider interface, "this computer"
network rules and the settings format are built in stage 1 so that it only adds to them.

## Where each requirement is met

| Requirements | Design |
|---|---|
| FR-001, FR-004, FR-005, FR-008 (FR-002 in stage 2) | data-model.md (AssistantConfig, Model, Session); contracts/commands.md "Settings and models" |
| FR-003, FR-006, FR-009 | contracts/providers.md; research.md R4 to R7 |
| FR-007, FR-045, FR-046, FR-047 | data-model.md "SecretBundle", "Model"; research.md R10 |
| FR-010 to FR-014 | research.md R3, R4, R9; contracts/model-output.md "Sent" |
| FR-011, FR-012, FR-048 | data-model.md "Consent", "SentRecord"; contracts/commands.md `consent_describe` |
| FR-015, FR-016 | contracts/model-output.md "Answer" and "Checking" |
| FR-017, FR-059 | AssistantConfig.enabled; quickstart.md scenarios 1 and 18 |
| FR-018, FR-021, FR-022 | contracts/model-output.md; research.md R8; Request and Question in data-model.md |
| FR-019, FR-020, FR-026 | contracts/model-output.md kinds; contracts/change-log.md "Apply" |
| FR-023, FR-024, FR-025, FR-027 | contracts/model-output.md "Checking"; ProposedChange; contracts/commands.md "Apply and undo" |
| FR-028, FR-029 | contracts/commands.md "Requests"; Session in data-model.md |
| FR-030, FR-031, FR-032, FR-067 | contracts/change-log.md "Reading a log" and "Undo"; research.md R11 |
| FR-042, FR-043 | quickstart.md scenario 19; error codes in contracts/commands.md |
| FR-049 to FR-055 | contracts/network.md; research.md R15, R16; NetworkSettings in data-model.md |
| FR-056, FR-058, FR-060 | contracts/network.md "Diagnosis"; research.md R17 |
| FR-057 | research.md R18; `setup_info` in contracts/commands.md |
| FR-033, FR-061 to FR-063, FR-066 | research.md R19; contracts/commands.md "Voice"; SpeechModel in data-model.md |
| FR-064, FR-065 | research.md R20; quickstart.md release checks |
| FR-044, SC-001 to SC-010, SC-012 to SC-021 | this plan, "Release gates"; quickstart.md |

## Later stages
Stages 3 to 6 are not planned. The seams that keep them possible, and the constitution change
stage 4 may need, are listed in research.md R14. Stage 2 is described in R4 and is planned in
detail after the beta.

## Open points

| Point | Handling |
|---|---|
| Which of the two candidate speech models ships | the measurement in step 1 decides (FR-033) |
| Whether a later stage that sends note text asks for agreement again | decide when that stage is specified |
| How long a local model may take (stage 2) | measure, then decide |

## Risks

| Risk | Handling |
|---|---|
| Neither speech model meets both accuracy (SC-020) and speed (SC-021) on an 8 GB laptop | measure first; the beta waits until the maintainer changes a target or the model |
| The 20 spoken samples contain a person's voice | recordings stay on the maintainer's computer and are never committed; the repository holds only their texts and expected changes |
| The engine may not build, or run well, on all supported systems | step 1; on macOS the app's minimum was raised to 10.15 with the maintainer's agreement; Windows is proven in CI |
| Our own engine interface is unsafe code and must follow engine updates | keep it very small, fixed engine version, tests with a recorded file |
| The kept engine adds build time and size to both installers | measure in step 1 |
| macOS microphone permission in an app without a developer identity | try early in a test build |
| Cloud model quality blocks the beta (SC-003) | measure early; adjust instructions or the selection sent |
| Provider formats differ from research, above all Gemini and Azure | confirm first in each adapter task; recorded replies in tests |
| Many company networks set the proxy by an automatic script, which stage 1 does not run | clear message and manual proxy entry (FR-055) |
| Causes of failure cannot always be told apart | a small probe of the proxy; messages name both causes |
| Real company proxies and security software behave differently from test ones | simulated tests, a real laptop if available, release notes say what was not tried |
| macOS may ask for Keychain access after every update of this unsigned app, including beta to stable | test with two builds; say so in release notes (FR-065) |
| A Mac app started from the desktop does not see variables set in a terminal | the message says so; document how to set them |
| A proxy login entered for an unencrypted proxy can be read on that network | the setup screen says so |
| The same rules in JavaScript and Rust drift apart | one shared table run by both |
| The page has a key while it is typed | passed once, cleared; stated in the security notes |

## Complexity Tracking

No constitution violation needs justifying.

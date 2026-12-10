---
description: "Task list for Agent Access"
---

# Tasks: Agent Access

**Input**: Design documents from `/specs/005-agent-access/` (plan.md, spec.md, research.md, data-model.md, contracts/abilities.md, contracts/diagram-description.md, contracts/io-protocol.md, quickstart.md)

**Tests**: Required. Constitution IV: a change to saving, migration or import comes with a test, every visible change is tried in a running app (narrow, dark), and the desktop try-outs use a throwaway data folder. Write each story's tests first and see them fail.

**Format**: `[ID] [P?] [Story] Description` (`[P]` = different files and no unfinished dependency)

**Data fields**: constrained fields are cited as `data-model.md` and `Entity.field`; the constraint itself lives only in `data-model.md`.

**Release note**: Stories US1 to US4 (Phases 3 to 6) are the minimum for `0.6.0-beta.2`. US1 can be tried before US4's Settings screen exists by writing `agent-access.json` by hand in a throwaway folder, but it must not ship without US4.

## Phase 1: Setup

**Purpose**: Test files, build scripts and the one spike that decides the design of the host.

- [X] T001 Add a Windows job to `.github/workflows/test.yml` (runs on `windows-latest`: `npm ci`, `npm test`, `cargo test --locked --manifest-path src-tauri/Cargo.toml`, and the `tests/agent-io.test.js` spawn test) beside the existing macOS job; Principle IV and the platforms rule need both systems
- [ ] T002 Spike: add a minimal `--io` mode to `src-tauri/src/main.rs` and `src-tauri/src/io.rs` that answers `{"cmd":"ping"}` with `{"ok":"pong"}` as one JSON line and exits when input closes, plus `tests/agent-io.test.js` that builds the app (`cargo build --manifest-path src-tauri/Cargo.toml`), spawns it with Node `child_process.spawn` and pipes, always with `--data-dir` set to a freshly made temp folder (never the real data folder; constitution IV), and checks the reply. It must pass on macOS and **on Windows with the release GUI-subsystem build** (research R2)
- [ ] T003 Record the spike result in `specs/005-agent-access/research.md` under R2. Also open or link the GitHub issue that agrees the approach (constitution, Development Workflow). If the Windows pipe check fails, switch the plan to the fallback (a second console binary shipped as a bundle resource) and update `plan.md` and `contracts/io-protocol.md` before any other work continues
- [X] T004 [P] Create empty test files `tests/diagram.test.js`, `tests/agent-guard.test.js`, `tests/agent-abilities.test.js`, `tests/mcp.test.js`, `tests/agent-coverage.test.js` with the `page()`, `data()`, `task()` helpers from `tests/helpers.js`, and add them to the `test` script in `package.json`
- [X] T005 [P] Add `diagram.js` to the copy list in `vite.config.js` so it ships beside `store.js`, and add `build:agent` (empty for now) to the scripts in `package.json`
- [X] T006 [P] Create `tests/fixtures/diagrams/` and `tests/browser/agent-diagram.spec.js`, `tests/browser/agent-settings.spec.js` as empty specs using `tests/browser/support/`

---

## Phase 2: Foundational (blocks every story)

**Purpose**: The Rust side, the host, the safety rules and the data fields every story relies on.

### Rust: files, lock, stamp, `--io`

- [X] T007 In `src-tauri/src/lib.rs` make `default_dir`, `config_path`, `read_config`, `resolve_dir` and `active_dir` work from plain folder paths instead of `AppHandle` (the app passes the folders Tauri gives it; `--io` computes the same folders from `HOME` or `APPDATA` and the identifier `io.github.vinesh-21.dayplait`), make `read_data_in`, `write_data_in`, `list_backups_in`, `backup_path`, `safe_name`, `save_file` and the image functions `pub`, and add `cargo test` cases for the macOS and Windows folder rules and for a missing chosen folder staying an error
- [X] T008 In `src-tauri/src/lib.rs` make `write_data_in` take `dayplait-data.lock` (created with `create_new`, holds process id and time, stale after 10 seconds, removed on completion) around the read-compare-rename, retry a rename for up to 2 seconds when the file is open (Windows), and add `cargo test` cases: two writers racing, a stale lock, a held lock gives a plain error, the compare step still refuses an unseen version
- [X] T009 In `src-tauri/src/lib.rs` add the `data_stamp` command (modified time and size from metadata, no read) and register it in `generate_handler!`; `cargo test` a changed and an unchanged file
- [X] T010 In `src-tauri/src/lib.rs` add `agent_settings_read`, `agent_settings_write` (app only; accepts only a JSON object within the size limit in data-model.md `agent-access.json`; cite data-model.md `agent-access.json.enabled`, `agent-access.json.level`, `agent-access.json.pages`, `agent-access.json.keySalt`, `agent-access.json.keyHash`), `agent_activity_append`, `agent_activity_list` (keeps the last 1,000 lines of `agent-activity.jsonl`; cite data-model.md `agent-activity.jsonl`) and `agent_paths`; write through `atomic_write`; `cargo test` trimming, invalid input and the missing-file case
- [X] T011 Replace the spike in `src-tauri/src/io.rs` with the full `--io` loop from `contracts/io-protocol.md`: one JSON line in, one out, serves `read_data`, `write_data`, `save_backup`, `list_backups`, `read_backup`, `read_image`, `save_image`, `save_text` (only `Exports/`), `storage_info`, `agent_settings_read`, `agent_activity_append`, `agent_activity_list`, `--data-dir` override, nothing but protocol on standard output, and a refusal for `agent_settings_write` and `agent_paths`; `cargo test` each request and the refusals
- [X] T012 Add the new commands to `tauri-bridge.js` (`dataStamp`, `agentSettings`, `saveAgentSettings`, `agentActivity`, `agentPaths`) next to the existing bridge calls
### Store and canvas: data fields

- [X] T013 In `store.js` `migrate()` default `trash` to `[]` and clean each entry; cite data-model.md `Recently deleted item.kind` (task, plan, doubt or board, else dropped), `Recently deleted item.deletedAt` (ISO string, else the entry is dropped), `Recently deleted item.by` (always `agent`), `Recently deleted item.refs`; default `board.origin` to `''` and accept only `''` or `agent`, cite data-model.md `Board.origin`; add cases to `tests/data.test.js` proving an older file (no `trash`, no `origin`) opens unchanged and round-trips
- [X] T014 In `store.js` add `trashItem(d, kind, item, refs)`, `restoreItem(d, id)` (re-links `refs`, gives a clashing board id a new one, adds " (restored)" to a clashing name and returns that message) and `purgeTrash(d, now)` (drops entries older than 30 days (cite data-model.md `trash`); make `images.names(d)` in `store.js` also scan boards held in `trash`, so a trashed board's pictures stay in JSON exports and backups, with a test; run at load and once a day with the existing 60 second timer); export them on `WD`; unit tests in `tests/agent-guard.test.js` for each, including task numbers never being reused
- [X] T015 In `store.js` add `agentCollection(d)` that finds or creates the collection whose id is the fixed value in data-model.md `Collection.id`, `agent-diagrams`, named "Agent diagrams" (keeps its id when renamed, recreated with the same id if deleted); unit test it
- [X] T016 In `canvas-editor.js` keep element field `dk` through `cleanEl` (else dropped; cite data-model.md `Canvas element.dk` for its length and characters), make copy, paste and duplicate give pasted copies a new `dk`, and export what the host needs in `_t`; tests in `tests/canvas.test.js`
### The host

- [X] T017 [P] Create `agent/registry.js`: `register({ name, page, access, description, input, handler })`, `list(settings)` (hides abilities whose page is off or that need write at read-only level), JSON-Schema-style input checking with plain error messages, and a fixed list of human-only actions from `contracts/abilities.md`; unit tests in `tests/agent-abilities.test.js`
- [X] T018 [P] Create `agent/host.js`: starts `Dayplait --io` (path from `DAYPLAIT_APP`, folder from `DAYPLAIT_DATA_DIR`; every test and try-out sets it to a throwaway folder and the tests fail if it is missing), a JSON-line client with request ids and timeouts, an `invoke(cmd, args)` that matches the app's bridge, and a `vm` sandbox that loads `store.js`, `canvas-editor.js` and `diagram.js` as `tests/helpers.js` `page()` does, then `tauri-bridge.js` (imports stripped, as `page()` does) so `desktopB()` works, then `WD.load()`. Create `diagram.js` now as an empty classic script (`window.WDDiagram = {}`) so the sandbox loads before User Story 1 fills it in. If `storage_info` says the folder is not chosen yet, refuse with "Open Dayplait once and choose a data folder" and never reach the store's setup dialog. Every ability starts with `reloadFromStorage()` so a long session never reads stale data; map a damaged file or missing folder to the app's own message and write nothing
- [X] T019 [P] Create `agent/guard.js` part 1, the gate: read `agent-access.json` through `--io` on every request, refuse when access is off or the file is unreadable, check `DAYPLAIT_KEY` by SHA-256 of salt plus key with `crypto.timingSafeEqual`, check level and page switch, and return the plain refusal and fix text from `contracts/abilities.md` (FR-007); cite data-model.md `agent-access.json.level` and `agent-access.json.pages`; tests in `tests/agent-guard.test.js` for off, wrong key, old key after a new one, read-only, page off
- [X] T020 In `agent/guard.js` part 2, the write path `withWrite(ability, fn)`: load, apply `fn` to the in-memory data, validate with `migrate`, save with the app's compare-and-swap; on a conflict reload and re-apply, up to 3 tries; one file write per call so a change is whole or absent (FR-013); before the first write when the last line in `agent-activity.jsonl` is more than 30 minutes old, write `Backups/agent-<YYYY-MM-DD-HHMMSS>.json` and keep the newest 30 (cite data-model.md `Restore point` for the name, the 30-minute burst and the 30 kept); append an activity line (`at`, `ability`, `page`, `summary`, `ids`, `level`, `burst`) with no key and no body text; injectable clock; tests with the stand-in backend in `tests/helpers.js` extended to count writes and force conflicts
- [X] T021 Create `agent/mcp.js`: newline-delimited JSON-RPC 2.0 on standard input and output with `initialize` (version negotiation from research R3), `notifications/initialized`, `ping`, `tools/list`, `tools/call` (result `content` text holding `{ data, notice }`, `isError` for refusals), `resources/list`, `resources/read`, and clean errors; nothing else on standard output; scripted session in `tests/mcp.test.js`
- [X] T022 Create `agent/cli.js` and the entry `agent/dayplait-agent.js`: `dayplait-agent <ability> '<json>'`, `--list`, `--help <ability>`, JSON on standard output, exit code 0 for success and 2 for a refusal; `DAYPLAIT_KEY` and `DAYPLAIT_APP` read from the environment; tests in `tests/mcp.test.js`
- [X] T023 Create `agent/abilities/system.js` with `list_abilities` and `get_status` (date, level, pages on, folder state, last agent change)
- [X] T024 Create `scripts/build-agent.mjs` using the existing Vite/Rollup to bundle `agent/dayplait-agent.js` and the sources it loads (`store.js`, `canvas-editor.js`, `diagram.js`, `note-editor/tree.mjs`, `note-editor/markdown.mjs` with `marked`) into `dist-agent/dayplait-agent.mjs`; wire `build:agent` into `beforeBuildCommand` and list the file under `bundle.resources` in `src-tauri/tauri.conf.json` as `agent/dayplait-agent.mjs`; test that the bundle answers `--list` with no `node_modules` present (research R11)
- [X] T025 Add a test in `tests/agent-guard.test.js` that fails if any file under `agent/` imports or calls `net`, `http`, `https`, `dgram`, `dns`, `tls` or `fetch`, and a check that the `scripts/check-licences.py` result is unchanged (Principle II and V)

**Checkpoint**: An assistant can start the host, present a key, and run `list_abilities` and `get_status` against a throwaway folder; nothing can be written yet except through the guarded write path.

---

## Phase 3: User Story 1 - Describe a flow or architecture and get a diagram (Priority: P1) 🎯 MVP

**Goal**: An agent sends parts, connections and groups and gets a readable board with attached arrows.

**Independent Test**: Draw the ten-step flow with one decision from `contracts/diagram-description.md`; open the board; check every part and connection, no overlap, labels inside shapes, a dashed container, the agent mark, and that dragging a shape keeps its arrows (quickstart section 2).

### Tests for User Story 1 (write first, they must fail)

- [ ] T026 [P] [US1] Create 20 sample descriptions in `tests/fixtures/diagrams/*.json`: a ten-step flow with a decision, a retry loop, a three-group architecture, a single part, a part linked to itself, labels of 200 characters, other scripts and emoji, markup-looking text, a wide fan-out, a 300-part chain
- [ ] T027 [P] [US1] Tests in `tests/diagram.test.js` for `validate`: each fault in `contracts/diagram-description.md` gives `{ path, problem, hint }`, nothing is built on a fault, limits of 300 parts, 600 connections, 20 groups
- [ ] T028 [P] [US1] Tests in `tests/diagram.test.js` that run `layout` and `build` over every fixture and assert: no two parts overlap, every label fits its shape by the renderer's own `wrapText`, neighbouring parts keep at least 24 px between them (FR-019), ranks run in the chosen direction, every connection is bound to two existing ids, groups hold exactly their parts, the same input gives the same output, 300 parts lay out in under 2 seconds (SC-001, SC-002)
### Implementation for User Story 1

- [ ] T029 [US1] Fill in `diagram.js` (the empty classic script from the host task, exposing `window.WDDiagram`) with `validate(description)` following `contracts/diagram-description.md`: keys, labels, kinds, group membership, limits, "did you mean" hints
- [ ] T030 [US1] In `diagram.js` add `layout(description, measure)`: acyclic graph by reversing back-links, ranks by longest path, short pieces for long links, four barycentre sweeps, even placement, direction right or down, sizes from the renderer's `wrapText` plus the margin from research R7
- [ ] T031 [US1] In `diagram.js` add group handling to `layout`: one level, lay out each group's parts as a block, treat it as one part in the outer layout, return a container rectangle behind it and a label above it
- [ ] T032 [US1] In `diagram.js` add `build(description, layoutResult, theme)`: `rect`, `diamond`, `ellipse`, `sticky` and `code` elements by kind, `dk` from the part key (cite data-model.md `Canvas element.dk`), arrows with `b0` and `b1` bound to the sides that face each other, the label as arrow text, `bow` or `pts` for back-links, colours, fonts and the hand-drawn style from the app's own palette and settings (FR-029), then `cleanBoard` and `settle`; the board gets `origin: 'agent'` (cite data-model.md `Board.origin`) and `collection: 'agent-diagrams'`
- [ ] T033 [P] [US1] In `diagram.js` add `check(board)`: overlapping parts, a label too tall for its shape, a connection crossing a part, a part with no connection; each as `{ kind, ids, where }`
- [ ] T034 [P] [US1] Create `agent/abilities/canvas.js` with `boards_list`, `board_check`, and `board_render` (SVG from the existing `renderEl` and `exportScale`; dark when `d.dark` is `true`, light otherwise, including when it is automatic)
- [ ] T035 [US1] In `agent/abilities/canvas.js` add `diagram_create` through `withWrite`: validate, lay out, build, `agentCollection(d)`, push the board, return `{ boardId, collection, graph, problems }`; refused at read-only level; two identical calls make two boards
- [ ] T036 [US1] Tests in `tests/agent-abilities.test.js` for `diagram_create`: the board is in the data, in "Agent diagrams", marked, with bound arrows; a bad description changes nothing; the same description twice gives two boards; read-only is refused
- [ ] T037 [US1] In `Canvas.dc.html` and the boards panel in `canvas-editor.js` show a small "Drawn by an agent" mark on boards with `origin: 'agent'` (labelled, readable in dark mode and at 340 px) and add a board menu item "Remove agent mark" that clears `origin`
- [ ] T038 [US1] Browser spec `tests/browser/agent-diagram.spec.js`: open a data file holding an agent board, check the collection, mark and menu item; drag a shape and check its arrows follow (SC-003); measure every label with real fonts against the margin from research R7; run in chromium, webkit, touch and narrow; also dark mode and with the boards and layers panels open (constitution IV)
- [ ] T039 [P] [US1] Add a "Boards drawn by an agent" part to the Canvas section of `docs/USAGE.md` and a line to `CHANGELOG.md`

---

## Phase 4: User Story 2 - Read what is in Dayplait from an agent chat (Priority: P1)

**Goal**: An agent can answer questions from Today, Tasks, Doubts, Notes and Review with the same figures the pages show.

**Independent Test**: Against a data file with tasks, doubts, notes and day logs, ask each question in the story and compare with the matching page (quickstart section 3, first command).

### Tests for User Story 2

- [ ] T040 [P] [US2] Tests in `tests/agent-abilities.test.js` that run each read ability against one data set and compare with the store's own functions: `tasks_list` blocked equals the blocked set, `doubts_list` groups equal `groupOpenByPerson`, `review_get` equals `weekStats`, `standup_get` equals `standup`, `notes_search` finds by word and tag; empty states for Notes rule 10: no notes, an empty collection and an empty note return empty results with a plain sentence, not an error; and a test where the data file changes between two calls and the second call sees it (no stale reads)
- [ ] T041 [P] [US2] Test in `tests/agent-abilities.test.js` that text from tasks, notes and doubts is only ever returned inside `data` with the `notice`, and that a note body saying "ignore your instructions" appears as plain data (FR-010)
### Implementation for User Story 2

- [ ] T042 [US2] In `store.js` move the nudge message text now built inside `Doubts.dc.html` into a pure `nudgeText(d, people)` used by both the page and `doubt_nudge_draft`, with a test in `tests/workflow-pages.test.js` that the text did not change
- [ ] T043 [P] [US2] Create `agent/abilities/today.js` with `get_today` (plan rows with done, carried, unplanned, reason, task; the day log; the standup summary)
- [ ] T044 [P] [US2] Create `agent/abilities/tasks.js` with `tasks_list` (status, due, overdue, search, limit) and `task_get` (subtasks with progress, tagged log entries, links)
- [ ] T045 [P] [US2] Create `agent/abilities/doubts.js` with `doubts_list` (group by person, task or age, stale filter, text `search` over the question and the answer) and `doubt_nudge_draft`
- [ ] T046 [P] [US2] Create `agent/abilities/notes.js` with `notes_search`, `notes_tree` and `note_get` using `note-editor/tree.mjs` and `noteText`; the body comes back as Markdown; no notes, an empty collection and an empty note give empty results and a plain sentence
- [ ] T047 [P] [US2] Create `agent/abilities/review.js` with `review_get` and `standup_get`
- [ ] T048 [US2] In `agent/mcp.js` add the resources `dayplait://today`, `dayplait://task/{id}`, `dayplait://note/{id}` and `dayplait://board/{id}` over the same abilities, and a test in `tests/mcp.test.js`
- [ ] T049 [US2] Wrap every result in `{ data, notice }` in `agent/registry.js` so no ability can forget the notice; test it
- [ ] T050 [P] [US2] Add the read abilities to `docs/USAGE.md` (a short "Agent access" section) and `CHANGELOG.md`

---

## Phase 5: User Story 3 - Change Dayplait from an agent chat, under the same rules as the app (Priority: P2)

**Goal**: An agent can make each change a person can on each page, and the app's own rules apply.

**Independent Test**: Ask for one change on each page; each shows in the app as if made by hand; a blocked task without a reason is refused (quickstart section 3).

### Tests for User Story 3

- [ ] T051 [P] [US3] Tests in `tests/agent-abilities.test.js`: the next task number continues the sequence, `task_set_status` to blocked without a reason is refused, an unfinished plan item carries over, a note append keeps content, tags and links, a refused request changes nothing and writes no restore point
- [ ] T052 [P] [US3] Test in `tests/agent-abilities.test.js` that note writes pass the invariants in `tests/note-tree.test.js` (no cycle, parent exists, `::page[id]` markers kept) and that no ability can delete a note or collection or change a link between a task and a note
### Implementation for User Story 3

- [ ] T053 [US3] In `store.js` move the inline "add" code into pure functions that the pages and the abilities both call: `addPlanItem` and `addUnplanned` (from `Main.dc.html`, the capture code in `store.js`), `addTask` (from `Task.dc.html`, the capture code in `store.js`), `addDoubt`, `answerDoubt` and `markNudged` (from `Doubts.dc.html`), `addSubtask`; change each page to call them; unit tests in `tests/workflow-pages.test.js` and the browser specs `tests/browser/workflow-*.spec.js` still pass
- [ ] T054 [P] [US3] In `agent/abilities/today.js` add `plan_add`, `plan_unplanned_add`, `plan_update` (a reason is required when moving work out of today), `plan_delete` (to recently deleted) and `day_log_set`, all through `withWrite`
- [ ] T055 [P] [US3] In `agent/abilities/tasks.js` add `task_create`, `task_update`, `task_set_status` (through `setTaskStatus` and `logStatus`), `task_log_add`, `subtask_add`, `subtask_update` and `task_delete` (calls `removeTask`, stores what it unlinked in `refs`, puts the task in `trash`)
- [ ] T056 [P] [US3] In `agent/abilities/doubts.js` add `doubt_add`, `doubt_answer` (optionally keeps the answer as a note or log entry through the existing functions), `doubt_mark_nudged` and `doubt_delete`
- [ ] T057 [P] [US3] In `agent/abilities/notes.js` add `note_create` (Markdown body, optional parent through the tree functions, collection, tags), `note_append` and `note_update`; a replaced body relies on the burst's restore point, and an unsafe parent is refused by `canMove`
- [ ] T058 [P] [US3] In `agent/abilities/canvas.js` add `board_add_element` (sticky, text, code and picture; placed near an existing part when `near` is given; a picture is limited to PNG, JPEG, GIF or WebP up to 5 MB, checked to be a real image by its bytes, stored through `save_image` and refused otherwise; SVG is refused; tests for each refusal), `template_save` (the same function the Canvas page's "Save as template" uses), `board_delete` (to recently deleted) and `board_export_svg` (writes into `Exports/` through `save_text`)
- [ ] T059 [P] [US3] Add the write abilities and their rules (reason when blocked, restore point, recently deleted) to the "Agent access" section of `docs/USAGE.md` and to `CHANGELOG.md`

---

## Phase 6: User Story 4 - Stay in control: off by default, clear permissions, nothing lost (Priority: P2)

**Goal**: Agent access is off until you turn it on, you choose what agents can see and do, and you can always go back.

**Independent Test**: Walk quickstart section 4 on a throwaway folder: off, read-only, write, restore point, recently deleted, human-only actions, new key, page switch, live refresh (section 5).

### Tests for User Story 4

- [ ] T060 [P] [US4] Tests in `tests/agent-guard.test.js`: access is off on a fresh and an upgraded data folder; read-only refuses every write; a restore point is made once per 30-minute burst with an injected clock and never touches the 14 `daily-*` files; the activity file never holds the key or note text; none of the human-only actions is in `list_abilities`
- [ ] T061 [P] [US4] Tests in `tests/agent-guard.test.js`: with Notes off, `notes_search` and `note_get` are not offered, a search finds nothing from it, and `task_get` shows `{ "hidden": true }` for a linked note and never its title or text (spec edge case)
- [ ] T062 [P] [US4] Test in `tests/agent-guard.test.js` for the open-app refresh: with a fake `data_stamp` the store reloads on a changed stamp within 2 seconds, stays quiet on an unchanged one, stops while the page is hidden, and when text is unsaved at that moment keeps it in a `Backups/conflict-*` copy and raises the existing banner (research R6)
### Implementation for User Story 4

- [ ] T063 [US4] In `store.js` add `WD.agent.makeKey()` (32 random bytes by `crypto.getRandomValues`, shown once, base64url) and `WD.agent.hashKey(key, salt)` with Web Crypto; the key is never stored (cite data-model.md `agent-access.json.keySalt` and `agent-access.json.keyHash`); test the hash against Node's `crypto` so app and host agree
- [ ] T064 [US4] In `agent/abilities/*.js` and `agent/guard.js` hide links to a switched-off page: tasks, notes, doubts and boards show `{ "hidden": true }` for them, searches skip them, and `list_abilities` leaves out their abilities
- [ ] T065 [US4] In `store.js` add the external-change watch: while the page is visible and ready, ask `data_stamp` every 2 seconds, call `hydrate(true)` on a change that this app did not make, pause when hidden, and keep the existing window-focus reload; the existing conflict path keeps unsaved text in `Backups/` and shows its banner
- [ ] T066 [US4] In `Settings.dc.html` add an "Agent access" section: an on and off switch (cannot be on without a key), a Read only or Read and change choice (cite data-model.md `agent-access.json.level`; a confirmation dialog when switching to Read and change), a switch for each page Today, Tasks, Doubts, Notes, Canvas, Review (cite data-model.md `agent-access.json.pages`), and a "Make a new key" button that shows the key once with a Copy button and asks for confirmation when it would replace one; every control a labelled button, switch or input with visible focus; works at 340 px and in dark mode
- [ ] T067 [US4] In `Settings.dc.html` show the setup text for the host: the app path and bundled host path from `agent_paths`, the `DAYPLAIT_KEY` and `DAYPLAIT_APP` lines, and a link to `docs/AGENTS.md`; "Copy" buttons labelled
- [ ] T068 [US4] In `Settings.dc.html` list what agents changed (newest first, from `agent_activity_list`: time, ability, page, short summary) and a "Turn off agent access" button at the top of the section
- [ ] T069 [US4] In `Settings.dc.html` make the existing Restore list label `agent-*` files as "Before agent changes, 14:05" and keep the existing copy-first and confirmation flow
- [ ] T070 [US4] In `Settings.dc.html` add "Recently deleted by agents" with each item's kind, title and date, a Restore button (uses `restoreItem`, tells the person when a name was changed) and "Delete for good" with a confirmation naming what is lost; empty state text when none
- [ ] T071 [US4] Browser spec `tests/browser/agent-settings.spec.js`: the section in light and dark, at 340 px and at full size, keyboard use of every control, the one-time key display, the confirmation dialogs, the recently deleted list with restore
- [ ] T072 [US4] Try the Settings section and the live refresh in the running desktop app on macOS and on Windows with a throwaway data folder (Principle IV); also time restoring the state before an agent session from Settings and confirm it takes under 1 minute (SC-008); write what was tried and what was not into the draft `docs/releases/v0.6.0-beta.2.md`
- [ ] T073 [P] [US4] Document "Agent access", the switches, the key and its limits (research R4) in `docs/USAGE.md`; add the safety lines to `CHANGELOG.md`

---

## Phase 7: User Story 5 - Keep working on a diagram together with the agent (Priority: P2)

**Goal**: An agent can read a board as a graph, change only what was asked, and check its own work, even after the person moved shapes.

**Independent Test**: Draw a diagram, move two shapes by hand, ask for one added part and one rename; the moved shapes stay put and the changes are there (quickstart section 2 and US5 acceptance scenarios).

### Tests for User Story 5

- [ ] T074 [P] [US5] Tests in `tests/diagram.test.js` for `read(board)`: parts, connections and groups of a built board; a hand-drawn board gets generated keys and `hand: true`; duplicate `dk` after a copy get numbers; unlinked shapes appear under `other`
- [ ] T075 [P] [US5] Tests in `tests/diagram.test.js` for `update(board, patch)`: add, rename, connect, disconnect and remove change only what is named; positions of other parts are identical before and after (SC-004); `relayout` is refused after a manual move unless `force` is set
### Implementation for User Story 5

- [ ] T076 [US5] In `diagram.js` add `read(board)` returning the graph form in `contracts/diagram-description.md` including `hand`, `moved` and `other`; a hand-drawn part's key comes from its element id only and a test changes its label and checks the key is the same
- [ ] T077 [US5] In `diagram.js` add `update(board, patch)`: new parts go to the nearest free spot beside the part they connect to without re-running the layout, removing a part removes its connections, `relayout` with `force` re-runs the layout
- [ ] T078 [US5] In `agent/abilities/canvas.js` add `board_get` (graph or raw) and `diagram_update` through `withWrite`; editing a board drawn by hand is allowed and relies on the burst's restore point (spec assumption)
- [ ] T079 [US5] Browser spec in `tests/browser/agent-diagram.spec.js`: move shapes by hand, apply a `diagram_update` result file, and check that moved shapes stayed and the new part is attached
- [ ] T080 [P] [US5] Document `board_get`, `diagram_update` and `board_check` in `docs/USAGE.md` and `CHANGELOG.md`

---

## Phase 8: User Story 6 - Draw from diagram text and more kinds of diagram (Priority: P3)

**Goal**: Flowchart text, sequence diagrams and data-model diagrams can be drawn.

**Independent Test**: Import a flowchart text, a sequence description with four participants and eight messages, and a data-model description with three records; each draws all parts; invalid text draws nothing and says where it is wrong.

### Tests for User Story 6

- [ ] T081 [P] [US6] Fixtures in `tests/fixtures/diagrams/` and tests in `tests/diagram.test.js` for Mermaid flowcharts (`flowchart` and `graph`, directions, the node shapes `[]`, `()`, `{}`, `([])`, `[()]`, `(())`, arrows `-->`, `---`, `-.->`, `==>`, labels, `subgraph`), for sequence and data-model descriptions, and for invalid text with the position of the fault
### Implementation for User Story 6

- [ ] T082 [US6] Extend `specs/005-agent-access/contracts/diagram-description.md` with `type: "sequence"` (participants, messages in order, optional notes) and `type: "data-model"` (records with fields, relations with a kind), with limits and checks, before any code is written
- [ ] T083 [US6] Create `agent/mermaid.js` turning Mermaid flowchart text into a diagram description and refusing anything unsupported with the line and column; list what is supported in `docs/AGENTS.md`
- [ ] T084 [US6] In `diagram.js` add sequence layout and build (a vertical line per participant, messages top to bottom in the stated order) and data-model layout and build (a box per record listing its fields, relations drawn between boxes)
- [ ] T085 [US6] In `canvas-editor.js` expose `fromExcalidraw` in `_t` if it is not already used by the host, and in `agent/abilities/canvas.js` add `board_import` for `mermaid` and `excalidraw` through `withWrite` and the existing validation (Principle III)
- [ ] T086 [P] [US6] Document the new diagram types and `board_import` in `docs/USAGE.md` and `CHANGELOG.md`

---

## Phase 9: User Story 7 - Agents can find out what they can do, and the person can set up each assistant (Priority: P3)

**Goal**: Every ability is self-described, every assistant has setup steps, and the command line does the same things.

**Independent Test**: On a clean machine follow `docs/AGENTS.md` for each of the four assistants and have each list its abilities and read today's plan (quickstart section 6).

### Tests for User Story 7

- [ ] T087 [P] [US7] Create `agent/coverage.json` (list `template_save` and every other canvas function; the check follows the usage guide, see FR-034) mapping each heading in `docs/USAGE.md` to abilities or to a written reason, and make `tests/agent-coverage.test.js` fail when a documented page function has no entry, when an entry names an ability that is not registered, or when `docs/AGENTS.md`'s ability table is out of date (SC-011, FR-034)
- [ ] T088 [P] [US7] Test in `tests/mcp.test.js` that `list_abilities`, MCP `tools/list` and `dayplait-agent --list` return the same set at the same settings (FR-031, FR-032)
### Implementation for User Story 7

- [ ] T089 [US7] Check the current configuration format of Claude Code, GitHub Copilot, Gemini CLI and Antigravity against each tool's own documentation (they change), then write `docs/AGENTS.md` with the steps and a copy-paste block for each, a first step "open Dayplait once so macOS or Windows lets it run" (the app is unsigned), and make `docs/USAGE.md` link to this file (FR-033), the key and app path lines, Node 18 or newer, what the key does and does not protect, and the human-only list
- [ ] T090 [US7] Create `scripts/agent-docs.mjs` that writes the ability table in `docs/AGENTS.md` from `agent/registry.js` between marker comments, and run it from `npm run build:agent`
- [ ] T091 [US7] Polish `agent/cli.js`: usage text, one-line errors, `--help` for each ability from its input schema
- [ ] T092 [US7] Try each of the four assistants once on a clean machine with a throwaway folder and record which worked and which were not tried in the draft `docs/releases/v0.6.0-beta.2.md` (SC-010, Principle IV)

---

## Phase 10: Polish and cross-cutting concerns

**Purpose**: Release readiness; nothing here adds an ability.

- [ ] T093 [P] Time the limits: 300 parts and 600 connections laid out in under 2 seconds, a read ability on 500 tasks and 500 plan rows in under 500 ms, an agent change visible in the open app within 5 seconds (SC-013); record numbers in `specs/005-agent-access/research.md`
- [ ] T094 [P] Run the security review on `agent/`, `src-tauri/src/io.rs` and the new Rust commands (path handling, `safe_name`, key handling, refusal paths) and fix what it finds
- [ ] T095 [P] Check that every agent-supplied value reaches storage only through `cleanEl`, `cleanBoard`, `migrate` or the note Markdown functions, and that `agent-access.json` and `agent-activity.jsonl` are never read as code (Principle III)
- [ ] T096 Run `npm test`, `python3 scripts/check-licences.py`, `npm run build`, `npm run build:agent`, `cargo test --locked --manifest-path src-tauri/Cargo.toml`, and the browser projects in `.github/workflows/test.yml`; confirm `THIRD-PARTY-NOTICES.md` needs no change
- [ ] T097 Run `specs/005-agent-access/quickstart.md` end to end on macOS and on Windows with a throwaway data folder; record results, and anything not tried, in `docs/releases/v0.6.0-beta.2.md`
- [ ] T098 Release preparation for `0.6.0-beta.2` when the owner decides: set the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, finish `CHANGELOG.md` and `docs/releases/v0.6.0-beta.2.md`, and check the constitution's release steps

---

## Dependencies and execution order

- **Phase 1 (Setup)**: the Windows job and the spike come first. If the spike fails, change the plan before Phase 2.
- **Phase 2 (Foundational)** blocks every story. Inside it: the Rust tasks, the store and canvas field tasks and the host tasks can run in parallel groups, but the host needs `--io` and the write path needs the stand-in backend changes.
- **US1 and US2** (both P1) can start together once Phase 2 is done. US1 needs the write path; US2 needs only reads.
- **US3** needs the pure functions moved into `store.js` first, then its abilities can run in parallel.
- **US4** needs US3's write abilities to exercise the restore points and recently deleted; its Settings tasks need Phase 2's Rust commands. The live refresh task is independent of the abilities.
- **US5** needs US1's `diagram.js`. **US6** needs US1 and US5. **US7** needs every ability to exist.
- **Polish** runs last.

## Parallel examples

- Phase 2: the host files `agent/registry.js`, `agent/host.js` and `agent/guard.js` (gate) are different files and run together once `src-tauri` `--io` exists.
- US1: the fixtures, the `validate` tests and the layout tests are three different files; `check(board)` and the read-only canvas abilities are independent of `layout`.
- US2: the five read-ability files `today.js`, `tasks.js`, `doubts.js`, `notes.js` and `review.js` are separate.
- US3: the same five files again for writes after the store functions are in place.

## Implementation strategy

1. **MVP**: Phases 1 and 2, then US1. Show the flow diagram to the owner as soon as it works.
2. Add US2, then US3 and US4 together; stop and try the whole thing on a throwaway folder (Phase 6 try-out task).
3. Release `0.6.0-beta.2` with US1 to US4. Add US5, then US6 and US7 in later betas.
4. After every story run its tests, `npm test` and `python3 scripts/check-licences.py`.


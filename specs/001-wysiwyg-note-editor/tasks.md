---

description: "Task list for the single-surface note editor"
---

# Tasks: Single-Surface Note Editor

**Input**: Design documents in `specs/001-wysiwyg-note-editor/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: included. The plan defines a test strategy and the constitution (Principle IV) requires
tests for changes to saving, migration and import. In each phase, write the tests first and see
them fail before implementing.

**Organization**: grouped by user story. Paths are relative to the repository root.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel with its neighbours (different files, nothing unfinished needed)
- **[Story]**: US1 to US6, the user stories in `spec.md`
- **(manual)**: needs a person and real hardware; an assistant cannot complete it alone
- Citations such as data-model.md `Block.depth` point to the rule that the task must follow

---

## Phase 1: Setup

**Purpose**: licence safety, new dependencies, build and browser testing

- [x] T001 (manual) Agree the approach in an issue before the other tasks start (constitution, "Development Workflow", and `CONTRIBUTING.md`); an assistant opens one only when the maintainer asks, and a decision to skip it is explained in the pull request (done: https://github.com/Vinesh-21/dayplait/issues/1)
- [x] T002 Create `scripts/check-licences.py`: read production npm packages from `package-lock.json` and shipped Rust crates from `cargo metadata` (macOS and Windows targets), and exit non-zero on any licence outside constitution Principle V; keep the recorded development-only exception from plan.md "Flags"; run it on the current tree and expect success
- [x] T003 Add a licence step that runs `scripts/check-licences.py` on pull requests and pushes in `.github/workflows/test.yml`, and run it in `.github/workflows/release.yml` before building so a release fails on it
- [x] T004 Add the shipped JavaScript packages at the exact versions in plan.md "New dependencies and licences" to `package.json`, update `package-lock.json`, and confirm `scripts/check-licences.py` passes
- [x] T005 [P] Add `tauri-plugin-opener` at the version in plan.md to `src-tauri/Cargo.toml`, update `src-tauri/Cargo.lock`, and confirm no other crate changed beyond the three listed
- [x] T006 Change `scripts/third_party_notices.py` to list every shipped npm package, direct and indirect, with version and licence text, to fail when one has no entry, regenerate `THIRD-PARTY-NOTICES.md`, and make `.github/workflows/release.yml` stop a release when the script fails or the committed file is out of date (constitution Principle V)
- [x] T007 [P] Create `note-editor/shims.mjs` providing `Array.prototype.at`, `Object.hasOwn` and `Array.prototype.findLast` only where missing (research.md R7)
- [x] T008 Create an empty `note-editor.css` and update `vite.config.js` so the `note-editor/` modules are bundled and `note-editor.css` ships like `canvas-editor.css`; confirm `npm run build` succeeds
- [x] T009 Add `@playwright/test` at the plan.md version as a development dependency in `package.json`, a `test:browser` script, and `playwright.config.js` with Chromium and WebKit projects and test folder `tests/browser/`
- [x] T010 Create `tests/browser/support/app.js`: serve `dist/` with the desktop app's effective Content Security Policy, provide a stand-in for the desktop commands with the same rules as `tests/helpers.js`, seed invented data, and fail a test on policy violations, script errors or outside network requests
- [x] T011 Add browser test jobs on macOS and Windows runners to `.github/workflows/test.yml` (install Playwright browsers, `npm run build`, `npm run test:browser`; run WebKit on macOS)

---

## Phase 2: Foundational (blocks every user story)

**Purpose**: the conversion layer that protects existing notes, and the first-use backup

**⚠️ Do not start any user story until this phase passes.**

### Tests

- [x] T012 [P] Create invented sample notes with their expected blocks in `tests/fixtures/notes/`, covering every row of the grammar and every example in `contracts/markdown-format.md`, every edge case in spec.md about content, Windows and mixed line endings, trailing spaces and an empty note (SC-001)
- [x] T013 [P] Copy the current `mdBlocks` and `segs` functions from `store.js` unchanged into `tests/fixtures/old-preview.js` as the reference for "same meaning" (FR-018)
- [x] T014 Write `tests/notes-markdown.test.js` (imports `note-editor/markdown.mjs` with `import()`) and add it to the `test` script in `package.json`: round trip on all fixtures and thousands of generated strings, expected blocks, parity with the old preview for everything it formats, using text with no other Markdown and allowing the exceptions in FR-018, all nine preservation rules, one-block edits and moves, literal characters, plain text blocks that become another type, code blocks containing lines of backticks or tildes, random edits that must leave other blocks reading the same, edited and new blocks reading back the same after `write()`, and `plain()` (SC-001, SC-002, SC-003)

### Implementation

- [x] T015 Implement `split()` and `read()` in `note-editor/markdown.mjs` with the block grammar in `contracts/markdown-format.md`, producing data-model.md `Segment.sid`, `Segment.gap`, `Segment.raw`, `Segment.node` with the stated invariant, and block descriptions with data-model.md `Block.level`, `Block.kind`, `Block.depth`, `Block.indent`, `Block.marker`, `Block.number`, `Block.checked`, `Block.info`, `Block.fence`, `Block.closed`, `Block.column alignment`, `Block.name`, `Block.alt`, `Block.width`, `Block.sid` (FR-018, FR-021)
- [x] T016 Implement inline reading in `note-editor/markdown.mjs` as in `contracts/markdown-format.md` "Inline": bold, inline code, note links and task references are found together, earliest match first, and the rest is read with `marked`'s inline lexer; raw HTML stays literal text; giving data-model.md `Inline marks.link href`, `Inline marks.noteLink title`, `Inline marks.taskRef id` (FR-004, FR-014, FR-018)
- [x] T017 Implement `write()` in `note-editor/markdown.mjs` following preservation rules 1 to 9 of `contracts/markdown-format.md`, including separators, line endings, the unclosed code block, tilde fences, plain text blocks, escaping, the picture title form, and verify-before-save that reports which blocks fell back to plain text (FR-020, FR-021, FR-022, FR-041, FR-044)
- [x] T018 Implement `plain()` and `exportBody()` in `note-editor/markdown.mjs`, import `note-editor/shims.mjs` first, and expose `window.WDNotes.plain` without replacing other members (data-model.md `Derived values.Plain text of a body`, `Derived values.Export body`)
- [x] T019 [P] Create `scripts/check-notes.mjs`: read a data file given on the command line, run the round trip on every note body, print only counts and note ids, write nothing, and exit non-zero on a mismatch (quickstart.md)
- [x] T020 Add tests to `tests/data.test.js` for the first-use backup: made once before any change, the flag kept through loading and repair, notes stay read-only when it fails, browser mode only sets the flag (FR-023)
- [x] T021 Implement the first-use backup in `store.js` as one function on `window.WD` that every page calls before any note change, following data-model.md `Workspace flag.noteEditor` (FR-023)
- [x] T022 Load `note-editor/markdown.mjs` identically in the head of all eight `*.dc.html` pages so search works everywhere, and keep `tests/runtime.test.js` passing

**Checkpoint**: `npm test` passes; `scripts/check-notes.mjs` reports every note identical.

---

## Phase 3: User Story 1 - Open and edit existing notes safely (Priority: P1) 🎯 MVP

**Goal**: existing notes appear formatted and can be edited without altering anything else

**Independent Test**: open notes with every kind of content on Notes and Tasks, compare stored text
before and after viewing and after changing one line (quickstart.md scenarios 1 to 3, 6, 10, 13)

### Tests

- [x] T023 [P] [US1] Write `tests/browser/open-edit.spec.js` for acceptance scenarios 1 to 6, one Undo and Redo, undo after switching to another note and back, Enter, Shift + Enter, Ctrl/Cmd + Enter, Backspace and the arrows past the first and last block in every block type of this story, and the first-use backup existing before the first change both when starting on Notes and when starting on Tasks, note links and task references opening from plain text blocks, a new note on Tasks stored as written, and its unsaved text and history not carried to another task (FR-005, FR-021, FR-023, FR-032, FR-036, SC-002, SC-005, SC-007)
- [x] T024 [P] [US1] Write `tests/browser/markdown-view.spec.js` for acceptance scenarios 7 to 11: actions menu by right-click and Shift + F10, system menu with Shift, apply, Escape putting the text back, apply on leaving, and typed text already saved when the page is closed at once (FR-024, FR-037, FR-038)
- [x] T025 [P] [US1] Add tests to `tests/data.test.js` that search finds a phrase with formatting inside it and ignores formatting symbols (FR-025)
- [x] T026 [P] [US1] Write `tests/browser/outside-change.spec.js`: on Notes and Tasks, with and without a Markdown view open, change the data file elsewhere and check that the outside version shows, a copy is kept as `store.js` does today, the note's history is cleared and the earlier editor never writes over it (FR-024, FR-036)

### Implementation

- [x] T027 [US1] Define the flat block schema and inline marks in `note-editor/schema.mjs` for paragraph, plain, heading, item, quote, code block and divider, with data-model.md `Block.level`, `Block.kind`, `Block.depth`, `Block.checked`, `Block.sid`; note links and task references in plain blocks can be opened while the characters stay as typed; web links are drawn without `href` and read back when pasted, as in `contracts/open-link.md` "How links are drawn"; tables and pictures show as their stored text until US3 (FR-002, FR-003, FR-021, FR-042)
- [x] T028 [US1] Add Enter, Shift + Enter, Ctrl/Cmd + Enter, Backspace, Tab, Shift + Tab and past-the-edge arrow behaviour for each block type of this story in `note-editor/schema.mjs`, as FR-005 and the keyboard table in `contracts/editor-interface.md` set out, following data-model.md `Block.indent` and `Block.number` (FR-005, FR-006)
- [x] T029 [US1] Add undo and redo in `note-editor/schema.mjs` with the history in `@tiptap/extensions`: Ctrl/Cmd + Z and Ctrl/Cmd + Shift + Z, one Undo reversing one change, following data-model.md `Editor session.History per note` (FR-011, FR-032)
- [x] T030 [US1] Implement `window.WDNotes.create` in `note-editor/index.mjs` as in `contracts/editor-interface.md`: build blocks from segments; call `onChange` using `write()` at once after every change by a person and never on load; show the fallback notice; turn an edited plain text block into the type it reads as when the cursor leaves it; open note links and task references, including those in plain text blocks, by click, tap or Ctrl/Cmd + Enter; `setBody`, `destroy`, read-only mode, and a read-only message if the editor cannot start; keep each note's history under its id as the contract's "History" says, following data-model.md `Editor session.History per note`; keep data-model.md `Editor session.Segments of the loaded body` and `Editor session.Last saved body` (FR-014, FR-019, FR-021, FR-024, FR-032, FR-044)
- [x] T031 [US1] Implement `window.WDNotes.view` in `note-editor/index.mjs`, drawing a static note from the same schema so it looks identical to the editor, web links without `href`, with note links and task references that open by click, tap or Enter and can be reached by Tab (FR-014, FR-033, FR-042)
- [x] T032 [US1] Write the editor's base styles for light and dark themes in `note-editor.css`; add no style or script elements while running and set any run-time styles as element style properties, so the Content Security Policy is unchanged
- [x] T033 [US1] In `Notes.dc.html` replace the text box, preview, mode buttons and syntax buttons with a host mounted like `Canvas.dc.html` does: remount when the host's `data-note` changes, never redraw inside it, call the first-use backup function from `store.js` before allowing any change, write each change to the note looked up by id at that moment, keep note and task links and "Linked from" working; data-model.md `Note.id`, `Note.title`, `Note.body`, `Note.createdAt`, `Note.updatedAt`, `Note.task`, `Note.tags`, `Note.pinned`, `Derived values.Backlinks` (FR-001, FR-014, FR-016, FR-023)
- [x] T034 [US1] Use `WDNotes.plain` for search in `store.js` and for the note filter in `Notes.dc.html`, and remove `mdBlocks` from `store.js` once nothing uses it (FR-025)
- [x] T035 [US1] Implement the per-block Markdown view in `note-editor/blocks.mjs`: stored text only; save its text through `onChange` as it is typed; Ctrl/Cmd + Enter, Apply or leaving applies it as one Undo step; Escape or Cancel puts back data-model.md `Editor session.Text before the Markdown view`; an emptied block is removed (FR-024, FR-038)
- [x] T036 [US1] Implement the block actions menu in `note-editor/menus.mjs` with Edit as Markdown, Cut, Copy and Paste for text, opened by right-click, Menu key or Shift + F10; Shift + right-click keeps the system menu (FR-037)
- [x] T037 [US1] In `Task.dc.html` replace the note text boxes, including the new-note details box, with static views that become the one live editor on click or focus and Enter, keeping each note's history while the page is open; call the first-use backup function from `store.js` before any change and pass the same options as the Notes page; give the new-note box the id `draft-<task id>`, keep its text in the page until Add note, and store it untrimmed, trimming only to test whether it is empty; call `destroy(true)` whenever the page clears the draft, as when switching task; data-model.md `Editor session.Live editor`, `Editor session.History per note` (FR-023, FR-024, FR-036)
- [x] T038 [US1] Handle a body changed from outside in `note-editor/index.mjs`, `Notes.dc.html` and `Task.dc.html`: within the change notification, before any further input, load the new body, close any Markdown view and clear that note's history, so an earlier editor never writes over it; leave the copy to the existing conflict handling in `store.js` (data-model.md `Editor session.History per note`)

**Checkpoint**: existing notes can be read and edited safely on both pages.

---

## Phase 4: User Story 2 - Format text while writing (Priority: P1)

**Goal**: format by toolbar, shortcut or typing prefix, and use web links safely

**Independent Test**: apply every format in all three ways, reopen, and try allowed and refused
links (quickstart.md scenarios 4 and 11)

### Tests

- [x] T039 [P] [US2] Write `tests/browser/formatting.spec.js` for acceptance scenarios 1 to 6 and 9: toolbar state, each combination of formats after reopening, typing prefixes and one Undo, to-do ticking by click and by Ctrl/Cmd + Enter, Ctrl/Cmd + K both ways (FR-004, FR-010 to FR-013)
- [x] T040 [P] [US2] Create the shared address table from `contracts/open-link.md` in `tests/fixtures/links.json` and `tests/note-links.test.js` that checks the JavaScript rule against it; add the file to the `test` script in `package.json`
- [x] T041 [US2] Add a test in `src-tauri/src/lib.rs` that runs the `tests/fixtures/links.json` table from T040 against the Rust rule
- [x] T042 [P] [US2] Write `tests/browser/links.spec.js` for acceptance scenarios 7 and 8, hover address, middle-click, Shift + click, Enter, dropped addresses and files, no `href` on web links so the system menu cannot open them, and the messages with Copy address (FR-042)

### Implementation

- [x] T043 [US2] Add typing shortcuts to `note-editor/schema.mjs`, undoable in one step, waiting for composed text to be committed (FR-013)
- [x] T044 [US2] Add the shortcuts for bold, italic, strikethrough, inline code and link to `note-editor/schema.mjs`; let Ctrl/Cmd + K through to Quick capture unless text is selected or the cursor is in a link, stopping every key press the editor acts on (FR-011, FR-012)
- [x] T045 [US2] Implement the selection toolbar in `note-editor/toolbar.mjs` with active states, labelled and keyboard usable, kept inside the window, styled in `note-editor.css` (FR-010, FR-033)
- [x] T046 [US2] Make to-do boxes tickable by click, tap and Ctrl/Cmd + Enter in `note-editor/schema.mjs`, and by click, tap and Space in static notes in `note-editor/index.mjs`, where nothing changes until the first-use backup function has succeeded and a tick goes through that note's kept history, following data-model.md `Block.checked` and `Note.updatedAt` (FR-019, FR-023, FR-032, FR-033)
- [x] T047 [P] [US2] Implement the address rule in `note-editor/links.mjs` exactly as in `contracts/open-link.md`, including decoded email setting names and encoded control characters
- [x] T048 [P] [US2] In `src-tauri/src/lib.rs` add the `open_link` command with the same rule, initialise the opener plugin with `open_js_links_on_click(false)`, add the navigation guard, and leave `src-tauri/capabilities/default.json` without an opener permission
- [x] T049 [US2] Add `openLink` to `tauri-bridge.js`, with the checked `window.open` fallback for the browser version
- [x] T050 [US2] Implement the link card in `note-editor/toolbar.mjs`: Open, Edit, Remove, hover address, Cmd/Ctrl + click, no other way to open, encoded host names, messages with Copy address (the cannot-open message in the desktop app only); pass `openLink` from `Notes.dc.html` and `Task.dc.html` (FR-042)

**Checkpoint**: Stories 1 and 2 together fully replace the old editor for existing content.

---

## Phase 5: User Story 3 - Insert blocks from a menu (Priority: P2)

**Goal**: insert any block type, including tables and pictures, without knowing syntax

**Independent Test**: insert every type from `/` and the button, resize a picture, export a backup,
restore it and reopen (quickstart.md scenarios 5, 14, 17)

### Tests

- [x] T051 [P] [US3] Write `tests/browser/insert.spec.js` for acceptance scenarios 1 to 7: menu filtering and Escape, every block type, table rows and columns, picture add, resize limits, removal and Undo, actions menu items, picture descriptions, pictures dropped on the editor and on a still note with no library import or canvas message, a library file dropped on a note still importing, unavailable titles in the note link list, Enter, Ctrl/Cmd + Enter, Tab, Backspace and arrows in tables and beside pictures and dividers, and a note holding every block type looking the same after closing and reopening (FR-005, FR-007 to FR-009, FR-015, FR-028, FR-039, FR-040, SC-003)
- [x] T052 [P] [US3] Add tests to `tests/images.test.js` that note pictures are included in JSON backups and board files and restored, that both Markdown exports show them, that delete-all keeps the files, and that scripts and event handlers are removed from SVG pictures (FR-026, FR-027, FR-028, FR-043)

### Implementation

- [x] T053 [US3] Move picture checking, conversion and SVG cleaning (scripts and event handlers) from `canvas-editor.js` into `store.js` as `WD.images.prepare`, following data-model.md `Picture.Name` and `Picture.Limit` (FR-028)
- [x] T054 [US3] Make `canvas-editor.js` use `WD.images.prepare` and keep `tests/canvas.test.js` and `tests/images.test.js` passing
- [x] T055 [US3] Extend `WD.images.names` in `store.js` to collect pictures referenced by note bodies, following data-model.md `Picture.Reference` and `Picture.Place` (FR-027, FR-029)
- [x] T056 [US3] Rewrite picture paths in both Markdown exports: `store.js` for the single export (embedding pictures in browser downloads) and `tauri-bridge.js` for note files (FR-026)
- [x] T057 [P] [US3] Say that picture files are kept in the delete-all confirmation in `Settings.dc.html`, following data-model.md `Picture.Deletion` (FR-043)
- [x] T058 [US3] Add table and picture blocks to `note-editor/schema.mjs` with data-model.md `Block.column alignment`, `Block.name`, `Block.alt`, `Block.width`, an empty-note hint, a placeholder for a missing picture, one line per table cell, and the FR-005 key behaviour for tables and pictures (FR-003, FR-005)
- [x] T059 [US3] Implement the insert menu in `note-editor/insert.mjs`: `/` and a visible button, search, conversion keeping text, no menu in code blocks or during composed input (FR-007, FR-008, FR-009)
- [x] T060 [US3] Add note link and task reference pickers to the insert menu in `note-editor/insert.mjs`, keeping the typed forms working, showing notes with an empty title or one containing `]` as unavailable with the reason, using the lists passed by `Notes.dc.html` and `Task.dc.html` (FR-015)
- [x] T061 [US3] Implement adding pictures from files and drops, with descriptions and per-paste limits, in `note-editor/blocks.mjs`; handle drops on the editor and, through `activate` in `note-editor/index.mjs` and `Task.dc.html`, on still notes as `contracts/editor-interface.md` "Dropped files" says; and make the dropped-picture message in `store.js` mention notes as well as Canvas (FR-028)
- [x] T062 [US3] Implement picture resizing by corner drag in `note-editor/blocks.mjs` with the limits in data-model.md `Block.width`, one Undo per resize (FR-039, FR-040, FR-041)
- [x] T063 [US3] Add table row and column actions and Description, Smaller, Larger and Original size to the actions menu, following data-model.md `Block.alt`, in `note-editor/menus.mjs` (FR-028, FR-033, FR-037)

**Checkpoint**: every block type can be created, kept, exported and restored.

---

## Phase 6: User Story 4 - Paste, copy and undo with confidence (Priority: P2)

**Goal**: pasted content keeps its structure safely, copying works elsewhere, every change undoes

**Independent Test**: paste the saved samples, undo and redo them, copy into another app
(quickstart.md scenarios 7, 8, 16)

### Tests

- [x] T064 [P] [US4] Add tests to `tests/notes-markdown.test.js` for every row of "Pasted plain text" in `contracts/markdown-format.md`, including literal sums and names (FR-030)
- [x] T065 [P] [US4] Save samples from a web page, a word processor, Markdown, embedded and web pictures, and hostile markup (all invented) in `tests/fixtures/paste/`
- [x] T066 [US4] Write `tests/browser/paste.spec.js` for acceptance scenarios 1 to 5: structure kept, code block literal, plain paste, precedence between clipboard forms, picture rules and limits, nothing runs, no network request (FR-029 to FR-031, SC-008)
- [x] T067 [P] [US4] Write `tests/browser/history-speed.spec.js`: undo and redo for every kind of change, 10,000-word open, typing and paste timings, and 50 type-and-leave trials (FR-032, SC-006, SC-007, SC-010)

### Implementation

- [x] T068 [US4] Add the Markdown marker check to `note-editor/markdown.mjs`
- [x] T069 [US4] Implement paste in `note-editor/clipboard.mjs`: detached parsing reduced to the schema, precedence, plain text then formatted as two steps, literal in code blocks and for Ctrl/Cmd + Shift + V, line breaks becoming spaces in a table cell (FR-005, FR-030, FR-031)
- [x] T070 [US4] Handle pasted pictures in `note-editor/clipboard.mjs` as in research.md R5, with one notice per paste, following data-model.md `Picture.Limit` (FR-028, FR-029)
- [x] T071 [US4] Implement copy and cut in `note-editor/clipboard.mjs` providing formatted versions that carry real web addresses and readable plain-text versions (FR-030)
- [x] T072 [US4] Make the actions menu in `note-editor/menus.mjs` use `note-editor/clipboard.mjs`, acting on the whole block when nothing is selected, and explain a refused Paste (FR-037)
- [x] T073 [US4] Meet the timings measured by `tests/browser/history-speed.spec.js`, changing only `note-editor/index.mjs`, `note-editor/markdown.mjs` and the list refresh in `Notes.dc.html`, without delaying `onChange`

**Checkpoint**: content from elsewhere arrives safely and quickly, and can be undone.

---

## Phase 7: User Story 5 - Reorder blocks (Priority: P3)

**Goal**: move blocks by dragging or by keyboard

**Independent Test**: move every block type, including nested lists, by mouse and keyboard
(quickstart.md scenarios 9 and 15)

### Tests

- [x] T074 [P] [US5] Write `tests/browser/reorder.spec.js` for acceptance scenarios 1 to 4: drop line, nested items, Escape and outside release, keyboard moves, stored text of moved blocks, unclosed code block (FR-006, FR-017, FR-020)

### Implementation

- [x] T075 [US5] Implement the block handle in `note-editor/blocks.mjs` with pointer events as in `contracts/editor-interface.md` "Block drag handle": threshold, drop line, scrolling near edges, Escape and cancel; a click opens the actions menu (FR-017, FR-037)
- [x] T076 [US5] Add Alt + Up and Alt + Down to `note-editor/schema.mjs`, keeping the cursor with the block (FR-011, FR-017)
- [x] T077 [US5] Apply the indent and number rules for moved list items in `note-editor/schema.mjs`, following data-model.md `Block.depth`, `Block.indent`, `Block.number` (FR-006)

**Checkpoint**: all five stories work with mouse and keyboard.

---

## Phase 8: User Story 6 - Write by touch and in narrow windows (Priority: P3)

**Goal**: everything works by touch on a touch-screen laptop and in narrow desktop windows

**Independent Test**: the touch checklist in quickstart.md, and every task at 340 px

### Tests

- [x] T078 [P] [US6] Add touch projects to `playwright.config.js` (`hasTouch`, no mobile emulation, 1366 by 768 and 340 px) and write `tests/browser/touch.spec.js`: taps in Chromium and WebKit; drags, resizing and long press in Chromium with real touch input events; control sizes; the table row and column buttons of T097 by mouse, keyboard and tap (FR-035, SC-009)
- [x] T079 [P] [US6] Write `tests/browser/narrow.spec.js` for windows 340 and 700 px wide: every function reachable, menus inside the window, at least 160 px of text per line, wide tables scrolling sideways (FR-034)

### Implementation

- [x] T080 [US6] Detect touch and set `.nt-touch` in `note-editor/index.mjs`; show the handle and insert button on the block holding the cursor whatever the input, in `note-editor/blocks.mjs` (FR-035)
- [x] T097 [US6] Add buttons on the table to add and remove a row or column in `note-editor/blocks.mjs`, styled in `note-editor.css`: shown for the cell that holds the cursor whatever the input, and with a mouse also at the hovered edge, labelled and usable by keyboard, one Undo each, behaving as the same choices in the actions menu, as listed in `contracts/editor-interface.md` "Nothing depends on hover" (FR-033, FR-035)
- [x] T081 [US6] Give every control a 44 px response area under `.nt-touch` in `note-editor.css`, as listed in `contracts/editor-interface.md` "Size" (FR-035)
- [x] T082 [US6] In `note-editor/index.mjs` leave touch and pen context menus to the system, and in `note-editor/toolbar.mjs` place the toolbar below a touch selection or above it when there is no room, scrolling clear of the touch keyboard (FR-037)
- [x] T083 [US6] Apply the touch drag rules to the picture corner and table controls in `note-editor/blocks.mjs` so swiping never moves or resizes anything
- [x] T084 [US6] Add narrow-window rules to `responsive.css` and `note-editor.css`, shrinking list indents and letting wide tables scroll sideways (FR-034)
- [ ] T085 [US6] (manual) Run the touch checklist in `specs/001-wysiwyg-note-editor/quickstart.md` on a real Windows touch laptop, and on a touch-screen Mac if available; record the results there

**Checkpoint**: all stories pass, or untested hardware is recorded for the release notes.

---

## Phase 9: Polish and Release Readiness

- [x] T086 [P] Write `tests/browser/keyboard.spec.js` covering every row of the keyboard table in `contracts/editor-interface.md` with Cmd on macOS and Ctrl on Windows, and a keyboard-only pass through each user story with labelled controls (FR-033, SC-009)
- [x] T087 [P] Write `tests/browser/policy.spec.js`: no policy violation and no network request through a full editing session, offline (FR-029, FR-034)
- [x] T088 [P] Update the Notes, Tasks and Review sections and their pictures in `docs/USAGE.md` and `docs/images/`, using invented data only
- [x] T089 [P] Update `README.md` and `CONTRIBUTING.md` for the new editor, `note-editor/`, browser tests and the licence check
- [x] T090 Add the changes to `CHANGELOG.md` and draft `docs/releases/v0.5.0.md`: update every computer, older macOS untested, and any untested platform or touch hardware
- [x] T091 Set version `0.5.0` in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and both lock files
- [x] T092 Run `python3 scripts/third_party_notices.py` and `python3 scripts/check-licences.py`, commit the regenerated `THIRD-PARTY-NOTICES.md`, and run `npm test`, `npm run build`, `cargo test` and `npm run test:browser`
- [ ] T093 (manual) Run quickstart.md scenarios 1 to 25, including narrow windows and with side panels open, every keyboard shortcut and VoiceOver in the macOS app with a throwaway storage folder; run `scripts/check-notes.mjs` on a copy of your own data; time scenario 8 on a laptop meeting SC-006 where one is available, and record the machine used
- [ ] T094 (manual) Run quickstart.md scenarios 1 to 25, including narrow windows and with side panels open, every keyboard shortcut, Narrator and Japanese or Chinese input on Windows 10 or 11; time scenario 8 on a laptop meeting SC-006 where one is available, and record the machine used
- [ ] T095 (manual) Have five people who do not know Markdown try the task in SC-004 and note the results in `specs/001-wysiwyg-note-editor/quickstart.md`
- [ ] T096 (manual) When the maintainer asks, open a pull request against `main` that states what changed, why and how it was checked, based on `docs/releases/v0.5.0.md`

---

## Dependencies and Execution Order

### Phases
- **Setup (T001-T011)**: T001 comes first (agree the approach, or record the decision to skip it).
  T002 comes before any dependency is added.
- **Foundational (T012-T022)**: needs T004, T007, T008. **Blocks every story.**
- **US1 (T023-T038)**: needs Foundational; browser tests need T009 and T010.
- **US2 (T039-T050)**: needs US1. T048 also needs T005.
- **US3 (T051-T063)**: needs US1; T063 needs the actions menu (T036).
- **US4 (T064-T073)**: needs US1; picture pasting (T070) needs T053 from US3.
- **US5 (T074-T077)**: needs US1.
- **US6 (T078-T085, T097)**: needs US3 and US5, whose controls it adapts to touch. T097 comes after
  T080 and before T081 and T083, which size it and set its touch rules.
- **Polish (T086-T096)**: after all stories.

The stories share one editor, so they are not fully independent. Build them in order:
US1, US2, US3, US4, US5, US6.

### Within a phase
Tests first and failing, then data and conversion, then editor, then pages. Tasks that change the
same file run one after another.

## Parallel Examples

| Phase | Can run together |
|---|---|
| Setup | T005 and T007 |
| Foundational | T012 and T013; later T019 |
| US1 | T023, T024, T025, T026 |
| US2 | T039, T040, T042; later T047 and T048 |
| US3 | T051 and T052; T057 on its own file |
| US4 | T064, T065, T067 |
| US6 | T078 and T079 |
| Polish | T086, T087, T088, T089 |

## Implementation Strategy

### First milestone
Setup, Foundational and **User Story 1**: existing notes open and edit safely. Stop here and check
your own notes with `scripts/check-notes.mjs` before going further.

### Smallest useful editor
Add **User Story 2**. Stories 1 and 2 together replace the old editor.

### Release
Per plan.md, release only when all stories are done: until then the editor lacks things the
specification promises. Work stays on branch `001-wysiwyg-note-editor`.

## Notes
- Commit after each task or small group; push only when the tests pass and the maintainer asks.
- Never run development builds against real data (constitution Principle IV).
- If a task shows a design document is wrong, correct the document in the same change.

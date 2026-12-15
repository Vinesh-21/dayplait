---

description: "Task list for the Spell check feature"
---

# Tasks: Spell Check

**Input**: Design documents from `/specs/010-spell-check/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

**Tests**: Included. The constitution requires verification before shipping. What a headless browser can show is tested (which fields are told to check); the red marks and suggestions need the desktop app on Mac and Windows (research R5), so those tasks are manual.

**Setting**: `wd-spellcheck` is defined in `data-model.md` under "Spell check setting". Tasks cite it as `data-model.md Spell check setting.wd-spellcheck` and do not repeat its rule.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: US1 to US5 from spec.md

## Phase 1: Setup

- [x] T001 Create `tests/spellcheck.test.js` with a helper that loads each `*.dc.html` page's template and lists every `<input type="text">`, `<textarea>` and editable area with its id, label and whether it carries `data-nospell`, and add the file to the `test` script in `package.json`

## Phase 2: Foundational (blocks all stories)

- [x] T002 Add the setting to `store.js`: read `data-model.md Spell check setting.wd-spellcheck` through `WD.pref` (on unless it is off), `WD.setSpellcheck(on)` to save it, and `WD.spellcheckOn()` to read it; export them on `WD`
- [x] T003 Add the rule from `contracts/field-rules.md` to `store.js`: `WD.applySpellcheck(root)` sets `spellcheck` on every text field, text area and editable area under `root` (prose true when on, technical `data-nospell` always false, everything false when off); skip checkboxes, number, date, password and file inputs
- [x] T004 Make `store.js` apply the rule when a page opens, when the setting changes, and to fields added later (a `MutationObserver` on the page body that handles only added nodes, so typing in a long note is not slowed)
- [x] T005 [P] Tests in `tests/spellcheck.test.js`: the setting defaults to on, is off only when `data-model.md Spell check setting.wd-spellcheck` says off, ignores an unreadable value, and changing it re-applies at once; saved text is identical with the setting on and off; the rule and the watcher do nothing harmful when the browser has no spell checker or no `MutationObserver` (FR-008); the setting is not part of the saved data or a backup

**Checkpoint**: the rule and setting work; no page is marked yet.

## Phase 3: User Story 1 - Notes (P1) MVP

**Goal**: misspellings are marked in notes, never in code.

**Independent Test**: type a misspelled word in a note: the editing area says check; in a code block and inline code it does not.

- [x] T006 [P] [US1] Test: the note editing area is checked, code blocks are not, inline code is not (`tests/spellcheck.test.js`, using the editor's output); also assert the notes block menu handler still returns early on Shift + right-click, so the system menu with suggestions shows
- [x] T007 [US1] Give the inline code element `spellcheck="false"` through the code mark in `note-editor/schema.mjs` (research R6); keep the code block setting in `note-editor/blocks.mjs`
- [x] T008 [US1] Make sure the notes editing area gets the rule: `note-editor/index.mjs` marks its root as prose and re-applies when a note is opened; the note title box in `Notes.dc.html` is prose, the filter notes box and collection name boxes are technical
- [x] T009 [US1] Document the Shift + right-click tip (research R3, `contracts/settings-control.md`): add it to `docs/USAGE.md` under Notes; do not change the block menu in `note-editor/index.mjs`

## Phase 4: User Story 2 - Doubts and answers (P1)

**Goal**: doubt text, answers and nudge text are checked; names are not.

**Independent Test**: type a misspelled word in the new doubt box and the answer box: checked. The "ask whom" field: not.

- [x] T010 [P] [US2] Test: new doubt, edit doubt, answer and nudge boxes are prose; "ask whom", edit "ask whom" and task pick are technical (`tests/spellcheck.test.js`)
- [x] T011 [US2] Mark the technical fields in `Doubts.dc.html` with `data-nospell` (people names, task pick, any id or number field); leave the prose fields unmarked

## Phase 5: User Story 3 - Tasks (P2)

**Goal**: task title, description, sub tasks and log text are checked; links, numbers and dates are not.

**Independent Test**: type a misspelled word in a task title and description: checked. Link, effort, impact and date fields: not.

- [x] T012 [P] [US3] Test: task title, description, sub task and log fields are prose; link, date, number and select fields are technical (`tests/spellcheck.test.js`)
- [x] T013 [US3] Mark the technical fields in `Task.dc.html` with `data-nospell` (link, dates, filters, tag and id fields); and the same for the Today page fields in `Main.dc.html` and the review fields in `Day.dc.html`

## Phase 6: User Story 4 - Canvas text (P2)

**Goal**: canvas text, shape and sticky text are checked; code, diagram source and technical fields are not.

**Independent Test**: edit a text object: checked. A code object and diagram source: not. Board and collection names, library and size fields: not.

- [x] T014 [P] [US4] Test: the canvas text editing box is prose; the code box, Mermaid and diagram source boxes, board and collection name boxes, library search and size fields are technical (`tests/spellcheck.test.js`)
- [x] T015 [US4] In `canvas-editor.js` make the text editing box (`cv-edit`) prose, keep `spellcheck="false"` on the code box, and add `data-nospell` to the name, size, zoom and search inputs it builds; in `Canvas.dc.html` mark the page's own fields

## Phase 7: User Story 5 - Reminder titles (P3, reserved)

- [x] T016 [US5] Write the rule into `contracts/field-rules.md` and add a test with a fake reminder title field (no reminders exist): a prose field named as a reminder title is checked (`tests/spellcheck.test.js`)

## Phase 8: The shared boxes and the setting

- [x] T017 [P] Check the quick capture and search boxes repeated on every page (`Main`, `Day`, `Task`, `Doubts`, `Notes`, `Canvas`, `Settings`, `Assistant`, `Archive` `.dc.html`): the capture text box is prose, "ask whom", the search box and the archive search box are technical; and the assistant chat box and question box in `Assistant.dc.html` are prose
- [x] T018 Add the labelled switch "Check spelling while typing" to `Settings.dc.html` per `contracts/settings-control.md`, with the two help lines, keyboard reachable, state announced; it calls `WD.setSpellcheck` and takes effect at once
- [x] T019 [P] Test: with the setting off every field in every page and the notes editor and canvas box says no (`tests/spellcheck.test.js`)

## Phase 9: Polish and cross-cutting

- [x] T020 [P] Add a test that fails when a new text field has no kind: every field in `*.dc.html` is either marked `data-nospell` or listed as prose in the test (`tests/spellcheck.test.js`)
- [x] T021 [P] Update `docs/USAGE.md`, `README.md` and `CHANGELOG.md` (what is checked, the setting, the Shift + right-click tip)
- [x] T022 [P] Add the "Spell check" section to `agent/coverage.json` with a reason (a screen-only feature) so the usage guide test passes
- [x] T023 Typing speed: type in a 20,000 word note with the setting on and off in a browser; the key-to-letter time with it on must be within 20% of off (spec SC-003); record both numbers (done in headless Chromium, which has no spell checker, so it measures our rule only: about 28-31 ms per key both on and off; the real checker must still be timed in the desktop app)
- [x] T024 Run `npm test`, `npm run build` and the quickstart in a browser: the field values change with the setting and no console errors appear; also check, as the constitution requires for anything people see or click, the Settings switch and the marked fields at 360 px wide, and the canvas text box with a side panel open, with nothing out of reach
- [ ] T025 Manual check in the desktop app on macOS and on Windows, with a throwaway storage folder (quickstart step 3), as a checklist with one line per item and platform so "not tried" is visible: marks, suggestions, add to dictionary and restart, network off, setting off, Shift + right-click in a note, and the computer set to a second language (FR-009: the checked language follows the computer); record what was not tried in the release notes

## Dependencies and order

- Phase 1, then Phase 2 (blocks everything).
- US1 (notes) and US2 (doubts) are P1 and independent of each other. US3 and US4 are P2 and independent. US5 is reserved.
- Phase 8 needs Phase 2. A field is prose unless marked, so nothing ships until every technical field is marked. T017 (shared boxes) is part of the build milestone; T011, T013, T015 (technical fields on Doubts, Task, Canvas) and T020 (the guard test) must also be done before release.
- Polish last. T025 needs a Mac and a Windows machine and cannot be done in this cloud session.

## Parallel examples

- After T005: T006, T010, T012 and T014 are tests in one file but different sections; the page edits T008, T011, T013 and T015 touch different files and run together.
- Polish T020 to T022 are independent.

## Implementation strategy

1. Build milestone (not a release): Phases 1 to 3 plus T017 and T018: the setting, notes marked correctly with code skipped, and the shared boxes marked. Do not ship yet: technical fields on Doubts, Task and Canvas would still be checked.
2. Add doubts (US2), then tasks (US3), then canvas (US4).
3. Release gate: T011, T013, T015 and T020 done, then docs and the desktop check (T025). Ship only after these.

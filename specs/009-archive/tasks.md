---

description: "Task list for the Archive feature"
---

# Tasks: Archive

**Input**: Design documents from `/specs/009-archive/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

**Tests**: Included. The constitution requires a test for any change to saving, migration or import, and a check in a running app for anything people see or click.

**Design**: items are moved into an `archive` list instead of being marked in place (`research.md` R1). Nothing needs filtering, so T007 became a check that no page still shows archived items.

**Fields**: `archivedAt`, `archivedBy` and `group` are defined in `data-model.md` under "Archive entry". Tasks cite them as `data-model.md Archive entry.<field>` and do not repeat the rules.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: US1 to US6 from spec.md

## Phase 1: Setup

- [x] T001 Create `tests/archive.test.js` with a fake data helper (tasks, plan entries, doubts, notes with sub pages, boards, both collection kinds) and add the file to the `test` script in `package.json`
- [x] T002 [P] Create `Archive.dc.html` as an empty page copied from the shell of `Doubts.dc.html` (same head script and sidebar)

## Phase 2: Foundational (blocks all stories)

- [x] T003 Add archive helpers to `store.js` per `contracts/archive-api.md`: `archive`, `archiveNow`, `unarchive`, `archivedItems`, `purgeArchived`, `archivedTask`, `taskRef`, exported on `WD`
- [x] T004 Validate on load and import in `store.js` (`migrate` and the import clean-up): drop an unreadable `data-model.md Archive entry.archivedAt`, reset an unknown `data-model.md Archive entry.archivedBy` to `user`, keep `data-model.md Archive entry.group` as a string; old data without these fields stays valid
- [x] T005 [P] Tests in `tests/archive.test.js`: old data opens unchanged, bad archive fields are cleaned, 100 archive/restore cycles lose nothing
- [x] T006 Add an "Archive" link to the sidebar of every page (`Main`, `Day`, `Task`, `Doubts`, `Notes`, `Canvas`, `Settings`, `Assistant`, `Archive` `.dc.html`) and the shared nav list in `store.js`; keep `tests/runtime.test.js` and `tests/workflow-pages.test.js` passing
- [x] T007 Check that no page, count, search, Today's plan or export shows archived items (they are in the archive list, not the normal ones), and that task numbers of archived tasks are not reused (`store.js`)

**Checkpoint**: archived items are invisible everywhere, and the helpers are tested.

## Phase 3: User Story 1 - Archive an item and keep it safe (P1) MVP

**Goal**: archive from each active view; nothing is deleted.

**Independent Test**: archive one item of each type; it leaves its view and is still in the data after reopening.

- [x] T008 [P] [US1] Tests: archiving each kind sets `data-model.md Archive entry.archivedAt` and `data-model.md Archive entry.archivedBy`, leaves content untouched, and leaves linked items in place (`tests/archive.test.js`)
- [x] T009 [P] [US1] Add an Archive action with an Undo toast on tasks in `Task.dc.html` and on plan entries in `Day.dc.html`
- [x] T010 [P] [US1] Add an Archive action with Undo on doubts in `Doubts.dc.html`
- [x] T011 [P] [US1] Add an Archive action with Undo on notes in `Notes.dc.html`
- [x] T012 [P] [US1] Add an Archive action with Undo on boards in `Canvas.dc.html` and `canvas-editor.js`
- [x] T013 [US1] Show "archived" beside a reference to an archived task in plan entries, doubts, boards and notes (`Day.dc.html`, `Doubts.dc.html`, `Canvas.dc.html`, `Notes.dc.html`, `Task.dc.html`), and keep the link to it working

## Phase 4: User Story 2 - Browse the Archive grouped by type (P1)

**Goal**: a page that lists archived items by type.

**Independent Test**: archive one of each type; each shows in its own group with a count; empty state when none.

- [x] T014 [US2] Build the Archive page in `Archive.dc.html` per `contracts/archive-page.md`: groups with counts, title, type, "Archived <age>", empty message, theme and narrow-window layout
- [x] T015 [P] [US2] Tests for `WD.archivedItems` grouping and ordering (`tests/archive.test.js`)
- [x] T016 [US2] Reserve the reminder group: listed only when reminders have items; rules and a test with a fake reminder only, no reminder feature (`store.js`, `tests/archive.test.js`)

## Phase 5: User Story 3 - Restore (P1)

**Goal**: restore returns an item to the active view, with the fallback when its place is gone.

**Independent Test**: archive and restore; content unchanged; a missing collection or parent gives the top-level fallback and a message.

- [x] T017 [P] [US3] Tests: restore brings content back unchanged; with a missing or archived collection or parent the item goes to top level or Unsorted and the message names it (`tests/archive.test.js`)
- [x] T018 [US3] Add Restore, with Undo and the fallback message toast, to rows in `Archive.dc.html`
- [x] T019 [US3] Add Delete permanently in `Archive.dc.html` with a confirmation, using `WD.purgeArchived`; extend the trash kinds in `store.js` for notes and collections so the deletion can be recovered, with a test

## Phase 6: User Story 4 - Search the Archive (P2)

**Independent Test**: type a word from an archived note; only matches remain, in groups; no match shows a message.

- [x] T020 [P] [US4] Tests: case-insensitive match on title and body, groups kept, and 1,000 items searched in under 1 second (`tests/archive.test.js`)
- [x] T021 [US4] Add a labelled search box and the "nothing found" message to `Archive.dc.html`

## Phase 7: User Story 5 - Archive a group (P2)

**Independent Test**: archive a collection with notes and a note with sub pages; all go and all return together.

- [x] T022 [P] [US5] Tests: a collection and its items share `data-model.md Archive entry.group`; restoring clears the whole group; an item archived earlier on its own is not pulled back; sub pages follow their parent (`tests/archive.test.js`)
- [x] T023 [US5] Archive for note collections in `Notes.dc.html` and board collections in `canvas-editor.js` and `Canvas.dc.html`, using the shared group id from `store.js`
- [x] T024 [US5] Carry sub pages with their parent note in `note-editor/tree.mjs` and `store.js`, with a test in `tests/note-tree.test.js`

## Phase 8: User Story 6 - Auto-archive later (P3, design only)

- [x] T025 [US6] Confirm `store.js` leaves room for a later rule: archiving accepts `by = 'auto'`, and a test shows an auto-archived task restores like any other (`tests/archive.test.js`). No setting or schedule is built.

## Phase 9: Polish and cross-cutting

- [x] T026 [P] Assistants do not see archived items (done by design) and the usage guide section is noted in `agent/coverage.json` (done). Archive and restore abilities for assistants are left for later
- [x] T027 [P] Archived items are part of the stored data, so backups and restore keep them; the Markdown export leaves them out (`store.js`, test)
- [x] T028 [P] (checked at 360 px wide: the Archive page and the Archive buttons on Today, Doubts, Tasks, Notes (page and sidebar) and the Canvas boards panel fit with no sideways scrolling; the Canvas menu, Boards and Layers icon buttons are 40 px on narrow windows and touch screens, 28 px otherwise (checked by their computed size, since the Layers and menu buttons only appear with groups or in some menus); keyboard use checked on the Archive page; not checked: dark mode, other widths) Keyboard and screen-reader labels for every new control; check narrow windows and open side panels
- [x] T029 [P] Update `docs/USAGE.md`, `README.md` and `CHANGELOG.md`
- [ ] T030 (partly done: `npm test` and `npm run build` pass and the main flows were tried in a browser; a throwaway desktop app run and Windows were not tried) Run `npm test`, `npm run build`, and the quickstart in `quickstart.md` in a running app with a throwaway storage folder; record anything not tried (for example Windows) in the notes
- [ ] T031 (partly done: the doubt answer, last board, collection state and sub page title fixes were confirmed in a browser, the title one also shown failing without the fix; the canvas move snap-back and Windows pinch zoom were not) Reproduce each of the six bugs from spec 008 in a running app, add tests where the repository allows, and note what could not be tried (the constitution's verification rule)

## Dependencies and order

- Phase 1, then Phase 2 (blocks everything).
- US1, US2, US3 are P1: US1 first (MVP), US2 needs US1 to have items, US3 needs US2's page.
- US4 and US5 need US2 and US3. US6 needs the foundation only.
- Polish last. T031 can run in parallel with anything.

## Parallel examples

- After T007: T008 to T012 touch different files and run together.
- US4 test T020 can be written while T018 and T019 are built.
- Polish T026 to T029 are independent.

## Implementation strategy

1. MVP: Phases 1 to 3 plus T014: archive an item and see it in the Archive.
2. Add restore and delete (US3), then search (US4), then groups (US5).
3. Finish with the agent, docs and the full verification pass (T030, T031).

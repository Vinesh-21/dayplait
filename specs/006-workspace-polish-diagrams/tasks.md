---
description: "Task list for Workspace Polish and Cleaner AI Diagrams"
---

# Tasks: Workspace Polish and Cleaner AI Diagrams

**Input**: Design documents from `/specs/006-workspace-polish-diagrams/` (plan.md, spec.md, research.md, data-model.md, contracts/data-migration.md, contracts/agent-diagrams.md, contracts/ui-behaviour.md, quickstart.md, checklists/data-safety.md)

**Tests**: Required. Constitution IV: a bug is reproduced by a failing test before it is fixed, a change to saving or migration comes with a test, and every visible change is tried in a running app (narrow window, dark mode, side panels open) using a throwaway data folder.

**Format**: `[ID] [P?] [Story] Description` (`[P]` = different files and no unfinished dependency).

**Data fields**: constrained fields are cited as `data-model.md` and `Entity.field`; the constraint itself lives only in `data-model.md`.

**Order**: phases follow the spec priorities, with one exception. US9 (library groups) is built before US8 (palette and library icons) because an icon on a diagram part is a library group (research R12).

## Phase 1: Setup

**Purpose**: Decide the open data points, and create the empty test files.

- [ ] T001 Open or link the GitHub issue that agrees the approach (the constitution's Development Workflow asks for one for anything larger than a small fix), list the twelve changes in it, link `spec.md` and `plan.md`, and put its link at the top of `plan.md`
- [X] T002 Resolve the data-safety checklist items that change the design (`checklists/data-safety.md` CHK006, CHK007, CHK011, CHK015 to CHK017, CHK021, CHK024) and record each answer in `spec.md` under Clarifications and in `research.md` (R1, R2, R3). Suggested answers: a copy `Backups/pre-collection-split-<stamp>.json` is kept before the first save after the split; an older copy of the app loses only the grouping of boards; the urgent backfill runs once ever (marker `urgentBackfill`), so a deleted backfilled task stays deleted; a task finished this visit stays in place until the page is next opened; `gs` is validated for board files and backups too. **Done 2026-12-10**: the answers are recorded in `spec.md` Clarifications and `research.md` R1 to R3. The data-safety checklist items stay with the reviewer.
- [X] T003 Update `data-model.md` for T002: add `urgentBackfill` (top level, number, `1` once the urgent backfill has run) and the "last activity" rule for older tasks, and update `contracts/data-migration.md` step 3 to run only while `urgentBackfill` is not `1` **Done 2026-12-10**.
- [X] T004 [P] Create empty test files `tests/collections-split.test.js`, `tests/browser/canvas-zoom-text.spec.js`, `tests/browser/notes-sidebar-resize.spec.js`, `tests/browser/tasks-older.spec.js`, `tests/browser/canvas-library-group.spec.js`, using the `page()`, `data()` helpers of `tests/helpers.js` and the fixtures in `tests/browser/support/`; add `tests/collections-split.test.js` to the `test` script in `package.json`
- [X] T005 [P] Add fixtures `tests/fixtures/pre-split-data.json` (a notes-only, a boards-only, a mixed, an empty and the `agent-diagrams` collection, 3 notes, 3 boards) and `tests/fixtures/urgent-plan.json` (3 unplanned plan items, one done, one carried over, plus 25 open and 5 done tasks)
- [ ] T006 In the running app find the "notes linked" message (the note count on a task card, `notesText` in `Task.dc.html` near line 504, and the Notes section of the task page) with a screenshot, confirm the reading in research R9 with the owner, and record the answer Do this first, because FR-004 and FR-005 rest on this reading.

---

## Phase 2: Foundational (blocks the stories)

**Purpose**: The pieces that several stories read: the display-settings helper, the migration scaffolding and the shared test helpers.

- [X] T007 Add a small `pref(key, fallback)` / `setPref(key, value)` pair to `store.js` that reads and writes the local settings keys in data-model.md "Local settings" (`wd-notes-side-w`, `wd-cv-zoom-sens`, `wd-cv-tpl-open`, `wd-tasks-older-open`), falls back when a value is missing, wrong in type or out of range, never throws when storage is unavailable, and is exported on `WD`
- [X] T008 [P] Test `pref`/`setPref` in `tests/data.test.js`: missing, wrong type, out of range, storage that throws
- [X] T009 In `store.js` add the empty `boardCollections` list to `makeSeed()` and to `LISTS`, so `migrate()` treats it as a list of objects like `collections` (data-model.md `boardCollections`)
- [X] T010 In `tests/helpers.js` add helpers `splitData(opts)` and `urgentData(opts)` that build data for the fixtures in T005, and one that opens it through `migrate()` and returns the result and the backups written

**Checkpoint**: nothing visible has changed; `npm test` still passes.

---

## Phase 3: User Story 1 - Canvas text never disappears while zooming (Priority: P1) 🎯 MVP

**Goal**: Text typed on the canvas is unchanged and visible through any zoom, including mid-edit (spec FR-009, SC-001; research R4).

**Independent Test**: Type text, zoom by wheel, buttons and shortcut, mid-edit and after, and read the board data and the drawn SVG: the text and its place are the same.

### Reproduce first (constitution IV)

- [X] T011 [US1] In `tests/browser/canvas-zoom-text.spec.js` write the failing reproduction: add a text element, then (a) zoom with Ctrl + wheel while the box is open, (b) zoom with `Ctrl +` and `Ctrl -` while it is open, (c) click the zoom buttons while it is open, (d) zoom after it is committed, at 10 %, 100 % and 400 %; after each, assert the element's text in the board data, that the edit box (when open) sits over the element's screen position at the new zoom, and that the text is present in the drawn SVG when not editing. Run it in chromium and webkit and record which of (a) to (d) fail
- [X] T012 [US1] Write the result of T011 into `research.md` R4 (which of the three suspected causes were confirmed, with the failing assertion), and correct R4 if the real cause is a different one

### Implementation

- [X] T013 [US1] In `canvas-editor.js` `P.startEdit` (around line 1279) stop caching the zoom in a local `z`; make `sizeIt` read `self.zoom` and `self.screen(...)` on every call for font size, width, height and position, and keep it as `ed.size`
- [X] T014 [US1] In `canvas-editor.js` call `this.editing.size()` (when `this.editing` exists) at the end of `P.setZoom`, in `P.fit`, and wherever the view is panned (`P.onWheel` pan branch and the hand tool and Space-drag handlers), so the box follows every change of view
- [X] T015 [US1] In `canvas-editor.js` make sure zooming and panning never commit an edit: the zoom buttons, the percentage button and the keyboard zoom keep focus in the box (`mousedown` default prevented on the bars while editing, or focus returned after the action), and `P.commitEdit` removes a `text` element only when the person left it empty by typing, never as a side effect of a view change
- [X] T016 [US1] If T011 shows text lost at extreme zoom (drawn too small, clipped, or skipped by culling), fix it in `P.draw`, `sceneSvg` or `fitText` in `canvas-editor.js` so a text element is always drawn at its true scale at 10 % and 400 %
- [X] T017 [US1] Make T011 pass in chromium and webkit; add a unit case to `tests/canvas.test.js` if any of the fixed logic (clamp, fit, text size) is pure
- [ ] T018 [US1] Try it in the running desktop app with a throwaway folder, at 340 px wide and in dark mode, as in `quickstart.md` section 1

**Checkpoint**: US1 alone fixes the data-loss bug and can ship.

---

## Phase 4: User Story 2 - Separate Notes and Canvas collections (Priority: P1)

**Goal**: Notes and Canvas have independent collections; earlier data is split by content with nothing lost (FR-006 to FR-008, SC-002; research R1; `contracts/data-migration.md`).

**Independent Test**: Open the earlier-version fixture; check where each collection lands; create, rename and delete on each page and confirm the other is unchanged.

### Tests first

- [X] T019 [P] [US2] In `tests/collections-split.test.js` write failing tests for every row of the table in `contracts/data-migration.md` (notes-only, boards-only, both, empty, `agent-diagrams`), a mixed file, a file with no collections, and a reference to an unknown id on each kind
- [X] T020 [P] [US2] In `tests/collections-split.test.js` write failing tests for idempotence (open twice, same result), a restore of a pre-change backup through the store's restore path, an unreadable data file (nothing written), and the `Backups/pre-collection-split-*.json` copy (written once, before the first save, not again)
- [X] T021 [P] [US2] In `tests/collections-split.test.js` write failing tests for `collectionUse(kind, id)` and `deleteCollection(kind, id)`: a same-id collection and its items on the other page are untouched, and a board cannot be moved into a collection that exists only in Notes (and the reverse)

### Implementation

- [X] T022 [US2] In `store.js` `migrate()` add the collection split in the order given in data-model.md "Migration rules" step 1, setting `collSplit` (`data-model.md` `collSplit`) and writing `boardCollections` (`data-model.md` `boardCollections`), run before the reference clean-up, and replace the single clean-up at lines 296 to 300 by the per-kind clean-up in step 2
- [X] T023 [US2] In `store.js` write the pre-split copy: when `migrate()` changed collections and a save is about to happen, call the existing backup path once to write `Backups/pre-collection-split-<stamp>.json` with the file as it was read, and never again once `collSplit` is `1`; keep it out of the browser-only (no desktop) path
- [X] T024 [US2] In `store.js` change `collectionUse` and `deleteCollection` (around lines 1478 to 1488) to take `(kind, id)` and act only on that page's list and items; change `agentCollection` to find or make `agent-diagrams` in `boardCollections`; update the `restoreItem` check for a board's collection to use `boardCollections`; update the exports at line 1536
- [X] T025 [US2] In `Canvas.dc.html` (lines 220 to 226) read, create, rename and move boards against `d.boardCollections` instead of `d.collections`; in `canvas-editor.js` check `moveBoardTo`, the collection list in the boards panel (around lines 1871 to 1950) and `delcoll` (line 2590) use only the collections the API gives, and pass `'boards'` to `collectionUse`/`deleteCollection`
- [X] T026 [US2] In `Notes.dc.html` (lines 367 to 376 and 590 to 591) pass `'notes'` to `collectionUse`/`deleteCollection`; keep the confirmation text and Unsorted behaviour
- [X] T027 [P] [US2] In `agent/abilities/canvas.js` make `boards_list` (lines 16 to 26), `addBoard` and any other use of `d.collections` read and write `d.boardCollections`; in `agent/abilities/notes.js` make sure notes still use `d.collections`; update `agent/coverage.json` if an ability's fields change
- [X] T028 [US2] Make T019 to T021 pass; add a browser case to `tests/browser/` that creates a collection in Notes and checks Canvas shows none, then the reverse, and deletes one on Canvas with its confirmation text
- [ ] T029 [US2] Try it in the running app with the fixture copied to a throwaway folder (`quickstart.md` section 2), check `Backups/`, and write in the pull request that an older copy of the app loses only board grouping

**Checkpoint**: US1 and US2 are the two P1 stories; together they are the safe minimum release.

---

## Phase 5: User Story 3 - Urgent tasks appear as Unplanned (Priority: P2)

**Goal**: Urgent work is a real task in the main list with a small Unplanned tag; earlier urgent items are backfilled once (FR-014, SC-003; research R2).

**Independent Test**: Add an urgent item on Today; find it once on Tasks with the tag; open the earlier fixture and find each old urgent item once.

- [X] T030 [P] [US3] In `tests/data.test.js` write failing tests: `addUnplanned` returns the plan item, creates one task with `unplanned` and `reason` (`data-model.md` `Task.unplanned`, `Task.reason`) and links them; the backfill creates one task per unplanned plan item with no task, none for carried-over copies, two for two same-titled items on different days, a done item becomes a done task, runs only while `urgentBackfill` is not `1`, and a backfilled task that is later deleted is not created again
- [X] T031 [US3] In `store.js` change `addUnplanned` (line 845) to call `addTask`, set `unplanned` and `reason` on the task (`data-model.md` `Task.unplanned`, `Task.reason`), set the plan item's `task`, and return the plan item; keep the plan item's own `unplanned` and `reason` so Today, Day and Review counts do not change
- [X] T032 [US3] In `store.js` `migrate()` add the urgent backfill (data-model.md step 3) before `carryOver`, gated by `urgentBackfill` (`data-model.md` `urgentBackfill`; it runs once only and sets the marker), numbering new tasks in date order through `nextTaskId`, and an item that already has a task only gets `unplanned: true` on that task
- [X] T033 [P] [US3] In `Task.dc.html` show a small "Unplanned" tag (existing pill style and tokens, readable in dark mode) on the board card (around line 488), the list row (line 115) and the detail page, only for tasks with `unplanned`
- [X] T034 [P] [US3] In `Main.dc.html` keep `addUnplanned` (line 333) working with the new return value and show a short confirmation that the task was also added to Tasks; check the Day page (`Day.dc.html` lines 213 to 249) and review counts are unchanged
- [X] T035 [P] [US3] In `agent/abilities/today.js` make `plan_unplanned_add` (line 46, which already calls `WD.addUnplanned`) return the new task's id and number in its result, and in `agent/abilities/tasks.js` make `tasks_list` return `unplanned`; cover both in `tests/agent-abilities.test.js`
- [X] T036 [US3] Make T030 pass; add a browser case to `tests/browser/workflow-today.spec.js`: add an urgent item, see it once on Tasks with the tag, mark it done on either page and see it done on both
- [ ] T037 [US3] Try it in the running app (`quickstart.md` section 3), including the earlier fixture, in narrow width and dark mode

---

## Phase 6: User Story 4 - Keep the Tasks page uncluttered (Priority: P2)

**Goal**: Completed tasks and open tasks beyond the 20 most recent collapse into "Older tasks (N)" on the same page (FR-015, FR-016, SC-004; research R3).

**Independent Test**: With 25 open and 5 done tasks, the page shows 20 and a button "Older tasks (10)"; opening it shows the rest; the choice is remembered.

- [X] T038 [P] [US4] In `tests/workflow-pages.test.js` write failing tests for `olderTasks(tasks, keep)`: 19, 20 and 21 open tasks, all done tasks included, ordering by last activity (latest log entry, else `createdAt`), a task with no log, equal times, and that the function changes nothing
- [X] T039 [US4] In `store.js` add the pure `olderTasks(tasks, keep)` (default 20) per research R3 and export it on `WD`
- [X] T040 [US4] In `Task.dc.html` take the Board and List views' tasks from `d.tasks` minus `olderTasks(...)` (lines 472 and the list code), keep a task finished during this visit in place until the page is next opened, and add the "Older tasks (N)" button with `aria-expanded` below both views, hidden when empty; its state is saved with `setPref('wd-tasks-older-open', ...)`
- [X] T041 [US4] In `Task.dc.html` give the Done column a short line with the hidden count and a control that opens Older tasks, and make a task opened from elsewhere (a note, a board, the sidebar, a plan item, a link) open the group and scroll to it
- [X] T042 [US4] In `tests/browser/tasks-older.spec.js` cover: 200 tasks (180 open, 20 done) for the count in SC-004 and 25 open and 5 done tasks for the rest, open and close, reload keeps the state, 5 tasks show no button, a done task dropped on Done stays until reload, a link to an older task opens it, and the total count never changes
- [ ] T043 [US4] Try it in the running app at 340 px and in dark mode (`quickstart.md` section 4)

---

## Phase 7: User Story 5 - Resizable Notes sidebar (Priority: P2)

**Goal**: The Notes sidebar widens by dragging its edge, floats above the notes at `z-index: 999`, and the width is remembered (FR-001 to FR-003, SC-005; research R8).

**Independent Test**: Drag, use the arrow keys, reload; at 859 px and below no handle.

- [X] T044 [US5] In `Notes.dc.html` add the width variable `--sw` to `.notes-side` (line 30) with `z-index: 999`, `width: var(--sw)` and the slot margin `min(0px, calc(288px - var(--sw)))` so a wider sidebar overlays the notes area without moving it; hide the handle and ignore the variable inside the `max-width: 859px` rule (line 34)
- [X] T045 [US5] In `Notes.dc.html` add the handle as a `role="separator"` button-like element with `aria-orientation="vertical"`, `aria-valuemin`, `aria-valuemax`, `aria-valuenow`, `tabindex="0"`, visible focus, pointer-event dragging with pointer capture, arrow keys of 16 px, Home and End for the limits, and Enter or double-click to reset to 288; limits 220 px to the smaller of 520 px and half the window
- [X] T046 [US5] In `Notes.dc.html` save the width with `setPref('wd-notes-side-w', ...)`, load it on start, and re-limit it on window resize so a width saved on a large screen cannot fill a small window
- [X] T047 [US5] In `tests/browser/notes-sidebar-resize.spec.js` cover drag to the limit, arrow keys, Home, End, reset, the notes area does not move, the sidebar is above the notes (stacking), reload keeps the width, the window made smaller re-limits it, no handle at 800 px, and the empty states (no notes, an empty collection, an empty note) still resize and stay readable
- [ ] T048 [US5] Try it in the running app with the collection list long and the sidebar collapsed and reopened (`quickstart.md` section 5), in dark mode

---

## Phase 8: User Story 6 - Canvas zoom controls and sensitivity (Priority: P2)

**Goal**: Zoom in and out buttons in the centered top bar and a sensitivity slider in the main menu (FR-010, FR-011, SC-006; research R5).

**Independent Test**: Use the buttons; move the slider and scroll; reload keeps the setting; 340 px still reaches the controls.

- [X] T049 [US6] In `canvas-editor.js` add `zoomSens` (default 1, range 0.25 to 3, read with `pref('wd-cv-zoom-sens', 1)`) and use it in `P.onWheel` (line 1713): `Math.exp(-ev.deltaY * 0.01 * zoomSens)`; keyboard steps stay at 1.2
- [X] T050 [US6] In `canvas-editor.js` `buildBars` (around line 986) add `zoomout` and `zoomin` buttons with `aria-label`s to the top bar beside the tools, `disabled` and marked at 10 % and 400 %; they use the existing `zoomin`/`zoomout` actions (line 2605); if the top bar does not fit at 340 px, put the two buttons in the More menu at that width
- [X] T051 [US6] In `canvas-editor.js` add the "Zoom sensitivity" row to the main (hamburger) menu: a labelled `input type="range"` (0.25 to 3, step 0.25) with its value shown; extend `openMenu` (line 1775) so an input inside the menu does not close it; save with `setPref`
- [X] T052 [P] [US6] In `tests/browser/canvas-state.spec.js` add cases: the buttons step the zoom and disable at the limits, a higher sensitivity zooms more for the same wheel event, the setting survives a reload, the slider can be used by keyboard, at the lowest and highest sensitivity, and at 340 px every control is reachable
- [ ] T053 [US6] Try it in the running app (`quickstart.md` section 6), including pinch on a trackpad on macOS; state in the pull request if it was not tried on Windows

---

## Phase 9: User Story 7 - Clean arrow routing in AI diagrams (Priority: P2)

**Goal**: An agent-drawn diagram has no arrow over or under a part it does not connect, arrows meet edges, and unroutable arrows are reported without moving parts (FR-017, FR-018, SC-007; research R10; `contracts/agent-diagrams.md`).

**Independent Test**: Draw a diagram with a part between two connected parts; `board_check` reports no `crosses-part` and `routing` is empty.

- [X] T054 [P] [US7] In `tests/diagram.test.js` write failing tests: a part between two connected parts, parts in a row with a link that skips one, a backward link, a loop on one part, two arrows on one side (spread, not overlapping), group frames (arrows not through a frame they do not belong to), arrows end at the edge and not inside a part, an unroutable layout (still draws, no part moved, arrow listed in `routing`), parts placed exactly in line, a fixed set of 10 sample diagrams (flows, sequences, data models) with no `crosses-part` and nothing in `routing` unless the layout truly allows no clear path (SC-007), and 300 parts with 600 connections in under 2 seconds
- [X] T055 [US7] In `diagram.js` write `routeConnectors(parts, groups, edges)` per research R10: obstacles grown by 12 px, a sparse grid from obstacle edges, an A* search that costs length, bends and shared segments, arrows routed longest first, ports spread along a side, and the least-crossing path when none is clear; it returns points and a `routing` list
- [X] T056 [US7] In `diagram.js` `build()` (around line 343) use the router's points for every arrow in place of the fixed side anchors, `via` midpoints and the bow, keep bound ends (`b0`, `b1`) on the part edges, and keep the loop shape for a connection from a part to itself
- [X] T057 [US7] In `diagram.js` make `draw()` return `routing` beside `problems`, and make `check()` report `crosses-part` only for an arrow that is also in `routing`; add a `routing(board)` function that computes it from a board as it is now
- [X] T058 [P] [US7] In `agent/abilities/canvas.js` return `routing` from `diagram_create`, `board_import`, `diagram_update` and `board_check`; in `agent/mcp.js` change the tool descriptions to tell an agent to read `routing` and fix what it lists
- [X] T059 [P] [US7] In `tests/agent-abilities.test.js` and `tests/mcp.test.js` cover `routing` in each result and the descriptions
- [ ] T060 [US7] Make T054 pass, then open three generated boards (a flow, a sequence, a data model) in the running app and look at them, including Mermaid import (`board_import`), at narrow width and in dark mode (`quickstart.md` section 7)

---

## Phase 10: User Story 9 - Library elements as distinct groups (Priority: P3)

**Goal**: A library item is placed as one group named after the item, with a distinct look and a Library mark, that behaves like any group (FR-012, SC-010; research R6). Built before US8.

**Independent Test**: Place an item; see one group with the item's name, a Library badge and a dashed outline; ungroup it.

- [X] T061 [P] [US9] In `tests/canvas.test.js` write failing tests: placing a library item makes one group (`g`) with `gn` set to the item's name (library title, then "Library item" as fallbacks), `gs` is `'library'` on every member (`data-model.md` element `gs`), a single-element item is grouped too, ungroup removes `g`, `gn` and `gs`, copy keeps `gs`, rename keeps `gs`, and `cleanEl` drops any `gs` value other than `'library'`, also for board files, backups and agent input
- [X] T062 [US9] In `canvas-editor.js` `P.insertConverted` (line 2495) give all placed elements one new `g`, set `gn` and `gs: 'library'` (`data-model.md` canvas element `gs`), and make `cleanEl` (and the code that clones, copies and ungroups at lines 679 to 727) keep, copy and remove them as described in data-model.md
- [X] T063 [US9] In `canvas-editor.js` (Layers panel around lines 2166 to 2197 and the group outline around line 1141) show a "Library" badge and a distinct icon on a library group's row, and a dashed accent outline when it is selected, using existing tokens, readable in dark mode and not relying on color alone
- [X] T064 [US9] In `canvas-editor.css` add the styles for the badge and the outline; check the layout at 340 px with the Layers panel open
- [X] T065 [US9] In `tests/browser/canvas-library-group.spec.js` cover placing by click and by drag, the badge and the name, the dashed outline, ungroup, move, delete, rename, and undo
- [ ] T066 [US9] Try it in the running app with one bundled library and one imported library (`quickstart.md` section 8)

---

## Phase 11: User Story 8 - Cohesive palette and library icons in AI diagrams (Priority: P3)

**Goal**: One fixed palette by role, and `library_list` with an optional `icon` on a part (FR-019 to FR-021, SC-008, SC-009; research R11, R12). Needs US9 and US7.

**Independent Test**: Ask for a diagram with a user, a service and a database: each kind has its own color and the user and database use library items when available.

- [X] T067 [P] [US8] In `tests/diagram.test.js` write failing tests: every palette name exists in the canvas theme, text on every fill has at least 4.5:1 contrast in light and dark, `role` and `section` accept only the allowed values with a "did you mean" hint, the default from `kind` still applies, and `note` no longer shares a color with `decision`
- [X] T068 [US8] In `diagram.js` replace `COLORS` (line 15) by the eight-role palette in data-model.md "Diagram palette", add `role` on parts and `section` on groups to `validate()`, and use them in `build()`, `buildSequence` and `buildModel`
- [X] T069 [P] [US8] In `tests/agent-abilities.test.js` write failing tests for `library_list`: paging, `query`, an empty library set, read-only mode, a result cap of 100, and ids of the form `lib:<file>:<index>`
- [X] T070 [US8] In `agent/abilities/canvas.js` add the read ability `library_list` per `contracts/agent-diagrams.md`, reading the bundled `libraries/` files and the person's Libraries folder through the host's existing file access; add it to the abilities list and to `agent/coverage.json`; if the host cannot reach the folder without a new command, add that command to `src-tauri/src/io.rs` with a `cargo test` and a safe-name check
- [X] T071 [US8] In `diagram.js` add the optional `icon` on a part: resolve an id or a name (the existing `near()` helper gives the hint), convert through `fromExcalidraw` and `cleanEl`, build the part as a library group (US9) with the label under the picture, attach arrows to the group's outer box so the router sees one obstacle, and fault with a hint for an unknown icon or an item with nothing drawable
- [ ] T072 [P] [US8] In `tests/diagram.test.js` and `tests/agent-abilities.test.js` cover `icon` by id, by name, unknown (fault, nothing drawn), no libraries present, an item with only images, and a hostile item (script text in a name, an SVG with an event handler) cleaned as an imported file is
- [X] T073 [P] [US8] In `agent/mcp.js` and `docs/` (the agent page of `docs/USAGE.md`) describe `role`, `section`, `icon`, `library_list` and `routing` in plain words, and run `npm run build:agent` so `dist-agent` matches
- [ ] T074 [US8] Open generated diagrams that use icons and roles in the running app, in light and dark, measure how many of the 10 sample diagrams from T054 that have a matching library item use it (SC-009), and note in the pull request what was not tried (`quickstart.md` section 7)

---

## Phase 12: User Story 10 - Templates collapsed by default (Priority: P3)

**Goal**: The Templates section starts collapsed and toggles open (FR-013; research R7).

**Independent Test**: Open the boards panel: Templates is closed; toggle and reload.

- [X] T075 [US10] In `canvas-editor.js` (line 1910) wrap the Templates heading and rows in a button with `aria-expanded`, collapsed by default, showing the count ("Templates (N)"), with its state saved through `setPref('wd-cv-tpl-open', ...)`; a board panel with no templates shows the empty note as before
- [X] T076 [P] [US10] In `tests/browser/canvas-state.spec.js` add: closed on first open, opens and closes, reload keeps the state, and a keyboard user can toggle it

---

## Phase 13: User Story 11 - One-line linked note reference (Priority: P3)

**Goal**: The note count is replaced by one line with the linked note's title (FR-004, FR-005; research R9).

**Independent Test**: Link a note to a task; the card shows one line with the title, `+N` for more, and the line opens the note.

- [X] T077 [US11] In `Task.dc.html` replace the count with one line `↗ <first linked note title>` plus `+N` when more, ellipsized on one line without changing the card height, with an accessible name, opening the note when activated, and "Untitled note" for an empty title; handle a linked note that no longer exists
- [X] T078 [P] [US11] In `tests/browser/lite-page-top.spec.js` (line 190) update the existing test of notes on a task, and add cases for one, several, a long title, an untitled note and a deleted note, and the empty states (no notes, an empty collection)
- [X] T079 [US11] Make sure the old wording is gone from every page and from `docs/USAGE.md` (search for "notes linked" and for the old count text), and try it at 340 px and in dark mode

---

## Phase 14: Polish and Cross-Cutting

**Purpose**: Release gates (constitution IV and "Development Workflow").

- [X] T080 [P] Update `docs/USAGE.md` for each visible change (sidebar handle, zoom buttons and sensitivity, library groups, Templates, older tasks, Unplanned tag, separate collections, the agent's `role`, `icon`, `library_list` and `routing`)
- [X] T081 [P] Add the changes to `CHANGELOG.md` and write the release note that says an older copy of the app opens split data and loses only the grouping of boards
- [X] T082 Run `npm test`, `npm run build`, `cargo test --locked --manifest-path src-tauri/Cargo.toml` and `npx playwright test`, and fix what fails
- [X] T083 Run `python3 scripts/check-licences.py` (or the repository's licence check) and confirm `THIRD-PARTY-NOTICES.md` is unchanged because no dependency was added
- [ ] T084 Walk through all of `quickstart.md` in the desktop app with a throwaway folder, at 340 px and in dark mode, and list in the pull request everything not tried, including SC-010 (a test with first-time users, which is not done in code) (Windows trackpad, Windows installer on migrated data)
- [ ] T085 Re-read `checklists/data-safety.md` against the final spec and tick the items that now pass; list any left open in the pull request
- [ ] T086 State in the pull request what was checked and how (constitution "A pull request states what changed, why, and how it was checked")

---

## Dependencies and Order

- **Phase 1** then **Phase 2** first. Phase 2 blocks every story. The issue (T001) is opened and the two decisions (T002, T003) are recorded before any code.
- **US1** and **US2** (P1) are independent of each other and of the rest. Do US1 first (it is a bug fix), then US2.
- **US3** needs T010 (helpers). **US4** needs T007 (`pref`). **US5**, **US6**, **US10** need T007. **US3** and **US2** both change `migrate()` in `store.js`: do T022 to T024 before T031 to T032, or one person does both.
- **US7** is independent of the other stories. **US9** needs T007 only. **US8** needs **US7** (router) and **US9** (library group).
- **US11** needs T006 (finding the message), which is in Phase 1 because it confirms a reading the spec rests on.
- **Phase 14** last.

Within a story: tests first and failing, then implementation, then the browser test, then the try-out.

### Parallel opportunities

- Phase 1: T004 and T005.
- Phase 2: T008 with T009.
- US2: T019 to T021 together, then T027 with T025 and T026 (different files).
- US3: T030, T033, T034, T035 once T031 and T032 exist.
- Across stories after Phase 2: US1, US5, US6, US7 and US9 touch different files (`canvas-editor.js` is shared by US1, US6, US9 and US10, so those four are done one after another).
- Phase 14: T080 and T081.

## Implementation Strategy

1. **MVP (safe minimum):** Phases 1 to 4 (US1 and US2). This fixes the data-loss bug and separates the collections, and it can be released alone.
2. **Next:** US3, US4 (tasks), then US5, US6 (page controls). Each can ship by itself.
3. **Then diagrams:** US7, then US9, then US8.
4. **Last:** US10, US11, and the polish phase.

Counts: 86 tasks. Setup 6, Foundational 4, US1 8, US2 11, US3 8, US4 6, US5 5, US6 5, US7 7, US9 6, US8 8, US10 2, US11 3, Polish 7 (T080 to T086).

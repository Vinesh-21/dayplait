---

description: "Task list for the Arrow Data Model"
---

# Tasks: Arrow Data Model

**Input**: Design documents from `/specs/011-arrow-data-model/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/arrow-format.md

**Tests**: Included. The constitution requires verification before shipping, and this feature changes people's saved boards.

**Fields**: the fields are defined in `data-model.md` under "Arrow element" and "End record". Tasks cite them as `data-model.md <Entity>.<field>` and do not repeat the rule.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: US1 to US3 from spec.md

## Phase 1: Setup

- [x] T001 Create `tests/fixtures/arrows-old.json`: one board, in the format of before this change, with an arrow floating on two objects, one fixed at a spot (`{id,u,v}`), one free, one curved with `cp` and `bow`, one with three middle points, one with text and arrowheads, one on a rotated object, and an old `board.links` connector
- [x] T002 Create `tests/arrow-model.test.js` that loads `canvas-editor.js` as `tests/canvas.test.js` does and exposes the new functions for testing; add the file to the `test` script in `package.json`
- [x] T003 Save a reference of the old behaviour before any change: in `tests/arrow-model.test.js` compute and store (in the fixture file) the drawn tip, bend and curve positions of every fixture arrow with the current code, so later tests compare against what was drawn before (SC-001); also time `cleanBoard` plus one `settle` on a generated 2,000-arrow board and store that baseline for T020 (SC-005)

## Phase 2: Foundational (blocks all stories)

- [x] T004 Add the format section to `canvas-editor.js` (next to `settle`, `loosen`, `rebind`): a function that builds `data-model.md Arrow element.ends` and `data-model.md Arrow element.bends` from `data-model.md Arrow element.pts` (at least two points), `b0`, `b1` per the conversion table in `data-model.md`, and the reverse (old fields from new), both without changing anything they do not name
- [x] T005 Add the fingerprint rule from research R3 in `canvas-editor.js`: compute `data-model.md Arrow element.lf` from `pts`, `b0`, `b1`, `cp`, `bow`; one function `syncArrow(e)` applies "old fields edited: they win; else new fields edited: they win; else nothing" and refreshes `lf`; it returns true only when it changed something
- [x] T006 Add repair to `canvas-editor.js` `cleanEl()`: an end's `data-model.md End record.to` must name another holdable object on the board (else the end becomes free where drawn); `data-model.md End record.kind` must be one of the three (else free); `data-model.md End record.face` is kept only on an `edge` end and only as true; `data-model.md End record.u` and `data-model.md End record.v` are clamped to 0 to 1; `data-model.md End record.x` and `data-model.md End record.y` must be numbers; `data-model.md Arrow element.bends` keeps only number pairs and at most 50, dropping from the end; call `syncArrow` after repair
- [x] T007 [P] Tests in `tests/arrow-model.test.js` for T004 to T006: conversion of each fixture arrow gives the expected end kinds and bends; converting twice changes nothing (FR-004); the reverse gives back the same old fields; both-forms-disagree cases for each side of the rule, and the case where both were edited since the last sync (the old fields win, research R3); bad data (unknown kind, missing object, self attachment, text bend, 60 bends, `u` of 5) is repaired and the arrow count is unchanged (FR-009, SC-006)

**Checkpoint**: arrows convert and repair; nothing in the editor uses the new fields yet.

## Phase 3: User Story 1 - Existing boards look the same (Priority: P1) MVP

**Goal**: every old board opens, draws and saves identically.

**Independent Test**: open the fixture board and compare with the reference from T003.

- [x] T008 [US1] Call the conversion when a board is set or reloaded (`setBoard`, `reload`, and the backup, import and agent paths that already call `cleanBoard`) so every arrow has `ends`, `bends` and `lf` on load, in `canvas-editor.js`
- [x] T009 [US1] Call `syncArrow` for every arrow at the end of `settle()` in `canvas-editor.js`, so edits made by the existing drawing and dragging code reach the new fields; keep the early return for arrows with no attachment cheap (research R10)
- [x] T010 [P] [US1] Tests: every fixture arrow's drawn positions equal the T003 reference within half a pixel after load; open, save and open again gives the same text; `board.links` connectors still draw and still convert when clicked; arrow counts match (SC-001, SC-002, SC-006)
- [x] T011 [P] [US1] Test: a backup file and an Excalidraw import with arrows (the existing sample in `tests/`) load, convert and look the same (FR-004)
- [x] T012 [US1] Look at it in a running app: Playwright on the Vite server, open the fixture board, screenshot, reload, screenshot, and compare the two images; record the result in `quickstart.md` step 3 (done: the page's SVG and the PNG screenshot are byte-identical to the previous code's, before and after a reload)

## Phase 4: User Story 2 - Arrows follow their objects (Priority: P1)

**Goal**: moving, resizing, rotating, deleting, copying and undoing give the right ends, and bends stay put.

**Independent Test**: attach arrows of each kind to a shape and run each operation.

- [x] T013 [US2] Extend `settle()` in `canvas-editor.js` so an `edge` end with `data-model.md End record.face` keeps turning towards its next point, an `edge` end without it and a `spot` end keep their `u`, `v` on the object's box (also for a rotated object), a `free` end never moves, and bends never move when only an object moves; a deleted object turns its end into a free end where it was, and nothing is re-attached later (FR-005, FR-006)
- [x] T014 [US2] Keep `loosen()` and `rebind()` (`canvas-editor.js`) correct for the new fields: moving an arrow alone releases its ends, moving it with its objects keeps them; a copied arrow keeps an end only when its object was copied too, and `ends` point at the copies (FR-007, FR-008)
- [x] T015 [P] [US2] Tests: move, resize, rotate and delete an object with each end kind attached; bends unchanged after an object move; move the arrow alone; archive a board and restore it (every arrow unchanged, nothing re-attached, FR-006); copy with and without the object; paste; duplicate; undo and redo of each (at least 20 cases, SC-003)
- [x] T016 [P] [US2] Test: a board where an arrow's two ends are on the same object, on an object inside the other, on a group member, and on a resized-to-zero object does not fail and keeps the arrow

## Phase 5: User Story 3 - Free ends, inside spots and bends can be stored (Priority: P2)

**Goal**: the new form round-trips through everything.

**Independent Test**: write arrows in the new form only, then save, reload, export, import and restore.

- [x] T017 [US3] Make arrows written in the new form only (no old fields, as the contract shows) load: build `data-model.md Arrow element.pts` (at least two points), `b0`, `b1` from `ends` and `bends` in `cleanEl` and keep them in step in `settle` (FR-013)
- [x] T018 [P] [US3] Tests: arrows with edge, spot and free ends and zero, one, three, ten and 50 bends round-trip through save and reload, export and import, copy and paste, and undo with ends, kinds and bend order unchanged (SC-004); the assistant's read of the board still lists the arrows (FR-010)
- [x] T019 [P] [US3] Test the older app (research R9, SC-007): run the previous release's `canvas-editor.js` (`git show` of the commit before this feature) over a board written by the new code and check every arrow is still there at the same place and still has its extra fields; if it strips them, record which and put it in the release notes (done: the previous code keeps `ends`, `bends` and `lf`, draws every arrow identically, and a move made in it is picked up correctly by this version; the test reads that code with `git show 11f4b79:canvas-editor.js` and skips if git history is not available)

## Phase 6: Polish and cross-cutting

- [ ] T020 [P] Performance: generate a 2,000-arrow board in `tests/arrow-model.test.js`, time `cleanBoard` plus one `settle` and compare with the baseline recorded in T003, and in the browser drag an attached shape; record both numbers; if slower, sync only changed arrows (SC-005)
- [ ] T021 [P] Document the stored form from `contracts/arrow-format.md` in `docs/USAGE.md` (for people who write boards by hand or from an assistant), add the header comment in `canvas-editor.js`, add the format to any assistant-facing board notes under `agent/` (if none exist, say so in the changelog), add a `CHANGELOG.md` entry that says there is no visible change and what was and was not tried, and update `agent/coverage.json` if a heading is added (FR-011)
- [ ] T022 Run `npm test`, `npm run build` and `quickstart.md` steps 3 to 5 in a browser; check there are no console errors; state anything not tried (the desktop app on Mac and Windows) in the release notes

## Dependencies and order

- Phase 1 then Phase 2 (blocks everything). T003 must run before any change to drawing code so the reference comes from the old behaviour.
- US1 (T008 to T012) first: it makes the conversion run everywhere. US2 and US3 need it.
- US2 and US3 are independent of each other after US1; T013 and T017 both edit `settle()`, so do them in order.
- T019 needs the commit before this feature available in git history.
- Polish last.

## Parallel examples

- After T006: T007 (tests) with T008 (wiring) in different files.
- T010, T011 together; T015, T016 together; T018, T019 together; T020, T021 together.

## Implementation strategy

1. MVP: Phases 1 to 3. The conversion runs on every load and change, and old boards are proven identical. This is safe to ship alone, because the new fields only add data.
2. Add US2 (the end kinds follow their objects), then US3 (new form only, older app check).
3. Finish with performance, docs, and the running-app check.

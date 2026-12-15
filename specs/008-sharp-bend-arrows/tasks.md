---
description: "Task list for Sharp-Bend Arrows"
---

# Tasks: Sharp-Bend Arrows

**Input**: Design documents from `/specs/008-sharp-bend-arrows/` (plan.md, spec.md, research.md, data-model.md, contracts/ui-behaviour.md, contracts/data-format.md, quickstart.md)

**Tests**: Required. Constitution IV: a change to saving or import comes with a test, and every visible change is tried in a running app on a throwaway data folder, in the smallest window, with side panels open, and with touch emulation.

**Format**: `[ID] [P?] [Story] Description` (`[P]` = different files and no unfinished dependency).

**Data fields**: constrained fields are cited as `data-model.md` and `Entity.field`; the rule lives only in `data-model.md`. Here: `data-model.md` `Arrow path.pts`, `Arrow path.cp`, `Arrow path.bow`, `Arrow path.smooth`.

**Code**: all editing code is in `canvas-editor.js` (one file, so tasks that edit it are not marked `[P]` against each other). New pure helpers are exposed on `WDCanvas._t` so `node --test` can reach them, as `bindingAt` and `settle` are.

**Order**: US1 (add), US2 (move, remove, keys) and US3 (keep, ends) are all P1 and build on each other in that order; US4 (P2) checks that everything else still works.

## Phase 1: Setup

- [ ] T001 [P] Create empty `tests/bends.test.js` (loads `canvas-editor.js` in a `vm` context like `tests/arrows.test.js`) and `tests/browser/canvas-bends.spec.js`, and add `tests/bends.test.js` to the `test` script in `package.json`
- [ ] T002 [P] Add fixture `tests/fixtures/bent-boards.json`: one board with a free arrow with 2 bends, an arrow tied to two rectangles with 1 bend, a plain line with 1 bend, a two-point arrow with `cp` and `bow`, an Excalidraw-style arrow with `smooth` and 4 points, an arrow with 60 points, and a pen stroke

---

## Phase 2: Foundational (blocks every story)

- [ ] T003 Spike (research R8): in `tests/agent-abilities.test.js` add a failing-or-passing test that draws a diagram, bends one arrow by hand (extra point in `pts`), then runs `diagram_update` without touching that arrow's parts and checks its points are unchanged; record the result in `research.md` R8. If the points are lost, add a task T0xx to keep points for arrows whose parts did not move (in `diagram.js`)
- [ ] T004 [P] Add pure helper `lineHit(e, x, y, tol)` to `canvas-editor.js`: the nearest point on the path of a line or arrow (`{ seg, x, y }`) or null, using `distSeg`; export on `WDCanvas._t`
- [ ] T005 [P] Add pure helpers `bendNear(e, x, y, tol)` and `bendRemove(e, i)` to `canvas-editor.js` per `data-model.md` Operations; `bendRemove` refuses the first and last point and recalculates `w`, `h` from `data-model.md` `Arrow path.pts`; export on `WDCanvas._t`
- [ ] T006 Add pure helper `bendInsert(e, x, y)` to `canvas-editor.js`: inserts after the nearest piece, clears `cp`, `bow` and `smooth` (`data-model.md` `Arrow path.cp`, `Arrow path.bow`, `Arrow path.smooth`), recalculates `w`, `h`, returns the new index or -1 at 50 bends (`data-model.md` `Arrow path.pts` editing limit); export on `WDCanvas._t`
- [ ] T007 [P] In `tests/bends.test.js` test T004 to T006: nearest piece chosen, point inserted in order, `cp`/`bow`/`smooth` cleared, limit returns -1 at 52 points, ends never removed, last bend removal leaves 2 points
- [ ] T008 In `cleanEl` in `canvas-editor.js` keep at most 5000 points per line, arrow or pen element (`data-model.md` `Arrow path.pts`); leave `cp`, `bow` and `smooth` untouched on load; add a test to `tests/bends.test.js` (60 points kept, 6000 points cut to 5000, a non-pair dropped, an old file with `cp` and several points unchanged)

**Checkpoint**: helpers and tests pass; nothing visible yet.

---

## Phase 3: User Story 1 - Add a bend by clicking the arrow (Priority: P1) 🎯 MVP

**Goal**: click the line of a selected arrow or line and a bend appears; the arrow is drawn as straight pieces with sharp corners.

**Independent Test**: draw an arrow, select it, click the middle of its line: a bend handle appears; drag it and the arrow is two straight pieces with a corner.

- [ ] T009 [US1] In `P.handles` in `canvas-editor.js` return one round handle per inner point (`id` `b<i>`, `bend: true`) for a single selected line or arrow, and return the curve handle (`cp`) only when the path has exactly two points; draw bend handles in `P.draw` (accent fill, ringed when chosen) beside the existing handle drawing
- [ ] T010 [US1] In `P.onDown` (`canvas-editor.js`), after the handle check and before `topHit`, when exactly one line or arrow is selected and was already selected before this press, remember a pending add `{ el, x, y }` if the press is on its line (`lineHit`, tolerance 4 / zoom) and more than 14 / zoom from an end or bend; leave the existing move behaviour for a press that moves
- [ ] T011 [US1] In `P.onUp` (`canvas-editor.js`), when a pending add exists and the pointer moved less than 4 px, call `snap()` then `bendInsert`, `settle`, `changed()`, choose the new bend, redraw; at the limit call `toast('An arrow can have up to 50 bends.')` and add nothing
- [ ] T012 [US1] Make the second press of a double-click undo a bend the first click just added: in `P.onDown`, before calling `onDbl`, if `this.justBent` is set and recent, restore the previous points (`hist().past.pop()` style used by the eraser) and clear it; then `onDbl` edits the label as today (research R3)
- [ ] T013 [US1] Show the add hint: in `P.onMove` (`canvas-editor.js`) with a single line or arrow selected and no drag, set `this.hint` to the `lineHit` point when over its line and not near a point, and draw a small dot there in `P.draw`; set the pointer to `copy` over it and `grab` over a bend (FR-012, FR-017)
- [ ] T014 [P] [US1] In `tests/browser/canvas-bends.spec.js` add: unselected arrow click only selects (scenario 3), click beside the line adds nothing (scenario 4), click on the selected line adds a bend at that spot, a second click on a piece adds another in order, click near an end adds none, 51st bend shows the message and adds none, double-click on the line still edits the label with no bend left behind, a curved arrow loses its curve on the first bend and Undo brings it back
- [ ] T015 [US1] Try it in the running app on a throwaway data folder, chromium and webkit; fix what the checks in T014 do not catch

**Checkpoint**: bends can be added and are drawn sharp. Release-worthy as a first step (a bend can already be dragged through the end handle's neighbours only after US2, so ship US1 and US2 together).

---

## Phase 4: User Story 2 - Drag, remove and keyboard-edit bend points (Priority: P1)

**Goal**: move a bend and watch both pieces follow; remove one; do all of it without a mouse; Escape and Undo work.

**Independent Test**: add two bends, drag one (neighbours follow), remove one, remove the last (single straight arrow), then do the same with keys only.

- [ ] T016 [US2] In `P.onDown` (`canvas-editor.js`) a press on a bend handle calls `snap()` and starts `drag = { kind: 'bendpt', el, i, orig: copy of pts, moved: true }` and chooses it; a click on the handle without movement keeps the choice only
- [ ] T017 [US2] In `P.onMove` handle `kind: 'bendpt'`: set `pts[i]` to the grid-snapped pointer (`this.sn`), with Shift held align to a neighbour as in research R7 via a new pure helper `bendSnap(e, i, x, y, tol)` (exported on `WDCanvas._t`), recalculate `w`, `h`, call `settle` so tied ends float toward the new neighbour, redraw
- [ ] T018 [US2] In `P.onUp` treat `kind: 'bendpt'` like `ep`: `changed()`; in the `Escape` branch of `P.onKey` restore `orig` points when the drag was a `bendpt` and do not leave an undo step
- [ ] T019 [US2] In `P.onDbl` (`canvas-editor.js`), before label editing, a double-click on a bend handle removes that bend (`snap()`, `bendRemove`, `settle`, `changed()`)
- [ ] T020 [US2] Add keyboard handling in `P.onKey` for a single selected line or arrow, placed before the tool-letter lookup: `[` and `]` choose the previous and next point, `B` adds a bend (after the chosen point, else on the longest piece), arrow keys and Shift+arrow keys move a chosen bend (one undo step per 600 ms burst as the existing nudge does), `H` and `V` align the chosen bend horizontally or vertically with the previous point, `Delete` and `Backspace` remove a chosen bend (otherwise delete the arrow as today), `Escape` clears the choice; a chosen end can be selected but not removed
- [ ] T021 [US2] Add **Add bend** and **Remove bend** buttons to the properties panel in `P.renderPanel` (`canvas-editor.js`) for a single line or arrow, with `aria-label`s "Add a bend to this arrow" and "Remove the chosen bend" (disabled with no bend chosen), wired to the same code as `B` and `Delete` through `data-act`; hide the curve control when the path has bends
- [ ] T022 [US2] Document the new keys in `P.showHelp` (`canvas-editor.js`) and the Canvas keys table in `docs/USAGE.md`, including that `H` and `V` align only while a bend is chosen
- [ ] T023 [P] [US2] In `tests/bends.test.js` test `bendSnap`: aligns x or y within the tolerance, both axes give an exactly axis-aligned piece, nothing happens beyond the tolerance, a path with one bend uses the two ends as neighbours
- [ ] T024 [P] [US2] In `tests/browser/canvas-bends.spec.js` add: drag moves a bend and both pieces follow, Shift aligns, Escape restores, Undo and Redo, double-click removes, Delete with a bend chosen removes only the bend and with none removes the arrow, the whole keyboard flow (`]`, `B`, arrow keys, `H`, `V`, `Delete`, `Escape`), the panel buttons (including the `aria-label`s and the disabled state), and the same with the touch projects using the buttons
- [ ] T025 [US2] Try it in the running app: narrowest window, side panels open, touch emulation, light and dark; check the focus ring on the panel buttons and the 18 px hit target at zoom 25 percent and 400 percent

**Checkpoint**: US1 and US2 together are the usable feature.

---

## Phase 5: User Story 3 - Bends are kept and work with free and tied ends (Priority: P1)

**Goal**: bends survive reload, backup, export and import, copy and paste, and moving tied objects; free ends work like any other.

**Independent Test**: draw a free arrow, add two bends, reload: same shape. Tie an arrow to two boxes, add a bend, move a box: the end follows and the bend stays.

- [ ] T026 [P] [US3] In `tests/arrows.test.js` add: `settle` with a held end and two bends floats the end toward its neighbouring bend and leaves the bends untouched; `loosen` and `rebind` keep `pts`; a free arrow keeps its bends when an end is re-tied
- [ ] T027 [P] [US3] In `tests/canvas.test.js` add: `tests/fixtures/bent-boards.json` through `cleanBoard`, the board JSON export and import, and the Excalidraw export and import comes back with the same points; the 60-point arrow and the `smooth` four-point arrow and the `cp` arrow are unchanged by load (`data-model.md` `Arrow path.pts`, `Arrow path.cp`, `Arrow path.smooth`)
- [ ] T028 [US3] Check copy, paste, duplicate, group, ungroup and align in `canvas-editor.js` carry `pts` whole (they deep-copy elements); fix any place that rebuilds a line from only its two ends, and add the matching case to `tests/browser/canvas-bends.spec.js`
- [ ] T029 [US3] Check dragging one end (`kind: 'ep'`) and the resize handles keep bends in place and scale them correctly; fix `P.onMove` in `canvas-editor.js` if the start end drags change the inner points, and add the case to `tests/browser/canvas-bends.spec.js`
- [ ] T030 [P] [US3] In `tests/browser/canvas-bends.spec.js` add: reload keeps bends (free and tied), a backup restore keeps them, moving a tied box keeps bends and the end follows, a plain line gets the same behaviour
- [ ] T031 [US3] Try it in the running app: free arrow, one end tied, both ends tied, Excalidraw file with bends, restore from Backups; state in the pull request what was not tried (real touch hardware, installed Windows app)

---

## Phase 6: User Story 4 - Everything about the arrow still works with bends (Priority: P2)

**Goal**: labels, arrowheads, dashes, colour, select, erase and export all follow the bent path.

**Independent Test**: bend an arrow twice, add a label, dashed line, heads at both ends; see all follow the bent path; erase and export a picture.

- [ ] T032 [US4] Guard the arrowhead direction in `renderEl` (`canvas-editor.js`): use the last point that differs from the end, so a zero-length last piece still points along the arrow; add a unit test with two bends stacked on the end in `tests/arrows.test.js`
- [ ] T033 [P] [US4] In `tests/browser/canvas-bends.spec.js` add: a label stays at the middle of the bent path after a bend is dragged, dashed and colour apply along the path, box-select and eraser over any piece take the whole arrow, and the exported picture shows the corners (compare the path `d` has straight `L` commands only for a bent arrow with no `cp`)
- [ ] T034 [US4] Try it in the running app against story 4 scenarios 1 to 5

---

## Phase 7: Polish & Cross-Cutting

- [ ] T035 [P] Update `docs/USAGE.md` Canvas section: how to add, move and remove bends, the keys, Add bend and Remove bend, the 50-bend limit, that a curved arrow loses its curve when bent
- [ ] T036 [P] Update `CHANGELOG.md` under Unreleased: Added (bends on arrows and lines, keys, panel buttons), Changed (a curved arrow becomes straight pieces when bent)
- [ ] T037 Performance check (SC-005): a board of 300 items with one arrow of 50 bends, drag a bend; record the redraw time in `research.md`; if it is visibly slow, limit redraw to the changed element
- [ ] T038 Run `npm test`, `npm run build`, `npx playwright test --trace off` and `cargo test`; run `python3 scripts/check-licences.py` (no dependency changed, so no notices change) and walk `quickstart.md` end to end on a throwaway data folder
- [ ] T039 State in the pull request what was not checked (real touch hardware, the installed Windows app, screen readers) per constitution IV

---

## Dependencies & Execution Order

- Phase 1 then Phase 2 (T003 first; T004 to T006 then T007 and T008).
- US1 needs Phase 2. US2 needs US1 (handles and selection). US3 needs US2 for the tied-end float during a drag; its tests T026 to T027 can start after Phase 2. US4 needs US1.
- Within `canvas-editor.js` tasks run in order; tests in other files are `[P]`.

```text
Phase 1 ─▶ Phase 2 ─▶ US1 ─▶ US2 ─▶ US3 ─▶ Polish
                         └──▶ US4 ──────▶ Polish
```

## Parallel Examples

- Phase 1: T001 and T002 together.
- Phase 2: T004 and T005 together, then T006; T007 once the helpers exist.
- After US1: T014 (browser test) while T016 to T018 are written.
- US3: T026, T027 and T030 together.
- Polish: T035 and T036 together.

## Implementation Strategy

- **MVP**: Phase 1, Phase 2, US1 and US2 (T001 to T025). That is the whole usable request: add, drag, remove, with keys and buttons.
- Then US3 (keeping and tied ends; much of it is tests, since the data already persists), then US4, then Polish.
- Ship as one change on a branch: US1 alone cannot move a bend by hand, so it is not releasable by itself.

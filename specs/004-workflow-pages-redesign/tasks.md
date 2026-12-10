---
description: "Task list for Today, Tasks, Doubts and Review redesign"
---

# Tasks: Today, Tasks, Doubts and Review Redesign

**Input**: Design documents from `/specs/004-workflow-pages-redesign/` (plan.md, spec.md, research.md, data-model.md, contracts/ui-contract.md, quickstart.md)

**Tests**: Required. Constitution IV: every change to saving, migration or import comes with a test, and every visible change is tried in a running app (narrow, dark).

**Format**: `[ID] [P?] [Story] Description` (`[P]` = different files, no unfinished dependency)

## Phase 1: Setup

- [X] T001 Read `mock ui/` against the pages listed in plan.md and add a "Visual notes" section (R8) to `specs/004-workflow-pages-redesign/research.md` for any visual detail not in the contract; do not copy `mock ui/store.js` or `withRail`
- [X] T002 [P] Add `tests/workflow-pages.test.js` (empty suite with the `page()`/`data()`/`task()` helpers from `tests/helpers.js`) and add it to the `test` script in `package.json`
- [X] T003 [P] Add `tests/browser/workflow-tasks.spec.js`, `workflow-today.spec.js`, `workflow-doubts.spec.js`, `workflow-review.spec.js` as empty specs using `tests/browser/support/`

## Phase 2: Foundational (blocks every story)

- [X] T004 In `store.js` `migrate()`, default `subs` to `[]` and clean each entry to `{id, text, done}` with unique ids; cite data-model.md `Task.subs`
- [X] T005 In `store.js` `migrate()`, keep `tag` on log entries as a string and leave unknown tags untouched; cite data-model.md `Task log entry.tag`
- [X] T006 In `store.js` `migrate()`, keep optional `nudgedAt`, `answeredAt` as valid ISO strings (else drop that value only), and `keptNote`, `keptLog` as strings; cite data-model.md `Doubt.nudgedAt`, `Doubt.answeredAt`, `Doubt.keptNote`, `Doubt.keptLog`
- [X] T007 In `store.js` add `logStatus(task, text, tag)` (the one writer of tagged log entries), `lastAsk(doubt)` (`nudgedAt || askedAt`), `carriedFrom(plan, item)` (walk back through `carriedOn` predecessors), and export them on `WD`; extend `TAG_BG` with the seven tags
- [X] T008 In `store.js` make `setTaskStatus` write the tagged entry through `logStatus` (Started, Blocked, Unblocked, Done, Reopened) so every path writes the same entry, and remove the direct Blocked log write at the call site in `Task.dc.html` (`applyStatus`) so an entry is written once
- [X] T009 Unit tests in `tests/workflow-pages.test.js` and `tests/data.test.js`: an older file (no `subs`, no `nudgedAt`) opens unchanged and round-trips through save and load; bad `subs`, `tag` and date values are cleaned without dropping the entry; `logStatus` entries per status change; `carriedFrom` over a three-day chain; `lastAsk`

**Checkpoint**: data migrates and tags are written in one place.

## Phase 3: User Story 1 - Tasks (Priority: P1) 🎯 MVP

**Goal**: dates as due chips, subtasks, card counts, a Move to button, a tag timeline.

**Independent Test**: date plus two subtasks, tick one, Blocked with a reason, Done with an open subtask.

- [X] T010 [P] [US1] Browser spec in `tests/browser/workflow-tasks.spec.js`: chip text for overdue, today, tomorrow and none; an empty Tasks page shows its empty state; subtask add, tick, edit, remove and "1 of 2" on the card; counts hidden at zero; survives reload
- [X] T011 [P] [US1] Browser spec in `workflow-tasks.spec.js`: Blocked needs a reason ("A reason is required."), Escape cancels, entry tagged Blocked; moving out writes Unblocked; Done with open subtasks asks Tick them or Leave them and Escape cancels
- [X] T012 [P] [US1] Browser spec in `workflow-tasks.spec.js`: **Move to** on a card moves it with no drag; Left and Right on a focused card; drag still works; the detail dropdown is the only status dropdown; touch tap on **Move to** (add a case to `tests/browser/touch.spec.js`)
- [X] T013 [US1] `Task.dc.html`: card chip from `WD.taskDates`, subtask progress, counts of linked notes, open doubts and boards; no status dropdown on the card
- [X] T014 [US1] `Task.dc.html`: Subtasks checklist in the detail page using `Task.subs` (add, tick, edit, remove with labelled controls)
- [X] T015 [US1] `Task.dc.html`: **Move to** button and menu (columns), arrow-key move on a focused card, keep drag; touch target at least 44 px
- [X] T016 [US1] `Task.dc.html`: keep the existing `WD.askReason` dialog for Blocked and add the Done-with-open-subtasks dialog on the same pattern (Escape, focus kept inside and returned); route all status changes through `setTaskStatus` (T008 owns the log write)
- [X] T017 [US1] `Task.dc.html`: progress log as a timeline showing `Task log entry.tag`; old untagged entries show plain
- [X] T018 [US1] Run T010–T012; fix until they pass in chromium and webkit

**Checkpoint**: Tasks page complete and testable alone.

## Phase 4: User Story 2 - Today (Priority: P1)

**Goal**: drag or Move… ordering, reason when taking work out, collapsed standup, carried-over start day.

**Independent Test**: reorder three rows three ways; take one out with a reason; check the task log.

- [X] T019 [P] [US2] Browser spec in `tests/browser/workflow-today.spec.js`: reorder by drag, Alt+Up/Down and **Move…** (all four choices); order kept after reload; no always-visible Up/Down buttons
- [X] T020 [P] [US2] Browser spec in `workflow-today.spec.js`: take-out needs a reason or a suggested reason, empty shows "A reason is required.", Escape keeps the row, saving writes a Moved out of today entry; a row with no task asks to confirm
- [X] T021 [P] [US2] Browser spec in `workflow-today.spec.js`: carried-over row shows Carried over and its start day; standup starts collapsed; empty plan shows the empty state; touch tap on **Move…** (add to `touch.spec.js`)
- [X] T022 [US2] `Main.dc.html`: replace the Move up/Move down buttons with a **Move…** menu (Move up, Move down, Move to top, Move to bottom); keep drag and Alt+arrows
- [X] T023 [US2] `Main.dc.html`: take-out dialog with the three suggested reasons, required reason, Escape and focus rules; write through `logStatus` with the tag Moved out of today
- [X] T024 [US2] `Main.dc.html`: due chips from `taskDates`, start day from `carriedFrom`, standup summary collapsed by default, empty-plan state
- [X] T025 [US2] Run T019–T021 until they pass

## Phase 5: User Story 3 - Doubts (Priority: P2)

**Goal**: group, filter, people chips, Mark as nudged, keep the answer.

**Independent Test**: two-person doubt, stale, nudge, answer, save as note.

- [X] T026 [P] [US3] Unit tests in `tests/workflow-pages.test.js`: stale boundary at 2 days from `lastAsk`; Mark as nudged sets `Doubt.nudgedAt` and leaves `askedAt`; people deduplicated; keeping an answer sets `Doubt.keptNote` or `Doubt.keptLog` and `Doubt.answeredAt`; a note made from an answer has the current note shape
- [X] T027 [P] [US3] Browser spec in `tests/browser/workflow-doubts.spec.js`: grouping by Person, Task, Age; Learning and Stale filters; chips and suggestions; nudge clears Stale; Save as note and Add to task log; answered section collapsed; empty state
- [X] T028 [US3] `store.js`: helper to make a note from an answer (title, body `**Question:** … **Answer:** …`, `tasks`, `parent`, `collection`, `pinned`, dates) and to write the Progress log entry; used by `Doubts.dc.html`
- [X] T029 [US3] `Doubts.dc.html`: grouping control and filters; large age badge; person chips with suggestions from past names
- [X] T030 [US3] `Doubts.dc.html`: Mark as nudged writing `Doubt.nudgedAt`; Copy message; answered doubts in a collapsed section; Save as note and Add to task log writing `Doubt.keptNote`, `Doubt.keptLog`, `Doubt.answeredAt`; show "note removed" when the kept note no longer exists
- [X] T031 [US3] Run T026–T027 until they pass

## Phase 6: User Story 4 - Review (Priority: P2)

**Goal**: totals, chart, day stepper, standup sections, one Export menu with a confirmed Restore.

**Independent Test**: a week with done, carried, blocked and moved-out work matches the totals; Restore asks first.

- [X] T032 [P] [US4] Unit tests in `tests/workflow-pages.test.js`: Done, Carried over, Blocked totals and the Interruptions counts (including Moved out of today) equal the plan rows and tagged logs; carried work within a week counts once; an empty week gives zeros
- [X] T033 [P] [US4] Browser spec in `tests/browser/workflow-review.spec.js`: stepper, day with nothing planned, standup sections off and on, Copy per section, Export JSON and Markdown contain everything, Restore shows "Replace all your data?" with counts, keeps a copy, and cancel changes nothing
- [X] T034 [US4] `store.js`: `standupParts(d, week)` and extend `weekStats` for the totals and chart counts; export on `WD`
- [X] T035 [US4] `Day.dc.html`: top numbers, Interruptions chart, day stepper, standup draft with switchable sections and a Copy button each
- [X] T036 [US4] `Day.dc.html`: one **Export** menu (Export JSON, Export Markdown, Restore from backup) where Restore keeps the existing `WD.confirm` and `WD.replaceAll` flow
- [X] T037 [US4] Run T032–T033 until they pass

## Phase 7: Polish and cross-cutting

- [X] T038 [P] Narrow and dark checks (340 px and 700 px, light and dark, side panels open) for all four pages in `tests/browser/narrow.spec.js`
- [X] T039 [P] Accessibility check in `tests/browser/workflow-tasks.spec.js` and siblings: every new control has an accessible name and a visible focus ring; every dialog closes with Escape and returns focus
- [X] T040 [P] Performance check: 500 tasks and 500 plan rows still reorder and move within 100 ms (extend `tests/browser/history-speed.spec.js`)
- [X] T041 [P] Update `docs/USAGE.md` (Tasks, Today, Doubts, Review) and `CHANGELOG.md` (Added, Changed)
- [X] T042 [P] Add a line to `specs/004-workflow-pages-redesign/research.md` saying whether the notes made from answers (T028) change any rule in specs 001 or 002 (expected: no change)
- [X] T043 Run `npm test`, `npm run build` (look for "built"), `npx playwright test`, `cd src-tauri && cargo test`; run the quickstart in a desktop build with a throwaway storage folder; state in the notes what was not tried (Windows, real touch hardware)

## Dependencies and order

- Phase 1 → Phase 2 → Phase 3 (US1) → Phase 4 (US2) → Phase 5 (US3) → Phase 6 (US4) → Phase 7.
- US1 first: Today and Review read the log tags it relies on. US2 needs T007 and T008. US3 and US4 depend only on Phase 2 and can run in either order after US1.
- Tasks that edit the same page file (`Task.dc.html` T013–T017, `Main.dc.html` T022–T024) run in order; spec tasks marked [P] can be written before the page work.

## Parallel examples

- Phase 2: T004, T005, T006 touch separate parts of `migrate()` and can be done together, then T007–T009.
- US1: T010, T011, T012 (three spec files sections) in parallel, before T013–T017.
- US3 and US4: `Doubts.dc.html` and `Day.dc.html` work can proceed in parallel after US1.

## Implementation strategy

MVP is Phase 1 to 3: the Tasks page with subtasks, chips, Move to and tags. Then Today, then Doubts and Review. Run the story's tests before the next phase; the full runs and the desktop check are last (T043).

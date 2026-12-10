---
description: "Task list for Action Priority Matrix"
---

# Tasks: Action Priority Matrix

**Input**: Design documents from `/specs/007-action-priority-matrix/` (plan.md, spec.md, research.md, data-model.md, contracts/ui-behaviour.md, contracts/agent-abilities.md, contracts/data-migration.md, quickstart.md)

**Tests**: Required. Constitution IV: a change to saving or migration comes with a test, and every visible change is tried in a running app on a throwaway data folder, in the smallest window and with side panels open.

**Format**: `[ID] [P?] [Story] Description` (`[P]` = different files and no unfinished dependency).

**Data fields**: constrained fields are cited as `data-model.md` and `Entity.field`; the rule itself lives only in `data-model.md`. Here: `data-model.md` `Task.effort` and `data-model.md` `Task.impact`.

**Order**: phases follow the spec priorities. US5 (agents, P2) comes before US4 (Review, P3). Group names: Quick Wins, Major Projects, Fill Ins, Thankless Tasks; ids `quick`, `major`, `fill`, `thankless`.

## Phase 1: Setup

- [X] T001 [P] Create empty test files `tests/matrix.test.js` and `tests/browser/tasks-matrix.spec.js`, add `tests/matrix.test.js` to the `test` script in `package.json`
- [X] T002 [P] Add fixture `tests/fixtures/rated-tasks.json` (about 12 tasks: one in each group, half-rated, invalid values such as `"medium"`, `3`, `"High"`, `" low "`, one Done with a `Done` log this week, one Done last week, one reopened) and a helper `ratedData(opts)` in `tests/helpers.js` that builds data from it

---

## Phase 2: Foundational (blocks every story)

**Purpose**: the data rule and the one grouping function that all pages and the agent read.

- [X] T003 In `store.js` `migrate()` clean `data-model.md` `Task.effort` and `data-model.md` `Task.impact`: keep a string that, trimmed and lower-cased, is `low` or `high` (stored as `low` or `high`), delete the key otherwise, touch nothing else (contracts/data-migration.md guarantees 1 to 3)
- [X] T004 In `store.js` add the `PRIORITY` table (ids `quick`, `major`, `fill`, `thankless`, labels, order, agent names `quick-wins`, `major-projects`, `fill-ins`, `thankless-tasks`), `priorityGroup(task)`, `setRatings(task, effort, impact)` (returns whether anything changed; `''`, `null` or `undefined` clears; same normalising as T003) and `groupCounts(tasks)`; export them on `window.WD`
- [X] T005 [P] Test T003 and T004 in `tests/matrix.test.js` with every example and case listed in contracts/data-migration.md (old file unchanged and unrated, case and spaces, `medium`, number, array, object, very long string, half-rated has no group, swap gives the other group, `setRatings` true/false and clearing removes the key, migrating twice changes nothing)
- [X] T006 [P] Test in `tests/data.test.js` three cases: a backup made before this feature restores to the same state as opening the live file; a backup carrying the fields restores them; a deleted task restored from Recently deleted keeps its ratings

**Checkpoint**: nothing visible has changed; `npm test` passes.

---

## Phase 3: User Story 1 - Rate a task and see where it falls (P1)

**Goal**: set Effort and Impact on a task and see its group.

**Independent Test**: open a task, set Effort Low and Impact High, see "Quick Wins"; change Impact to Low and see "Fill Ins"; reload, both kept; do it with the keyboard only.

- [X] T007 [P] [US1] Write browser tests in `tests/browser/tasks-matrix.spec.js`: the selects named "Effort" and "Impact" on a card, a list row and the task detail (options Not set, Low, High); group pill text; clearing a rating; a half-rated task shows "Effort: High" and no pill; ratings survive a reload; all of it by keyboard; the hint line is present
- [X] T008 [US1] In `Task.dc.html` add the two labelled `<select>` controls to the card, the list row and the task detail, each calling `WD.setRatings` then the page's usual save, and the one-line hint ("Effort High: more than about half a day. Impact High: clearly moves something that matters this week.") shown once beside them (spec FR-004; contracts/ui-behaviour.md "Rating controls")
- [X] T009 [US1] In `Task.dc.html` show the group pill (text and colour from the `PRIORITY` table) on rated tasks and "Effort: Low"-style plain text on half-rated ones; colours follow the reference picture (blue, green, yellow, pink) from the page's existing tokens and work in light and dark
- [X] T010 [US1] Add a test in `tests/matrix.test.js` that every group colour pair has 4.5:1 text contrast in light and dark (same method as the diagram palette test in `tests/diagram.test.js`)

**Checkpoint**: ratings can be set, seen and kept; Board and List otherwise unchanged.

---

## Phase 4: User Story 2 - Matrix view on the Tasks page (P1)

**Goal**: four boxes and an Unrated tray; drag or "Move to" sets both ratings.

**Independent Test**: Tasks > Matrix; drag an unrated task into Quick Wins and see Effort Low and Impact High; drag it to Major Projects and see High and High; do the same with "Move to" only.

- [X] T011 [US2] Extend `tests/browser/tasks-matrix.spec.js`: each open task in exactly one place and the counts add up (SC-003); drag to a box sets both ratings; drag to the tray clears both; a drop on its own box saves nothing; "Move to" does the same as the drop and a polite message names the new place; Done tasks hidden until "Show finished tasks" and the switch is kept; empty regions show their text; the view choice is kept and an unknown stored value opens Board; narrow window stacks the regions in order with nothing cut off; both themes; and with no ratings anywhere, Board and List look and behave as before (SC-007)
- [X] T012 [US2] In `Task.dc.html` add the third tab **Matrix** and remember the view in the local preference `wd-tasks-view` (`board`, `list`, `matrix`; anything else opens Board) using `WD.pref`/`WD.setPref`; opening a task from elsewhere still switches to List (research R5)
- [X] T013 [US2] In `Task.dc.html` build the Matrix: four labelled regions with counts in the layout of contracts/ui-behaviour.md (Impact up, Effort right, printed axis labels), the Unrated tray (including half-rated tasks), cards with id, title, pill, the two selects, a "Move to" select (Quick Wins, Major Projects, Fill Ins, Thankless Tasks, Unrated) and Open
- [X] T014 [US2] In `Task.dc.html` wire drag and drop on the regions and the tray to `WD.setRatings`, reusing the Board's drag state; a drop that changes nothing does not save; "Move to" calls the same function and sets the live message
- [X] T015 [US2] In `Task.dc.html` list only tasks that are not Done, with the "Show finished tasks" switch kept in `wd-tasks-matrix-done`; finished tasks dimmed and struck through like the Board; the Matrix ignores the Older tasks group (research R6)
- [X] T016 [US2] In `Task.dc.html` make the regions stack in the order Quick Wins, Major Projects, Fill Ins, Thankless Tasks, Unrated in narrow windows, grow with their tasks, and keep every control reachable
- [X] T017 [P] [US2] Add a test in `tests/browser/tasks-many.spec.js` with ratings on 200 tasks that opens the Matrix and moves a task each in under half a second (SC-004)

**Checkpoint**: Matrix works with the pointer and the keyboard; this is the MVP together with US1.

---

## Phase 5: User Story 3 - Pick Quick Wins first for today (P2)

**Goal**: the "Add to today" picker lists by group and names the group.

**Independent Test**: tasks in each group plus an unrated one; the picker shows Quick Wins, Major Projects, Fill Ins, Thankless Tasks, unrated, in that order, with the group on each rated button; with no ratings it looks as before.

- [X] T018 [P] [US3] Extend `tests/browser/workflow-today.spec.js` for the three acceptance scenarios (order, order kept inside a group, unchanged with no ratings)
- [X] T019 [US3] In `Main.dc.html` stable-sort `pickable` by group rank from `WD.PRIORITY` (unrated last, earlier order kept inside a group) and add the group name as small text on each button of a rated task; nothing changes when no task is rated (research R8)

---

## Phase 6: User Story 5 - Agents can rate and filter tasks (P2)

**Goal**: an assistant sets, reads and filters ratings.

**Independent Test**: through the agent connection create a task with Effort Low and Impact High, list `quick-wins` and find it, update Impact to Low and no longer find it there; send `medium` and see it refused with the allowed values.

- [X] T020 [P] [US5] Tests in `tests/agent-abilities.test.js` and `tests/mcp.test.js`: `task_create` and `task_update` with `effort`/`impact` (`low`, `high`, `none`), unchanged fields left alone, bad values refused before any change with the allowed values named, read-only access refused, `tasks_list` with each `group` (including `unrated` returning half-rated open tasks), results carry `effort`, `impact`, `group`, Done tasks excluded when `group` is set
- [X] T021 [US5] In `agent/abilities/tasks.js` add `effort` and `impact` to `task_create` and `task_update` and `group` to `tasks_list`, using `WD.priorityGroup` and `WD.setRatings`; refuse bad values with `effort must be low, high or none.` style messages; add `effort`, `impact`, `group` to each returned task (contracts/agent-abilities.md)
- [X] T022 [US5] Update the three ability descriptions in `agent/abilities/tasks.js` with the Low/High meaning from the spec hint, "these are the person's judgement and can be changed", and the example prompt ("Rate my open tasks and tell me which are Quick Wins": list `unrated`, rate with `task_update`, list `quick-wins`); add the prompt to the hand-written "3. Try it" section of `docs/AGENTS.md` (the ability table between the markers is generated; the rest is not)
- [X] T023 [US5] Run `npm run build:agent` to regenerate `dist-agent/dayplait-agent.mjs` and `docs/AGENTS.md`; confirm `agent/coverage.json` needs no new entry

---

## Phase 7: User Story 4 - Weekly review line (P3)

**Goal**: one line on Review: "This week: 3 Quick Wins done, 2 Thankless Tasks still open."

**Independent Test**: finish two Quick Wins this week, leave one Thankless task open, open Review, see the line; reopen a Quick Win and the done count drops; with no ratings the line is absent.

- [X] T024 [US4] Tests in `tests/matrix.test.js` for `doneInWeek` (finished this week and still Done counted; finished then reopened not counted; last week not counted; Done with no `Done` log not counted; the week boundary at local midnight; a task finished before this feature counted the same way; counts by group)
- [X] T025 [US4] In `store.js` add `doneInWeek(d, weekStartKey)` using each task's newest `Done`-tagged log and the local day of its `at` (research R4) and export it
- [X] T026 [P] [US4] Extend `tests/browser/workflow-review.spec.js`: the line with the right numbers, groups in table order, zero parts left out, absent when no task is rated, same week as the page
- [X] T027 [US4] In `Day.dc.html` show the line under the week's figures using `WD.doneInWeek`, `WD.groupCounts` and the page's existing week (`ws`); omit it when no task is rated and omit zero counts

---

## Phase 8: Polish and cross-cutting

- [X] T028 [P] Update `docs/USAGE.md` (Tasks: ratings, Matrix, "Move to", Show finished tasks; Today order; Review line; the meaning of Low and High) and `CHANGELOG.md` under Unreleased (Added: Matrix, ratings, agent fields; Changed: Tasks remembers the view, Today order)
- [X] T029 Run `npm test`, `npm run build`, `npx playwright test` (chromium and webkit), `cargo test --manifest-path src-tauri/Cargo.toml` and `python3 scripts/check-licences.py`; fix any failure and record results in `research.md` under "Build notes"
- [X] T030 Try quickstart.md steps 1 to 10 in the running app on a throwaway data folder: narrowest window, side panels open, light and dark, keyboard only, and one agent session; record what was not tried (Windows, any fault found) in the pull request notes. SC-001, SC-002 and SC-005 are measured by hand here (time a rating with the pointer and with the keyboard, place 10 tasks, ask an assistant to rate 30) and written up
- [ ] T031 Confirm with the owner how to treat tasks that were finished with no `Done` log entry (research R4: they are not counted) and whether the axis word is "Effort" or "Efforts", and record the answer in `spec.md` under Clarifications
- [ ] T032 Write the pull request notes: what changed, why, how it was checked, and what was not tried; do not commit or push unless asked

---

## Dependencies and order

- Phase 1 and 2 first; T003 and T004 block everything else. T005 and T006 follow them.
- US1 (T007 to T010) needs Phase 2. US2 needs US1's controls (T008, T009). US3 and US5 need only Phase 2 and can run beside US1 or US2. US4 needs T025 only, so it can be built any time after Phase 2.
- Within a story: tests, then the page or ability change.
- `Task.dc.html` tasks (T008, T009, T012 to T016) touch one file and run in order. Tests, `Main.dc.html`, `Day.dc.html`, `agent/abilities/tasks.js` and docs can run in parallel with them.

## Parallel examples

- After Phase 2: T007, T018, T020 and T024 are in four different test files and can be written together (T024 follows T005 and T010, which share `tests/matrix.test.js`).
- After T004: T019 (`Main.dc.html`) and T021 (`agent/abilities/tasks.js`) can be done by different people. T025 edits `store.js`, so it goes after T003 and T004, not beside them.

## Implementation strategy

- **MVP**: Phases 1 to 4 (ratings plus the Matrix with drag and "Move to").
- Then US3 and US5 (use the ratings every day, and let an assistant rate), then US4.
- Ship nothing until T029 and T030 pass; leave T031 for the owner.

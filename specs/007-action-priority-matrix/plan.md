# Implementation Plan: Action Priority Matrix

**Branch**: `007-action-priority-matrix` (spec directory only; work stays on the current branch until you say otherwise) | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/007-action-priority-matrix/spec.md`

## Summary

Tasks get two optional ratings, `effort` and `impact`, each `low` or `high`. A pure function in `store.js` turns the pair into one of four groups (Quick Wins, Major Projects, Fill Ins, Thankless Tasks) or none. Everything else reads that function: a **Matrix** view on the Tasks page (four boxes plus an Unrated tray, drag or dropdowns), the order and labels in the Today "Add to today" picker, one line on the Review page, and the agent abilities (`task_create`, `task_update`, `tasks_list`). No new storage format, no new dependency, no network use. The ratings are an additive field, so older data opens unchanged and older copies of the app ignore them.

## Technical Context

**Language/Version**: JavaScript (classic scripts and `*.dc.html` pages, ES5 style in `store.js`); Rust 2021 only for tests that bundle the agent host (no Rust change expected)

**Primary Dependencies**: none added (the bundled React runtime in `_runtime/dc.js`, Playwright and `node --test` for tests)

**Storage**: `dayplait-data.json` (existing). Two optional keys on each task: `effort`, `impact`. Two local preferences: `wd-tasks-view` (Board, List or Matrix) and `wd-tasks-matrix-done` (include finished tasks)

**Testing**: `node --test` (new `tests/matrix.test.js`, additions to `tests/agent-abilities.test.js`, `tests/mcp.test.js`, `tests/data.test.js`), Playwright in chromium and webkit (new `tests/browser/tasks-matrix.spec.js`, additions to the today and review workflow specs), `cargo test`, `python3 scripts/check-licences.py`

**Target Platform**: Tauri 2 desktop app (macOS, Windows) rendering the same pages as the browser build

**Project Type**: desktop app

**Performance Goals**: Matrix open and a move each under 0.5 s with ratings on 200 tasks (SC-004). Grouping is one pass over the tasks, so this holds with a wide margin

**Constraints**: offline, no telemetry, every drag has a non-drag path (constitution notes rule 5), accessible names and keyboard use, smallest supported window, light and dark themes

**Scale/Scope**: hundreds of tasks; four groups; two small fields per task

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Result | How |
|---|---|---|
| I. Data never lost | Pass | The fields are additive and optional; `migrate()` only drops values that are neither `low` nor `high`, and those can only come from foreign files. No existing field is changed or removed. A test covers an old file, a backup before and after, and invalid values. Moving a task to a box edits two fields and nothing is deleted |
| II. Local and private | Pass | No network, no new script or font, no telemetry |
| III. Imported content untrusted | Pass | Ratings from backups, files and agents are coerced to `low`/`high`/unset before they are stored; they are never drawn as markup. The group label is a fixed string from a table, not from data |
| IV. Verified before shipped | Plan | Unit and browser tests as listed, then a try-out in the running app on a throwaway data folder, in a narrow window and with side panels open. Anything not tried is stated in the PR |
| V. Free to use | Pass | No dependency, font or logo added; the picture supplied is only a reference for layout and is not shipped |
| VI. Small and usable | Pass | Real buttons and selects with labels; drag has dropdowns; stacked layout in narrow windows; text labels beside colour |
| Notes rules 5, 6, 8 | Pass | Drag has a dropdown alternative; controls are real and named; existing design tokens, both themes |

No violations; Complexity Tracking is empty.

## Project Structure

### Documentation (this feature)

```text
specs/007-action-priority-matrix/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── ui-behaviour.md
│   ├── agent-abilities.md
│   └── data-migration.md
└── tasks.md            # created later by /speckit-tasks
```

### Source Code (repository root)

```text
store.js                      # migrate(): clean effort/impact; PRIORITY table, priorityGroup(), setRatings(),
                              #   groupCounts(), doneInWeek(); exported on window.WD
Task.dc.html                  # Matrix tab, boxes, tray, drag + dropdowns, hint text, group pill, view pref
Main.dc.html                  # "Add to today" picker: order by group, show the group
Day.dc.html                   # Review: the weekly line
agent/abilities/tasks.js      # task_create, task_update, tasks_list: effort, impact, group
agent/coverage.json           # unchanged abilities; no new ability
docs/AGENTS.md                # generated (npm run build:agent); prompt text added to the guide source
docs/USAGE.md, CHANGELOG.md   # user-facing notes
tests/matrix.test.js          # new, added to the test script in package.json
tests/browser/tasks-matrix.spec.js   # new
tests/helpers.js              # a rated-tasks data helper
tests/fixtures/rated-tasks.json      # new fixture
```

**Structure Decision**: follow the existing layout: shared rules in `store.js`, one page file per screen, agent abilities in `agent/abilities/`. No new file in the app itself, because the grouping rule is about 40 lines and every page already loads `store.js`.

## Phase 0 and 1 outputs

- [research.md](research.md): decisions and the points where the spec's assumptions were checked against the code
- [data-model.md](data-model.md): the two fields, the group table and the week counting rule
- [contracts/](contracts/): UI behaviour, agent abilities, data migration
- [quickstart.md](quickstart.md): how to try it end to end

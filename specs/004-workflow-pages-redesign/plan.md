# Implementation Plan: Today, Tasks, Doubts and Review Redesign

**Branch**: `004-workflow-pages-redesign` | **Date**: 2026-12-05 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/004-workflow-pages-redesign/spec.md`

## Summary

Bring the redesigned Today, Tasks, Doubts and Review pages from `mock ui/` into the app. Planning showed
the app already has much of it, so this is an extension, not a rewrite: task dates with overdue state,
log tags (Blocked, Moved out of today), a reason when taking work out of today, a nudge composer, an
Export menu and a confirmed Restore, and the same sidebar. What is new: subtasks, more log tags and a
timeline, card counts and a **Move to** button, a Move… menu on Today rows, grouping and chips on
Doubts, Mark as nudged, keeping an answer, and Review totals and a standup draft with sections. The
mock's store is not used. Its pages are read as a design and rebuilt on the app's own store and dialogs.

## Technical Context

**Language/Version**: JavaScript. Classic-script `store.js` (`WD`), `*.dc.html` page templates run by `_runtime/dc.js` with the bundled React. Rust 2021 backend (Tauri 2), not changed by this feature.

**Primary Dependencies**: none added.

**Storage**: `dayplait-data.json` through the existing `load`/`save`/`migrate`. New fields are optional with defaults, added in `migrate()`.

**Testing**: `node --test` (`tests/data.test.js` and a new `tests/workflow-pages.test.js`), Playwright (chromium, webkit, touch), `cargo test`.

**Target Platform**: macOS and 64-bit Windows desktop windows, 340 px and wider, light and dark. No phones.

**Project Type**: desktop app.

**Performance Goals**: reordering, moving a card and opening a dialog respond within one frame on 500 tasks and 500 plan rows (same bar as the earlier notes work).

**Constraints**: constitution v1.3.0 (data never lost, no new dependency, same sidebar on every page, keyboard and touch paths for every drag).

**Scale/Scope**: four pages and `store.js`; one new store test file; about five new browser specs.

## Constitution Check

| Rule | Status |
|---|---|
| I Data never lost: Restore keeps a copy and asks first; removal of a task-linked row keeps its reason in the log; migrations are additive and tested | Pass (FR-018, FR-020; tests T-data) |
| II Local and private: no network, no new asset | Pass |
| III Imported content untrusted: restore reads JSON through the existing `migrate`, and doubt text and answers are written to notes as plain Markdown through the existing note path | Pass |
| IV Verified before shipped: unit, browser (chromium, webkit, touch) and `cargo test`; narrow and dark checks; throwaway storage folder for the desktop run | Pass, enforced in tasks |
| VI Small and usable: no dependency; every control a labelled button; every drag has a non-drag path (Move to, Move…, Alt+arrows) | Pass |
| Sidebar the same on every page | Pass: no sidebar change (the mock's `withRail` is not ported; the real pages already carry the same nav) |

Re-checked after design: no violations.

## Project Structure

### Documentation (this feature)

```text
specs/004-workflow-pages-redesign/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/ui-contract.md
└── tasks.md            # created by /speckit-tasks
```

### Source Code (repository root)

```text
store.js             # migrate (subs, nudgedAt, answeredAt, keptNote, keptLog, log tags); helpers
                     # logStatus, standupParts, lastAsk, carriedFrom; export of tags in Markdown
Task.dc.html         # subtasks, card counts, Move to button, tag timeline, reason dialogs
Main.dc.html         # Move… menu on plan rows, collapsed standup, due chips, started-from day
Doubts.dc.html       # grouping, Learning/Stale filters, person chips, Mark as nudged, keep answer
Day.dc.html          # totals, Interruptions chart, day stepper, standup sections, single Export menu
tests/
├── workflow-pages.test.js           # NEW: migration, tags, carriedFrom, staleness, review totals
├── data.test.js                     # extended: old data opens unchanged
└── browser/workflow-*.spec.js       # NEW: tasks, today, doubts, review, touch and narrow
docs/USAGE.md, CHANGELOG.md          # updated
```

**Structure Decision**: single project, no new files in `src`; page logic stays in each page's script, and anything two pages share goes in `store.js` as pure functions so it can be unit tested.

## Design notes

1. **Due date**: use the existing `taskDates(t)` (state: overdue, today, soon). The card chip and the detail label read from it. No `due` field is added.
2. **Subtasks**: `task.subs = [{id, text, done}]`, default `[]`. Progress "n of m" is computed. "Done with open subtasks" asks through `WD.confirm`.
3. **Log tags**: the set is Started, Blocked, Unblocked, Done, Reopened, Moved out of today, Progress. `logStatus(task, text, tag)` is the one writer. `setTaskStatus` calls it, so every path (card Move to, drag, keys, detail dropdown, Today) writes the same entry.
4. **Carried over**: stays `carried` on the new item and `carriedOn` on the old. The start day is derived by walking back through predecessors (`carriedFrom(plan, item)`), never stored.
5. **Doubts**: `lastAsk(x) = x.nudgedAt || x.askedAt`; stale means open, someone asked and 2 or more days. **Mark as nudged** sets `nudgedAt` only.
6. **Keep an answer**: "Save as note" makes a note in the current shape (`tasks`, `parent`, `collection`, `pinned`) and sets `keptNote` to its id; "Add to task log" writes a Progress entry and sets `keptLog`. Both set `answeredAt` when the doubt is answered.
7. **Review**: totals and the chart are pure functions of the plan and the tagged logs (`weekStats` extended). One Export menu; Restore still goes through `WD.replaceAll` with its confirmation and kept copy.
8. **Non-drag paths**: board card gets a **Move to** button (menu of columns); Today rows get **Move…** (Move up, Move down, Move to top, Move to bottom); both keep arrow or Alt+arrow keys.
9. **Dialogs**: the mock's three reason prompts use `WD.confirm` or `modal-overlay` with Escape, a focus trap and focus return, as the other dialogs do.
10. **Build order**: store and migration → Tasks → Today → Doubts → Review → docs and full runs.

## Complexity Tracking

No violations to justify.

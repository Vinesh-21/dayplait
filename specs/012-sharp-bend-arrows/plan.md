# Implementation Plan: Sharp-Bend Arrows

**Branch**: `012-sharp-bend-arrows` (spec directory only; work stays on the current branch until you say otherwise) | **Date**: 2026-12-15 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/012-sharp-bend-arrows/spec.md`

## Summary

**This feature builds on spec 011 (arrow data model), which is already merged on this branch.** 011 stores an arrow's ends (`ends`) and its ordered bend points (`bends`, at most 50, relative to the arrow's `x`, `y`) and keeps the older fields (`pts`, `b0`, `b1`) in step so older versions still draw every arrow; `syncArrow` and `settle` do the syncing, and a fingerprint (`lf`) decides which side was edited. 011 deliberately gave people nothing new to see. This spec is the editing on top of it.

A line or arrow on the Canvas already walks its whole point list when it is drawn, hit, exported, copied and imported, so a bend is simply an entry in `bends` (which is also `pts[1..n-2]`). No new stored field and no migration are needed beyond 011's.

The work is the editing around it, all in `canvas-editor.js`: show a handle for each bend; add one by clicking the selected line; drag, remove and keyboard-move a bend; snap on Shift; clear the old smooth curve when a bend is added; hold the 50-bend editing limit and a ceiling on points read from files. A small **Add bend** and **Remove bend** pair in the properties panel gives touch and keyboard users a non-drag path. Plain lines get the same code as arrows (one element kind check). Docs, changelog and tests ship with it.

## Technical Context

**Language/Version**: JavaScript, ES5 style, in `canvas-editor.js` (one classic script, no build step for it); no Rust change

**Primary Dependencies**: none added

**Storage**: `dayplait-data.json` through the existing board save. No new field beyond 011's `ends`, `bends` and `lf`. Editing helpers change `bends` and then call `syncArrow` (so `pts` and `lf` follow); `cp`, `bow` and `smooth` are the only fields that can conflict and are cleared when a bend is added

**Testing**: `node --test` (new `tests/bends.test.js` driving the pure helpers through `WDCanvas._t`, next to `tests/arrows.test.js`), Playwright in chromium and webkit plus the touch projects (new `tests/browser/canvas-bends.spec.js`), existing `tests/diagram.test.js` (its timing test must pass in CI first, task T003) and `tests/browser/agent-diagram.spec.js` re-run, `npm run build`, `cargo test` unchanged

**Target Platform**: Tauri 2 desktop (macOS, Windows), same pages as the browser build

**Project Type**: desktop app

**Performance Goals**: dragging a bend on an arrow with 50 bends on a board with 300 other items redraws in under 16 ms per pointer move (SC-005). A drag redraws one board SVG, as dragging an end does today

**Constraints**: offline, no telemetry, drag has a non-drag path (constitution notes rule 5, extended here to the Canvas), real controls with accessible names, focus visible, light and dark, narrow windows, no markup built from imported numbers

**Scale/Scope**: up to 50 bends on one arrow; boards of hundreds of items

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Result | How |
|---|---|---|
| I. Data never lost | Pass | No format change of its own: 011 already stores bends and keeps old files and older versions working. Removing a bend asks nothing because it is one undoable step (single item, undoable). The 50-bend limit is the same one 011 applies on load (extra bends dropped from the end). A test covers an arrow with bends through save, backup and restore, export and import, and through `syncArrow` |
| II. Local and private | Pass | No network, script, font or telemetry |
| III. Imported content untrusted | Pass | Points from files and backups already pass `cleanEl` (`isPair` keeps only pairs of numbers). The plan adds a ceiling on point count; the path is drawn from numbers only, never from text |
| IV. Verified before shipped | Plan | Unit and browser tests as listed, then a try-out in the running app on a throwaway data folder, in a narrow window, with side panels open, with touch emulation. Anything not tried (real touch hardware, Windows) is stated in the pull request |
| V. Free to use | Pass | No dependency, icon or font added; handles reuse existing round handle drawing |
| VI. Small and usable | Pass | Add bend and Remove bend are real buttons with names; every bend action has a keyboard path; the hit target is at least 18 px at any zoom; text says what happens |
| Notes rule 5 (drag needs a non-drag path) | Pass | Add bend and Remove bend buttons, plus keys, replace dragging for adding and removing; moving a bend has arrow keys |
| Notes rule 6, 8 | Pass | Controls are buttons with `aria-label`; existing tokens, both themes |

No violations; Complexity Tracking is empty.

## Project Structure

### Documentation (this feature)

```text
specs/012-sharp-bend-arrows/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── ui-behaviour.md
│   └── data-format.md
├── checklists/requirements.md
└── tasks.md             # created by /speckit-tasks, not by this command
```

### Source Code (repository root)

```text
canvas-editor.js          # handles(), onDown/onMove/onUp/onDbl/onKey, panel buttons, renderEl (smooth/cp), cleanEl
tests/bends.test.js       # new: pure helpers (insert, nearest segment, remove, snap, limit, cp clearing)
tests/arrows.test.js      # extended: held ends with bends, copy/rebind keep pts
tests/canvas.test.js      # extended: a board with bends survives clean, export and import
tests/browser/canvas-bends.spec.js   # new: add, drag, remove, Escape, undo, keyboard, touch, reload
docs/USAGE.md             # Canvas section: bends, keys
CHANGELOG.md              # Unreleased: Added, Changed
```

**Structure Decision**: single-file change in the existing whiteboard script, with new small pure helpers exposed on `WDCanvas._t` for unit tests, as `bindingAt`, `settle` and `rebind` already are. No new file at runtime.

## Phases

- **Phase 0** (`research.md`): what already exists, where adding a bend fights existing code, and the open design choices with their decisions.
- **Phase 1** (`data-model.md`, `contracts/`, `quickstart.md`): the path model and its rules, the exact UI and keyboard behaviour, and how to try it.

# Implementation Plan: Workspace Polish and Cleaner AI Diagrams

**Branch**: `006-workspace-polish-diagrams` (spec directory; work continues on `claude/released-versions-count-4h8ahz`) | **Date**: 2026-12-10 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/006-workspace-polish-diagrams/spec.md`

## Summary

Twelve changes to the existing app, grouped into four areas. No new dependency in any of them.

- **Data model (two changes, one migration step).** Notes and Canvas stop sharing one `collections` list: Canvas gets its own `boardCollections`, and an existing collection is split by what it holds (spec FR-007). Urgent work gets a real task: `addUnplanned` also creates a task flagged `unplanned`, and earlier urgent items get one the first time the data opens. Both run in `migrate()`, are safe to run twice, and are covered by tests (constitution I).
- **Notes and Tasks pages.** A drag handle (also keyboard operable) on the Notes sidebar edge, with the widened sidebar floating over the notes area at `z-index: 999`. A one-line linked-note reference. An "Older tasks" disclosure on the Tasks page that holds completed tasks and open tasks beyond the 20 most recent.
- **Canvas.** The vanishing-text bug is reproduced first (constitution IV) and then fixed at its cause. A zoom sensitivity slider in the main menu, and zoom buttons in the top (center) bar. A library element is placed as a group with a new `gs: 'library'` mark, a name taken from the library item, and its own look in the Layers panel and on the board. The Templates section starts collapsed.
- **Agent diagrams (`diagram.js`).** An obstacle-aware connector router replaces the fixed "side to side" arrows, one fixed palette of named colors is assigned by role, and a new `library_list` ability plus an optional `icon` on a part let an agent use library items. `check()` already finds arrows that cross parts; it becomes the test of the router.

Order of work follows the spec priorities: the two P1 data-safety stories first, then the page changes, then the diagram work.

## Technical Context

**Language/Version**: JavaScript (classic scripts `store.js`, `canvas-editor.js`, `diagram.js`; page files `*.dc.html`; Node 18+ for the agent host). Rust only if the library list needs a new command (research R12).

**Primary Dependencies**: none added.

**Storage**: the existing `dayplait-data.json`. New fields: `boardCollections` (list), `collSplit` (version marker, number), task `unplanned` (bool) and `reason` (string), element `gs` (string, `'library'` or absent). Personal display settings stay in `localStorage` as the app already does for library panel state (`wd-lib-open`): `wd-notes-side-w`, `wd-cv-zoom-sens`, `wd-cv-tpl-open`, `wd-tasks-older-open`.

**Testing**: `node --test` (new cases in `tests/data.test.js`, `tests/workflow-pages.test.js`, `tests/diagram.test.js`, `tests/agent-abilities.test.js`, `tests/mcp.test.js`; a new `tests/collections-split.test.js`); Playwright in `tests/browser/` (zoom and text, sidebar resize and keyboard, narrow window, dark mode, Tasks older group). `cargo test` and `npm run build` unchanged but still required to pass.

**Target Platform**: macOS (Apple Silicon, Intel) and 64-bit Windows. Nothing here depends on one of them. Wheel and pinch zoom are checked on a trackpad on macOS and a mouse wheel on Windows, or stated as untried.

**Project Type**: desktop app (Tauri 2) with page files rendered by `_runtime/dc.js`, plus the agent host in `agent/`.

**Performance Goals**: the router lays out 300 parts and 600 connections in under 2 seconds, the budget the 005 layout already has (research R10). Opening data with 5,000 tasks adds no visible delay from the migration (a single pass).

**Constraints**: constitution v1.3.0. Offline, nothing sent anywhere, works under the existing Content Security Policy, keyboard and screen-reader operable controls, usable at the smallest window set in `tauri.conf.json` and in dark mode.

**Scale/Scope**: about 9 source files touched: `store.js`, `canvas-editor.js`, `diagram.js`, `Notes.dc.html`, `Canvas.dc.html`, `Task.dc.html`, `Main.dc.html`, `agent/abilities/canvas.js`, `agent/mcp.js` (descriptions). About 10 new test files or test groups.

## Constitution Check

*GATE: passes before Phase 0 and again after Phase 1 design.*

| Rule | Status |
|---|---|
| I Data never lost | **Pass, with the heaviest work in this plan.** Both migrations are additive (nothing dropped, `collections` is kept and only trimmed by moving ids that are used only by boards), idempotent, and tested on files from earlier versions and on a backup restore. The split is done once, inside `migrate()`, before the first save, and the first save after it keeps a copy of the unmigrated file in `Backups/` (research R1). Deleting a collection already asks first and keeps its contents (Notes rule 12); the Canvas side gets the same confirmation, text and Unsorted behaviour. An unreadable data file is never written (unchanged). |
| II Local and private | Pass. Only local settings are added. Library items come from the bundled `libraries/` folder and the person's own Libraries folder, never a website. |
| III Imported content untrusted | Pass. Library names, `gs`, palette names and any agent-supplied `icon` go through `cleanEl`/`cleanBoard`; `gs` is checked against a fixed list, names are plain text, colors are names from the app palette (never CSS), and an unknown library item is refused with a hint. No change to the Content Security Policy. |
| IV Verified before shipped | Pass, enforced in tasks. The vanishing-text bug is reproduced with a failing browser test before any fix. Every visible change is tried in the running app at a narrow width, with the library and layers panels open, in light and dark. A throwaway data folder is used. What cannot be tried (for example a Windows trackpad) is written in the pull request. |
| V Free to use | Pass. No dependency. No new font, icon set or library file is added; the router is original code. `THIRD-PARTY-NOTICES.md` is unchanged. |
| VI Small and usable | Pass. The sidebar handle is a real separator with `aria-valuenow` and arrow-key steps; the slider is a labelled `input type=range`; zoom buttons have `aria-label`s; the older-tasks control is a button with `aria-expanded`. The handle is hidden in the stacked layout below 860 px, where the sidebar is already full width. |
| Technical: same sidebar on every page | Pass. The main app sidebar is not touched; only the Notes page's own sidebar changes. |
| Technical: Rust owns file access | Pass. No file access added. |
| Notes 2, 4, 12 (migrations, destructive actions, collections) | Pass. Rule 12 is extended to the Canvas side and to the "Unsorted" wording. |
| Notes 5 (drag has a non-drag alternative) | Pass. The sidebar resize has arrow keys and Home/End. |
| Notes 8 (design tokens, light and dark) | Pass. The new tag, handle and library-group mark use existing tokens. |

Re-check after design: no violations, so Complexity Tracking is empty. One risk is recorded instead: a copy of the app from before this change will not see `boardCollections`, so a board's collection is shown as none there. Content is not lost (research R1).

## Project Structure

### Documentation (this feature)

```text
specs/006-workspace-polish-diagrams/
├── plan.md              # This file
├── research.md          # Phase 0: decisions, causes to confirm, open points
├── data-model.md        # Phase 1: fields, migration rules, state changes
├── quickstart.md        # Phase 1: how to see each change working
├── contracts/
│   ├── data-migration.md    # the collection split and urgent-task backfill, step by step
│   ├── agent-diagrams.md    # changes to diagram_create and the new library_list ability
│   └── ui-behaviour.md      # sidebar, zoom, older tasks, library group: the visible rules
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks, not created here)
```

### Source Code (repository root)

```text
store.js                    # migrate(): collSplit, urgent backfill; addUnplanned; collection helpers take a kind
canvas-editor.js            # setZoom/pan keep the text editor in step; zoom sensitivity; top-bar zoom buttons;
                            #   main-menu slider; library group (gs, name, look); Templates collapsed
diagram.js                  # connector router, palette, optional icon on a part, check() reused as the test
Notes.dc.html               # resizable sidebar; one-line linked reference; note collections unchanged in shape
Canvas.dc.html              # boardCollections wiring (create, rename, delete, move)
Task.dc.html                # Unplanned tag on cards and list rows; "Older tasks" disclosure
Main.dc.html                # Add unplanned also creates the task
agent/abilities/canvas.js   # boards_list and agentCollection use boardCollections; new library_list; icon on parts
agent/mcp.js                # tool text for the palette, routing report and icons
libraries/index.json        # read by library_list (no change to the files)
tests/
├── collections-split.test.js   # new: split rules, idempotence, backups, agent collection
├── data.test.js                # urgent backfill, no duplicates, carry-over
├── diagram.test.js             # router, palette, icon, unroutable report
├── agent-abilities.test.js     # library_list, boards_list on boardCollections
├── mcp.test.js                 # tool descriptions and schemas
└── browser/
    ├── canvas-zoom-text.spec.js      # new: text survives zoom (wheel, buttons, mid-edit)
    ├── notes-sidebar-resize.spec.js  # new: drag, keyboard, overlay, restore, narrow
    ├── tasks-older.spec.js           # new
    └── canvas-library-group.spec.js  # new
```

**Structure Decision**: single existing project. Everything is added to the files that already own the behaviour; no new module except `tests/collections-split.test.js` and the new browser specs. The router lives in `diagram.js` so the app and the agent host share it, as they already share layout and `check()`.

## Complexity Tracking

No constitution violations. Nothing to justify.

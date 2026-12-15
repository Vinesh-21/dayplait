# Implementation Plan: Archive

**Branch**: `claude/dreamy-lovelace-696yyo` | **Date**: 2026-12-15 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/009-archive/spec.md`

## Summary

Move an archived item, whole, into a separate `archive` list in the stored data, with when and by whom it was archived. A new Archive page lists the entries by type with search, restore and permanent delete, and each active view gets an "Archive" action with Undo. Because archived items are no longer in the normal lists, every view, count, Today's plan, search, export and assistant skips them without change. Auto-archive of completed tasks is left for later; entries already record `archivedBy` (`user`, `auto` or `agent`) so a rule can use it.

## Technical Context

**Language/Version**: JavaScript (browser, no build step for pages), Node for tests, Rust for the Tauri shell (untouched)

**Primary Dependencies**: none new

**Storage**: the existing single data object (`store.js`), saved to local storage or the desktop file, with backups

**Testing**: `node --test` (`npm test`), Playwright browser tests (`npm run test:browser`)

**Target Platform**: Tauri desktop (macOS, Windows) and browser

**Project Type**: desktop-app (web UI in a Tauri shell)

**Performance Goals**: search over 1,000 archived items under 1 second

**Constraints**: offline, no telemetry, no new dependency, old data files must open (migration), CSP unchanged

**Scale/Scope**: one new page, seven item kinds, edits to five existing pages, the store and the canvas editor

## Constitution Check

| Principle | Result |
|-----------|--------|
| I. User data never lost | Pass: archiving moves an item whole into the archive list and nothing is removed; restore puts it back unchanged. Permanent delete asks first and offers Undo. The new optional `archive` list is cleaned on load and import and has tests (old data opens unchanged, bad entries dropped). |
| II. Local and private | Pass: no network, no telemetry. |
| III. Imported content untrusted | Pass: archive entries are validated in the load and import path (known kind, readable date, known `archivedBy`); bad entries are dropped. |
| IV. Verified before shipped | Gate for implementation: tests for store rules, plus trying each page in a running app with a throwaway storage folder. The earlier bug fixes (spec 008) were not reproduced first or tried in a running app: this must be done before release and stated plainly in the notes. |
| V. Free and shareable | Pass: no dependency added. |
| VI. Small and usable | Pass: labels and keyboard use for every new control; narrow windows tried. |

No violations to justify. Re-check after design: still passes.

## Project Structure

### Documentation (this feature)

```text
specs/009-archive/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── archive-api.md
│   └── archive-page.md
└── tasks.md             # created by /speckit-tasks
```

### Source Code (repository root)

```text
store.js                    # archive list, helpers, clean-up on load, sidebar entry
Archive.dc.html             # new page (grouped list, search, restore, delete)
Main.dc.html Task.dc.html Doubts.dc.html Notes.dc.html Canvas.dc.html   # Archive actions; "(archived)" labels
canvas-editor.js            # board and board collection archive buttons
agent/coverage.json         # usage guide section noted (assistants do not see archived items)
tests/archive.test.js       # new; runtime.test.js page counts updated
CHANGELOG.md docs/USAGE.md
```

**Structure Decision**: Single project. One new page file in the same style as the others; all rules in `store.js` so pages stay thin.

## Complexity Tracking

None.

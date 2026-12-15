# Implementation Plan: Archive

**Branch**: `claude/dreamy-lovelace-696yyo` | **Date**: 2026-12-15 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/009-archive/spec.md`

## Summary

Add an `archived` marker to items instead of moving them, a new Archive page that lists marked items by type with search, restore and permanent delete, and an "Archive" action on each active view. Active views, counts, Today's plan, search, exports and the assistant agent skip archived items. Auto-archive of completed tasks is left for later, but the marker records `archivedAt` and `archivedBy` so a rule can set it.

## Technical Context

**Language/Version**: JavaScript (browser, no build step for pages), Node for tests, Rust for the Tauri shell (untouched)

**Primary Dependencies**: none new

**Storage**: the existing single data object (`store.js`), saved to local storage or the desktop file, with backups

**Testing**: `node --test` (`npm test`), Playwright browser tests (`npm run test:browser`)

**Target Platform**: Tauri desktop (macOS, Windows) and browser

**Project Type**: desktop-app (web UI in a Tauri shell)

**Performance Goals**: search over 1,000 archived items under 1 second

**Constraints**: offline, no telemetry, no new dependency, old data files must open (migration), CSP unchanged

**Scale/Scope**: one new page, seven item kinds, edits to six existing pages, the store, and the agent abilities

## Constitution Check

| Principle | Result |
|-----------|--------|
| I. User data never lost | Pass: archiving only sets a marker; nothing is removed. Permanent delete asks first, goes through existing trash/snapshot behaviour. Data format change (`archived` fields, optional) needs a migration test: planned. |
| II. Local and private | Pass: no network, no telemetry. |
| III. Imported content untrusted | Pass: `archived` fields are validated in the import/migrate path (booleans and ISO dates only). Backups with unknown values are cleaned. |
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
store.js                    # archive helpers, migration, filters used by every page
Archive.dc.html             # new page (grouped list, search, restore, delete)
Main.dc.html Day.dc.html Task.dc.html Doubts.dc.html Notes.dc.html Canvas.dc.html
Settings.dc.html Assistant.dc.html   # sidebar link; Archive action; skip archived
canvas-editor.js            # board and collection archive action
note-editor/tree.mjs        # sub pages travel with their parent
agent/abilities/*.js        # list/search skip archived; new archive abilities
tests/archive.test.js       # new; runtime.test.js and workflow-pages.test.js updated for the sidebar
```

**Structure Decision**: Single project. One new page file in the same style as the others; all rules in `store.js` so pages stay thin.

## Complexity Tracking

None.

# Implementation Plan: Lite-Notion Note Page

**Branch**: `002-lite-notion-note-page` | **Date**: 2026-12-05 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/002-lite-notion-note-page/spec.md`

## Summary

Rebuild the Notes page around one note: a top bar (breadcrumb, Delete), a serif title, a property
block (Tasks, Collection, Edited) and the existing single-surface block editor, now without a toolbar.
Sub pages become a new block, the page row, stored as the single line `::page[<noteId>]` in the
parent's Markdown body. Notes gain two stored fields, `parent` and `collection`, both filled by a
migration. A small pure module owns the tree rules (order, moves, cycles, repair, delete counts), so the
page, the sidebar and the tests all use one source. The editor keeps its TipTap/ProseMirror base from
feature 001; no new dependency is added.

## Technical Context

**Language/Version**: JavaScript (classic page scripts and ES modules), Rust 2021 (unchanged)
**Primary Dependencies**: existing only: Tauri 2, bundled React 18 with `_runtime/dc.js`, TipTap 3.35.1,
ProseMirror, `marked` 18.3.0. No new package.
**Storage**: `dayplait-data.json`; note `body` stays Markdown; new note fields `parent`, `collection`
**Testing**: `node --test` (new `tests/note-tree.test.js`, extended `tests/notes-markdown.test.js`,
`tests/data.test.js`); Playwright browser tests (new specs listed in quickstart)
**Target Platform**: macOS and Windows desktop app and desktop browsers, as in feature 001
**Project Type**: desktop application
**Performance Goals**: a note of 2,000 blocks stays editable at under 100 ms per typed character; the
tree of 1,000 notes redraws within 100 ms after a move; an edit is saved to the working copy in the
same step it is made. These are working targets, set here because the spec leaves them open.
**Constraints**: offline; Content Security Policy unchanged; windows from 340 px wide; light and dark
mode; licences per constitution V
**Scale/Scope**: one user; up to about 1,000 notes and 2,000 blocks in one note

No item is left as NEEDS CLARIFICATION.

## Constitution Check

*Checked before research and again after design, against constitution 1.2.0.*

| Rule | How the design meets it | After design |
|---|---|---|
| I. User data never lost | `parent` and `collection` are added by a migration that fills every note; no field dropped; tags stay stored though hidden; repair adds missing rows instead of removing anything; a page row's deletion detaches, never deletes | Pass |
| II. Local and private | No network, no new asset | Pass |
| III. Imported content untrusted | Marker ids and `parent` are validated against existing notes on load and import; unknown ids show "Missing page" as text | Pass |
| IV. Verified before shipped | Tests first for marker round-trip, tree rules and migration; browser tests for each story; unchecked platforms stated | Pass |
| V. Free to use and share | No new dependency | Pass |
| VI. Small and usable | Keyboard path for every action; 340 px window tested | Pass |
| Notes 1 Storage | Page row is one line `::page[id]`; body stays plain Markdown | Pass |
| Notes 2 Data safety | Migration in `migrate()` in `store.js`; test with an old-data fixture | Pass |
| Notes 3 Single source of truth | `parent` plus first marker in the parent's body; order from markers; no stored order list | Pass |
| Notes 4 Destructive actions | Delete note (counts sub pages), delete collection (notes kept), unlink task: all use `WD.confirm` with what is affected | Pass |
| Notes 5 Drag alternatives | Block moves keep Move up/Down; creating a page and removing a row keep non-drag paths. Moving a note between notes or collections is drag-only | Exception (owner, confirmed 2026-12-05) |
| Notes 6 Controls | Real buttons with names; icon-only buttons and the handle carry `aria-label` | Pass |
| Notes 7 Autosave | Existing change path (`WD.save`) on every edit | Pass |
| Notes 8 Design reuse | Existing theme tokens `WD.theme`, `WD.confirm`, note editor CSS variables | Pass |
| Notes 9 Cycle safety | `canMove` refuses self and descendants for every route (drag, select, paste of a marker is link-only) | Pass |
| Notes 10 Empty states | Scenarios for no notes, empty collection, empty note, no task, no backlinks | Pass |

## Build or reuse

Reuse everything from feature 001 (see [research.md](research.md#r1-reuse-the-editor)). New work is
the `page` block, the tree module and the page layout. Removed from view: the floating toolbar and the
tag controls. Divider, table and picture blocks were taken out of the "/" menu and put back on 2026-12-05; they always showed and round-tripped.

## Project Structure

### Documentation (this feature)

```text
specs/002-lite-notion-note-page/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── page-marker.md
│   └── note-tree.md
└── tasks.md             # created later by /speckit-tasks
```

### Source Code (repository root)

```text
Notes.dc.html            # page layout: sidebar tree, top bar, title, properties, editor, backlinks
store.js                 # migrate(): parent and collection; delete helpers; collection deletion keeps notes
Canvas.dc.html           # deleteCollection also clears note.collection
note-editor/
├── markdown.mjs         # new `page` block in split/read/write
├── schema.mjs           # new `page` node and its row view
├── menus.mjs            # "/" menu: add Page; every other block stays (restored 2026-12-05)
├── index.mjs            # no toolbar; page row callbacks (open, create, remove)
├── tree.mjs             # NEW pure tree rules (no DOM)
└── toolbar.mjs          # no longer mounted
note-editor.css          # page row, hover controls reuse; property block, breadcrumb
tests/
├── note-tree.test.js    # NEW
├── notes-markdown.test.js, data.test.js   # extended
└── browser/             # new specs per story; update specs that expect the toolbar
```

**Structure Decision**: single project, as today. Tree rules live in one DOM-free module in
`note-editor/` so `node --test` can reach them, as `markdown.mjs` is.

## Complexity Tracking

No constitution violations to justify. One notable tradeoff: the `collections` list is shared with
boards (see [research.md](research.md#r3-collections)).

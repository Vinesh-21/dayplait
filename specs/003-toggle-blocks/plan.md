# Implementation Plan: Toggle Blocks in Notes

**Branch**: `003-toggle-blocks` | **Date**: 2026-12-05 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/003-toggle-blocks/spec.md`

## Summary

Add a **toggle** block (levels: none, or heading 1 to 4) to the existing single-surface note editor, on
the Notes page and on the Tasks page. The editor's document stays a flat list of blocks: a `toggle` block, the blocks inside it, and a hidden
`toggleEnd` marker block (the stored `</details>` line). A closed toggle hides the blocks up to its marker by a
view-only decoration, so any block type can sit inside one and nothing about those blocks changes. The toggle is
stored in the Markdown body as standard HTML lines (`<details>`, `<summary>`, `</details>`), which other
Markdown readers show and older versions of the app keep as written. Open or closed is view state, held
in memory per note, never stored. No new dependency and no data migration.

## Technical Context

**Language/Version**: JavaScript (ES modules for the editor, classic page scripts), Rust 2021 (unchanged)
**Primary Dependencies**: existing only: TipTap 3.35.1 / ProseMirror, `marked` 18.3.0. No new package.
**Storage**: note `body` stays Markdown in `dayplait-data.json`; no new note field
**Testing**: `node --test` (extend `tests/notes-markdown.test.js`, new `tests/note-toggle.test.js`);
Playwright browser tests (new `tests/browser/toggle.spec.js`, extend `insert.spec.js`, `keyboard.spec.js`,
`narrow.spec.js`, `history-speed.spec.js`)
**Target Platform**: macOS and Windows desktop app and desktop browsers, as before
**Project Type**: desktop application
**Performance Goals**: open or close a toggle holding 500 blocks within 100 ms (FR-019); typing in a
note of 2,000 blocks stays under 100 ms per character (SC-011 of feature 002)
**Constraints**: offline; Content Security Policy unchanged; windows from 340 px wide; light and dark mode
**Scale/Scope**: one user; toggles nested to the editor's existing depth of 4 (`MAX_DEPTH`)

No item is left as NEEDS CLARIFICATION.

## Constitution Check

*Checked before research and again after design, against constitution 1.3.0.*

| Rule | How the design meets it | After design |
|---|---|---|
| I. User data never lost | A toggle that does not match the exact stored form is read as a `plain` block, shown as written, so no text is ever dropped; older versions already keep unknown HTML lines; deleting a toggle is one Undo step | Pass |
| II. Local and private | No network, no asset | Pass |
| III. Imported content untrusted | `<details>`, `<summary>` and `</details>` lines are matched by strict patterns only; the title is read as inline Markdown like any text, never as HTML | Pass |
| IV. Verified before shipped | Round-trip, nesting and balance tests first; browser tests per story; unchecked platforms stated | Pass |
| V. Free to use and share | No new dependency | Pass |
| VI. Small and usable | Keyboard path for every action; 340 px tested | Pass |
| Notes 1 Storage | Plain Markdown with standard HTML lines; no second format (contracts/toggle-marker.md) | Pass |
| Notes 2 Data safety | No new note field, so no migration; open state is not stored | Pass |
| Notes 3 Single source | Nesting comes only from the `<details>` lines; no second copy | Pass |
| Notes 4 Destructive actions | Removing a toggle is one Undo step (no confirmation needed: constitution I allows undoable) | Pass |
| Notes 5 Drag alternatives | Toggle moves with Move up / Move down and Alt+Arrow as a whole; dragging has those alternatives | Pass |
| Notes 6 Controls | The arrow is a real `button` with `aria-expanded` and an accessible name | Pass |
| Notes 7 Autosave | Existing change path; open or close changes nothing to save | Pass |
| Notes 8 Design reuse | Existing editor CSS variables; arrow and heading sizes from existing tokens | Pass |
| Notes 9 Cycle safety | Not affected; page rows inside toggles keep the tree rules | Pass |
| Notes 10 Empty states | Scenarios for an empty toggle and a note with no toggles | Pass |
| Notes 11, 12 | Not affected | Pass |

## Build or reuse

Reuse the editor of features 001 and 002 (`note-editor/`). New work:

- A `toggle` block type and a `fold` attribute on every block type.
- Reading and writing the stored form in `markdown.mjs`.
- A view plugin that hides blocks inside closed toggles and keeps the cursor out of hidden blocks.
- Menu entries, keys, block actions, copy and paste, and Markdown view.

## Project Structure

### Documentation (this feature)

```text
specs/003-toggle-blocks/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── toggle-marker.md
├── checklists/requirements.md
└── tasks.md            # created by /speckit-tasks
```

### Source Code (repository root)

```text
note-editor/
├── markdown.mjs        # read and write toggles and closing lines; pairing in split(); plain fallback when unbalanced
├── schema.mjs          # toggle and toggleEnd nodes (level 0-4) with the arrow; keys; move/cut whole toggle
├── folding.mjs         # NEW: closed-toggle state, hiding decoration, balance repair, cursor kept out of hidden blocks
├── insert.mjs          # "/" menu: Toggle, Toggle H1 to H4
├── menus.mjs           # block actions: Turn into toggle / Turn into text
├── clipboard.mjs       # copy gives readable text; paste rebuilds toggles
├── blocks.mjs          # Enter and Shift+Tab inside toggles; handle drags the whole toggle
└── index.mjs           # fold state option and wiring
note-editor.css         # arrow, toggle heading sizes, hidden blocks
Notes.dc.html, Task.dc.html   # pass the per-note fold state
tests/
├── notes-markdown.test.js, note-toggle.test.js
└── browser/toggle.spec.js (+ extended specs)
```

**Structure Decision**: single project, extending `note-editor/` as before. One new module, `folding.mjs`.

## Complexity Tracking

| Item | Why needed | Simpler option rejected because |
|---|---|---|
| Hidden `toggleEnd` marker block | Any block type must be able to sit inside a toggle without changing its own rules, and the writer keeps one document block per stored block | A nested node that wraps blocks would change how every block type, the tree rules, copy, move and the reader find their blocks |
| Strict stored form with `plain` fallback | Keeps Markdown readable elsewhere and never loses text | A custom marker would show as junk in other readers |

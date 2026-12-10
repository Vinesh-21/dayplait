# Tasks: Toggle Blocks in Notes

**Input**: Design documents from `specs/003-toggle-blocks/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/toggle-marker.md, quickstart.md

**Tests**: Included. Constitution I and IV require a test for any change to saving and for every fix, and Notes rule 10 requires empty-state scenarios. Write each test first and see it fail, then build.

**Organization**: By user story. Paths are relative to the repository root. Run `npm run build` before any browser test, and check that it printed "built". Use a throwaway storage folder for any run of the desktop app.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: US1 to US4, matching spec.md

---

## Phase 1: Setup

- [X] T001 Add `tests/note-toggle.test.js` to the `test` script in `package.json`
- [X] T002 [P] Helpers to find a toggle by title and its arrow, defined at the top of `tests/browser/toggle.spec.js` (no change to `tests/browser/support/editor.js` was needed)

---

## Phase 2: Foundational (blocks every story)

**Purpose**: the stored form, the `fold` count on every block, and hiding. All stories use these.

- [X] T003 [P] Write failing tests for the stored form per `contracts/toggle-marker.md`: read a plain toggle and each heading level 1 to 4, nested toggles to depth 4, empty toggle, round trip of unchanged text, and each failure case (attribute, text beside a tag, missing or extra `</details>`, depth 5) read as `plain` with every character kept, in `tests/notes-markdown.test.js`
- [X] T004 [P] Write failing tests that blocks keep their own type and stored text inside a toggle: heading, bulleted, numbered and to-do items (with list depth), quote, code fence, divider, table, picture, page row, in `tests/note-toggle.test.js`
- [X] T005 Teach `split()` and `read()` in `note-editor/markdown.mjs` to read the toggle form and give every block a `fold` count (data-model.md `Editor block.fold`); keep the rule that all `gap + raw` plus `tail` equals the body; fall back to `plain` when unbalanced (research R3)
- [X] T006 Teach the writer in `note-editor/markdown.mjs` (`serialise`, `standardForm`, `remember`) to write toggles and the lines that close them, with the blank lines in the contract and unchanged text kept (depends on T005)
- [X] T007 Add the `toggle` node (data-model.md `toggle.level`) and a `fold` attribute (data-model.md `Editor block.fold`) to every block type in `note-editor/schema.mjs`, converted both ways with the Markdown blocks, and `fold` in the copy and paste HTML attributes (depends on T005)
- [X] T008 Add `note-editor/folding.mjs`: a ProseMirror plugin holding the closed toggles of the note, a `nt-folded` decoration on hidden blocks, a transaction meta that opens or closes without touching the document or the history, and a rule that moves a cursor out of a hidden block to the toggle's title (research R4, R6)
- [X] T009 Draw the toggle in `note-editor/schema.mjs` node view and `note-editor.css`: an arrow `button` with `aria-expanded` and a name ("Open toggle" or "Close toggle"), the title, heading sizes for levels 1 to 4 from the existing heading styles, indent by `fold`, `nt-folded { display: none }`, focus ring, light and dark, 340 px
- [X] T010 Wire the plugin and an `options.folds` object (research R5) in `note-editor/index.mjs`; make `WDNotes.plain` (where it is defined, used by `WD.noteText` in `store.js`) drop the three tag lines so search does not match them

**Checkpoint**: T003 and T004 pass; a body with toggles shows, folds, and saves back unchanged.

---

## Phase 3: User Story 1 - Fold away detail under a toggle (P1)

**Goal**: a Toggle block that holds any block.
**Independent Test**: spec Story 1 and quickstart steps 1, 2 and 5.

- [X] T011 [P] [US1] Write browser tests for scenarios 1 to 9: add from "/", close and open, Enter inside, leave with Enter on an empty line and with Shift+Tab, keyboard open and close with Enter and Space, nesting, empty toggle, any block type inside (including table and picture), reload shows open, in `tests/browser/toggle.spec.js`
- [X] T012 [US1] Add Toggle to the "/" menu (filter words `toggle`, `fold`, `details`) on both Notes and Tasks pages in `note-editor/insert.mjs`
- [X] T013 [US1] Enter at the end of an open title starts a block inside; Enter on an empty inner line lowers `fold` by one; Shift+Tab lowers a list item's `depth` first, then `fold` (data-model.md `Editor block.fold`, research R6); Enter at the end of a closed title starts a block after the toggle and its contents, in `note-editor/schema.mjs` (keys) and `note-editor/blocks.mjs`
- [X] T014 [US1] Keep the closed toggles of each note (order plus title) in memory in `Notes.dc.html` and `Task.dc.html` and pass them as `folds`; the state survives switching notes and every toggle starts open when the app starts (FR-011); test both
- [X] T015 [US1] Make opening and closing leave `updatedAt`, `onChange` and Undo untouched (FR-010), covered by a test in `tests/browser/toggle.spec.js`
- [X] T016a [US1] Tab raises `fold` of a block after a toggle or inner block (up to the toggle's fold + 1); a block dropped between inner blocks takes its upper neighbour's `fold`; tests for both in `tests/browser/toggle.spec.js`, in `note-editor/blocks.mjs`
- [X] T016 [US1] Confirm pasting and dropping a picture with the cursor inside a toggle puts it inside that toggle, in `note-editor/blocks.mjs`

**Checkpoint**: Story 1 works on its own with plain toggles.

---

## Phase 4: User Story 2 - Toggle headings (P1)

**Goal**: Toggle H1 to H4 and converting to and from them.
**Independent Test**: spec Story 2 and quickstart steps 3 and 4.

- [X] T017 [P] [US2] Write browser tests for scenarios 1 to 6: the menu lists all five and filters on "toggle" and "h2"; each level looks like its heading; closing an H1 hides an H2 inside it, opening restores the H2 as left; converting a heading and a `####` line, in `tests/browser/toggle.spec.js`
- [X] T018 [US2] Add Toggle H1 to H4 to the "/" menu in `note-editor/insert.mjs`
- [X] T019 [US2] Add "Turn into toggle" and "Turn into text" to the block actions in `note-editor/menus.mjs`, keeping the text and the level (data-model.md `toggle.level`; 1 to 3 back to a heading), turning a `####` plain line into level 4 and level 4 back into a `#### text` plain line, and lowering the fold of the contents when a toggle becomes text (data-model.md "Rules for the blocks")
- [X] T020 [US2] Add no heading level 4 outside toggles; check `####` still shows as written, in `tests/notes-markdown.test.js`

---

## Phase 5: User Story 3 - Keep notes readable everywhere (P2)

**Goal**: plain Markdown, older versions and exports lose nothing.
**Independent Test**: spec Story 3 and quickstart steps 6 and 8.

- [X] T021 [P] [US3] Write tests: a note with no toggles opens, shows and saves unchanged; a note with toggles keeps every title and inner block through save, reload, backup, and Markdown export of a closed toggle, in `tests/note-toggle.test.js` and `tests/data.test.js`
- [X] T022 [P] [US3] Write a test that the previous reader, kept as a copy of `note-editor/markdown.mjs` from the last commit in `tests/fixtures/old-markdown.mjs`, keeps every line of a toggle body, in `tests/note-toggle.test.js`
- [X] T023 [US3] Copy: a whole toggle gives HTML with its contents and readable plain text; paste of that rebuilds the toggle; text pasted from other apps containing the three tag lines in the exact form becomes a toggle, in `note-editor/clipboard.mjs`
- [X] T024 [US3] Undo: adding or removing a toggle is one step each, and a closed toggle with the cursor on its hidden text goes back to the title on Undo, with tests in `tests/browser/toggle.spec.js`
- [X] T025 [US3] Edit as Markdown on a toggle shows and saves the lines of the contract (`note-editor/menus.mjs`, `note-editor/blocks.mjs`)

---

## Phase 6: User Story 4 - Move, find and search around toggles (P2)

**Goal**: toggles behave like other blocks.
**Independent Test**: spec Story 4 and quickstart step 7.

- [X] T026 [P] [US4] Write browser tests for scenarios 1 to 6: Move up, Move down and drag take the contents along; search finds a word in a closed toggle; "Turn into text" keeps everything; a note link and a page row in a closed toggle still count in "Linked from" and the sidebar tree; deleting a toggle with a page row keeps the child note at the top level; the same on the Tasks page, in `tests/browser/toggle.spec.js`
- [X] T027 [US4] Move, drag and delete act on the toggle and every block with a larger `fold` after it, reusing the nested item range helpers in `note-editor/schema.mjs` (`moveBy` and the range code near lines 560 to 720) and `note-editor/blocks.mjs` (handle drag)
- [X] T028a [US4] Browser tests: arrow keys, Home/End and Select All plus Delete across a closed toggle never leave the cursor in a hidden block, in `tests/browser/toggle.spec.js`
- [X] T028 [US4] Delete a selection that covers a closed toggle: hidden blocks are deleted too and one Undo brings them back, in `note-editor/folding.mjs`
- [X] T029 [US4] Check `tree.rows` in `note-editor/tree.mjs` and `WD.noteText` search read blocks inside toggles; add a test to `tests/note-tree.test.js`

---

## Phase 7: Polish and cross-cutting

- [X] T030 [P] Accessibility and focus check: Tab reaches each arrow, focus is visible in light and dark, `aria-expanded` is announced, no control without a name, in `tests/browser/toggle.spec.js`
- [X] T031 [P] Touch check: tapping the arrow opens and closes a toggle (`tests/browser/touch.spec.js`), and the Tasks-page toolbar block menu offers or ignores toggles consistently; 340 px check for nested toggles and a toggle holding a table and a picture, in `tests/browser/narrow.spec.js`
- [X] T032 [P] Performance check: a toggle of 500 blocks opens and closes in under 100 ms (FR-019), and typing in a 2,000-block note with toggles stays under 100 ms, in `tests/browser/history-speed.spec.js`
- [X] T033 [P] Update `docs/USAGE.md` (Writing: Toggle and Toggle H1 to H4, stored form, open state not saved, the "/" list) and `CHANGELOG.md`
- [X] T034 [P] Update the "/" list and the Notes constitution check in `specs/002-lite-notion-note-page/spec.md` and `specs/001-wysiwyg-note-editor/spec.md` to mention toggles
- [X] T035 Run every step of `quickstart.md`, then `npm test`, `npm run build`, `npx playwright test` and `cargo test`; say plainly what was not tried (Windows, touch hardware)

---

## Dependencies and order

- Phase 1, then Phase 2 (T003 and T004 first, then T005 to T010 in order), then the stories.
- US1 and US2 can follow Phase 2 in either order; US2 reuses the menu code of T012.
- US3 needs US1. US4 needs US1.
- Polish last.

## Parallel examples

- Phase 2: T003 and T004 together.
- After Phase 2: T011 (US1 tests) with T017 (US2 tests).
- Polish: T030, T031, T032, T033 together.

## Implementation strategy

1. MVP: Phases 1, 2 and 3 (a plain toggle that holds any block). Stop and check against quickstart steps 1, 2 and 5.
2. Add US2 (toggle headings), then US3 (storage and copy), then US4, then Polish.
3. Ship only when quickstart steps 1 to 10 and every check in the constitution pass; state anything not tried.

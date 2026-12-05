# Tasks: Lite-Notion Note Page

**Input**: Design documents from `specs/002-lite-notion-note-page/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/page-marker.md, contracts/note-tree.md, quickstart.md

**Tests**: Included. Constitution I and IV require a test for any change to saving or migration and for every fix, and Notes rule 10 requires empty-state scenarios. Write each test first and see it fail.

**Organization**: By user story. Paths are relative to the repository root. Use a throwaway storage folder for any run of the desktop app.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: US1 to US5, matching spec.md

---

## Phase 1: Setup

- [X] T001 Add `tests/note-tree.test.js` to the `test` script in `package.json`
- [X] T002 [P] Create test fixtures for old 0.5.1 data (notes with tags, tasks, no `parent` or `collection`; a note with a hand-made loop; a child with no row) in `tests/fixtures/notes/tree.json`

---

## Phase 2: Foundational (blocks every story)

**Purpose**: stored fields, page marker and tree rules that all stories use.

- [X] T003 [P] Write failing tests for the page marker (round trip, near misses, inside code fence, `plain()` shows title) per `contracts/page-marker.md` in `tests/notes-markdown.test.js`
- [X] T004 [P] Write failing tests for tree rules (children order, `canMove` at depth 1, 2 and 5, `move`, `removeRow`, `deleteNote` count, `reconcile` idempotent, rowless child gains a row, duplicate rows) per `contracts/note-tree.md` in `tests/note-tree.test.js`
- [X] T005 [P] Write failing migration tests: every note gets `parent` and `collection`; loops cut; missing ids emptied; tags kept; `updatedAt` unchanged; running twice changes nothing, in `tests/data.test.js`
- [X] T006 Add the `page` block to `split`, `read`, `write`, `openBlock`, `applyBlock`, `plain` in `note-editor/markdown.mjs` so T003 passes
- [X] T007 Create `note-editor/tree.mjs` with every function in `contracts/note-tree.md` so T004 passes
- [X] T008 Migrate notes in `migrate()` in `store.js`: fill and validate Note.parent and Note.collection per data-model.md (migration rules 1 to 5), using `reconcile` from the tree module, so T005 passes. Keep `tags` and every existing field
- [X] T009 Make `store.js` also repair imported data (backup, board file) through the same function, and keep both fields through load and save
- [X] T010 Make `deleteCollection` in `Canvas.dc.html` clear `collection` on notes as well as boards, and change its dialog text in `canvas-editor.js` (`delcoll`) to say boards and notes are kept
- [X] T011 Add a `page` node and row view (fixed page symbol, current title, "Missing page", open on click, accessible name) in `note-editor/schema.mjs`, styled with existing tokens in `note-editor.css` for light and dark

**Checkpoint**: `npm test` passes; old data opens with every note at the top level.

---

## Phase 3: User Story 1 - Write in a single-surface body (P1) 🎯 MVP

**Goal**: toolbar-free single surface with the listed blocks and key rules.
**Independent Test**: open an old note, add one of each block, edit as Markdown, reload, content intact (spec Story 1).

- [X] T012 [P] [US1] Write browser tests for scenarios 1 to 7 (in-place Markdown, Enter, empty item ends list, Shift+Enter, Esc, to-do toggle saved at once, empty note prompt) and that an edit is still there after reload with no save action (SC-003) in `tests/browser/lite-page-write.spec.js`
- [X] T013 [US1] Stop mounting the floating toolbar and keep shortcuts for bold, italic, code and link, in `note-editor/index.mjs`
- [X] T014 [US1] Update browser specs that use the toolbar (`tests/browser/formatting.spec.js`, `keyboard.spec.js`, `narrow.spec.js`, `touch.spec.js`) to use shortcuts and typing instead
- [X] T015 [US1] Show an empty-note prompt ("Type / to add a block") on a note with an empty body in `note-editor/index.mjs`
- [X] T016 [US1] Check Enter in a filled and an empty to-do, bulleted and numbered item, Shift+Enter inside a list item, and Esc while the "/" menu is open (spec FR-009 and Edge Cases); fix any gap in `note-editor/blocks.mjs`

**Checkpoint**: Story 1 works alone on the current page layout.

---

## Phase 4: User Story 2 - Add and rearrange blocks (P1)

**Goal**: "/" menu with the listed types, hover controls, reorder by drag and without it.
**Independent Test**: create a heading with "/" then move it by handle and by menu (spec Story 2).

- [X] T017 [P] [US2] Write browser tests for scenarios 1 to 8 (menu list, filtering, first match on Enter, no match closes, + adds line, drag, handle click, non-drag move) in `tests/browser/lite-page-blocks.spec.js`
- [X] T018 [US2] (reversed by T053) Limit the "/" menu to text, Heading 1 to 3, bulleted, numbered, to-do, quote, code block and Page in `note-editor/menus.mjs`; stored dividers, tables and pictures still render and round-trip
- [X] T019 [US2] Close the menu and keep typed text when nothing matches and Enter is pressed, in `note-editor/menus.mjs`
- [X] T020 [US2] Check that the block actions menu offers Move up and Move down as real buttons with accessible names, and that moving by them gives the same result as dragging, in `note-editor/blocks.mjs`

**Checkpoint**: Stories 1 and 2 work together.

---

## Phase 5: User Story 3 - Sub pages as blocks (P1)

**Goal**: Page blocks, tree order from rows, drag (the "Move to" select was removed later, see T049), cycle safety.
**Independent Test**: two sub pages, reorder rows, sidebar follows; delete a row, note survives (spec Story 3).

- [X] T021 [P] [US3] Write browser tests for scenarios 1 to 10 (create, open, order, rename shows in row, delete row keeps note, drag onto, drag out, "Move to", cycle refused, old notes unchanged) and that pasting a marker copied from another note stays link-only in `tests/browser/lite-page-subpages.spec.js`
- [X] T022 [US3] Add Page to the "/" menu: create a child via `addPage`, set Note.parent and Note.collection, insert the row at the cursor, in `note-editor/menus.mjs` and `note-editor/index.mjs`
- [X] T023 [US3] Wire page row callbacks (open, remove row → `removeRow`) through the editor options in `Notes.dc.html` `editorOptions` and `note-editor/index.mjs`
- [X] T024 [US3] Detect rows added or removed by any body edit (typing, paste, Markdown view) and apply tree rules: a removed row detaches its child, a pasted row for another note's child stays link-only, in `Notes.dc.html` `onChange` and, for paste, `note-editor/clipboard.mjs`
- [X] T025 [US3] Replace the flat note list with a tree (children ordered by rows, collapse and expand with `aria-expanded`, current note marked) in `Notes.dc.html`
- [X] T026 [US3] Drag a note onto another in the tree to nest (row appended), onto a "Top level" strip to un-nest, with a visible drop target, in `Notes.dc.html`
- [X] T027 [US3] (superseded by T049: the select was removed on 2026-12-05) Add a "Move to" select (allowed parents only, plus Top level) on the note page and in each row's menu, using `canMove`; show the refusal message "A note cannot go inside its own sub pages", in `Notes.dc.html`
- [X] T028 [US3] Run `reconcile` after a change made outside this page (another window, a restored backup) so rowless children gain a row, in `Notes.dc.html`; load-time repair is already done by T008

**Checkpoint**: Stories 1 to 3 give the MVP: write, arrange, nest.

---

## Phase 6: User Story 4 - Top bar, title and properties (P2)

**Goal**: breadcrumb, pin icon, Delete with counts, serif title, property block.
**Independent Test**: open a nested note, climb the breadcrumb, pin, rename, delete a note with sub pages (spec Story 4).

- [X] T029 [P] [US4] Write browser tests for scenarios 1 to 11 including no-task, no-collection, no-notes and empty-collection states, and collection delete keeping notes, in `tests/browser/lite-page-top.spec.js`
- [X] T030 [US4] Build the top bar: clickable breadcrumb (collection / ancestors / title, shortens at 340 px), Delete (the pin icon button was removed by T049), in `Notes.dc.html`
- [X] T031 [US4] Delete via `deleteNote` with `WD.confirm` naming the note and, when present, how many sub pages go with it; on desktop keep a backup first and in the browser offer Undo (FR-025a), in `Notes.dc.html` and `store.js`
- [X] T032 [US4] Replace the title input with a large serif borderless title that saves at once and updates breadcrumb, tree and rows, in `Notes.dc.html` and `note-editor.css`
- [X] T033 [US4] Build the property block: Task (reworked as several Tasks by T048), Collection (read-only after T049), Edited, editing Note.collection from data-model.md, in `Notes.dc.html`
- [X] T034 [US4] Hide the tag input and tag tabs (stored `tags` stay and remain searchable) in `Notes.dc.html`
- [X] T035 [US4] Add collection grouping to the tree, a create, rename and confirmed-delete control for collections (reusing `d.collections`), and the no-notes and empty-collection states with a "New note" button that creates in the chosen collection, in `Notes.dc.html`

---

## Phase 7: User Story 5 - Links and backlinks (P3)

**Goal**: `[[Note title]]` resolves reliably, "Linked from" with empty state.
**Independent Test**: link B from A, open B, A listed and opens (spec Story 5).

- [X] T036 [P] [US5] Write tests for scenarios 1 to 5 (resolved, unresolved, two backlinks, none, rename leaves `[[Old title]]` unresolved and rewrites nothing) in `tests/note-links.test.js` and `tests/browser/lite-page-links.spec.js`
- [X] T037 [US5] Resolve duplicate titles to the oldest note and match without regard to case in `Notes.dc.html` `openByTitle` and `note-editor/links.mjs`
- [X] T038 [US5] Always show a "Linked from" section with an empty message, as a list of real buttons, in `Notes.dc.html`
- [X] T039 [US5] Match links and "Linked from" on the current title at display time and never rewrite other notes' bodies on rename, in `note-editor/index.mjs` and `Notes.dc.html`

---

## Phase 8: Polish and cross-cutting

- [X] T040 [P] Check every new control for a real element, accessible name and visible focus; add `aria-label` to icon-only buttons, in `Notes.dc.html` and `note-editor.css`
- [X] T041 [P] Check light and dark mode and a 340 px window for every new element; extend `tests/browser/narrow.spec.js`
- [X] T042 [P] Add a check for SC-011 (2,000-block note, 1,000-note tree) to `tests/browser/history-speed.spec.js`
- [X] T043 Update `docs/USAGE.md` and `CHANGELOG.md` (sub pages, toolbar removed, collections now hold notes)
- [X] T044 Run the quickstart by hand on a throwaway folder and note anything not tried; run `npm test`, `npm run build`, `npm run test:browser` and `cargo test`

---

## Dependencies and order

- Phase 1 → Phase 2 → stories. Phase 2 blocks all stories.
- US1 and US2 are independent of each other after Phase 2; both edit the editor files (`index.mjs`, `menus.mjs`), so do them in order if one person works.
- US3 needs T006 to T011. US4 needs T008 and benefits from US3's tree. US5 is independent.
- Within a story: tests first, then editor, then page.

## Phase 7: Design reference revision (2026-12-05)

**Purpose**: Bring the page in line with `mock ui/` and the owner's follow-up decisions, and the constitution v1.3.0.

- [X] T045 [US4] Rebuild the Notes page layout in `Notes.dc.html`: collapsible sidebar with collection groups, Unsorted, counts, hover actions, inline create and rename of collections; top bar; 44 px serif title; property block; "Updated · Created" stamp; narrow-window padding.
- [X] T046 [US3] Add `moveNear` and `moveToCollection` to `note-editor/tree.mjs`, with drop zones (before, after, inside) on rows and drop on groups in `Notes.dc.html`; unit tests in `tests/note-tree.test.js`, browser tests in `tests/browser/lite-page-subpages.spec.js`.
- [X] T047 [US4] Count only main pages in each collection group (FR-005a); delete a collection moves its notes to Unsorted.
- [X] T048 [US4] Several linked tasks: `tasks` list with `task` as first (`noteTasks` and migration in `store.js`, task delete, Markdown export in `store.js` and `tauri-bridge.js`, Task page lists every linked note); picker, confirm and unlink in `Notes.dc.html`; tests in `tests/data.test.js` and `tests/browser/lite-page-top.spec.js`. Data model: `tasks`.
- [X] T049 [US4] Remove the pin button and pin icon, the "Move to" select and the Collection select (collection shown only); keep `pinned` stored; update browser tests, `docs/USAGE.md` and `CHANGELOG.md`.
- [X] T050 [US3] Owner confirmed on 2026-12-05: moving a note into another note or collection stays drag-only, with no shortcut (constitution Notes rule 5 exception).
- [X] T051 [P] [US4] The delete-collection dialog now says main pages and the pages inside them; a row shows how many pages are directly inside a note (`kidCount`); test in `tests/browser/lite-page-top.spec.js`.
- [X] T052 [P] Update specs/001-wysiwyg-note-editor and `docs/` pages that still describe the Notes toolbar and the Divider, Table and Image menu entries on the Notes page.

- [X] T053 Restore Divider, Table and Image in the Notes "/" menu (`typesFor` in `note-editor/insert.mjs`), update `tests/browser/lite-page-write.spec.js`, `docs/USAGE.md`, `CHANGELOG.md`; the toggle feature needs them.

## Parallel examples

- Phase 2: T003, T004, T005 together (three test files).
- After Phase 2: US1 (T012) and US5 (T036) tests together; US4 (T029) with US3 (T021).
- Polish: T040, T041, T042 together.

## Implementation strategy

1. MVP: Phases 1, 2, 3, 4, 5. Stop and check against the quickstart.
2. Add US4, then US5, then Polish.
3. Ship only when the quickstart steps 1 to 10 and every check in constitution IV pass; state anything not tried.

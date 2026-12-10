# Research: Lite-Notion Note Page

## R1. Reuse the editor

**Decision**: Keep the TipTap/ProseMirror editor from feature 001 and add one block type.
**Rationale**: It already has the "/" menu, hover + and drag handle, click-handle-to-edit-Markdown,
Enter/Shift+Enter/Esc rules, to-do toggling and `[[links]]`. The stored-text preservation tests protect
existing notes. Rebuilding would risk data for no gain.
**Alternatives**: a new editor (rejected: risk and size); text area with preview (rejected by spec).

## R2. Where `parent` and the page row live

**Decision**: `parent` is a stored field on the child. The page row is the marker line in the parent's
body. Order comes only from the order of markers; there is no stored order list.
**Rationale**: Spec FR-017/018 and constitution Notes 3. The field answers "who is my parent" in one
step; the body answers "in what order". Disagreements are repaired by rule (spec clarifications 1 and 2):
a missing row is added at the end of the parent's body; extra rows are links only.
**Alternatives**: store children list on parent (rejected: second copy); infer parent from markers only
(rejected: a note with two rows has no single answer, and old notes carry no marker).

## R3. Collections

**Decision**: Reuse the existing `d.collections` list; notes get `collection` (id or empty).
**Rationale**: One list, one set of create/rename/delete rules, no second format. Deleting a collection
clears `collection` on boards and notes, never deleting either. Its dialog says boards and notes are kept.
**Alternatives**: a separate `noteCollections` list (rejected: duplicates the concept, doubles repair code).
**Risk**: a collection now holds boards and notes, so the Canvas dialog wording changes.

## R4. Where tree rules run

**Decision**: A pure module `tree.mjs` with `children`, `ancestors`, `descendants`, `canMove`, `move`,
`removeRow`, `reconcile`, `deleteCount`. The page calls it; `store.js` calls `reconcile` from `migrate()`.
**Rationale**: Testable with `node --test`; one place for the cycle rule.
**Alternatives**: logic inside the page component (rejected: untestable, and Task and search pages need it).

## R5. Toolbar and unsupported blocks

**Decision**: Do not mount the floating toolbar. Keep keyboard shortcuts for bold, italic, code, link.
Divider, table and image were first removed from the "/" menu; the owner restored them on 2026-12-05 (the menu on the Notes page offers every block plus Page). Existing ones always rendered and round-tripped.
**Rationale**: Spec says no toolbar and lists supported blocks. Removing the ability to open existing
content would lose data (constitution I).
**Alternatives**: delete those blocks (rejected); keep them out of the menu (tried, then reversed: a toggle must be able to hold them, specs/003-toggle-blocks).
**Note**: this changes feature 001's behaviour, so its docs and the browser specs that use the toolbar
must be updated.

## R6. Drag and drop in the sidebar

**Decision**: Native drag events on tree rows, drop onto a row to nest, onto a row's top or bottom edge to place before or after,
and onto a collection group to un-nest. A "Move to" select was built first and removed by the owner on 2026-12-05.
**Rationale**: Native events need no dependency and match the editor's own handle code. Without the select this move has no keyboard path: a recorded exception to Notes 5, confirmed by the owner.

## R7. Tasks property

**Decision** (revised 2026-12-05): a note links to several tasks. `tasks` is the list and `task` stays as its first, so older copies read it. A migration builds `tasks` from `task`.
**Rationale**: the design reference shows several linked tasks. Keeping `task` avoids breaking older versions.

## R8. Performance targets

**Decision**: 2,000 blocks per note, 1,000 notes, 100 ms per typed character or tree move.
**Rationale**: Inherited from feature 001 (10,000 words) and sized for one person's notebook.

## R9. Deleting a note

**Decision**: Delete removes the note and all descendants, removes its row from its parent's body, and
shows the count. Tasks and other notes' `[[links]]` are untouched (links become unresolved).
**Rationale**: Matches spec FR-004. A cascade removes several notes, so FR-025a requires a desktop backup
before it (constitution I) and an Undo in the browser version.

## R10. Rename and links

**Decision**: A rename never rewrites other notes' bodies. `[[Old title]]` stays as written and shows
unresolved until edited; "Linked from" uses the current title.
**Rationale**: Bodies change only by editing (constitution I, Notes 1). Rewriting would touch notes the
person did not open.
**Alternatives**: rewrite links on rename (rejected: silent edits to other notes); id-based links
(rejected: second storage format).

## R11. Page symbol

**Decision**: One fixed symbol for every page row; no `icon` field.
**Rationale**: Nothing to migrate and nothing in the spec needs a choice of icons.

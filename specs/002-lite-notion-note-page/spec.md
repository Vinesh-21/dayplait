# Feature Specification: Lite-Notion Note Page

**Feature Branch**: `002-lite-notion-note-page`

**Created**: 2026-12-05

**Status**: Draft

**Input**: User description: "Redesign the note page as a lite-Notion page: a top bar with breadcrumb and Delete; a large borderless serif title; a property block (Tasks, Collection, Edited); and a single-surface block body editor with a slash menu, hover controls, and sub pages that are blocks in the parent's body. Notes link to each other with [[Note title]] and show a "Linked from" list."

## Clarifications

### Session 2026-12-05

- Q: When a note's parent says it belongs under page P but P's body has no page row for it, what should the app do? → A: Keep the note under P and add the missing page row at the end of P's body.
- Q: When the same page marker appears twice in one body, or in several notes' bodies, where does the child appear in the sidebar tree? → A: The note's `parent` decides; only the row in that parent's body places it (the first, if repeated). Other rows are shown as links and kept.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Write in a single-surface body (Priority: P1)

A person opens a note and writes directly in its body. Everything is shown formatted in one surface, with no toolbar and no separate preview. They add text, headings, lists, to-dos, quotes and code, and change any block's Markdown in place.

**Why this priority**: Writing is the core job of a note. Without it nothing else in the page matters.

**Independent Test**: Open an existing note, add one block of each type, edit each as Markdown, reload, and confirm the content and formatting are intact.

**Acceptance Scenarios**:

1. **Given** a note is open, **When** the person clicks a block, **Then** that block shows its Markdown for editing in place and everything else stays formatted.
2. **Given** the cursor is in a bulleted, numbered or to-do item with text, **When** they press Enter, **Then** a new item of the same kind starts below.
3. **Given** the cursor is in an empty list item, **When** they press Enter, **Then** the list ends and a plain text line follows.
4. **Given** the cursor is in a block, **When** they press Shift+Enter, **Then** a line break is added inside the same block.
5. **Given** a block is being edited, **When** they press Esc, **Then** editing ends and the block shows formatted.
6. **Given** a to-do block, **When** they click its checkbox, **Then** it toggles without entering edit mode and the change is saved at once.
7. **Given** a note with an empty body, **When** it is opened, **Then** a single empty line is ready to type in, with a hint that "/" adds blocks.

---

### User Story 2 - Add and rearrange blocks (Priority: P1)

A person types "/" to open a block-type menu, filters it by typing, and presses Enter to choose. Hovering any block shows a + to add a line below and a drag handle on the left. Dragging the handle reorders blocks; clicking it edits the block as Markdown.

**Why this priority**: Without the slash menu and block controls the supported block types are hard to reach.

**Independent Test**: Use "/" to create a heading, then reorder it above another block using the handle, then do the same using the non-drag alternative.

**Acceptance Scenarios**:

1. **Given** the cursor is on an empty line, **When** they type "/", **Then** a menu lists text, Heading 1 to 3, bulleted list, numbered list, to-do, quote, code block and Page.
2. **Given** the menu is open, **When** they type letters, **Then** the list narrows to matching types, and Enter picks the first match.
3. **Given** the menu is open and nothing matches, **When** they press Enter, **Then** the menu closes and the typed text stays as text.
4. **Given** a block is hovered, **When** the pointer rests on it, **Then** a + and a drag handle appear on its left.
5. **Given** the + is clicked, **Then** an empty line is added below that block and focused.
6. **Given** the drag handle is dragged, **When** dropped between blocks, **Then** the block moves there and the order is saved.
7. **Given** the drag handle is clicked, **Then** the block opens for editing as Markdown.
8. **Given** a person who does not drag, **When** they use the block's menu or move buttons on the handle, **Then** they can move it up or down with the same result.

---

### User Story 3 - Sub pages as blocks (Priority: P1)

Choosing Page from the "/" menu creates a new note titled "Untitled" as a child of the current one and inserts a row in the body showing a page symbol and its title. Clicking the row opens the child. The row moves like any other block, and the sidebar tree order follows the order of page rows in the parent.

**Why this priority**: This replaces the separate sub-page section and defines how notes nest.

**Independent Test**: Create two sub pages, reorder their rows, and confirm the sidebar tree shows the same order; delete one row and confirm the note still exists at the top level of its collection.

**Acceptance Scenarios**:

1. **Given** a note is open, **When** they choose Page from the menu, **Then** a new untitled note is created as its child and a row with a page symbol and its title appears at that position.
2. **Given** a page row, **When** it is clicked, **Then** the child note opens.
3. **Given** two page rows, **When** one is moved above the other, **Then** the sidebar lists the children in the new order.
4. **Given** a child is renamed, **Then** its row and sidebar entry show the new title.
5. **Given** a page row, **When** the person deletes it, **Then** the child moves to the top level of its collection and is not deleted.
6. **Given** a note is dragged onto another in the sidebar, **Then** it becomes a child and a page row is added at the end of the target's body.
7. **Given** a child is dragged out of its parent in the sidebar, **Then** its page row is removed from the parent's body.
8. **Given** a note dragged onto the top edge or bottom edge of another note in the sidebar, **Then** it is placed before or after it, as a page of the same parent (its row goes next to the other's row), or among the top-level notes of that collection. Dropped on a collection group or Unsorted, it goes to the top level of that group.
   - Known exception (constitution Notes rule 5): moving an existing note into another note or collection is drag-only. By the owner's decision on 2026-12-05 the "Move to" and Collection dropdowns were removed. The owner confirmed on 2026-12-05 that it stays drag-only, with no keyboard shortcut.
9. **Given** a note, **When** they try to move it into itself or any of its own sub pages, **Then** the move is refused with a short message and nothing changes.
10. **Given** a note with no parent information, **Then** it appears as before at the top level of its collection with no change to its content.

---

### User Story 4 - Top bar, title and properties (Priority: P2)

The note page opens with a top bar: a breadcrumb of collection, parent pages and title; and Delete. Below is a large serif borderless title, then a property block showing Tasks, Collection and Edited.

**Why this priority**: Orientation and housekeeping around the writing surface.

**Independent Test**: Open a nested note, use the breadcrumb to go up, edit the title, and delete a note that has sub pages.

**Acceptance Scenarios**:

1. **Given** a nested note, **When** a parent page in the breadcrumb is clicked, **Then** that page opens. The collection (or Unsorted) at the start is a label, not a link.
2. **Given** the note page, **Then** there is no pin button. A note's stored `pinned` value is kept.
3. **Given** the title, **When** it is edited, **Then** it saves immediately and the breadcrumb, sidebar and any page rows update.
4. **Given** a note with sub pages, **When** Delete is chosen, **Then** a confirmation dialog states how many sub pages (at all depths) will be deleted with it.
5. **Given** a note without sub pages, **When** Delete is chosen, **Then** a confirmation dialog names the note and states that it will be deleted.
6. **Given** the property block, **Then** it shows every linked task (id, title and status), the collection (read-only) and "Updated … · Created …".
7. **Given** a note with no linked task, **Then** the Tasks property offers "Link a task". With some linked, it offers "Link another task".
8. **Given** a note is not in any collection, **Then** the Collection property shows "Unsorted". It cannot be changed on the note; dragging the note to another group changes it.
12. **Given** "Link a task", **When** a task is chosen in the search list, **Then** a confirmation (with Back) states the note and task, and only "Link task" links it. A note may link to several tasks, and each of those tasks shows the note.
13. **Given** a linked task, **When** its unlink button is pressed, **Then** a confirmation states what is affected, and only confirming unlinks it.
9. **Given** there are no notes at all, **When** the Notes page opens, **Then** it shows a message that there are no notes and a "New note" button, and no empty note page.
10. **Given** a collection with no notes, **Then** its group says it is empty, and its "Add a note" button creates a note in that collection.
11. **Given** a collection is deleted, **When** the person confirms the dialog that says its notes and boards are kept, **Then** those notes stay and move to Unsorted.

---

### User Story 5 - Link notes and see backlinks (Priority: P3)

A person writes [[Note title]] in a note to link to another note. Each note shows a "Linked from" list of notes that link to it.

**Why this priority**: Valuable, but the page works without it.

**Independent Test**: Link note B from note A, open B, and confirm A is listed under "Linked from" and opens when clicked.

**Acceptance Scenarios**:

1. **Given** text contains [[Note title]] for an existing note, **Then** it is shown as a link that opens that note.
2. **Given** [[Unknown title]] with no matching note, **Then** it is shown as an unresolved link and does not break the page.
3. **Given** note B is linked from notes A and C, **Then** B shows both under "Linked from".
4. **Given** a note nothing links to, **Then** "Linked from" shows an empty message.
5. **Given** a note is renamed, **Then** "Linked from" and links are matched by the new title, and `[[Old title]]` text in other notes is left as written and shows as unresolved until it is edited. Other notes' text is never rewritten by a rename.

---

### Edge Cases

- Opening a note with Markdown the editor does not support: the text is kept and shown as plain text. Nothing is lost.
- Two notes with the same title: [[Title]] resolves to the oldest note with that title.
- A page marker in a body points to a note that no longer exists: the row shows "Missing page" and can be removed.
- A note has a parent but the parent's body has no page row for it: the note stays under that parent and a page row is added at the end of the parent's body.
- A page row points to a note whose parent is not this note, or the same marker appears more than once: only the first row in the note's actual parent's body places it in the tree. Other rows are shown as links and kept, and the note keeps its own parent.
- Deleting a page row from the parent while the child has sub pages of its own: the child keeps its own sub pages and moves to the top level of its collection.
- Deleting a collection: its notes are kept.
- A very long note or a long list of page rows: the page stays scrollable and usable.
- A narrow window: breadcrumb shortens, the property block wraps, hover controls stay reachable by touch and keyboard.
- Light and dark mode: all new elements remain readable with visible focus.
- The Esc key while the slash menu is open closes the menu before ending the edit.
- Empty states: no notes at all, an empty collection, and an empty note each show a clear message and a way to start.

## Requirements *(mandatory)*

### Functional Requirements

**Page layout**

- **FR-001**: The note page MUST show, in order: a top bar, a large serif borderless title, a property block (Task, Collection, Edited), then the body editor.
- **FR-002**: The top bar MUST show a breadcrumb of collection (or Unsorted), parent pages and title, where each parent page is clickable and the collection is a label.
- **FR-003**: The top bar MUST include a Delete button with an accessible name and visible focus. There is no pin button; the stored `pinned` value MUST be kept.
- **FR-004**: Delete MUST always ask for confirmation. If the note has sub pages, the dialog MUST state how many are deleted with it.
- **FR-005**: The property block MUST show every linked task, the collection (read-only) and the edited and created times. A note MAY link to several tasks: linking MUST go through a search list and a confirmation, and unlinking MUST ask for confirmation stating what is affected. `tasks` is the list and `task` MUST stay equal to its first entry. Each linked task MUST show the note.
- **FR-005a**: The Notes sidebar MUST group notes by collection, with Unsorted for the rest, and a count of main pages in each group (pages inside notes are not counted). A note that holds pages MUST show how many pages are directly inside it, beside its title. A person MUST be able to create (named in place), rename and delete collections there, collapse and open groups, and collapse the sidebar. Deleting a collection MUST ask for confirmation, say what it holds (main pages, and the pages inside them, apart from boards), and move its notes to Unsorted without deleting them.
- **FR-005b**: Top-level notes MUST keep their stored order, and the person's drag order MUST be kept; the list MUST NOT re-sort by last change. A pin MUST NOT affect order.

**Body editor**

- **FR-006**: The body MUST be a single formatted surface with no toolbar and no separate preview.
- **FR-007**: The body MUST support these blocks: text, heading levels 1 to 3, bulleted list, numbered list, to-do, quote, code block and Page, and also the divider, table and picture blocks the editor already has (restored to the "/" menu on 2026-12-05; see specs/003-toggle-blocks). Toggles and toggle headings (specs/003-toggle-blocks) are also in the menu.
- **FR-008**: Clicking a block MUST edit its Markdown in place.
- **FR-009**: Enter MUST add a new line and continue lists. Shift+Enter MUST break a line within a block. Esc MUST finish editing. Enter in an empty list item MUST end the list.
- **FR-010**: A to-do checkbox MUST toggle in place without entering edit mode.
- **FR-011**: Typing "/" MUST open a block-type menu that filters as the person types, and Enter MUST choose the first match. The menu MUST be operable by keyboard.
- **FR-012**: Hovering a block MUST show a + (add a line below) and a drag handle on its left. Dragging the handle MUST reorder blocks within the page. Clicking the handle MUST edit the block as Markdown.
- **FR-013**: Every drag action MUST have a non-drag alternative (such as move up and move down, or a dropdown), except moving an existing note into another note or collection in the sidebar (see FR-020).
- **FR-014**: Edits MUST be saved immediately with no save button.

**Sub pages and tree**

- **FR-015**: Choosing Page MUST create a new untitled note as a child and insert a row in the body showing a page symbol and its title. Clicking the row MUST open the child.
- **FR-016**: A page row MUST be stored in the body as the single-line marker `::page[<noteId>]`. A note's body MUST remain plain Markdown.
- **FR-017**: A note's place in the tree MUST come from its `parent` plus the page markers in the parent's body, with no second independent copy.
- **FR-017a**: A note MUST appear in the tree once, at the position of the first page row for it in its own parent's body. Any other rows for it MUST be shown as links and MUST NOT be removed or change its parent.
- **FR-018**: The sidebar tree order of children MUST follow the order of page rows in the parent.
- **FR-019**: Deleting a page row MUST move the child to the top level of its collection and MUST NOT delete it.
- **FR-020**: Dragging a note onto another in the sidebar MUST add a page row at the end of the target's body. Dragging a note out of its parent MUST remove the row. Dropping on the top or bottom edge of a note MUST place it before or after that note, and dropping on a collection group or Unsorted MUST take it to the top level of that group. This move is drag-only by the owner's decision of 2026-12-05 (a known accessibility exception, confirmed by the owner); creating a page, removing a page row and moving blocks keep non-drag paths.
- **FR-021**: A note MUST NOT be movable into itself or any of its own sub pages, by any means, and the refusal MUST be explained.
- **FR-022**: Notes without parent information MUST remain unchanged and appear at the top level of their collection.
- **FR-022a**: When a note has a parent whose body has no page row for it, the app MUST add a page row at the end of that body, keeping the note under that parent.

**Links**

- **FR-023**: [[Note title]] MUST resolve to a link to the note with that title, and unresolved links MUST be shown distinctly without errors.
- **FR-024**: Each note MUST show a "Linked from" list of notes that link to it, with an empty state.

**Data safety**

- **FR-025**: Any new note field MUST come with a migration that fills it for existing notes, and no existing field (including tags, even if hidden) MAY be dropped.
- **FR-025a**: Deleting a note that has sub pages removes several notes at once, so the desktop app MUST keep a copy of the data first, as for other bulk deletions, and the browser version MUST offer Undo for it.
- **FR-026**: Existing notes MUST open with all content intact, and deleting a collection MUST NOT delete its notes.

**Quality**

- **FR-027**: Every control MUST be a real button, input or link with an accessible name, visible focus and keyboard access, and icon-only buttons MUST have an aria-label.
- **FR-028**: The page MUST reuse existing design tokens and components and work in light and dark mode.
- **FR-029**: Each empty state (no notes, empty collection, empty note, no tasks, no backlinks) MUST show a clear message and a next step.

### Key Entities

- **Note**: A titled page with a Markdown body, an optional collection, an optional parent note, a list of linked tasks (`tasks`, with `task` as its first), an edited time, and any existing fields such as tags and the stored but no longer shown `pinned`.
- **Page row**: A block in a note's body that refers to a child note by its identifier and shows a page symbol and the child's title.
- **Collection**: A named group of notes, shown as a sidebar group. Removing it moves its notes to Unsorted.
- **Task link**: The relation between a note and a linked task. A note has any number, shown as chips in the property block.
- **Link and backlink**: A [[Note title]] reference from one note to another, and the reverse "Linked from" list.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A person can add a heading, a list, a to-do and a sub page to a new note using only "/" and the keyboard in under 1 minute.
- **SC-002**: 100% of existing notes open with their content unchanged after the redesign, including those without parent information.
- **SC-003**: 100% of edits are still present after closing and reopening the app, with no save action.
- **SC-004**: In every tested reorder or move, the sidebar order matches the order of page rows in the parent.
- **SC-005**: No tested move can place a note inside its own sub pages.
- **SC-006**: Every destructive action shown in this page (delete note, unlink task, delete collection) displays a confirmation that states what is affected before anything is removed.
- **SC-007**: Every action available by dragging can also be completed without dragging, except moving an existing note into another note or collection (a recorded exception, FR-020).
- **SC-008**: All controls on the page can be reached and used by keyboard alone, with focus visible in light and dark mode.
- **SC-009**: At the smallest supported window size, no control is out of reach and no text is unreadable.
- **SC-010**: Each of the three empty states (no notes, empty collection, empty note) is covered by an acceptance scenario and shows a message with a next step.
- **SC-011**: A note of 2,000 blocks stays editable with no noticeable delay while typing (under 100 ms per character), and a move in a tree of 1,000 notes shows its result within 100 ms.

## Assumptions

- The macOS and Windows apps and the browser version are in scope; phone browsers are out of scope, matching the earlier editor work.
- This redesign builds on the single-surface editor in specs/001-wysiwyg-note-editor, including its Markdown storage, and supersedes the parts of that spec that conflict with the toolbar-free design described here (the floating toolbar is not part of this feature; divider, table and image blocks were taken out of the Notes "/" menu in the first version of this feature and are brought back by specs/003-toggle-blocks, so toggles can hold them).
- Deleting a note deletes all of its sub pages at every depth, and the dialog count includes all of them. This differs from deleting a page row, which only detaches the child.
- Titles are matched for [[links]] without regard to case; duplicate titles resolve to the oldest note.
- "Edited" shows the note's last change time in the person's local format.
- The pin button was removed on 2026-12-05; pinned notes are no longer marked or ordered. The stored value is kept.
- The page layout follows the design reference in `mock ui/` (sidebar with collection groups, top bar, serif title, property block); its block editor is not used, the app's own editor is.
- Governed by the Notes section of the project constitution v1.3.0.

# Feature Specification: Toggle Blocks in Notes

**Feature Branch**: `003-toggle-blocks`

**Created**: 2026-12-05

**Status**: Draft

**Input**: User description: "in notes toggle - toggle , toggle H1 - Toogle H4"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Fold away detail under a toggle (Priority: P1)

A person writing a note adds a **Toggle** block: a line with a small arrow that opens and closes. Blocks placed inside it are hidden when it is closed and shown when it is open. This keeps long notes short, with the detail one click away. Inside a toggle a person can put any block the note editor offers: text, headings, bulleted, numbered and to-do lists, quotes, code blocks, dividers, tables, pictures, page rows, note links and task references, and other toggles.

**Why this priority**: The plain toggle is the base of the feature. The toggle headings are the same idea with a heading look.

**Independent Test**: In a note, choose Toggle from the "/" menu, type a title, put a text line, a heading, a table and a picture inside it, close it and confirm they disappear, open it and confirm they return, then reload and confirm the content is still there.

**Acceptance Scenarios**:

1. **Given** a note is open, **When** the person types "/" and chooses Toggle, **Then** a toggle block appears with an arrow, an empty title ready to type in, and an open state.
2. **Given** a toggle with blocks inside it, **When** its arrow is clicked, **Then** the blocks inside are hidden and the arrow shows the closed state; clicking again shows them.
3. **Given** a toggle that is open, **When** the person presses Enter at the end of its title, **Then** a new empty block starts inside the toggle, as its first block.
4. **Given** an empty line inside a toggle, **When** the person presses Enter on it again or presses Shift+Tab, **Then** the line leaves the toggle and continues below it.
5. **Given** a closed toggle, **When** the person navigates by keyboard, **Then** the arrow can be reached, announces whether the toggle is open or closed, and opens or closes with Enter or Space.
6. **Given** a toggle inside a toggle, **Then** both open and close independently, to any depth the editor already allows for nesting.
7. **Given** a toggle with nothing inside it, **Then** opening it shows an empty line to type on, not an error.
8. **Given** an open toggle, **When** the person uses the "/" menu inside it, **Then** every block type available in a note (including Table, Image and Divider) can be added inside it, and each works as it does outside a toggle.
9. **Given** a toggle that holds a table and a picture, **When** it is closed and opened again, **Then** the table and the picture are shown unchanged, and they can still be edited, resized and moved within the toggle.

---

### User Story 2 - Toggle headings (Priority: P1)

A person adds a **Toggle heading** at one of four levels, H1 to H4. It looks like the heading of that level and has the same arrow. Everything inside it folds away with it, so a long note can be read as an outline.

**Why this priority**: Folding by heading is the main way to use this in long notes.

**Independent Test**: Add a Toggle H1, H2, H3 and H4, put a block inside each, close each in turn and confirm only that heading's contents hide.

**Acceptance Scenarios**:

1. **Given** the "/" menu, **Then** it lists Toggle, Toggle H1, Toggle H2, Toggle H3 and Toggle H4, and typing "toggle" or "h2" narrows the list.
2. **Given** each toggle heading, **Then** it is drawn in the size and style of the matching heading level, with the arrow at its left.
3. **Given** a toggle heading that is closed, **Then** the blocks inside it are hidden, and it still shows in the note as a heading.
4. **Given** an ordinary heading of level 1 to 3 already in a note, **When** the person turns it into a toggle heading (or a toggle heading into a plain heading) from the block's actions, **Then** its text is kept and its level is kept.
5. **Given** a note that uses level 4 headings written as `####` before this feature, **Then** they keep showing as written, and the person may turn one into a Toggle H4.
6. **Given** a toggle H2 inside a toggle H1, **Then** closing the H1 hides the H2 with everything in it, and opening the H1 shows the H2 in the state it was left.

---

### User Story 3 - Keep notes readable everywhere (Priority: P2)

A person's notes are plain Markdown today. Toggles and toggle headings must keep that: the text of a note with toggles still reads sensibly in other apps and in exports, and older versions of the app do not lose anything from it.

**Why this priority**: People rely on the notes being plain text (constitution Notes rule 1).

**Independent Test**: Create a note with a toggle and a toggle H2, copy the saved text out, and confirm that the titles and the inner text are all there and in order. Open the same data in the previous version and confirm nothing is lost.

**Acceptance Scenarios**:

1. **Given** a note with toggles, **When** it is saved, **Then** its body is still plain Markdown text, with no second storage format.
2. **Given** a note with toggles, **When** it is exported to Markdown, **Then** the titles and the inner blocks are all in the file, in order, and nothing is dropped because a toggle is closed.
3. **Given** a note with toggles opened by an older version, **Then** the text of every title and inner block is still shown and kept when the older version saves.
4. **Given** copying a toggle and pasting it in another note, **Then** the toggle and what is inside it arrive together; pasted into another app, they arrive as readable text.
5. **Given** a note with no toggles, **Then** it opens and saves exactly as before, and nothing toggle-related is shown.
6. **Given** Undo, **When** a toggle is added, removed, opened or closed, **Then** adding and removing each take one Undo step, and opening or closing is not an undo step.

---

### User Story 4 - Move, find and search around toggles (Priority: P2)

Toggles behave like other blocks: they can be dragged, moved with the keyboard, turned back into text, and found by search.

**Why this priority**: A new block that cannot be moved or found would feel unfinished.

**Independent Test**: Move a toggle up and down with its block actions, drag it, close it and search for a word inside it, and turn it back into text.

**Acceptance Scenarios**:

1. **Given** a toggle, **When** it is moved by the handle or "Move up" and "Move down", **Then** everything inside moves with it.
2. **Given** a closed toggle with a word inside it, **When** the person searches or filters notes for that word, **Then** the note is found.
3. **Given** a toggle, **When** the person chooses "Turn into text" in its actions, **Then** the title becomes a text line and the inner blocks stay in place after it, with nothing lost.
4. **Given** a link `[[Note title]]` or a page row inside a closed toggle, **Then** it still counts: "Linked from" lists the note, and the sidebar tree still shows the page.
5. **Given** a page row inside a toggle, **When** the toggle is deleted, **Then** the rules for deleting a page row apply: the child note is moved to the top level, not deleted.
6. **Given** a toggle in a note on the Tasks page, **Then** it works the same way as on the Notes page.

---

### Edge Cases

- A toggle whose title is empty: it shows a placeholder, and its inner blocks still show when it is open.
- Very deep nesting: the editor's existing nesting limit applies and the person is not allowed past it; nothing is lost.
- A closed toggle holding the line where the cursor was: the cursor moves to the toggle's title.
- A picture, table, divider, quote, list, page row or code block inside a toggle: they work as they do elsewhere, including resizing a picture, adding table rows and columns, and the block's actions.
- A picture dropped or pasted while the cursor is inside a toggle: it goes inside that toggle.
- A toggle holding a to-do list: ticking works while the toggle is open; closing it never changes a tick.
- Selecting text across a closed toggle and deleting: the hidden blocks are part of the selection and are deleted with it, and one Undo brings them back.
- A very large toggle (hundreds of inner blocks) opens and closes without a noticeable delay.
- A note edited on another computer while a toggle is open or closed: the text change is applied and the open or closed state of each toggle is kept where it can be.
- Pasting Markdown that already holds a toggle (as copied from this app) rebuilds the toggle.
- Empty state: a note with no toggles shows nothing extra.

## Requirements *(mandatory)*

### Functional Requirements

**Blocks**

- **FR-001**: The "/" menu on the Notes page and on the Tasks page MUST list Toggle, Toggle H1, Toggle H2, Toggle H3 and Toggle H4, filtered by typing, and Enter MUST choose the first match.
- **FR-002**: A toggle MUST have a title line, an arrow control, and any number of blocks inside it. Closing it MUST hide the inner blocks and opening it MUST show them.
- **FR-003**: A toggle heading MUST look like a heading of its level (1 to 4) and behave as a toggle.
- **FR-004**: Heading level 4 MUST be supported as a normal toggle heading level. Existing `####` text MUST keep showing as written until the person changes it.
- **FR-005**: A new toggle MUST start open. Enter at the end of an open toggle's title MUST start a new block inside it. A second Enter on an empty inner line, or Shift+Tab on a line that is not an indented list item, MUST take the line out of the toggle (on an indented list item, Shift+Tab first outdents the list, as before). Tab on a block directly after a toggle or after one of its inner blocks MUST move it inside the toggle. A block dropped between inner blocks MUST become an inner block of the same toggle.
- **FR-006**: A toggle MUST be able to hold any block type the note editor supports: text, headings of levels 1 to 4, bulleted, numbered and to-do lists, quotes, code blocks, dividers, tables, pictures, page rows, and other toggles, with note links and task references inside text. Each MUST keep all the behaviour it has outside a toggle.
- **FR-006b**: Toggles MUST be nestable, in other toggles and in each other, within the editor's existing nesting limit.
- **FR-007**: The block's actions MUST offer turning a text line or heading into a toggle or toggle heading and back, keeping its text and its level. A Toggle H4 turned back becomes a `#### text` line, shown as written.
- **FR-008**: Moving, dragging, copying, deleting, and turning into text a toggle MUST act on the whole toggle, including everything inside it.

**Open and closed state**

- **FR-009**: The arrow MUST be a real button with an accessible name and a visible open or closed state announced to assistive tools, and MUST work with Enter and Space.
- **FR-010**: Opening or closing a toggle MUST NOT count as an edit: it MUST NOT change the note's last-edited time, MUST NOT be an undo step, and MUST NOT be saved in the note's text.
- **FR-011**: A toggle's open or closed state MUST be remembered per note until the app is closed, including while the person opens other notes and comes back. Every toggle MUST start open when the app is next started.
- **FR-012**: A search, the "Linked from" list and the page tree MUST treat the content of a closed toggle like any other content.

**Storage and compatibility**

- **FR-013**: A note body MUST remain plain Markdown, with no second storage format (constitution Notes rule 1). A toggle MUST be stored so that other Markdown readers still show its title and its inner text, and so that the app reads it back as the same toggle.
- **FR-014**: Notes without toggles MUST open and save with no change. Notes made before this feature MUST open with all content intact and no migration of their text.
- **FR-015**: Older versions of the app MUST still show and keep every title and inner block of a note with toggles.
- **FR-016**: Exports and backups MUST contain the content of closed toggles.
- **FR-017**: Copying a toggle MUST give other apps readable text, and pasting what was copied from the app MUST rebuild the toggle.

**Quality**

- **FR-018**: Toggle controls MUST have an accessible name and visible focus, work by keyboard alone, and work in light and dark mode using the existing design tokens.
- **FR-019**: Opening and closing a toggle with 500 inner blocks MUST show its result within 100 ms.
- **FR-020**: The feature MUST have acceptance scenarios for its empty states: a toggle with no inner blocks and a note with no toggles.

### Key Entities *(include if feature involves data)*

- **Toggle**: A block with a title and any number of inner blocks of any type that can be hidden. Its level is none (a plain toggle) or 1 to 4 (a toggle heading).
- **Open state**: Whether a toggle is currently shown open. It is not part of the note's saved text.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A person can add a toggle, a toggle heading at each of the four levels and put content inside each, using only "/" and the keyboard, in under 2 minutes.
- **SC-002**: 100% of existing notes open with their content unchanged, and 100% of notes with toggles keep every title and inner block after a save and reload.
- **SC-003**: In every tested case, closing a toggle hides exactly its own inner blocks and nothing else, and every block type the editor offers works inside a toggle.
- **SC-004**: A note with toggles, exported or opened in the previous version, loses no title or inner text in any tested case.
- **SC-005**: Opening or closing a toggle never changes a note's last-edited time or Undo history.
- **SC-006**: All toggle controls can be reached and used by keyboard alone, with focus visible in light and dark mode.
- **SC-007**: Opening or closing a toggle of 500 inner blocks shows its result within 100 ms.
- **SC-008**: Each empty state (a toggle with nothing inside, a note with no toggles) is covered by an acceptance scenario.

## Assumptions

- "Toggle" means a block that folds its inner blocks, as in common note tools; "toggle H1 to H4" means toggle headings at four levels, which adds heading level 4 to the levels the editor already offers.
- Open or closed state is not saved in the note text; it is remembered until the app is closed, and each toggle starts open the next time the app starts. Saving it would need extra stored data and is not requested.
- A toggle heading folds the blocks inside it (indented under it), not every block that follows until the next heading.
- The feature applies wherever the note editor is used: the Notes page and notes on the Tasks page.
- Tables, pictures and dividers are available on the Notes page (not only the Tasks page) wherever blocks can be added, because a toggle must be able to hold them. This reverses the removal of those entries from the Notes "/" menu made in specs/002-lite-notion-note-page; that spec is amended to match.
- Phone browsers remain out of scope, as for the earlier editor work.
- How a toggle is written in the Markdown is decided in the plan; it must meet FR-013 to FR-017 and constitution Notes rule 1.
- Governed by the Notes section of the project constitution v1.3.0, and builds on specs/001-wysiwyg-note-editor and specs/002-lite-notion-note-page.

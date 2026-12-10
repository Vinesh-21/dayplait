# Feature Specification: Single-Surface Note Editor

**Feature Branch**: `001-wysiwyg-note-editor`

**Created**: 2026-11-28

**Status**: Draft

**Superseded in part (2026-12-05)**: on the Notes page, `specs/002-lite-notion-note-page` removes the floating toolbar and the divider, table and picture entries of the `/` menu (stored ones still show). The Tasks page keeps everything described here.

**Input**: User description: "Replace the current markdown-source-plus-preview note editor with a
Notion-style WYSIWYG editing experience. Users should never need to type or see markdown syntax to
format their notes.

Why: Writing markdown syntax is a hassle for non-technical users. They want to format text and see
the result immediately, in the same place they type.

Requirements:
- Single editing surface: text is shown formatted as the user types, with no separate preview pane.
- Slash menu: typing "/" opens a searchable menu of block types (heading 1-3, bulleted list,
  numbered list, to-do/checklist, quote, code block, divider, table, image).
- Floating toolbar: selecting text shows a toolbar for bold, italic, strikethrough, inline code,
  and link.
- Keyboard shortcuts work (Ctrl/Cmd+B, I, K, etc.), and typing shortcuts like "# " or "- " still
  convert to headings and lists automatically, for users who know them.
- Block-based: each paragraph, heading, list item, etc. is a block. Users can drag blocks to
  reorder them.
- Existing notes must open correctly in the new editor with their formatting intact. No data loss.
- Notes should still be stored as markdown, so existing export, search, and integrations keep
  working. [remove this line if not true]
- Undo/redo, copy/paste (including pasted markdown and rich text from web pages), and mobile/touch
  usage work properly."

## Clarifications

### Session 2026-11-28

- Q: Which devices must the new note editor work well on, given that Dayplait has no phone app today? → A: The macOS and Windows apps and the browser version, including touch screens and narrow windows. Phone browsers and a phone app are out of scope.
- Q: What should happen to note editing on the Tasks page, which today shows notes as plain text with formatting symbols? → A: Use the same new editor on the Tasks page.
- Q: Should people be able to view or edit a note's underlying Markdown text if something doesn't look right? → A: Yes, one block at a time: right-clicking a block offers to view that block as Markdown, where it can also be edited.
- Q: When you right-click inside a block's text, what should happen to your system's own menu, which holds spelling suggestions? → A: Right-click shows Dayplait's menu (Edit as Markdown, Cut, Copy, Paste); Shift + right-click shows the system menu.
- Q: Should people be able to change the size of a picture in a note? → A: Yes, by dragging a handle to any size, which is remembered, up to a maximum: never wider than the note or 1,200 pixels, and never taller than 1,600 pixels.
- Q: How should people open a web link that is inside a note? → A: A click shows a small card with Open, Edit and Remove; Cmd/Ctrl + click opens at once. Links open in the person's usual web browser.
- Q: While you are writing a note, what should Ctrl/Cmd+K do, given that it opens Quick capture everywhere in Dayplait today? → A: Edit a link when text is selected or the cursor is in a link; otherwise open Quick capture.
- Q: When you remove a picture from a note, what should happen to the saved picture file? → A: Keep the file, so Undo and older backups always work.
- Q: How many levels deep should bulleted, numbered and to-do lists be able to nest? → A: Up to 4 levels.
- Q: If you click elsewhere or switch notes while a block's Markdown view has unapplied changes, what should happen to them? → A: Apply them automatically; only Escape or Cancel discards them.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Open and edit existing notes safely (Priority: P1)

A person opens a note written before this change. It appears formatted, in the one place where
they can also type. They read it, or change a line, and nothing else in the note is altered.

**Why this priority**: People already keep their working record in these notes. The new editor is
only acceptable if it cannot damage them.

**Independent Test**: Open a set of notes containing every kind of content the current editor
shows, plus unusual content. Compare what is displayed and what is stored before and after viewing,
and after editing a single line.

**Acceptance Scenarios**:

1. **Given** a note with headings, bold text, inline code, bulleted, numbered and checklist items,
   a quote, a code block, a note link and a task reference, **When** it is opened, **Then** each
   appears formatted and no formatting symbols are visible.
2. **Given** any existing note, **When** it is opened and closed without editing, **Then** its
   stored text and "updated" time are unchanged.
3. **Given** a note with several blocks, **When** one block is edited, **Then** the stored text of
   every other block is unchanged.
4. **Given** a note containing something the editor cannot format, **When** it is opened and
   edited elsewhere, **Then** that content is shown as readable text and is stored exactly as
   before.
5. **Given** two lines typed one under the other with no blank line between them, **When** the note
   is opened, **Then** they stay on separate lines.
6. **Given** a note linked to a task, **When** it is opened and edited on the Tasks page, **Then**
   it looks and behaves as it does on the Notes page, and the change appears in both places.
7. **Given** a formatted block, **When** the person right-clicks it and chooses to view it as
   Markdown, **Then** that block alone shows its stored text and the rest of the note stays
   formatted.
8. **Given** a block's Markdown view, **When** the person changes the text and applies it, **Then**
   the block shows the new formatting, other blocks are unchanged, and one Undo restores it.
9. **Given** a block's Markdown view, **When** the person presses Escape, **Then** the view closes
    and the block's stored text is as it was before the view opened.
10. **Given** a misspelled word, **When** the person holds Shift and right-clicks it, **Then** the
    system menu appears with its spelling suggestions.
11. **Given** unapplied changes in a block's Markdown view, **When** the person clicks elsewhere or
    switches note, **Then** the changes are applied and kept.

---

### User Story 2 - Format text while writing (Priority: P1)

A person who knows no formatting syntax writes a note. They select words and choose bold, italic,
strikethrough, code or link from a small toolbar beside the selection, and see the result at once.
People who prefer the keyboard use shortcuts, or type familiar prefixes such as "# " or "- ".

**Why this priority**: This is the reason for the change. Together with Story 1 it replaces the
current editor.

**Independent Test**: Create a note and apply every text format by toolbar, by keyboard shortcut
and by typing shortcut. Reopen it and confirm it looks the same.

**Acceptance Scenarios**:

1. **Given** selected text, **When** the person chooses Bold in the toolbar, **Then** the text
   appears bold immediately, with no symbols added around it.
2. **Given** selected text that is already italic, **When** the toolbar appears, **Then** Italic is
   shown as active and choosing it removes the italic.
3. **Given** selected text, **When** the person adds a link, **Then** the text appears as a link
   that can later be opened, changed or removed.
4. **Given** an empty line, **When** the person types "# " followed by words, **Then** the line
   becomes a large heading and the "#" disappears.
5. **Given** a line that was just converted by a typing shortcut, **When** the person presses Undo
   once, **Then** the characters they typed return as ordinary text.
6. **Given** a to-do item, **When** the person ticks its box, **Then** it is shown as done and stays
   done after reopening.
7. **Given** a web link in a note, **When** the person clicks it, **Then** the cursor is placed and
   a card offers Open, Edit and Remove, and nothing opens until Open is chosen.
8. **Given** a web link, **When** the person Cmd/Ctrl + clicks it, **Then** it opens in their usual
   web browser and the note stays as it was.
9. **Given** the cursor in ordinary text with nothing selected, **When** the person presses
   Ctrl/Cmd+K, **Then** Quick capture opens.

---

### User Story 3 - Insert blocks from a menu (Priority: P2)

A person types "/" or presses an insert button and picks a block type from a searchable list,
including a divider, a table or an image.

**Why this priority**: It lets people discover structure without knowing any syntax, and adds the
block types the current editor lacks.

**Independent Test**: Insert each listed block type from the menu, put content in it, and reopen
the note.

**Acceptance Scenarios**:

1. **Given** the cursor on an empty line, **When** the person types "/", **Then** a menu lists all
   block types.
2. **Given** the menu is open, **When** the person types "tab", **Then** the list narrows to
   matching types, and Enter inserts the highlighted one.
3. **Given** the menu is open, **When** the person presses Escape, **Then** it closes and the typed
   characters remain as text.
4. **Given** a new table, **When** the person moves between cells and adds or removes rows and
   columns, **Then** the table keeps its content after reopening.
5. **Given** the person chooses Image, **When** they select a picture file, **Then** it appears in
   the note and is still there after reopening.
6. **Given** a picture in a note, **When** the person drags its handle, **Then** it changes size
   with its proportions kept, stops at the size limits, and keeps that size after reopening.
7. **Given** a picture was removed from a note, **When** the person presses Undo or restores an
   older backup, **Then** the picture appears again.

---

### User Story 4 - Paste, copy and undo with confidence (Priority: P2)

A person copies content from a web page, a document or a Markdown file into a note. It arrives with
its structure. They can undo any change.

**Why this priority**: Much note content starts elsewhere, and people experiment only if undo is
reliable.

**Independent Test**: Paste prepared samples from a web page, a word processor and a Markdown file,
then undo each step back to the starting note and redo it again.

**Acceptance Scenarios**:

1. **Given** formatted text copied from a web page, **When** it is pasted, **Then** headings, lists,
   bold, italic, links and tables are kept and other styling is dropped.
2. **Given** Markdown text on the clipboard, **When** it is pasted, **Then** it appears formatted.
3. **Given** the cursor inside a code block, **When** anything is pasted, **Then** it is inserted
   as plain text, character for character.
4. **Given** the person chooses "paste as plain text", **When** pasting, **Then** no formatting is
   applied.
5. **Given** content copied from a note, **When** it is pasted into another application, **Then**
   it keeps its formatting where that application supports it.
6. **Given** a series of edits, **When** the person presses Undo repeatedly and then Redo, **Then**
   each change is reversed and restored in order.

---

### User Story 5 - Reorder blocks (Priority: P3)

A person drags a paragraph, heading or list item to another place in the note.

**Why this priority**: It makes reorganising quick, but notes are fully usable without it.

**Independent Test**: Move each block type up and down by pointer, by touch and by keyboard.

**Acceptance Scenarios**:

1. **Given** a note with several blocks, **When** one is dragged by its handle, **Then** a line
   shows where it will land and releasing moves it there.
2. **Given** a list item with items nested under it, **When** it is moved, **Then** the nested
   items move with it.
3. **Given** a block being dragged, **When** the person presses Escape or releases outside the
   note, **Then** nothing changes.
4. **Given** the cursor in a block, **When** the person uses the move-up or move-down shortcut,
   **Then** the block moves and the cursor stays with it.

---

### User Story 6 - Write by touch and in narrow windows (Priority: P3)

A person uses a touch screen or a narrow window and can still format, insert and reorder.

**Why this priority**: It extends the editor to more ways of working without changing what it does.

**Independent Test**: Repeat the main tasks of Stories 2, 3 and 5 using touch only, at the
narrowest supported window.

**Acceptance Scenarios**:

1. **Given** a touch screen, **When** the person selects text, **Then** the toolbar appears without
   covering the selection or the system's own selection controls.
2. **Given** a touch screen with no keyboard shortcut available, **When** the person wants a new
   block type, **Then** a visible button opens the insert menu.
3. **Given** the narrowest supported window, **When** a menu or toolbar opens, **Then** it fits
   entirely inside the window.

---

### Edge Cases

- A note contains content outside the supported set (a level-4 heading, raw web markup, footnotes,
  nested quotes, an unfinished code block): it is shown as readable text and preserved.
- A person types characters that normally mean formatting (`*`, `#`, `|`, `[`, a backslash): after
  reopening they appear exactly as typed.
- "/" typed inside a code block, a web address or a date: the person can keep typing and the slash
  stays; inside a code block no menu opens.
- Text entry that composes characters (for example Chinese or Japanese input): menus and typing
  shortcuts wait until the characters are committed.
- The person switches note or page, or closes the app, immediately after typing, in a note or in a
  Markdown view: nothing is lost.
- The data file is changed elsewhere while a note is open: because typing, including in a Markdown
  view, is saved as it happens, the app handles the change as it does today and keeps a copy in
  Backups when the person's version holds changes the file does not. The open note then shows the
  outside version on either page, any Markdown view closes, that note's undo history is cleared, and
  nothing from the earlier version is written over it.
- A pasted web page refers to pictures on other websites: nothing is downloaded; each is replaced
  by a link and the person is told.
- Pictures carried inside pasted content are saved with the note. Pictures that point to a file on
  the computer are left out, with the same notice.
- Pasted content contains scripts or hidden active content: it is removed.
- A link points to something other than a web page or an email address, such as a file or a
  script: it stays in the note as written and cannot be opened.
- A single picture being added is too large, damaged or unreadable: the person is told and the note
  is unchanged. In a larger paste or drop such a picture is left out, the rest is added, and one
  notice says so. A missing image file shows a clear placeholder.
- A list nested more than 4 levels, from an existing note, a paste or the Markdown view: the extra
  levels appear at the fourth level, and the stored depth is kept unless the person changes that
  item's level.
- A very tall or very small picture: it stays within the size limits without being stretched.
- An unclosed code block ends up with anything after it, because a block is added or moved, the code
  block itself is moved, or an open code fence is typed in the Markdown view: its closing line is
  added at the end of its own text, so what follows stays separate and nothing else in the code
  block changes.
- Empty lines: one blank line separates two blocks and is not shown. Each further blank line is
  shown as an empty line, including between list items; at the start or end of a note every blank
  line is shown. The line break that ends the last line is not a blank line. Empty lines a person
  adds appear again after reopening.
- There is no room below a touch selection: the toolbar appears above it without covering the
  selection, and the text being edited is scrolled clear of the touch keyboard.
- A table cell contains the `|` character or is left empty: the table keeps its shape.
- A code block's text has a line starting with three backticks: it stays one code block.
- A table is wider than the note: it scrolls sideways inside the note.
- A very long note, or a very large paste: the editor stays usable.
- An empty note shows a hint about typing and the "/" menu.
- Paste chosen from the actions menu is refused by the system: the person is told to use the
  paste shortcut, and nothing changes.
- A task has several notes: menus, toolbars, undo and moving blocks apply only to the note being
  edited, and the page stays usable.

## Requirements *(mandatory)*

### Functional Requirements

**Editing surface**

- **FR-001**: Notes MUST be read and edited on one surface that shows formatting as it will appear.
  The separate preview, the Edit/Split/Preview choice and the syntax-inserting buttons are removed.
- **FR-002**: Formatting symbols MUST NOT be shown for any supported formatting, except in the
  Markdown view that a person opens for a block (FR-037) and in content the editor cannot format
  (FR-021).
- **FR-003**: Content MUST be made of blocks: paragraph, headings 1 to 3, bulleted list item,
  numbered list item, to-do item, quote, code block, divider, table and image.
- **FR-004**: Text MUST support bold, italic, strikethrough, inline code and web links. These MUST
  be combinable on the same text, and each combination MUST look the same after reopening.
- **FR-005**: Pressing Enter MUST do what suits the block:
  - in a paragraph or plain text block, split it in two;
  - in a heading, start a paragraph holding any text after the cursor;
  - in a list item, start a new item, a new to-do being unticked; on an empty item, end the list;
  - in a quote, start a new quote line; on an empty quote line, end the quote;
  - in a code block, add a line;
  - in a table, move to the cell below, and from the last row to a new paragraph after the table;
  - with a picture or divider selected, start a paragraph after it.

  At the start of a heading that has text, Enter adds an empty paragraph above it. At the start of a
  list item or quote that has text, it adds an empty item or quote line of the same kind and level
  above. Shift + Enter MUST start a new line inside a paragraph, list item, quote or table cell,
  kept after reopening; in other blocks, and with nothing before the cursor, it does the same as
  Enter, except at the start of a cell, where it does nothing (changed 2026-11-29; before, it always
  did the same as Enter). Ctrl/Cmd + Enter leaves a code block or table for a new paragraph after
  it. Where a note starts or ends with a code block, table, picture or divider, the Up or Down arrow
  past it adds a paragraph there. Text pasted into a table cell stays in it: separate lines become
  spaces, while line breaks copied from a note are kept.

  Backspace at the start of a heading, list item or quote MUST first turn it into a paragraph. At
  the start of a paragraph or plain text block it MUST join it to the block above, or select that
  block if it is a table, picture or divider. At the start of a code block or table it does nothing,
  except that an empty code block becomes a paragraph.
- **FR-006**: List and to-do items MUST be indentable and outdentable, up to 4 levels. Indenting at
  the fourth level changes nothing. A moved list item keeps its stored indent and number; its indent
  changes only where it would be invalid in the new place (more than one level below the item above,
  or indented with no item above). A new numbered item takes the number after the numbered item
  above it at the same level, or 1 if there is none above; other items are not renumbered.

**Markdown view of one block**

- **FR-037**: Right-clicking a block MUST open that block's actions menu, offering Edit as Markdown,
  Cut, Copy and Paste. The three clipboard choices act on the selected text, or on the whole block
  when nothing is selected. In a table, the menu also offers adding and removing rows and columns
  beside the cell that holds the cursor. On a picture, it also offers Description, Smaller, Larger
  and Original size; Smaller and Larger change the width by one tenth, within the limits in FR-040.
  The menu applies to the whole table or code block, and in a list to the one item. Shift +
  right-click MUST show the system's own menu, with its spelling suggestions. The actions menu MUST
  also be reachable from the block's handle, by tap or keyboard. On touch screens a long press keeps
  its usual job of selecting text.
- **FR-038**: The Markdown view MUST show only that block's stored text, in place, and allow it to
  be edited. What is typed MUST be saved as it is typed. Applying the change MUST update only that
  block, which may become a different type or several blocks. Leaving the view in any other way,
  including clicking elsewhere, switching note or page, or closing the app, MUST keep the changes.
  Only Escape or Cancel discards them, putting back the block's stored text as it was when the view
  opened; the "updated" time may still show that typing happened. Opening the view and then
  cancelling or applying without typing MUST leave the note as it was. Any text MUST be accepted:
  what cannot be formatted is kept as in FR-021, and an emptied block is removed.

**Insert menu**

- **FR-007**: Typing "/" at the start of a block or after a space MUST open a menu of all block
  types that narrows as the person types and works by keyboard, pointer and touch.
- **FR-008**: The same menu MUST also be reachable from a visible button.
- **FR-009**: Choosing a type on a block that has text MUST convert it without losing the text,
  where the new type can hold text.

**Selection toolbar and shortcuts**

- **FR-010**: Selecting text MUST show a toolbar with bold, italic, strikethrough, inline code and
  link, indicating which are active and staying inside the window.
- **FR-011**: Keyboard shortcuts MUST exist for bold (Ctrl/Cmd+B), italic (Ctrl/Cmd+I),
  strikethrough (Ctrl/Cmd+Shift+X), inline code (Ctrl/Cmd+E), link (Ctrl/Cmd+K), undo (Ctrl/Cmd+Z),
  redo (Ctrl/Cmd+Shift+Z), paste as plain text (Ctrl/Cmd+Shift+V) moving a block (Alt+Up and
  Alt+Down), and, with Ctrl/Cmd+Enter, opening a selected note link or task reference, ticking a
  to-do, or leaving a code block or table.
- **FR-012**: Ctrl/Cmd+K MUST act on links when text is selected or the cursor is in a link, and
  otherwise open Quick capture as it does today. One press MUST never do both.
- **FR-042**: Clicking or tapping a web link MUST place the cursor and show a card with the address
  and Open, Edit and Remove, usable by keyboard, and hovering over a link MUST show its address.
  Open on the card and Cmd/Ctrl + click MUST be the only ways to open a link: middle-click, Shift +
  click, Enter and dropping an address or a file on the window MUST NOT open it, and nothing dropped
  may replace the app's page. The system's own menu MUST NOT offer a way to open a link. A link MUST
  open in the person's usual web browser, never inside Dayplait. Only web (http and https) and email
  addresses can be opened. An email link may carry only recipients, subject and message text; a link
  with any other setting, such as an attachment, is refused, and so is one containing encoded
  control characters, except line breaks in the message text. An address with a user name or
  password before the host, or with hidden or direction-changing characters, is refused. A host name
  with non-English characters is shown in its encoded form. A refused address MUST be explained, and
  in the desktop app a person MUST be told when the computer cannot open an allowed one; both
  messages offer Copy address.
- **FR-013**: Typing these at the start of a block MUST convert it: "# ", "## ", "### " (headings),
  "- " or "* " (bulleted), "1. " (numbered), "[] " (to-do), "> " (quote), three backticks (code
  block), "---" (divider). Undo MUST restore the typed characters.

**Links inside Dayplait**

- **FR-014**: Links to other notes and references to tasks MUST appear as links and behave as they
  do today, including creating a linked note that does not exist yet. Clicking or tapping one opens
  it. With the keyboard, the arrow keys select it and Ctrl/Cmd+Enter opens it; with none selected on
  a to-do item, Ctrl/Cmd+Enter ticks or unticks the item. In content the editor cannot format,
  Ctrl/Cmd+Enter opens the one holding the cursor.
- **FR-015**: People MUST be able to insert a note link or task reference by choosing from a list,
  without typing special characters. Typing the current forms MUST keep working. A note whose title
  is empty or contains `]` cannot be linked this way: the list shows it as unavailable and says why.
- **FR-016**: The "Linked from" list MUST continue to work.

**Reordering**

- **FR-017**: Blocks MUST be movable by dragging a handle, by touch and by keyboard, with nested
  items moving with their parent.

**Existing notes and storage**

- **FR-018**: Everything the current editor displays as formatted (headings 1 to 3, bulleted,
  numbered and checklist items, quotes, code blocks, bold, inline code, note links and task
  references) MUST display with the same meaning in the new editor, including each line remaining a
  separate line. The exceptions are: in lines the editor cannot format (FR-021), such as a nested
  quote or a heading below level 3, bold and inline code are not formatted, and note links and task
  references work but are shown as written; a mark escaped with a backslash stays literal; a note
  link or task reference inside a web address is part of the address; formatting written inside bold
  text may now be shown; and a line of tildes directly followed by a word now starts a code block.
- **FR-019**: Viewing a note MUST NOT change its stored text or its "updated" time. Ticking a to-do
  is an edit. Undoing back to the original text MUST restore the original stored text; the "updated"
  time still moves.
- **FR-020**: Editing MUST NOT alter the stored text of blocks the person did not change. A moved
  block keeps its stored text. The only exceptions are the spacing between blocks that become
  neighbours (FR-022), the indent of a moved list item where FR-006 requires it, and the closing
  line added whenever an unclosed code block ends up with anything after it, in which nothing else
  changes.
- **FR-021**: Content the editor cannot format, such as a heading below level 3, a nested quote, raw
  web markup or a footnote line, MUST be preserved exactly and shown as plain text. Note links and
  task references in it MUST still open. When the person edits it, what they type MUST be stored as
  typed, with no added escape characters. If the new text reads as a block the editor can format,
  the block becomes that type once the cursor leaves it.
- **FR-022**: Notes MUST continue to be stored as Markdown text, using widely recognised Markdown
  for the newly supported formatting. A chosen picture size is the one addition (FR-041). New or
  newly adjacent blocks MUST be separated by a blank line, except consecutive list items, so that
  other Markdown readers keep them apart; a divider is never placed directly under a line of text. A
  code block whose text has a line starting with three backticks MUST be stored between lines of
  tildes, so that it stays one block.
- **FR-023**: The desktop app MUST keep a copy of the data as it was before the new editor first
  saves a change. If the copy cannot be made, notes MUST be shown read-only with the reason.
- **FR-024**: Changes MUST be saved automatically as each one is made, including text typed in a
  Markdown view, so that quitting loses nothing. The one exception is the details of a new note on
  the Tasks page (FR-036).
- **FR-044**: Before saving, the app MUST read back what it is about to store and compare it with
  what is shown. A block that would not read back the same MUST be stored as plain text that keeps
  every character, the person MUST be told, and the editor MUST keep what they typed. Text is never
  dropped; formatting in that block may be lost. A plain text block whose new text reads as another
  type (FR-021) is not such a failure.

**Search, export and backups**

- **FR-025**: Search and the note filter MUST find words and phrases as the person sees them, even
  where formatting falls inside the phrase.
- **FR-026**: Both Markdown exports MUST keep including note content, and pictures MUST display
  when an exported file is opened from where it was saved.
- **FR-027**: JSON backups MUST include note pictures, and restoring MUST bring them back.

**Images**

- **FR-028**: People MUST be able to add pictures from files, by pasting or by dropping, in the same
  formats and size limit (20 MB each) as pictures on the canvas, and give each a one-line
  description that can be changed later. Other picture types the computer can read are converted,
  and scripts and event handlers are removed from SVG pictures. Several files may be added at once,
  at most 20 in one paste or drop; further ones are left out with a notice. Folders are refused.
  Pictures dropped on a note, including one not yet being edited, are added to that note and nothing
  else happens. Dropped files with no pictures among them are handled as today.
- **FR-039**: People MUST be able to resize a picture by dragging a handle, by pointer or touch, or
  with the keyboard through the block actions menu (FR-037). Its proportions MUST be kept, and the
  chosen size MUST be remembered.
- **FR-040**: A picture MUST NOT be shown wider than the note or 1,200 pixels, or taller than 1,600
  pixels, and cannot be resized below 48 pixels wide. A picture that has not been resized is shown
  at its natural size within these limits. In a narrower window it shrinks to fit and its chosen
  size is kept. A stored width outside these limits, for example one typed in the Markdown view, is
  limited on screen and left as written.
- **FR-041**: A chosen size MUST be recorded so that other Markdown readers still show the picture,
  even if they ignore the size. A picture that has not been resized is stored as standard Markdown.
- **FR-029**: Pictures MUST be kept with the person's data. Nothing in a note may be loaded from
  another website.
- **FR-043**: Removing a picture from a note, deleting a note, or deleting all data MUST NOT delete
  saved picture files. The confirmation for deleting all data MUST say that picture files are kept.

**Clipboard and history**

- **FR-030**: Pasting formatted text or Markdown MUST keep supported structure and drop the rest.
  Plain clipboard text is treated as Markdown only when it carries clear Markdown markers; otherwise
  it is inserted literally. One Undo after a formatted paste of plain text MUST leave that text in
  the note as literal text. When the clipboard holds several forms, formatted text is used, with its
  pictures; a picture on its own, even if described by formatted text, is added as a picture;
  otherwise the plain text is used. Copying MUST provide formatted and plain-text versions. The
  plain version is the readable text without formatting symbols: list items keep a leading dash or
  number, table cells are separated by tabs, and pictures appear as their description.
- **FR-031**: Imported or pasted content MUST NOT be able to run code or add anything beyond the
  supported content.
- **FR-032**: Undo and redo MUST cover typing, formatting, block changes, moves, pasting, ticking
  to-dos, including in a note not yet being edited, resizing pictures, changing a picture's
  description and applied Markdown edits. Each note's history is kept while the page stays open,
  unless an outside change reloads the note.

**Reach**

- **FR-033**: Every function MUST be usable with the keyboard alone, with labelled controls that
  assistive technology can announce.
- **FR-034**: No function may be out of reach at the narrowest supported window, in light or dark
  mode, or without a network connection. At the narrowest window every line of a note MUST keep at
  least 160 pixels for text; list indents shrink to fit. A table wider than the note scrolls
  sideways inside it, and this minimum does not apply to its cells.
- **FR-035**: Touch MUST be fully supported on Windows touch-screen laptops, as well as mouse and
  keyboard, in the app and the browser version, and so MUST narrow desktop windows. On touch-screen
  Macs, touch counts as supported once it has been checked on that hardware; until then the release
  notes MUST say it is untested. On touch-screen laptops every control, such as a button, handle,
  box, resize corner or menu row, MUST respond over at least 44 by 44 pixels; links within text are
  excluded. Every action MUST be reachable by tapping, even where the system reports a touch as an
  ordinary click, and the block handle and insert button MUST show on the block that holds the
  cursor, whatever the input. Convertible laptops are supported in laptop use; use folded as a
  tablet is not designed or tested for. This feature has no mobile layouts and no mobile apps.
- **FR-036**: Notes on the Tasks page, both existing ones and the details of a new one, MUST use the
  same editor as the Notes page, with every function in this specification. A change made in one
  place MUST show in the other. The details of a new note are saved when the person chooses Add
  note, as today, and are stored as written. Switching to another task clears them, as today.

### Key Entities

- **Note**: a title, tags, an optional linked task, a pinned mark, creation and update times, and
  its content stored as Markdown text.
- **Block**: one unit of a note's content, with a type, its text or other content, its position and,
  for list items, its depth. Blocks are how the stored text is presented and edited.
- **Note picture**: an image file kept with the person's data and referred to by one or more notes,
  with an optional description and, if resized, its chosen size.
- **Link**: a web address, a link to another note by title, or a reference to a task by number.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For a test collection kept with the project, containing every kind of content the
  current editor shows and every listed edge case, 100% of notes show the same blocks, words, order
  and formatting as the collection defines for them, and 0 are changed by viewing.
- **SC-002**: After editing one block in each test note, 100% of the other blocks are stored
  unchanged, apart from the exceptions in FR-020.
- **SC-003**: 100% of notes created or edited in the new editor look the same after closing and
  reopening.
- **SC-004**: At least 4 of 5 people who do not know Markdown can create a note with a heading, bold
  text, a checklist, a table and a picture in under 3 minutes without help.
- **SC-005**: No formatting symbols are visible in any supported content unless a person opens a
  block's Markdown view.
- **SC-006**: In a 10,000-word note, typed characters appear without noticeable delay (under a tenth
  of a second) and the note opens within 1 second on a laptop with 8 GB of memory that is no more
  than five years old.
- **SC-007**: In 50 trials of leaving a note immediately after typing, no characters are lost, including characters typed in a Markdown view.
- **SC-008**: Sample content pasted from a web page, a word processor and a Markdown file keeps all
  headings, lists, bold, italic, links and tables, and causes no network requests.
- **SC-009**: Every task in the user stories can be completed using only the keyboard, again using
  only touch on a Windows touch-screen laptop with every control at least 44 by 44 pixels (links
  within text excluded), and again at the narrowest supported window.
- **SC-010**: A paste of 10,000 words of text is shown, saved and accepting typing within 1 second
  on a laptop with 8 GB of memory that is no more than five years old, measured from the paste to
  the next accepted keystroke.

## Assumptions

- The statement that notes are stored as Markdown was checked and is true, so the requirement is
  kept. Note content is saved as Markdown text, and search, both exports and JSON backups use it.
- "Integrations" means the app's own features that read notes (search, exports, backups, note
  links, task references, "Linked from"). Dayplait connects to no outside services.
- Text that the current editor shows literally but that is ordinary Markdown (for example words
  between single asterisks) may appear formatted in the new editor. Its stored text is unchanged.
- The Markdown view covers one block at a time. There is no view of a whole note's Markdown.
- Note titles, tags, linked task and pinning work as they do now. Renaming a note still does not
  update links that use its old title.
- Day logs, doubts, task working notes and progress logs stay plain text.
- Not included: real-time collaboration, comments, underline, text colours, headings below level 3,
  toggle or callout blocks, multiple columns, databases and people mentions.
- Picture files that no note uses any more are kept; there is no clean-up in this feature.
- A computer still running an earlier version shows pictures in notes as text, and its JSON backups
  leave them out. The release notes tell people to update every computer.
- Picture formats and the file size limit match the canvas. Unlike on the canvas, a picture in a
  note keeps its proportions and cannot be stretched.
- Following the project constitution: user data is protected first, the app stays offline, pasted
  content is treated as untrusted, and any new third-party component is justified and correctly
  licensed.

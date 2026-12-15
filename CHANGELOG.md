# Changelog

## Unreleased

### Added
- **Sharp bends on arrows and lines.** Click on the line of a selected arrow or line to add a bend. The line then turns sharply at each bend, with straight pieces and no curve. Drag a bend to move it (`Shift` lines it up with its neighbours, `Esc` puts it back), double-click it or press `Del` to remove it. Everything works from the keyboard too (`[` `]` to choose a point, `B` to add, arrow keys to move, `H` and `V` to square a corner) and with **Add bend** and **Remove bend** in the panel. Up to 50 bends per arrow. Bends are kept in backups, exports and copies, work on free and attached ends, and stay put when an attached object moves. Not yet tried on real touch hardware or in the installed Windows app.
- **Archive.** Set aside tasks, plan entries, doubts, notes, boards and the collections of notes and boards without deleting them. They leave their pages and go to a new **Archive** page, grouped by type, where you can search them, restore them, or delete them for good. Archiving a note takes its sub pages with it, and archiving a collection takes what is in it; restoring one brings the group back together. Items that refer to an archived task show "(archived)" beside its number. Archived items are kept in backups.

- **Spell check.** Misspelled words are marked as you type in notes, doubts and answers, tasks, canvas text and quick capture, using your computer's spell checker. Code, links, names and search boxes are not checked. In a note, Shift + right-click a marked word for suggestions. Turn it off in Settings, **Spelling**. Not yet tried in the desktop app on Mac and Windows.

### Changed
- Canvas: adding a bend to a curved arrow replaces the curve with straight pieces (Undo brings it back).
- **Canvas arrows are stored in a new, richer form.** Each arrow now records, for each end, what it is attached to and where (an edge point, a spot inside an object, or a free position), and an ordered list of bends (up to 50). Boards look and behave exactly as before: arrows follow their objects and bends stay where they were drawn. The older fields are still written, so an older Dayplait still draws every arrow. The stored form is described in the usage guide. This is the base for free arrow ends, bends and auto-arrange. Checked in a browser against the previous version (identical drawing before and after a reload, same drag speed on a board with 2,000 arrows); not yet tried in the desktop app on Mac and Windows.

### Fixed
- Doubts: answering or reopening a doubt now shows the saved answer instead of an empty box.
- Canvas: pinch and two-finger zoom is handled in more cases (not yet checked on a Windows trackpad).
- Notes and Canvas: collections stay open or closed after the app is restarted.
- Canvas: coming back to the page opens the board you last had open.
- Notes: a sub page's title shows in its parent page after it is named or renamed.
- Canvas: a board change arriving while an item is being dragged no longer puts the item back (the cause is a best guess and was not reproduced).

## 0.6.0 - 2026-12-10

The first stable release since 0.5.1. It brings together everything from the two 0.6.0 betas (listed below) and adds the Action Priority Matrix and workspace polish. **Back up your data folder before updating**: newer data fields are added when you open the app, so go back to 0.5.1 only from that backup.

### Added
- Tasks: optional **Effort** and **Impact** ratings (Low or High) and a **Matrix** view with four groups (Quick Wins, Major Projects, Fill Ins, Thankless Tasks) and an Unrated tray; drag a card or use **Move to**. Today's **Add to today** list is sorted by group, Review shows tasks finished this week by group, and agents can set and filter ratings (`effort`, `impact`, `group`).
- Notes: drag the sidebar edge to resize it (220 to 520 px); it floats above the note. Keyboard: Left, Right, Home, End, Enter.
- Canvas: the Boards, Layers and Library panels widen by dragging their inner edge, up to 520 px.
- Canvas: two magnifier tools in the top toolbar (also **Z**): drag over an area to zoom in or out to it, or click to zoom one step; and a **Zoom sensitivity** setting in the menu.
- Canvas: library items with several parts are placed as one named group, marked **Library**.
- Tasks: urgent work added on Today also appears in Tasks, tagged **Unplanned**; an **Older tasks (N)** group tucks away finished and excess tasks; a card shows its first linked note on one line.
- Agent access: arrows are routed around parts and a `routing` list reports any that could not be; parts take a `role` (colour) and an `icon` (a library item); groups take a `section`; new `library_list` ability.

### Changed
- Agent access: `board_check` reports an arrow that is not attached to a part at either end (`loose-arrow`).
- Agent diagrams: more room between parts, groups and arrows, wider lanes where arrows run side by side, and arrows that still run closer than 14 px are listed in `routing`.
- Notes and Canvas collections are now separate. The first open after updating splits them by what each holds, keeps a copy in Backups first, and loses nothing. An older copy of the app opening a newer data file will not see the Canvas grouping.
- Canvas: the Templates section starts collapsed. Diagram colours follow one palette.

### Fixed
- Canvas: text no longer disappears or jumps when you zoom while typing.
- Agent diagrams: drawing a very large diagram (300 parts, 600 arrows) is faster; the arrow router no longer rescans neighbouring lines for every step.

## 0.6.0-beta.2 - 2026-12-10 (beta)

### Added
- Canvas: boards an assistant drew from a description are kept in an **Agent diagrams** collection with a small **Agent** mark, and **Remove agent mark** clears it. (The assistant side is not switched on yet in this beta.)
- Agent access (off until you turn it on in Settings, with a key shown once, read-only or read-and-change, a switch for each page, a list of what assistants changed, and Recently deleted; the open app picks up outside changes within a couple of seconds): the program an assistant talks to can read Today, Tasks, Doubts, Notes and Review, list and check boards, and draw a diagram from a description of its parts and connections, and read a board back and change just what it names (boards you moved by hand keep their places), draw sequence diagrams and data models, and import Mermaid flowcharts and Excalidraw drawings. With the write level it can also change each page under the app's own rules (a reason for Blocked or for taking work out of today), with a restore point first and Recently deleted for what it removes.

### Changed
- Behind the scenes, ahead of agent access (not finished, nothing new to use yet): writes to your data file are now locked so two programs cannot overwrite each other, and the app can tell cheaply when the file changed. A windowless `--io` mode of the app and storage for agent settings are in place but not used yet. Your data and screens are unchanged.

## 0.6.0-beta.1 - 2026-12-10 (beta)

### Added
- Tasks: subtasks on a task, with progress on its card; a **Move to** button on board cards (no drag needed); counts of linked notes, open doubts and boards; every status change written to the progress log with a tag (Started, Blocked, Unblocked, Done, Reopened, Moved out of today, Progress). Moving a task to Done with open subtasks asks whether to tick them.
- Today: a **Move…** menu on each plan row (Move up, Move down, Move to top, Move to bottom), drag and `Alt` + `Up` / `Down`; suggested reasons when taking work out of today; the day a carried-over item started from; the standup summary starts collapsed.
- Doubts: group by Person, Task or Age; a Stale filter; people shown as chips with past names suggested; **Mark as nudged**; keep an answer as a note or in the task log; answered doubts in a collapsed section.
- Review: **Carried over** and **Blocked** totals, an Interruptions chart that includes work taken out of today, a one-day stepper, a standup draft with sections you can switch off and copy, and Restore inside the Export menu.
- Notes: toggles. **Toggle** and **Toggle H1** to **H4** in the `/` menu make a line with an arrow that hides the blocks inside it (text, lists, tables, pictures, pages and more). Stored as `<details>` lines in the Markdown. Whether one is open is not saved in the note.
- Notes: pages inside notes. **Page** in the `/` menu makes a new page and a row for it in the text. The note list is now a tree that follows the order of the rows. Notes can be dragged onto each other.
- Notes: collections hold notes as well as boards. They are groups in a collapsible sidebar, with Unsorted for the rest. Create, rename and delete them there.
- Notes: a breadcrumb, a large title and a property block (tasks, collection, edited) on the note page.
- Notes: a note can be linked to several tasks, through a search and a confirmation. Each of its tasks shows it. `task` stays as the first of the new `tasks` list.
- Notes: drop a note on the top or bottom edge of another to put it before or after, or on a collection to move it there.
- A Move up and Move down choice in a block's actions, as well as dragging.
- Deleting a note with pages inside asks first, says how many pages go with it, keeps a copy of your data, and offers Undo.

### Changed
- Notes: no formatting toolbar, and tags are no longer shown (they stay in your data and in search). The `/` menu offers every block, plus page and toggles: text, headings, lists, to-do, quote, code, divider, table, picture and page.
- Notes: **+** beside a block adds a line below it.
- Notes: the list keeps the order you give it by dragging, instead of putting the latest change first. The pin button is gone; a note's stored pin is kept.
- Notes: a collection's count is its main pages only. The Collection property is shown, not chosen.
- Notes: the page layout follows the new design: sidebar beside the page, large serif title, and a property block.
- Deleting a collection says how many boards and notes it holds. They are kept, in Unsorted.
- Unlinking a note's task asks first.
- Every note gets two new fields, `parent` and `collection`, filled when the data is opened. Notes without them open at the top level, unchanged.

## 0.5.1 - 2026-11-29

### Fixed
- Notes: `Shift` + `Enter` now starts a new line inside a paragraph, list item, quote or table cell. Before, it did the same as `Enter`.

### Changed
- Notes store a new line inside a block as `<br>`. A `<br>` already in the middle of a line is now shown as a new line. Version 0.5.0 shows it as written.

## 0.5.0 - 2026-11-28

Update every computer you use with the same data: older versions show note pictures as text and leave them out of backups.

### Added
- One note editor in place of the Markdown box and its preview, on the Notes and Tasks pages. Notes are still stored as Markdown.
- A `/` menu and insert button, a toolbar for formatting, and keyboard and typing shortcuts.
- Tables and pictures in notes. Pictures are included in JSON backups and both Markdown exports.
- Note links and task references chosen from a list.
- Web and email links that open on request, in your usual browser or mail app.
- Any block can be viewed and edited as Markdown.
- Pasting from web pages, documents and Markdown keeps the structure; copying gives other apps the formatting.
- Blocks can be moved by dragging or by keyboard.
- Touch support on touch-screen laptops.

### Changed
- The Edit, Split and Preview choice and the formatting buttons above notes are gone.
- Some Markdown shown as plain text before, such as tables and italics, now appears formatted.
- Markdown the editor cannot format, such as `####` headings, is shown as written.
- A line of three or more `~` directly followed by a word starts a code block.
- Before the new editor first changes anything, the desktop app keeps a copy of your data.

### Fixed
- Canvas: text or code being typed could be lost, and Undo could remove what had arrived from elsewhere, when the data file changed while the board was open.
- Canvas: an edit to existing text could not be undone.
- Canvas: the open menu, code window and layer thumbnails could show an earlier theme or style.
- Canvas: a picture whose file arrived late stayed "Image not found".

## 0.4.0 - 2026-11-26

The first release with installers.

### Added
- The sidebar can be collapsed to icons, with a tooltip on each. The choice is remembered.
- A Layers panel on the canvas to reorder, group and duplicate what is on a board. Groups can be renamed.
- Images on the canvas, including SVG: paste, drop or open one at a time, and resize it.
- Export a chosen area of a board. Drag a handle to resize text.
- Either end of a line or arrow attaches to an object and follows it when it moves.
- Arrows can have a head at both ends.
- Double-click a line, an arrow or anywhere inside a shape to write on it.
- A setup program for Windows and a disk image for macOS.
- A page-by-page usage guide in `docs/USAGE.md`.

### Changed
- Canvas boards, collections and templates moved from the menu to their own collapsible Boards panel.
- Board and collection names are edited in place, and boards are dragged between collections.
- Bringing forward and sending backward now step over whole groups, and duplicates appear just above their originals.

### Fixed
- The canvas menu closed as soon as you clicked the board name box or the linked task list.
- Deleting a board other than the open one no longer switches to another board.
- Task titles in Today's plan were squeezed to one letter per line on narrow windows, and to a thin column on wider ones.
- Earlier day logs could not be read in the app and were missing from the Markdown export. Review now shows them.
- The canvas help listed connecting arrows twice.
- Canvas tools were cut off the toolbar on smaller windows or with a side panel open. It now moves to its own row.
- The Done column of the task board was cut off at common window sizes.
- Library items with long names or wide shapes spilled out of the Library panel.

## 0.3.0

First release as Dayplait, under the MIT License.

### Changed
- New name and logo. Settings and data from the previous app are picked up on first start.
- New page runtime. The AWS, Azure, HashiCorp and DevOps libraries are no longer bundled.
- Interface fonts are included, so the app works offline.
- Deleting asks for confirmation.

### Added
- Daily backups, a backup before restoring or deleting everything, and restore in Settings.
- Recovery screen when the data file cannot be used.

### Fixed
- A data file that could not be read could be overwritten with an empty workspace.
- A missing storage folder was silently replaced by the default one.
- Changes made on another computer could be overwritten.
- The weekly review lost unfinished work, and task changes rewrote past days.
- Task numbers could be reused.
- Imported canvas files could inject markup.
- Canvas problems with pasting, menus, undo, the keyboard and rotated shapes.
- Some buttons and the Assistant README window were unstyled.

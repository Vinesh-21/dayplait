# Changelog

## Unreleased

### Changed
- The next release needs macOS 10.15 or later. Version 0.5.1 is the last to run on 10.13 and 10.14.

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

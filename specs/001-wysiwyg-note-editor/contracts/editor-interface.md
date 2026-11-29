# Contract: Note Editor Interface

## For pages

`note-editor/index.mjs` sets `window.WDNotes`. Pages mount it as the Canvas page mounts its editor.

```text
WDNotes.create(host, options) -> controller
WDNotes.view(host, options)           static, formatted, used for notes not being edited
WDNotes.forget(id)                    drops a note's editor and its history
WDNotes.plain(body) -> text
```

| Option | Purpose |
|---|---|
| `id` | the note's id, under which its undo history is kept; the new-note box on Tasks uses `draft-<task id>` |
| `body` | the stored Markdown |
| `onChange(body)` | called at once after every change by the person, including each keystroke in a Markdown view; never delayed, never on load |
| `notes()`, `tasks()` | lists for choosing links |
| `openNote(title)`, `openTask(id)` | existing in-app navigation |
| `openLink(address)` | see [open-link.md](open-link.md) |
| `images` | `WD.images` |
| `notice(text)` | short messages |
| `readOnly` | used until the first-use backup has succeeded; applies to `create` and `view` |

| Controller | Behaviour |
|---|---|
| `setBody(body)` | if it differs from the last body saved by this editor, reload at once, close any Markdown view and leave the editor without focus, so that keys still being typed write nothing; nothing from before the reload is delivered afterwards |
| `setReadOnly(flag)` | stops or allows changes; an open Markdown view is applied before changes stop |
| `body` | the stored text the editor last held |
| `addFiles(dropped)` | add the pictures of a drop (`{ files, folders }`) at the end of the note |
| `focus(at)`, `destroy(forget)` | `destroy` closes an open Markdown view, keeping its text; with `forget` it also discards the history |

`view` uses `id`, `body`, `onChange` (for ticking a to-do), `openNote`, `openTask`, `openLink`,
`images`, `readOnly`, `notice` and `activate(dropped)`, which asks the page to make this note the
editor and pass it the files.

History: the module keeps each note's undo history under `id` while the page stays open. `create`
restores it when `body` is what that history last produced and otherwise starts afresh, so an
outside change discards it. A tick in a static note goes through that history, so it can be undone
once the note is being edited.

The new-note box: its `onChange` keeps the text in the page, not in the data, until **Add note**.
Whenever the page clears this draft, after **Add note** or on switching task, it forgets the
draft's editor (`destroy(true)` or `WDNotes.forget`) and mounts a new one.

Rules for hosts: a host element carries `data-note="<id>"`. Page templates reuse elements by
position, so the page must remount when the id on a host changes. The page must not re-render
anything inside a host. A page passes a change made elsewhere to `setBody` as soon as it hears of
it, before drawing itself again.

## Clipboard
`note-editor/clipboard.mjs` answers the paste, copy and cut events, and text dragged in from
elsewhere.

- Formatted text is read in a detached document; its styles are read and never applied. Scripts,
  frames, forms' controls, media and hidden content are left out. Links to scripts or embedded data,
  and links that only meant something on their own page, keep their words and lose the address.
- Formatted text wins over files and plain text, except that a picture on its own is added as a
  picture.
- In a code block or a line shown as written, only the plain text is pasted, character for
  character. A table cell takes one line; carried pictures pasted there go after the table.
- Where a selection reaches from or into code, its two ends stay separate blocks.
- Ctrl/Cmd + Shift + V pastes plain text. If the web view raises no paste event for it, the
  clipboard is read directly, and the person is told if that is refused.
- Copying gives HTML, with real web and email addresses and pictures that have been shown carried
  inside it, and the readable plain text.
- **Paste** in the actions menu takes the place of the selection, or of the whole block when nothing
  is selected: a line's text, or a table, picture or divider.

## Dropped files
The app imports canvas libraries from any file dropped on a page unless the drop is marked as
handled. When a drop on the editor or a still note contains a picture or a folder, the note calls
`preventDefault` and sets `_wdHandled` on the event, as the canvas does. Pictures are added there;
folders and other files in the same drop are left out with a notice. In read-only mode nothing is
added and the person is told. A drop with no picture or folder is left to the app, as today.

## Keyboard
A key press the editor acts on is stopped there (`preventDefault` and `stopPropagation`), because
the page opens Quick capture on any Ctrl/Cmd + K that reaches it.

| Keys | Action |
|---|---|
| Ctrl/Cmd + B, I | bold, italic |
| Ctrl/Cmd + Shift + X | strikethrough |
| Ctrl/Cmd + E | inline code |
| Ctrl/Cmd + K | if text is selected or the cursor is in a link, the link card or a field for a new link, and the event is stopped (selected text that cannot hold a link: nothing happens); otherwise left for Quick capture |
| Alt + F10 | move to the selection toolbar, or in a table with nothing selected to the table's buttons; arrows, Home and End move along them, Escape or Tab return to the text |
| Tab, Shift + Tab, arrows in the link card | move between its field and buttons |
| Ctrl/Cmd + Z, Ctrl/Cmd + Shift + Z | undo, redo |
| Ctrl/Cmd + Shift + V | paste as plain text |
| Alt + Up, Alt + Down | move the block |
| Enter | new block, line or cell, according to the block (FR-005) |
| Shift + Enter | a new line inside a paragraph, list item, quote or table cell; elsewhere as Enter (FR-005) |
| Up, Down past a code block, table, picture or divider that starts or ends the note | add a paragraph there |
| Tab, Shift + Tab | indent, outdent list items; move between table cells |
| `/` | insert menu, at the start of a block or after a space; in a table cell it offers note links and task references only; not in code or in a plain text block |
| Up, Down, Enter, Escape in a menu or list | move through it, choose, close |
| Menu key or Shift + F10 | block actions menu |
| Ctrl/Cmd + Enter | in a Markdown view, apply it; with a note link or task reference selected, or the cursor in one inside a plain text block, open it; otherwise on a to-do item, tick or untick it, and in a code block or table, leave it for a new paragraph after it |
| Escape | close the open menu or link card, or leave the Markdown view and put back the earlier text |

Tab leaves the editor when the cursor is not in a list or table, and so do Tab from the last table
cell and Shift + Tab from the first, so keyboard users are not held.
The arrow keys select a note link or task reference as one character. In a static note, Tab reaches
links and to-do boxes: Enter opens a note link or task reference, and Space ticks a box.

## Pointer and touch

| Gesture | Action |
|---|---|
| Right-click | block actions menu: Edit as Markdown, Cut, Copy, Paste; in a table also add and remove rows and columns; on a picture also Description, Smaller, Larger, Original size |
| Shift + right-click, long press | the system's own menu and behaviour; it has no way to open a web link |
| Drag the handle | move the block; Escape cancels |
| Click or tap the handle | block actions menu |
| Hover over a link | show its address |
| Click or tap a web link | place the cursor and show Open, Edit, Remove |
| Middle-click or Shift + click a web link, Enter on it | nothing opens |
| Ctrl/Cmd + click a web link | open it |
| Click or tap a note link or task reference | open it, as today |
| Drag a picture's corner | resize, proportions kept |

Table rows and columns and picture descriptions and sizes are reached by keyboard through the
actions menu (Shift + F10); they have no shortcuts of their own. Description opens a one-line field:
Enter keeps the text and Escape leaves it as it was.

## Touch on touch-screen laptops

For Windows touch laptops and touch-screen MacBooks. No phone or tablet layouts.

### Nothing depends on hover
Whatever the input, the drag handle, insert button and table controls show for the block or cell
that holds the cursor, so they do not depend on touch being detected. A mouse also shows them on
hover.

| Control | With a mouse | With touch |
|---|---|---|
| Block drag handle | one handle: beside the hovered block, otherwise beside the block that holds the cursor | beside the block that holds the cursor |
| Insert button | one button: beside the hovered block, otherwise beside the block that holds the cursor | beside the block that holds the cursor |
| Picture resize corner | on the hovered or selected picture | on the picture after a tap selects it |
| Table add and remove row or column | buttons under the table for the cell that holds the cursor; an add button at the right or bottom edge under the mouse; the actions menu | buttons under the table for the cell that holds the cursor; the actions menu |
| Link card | on click | on tap |

### Block drag handle
- Pointer events only (`pointerdown`, `pointermove`, `pointerup`, `pointercancel`) with pointer
  capture. Native drag and drop is not used.
- `touch-action: none` on the handle alone, so a swipe anywhere else scrolls.
- Under 6 px of movement is a tap and opens the actions menu; more starts a move.
- A line shows where the block will land; the note scrolls near its edges.
- `pointercancel`, Escape or release outside the note changes nothing.
- Selecting text and the system's long-press menu are off on the handle itself.
- The picture resize corner and the table controls follow the same rules (`touch-action: none`
  on the control alone, 6 px threshold, `pointercancel` changes nothing), so they never scroll
  the page by accident.
- A block's handle and menu cover the whole table or code block; in a list, the one item. Moving
  an item takes its nested items.
- Nothing lands where it would take over the nested items of another: between an item and the items
  under it, only something nested at least as deeply can go. Depth is not chosen by dragging
  sideways; a moved item keeps its depth unless FR-006 requires less.
- The handle is also a button: Enter or Space opens the actions menu. A press is answered at the
  click that ends it, so that a menu never appears under the finger in time to be pressed by it.
- Alt + Up and Alt + Down move to the next place allowed by the same rule. They move every block a
  selection reaches, and in a table the whole table.

### Size
When touch is available, every control responds over at least **44 by 44 px**: handle, insert
button, toolbar buttons, menu rows, link card buttons, to-do boxes, picture resize corner, table
controls, and Apply and Cancel in the Markdown view. To-do rows are at least 44 px tall so that
neighbouring boxes do not overlap. Web links, note links and task references inside a line of text
are excluded. Everything still fits a 340 px window, and every line keeps at
least 160 px for text; list indents shrink to fit. A wider table scrolls sideways inside the note
(FR-034).

In windows under 600 px the insert button and handle stack, one under the other, so that lines keep
their room; in narrow windows the space around a task's notes is smaller too. Every table keeps room
under it for its buttons, in still notes as well, so that showing them moves and covers nothing.

Touch is taken to be available when the system reports `any-pointer: coarse`, or from the first
touch or pen event. The editor root then has `.nt-touch`.

### Menus and selection
- A right-click event raised by touch or pen is not intercepted (FR-037).
- After a touch selection the toolbar sits below it, clear of the system's own controls; with no
  room below it sits above, never over the selection. The edited line is scrolled clear of the
  touch keyboard.
- Every action stays reachable by tapping even if touch is never detected, as may happen where a
  system reports touches as clicks.
- Convertible laptops are supported in laptop use, not folded as a tablet.

## Names that tests rely on
`.nt` editor root, `.nt-touch`, `.nt-block`, `.nt-handle`, `.nt-slash`, `.nt-bar`, `.nt-actions`,
`.nt-linkcard`, `.nt-source` (Markdown view), `data-note`, `data-block-type`.

## Safety
- Styles come from `note-editor.css` and element style properties. No style or script elements
  are added; the existing Content Security Policy is unchanged.
- Pasted HTML is parsed in a detached document and reduced to the schema.
- Web links are drawn without a navigable address: see [open-link.md](open-link.md#how-links-are-drawn).
- No editor action makes a network request.

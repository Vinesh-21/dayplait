# Contract: Note Editor Interface

## For pages

`note-editor/index.mjs` sets `window.WDNotes`. Pages mount it as the Canvas page mounts its editor.

```text
WDNotes.create(host, options) -> controller
WDNotes.view(host, body, options)     static, formatted, used for notes not being edited
WDNotes.plain(body) -> text
```

| Option | Purpose |
|---|---|
| `body` | the stored Markdown |
| `onChange(body)` | called after every change by the person; never on load |
| `notes()`, `tasks()` | lists for choosing links |
| `openNote(title)`, `openTask(id)` | existing in-app navigation |
| `openLink(address)` | see [open-link.md](open-link.md) |
| `images` | `WD.images` |
| `notice(text)` | short messages |
| `readOnly` | used until the first-use backup has succeeded |

| Controller | Behaviour |
|---|---|
| `setBody(body)` | reload only if it differs from the last body saved by this editor |
| `flush()` | deliver any pending change now (leaving a note, page hide) |
| `focus()`, `destroy()` | `destroy` applies an open Markdown view first |

Rules for hosts: a host element carries `data-note="<id>"`. Page templates reuse elements by
position, so the page must remount when the id on a host changes. The page must not re-render
anything inside a host.

## Keyboard

| Keys | Action |
|---|---|
| Ctrl/Cmd + B, I | bold, italic |
| Ctrl/Cmd + Shift + X | strikethrough |
| Ctrl/Cmd + E | inline code |
| Ctrl/Cmd + K | link card if text is selected or the cursor is in a link; otherwise left for Quick capture |
| Ctrl/Cmd + Z, Ctrl/Cmd + Shift + Z | undo, redo |
| Ctrl/Cmd + Shift + V | paste as plain text |
| Alt + Up, Alt + Down | move the block |
| Tab, Shift + Tab | indent, outdent list items; move between table cells |
| `/` | insert menu |
| Menu key or Shift + F10 | block actions menu |
| Ctrl/Cmd + Enter | apply the Markdown view |
| Escape | close the open menu, or discard the Markdown view |

Tab leaves the editor when the cursor is not in a list or table, so keyboard users are not held.

## Pointer and touch

| Gesture | Action |
|---|---|
| Right-click | block actions menu: Edit as Markdown, Cut, Copy, Paste; in a table also add and remove rows and columns; on a picture also Smaller, Larger, Original size |
| Shift + right-click, long press | the system's own menu and behaviour |
| Drag the handle | move the block; Escape cancels |
| Click or tap the handle | block actions menu |
| Hover over a link | show its address |
| Click or tap a link | place the cursor and show Open, Edit, Remove |
| Middle-click or Shift + click a link, Enter on it | nothing opens |
| Ctrl/Cmd + click a link | open it |
| Drag a picture's corner | resize, proportions kept |

Table rows and columns and picture sizes are reached by keyboard through the actions menu
(Shift + F10); they have no shortcuts of their own.

## Touch on touch-screen laptops

For Windows touch laptops and touch-screen MacBooks. No phone or tablet layouts.

### Nothing depends on hover
Whatever the input, the drag handle, insert button and table controls show for the block or cell
that holds the cursor, so they do not depend on touch being detected. A mouse also shows them on
hover.

| Control | With a mouse | With touch |
|---|---|---|
| Block drag handle | on the block that holds the cursor, and on the hovered block | on the block that holds the cursor |
| Insert button | beside the block that holds the cursor, and the hovered block | beside the block that holds the cursor |
| Picture resize corner | on the hovered or selected picture | on the picture after a tap selects it |
| Table add and remove row or column | for the cell that holds the cursor, at the hovered edge, and in the actions menu | for the cell that holds the cursor, and in the actions menu |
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

### Size
When touch is available, every control responds over at least **44 by 44 px**: handle, insert
button, toolbar buttons, menu rows, link card buttons, to-do boxes, picture resize corner, table
controls, and Apply and Cancel in the Markdown view. To-do rows are at least 44 px tall so that
neighbouring boxes do not overlap. Web links, note links and task references inside a line of text
are excluded. Everything still fits a 340 px window, and every line keeps at
least 160 px for text; list indents shrink to fit (FR-034).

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
- No editor action makes a network request.

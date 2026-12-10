# Contract: visible behaviour

The rules a person can see and a browser test can check. Each is tied to a requirement in [spec.md](../spec.md).

## Notes sidebar (FR-001 to FR-003)

- The right edge of the sidebar has a vertical handle. It is a `separator` that can be focused, with `aria-valuemin`, `aria-valuemax` and `aria-valuenow`.
- Dragging, or the Left and Right arrow keys (16 px a step), changes the width; Home and End go to the limits; Enter or a double-click returns to 288 px.
- Limits: 220 px up to the smaller of 520 px and half the window.
- Wider than 288 px, the sidebar is drawn above the notes area (`z-index: 999`) and the notes area does not move or reflow.
- The width is saved, and re-limited when the window is smaller than when it was saved.
- At 859 px and below the handle is not shown.

## Linked-note reference (FR-004, FR-005)

- One line: `↗` and the title of the first linked note. With more than one, `+N` follows.
- A long title ends with an ellipsis; the line never wraps and never changes the card's height.
- A link to a note that no longer exists, or with no title, reads "Untitled note" or is not shown, never blank.
- The reference is a link or button with an accessible name; it opens the note.
- The old "notes linked" wording is gone from every page.

## Collections (FR-006, FR-007)

- Creating, renaming, moving into, and deleting a collection on Notes changes nothing on Canvas, and the reverse.
- Deleting a collection on either page asks first, says how many items stay, and puts them in Unsorted on that page.

## Zoom (FR-009 to FR-011)

- The centered top bar has Zoom out and Zoom in buttons (`aria-label`s), disabled at the limits, which zoom one step (×1.2) around the middle of the view.
- The main menu has "Zoom sensitivity", a labelled slider from 0.25× to 3× with its value shown. Dragging it does not close the menu. The saved value is used for Ctrl or Cmd with the wheel, and for pinch.
- Text typed on the canvas is the same, in the same place on the board, before and after any zoom or pan, including while it is being edited. The edit box follows the zoom.

## Library groups (FR-012)

- Placing a library item selects one group named after the item.
- The Layers panel shows a "Library" badge on that group. On the board, a selected library group has a dashed accent outline; a regular group keeps the solid one.
- Ungroup, move, copy, delete and rename work as for any group. A rename keeps the Library mark.

## Templates (FR-013)

- In the boards panel, "Templates (N)" is a button with `aria-expanded`, collapsed on first open, remembered after that.

## Tasks (FR-014 to FR-016)

- A task with `unplanned` shows a small "Unplanned" tag on its board card, its list row and its detail page. Planned tasks show none.
- "Older tasks (N)" appears below the board or list only when something is in it. It is a button with `aria-expanded`. Opening it shows the tasks in the same form as the rest, and they can be opened, moved and edited.
- A task opened from elsewhere (a note, a board, the sidebar, a link) opens its place in Older tasks if that is where it is.
- A task dropped on Done stays in place until the page is next opened.

## Agent diagrams (FR-017 to FR-020)

- No arrow runs over or under a part it does not connect, and each arrow ends at the edge of its part.
- Components of different kinds have different colors from one set of eight, with readable text in light and dark.
- A part drawn from the library shows the library picture and its label, and is a library group.

# Contract: UI behaviour

Applies to arrows and plain lines (not pen strokes).

## Pointer

| Gesture | Result |
|---|---|
| Click an unselected arrow | Selects it. Nothing else. |
| Click (less than 4 px of movement) on the line of the **selected** arrow, more than 14 px from an end or bend | Adds a bend there. One undo step. At 50 bends: nothing added, message "An arrow can have up to 50 bends." |
| Click a bend handle | Chooses that bend (shown ringed). |
| Drag a bend handle | Moves it; both neighbouring pieces follow; corners stay sharp. One undo step. `Escape` while dragging puts it back. Hold `Shift`: lines up with a neighbour (horizontal or vertical piece). |
| Double-click a bend handle | Removes that bend. |
| Drag the line of a selected arrow | Moves the whole arrow, bends included (as today). |
| Double-click the line | Edits the label (as today). A bend added by the first click of that pair is taken back. |
| Drag an end | Moves that end only; bends stay where they are (as today). |
| Hover | Pointer shows grab over a bend and a small dot on the line where a click would add. |

## Keyboard (a single arrow selected, canvas focused)

| Key | Result |
|---|---|
| `[` / `]` | Choose the previous / next point (start, bends, end). Ends can be chosen but not removed. |
| `B` | Add a bend: at the middle of the piece after the chosen point, or of the longest piece when none is chosen. |
| Arrow keys / `Shift` + arrow keys | Move the chosen bend by 2 / 20 px (one undo step per burst). With no bend chosen they move the arrow as today. |
| `H` / `V` | With a bend chosen: make the piece before it horizontal / vertical. With none chosen: Hand / Select tool as today. |
| `Delete`, `Backspace` | With a bend chosen: remove it. Otherwise remove the arrow as today. |
| `Escape` | Clear the choice. |

Each choice is announced in the status message ("Bend 2 of 3", "Start", "End"), which screen readers read out.

## Properties panel (single arrow or line)

- **Add bend** button, `aria-label` "Add a bend to this arrow". Same as `B`.
- **Remove bend** button, `aria-label` "Remove the chosen bend", disabled with no bend chosen. This is also how touch users remove one.
- The curve handle on the canvas (middle of a two-point arrow) is shown only when the arrow has no bends. The panel has no curve control.

## Drawing

- Corners are drawn sharp (`stroke-linejoin: round` as today for the stroke itself, no smoothing, no curve).
- Arrowheads point along the last piece with a length above zero.
- A label sits at the middle of the whole path and is cut out of the line behind it, as today.

## Messages

- At the limit: "An arrow can have up to 50 bends."
- Nothing else new; undo and redo use the existing buttons and keys.

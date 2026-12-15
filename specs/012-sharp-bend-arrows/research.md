# Research: Sharp-Bend Arrows

## R0. Relationship to spec 011

Spec 011 (arrow data model) was written on another branch in parallel and is now merged here. It already decides three things this spec asked about: bends are a stored ordered list `bends` (R4: relative to `x`, `y`), at most 50 with extras dropped from the end on load, and bends stay where they were when an attached object moves. This spec therefore adds **editing only** and reuses those decisions. Where R1 to R9 below say "inner points of `pts`", read "`bends`, which `syncArrow` keeps equal to `pts[1..n-2]`".

## R1. What already exists

- **Decision**: a bend point is an entry of `bends` (equal to an inner entry of `pts`). 011 adds the field; this spec adds no other.
- **Evidence**: `canvas-editor.js` stores a line or arrow as `pts` (relative to `e.x`, `e.y`). `renderEl` draws `polyPath(abs)` through every point when no curve is set; `hitTest`, `bb`, `labelBox` (label placed half way along the whole path), arrowheads (`abs[n-2]` to `abs[n-1]`), resize (scales every point), `settle` (a held end floats toward `abs(1)` or `abs(last-1)`), `cleanEl` (keeps every pair of numbers) and the Excalidraw import all already work on more than two points. `diagram.js` already routes agent arrows as multi-point paths.
- **Consequence**: persistence, export, copy and paste, grouping and the "end follows its object, bends stay" rule (FR-006 to FR-011) need no new code, only tests. The gaps are in editing (`handles`, `onDown`, `onMove`, `onUp`, `onKey`, panel) and in the three fields that fight a polyline.
- **Correction to the spec**: the spec assumed an older app shows a bent arrow as straight. It does not: it already draws the polyline. The assumption and edge case were updated.

## R2. The smooth curve, `bow` and `smooth`

- **Decision**: adding a bend (through `bendInsert`) deletes `cp`, `bow` and `smooth` on that element (not on load: existing files are untouched, so they look as before). The existing curve handle (`cp`) is offered only when the arrow has exactly two points.
- **Rationale**: with `cp` set, `renderEl` takes the curved branch and ignores inner points; `curvePts` does the same, so hit testing and labels would disagree with what a bend implies. `smooth` (set by imports) turns more than two points into a rounded path, which would break "sharp corners".
- **Alternatives**: keep both and draw a curve through the bends (rejected: spec says sharp, no curves); refuse to bend a curved arrow (rejected: surprising).
- **Cost**: deleting `cp` is a visible change, but the same click did nothing before. It is one undo step.

## R3. Adding by click versus moving by drag versus double-click

- **Today**: pressing on a selected line starts moving it; two presses within 350 ms run `onDbl`, which edits the label (`writeTarget`) or adds text.
- **Decision**: a bend is added on **pointer-up of a click** (moved less than 4 px) on the line of an arrow that was **already selected** before that press. A press that moves still moves the arrow as today. The first click on an unselected arrow only selects it (scenario 3 of story 1).
- **Double-click**: the second press of a quick pair rolls back the bend the first click added (one `hist().past.pop()`, as the eraser already does) and then opens label editing as today. Double-click on an existing bend handle removes that bend.
- **Alternatives**: add on press and start dragging at once (rejected: takes away dragging a selected arrow to move it); wait 350 ms before adding (rejected: sluggish, SC-001); a modifier key to add (rejected: the request says click).
- **Risk**: a tiny flicker when someone double-clicks to edit a label. Covered by a browser test.

## R4. Hit targets and handle look

- **Decision**: a bend handle is a round handle like the end handles (radius 5 / zoom, hit square 9 / zoom each side, so 18 px wide at any zoom). The end handles stay white; bend handles are filled with the existing accent, the curve handle keeps its look. Pointer: `grab` over a bend, `copy` over the line of a selected arrow (add hint, FR-012, FR-017). A faint dot on the line under the pointer shows where a click would add one.
- **Order in `onDown`**: handles first (bends, ends, curve), then line add, then normal hit.

## R5. Keyboard and touch (FR-013, constitution)

- **Decision**: in the panel of a single selected line or arrow, two buttons: **Add bend** (adds one at the middle of the longest piece, or after the chosen point) and **Remove bend** (enabled when a bend is chosen). On the canvas, with a single arrow selected: `[` and `]` choose the previous and next point (ends and bends; bends can then be moved or removed), `B` adds a bend, arrow keys nudge a chosen bend (2 px, 20 with Shift, merged into one undo step as the existing nudge does), `Delete` and `Backspace` remove the chosen bend (otherwise the arrow, as today), `H` and `V` line the chosen bend up with the previous point horizontally or vertically (the keyboard form of Shift-snap, FR-019), `Escape` clears the choice.
- **Why not Tab**: the canvas root already owns focus, and trapping Tab would break keyboard navigation out of the canvas.
- **Collision**: `H` and `V` are the Hand and Select tool keys. They are read as alignment only while a bend is chosen; with none chosen they switch tools as today. Documented in USAGE and in the in-app help (`showHelp`).
- **Touch**: pointer events already drive the canvas, so tap on the line of a selected arrow adds and dragging moves a bend. Removal on touch uses the panel button (no long press needed). Verified with the touch projects in Playwright.

## R6. Limits (FR-018, FR-015)

- **Decision**: editing limit 50 bends, the same as 011's `MAX_BENDS`. At the limit a click or **Add bend** adds nothing and `toast('An arrow can have up to 50 bends.')` is shown. On load 011 already drops bends beyond 50 from the end and keeps the arrow; this spec does not change that.
- **Superseded**: the earlier plan to cap points at 5000 in `cleanEl` and to never trim long stored arrows is dropped; 011's repair on load covers hostile or oversized `bends` (`filter(isPair).slice(0, MAX_BENDS)`).

## R7. Shift snapping while dragging (FR-019)

- **Decision**: with Shift held, the dragged bend takes the x of a neighbouring point (previous or next) or the y of one, whichever is nearer in each axis within 8 px / zoom; if both axes snap the piece is exactly axis-aligned. Without Shift the grid snap (`this.sn`) behaves as for ends today. The existing end-drag Shift (`angleSnap`) is not reused: it snaps angles from a single other end, which is not what a bend between two neighbours needs.

## R8. Agent diagrams (FR-016)

- **Finding**: agent arrows are multi-point `pts` already, so they will now show bend handles and can be edited by hand. `diagram_update` re-routes arrows it is asked to change.
- **Decision**: an agent re-route replaces the points of an arrow only for arrows the update touches (existing behaviour); arrows it does not name keep their points through read and write back because the elements are copied whole. This is checked with a test in `tests/diagram.test.js` / `tests/agent-abilities.test.js` rather than changed. If the test shows a hand-bent arrow being re-routed when its parts did not change, the fix is part of this feature (keep points for arrows whose endpoints did not move) and is added to `tasks.md`.
- **Out of scope**: letting agents set bends (spec).

## R9. Smaller decisions

- **Rotation**: `e.a` on a line is not offered in the UI for lines; handles are computed in the element frame as the existing end handles are.
- **Closed lines**: a line whose last point equals its first (a polygon) keeps working; the first and last points are its ends and are not bends.
- **Two bends on the same spot**: allowed; the later one in list order is picked first. The zero-length piece draws nothing extra (`polyPath` already skips it) and the arrowhead uses the last non-zero piece (`headSvg` direction from the last distinct point, added as a small guard).
- **Adding on a piece near an end**: a click closer than 14 px / zoom to an end or to an existing bend picks that point up instead of adding one (spec edge case).
- **Undo**: each add, move, remove and nudge is one `snap()` before the change, as ends are today; Escape during a drag restores the points from the copy taken at press.

## Results

- **R8 (agents)**: `tests/diagram.test.js` "an update keeps the bends a person made by hand in an arrow it does not touch (FR-016)" passes with no change to `diagram.js`.
- **Performance (SC-005)**: one arrow with 50 bends on a board of 300 items, 100 pointer moves while dragging a bend: median handler time 0.10 ms in chromium (limit 16 ms). This is the time to handle and redraw synchronously, not to paint.
- **Curve handle**: the handle in the middle of a two-point arrow sits where a click would add a bend, so a click without a drag on it adds a bend and a drag still curves the arrow.
- **Found, not changed**: dragging the *start* end of an arrow does not move it in the browser test harness, with or without this feature (the end drag works). Not investigated.

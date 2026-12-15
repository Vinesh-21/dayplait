# Feature Specification: Sharp-Bend Arrows

**Feature Branch**: `012-sharp-bend-arrows` (spec only; no branch created)

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "Sharp-bend arrows (#1). Problem / feature: Arrows can't turn at chosen places. They need hard bends, not curves. What is needed: Users can add a bend point by clicking on the arrow line. Bend points can be dragged and removed. The arrow is drawn as straight segments joined at the bend points. Bend points are saved and restored, and they work with free endpoints."

## Clarifications

### Session 2026-12-15

- Q: Should plain straight lines (the Line tool) get bend points too, or only arrows? → A: Arrows and plain lines, with the same behaviour. Pen strokes stay as they are.
- Q: What is the most bend points one arrow may have? → A: 50. At the limit no more are added and the person is told why.
- Q: When an object an arrow end is tied to moves, do the bends stay or move? → A: They stay in place. Only the pieces next to the moved end are redrawn.
- Q: While dragging a bend, should it snap to line up with its neighbours? → A: Only while Shift is held. A plain drag places the bend freely.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Add a bend by clicking the arrow (Priority: P1)

A person has an arrow on a Canvas board. Today an arrow can only run straight or curve in one smooth arc, so it cannot turn at a place they choose, for example to go around a box. They select the arrow and click on its line. A bend point appears where they clicked, and the arrow now turns sharply there: two straight pieces that meet at a corner, with no curve.

**Why this priority**: Adding a bend is the feature. Nothing else is useful until an arrow can be given one.

**Independent Test**: Draw an arrow, select it and click on the middle of its line. A bend point appears at that spot. Drag it sideways and the arrow becomes two straight pieces meeting at a sharp corner.

**Acceptance Scenarios**:

1. **Given** a selected straight arrow, **When** the person clicks on the arrow's line away from its ends, **Then** a bend point is added at that place and the arrow is drawn as straight pieces joined there.
2. **Given** an arrow that already has bend points, **When** the person clicks on one of its straight pieces, **Then** a new bend point is added on that piece, between the two neighbouring points, and the other bends stay where they are.
3. **Given** an arrow that is not selected, **When** the person clicks on it, **Then** it is selected as before and no bend point is added by that first click.
4. **Given** a selected arrow, **When** the person clicks beside the line (not on it), **Then** no bend point is added.

---

### User Story 2 - Drag and remove bend points (Priority: P1)

A person moves a bend point to reshape the arrow, and removes a bend point they no longer want so the arrow straightens.

**Why this priority**: A bend that cannot be moved or undone is a trap. Placing, moving and removing together make bends usable.

**Independent Test**: Add two bend points to an arrow, drag one to a new place and see both neighbouring pieces follow. Remove one and see the arrow redrawn through the remaining points. Remove the last one and see a single straight arrow.

**Acceptance Scenarios**:

1. **Given** an arrow with bend points, **When** the person drags a bend point, **Then** the two straight pieces beside it follow the pointer and the corner stays sharp throughout.
2. **Given** an arrow with bend points, **When** the person removes one (by double-clicking it, or selecting it and pressing Delete), **Then** that point disappears and the arrow is drawn straight between its neighbours.
3. **Given** an arrow with one bend point, **When** the person removes it, **Then** the arrow is a single straight piece between its ends.
4. **Given** an arrow with bend points selected, **When** the person presses Delete while a bend point is selected, **Then** only that point is removed, not the arrow. With no bend point selected, Delete removes the arrow as before.
5. **Given** a bend point being dragged, **When** the person holds Shift, **Then** the bend lines up with a neighbouring point so the piece next to it is exactly horizontal or vertical; without Shift it is placed freely.
6. **Given** a bend point being dragged, **When** the person presses Escape, **Then** it returns to where it was.
7. **Given** any change to a bend point, **When** the person uses Undo, **Then** the arrow goes back to how it was before that change.

---

### User Story 3 - Bends are kept and work with loose and attached ends (Priority: P1)

A person closes the app and opens it again, or reloads a backup, and every arrow still has its bends. Bends also work on arrows whose ends are not tied to anything (free endpoints), and on arrows tied to objects.

**Why this priority**: Losing bends on reload would lose the person's work. Free endpoints are named in the request as a required case.

**Independent Test**: Draw a free arrow (ends tied to nothing), add two bends and reload: same shape. Then draw an arrow tied to two boxes, add a bend, move one box and see the arrow follow with its bend kept.

**Acceptance Scenarios**:

1. **Given** an arrow with bends, **When** the app is closed and opened again, **Then** the arrow has the same bend points in the same places.
2. **Given** an arrow with bends, **When** the board is exported and imported again, or a backup is restored, **Then** the bends are kept.
3. **Given** an arrow whose ends are tied to nothing, **When** the person adds, drags and removes bend points, **Then** it works exactly as for any other arrow, and either end can still be dragged.
4. **Given** an arrow tied at one or both ends to other objects, **When** the person moves an object it is tied to, **Then** that end follows the object, the bend points stay where they were, and the pieces next to the moved end are redrawn straight to them.
5. **Given** an arrow with bends, **When** the person moves, copies, pastes or duplicates the arrow with other items, **Then** its bends move with it and the copy has the same shape.
6. **Given** a board saved by an earlier version, **When** it is opened, **Then** every arrow looks exactly as before.

---

### User Story 4 - Everything about the arrow still works with bends (Priority: P2)

Words written on the arrow, arrowheads, line style and thickness, selecting and erasing all keep working when the arrow has bends.

**Why this priority**: Bends must not break what arrows already do, but the core editing comes first.

**Independent Test**: Give an arrow two bends, write a label on it, switch it to a dashed line with arrowheads at both ends, and see the label, heads and dashes follow the bent path.

**Acceptance Scenarios**:

1. **Given** an arrow with bends, **When** it is drawn, **Then** the arrowhead at each end points along the last straight piece at that end.
2. **Given** an arrow with bends and a label, **When** the arrow is bent or moved, **Then** the label stays on the arrow.
3. **Given** an arrow with bends, **When** the person chooses a dashed or dotted line, a colour or a thickness, **Then** it applies along the whole bent path.
4. **Given** an arrow with bends, **When** the person drags a selection box or uses the eraser over any piece of it, **Then** the whole arrow is selected or erased.
5. **Given** an arrow with bends, **When** it is exported to a picture or file, **Then** the picture shows the same sharp corners.

---

### Edge Cases

- A bend point dragged on top of its neighbour, or of an end, leaves a piece of zero length: the arrow must still draw, with no stray mark, and the stacked point can still be picked up and moved.
- A bend that makes the arrow fold back on itself (a sharp "V") draws as asked, and the arrowhead still points along the last piece.
- An arrow that already has the existing smooth curve: adding a bend replaces the curve, because a curve and a corner cannot both describe the path. Nothing else about the arrow changes.
- The old curve handle: an arrow with bends has no curve handle, so a person cannot mix a curve and bends by accident. An arrow with no bends keeps the curve handle as today.
- A very short arrow, or a click right at an end: the click grabs the end, not a new bend. A click within a few pixels of an existing bend picks that bend up instead of adding another.
- An arrow with 50 bends (the most allowed) stays quick to drag.
- Zoomed far in or far out, the click target on the line and on each bend point stays comfortable to hit.
- A pen stroke is not an arrow or a line: it gets no bend points and keeps working as today.
- A board file from outside (another tool's drawing) with bend data that is missing, not numbers, or absurdly many points is cleaned up before use and cannot run code or crash the page.
- Opening a board with bends in an older version of the app: the arrow is drawn with the same bends, because arrows already keep their whole path. The older version has no way to edit the bends but does not lose them.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: A person MUST be able to add a bend point to a selected arrow by clicking on its line, and the point MUST appear where they clicked.
- **FR-002**: An arrow MUST be drawn as straight pieces joined at its bend points, with sharp corners and no smoothing.
- **FR-003**: A person MUST be able to drag any bend point, and the neighbouring pieces MUST follow while the pointer moves.
- **FR-004**: A person MUST be able to remove a single bend point without affecting the others, and removing the last one MUST leave a single straight arrow.
- **FR-005**: Adding, moving and removing a bend point MUST each be one undoable step, and the pointer-drag of a bend MUST be cancellable with Escape.
- **FR-006**: Bend points MUST be saved with the board and come back unchanged after closing and reopening, backing up and restoring, and exporting and importing.
- **FR-007**: Bend points MUST work on arrows whose ends are tied to nothing, and MUST NOT stop either end from being dragged or re-tied.
- **FR-008**: Bend points MUST work on arrows tied to objects at one or both ends. When a tied object moves, the bend points MUST stay in place and the arrow MUST stay joined to the object.
- **FR-009**: Moving, copying, pasting, duplicating, grouping or aligning an arrow MUST carry its bends with it.
- **FR-010**: Arrowheads MUST follow the direction of the straight piece at their end, and a label MUST stay on the arrow after it is bent or moved.
- **FR-011**: Selecting, selecting by box, erasing and exporting to a picture or file MUST treat the whole bent path as the arrow.
- **FR-012**: The selected arrow MUST show its bend points, and a hint on the line MUST show where a click would add one. The hint MUST also be reachable without a mouse (see FR-013).
- **FR-013**: Every bend action MUST be possible from the keyboard as well as the pointer: choose a bend point, move it by arrow keys in steps, add one on the selected arrow, and remove the chosen one.
- **FR-014**: Boards saved before this feature MUST open unchanged, and arrows without bends MUST behave exactly as today, including the curve handle.
- **FR-015**: Bend data read from a board file, backup or other tool's drawing MUST be checked and cleaned before use: wrong shapes and non-numbers dropped, the number of points limited, and nothing in it able to run code.
- **FR-016**: A board drawn by an agent (agent access) MUST keep working, and agents MUST NOT lose the bends of an arrow they read and write back. Giving agents a way to create bends is not part of this feature.
- **FR-017**: A person MUST be able to tell by feel when they hit a bend point or the line: the pointer changes over each, and each has a target large enough to hit comfortably at any zoom.
- **FR-018**: An arrow MUST NOT have more than 50 bend points. At that number, clicking the line adds nothing and a short message says the limit is reached.
- **FR-019**: While a bend is being dragged with Shift held, it MUST line up with a neighbouring point so the piece next to it is exactly horizontal or vertical. Without Shift it MUST move freely. The same alignment MUST be offered from the keyboard.

### Key Entities *(include if feature involves data)*

- **Bend point**: a place on the board where an arrow turns. It has a position and belongs to exactly one arrow. It holds no text and has no style of its own.
- **Arrow path** (the same for a plain line): the arrow's start, its bend points in order, and its end. Each pair of neighbours is joined by a straight piece. The start and end may be free or tied to objects.
- **Free endpoint**: an arrow end not tied to any object. It sits at a place on the board and can be dragged anywhere.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A person can add a bend to an arrow and place it in under 5 seconds, with a single click and a drag, without opening a menu or reading help.
- **SC-002**: An arrow can be taken around a box (two bends) in under 15 seconds.
- **SC-003**: 100% of arrows with bends look and are shaped the same after closing and reopening the app, restoring a backup, and importing an exported board.
- **SC-004**: 100% of boards made before this feature open with every arrow looking exactly as before.
- **SC-005**: Dragging a bend on an arrow with 50 bends (the most allowed) on a board with 300 other items follows the pointer smoothly: the board redraws in under 16 ms for each pointer move, so it keeps up at 60 frames per second.
- **SC-006**: Every bend action (add, move, remove, choose) can be done with the keyboard alone.
- **SC-007**: In a hand check with free, one-end-tied and both-ends-tied arrows, no arrow loses a bend, detaches from its object or changes shape when other items are moved.

## Assumptions

- Everything in this spec that says "arrow" applies equally to a plain line from the Line tool: a line is an arrow without arrowheads, so it gets the same bends, handles, saving and keyboard actions. Pen strokes are not changed.
- Bends are corners of straight pieces only. A smooth curve is still available for an arrow with no bends, and the two do not mix on one arrow.
- Adding a bend to an arrow that has the smooth curve replaces the curve with the straight pieces through the same start and end (the corner starts where the person clicked on the curve).
- "Free endpoints" means arrow ends not tied to an object. Bends are equally supported on tied ends, as story 3 says.
- Existing keys for undo, redo, copy, paste, duplicate and delete are reused. Delete removes a chosen bend point when one is chosen, and the whole arrow otherwise.
- The arrow router that agent access uses to draw diagrams is not changed. It keeps its own routing and does not use these bends.
- Bends need no change to the board file beyond spec 011 (arrow data model), which this feature builds on: it already stores each arrow's bends (at most 50) and keeps the older fields in step, so earlier files open as they are and older versions of the app still draw bent arrows. This spec is the editing on top of it.
- Touch is supported for adding, dragging and removing bends (a long press or a button for removal), since the app is tested with touch.
- Working without a network and not sending data anywhere is unchanged: this feature adds neither.

# Feature Specification: Arrow Data Model

**Feature Branch**: `claude/dreamy-lovelace-696yyo`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "Arrow data model (foundation). Problem: Arrows on the canvas currently always attach to an object's edge. Free endpoints and bend points need a different storage model, and auto-arrange needs the same model. Needed: (1) Each arrow end records what it is attached to (an object ID or nothing) and where on it: an edge point, a relative spot inside the object, or an absolute free position. (2) Each arrow has an ordered list of bend points. (3) Existing arrows are migrated to the new format without any visible change. (4) Moving or resizing an object updates the arrows attached to it."

## Clarifications

### Session 2026-12-15

- Q: When an object an arrow is attached to is moved, what do the arrow's bend points do? → A: They stay where they were drawn; only the attached ends follow the object.
- Q: If a board saved by this version is opened in an older Dayplait, what should happen to its arrows? → A: The new version keeps the old fields up to date as well, so an older app still draws every arrow and loses nothing; only bends and free ends it cannot show are simplified there, and never deleted.
- Q: What is the most bend points one arrow may have? → A: 50; extra bends in loaded data are dropped from the end of the list and the arrow is kept.

## Overview

This is a foundation. It changes how a board remembers its arrows, so later features can build on it: arrow ends that sit free or inside an object, arrows with several bends, and auto-arrange. On its own, a person sees no change: every existing board looks and behaves the same, and arrows still follow the objects they are attached to.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Existing boards look the same (Priority: P1)

A person opens a board they drew before this change. Every arrow is where it was, with the same ends, curve, arrowheads and text. Nothing is lost when they save, close and reopen it, or restore a backup made before the change.

**Why this priority**: Boards are the person's own work. The constitution says user data is never lost, so this comes first.

**Independent Test**: Load boards saved in the old format (arrows attached to an edge, attached to a fixed spot, free, curved, and the oldest connector links), open them, and compare what is drawn with a drawing made before the change: it is identical.

**Acceptance Scenarios**:

1. **Given** a board saved before this change with arrows attached to objects, **When** it is opened, **Then** each arrow is drawn exactly where it was.
2. **Given** an old board, **When** it is opened, saved and opened again, **Then** nothing differs, and a second open changes nothing further.
3. **Given** a backup or an export made before the change, **When** it is restored or imported, **Then** its arrows are converted the same way and look the same.
4. **Given** a board that holds a damaged arrow (an end that names an object that no longer exists), **When** it is opened, **Then** the arrow stays where it is drawn, as a free arrow, and nothing is reported as an error.

---

### User Story 2 - Arrows follow their objects (Priority: P1)

A person moves or resizes an object. Every arrow attached to it follows: an end on the edge stays on the edge, an end at a spot inside stays at the same relative spot, and bends stay where they were drawn (only the attached ends follow the object).

**Why this priority**: This is today's behaviour and must survive the new storage; without it, the foundation breaks boards the moment something is dragged.

**Independent Test**: Attach arrows of each kind to a shape, move it, resize it, rotate it and delete it, and check each arrow end afterwards.

**Acceptance Scenarios**:

1. **Given** an arrow end attached to the edge of a shape, **When** the shape is moved, **Then** the end stays on the edge, on the same side of the shape.
2. **Given** an arrow end attached at a relative spot inside a shape, **When** the shape is resized, **Then** the end is at the same relative spot in the new size.
3. **Given** an arrow end that is free, **When** a nearby shape is moved, **Then** the end does not move.
4. **Given** an arrow end attached to a shape, **When** the shape is deleted, **Then** the end becomes free and stays where it was.
5. **Given** an arrow with bends and a shape it is attached to, **When** both are moved together, **Then** the arrow keeps its shape and its bends move with it, because the arrow moves as a whole.
6. **Given** an arrow moved by itself, **When** it is dropped, **Then** its attached ends let go, as they do today.
7. **Given** a copied or pasted selection, **When** an arrow was copied without the object it is attached to, **Then** that end is free in the copy; when both were copied, the copy is attached to the copied object.

---

### User Story 3 - An arrow can keep a free end, an inside spot and bends (Priority: P2)

The stored arrow can say, for each end, "attached to this object at its edge", "attached to this object at this relative spot inside it", or "free, at this position on the board", and can hold an ordered list of bend points between its ends. Features built later (drawing free ends, adding bends, auto-arrange) can then save and reload them. This feature adds no new way to draw them; it makes sure they can be stored, saved, loaded, copied, exported and restored.

**Why this priority**: It is the point of the foundation, but it has no visible effect until later features use it.

**Independent Test**: Create arrows in the stored form for each kind of end, with zero, one and several bends, save and reload, export and import, copy and paste, and undo; each comes back the same.

**Acceptance Scenarios**:

1. **Given** an arrow with an end attached at the edge, one attached inside, and a free end, **When** the board is saved and reloaded, **Then** each end is the same kind and at the same place.
2. **Given** an arrow with three bend points in order, **When** the board is saved, reloaded, exported and imported, **Then** the bends are in the same order and the same places.
3. **Given** an arrow with bends, **When** an object it is attached to is moved on its own, **Then** the attached ends follow and the bends stay exactly where they were, in the same order.
4. **Given** the data of a board written by an assistant or an import with arrows in the new form, **When** it is loaded, **Then** invalid values (an unknown kind, a spot outside the allowed range, a missing object, a bend that is not a point) are repaired or dropped, and the board still opens.

---

### Edge Cases

- An arrow whose two ends are attached to the same object, or to an object that is inside the other.
- An arrow attached to an object that is rotated, or a group, a frame, a code box, an image or a note card.
- An object resized to nothing or very small, or moved far off the board.
- An arrow end attached to an object that is then archived, trashed or deleted with its board (the end becomes free; restoring brings the board back whole).
- Old connector links between two objects, that are only turned into ordinary arrows when clicked: they must still draw the same and still follow their objects.
- A board with thousands of arrows: opening and dragging stay smooth.
- A board opened in an older version of the app after being saved by the new one: it must still show every arrow (FR-013).
- Undo and redo of a move that updates attached arrows.
- Two apps writing the same board (an assistant and the person): the same repair rules apply to both.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Each end of an arrow MUST record what it is attached to: an object, or nothing.
- **FR-002**: An end attached to an object MUST record where on it: a point on its edge, a relative spot inside it (kept as a share of the object's width and height), or, for an end attached to nothing, a free position (a position not tied to any object; the contract states the frame it is measured in).
- **FR-003**: An arrow MUST hold an ordered list of at most 50 bend points, possibly empty; any beyond 50 in loaded data are dropped from the end of the list. Order MUST be kept through save, load, export, import, copy, paste and undo.
- **FR-004**: Every board, backup, export and import saved before this change MUST open and look the same after it: ends, curves, arrowheads, text, colours and layer order unchanged. The conversion MUST be safe to run more than once (a second run changes nothing).
- **FR-005**: Moving, resizing or rotating an object MUST update every arrow end attached to it: an edge end stays on the edge, an inside end keeps its relative spot, a free end does not move. Bend points MUST NOT move when only the attached object moves; they move only with the arrow as a whole.
- **FR-006**: Deleting, archiving or trashing an object MUST leave the arrows attached to it in place, with the affected ends free where they were; restoring the object MUST NOT silently re-attach them.
- **FR-007**: Moving an arrow on its own MUST release its attached ends, and moving it together with the objects it is attached to MUST keep them attached, as today.
- **FR-008**: Copying, pasting, duplicating and importing MUST keep an end attached only when the object it is attached to came with it; otherwise the end is free.
- **FR-009**: Data that does not follow the rules (an object that does not exist, an attachment to itself, a spot outside the object, a bend that is not a point, more than 50 bends) MUST be repaired or dropped when a board is loaded, without losing the arrow and without an error screen.
- **FR-010**: The change MUST NOT lose or alter anything else on a board, and the data MUST still be readable by the assistant tools (they MUST keep seeing arrows and may write arrows in either form).
- **FR-011**: The stored form MUST be documented for people who write boards by hand or from an assistant, with examples of each end kind and of bends, and the usage guide and agent notes updated.
- **FR-012**: No visible control, shortcut or screen changes in this feature.
- **FR-013**: Every board saved by this version MUST still carry what an older version needs to draw each arrow (its ends and its curve), kept in step with the new form, so opening and saving in an older version loses no arrow. Anything an older version cannot show (extra bends, free positions) MUST be kept in the board data and MUST survive an older version saving the board, where the older version keeps unknown fields.

### Key Entities

- **Arrow**: a line with a start and an end, optional arrowheads, text, style, and now an ordered list of bend points between its ends.
- **Arrow end**: what the end is attached to (an object or nothing) and where: an edge point, a relative spot inside the object, or a free position not tied to any object.
- **Bend point**: a point on the board that the arrow passes through, in order from start to end.
- **Object**: any shape, text, note card, image or code box an arrow can attach to.
- **Old connector link**: an earlier kind of connection between two objects, converted when clicked, which must keep drawing and following.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Every sample board saved before this change (at least one of each arrow kind: edge, fixed spot, free, curved, old connector) is drawn identically after opening: no arrow end or curve differs by more than half a pixel at the board's normal zoom.
- **SC-002**: Open, save and open again changes nothing the second time: the saved board is identical byte for byte after the second save.
- **SC-003**: In a test of at least 20 move, resize, rotate, delete, copy and undo cases, every arrow end ends where the rules in User Story 2 say, with no case failing.
- **SC-004**: Arrows with free ends, inside spots and one to 50 bends survive save, reload, export, import and restore from a backup with no change in any of them.
- **SC-005**: A board with 2,000 arrows opens and a drag of an attached object updates its arrows without a visible delay (no longer than before the change).
- **SC-006**: Nobody loses an arrow: for every board in the test set, the number of arrows before and after opening is the same.
- **SC-007**: A board written by this version, opened and saved by the previous release, still has every arrow, with its ends in the same places.

## Assumptions

- This is a foundation feature: it adds no way to draw free ends, inside spots or bends, and it adds no auto-arrange. Those come in later features that rely on this storage.
- The board already remembers what an arrow end is attached to (an object, floating on its edge or fixed at a share of its box), a curve bend, and older connector links; this feature extends that to also hold free positions and an ordered list of bends, and converts what exists.
- Arrows already follow their objects when those are moved or resized; this feature must keep that and extend it to the new ends.
- "Without any visible change" is checked by comparing drawn arrow positions with a drawing made before the change, with a half-pixel allowance.
- A board saved by the new version and opened by an older version still shows every arrow, with only the extra bends and free positions simplified there (FR-013); the release notes say which older versions were tried and which were not.
- Backups, exports and the assistant tools read the same board data, so the same conversion applies to all of them.
- Positions follow the existing limits for a board (size, number of items).

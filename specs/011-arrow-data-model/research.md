# Research: Arrow Data Model

## R1. What the app stores today
- **Finding** (`canvas-editor.js` header and `settle`, `bindingAt`, `cleanEl`): a line or arrow has `pts` (points relative to the element's `x`, `y`; the first and last are the two tips, any in between are already bends), `b0` and `b1` (what each tip holds: `{id}` floats on the outline facing the other end, `{id,u,v}` stays at a share of the object's box), `cp` and `bow` (one curve, kept as its shape when ends move) and the older `board.links` connectors. Moving or resizing objects already updates held tips in `settle()`.
- **Consequence**: most of what the request asks for already exists in another shape. What is missing is a stored free position that is a deliberate kind of end, a named list of bends, a fixed point on the edge (today an edge end is always recomputed facing the other end), and a record that all three can be saved together. The work is to add that record and convert, not to rewrite how arrows draw.

## R2. Two forms, one truth
- **Decision**: the new fields (`ends`, `bends`) are the record; the old fields (`pts`, `b0`, `b1`, `cp`, `bow`) are a view of it that is always written too. Drawing, hit testing, editing and exporting keep reading the old fields in this feature, so nothing visible changes (FR-012) and older versions keep drawing (FR-013).
- **Rationale**: about 100 places read `pts` and `b0`/`b1`. Switching them all at once is the risky part and gives no visible gain; later features can move readers over one by one.
- **Alternatives**: replace the old fields (rejected: breaks older versions and every reader); store only new fields and derive the old ones on every read (rejected: slows drawing and still touches all readers).

## R3. Which form wins when they disagree
- **Problem**: current editing code (drawing, dragging a tip, `loosen`, `rebind`) changes the old fields, and an older app does too. New fields written by a later feature or an assistant change the other side. After either, the two disagree.
- **Decision**: each arrow carries `lf`, a fingerprint of its old fields at the last sync. On load and in `settle()`: if the old fields no longer match `lf`, they were edited, so they win and `ends` and `bends` are rebuilt from them; otherwise, if the new fields give different old fields, the new ones were edited, so the old fields are rebuilt from them; otherwise nothing changes. Then `lf` is updated.
- **Rationale**: deterministic, no clock or version number needed, and it makes conversion of old boards and repair of older-app edits the same code path.
- **Alternatives**: a revision counter per arrow (rejected: older apps would not bump it); last-writer timestamps (rejected: clocks differ between computers).

## R4. Where bend and free positions are measured from
- **Decision**: in the same frame as `pts`: relative to the arrow's own `x`, `y`. "Absolute free position" in the spec means free of any object, not a different origin.
- **Rationale**: moving or copying an arrow then needs no rewriting of bends and free ends, which removes a whole class of bugs (FR-007, FR-008).

## R5. Edge points that stay facing, and edge points that stay put
- **Decision**: an end of kind `edge` is a point on the outline, stored as `u`, `v` (shares of the object's box before rotation; this stays on the outline of a rectangle, ellipse or diamond when it is resized). It carries `face: true` when it must keep turning towards the next point (today's `{id}`); an end without it stays where it is. Conversion sets `face: true` for every old `{id}`, so behaviour is unchanged and a later auto-arrange can store fixed points.
- **Alternative**: store only a side name (top, right, bottom, left): rejected, it cannot hold the point an ellipse or a diamond tip actually sits at.

## R6. Old connector links (`board.links`)
- **Decision**: leave them as they are and keep converting one only when it is clicked (today's behaviour); the new fields apply to ordinary arrows. They are covered by the "looks the same" test.
- **Rationale**: converting them in bulk would add arrows to boards without the person asking.

## R7. Deleting, archiving and trashing objects
- **Finding**: `settle()` already releases an end whose object is gone and leaves the tip where it was. Boards are archived or trashed as a whole with their arrows, so an arrow and its object go together; no object is archived on its own.
- **Decision**: keep that rule for the new kinds (FR-006), and never re-attach on restore.

## R8. Copy, paste, duplicate and import
- **Finding**: `rebind()` points copied arrows at the copies and lets go of the rest; Excalidraw import builds arrows from points.
- **Decision**: both change the old fields, which R3 picks up; `rebind` also fixes `ends` directly so the result does not depend on the fingerprint. The test set includes each path.

## R9. Do older versions keep unknown fields
- **Finding**: `cleanEl` keeps or deletes named fields and does not remove ones it does not know; to be proven by a test that runs the previous release's `canvas-editor.js` over a board written by the new code and compares the arrows (SC-007).
- **Decision**: if a test shows the older code strips them, store `ends` and `bends` also inside an existing kept field is NOT done; instead the release notes say so, because the old fields alone already draw every arrow and bends are in `pts`.

## R10. Cost
- **Decision**: build the fingerprint only for arrows (not other elements) and only in `settle()` and on load. Measure on a 2,000-arrow board (SC-005); if it costs, sync only arrows that changed.

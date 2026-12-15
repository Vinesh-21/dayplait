# Data Model: Arrow Data Model

An arrow is a board element of type `arrow` (or `line`). New optional fields are in **bold**; the others exist today and are kept.

## Arrow element

| Field | Meaning | Rule |
|-------|---------|------|
| `pts` | the drawn points, relative to `x`, `y`; first and last are the two tips | at least two points; kept in step with `ends` and `bends` |
| `b0`, `b1` | old form of what each tip holds | kept in step; written as `{id}` or `{id,u,v}` for older versions |
| `cp`, `bow` | the curve | unchanged |
| **`ends`** | `[start, end]`, two end records | repaired on load; see below |
| **`bends`** | ordered list of bend points | at most 50; each `[x, y]`, finite numbers, relative to `x`, `y`; order is kept |
| **`lf`** | fingerprint of `pts`, `b0`, `b1`, `cp`, `bow` at the last sync | text; decides which form wins (research R3) |

## End record (`ends[0]`, `ends[1]`)

| Field | Meaning | Rule |
|-------|---------|------|
| `to` | id of the object it is attached to, or `null` | must name an object on the same board that can hold arrows and is not the arrow itself; otherwise the end becomes free where it is drawn |
| `kind` | `edge`, `spot` or `free` | `edge` and `spot` need `to`; anything else becomes `free` |
| `u`, `v` | for `edge` and `spot`: the place as a share of the object's box (before rotation) | numbers from 0 to 1 (clamped); an `edge` end is on the outline |
| `face` | for `edge`: keep turning towards the next point | true or absent |
| `x`, `y` | for `free`: the position, relative to the arrow's `x`, `y` | finite numbers |

## Conversion from the old form

| Old tip | New end |
|---------|---------|
| `b` is `{id}` (floats) | `{to:id, kind:'edge', u, v, face:true}` where `u`, `v` is where the tip is drawn now |
| `b` is `{id,u,v}` | `{to:id, kind:'spot', u, v}` |
| no `b` | `{to:null, kind:'free', x, y}` from the tip's point |
| middle points of `pts` | `bends`, in order (first 50) |

Running the conversion again changes nothing (FR-004). Fields not named here are left alone.

## Relationships and rules

- An end refers to an object by id on the same board; ids are unique on a board and are repaired as today (`cleanBoard`).
- Deleting the object turns the end into a free end at the tip's position; no end is re-attached later (FR-006).
- Moving an arrow alone releases its attached ends (`loosen`); moving it with its objects keeps them (FR-007).
- Moving or resizing an object updates only the ends attached to it; bends and free ends do not move (FR-005, clarification).
- A copied arrow keeps an end attached only if the object was copied with it (FR-008).

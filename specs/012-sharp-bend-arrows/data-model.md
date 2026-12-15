# Data Model: Sharp-Bend Arrows

No stored field is added by this feature. It uses the fields spec 011 introduced (`specs/011-arrow-data-model/data-model.md`): `ends`, `bends` (at most 50, `[x, y]` relative to the arrow's `x`, `y`) and `lf`, kept in step with `pts`, `b0`, `b1` by `syncArrow`. Every editing operation below changes `bends`, then calls `syncArrow` so `pts`, `w`, `h` and `lf` follow.

## Arrow path (existing, now editable as bends)

A line or arrow element (`type` `line` or `arrow`) already holds:

| Field | Meaning |
|---|---|
| `x`, `y` | Where the path starts on the board. `pts[0]` is `[0, 0]`. |
| `pts` | List of `[dx, dy]` relative to `x`, `y`. Length 2 or more. First = start, last = end, **everything between = bend points, in order**. |
| `w`, `h` | Size of the path's box, recalculated when the points change (as `settle` does). |
| `b0`, `b1` | Optional ties of the start and end to another object (`{id}` floating or `{id,u,v}` pinned). A free end has none. |
| `cp`, `bow` | One smooth curve and how far it is pushed. Offered for editing only with exactly two points. |
| `smooth` | Rounded drawing for many points (set by imports). **Cleared when a bend is added.** |

## Bend point (derived)

`bend i` is `bends[i - 1]`, which equals `pts[i]` for `1 <= i <= pts.length - 2`. It has a position only. It has no id; it is identified by its place in the list, which is stable for as long as the person edits, and a chosen bend is held in memory as `{ el id, index }` on the editor, never saved.

## Rules

1. `pts.length >= 2` always. Removing the last bend leaves two points.
2. Editing limit: at most 50 bends (`pts.length <= 52`) when adding. Stored paths longer than that are kept as they are.
3. On load, 011's repair keeps at most 50 bends (extras dropped from the end) and only pairs of finite numbers. This feature adds no ceiling of its own.
4. Adding a bend clears `cp`, `bow` and `smooth` on that element, so the path is drawn sharp. Files are not rewritten on load: an older file that already holds `cp` or `smooth` with several points looks exactly as it did.
5. Ends tied to objects (`b0`, `b1`) are recomputed by `settle` toward their neighbouring point (`pts[1]` or `pts[last-1]`); bends are never moved by `settle`.
6. Moving the start end shifts `x`, `y` and every other point by the opposite amount, so bends stay put on the board (existing `ep` behaviour).

## Operations (pure, in `WDCanvas._t`)

| Operation | Effect |
|---|---|
| `bendInsert(e, x, y)` | Finds the nearest piece to the board point, inserts `[x - e.x, y - e.y]` after it, clears `cp`, `bow`, `smooth`, recalculates `w`, `h`; returns the new index, or -1 at the limit. |
| `bendNear(e, x, y, tol)` | Index of the nearest inner point within `tol`, else -1. |
| `bendRemove(e, i)` | Removes `pts[i]` (inner only); recalculates `w`, `h`. |
| `bendMove(e, i, x, y)` | Sets `pts[i]` and recalculates `w`, `h`. |
| `bendSnap(e, i, x, y, tol)` | The point to pass to `bendMove` while Shift is held: aligned to a neighbour as in research R7, or the given point if none is within `tol`. |
| `lineHit(e, x, y, tol)` | `{ seg, x, y }` of the nearest point on the path, for the add hint and the click. |

## Compatibility

- Older copies of the app draw and edit the same `pts`, so an arrow with bends looks the same there; they have no bend handles and show only the two end handles and no curve handle (`cp` is absent), so they cannot reshape it except by dragging an end.
- Backups, JSON export and Excalidraw export carry `pts` as before.

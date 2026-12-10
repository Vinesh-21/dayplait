# Data Model: Action Priority Matrix

## Task (existing) with two new optional fields

| Field | Type | Values | Default | Notes |
|---|---|---|---|---|
| `effort` | string | `low`, `high` | absent (not set) | how much work; the hint says High is more than about half a day |
| `impact` | string | `low`, `high` | absent (not set) | how much it matters; the hint says High clearly moves something that matters this week |

Nothing else on a task changes. A task with one field present is "half rated": it has no group, appears in the Unrated tray, and its single value is kept and shown.

## Priority group (derived, never stored)

| Group id | Label | Effort | Impact | Matrix place | Order in the Today picker |
|---|---|---|---|---|---|
| `quick` | Quick Wins | low | high | top left | 1 |
| `major` | Major Projects | high | high | top right | 2 |
| `fill` | Fill Ins | low | low | bottom left | 3 |
| `thankless` | Thankless Tasks | high | low | bottom right | 4 |
| none | Unrated | either missing | | tray | 5 |

`priorityGroup(task)` returns the id or `''`. The agent filter names are `quick-wins`, `major-projects`, `fill-ins`, `thankless-tasks`, `unrated`.

## Operations (all in `store.js`, on `window.WD`)

- `PRIORITY`: the table above, in order.
- `priorityGroup(task)`: derive the group.
- `setRatings(task, effort, impact)`: set or clear each field (`''`, `undefined` or `null` clears); values are normalised by the same rule as migration. Returns whether anything changed, so a drop on the same box is not an edit.
- `groupCounts(tasks)`: counts per group and for the tray.
- `doneInWeek(d, weekStartKey)`: tasks Done now whose newest `Done` log lies in that local week, by group (R4).

## Preferences (this computer only)

- `wd-tasks-view`: `board` | `list` | `matrix`.
- `wd-tasks-matrix-done`: `1` to include finished tasks in the Matrix.

## Validation and migration

On open, for each task: `effort` and `impact` are kept only if they normalise to `low` or `high`; otherwise the key is deleted. Idempotent. No other task field is read or changed. Backups restore through the same path.

## State and transitions

Ratings are independent of status, dates, plan items and Board position. Marking a task Done keeps its ratings. Deleting a task removes them with it; undoing a delete (where offered) restores the task as it was.

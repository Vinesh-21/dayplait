# Data Model: Today, Tasks, Doubts and Review Redesign

Every addition is optional. `migrate()` supplies the default, so older files open unchanged and no field is ever removed.

## Task
| Field | Type | Default | Notes |
|---|---|---|---|
| `subs` (new) | `[{ id, text, done }]` | `[]` | `id` unique inside the task; `text` a string; `done` a boolean. Progress is computed, not stored. |
| `dateMode`, `date`, `start`, `end` (existing) | | | These are the due date. No new date field. |

## Task log entry (`task.logs[]`)
| Field | Type | Notes |
|---|---|---|
| `tag` (existing, optional) | string | One of: Started, Blocked, Unblocked, Done, Reopened, Moved out of today, Progress. Unknown or missing tags are kept and shown with no tag colour. |

## Plan item
No stored change. `carried` and `carriedOn` stay as they are. The start day shown on a carried item is derived (`carriedFrom`).

## Doubt
| Field | Type | Default | Notes |
|---|---|---|---|
| `nudgedAt` (new) | ISO string or absent | absent (an invalid value is treated as absent) | Set by Mark as nudged. Staleness counts from `nudgedAt || askedAt`. `askedAt` is never overwritten. |
| `answeredAt` (new) | ISO string or absent | absent (an invalid value is treated as absent) | Set when the status becomes answered. |
| `keptNote` (new) | note id or `''` | `''` | The note made from the answer. If the note is later deleted, the id is left and shown as "note removed". |
| `keptLog` (new) | task id or `''` | `''` | The task whose log received the answer. |
| `askedTo` (existing) | `[string]` | | Already a list; each person once (`people()`). |

## Rules
- Moving a task out of Done writes a Reopened entry.
- A subtask list may be empty; ticking all of them does not change the task status.
- Deleting a task removes its subtasks with it; the existing delete confirmation names them.
- Restore and import run `migrate()`, so a file with or without these fields is accepted.

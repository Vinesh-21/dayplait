# Contract: change log, apply and undo

Field definitions: [data-model.md](../data-model.md), "ChangeLog".

```json
{ "changeLog": [
  { "id": "c…", "at": "2026-11-28T09:30:00Z", "by": "assistant", "model": "My local model",
    "undone": null,
    "items": [
      { "entity": "log", "id": "l…", "parent": "TASK-101", "op": "create",
        "fields": ["text", "at", "tag"], "before": null, "after": { "text": "…" } },
      { "entity": "task", "id": "TASK-101", "op": "update", "parent": null,
        "fields": ["status"], "before": { "status": "in-progress" }, "after": { "status": "blocked" } } ] },
  { "id": "c…", "at": "…", "by": "user", "model": null, "undone": null,
    "items": [ { "entity": "task", "id": "TASK-101", "parent": null, "op": "update", "fields": ["title"] } ] }
] }
```

## Apply follows the app's own rules
Each effect, including side effects, is an item in the record.

| Change | Effect, as in the app today |
|---|---|
| status → `blocked` | progress log entry with the reason, tag "Blocked"; then as any status but `done` |
| status → `done` | status; today's and later plan items of the task ticked |
| status → any but `done` | status; today's and later plan items of the task unticked |
| `plan_done` true | item ticked; its task becomes `done` (other plan items are left) |
| `plan_done` false | item unticked; a `done` task becomes `in-progress` |
| `plan_move_out` | log entry with the reason, tag "Moved out of today"; today's items of the task removed |
| `plan_add` | item with the task's title, today, not done |
| `add_unplanned` | item with no task, today, `unplanned`, reason |
| `create_task` | next number from `taskSeq`, which only grows; status; empty log |
| `add_doubt`, `answer_doubt`, `reopen_doubt` | as the Doubts page does |
| `create_note` | new note with created and updated times |
| `append_note`, `addNote` | text added after a blank line; nothing earlier is altered |

Order: the order of the changes; a `new-N` task is created before anything refers to it. If any
change cannot be applied, none is.

The same rules are listed as cases in `tests/fixtures/assistant/rules.json` and run against both
`store.js` and the Rust code.

## Reading a log
The log may have been edited by hand, damaged or made to mislead (FR-067, constitution III). It is
checked when data is loaded or restored (`store.js`) and again before an undo (Rust).

| Part | Kept for use only if |
|---|---|
| record | `id` is 1–40 letters, digits or `-`; `at` is a time; `by` is `user` or `assistant`; `items` is a list of at most 200; `model` is null or text of at most 60 characters |
| item | `entity` and `op` are listed ones; `id` and `parent` have the form of that entry's identifier |
| fields, before, after | only the fields below for that entity; each value passes the same type, length, date and status rules as the entry itself |

Fields: task `title, status, link, desc, dateMode, date, start, end, createdAt`; log `text, at, tag`;
doubt `text, task, askedTo, learning, status, answer, askedAt`; note `title, tags, task, body, pinned,
createdAt, updatedAt`; plan `title, task, done, date, unplanned, reason, carried, carriedOn`.

A failing record or item is never applied or drawn as markup; the history shows it as "cannot be
undone". Undo changes only the entry the item names, and only its listed fields. The same hostile
cases are in `tests/fixtures/assistant/rules.json` and run by both sides.

## User changes (`store.js`)
Only when `changeLog` exists. On each save, tracked entries are compared with the last saved state
and one `user` record lists what was created, changed (field names) or removed. A further change to
the same entry within 10 minutes joins the same record. Changes made by loading, migrating,
carrying work over to a new day, restoring a backup or adopting an outside version are not recorded.
Removing an entry clears the stored `before` and `after` of its earlier items. "Delete all data"
starts without a log; restoring a backup replaces the log with the backup's, or none (FR-032).

## Undo
Items are taken in reverse order. For each:

| `op` | Put back when | Otherwise reported |
|---|---|---|
| `update` | the field still equals `after` (per field) | "changed since" |
| `create` | every field equals `after`, and nothing outside this record refers to the entry | "changed since" or "now in use" |
| `remove` | no entry with that identifier, and for a plan item no other for that task and day | "already replaced" or "deleted since" |

- A plan item that has been carried to a later day: the mark `carriedOn` does not count as a change,
  and its untouched carried copies are removed with it.
- `taskSeq` is never lowered; the note-editor mark is never removed.
- A preview lists what will be put back, removed and skipped. The user confirms (FR-030); then it is
  applied like any change (one conditional write) and `undone` is set. A record can be undone once.
- Listing for FR-032: assistant records, newest first, with time, model and plain descriptions.

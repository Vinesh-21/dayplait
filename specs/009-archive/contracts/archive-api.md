# Contract: archive helpers in the store

Available on `WD`.

- `WD.archive(d, kind, id, by?)` → `{ ok, count, group }`. Moves the item (and what travels with it) into `d.archive`. `ok` is false if the item is not there.
- `WD.archiveNow(kind, id, after?)` → boolean. What the pages call: archives, saves, redraws through `after`, and shows a message with Undo.
- `WD.unarchive(d, entryId)` → `'' | message | null`. Restores the entry and its whole group. The message says where something went when its place was gone. `null` if there is no such entry.
- `WD.archivedItems(d, query?)` → `[{ kind, label, items: [{ id, kind, title, archivedAt, archivedBy, group }] }]`, grouped by type (empty groups left out), newest first, filtered by a case-insensitive match on title and text.
- `WD.purgeArchived(d, entryId)` → the removed entry, or `null`. The page asks first and uses the entry for Undo.
- `WD.archivedTask(d, taskId)` and `WD.taskRef(d, taskId)` → the archived task entry, and the task id written with "(archived)" after it when that task is archived.

Kinds: `task`, `plan`, `doubt`, `note`, `board`, `noteCollection`, `boardCollection`, and `reminder` (reserved: listed and kept, never created in this release).

Group rules: a note takes the pages inside it; a collection takes the notes or boards in it. Entries archived together share a `group`; restoring one restores the group, collection first.

Errors: an unknown kind throws; archiving an item that is not there does nothing.

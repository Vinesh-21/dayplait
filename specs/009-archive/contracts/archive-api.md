# Contract: archive helpers in the store

Available on `WD` (and mirrored by agent abilities).

- `WD.archive(d, kind, id, by?)` → `{ ok, count }`. Archives the item and what travels with it.
- `WD.unarchive(d, kind, id)` → `'' | message`. Restores; the message says where an item went when its place was gone. `null` if not archived.
- `WD.isArchived(item)` → boolean.
- `WD.active(list)` → the list without archived items. Used by every page.
- `WD.archivedItems(d, query?)` → `[{ kind, label, items: [{ id, title, archivedAt, archivedBy }] }]`, grouped by type, filtered by case-insensitive text over title and body.
- `WD.purgeArchived(d, kind, id)` → moves to trash then removes; the caller asks for confirmation first.

Kinds: `task`, `plan`, `doubt`, `note`, `board`, `noteCollection`, `boardCollection`, `reminder`.

Errors: unknown kind or id throws; archiving an already archived item is a no-op.

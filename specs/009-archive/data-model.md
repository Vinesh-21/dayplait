# Data Model: Archive

All fields are optional, so existing data opens unchanged.

## Archivable item (task, plan entry, doubt, note, board, collection, board collection, reminder)

| Field | Type | Meaning |
|-------|------|---------|
| `archivedAt` | ISO date string | Present only while archived. Absence means active. |
| `archivedBy` | `user` / `auto` / `agent` | Who archived it. Default `user`. |
| `archiveGroup` | string | Shared id for items archived together (collection with contents, note with sub pages). |

## Rules

- Active = no `archivedAt`. Every list shown to the person, every count, Today's plan, search, export and agent read skips archived items.
- Archive(item): set the three fields; for a collection or a note with sub pages, set the same `archiveGroup` on the whole set.
- Restore(item): remove the three fields from it and from everything with the same `archiveGroup`. If `collection` or `parent` points at something missing or archived, clear it and return a message.
- Delete permanently(item): confirm, then move to the existing `trash` (kinds already supported: task, plan, doubt, board; notes and collections need adding) and remove from its list.
- Validation on load and import: `archivedAt` must parse as a date, otherwise the field is dropped; `archivedBy` outside the three values becomes `user`.
- Reminders: same fields, kind `reminder`, only when reminders exist.

## Groups shown on the Archive page

Tasks, Plan entries, Doubts, Notes, Boards, Collections (notes and boards), Reminders. Each group shows a count and is hidden when empty.

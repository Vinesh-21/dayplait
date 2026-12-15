# Data Model: Archive

The data object gets one new optional list, `archive`, so existing data opens unchanged (it becomes empty).

## Archive entry (`d.archive[]`)

One entry per archived item (task, plan entry, doubt, note, board, reminder reserved; collections later).

| Field | Type | Meaning |
|-------|------|---------|
| `id` | string | Entry id. |
| `kind` | task / plan / doubt / note / board / reminder | What the item is. |
| `item` | object | The whole item, exactly as it was. |
| `archivedAt` | ISO date string | When. Entries with an unreadable date are dropped on load. |
| `archivedBy` | `user` / `auto` / `agent` | Who archived it. Anything else becomes `user`. |
| `group` | string | Shared id for entries archived together (a note with its sub pages). Empty for a single item. |

(The field names `archivedAt`, `archivedBy`, `archiveGroup` in the earlier plan are now `archivedAt`, `archivedBy` and `group` on the entry.)

## Rules

- Active = still in its own list. Archived items are not in `tasks`, `notes` and so on, so every list, count, Today's plan and search skips them without change.
- Archive(item): move it into `d.archive`; a note takes its sub pages with it under one `group`.
- Restore(entry): put it, and everything with the same `group`, back in its list. If `collection` or `parent` points at something missing or archived, clear it and return a message.
- Delete permanently(item): confirm, then move to the existing `trash` (kinds already supported: task, plan, doubt, board; notes and collections need adding) and remove from its list.
- Validation on load and import: `archivedAt` must parse as a date, otherwise the field is dropped; `archivedBy` outside the three values becomes `user`.
- Reminders: same fields, kind `reminder`, only when reminders exist.

## Groups shown on the Archive page

Tasks, Plan entries, Doubts, Notes, Boards, Collections (notes and boards), Reminders. Each group shows a count and is hidden when empty.

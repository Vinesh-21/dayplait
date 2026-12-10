# Data Model: Agent Access

All additions are optional and filled with defaults by `migrate()`, so older data opens unchanged and an
older app that reads newer data keeps the fields it does not know (Principle I, Notes rule 2).

## In `dayplait-data.json`

| Where | Field | Type | Default | Meaning |
|---|---|---|---|---|
| root | `trash` | list of Recently deleted item | `[]` | Things an agent deleted, kept 30 days |
| board | `origin` | `'agent'` or `''` | `''` | Drawn by an agent (FR-039). The person can clear it by editing the board |
| collection | `Collection.id` (fixed value `agent-diagrams`) | string | created on first use | Named "Agent diagrams". Keeps its id when renamed, so it is never created twice |
| canvas element | `Canvas element.dk` | string, 1 to 60 characters from letters, digits, `-`, `_` and `.` | none | Stable name of a part in a diagram |

`dk` is preserved by `cleanEl` (it keeps unknown fields) and is checked to be a short plain string.

### Recently deleted item

```text
{ id, kind: 'task' | 'plan' | 'doubt' | 'board',
  item,          // the removed object as it was
  refs,          // for a task: what was unlinked, so a restore links it again
  deletedAt,     // ISO time
  by: 'agent' }
```

- `trash` retention: 30 days.
- Removed by `purge(d)` when `deletedAt` is more than 30 days old, run at load and once a day.
- `restore(d, id)` puts the item back and re-links `refs`. A task keeps its number (numbers are never
  reused, `taskSeq`). A board whose id is taken gets a new id. If a name is taken, the item comes back
  with " (restored)" added and the person is told.
- Notes and collections are never put here: agents cannot delete them.

## New files in the data folder

### `agent-access.json`

```text
{ v: 1,
  enabled: false,
  level: 'read' | 'write',                 // default 'read'
  pages: { today, tasks, doubts, notes, canvas, review },   // booleans, default all true
  keySalt, keyHash,                        // hex; empty until a key is made
  keyMadeAt }
```

The file is at most 16 KB. A missing file means access is off. A file that cannot be read means access is off and the Settings
section says why. Only the app writes it.

### `agent-activity.jsonl`

One JSON object per line: `{ at, ability, page, summary, ids, level, burst }`. Appended by the host
through `--io`. The host keeps the last 1,000 lines. Settings shows them newest first. It never contains
the key, or note and task text beyond a short title.

### `Restore point` (`Backups/agent-<YYYY-MM-DD-HHMMSS>.json`)

A restore point. Made before the first agent change when the last agent change in
`agent-activity.jsonl` is more than 30 minutes old (`burst` in the record tells which burst). Listed by the
existing Restore list in Settings. The last 30 are kept, apart from the 14 `daily-*` files.

## Not stored

The access key. Only its salted hash is stored. The host reads the key from its environment.

## Relationships and rules

- A part (`dk`) belongs to at most one group. A connection joins two parts in the same board.
- A board drawn by an agent lives in `agent-diagrams` until moved. `board.collection` is the only link.
- Page switches apply to every ability of that page and to searches and links that would reveal it.
- State change: `enabled` false to true needs a key. Making a new key replaces the hash; the old key
  stops working at once.

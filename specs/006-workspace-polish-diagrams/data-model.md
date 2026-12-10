# Data Model: Workspace Polish and Cleaner AI Diagrams

All changes are additive. Nothing is dropped, and every new field has a value written for existing data by `migrate()` (constitution I; Notes rule 2).

## Stored data (`dayplait-data.json`)

| Field | Where | Type | Meaning | Added by |
|---|---|---|---|---|
| `boardCollections` | top level | list of `{ id, name }` | Canvas collections. | R1 |
| `collSplit` | top level | number | `1` once the split has run. Absent means "not yet". | R1 |
| `urgentBackfill` | top level | number | `1` once the urgent backfill has run. After that, a deleted backfilled task is never created again. | R2 |
| `collections` | top level | list of `{ id, name }` | Now the Notes collections only. Already existed. | R1 |
| `unplanned` | task | boolean | The task was added as urgent work. Absent or false for planned tasks. | R2 |
| `reason` | task | string | The reason given for the urgent work (for example "Urgent", "Meeting"). Empty for planned tasks. | R2 |
| `gs` | canvas element | `'library'` or absent | The element belongs to a group made by placing a library item. | R6 |
| `icon` | diagram description (not stored on the board) | string | A library item chosen by an agent for a part. Becomes a library group on the board. | R12 |
| `role`, `section` | diagram description (not stored on the board) | string | Choose the palette entry for a part or a group. They set the element's `color` name. | R11 |

Unchanged but relied on: a note's and a board's `collection` field (an id, or `''` for Unsorted); canvas `g` (group id) and `gn` (group name); plan item `unplanned`, `reason` and `task`; the `Backups/` folder.

### Local settings (browser storage, not in the data file)

| Key | Value | Default |
|---|---|---|
| `wd-notes-side-w` | sidebar width in pixels | 288 |
| `wd-cv-zoom-sens` | zoom sensitivity multiplier, 0.25 to 3 | 1 |
| `wd-cv-tpl-open` | Templates section open | closed |
| `wd-tasks-older-open` | Older tasks section open | closed |

These are display preferences. Losing them changes nothing the person made.

## Entities

### Notes collection
`{ id, name }` in `collections`. Notes point at it with `note.collection`. Deleting it (always after a confirmation) sets `collection = ''` on its notes, so they appear in Unsorted. It never touches `boardCollections`.

### Canvas collection
`{ id, name }` in `boardCollections`. Boards point at it with `board.collection`. Deleting it (after a confirmation) sets `collection = ''` on its boards. It never touches `collections`. The agent's "Agent diagrams" collection (`id: 'agent-diagrams'`) lives here.

An id may exist in both lists. A reference is always resolved in the list for the kind of item holding it.

### Task (changed)
Adds `unplanned` and `reason`. A task with `unplanned: true` is linked to exactly one plan item that has the same flag, created on the day the urgent work was added. State changes (status, title, deletion) apply to the one task and show in both places.

### Library group (a use of an existing group)
Canvas elements that share one `g`, all carrying `gs: 'library'`, and `gn` set to the name of the library item (or the part's label, for an agent-drawn icon). Ungrouping removes `g`, `gn` and `gs`.

### Older tasks (computed, not stored)
`olderTasks(tasks, keep = 20)` returns the ids of: every task with status `done`, and every open task beyond the `keep` most recent by last activity. Nothing is written when a task enters or leaves the set.

### Diagram palette (code, not stored)
A fixed list of 8 canvas color names, with a role for each:

| Role | Used for | Color name |
|---|---|---|
| process | steps, services | `sky` |
| decision | decisions | `yellow` |
| start | start | `mint` |
| end | end | `peach` |
| store | data stores | `lavender` |
| external | outside systems | `gray` |
| actor | people, clients | `rose` |
| note | notes | `lime` |

All eight names already exist in the canvas theme (`FILL` in `canvas-editor.js`); a test fails if one is missing. Text and fill must meet 4.5:1 contrast in light and dark.

## Migration rules

Run inside `migrate(d)` in this order, before `carryOver`. Each step is safe to run again: steps 1 and 3 are gated by their markers.

1. **Collection split** (when `collSplit` is not `1`):
   1. Make `boardCollections` an empty list if absent.
   2. For each collection `c` in `collections`, find whether any note has `collection === c.id` and whether any board has `collection === c.id`.
   3. Boards only: remove `c` from `collections`, add `{ id, name }` to `boardCollections`.
   4. Both: keep `c` and add a copy to `boardCollections`.
   5. Notes only, or neither: leave it.
   6. Move `agent-diagrams` to `boardCollections` if it is in `collections`.
   7. Set `collSplit = 1`.
2. **Reference clean-up** (every run): a note's `collection` must be in `collections`, a board's in `boardCollections`; otherwise it becomes `''`. This replaces the single check that exists today.
3. **Urgent backfill** (once: only while `urgentBackfill` is not `1`, then it is set to `1`; it acts only on items with no task): for each plan item with `unplanned: true` and no `task`, create a task (title and reason from the item, `createdAt` from its date, status `done` if the item is done, else `todo`, `unplanned: true`), and set the item's `task`. An item that already has a task only sets `unplanned: true` on that task.
4. **Element clean-up** (in `cleanEl`): `gs` is kept only if it is `'library'`.

A backup copy `Backups/pre-collection-split-<stamp>.json` is written before the first save after step 1 changed anything.

## State changes worth testing

- A collection deleted on one page leaves the same-id collection on the other page, and the items in it, untouched.
- A board dragged into a collection (Canvas) cannot be given a collection that exists only in Notes, and the reverse.
- An urgent task marked done on the Tasks page marks its plan item done, and the reverse (existing `setTaskStatus` behaviour).
- Deleting an urgent task unlinks its plan item, which keeps its `unplanned` mark and shows as before on Today (existing behaviour for deleted tasks).
- A restored backup written before this change goes through steps 1 to 3 and ends in the same state as opening the live file.

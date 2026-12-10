# Contract: data migration

What a person's existing data must look like after the first open with this change. This is the contract the tests in `tests/collections-split.test.js` and `tests/data.test.js` check.

## Guarantees

1. No note, board, task, plan item, log entry or link is removed or changed in content.
2. Every note and every board is still reachable: its `collection` is either a collection on its own page or `''` (Unsorted).
3. Running the migration again changes nothing (idempotent).
4. A file that cannot be read is not written (unchanged behaviour).
5. A copy of the file as it was before the split is in `Backups/` before the first save after the split.
6. A backup made before this change, when restored, ends in the same state as opening the live file.

## Examples (before, after)

**Notes only**

```text
collections: [{id:c1,"Work"}]   notes: [n1{collection:c1}]   boards: []
→ collections: [c1]   boardCollections: []   collSplit: 1
```

**Boards only**

```text
collections: [{id:c2,"Designs"}]   notes: []   boards: [b1{collection:c2}]
→ collections: []   boardCollections: [c2]   collSplit: 1
```

**Both**

```text
collections: [{id:c3,"Project X"}]   notes: [n2{collection:c3}]   boards: [b2{collection:c3}]
→ collections: [c3]   boardCollections: [c3]   collSplit: 1
```

**Empty collection**: stays in `collections` (Notes).

**Agent diagrams** (`agent-diagrams`): moves to `boardCollections`.

**Urgent backfill**

```text
plan: [p1{unplanned:true, reason:"Urgent", title:"Fix login", task:"", date:D, done:false}]
→ tasks: + {id:"TASK-n", title:"Fix login", status:"todo", unplanned:true, reason:"Urgent", createdAt: D}
  plan:  p1.task = "TASK-n"
Run again → no new task (the backfill is gated by `urgentBackfill` and never runs twice).
A backfilled task that is deleted afterwards is not created again.
```

## Operations after the change

| Operation | Behaviour |
|---|---|
| `WD.collectionUse(kind, id)` | counts the notes (`kind: 'notes'`) or boards (`kind: 'boards'`) in that page's collection |
| `WD.deleteCollection(kind, id)` | removes the collection from that page's list and clears `collection` on that page's items only |
| `WD.addUnplanned(d, title, reason, day)` | adds the plan item **and** its task; returns the plan item (callers that used it keep working) |
| `WD.olderTasks(tasks, keep)` | ids of tasks for the older group; pure |
| `WD.agentCollection(d)` | finds or makes `agent-diagrams` in `boardCollections` |

An old caller passing only an id to `collectionUse` or `deleteCollection` is not supported; the two pages and the agent abilities are updated in the same change.

## Cases that must have a test

- All five rows of the table in the data model, plus a mixed file, plus a file with no collections.
- A board whose collection id is in neither list, and a note with a collection id that is in `boardCollections` only: both end at `''`.
- A copy of the same id in both lists, then one is deleted: the other and its items are untouched.
- Two urgent items with the same title on different days produce two tasks.
- A carried-over copy of an urgent item produces no extra task.
- A backfilled task that is deleted stays deleted after the next open.
- A restore of a pre-change backup (`restore` path in `store.js`) migrates as the live file does.
- `Backups/pre-collection-split-*.json` exists after the first save and not again after the second.

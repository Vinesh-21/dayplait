# Contract: Note Tree Rules

Implemented in `note-editor/tree.mjs`: pure functions, no DOM. Notes are plain objects as stored.

| Function | Result |
|---|---|
| `rows(body)` | ids of page rows in order, first occurrence of each, plus later duplicates flagged |
| `children(notes, id)` | child notes ordered by first row in the body of `id`; rowless children last |
| `moveNear(notes, id, targetId, zone)` | places a note before or after another (`zone` is `before` or `after`): a page of the target's parent, with its row beside the target's row, or a top-level note beside it in the stored order; refused (`refused`) inside its own pages |
| `moveToCollection(notes, id, collection)` | row removed from the parent, note top level, `collection` set for it and its pages |
| `roots(notes, collection)` | notes with no parent in that collection (or none) |
| `ancestors(notes, id)` | parent chain from the top down |
| `descendants(notes, id)` | all below `id` |
| `canMove(notes, id, target)` | true if `target` is empty or not `id` and not in `descendants(id)` |
| `move(notes, id, target)` | new notes: row removed from old parent's body, `parent` set, row appended to target's body; or unchanged with `{ refused: reason }` |
| `removeRow(notes, parentId, childId)` | new notes: row removed, child `parent` emptied |
| `deleteNote(notes, id)` | `{ notes, removed }`: note and descendants gone, row removed from its parent |
| `reconcile(notes)` | notes repaired by the migration rules 2 and 4; idempotent |
| `addPage(notes, parentId, make, row = true)` | `{ notes, id }` a new child; its row is added at the end of the parent's body unless `row` is false (the editor inserts the row at the cursor itself) |

## Rules every function keeps

1. Pure: inputs are not changed.
2. Bodies are edited only by adding or removing whole marker lines and the blank line each needs; no
   other text moves.
3. No move may create a loop, from any route, and a refusal says why in words ("A note cannot go inside
   its own sub pages").
4. Applying `reconcile` twice gives the same result as once.

## Tests (to write first)

cycle refusals at depth 1, 2 and 5; move to self; reorder rows changes `children` order; delete count;
deleting a row keeps the note; rowless child gains a row; duplicate rows count once; idempotence;
unchanged bodies for notes not involved.

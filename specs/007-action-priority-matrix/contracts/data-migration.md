# Contract: data migration

Checked by `tests/matrix.test.js` and `tests/data.test.js`.

## Guarantees
1. A file saved before this feature opens with every task, note, board, plan item, log and link unchanged. Every task is unrated.
2. Opening again, or saving and opening, changes nothing more.
3. A task's `effort` or `impact` is kept only when, trimmed and lower-cased, it is `low` or `high`; it is then stored as `low` or `high`. Any other value (a number, `medium`, `null`, an object, an empty string) is removed from that field only.
4. A backup made before this feature restores to the same state as opening the live file. A backup that carries the fields restores them.
5. An older copy of the app that opens a file with these fields ignores them and does not remove them when it saves.
6. No backup copy is written by this change: nothing valid is altered.

## Examples
```text
{ id:"TASK-101", status:"todo" }                         -> unchanged, unrated
{ effort:"High", impact:" low " }                        -> effort "high", impact "low"
{ effort:"medium", impact:3 }                            -> both removed, task kept
{ effort:"low" }                                         -> kept; no group; shown in the Unrated tray
```

## Cases that must have a test
- All the examples above; an array and an object as a value; a very long string.
- A task in a file with `effort: "low", impact: "high"` is in Quick Wins; swapping gives Thankless.
- `setRatings` returns false when nothing changes, true when something does; clearing removes the key.
- `doneInWeek`: finished this week and still Done is counted; finished then reopened is not; finished last week is not; Done with no `Done` log is not; a week boundary at local midnight.
- Rating then deleting then restoring a task from the Recently deleted list keeps its ratings.

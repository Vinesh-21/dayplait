# Research: Action Priority Matrix

## R1. Where the grouping rule lives
- **Decision**: one table and one function in `store.js` (`WD.PRIORITY`, `WD.priorityGroup(task)`), used by Tasks, Today, Review and the agent abilities.
- **Rationale**: the spec requires the same names and meaning everywhere (FR-003). `store.js` is already loaded by every page and by the agent host, so there is one copy.
- **Alternatives**: a copy in each page (drifts); storing the group on the task (a second copy of the same fact, which can disagree with the ratings).

## R2. Field names and values
- **Decision**: `task.effort` and `task.impact`, each the string `low` or `high`; the key is absent when unset.
- **Rationale**: matches the spec words, reads clearly in the JSON file and in agent answers, and "absent" means unset so old data needs no rewrite.
- **Alternatives**: numbers 0/1 (opaque in a file someone reads); a single `quadrant` field (hides which axis is missing, and cannot hold a half-rated task).

## R3. Cleaning on open
- **Decision**: in `migrate()`, a value is kept when it is a string that, trimmed and lower-cased, is `low` or `high` (stored as `low` or `high`); anything else is removed from that field. The task is otherwise untouched.
- **Rationale**: the spec says invalid values never reach storage but the task survives. Accepting `High` or ` LOW ` as the same word avoids losing a rating to letter case, which is not a different value.
- **No backup is written**: nothing valid is changed, and no earlier version of the app could have written these keys. A data-format version flag is not needed because absence is the old state.

## R4. Counting "finished this week" (clarified: B)
- **Finding**: tasks have no finish date, but `setTaskStatus` writes a log entry tagged `Done` with an ISO `at` time on each move to Done, and `Reopened` on leaving Done. Review's existing figures (`weekStats`) come from plan items, not from task logs, so this line is separate.
- **Decision**: `WD.doneInWeek(d, weekStartKey)` returns the tasks that are Done now and whose newest log tagged `Done` falls on a day inside that week (local day of `at`). A task that is Done but whose newest `Done` log is outside the week, or that has none, is not counted. Open tasks are counted by their group now.
- **Known gap**: a task that was created as already done by an older version, with no `Done` log, cannot be placed in a week and is not counted. Stated in the quickstart so it is not a surprise.
- **Rationale**: needs no new field (FR-012) and works for tasks finished before this feature when their log exists.

## R5. The Tasks view choice is not remembered today
- **Finding**: the spec (FR-005) says the chosen view is remembered "as the other views are", but `Task.dc.html` keeps `view` in component state starting at `board`; nothing is stored.
- **Decision**: remember the view in the local preference `wd-tasks-view` for all three views (Board, List, Matrix), restoring it on open, falling back to Board for any other value. Opening a task from elsewhere still switches to List as it does now.
- **Rationale**: it makes the spec true with one small change and no data change. The spec text is left as written; this note records the correction.

## R6. Matrix and the existing "Older tasks" grouping
- **Finding**: the Board and List hide older and finished tasks in an "Older tasks (N)" group.
- **Decision**: the Matrix lists only tasks that are not Done, and has its own "Show finished tasks" switch (`wd-tasks-matrix-done`). It does not use the Older group, so a long-open task is never tucked away. With the switch on, finished tasks are shown in their box, dimmed and struck through like on the Board.
- **Rationale**: the spec's rule is about open versus Done, and an old open Quick Win is exactly what the Matrix is for.

## R7. Drag and drop with a non-drag path
- **Decision**: use the same HTML5 drag the Board uses (`over` state, drop handler), and put two labelled `<select>` controls (Effort, Impact; options Not set, Low, High) on the card, the list row and the detail page. Dropping on a box calls `setRatings(task, effort, impact)`. Dropping on the tray clears both. A "Move to" select on a Matrix card (Quick Wins, Major Projects, Fill Ins, Thankless Tasks, Unrated) gives the one-step equivalent for keyboard and touch.
- **Rationale**: constitution notes rule 5 requires a non-drag alternative; the one-step "Move to" mirrors the drop exactly.

## R8. Today picker
- **Finding**: the picker (`pickable` in `Main.dc.html`) is a wrapped row of buttons, one per open task not yet planned.
- **Decision**: stable-sort `pickable` by group rank (Quick Wins, Major Projects, Fill Ins, Thankless Tasks, none), keeping the old order inside a group, and add the group name as a small text tag on each button that has one. With no rated task the list and its look are unchanged (FR-011).

## R9. Agent surface
- **Decision**: extend three existing abilities; add no new ability. `task_create` and `task_update` take `effort` and `impact` (`low`, `high`, or `none` to clear). `tasks_list` takes `group` (`quick-wins`, `major-projects`, `fill-ins`, `thankless-tasks`, `unrated`) and returns `effort`, `impact` and `group` for each task. A bad value is refused with the allowed values named, and nothing is changed. Writes follow the existing access levels (read-only is refused by the host).
- **Rationale**: no new ability keeps the coverage list and the agent reference small; the guide gets the example prompt and the Low/High hint from the clarification.
- **Overwrite rule**: an agent update replaces a rating the person set, as `task_update` replaces a title; the change is in the agent's change log like any other. (The spec marked this low impact.)

## R10. Colours and labels
- **Decision**: each group has a text label and a colour pair taken from the existing palette (blue, green, yellow and pink, as in the reference picture) with a test that the text has 4.5:1 contrast on its box in light and dark, as the diagram palette test does. The label is always printed, so colour alone is never the signal (FR-017).

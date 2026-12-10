# Contract: what people see and do

Checked by `tests/browser/tasks-matrix.spec.js` and the additions to the today and review workflow specs.

## Tasks page

- Tabs: **Board**, **List**, **Matrix** (in that order). The choice is kept on this computer; an unknown stored value opens Board.
- **Rating controls** (card, list row, task detail): two selects named "Effort" and "Impact" with options "Not set", "Low", "High". Next to them one line of text: "Effort High: more than about half a day. Impact High: clearly moves something that matters this week."
- **Group pill** on a rated task, text only plus colour: "Quick Wins", "Major Projects", "Fill Ins", "Thankless Tasks". A half-rated task shows its one rating as plain text ("Effort: Low") and no pill.

## Matrix view

```text
 Impact
  High │ Quick Wins (n)        │ Major Projects (n)  │
  Low  │ Fill Ins (n)       │ Thankless Tasks (n) │
       └ Low ──── Effort ──── High
 Unrated (n)   [Show finished tasks]
```

- Four labelled regions as in the table, each with a count and the tasks inside as cards (id, title, group pill, the two selects, a "Move to" select, Open). The Unrated tray lists open tasks with no group, including half-rated ones.
- Axis labels "Impact" (up) and "Effort" (right) are printed text.
- Drop on a region: sets both ratings; drop on the tray: clears both; drop on the region the task is already in: nothing changes and no save happens.
- **Move to** select on each card: Quick Wins, Major Projects, Fill Ins, Thankless Tasks, Unrated. It does exactly what the drop does. Focus stays on the card, and a polite live message says "TASK-n moved to Quick Wins".
- Done tasks are not listed unless **Show finished tasks** is on (kept on this computer).
- A region with no tasks shows "No tasks here. Drag one in or use Move to." The page with no tasks at all shows the same empty text as the other views.
- The sum of the five counts equals the number of listed tasks.
- Narrow window: regions stack in the order Quick Wins, Major Projects, Fill Ins, Thankless Tasks, Unrated; the page scrolls and nothing is cut off. A region with many tasks grows; nothing is hidden.

## Today page ("Add to today")

- Buttons ordered Quick Wins, Major Projects, Fill Ins, Thankless Tasks, unrated; within a group the earlier order is kept. A button for a rated task also shows the group name as text. With no rated task nothing differs from before.

## Review page

- One line under the week's figures, only when at least one task is rated: for example "This week: 3 Quick Wins done, 2 Thankless Tasks still open." It lists groups in the table order, leaves out any part whose count is zero, and uses the same week as the page. The counting rule is data-model.md and research R4.

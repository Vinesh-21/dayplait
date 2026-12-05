# UI Contract: Today, Tasks, Doubts and Review

Behaviour a person (and a test) can rely on. Names are the accessible names.

## Tasks
- Board card: button **Move to** opens a menu listing the columns; choosing one moves the card. A focused card also moves with Left and Right. Drag still works. No status dropdown on the card. The detail page keeps its status dropdown, the only one.
- Moving to Blocked opens a dialog asking for a reason; the confirm button stays disabled while the reason is empty; Escape cancels and changes nothing. The entry is tagged Blocked.
- Moving to Done with open subtasks opens a dialog: **Tick them** or **Leave them**; Escape cancels the move.
- Card chip text: "Overdue", "Due today", "Due tomorrow" or the date, from `taskDates`; shows no chip when there is no date.
- Card counts: linked notes, open doubts, boards; each hidden at zero.

## Today
- Each plan row: drag handle, **Move…** button (menu: Move up, Move down, Move to top, Move to bottom), Alt+Up and Alt+Down on the row. No always-visible Up and Down buttons.
- Taking a task-linked row out opens a reason dialog with the three suggested reasons; the confirm button stays disabled while the reason is empty; Escape cancels and keeps the row. Saving writes a Moved out of today entry.
- Standup summary is a collapsed card.

## Doubts
- Group by: Person, Task, Age. Filters: Learning, Stale.
- People entered as chips; a name already on the doubt is not added again.
- **Mark as nudged** sets `nudgedAt` and the age badge restarts.
- Answered: **Save as note** and **Add to task log**; each shows done once used. Answered doubts sit in a collapsed section.

## Review
- Totals Done, Carried over, Blocked; Interruptions chart including "Taken out of today" (the Moved out of today entries).
- Day stepper with Previous day and Next day; standup sections each switchable and each with **Copy**.
- **Export** menu: Export JSON, Export Markdown, Restore from backup. Restore opens "Replace all your data?", naming the counts, and keeps a copy first.

## All dialogs
Escape closes; focus stays inside and returns to the opener; same overlay as other dialogs.

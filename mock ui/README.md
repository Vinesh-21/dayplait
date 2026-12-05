# Mock UI: Notes, Today, Tasks, Doubts, Review (design reference)

Design reference for the redesigned Notes, Today, Tasks, Doubts and Review pages. It is not part of the app build and is not meant to run inside the app.

Files
- `Notes.dc.html`: the Notes page design (layout, styles and interaction logic).
- `Main.dc.html` (Today), `Task.dc.html` (Tasks), `Doubts.dc.html`, `Day.dc.html` (Review): the other redesigned pages.
- The Canvas, Assistant and Settings pages are not in this folder, so those links in the sidebar do not open anything here.
- `store.js`: the design's mock data store. It only supplies sample data for the mock; it is separate from the app's own `store.js`.

These files were made in the design canvas, which supplies a `support.js` runtime that is not included here. Open them in the design canvas to see them live, or read them as a spec.

What the design shows
- Icon rail for the main navigation (widens to show labels), plus a collapsible notes sidebar.
- Collections and an Unsorted group; drag a note onto a collection to move it. A Collection dropdown does the same without dragging.
- Sub pages as blocks inside a page, created with `/page`. They are stored in the note body as a line `::page[<noteId>]`. The sidebar tree follows the order of those rows.
- Drop zones in the sidebar: top edge = before, bottom edge = after, middle = sub page.
- Lite-Notion page: breadcrumb, pin icon, large title, property block (Tasks, Collection, Edited), block editor with a `/` menu, hover + and drag handle, per-block Markdown editing.
- Multiple linked tasks per note, with a picker and confirmation dialogs for link, unlink and delete.
- No tags in the UI (tag data stays stored).

Data fields the design adds to a note
- `collection` (string id), `parent` (note id), `tasks` (array of task ids; `task` stays as the first one), `pinned`, `exp` (sidebar expanded state).
- `collections`: `[{ id, name, open }]`.


## Today
- Plan rows are reordered by dragging the handle (Alt + arrow keys on the keyboard). No up/down buttons.
- Standup summary is a collapsed card.
- Taking a task out of today asks for a reason and writes it to the task's progress log (tag Removed). Due chips show when a task is overdue, due today or due soon.

## Tasks
- Board: drag between columns (or focus a card and use the left and right arrow keys). No status dropdown on cards. List view: the dropdown in the task detail is the only status control.
- Moving to Blocked asks for a reason. Moving to Done with open subtasks asks whether to tick them.
- Cards show a due chip, subtask progress and counts of linked notes, open doubts and boards.
- Task detail: Due date, Subtasks checklist, progress log as a timeline with tags (Started, Blocked, Unblocked, Done, Reopened, Removed, Progress).
- New task fields: `due` (YYYY-MM-DD) and `subs` (`[{ id, text, done }]`). New log field: `tag`.

## Doubts
- Group by Person, Task or Age; filters Learning and Stale (2+ days).
- Several people per doubt, entered as chips with suggestions from past names.
- Large age badge. Nudge composer with Copy message and Mark as nudged (`nudgedAt`, restarts the 2-day clock).
- After an answer: save it as a note or add it to the task log. Answered doubts are in a collapsed section.
- New doubt fields: `nudgedAt`, `answeredAt`, `keptNote`, `keptLog`.

## Review
- Top numbers: Done, Carried over, Blocked. Interruptions bar chart, including "Taken out of today".
- Day-by-day list with a stepper for a single day. Standup draft with toggleable sections and a copy button on each.
- One Export menu (JSON, Markdown, Restore).
- New plan field: `carriedFrom` (the day an unfinished item started from).

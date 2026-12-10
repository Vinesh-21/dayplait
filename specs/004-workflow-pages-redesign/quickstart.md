# Quickstart: validating the redesign

Prerequisites: `npm install`; for the desktop run use a throwaway storage folder.

1. `npm test` (unit), `npm run build` (look for "built"), `npx playwright test` (chromium, webkit, touch), `cd src-tauri && cargo test`.
2. Open an older data file (no subtasks, no `nudgedAt`): every task, doubt and plan row is unchanged.
3. Tasks: give a task a date, add two subtasks, tick one; the card shows the chip and "1 of 2". Move it to Blocked: a reason is required and the log shows Blocked. Move it to Done: asked about the open subtask.
4. Touch (touch project): open **Move to** on a card and move it without dragging. Open **Move…** on a Today row and move it to the top.
5. Today: take a task out with a reason; the row goes and the task log has Moved out of today. Press Escape in the dialog: nothing changes.
6. Doubts: add a doubt for two people; set its asked date back 3 days; it shows Stale; **Mark as nudged** clears Stale and keeps the asked date. Answer it and **Save as note**.
7. Review: totals and the chart equal the plan rows and tagged logs; step two days; switch a standup section off and copy another; **Export** then **Restore** and confirm the dialog names the counts and a copy is kept.
8. Check 340 px, dark mode, and with the notes sidebar closed.
9. Say plainly in the pull request what was not tried (Windows, real touch hardware).

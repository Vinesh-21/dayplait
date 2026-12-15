# Quickstart: validating Archive

Prerequisites: `npm install`; use a throwaway storage folder for the desktop app (constitution IV).

1. `npm test`: `tests/archive.test.js` covers archive, restore, groups, fallback, search, old data, load clean-up, task labels, delete and Undo, and 100 cycles.
2. `npm run dev`, open the app:
   - Archive a task with a plan entry and a doubt: the task leaves Tasks; the plan entry and doubt stay and show "archived".
   - Archive a collection of notes: the notes leave with it; Restore brings them back together.
   - Archive a note with sub pages, restore the parent: sub pages return.
   - Archive a board; reopen the app; it is still archived. Restore it.
   - Restore a note whose collection was archived: it lands in Unsorted and a message says so.
   - Search the Archive: matches stay in their groups; no match shows the message.
3. Narrow window and keyboard only: every control reachable.
4. Expected: nothing lost across 100 archive/restore cycles (a test loops this).

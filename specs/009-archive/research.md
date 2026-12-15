# Research: Archive

## R1. Mark in place or move to a separate list
- **Decision**: Mark in place (`archivedAt` on the item). Active views filter it out.
- **Rationale**: Links (task numbers, note links, board references) keep working; restore needs no re-linking; no second copy to keep in step. A separate list would need id clash handling like the trash has.
- **Alternatives**: Move to a `d.archive` list (like `trash`): rejected because every link by id would break while archived.

## R2. Relation to the existing "Recently deleted"
- **Decision**: Keep them separate. Trash is for deleted items kept for recovery; Archive is for kept items taken out of view. Permanent delete from the Archive moves the item into the existing trash flow, so it can still be recovered.
- **Rationale**: Honours the constitution's "deleting a single item must be confirmed or undoable" without a second recovery mechanism.

## R3. Reminders
- **Finding**: The app has no reminders today (no reminder data or page exists in `store.js` or the pages). The request lists "fired reminders".
- **Decision**: Reserve the `reminder` kind in the Archive (group shown only when it has items, rules written, tests with a fake item) but do not build reminders. Archiving reminders becomes real when reminders exist.
- **Needs the product owner**: confirm that reminders are a planned feature, or drop the kind from the spec.

## R4. Collections and sub pages
- **Decision**: Archiving a collection marks the collection and every item in it with the same `archiveGroup` id; a note marks its sub pages the same way. Restore clears all items sharing the group id. An item restored alone leaves the group.
- **Rationale**: Restores exactly the set that went together; items archived earlier on their own are not pulled back.
- **Alternatives**: Recompute membership on restore: rejected, it would restore items archived separately.

## R5. Links to archived items (spec clarification 1)
- **Decision**: Nothing cascades. Views that show a reference to an archived item (a plan entry's task, a doubt's task, a note's task chip) show it with an "archived" label and still open it from the Archive.

## R6. Restore fallback (spec clarification 2)
- **Decision**: If `collection` or `parent` no longer exists or is archived, clear it, restore to top level or Unsorted, and return a message naming where it went (same message channel as the trash restore).

## R7. Auto-archive later
- **Decision**: Add `archivedBy` (`user`, `auto`, `agent`) now; a later setting `autoArchiveDays` can run on load. Not built now.

## R8. Pages need a sidebar entry
- **Finding**: A test requires every page to carry the same sidebar. The new page and its link must be added to all pages together.

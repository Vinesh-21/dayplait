# Feature Specification: Archive

**Feature Branch**: `claude/dreamy-lovelace-696yyo`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "Archive (feature): Anything in Dayplait can be archived: tasks, day plan entries, doubts, notes, canvases (boards), their collections, and fired reminders. Archived items leave the active view but are not deleted. They go to an Archive page, grouped by type, where they can be searched and restored. A later option could auto-archive completed tasks after a set number of days."

## Clarifications

### Session 2026-12-15

- Q: When a task is archived, what happens to its day plan entries and doubts? → A: They stay where they are and show the task as "archived"; nothing cascades.
- Q: When an archived item is restored but its collection or parent is gone, where does it go? → A: To the top level (or Unsorted), and the person is told where.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Archive an item and keep it safe (Priority: P1)

A person tidies their workspace by archiving a task, plan entry, doubt, note, board, collection or fired reminder. It disappears from the active view but is not deleted.

**Why this priority**: It is the core of the feature: a calmer workspace without losing anything.

**Independent Test**: Archive one item of any type; confirm it no longer shows where it was and still exists in the Archive.

**Acceptance Scenarios**:

1. **Given** an active item of any supported type, **When** the person archives it, **Then** it no longer appears in its normal view or counts.
2. **Given** an archived item, **When** the app is closed and reopened, **Then** it is still archived and nothing is lost.
3. **Given** an item that links to or from other items (for example a task with plan entries and doubts), **When** it is archived, **Then** those other items stay where they are, are not removed, and show the archived item as "archived".

---

### User Story 2 - Browse the Archive grouped by type (Priority: P1)

A person opens the Archive page and sees archived items grouped by type: tasks, plan entries, doubts, notes, boards, collections, reminders.

**Why this priority**: Without a place to see them, archived items would look deleted.

**Independent Test**: Archive one item of each type; each appears under its own group.

**Acceptance Scenarios**:

1. **Given** archived items of several types, **When** the Archive page opens, **Then** they are shown in groups by type with a count each.
2. **Given** no archived items, **When** the page opens, **Then** a clear empty message is shown.
3. **Given** each item, **Then** it shows enough (title, when archived) to be recognised.

---

### User Story 3 - Restore an archived item (Priority: P1)

A person restores an archived item and it returns to the active view where it was.

**Independent Test**: Archive then restore an item; it is back, unchanged.

**Acceptance Scenarios**:

1. **Given** an archived item, **When** the person restores it, **Then** it returns to the active view with its content unchanged.
2. **Given** an item whose collection or parent is archived or gone, **When** restored, **Then** it returns to the top level (or Unsorted) and the person is told where it went.
3. **Given** an archived collection, **When** it is restored, **Then** the items that were in it are in it again.

---

### User Story 4 - Search the Archive (Priority: P2)

A person searches the Archive by text to find an old item.

**Independent Test**: Search for a word from an archived note; it is found, and non-matches are hidden.

**Acceptance Scenarios**:

1. **Given** archived items, **When** the person types a search, **Then** only matching items remain, still grouped by type.
2. **Given** no match, **Then** a "nothing found" message is shown.

---

### User Story 5 - Archiving a group (Priority: P2)

Archiving a collection moves it with what is in it, and a note with sub pages keeps them together.

**Independent Test**: Archive a collection with notes; all go to the Archive and restoring brings them back.

**Acceptance Scenarios**:

1. **Given** a collection with items, **When** it is archived, **Then** the collection and its items leave the active view together.
2. **Given** a note with sub pages, **When** it is archived, **Then** its sub pages are archived with it and restored with it.

---

### User Story 6 - Auto-archive completed tasks (Priority: P3, later)

A person may choose to have completed tasks archived automatically after a set number of days. Off by default; out of scope for the first release but the design must not prevent it.

**Independent Test**: With the option set to N days, a task completed more than N days ago is archived.

**Acceptance Scenarios**:

1. **Given** the option is off, **Then** no task is archived automatically.
2. **Given** the option is set to N days, **When** a task has been done for more than N days, **Then** it is archived.

---

### Edge Cases

- Archiving an item that is open or being edited right now.
- Archived item's linked task, doubt or note is deleted or archived later.
- Restoring an item whose name now clashes, or whose parent is gone.
- Fired reminders that the person archives, then a reminder that fires again.
- Very large archives and searching them.
- Permanent deletion from the Archive.
- Data exported, backed up or read by the assistant agent includes or excludes archived items consistently.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The person MUST be able to archive tasks, day plan entries, doubts, notes, boards, collections and fired reminders.
- **FR-002**: Archived items MUST leave the active views, counts and summaries.
- **FR-003**: Archiving MUST NOT delete or alter an item's content, and MUST NOT archive other items that refer to it (except a collection's contents and a note's sub pages, FR-009). Items that refer to an archived item MUST show it as "archived".
- **FR-004**: An Archive page MUST list archived items grouped by type with counts.
- **FR-005**: Each archived item MUST show a recognisable title and the date it was archived.
- **FR-006**: The person MUST be able to restore any archived item to the active view.
- **FR-007**: Restoring MUST put an item back where it was. When its collection or parent is archived or gone, it MUST go to the top level (or Unsorted) and the person MUST be told where it went.
- **FR-008**: The Archive MUST be searchable by text.
- **FR-009**: Archiving a collection or a note with sub pages MUST carry its contents, and restoring MUST bring them back together.
- **FR-010**: Archived items MUST survive closing and reopening the app, and be kept in backups.
- **FR-011**: The person MUST be able to permanently delete an archived item, after a confirmation, and be offered Undo straight after.
- **FR-012**: Archiving and restoring MUST be undoable straight away.
- **FR-013**: The design MUST allow a later setting that archives completed tasks after a chosen number of days, off by default.

### Key Entities

- **Archived item**: any supported item, kept with its content, its type, the date archived and where it came from.
- **Archive**: the page listing archived items by type, searchable.
- **Auto-archive setting (later)**: off, or a number of days after completion.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A person can archive an item in no more than 2 actions.
- **SC-002**: 100% of archived items of every supported type appear in the Archive under the right group.
- **SC-003**: 100% of restored items return with their content unchanged.
- **SC-004**: Archived items never appear in active lists, counts or today's plan.
- **SC-005**: A search of an archive of 1,000 items shows results in under 1 second.
- **SC-006**: No item is lost across 100 archive-and-restore cycles.

## Assumptions

- Archived items are kept in the same stored data and backups as active ones.
- Reminders can be archived only after they have fired. The app has no reminders yet, so the Reminders group is reserved: it is listed and kept when present, and nothing creates reminders in this release.
- Search covers titles and text of items, case-insensitive.
- Permanent deletion from the Archive asks first and offers Undo straight after; it does not go into the assistant's "Recently deleted" list, which is for items an assistant deleted.
- Auto-archive is later work; only the room for it is in the first release.
- Assistants do not see archived items. They cannot archive or restore in this release; that is left for later.
- The earlier bug fixes (spec 008) stay in place.

# Feature Specification: Today, Tasks, Doubts and Review Redesign

**Feature Branch**: `004-workflow-pages-redesign`

**Created**: 2026-12-05

**Status**: Draft

**Input**: User description: "In the mock ui I have brought new changes to Today, Tasks, Doubts and Review. Verify the mock against the existing UI and resolve conflicts." The decisions on the conflicts are in Assumptions.

## Clarifications

### Session 2026-12-05

- Q: On a touch screen with no keyboard, how should someone reorder today's plan rows without dragging? → A: A small "Move…" button on each row opens a menu with Move up, Move down, Move to top and Move to bottom.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Tasks with dates, subtasks and a clear history (P1)

A person plans and tracks a task from its board card and its detail page. Each task can have a date (its due date, already on the Tasks page) and a checklist of subtasks. The card shows a due chip (overdue, due today or due soon), subtask progress, and counts of linked notes, open doubts and boards. The progress log is a timeline whose entries carry a tag: Started, Blocked, Unblocked, Done, Reopened, Moved out of today or Progress.

**Why this priority**: Tasks are the base the other three pages read from. The log tags feed Today and Review.

**Independent Test**: Give a task a date and two subtasks, tick one, move the task to Blocked with a reason, and confirm the card shows the due chip and "1 of 2", and the log shows a Blocked entry with the reason.

**Acceptance Scenarios**:

1. **Given** a task, **When** it has a date or a date range (as the Tasks page already allows), **Then** its card shows "Overdue N days", "Due today" or the date, depending on how near it is, and the chip is also readable without colour.
2. **Given** a task, **When** subtasks are added, ticked, edited and removed in the detail page, **Then** the card shows the progress, and nothing is lost on reload.
3. **Given** a task, **When** it is moved to Blocked, **Then** a reason is required, and it is written to the log with the tag Blocked. Moving it out of Blocked writes Unblocked.
4. **Given** a task with open subtasks, **When** it is moved to Done, **Then** the person is asked whether to tick them, and either answer completes the move.
5. **Given** a task board, **When** a card is dragged to another column, **Then** the status changes as in the mock; **and when** a card is focused and Left or Right is pressed, **Then** it moves one column.
6. **Given** a touch screen with no keyboard, **When** the person opens a card's **Move to** button, **Then** it lists the columns and moves the card, so no drag or key is needed.
7. **Given** the task detail page, **Then** its status control is the only status dropdown there, and old data without due dates or subtasks opens with none.
8. **Given** a task with no date, subtasks, notes, doubts or boards, **Then** its card shows no chip and no counts (empty state).

---

### User Story 2 - Today with drag order and a reason for taking work out (P1)

A person reorders today's plan by dragging a row, with Alt and the Up or Down arrow keys, or from a Move… menu on each row. Taking a task out of today asks why, and the reason is kept in the task's log as a Moved out of today entry. The standup summary is a collapsed card. Due chips show on rows.

**Why this priority**: Today is the page used every day, and its reasons feed the Review.

**Independent Test**: Reorder three rows by drag and by keyboard, take one out with a reason, and confirm the row is gone and the task's log has a Moved out of today entry with that reason.

**Acceptance Scenarios**:

1. **Given** today's plan, **When** a row is dragged to a new place, Alt + Up or Down is pressed on it, or **Move…** is chosen on the row and then Move up, Move down, Move to top or Move to bottom, **Then** the order changes and is kept; the row shows no always-visible Up and Down buttons.
2. **Given** a plan row for a task, **When** it is taken out of today, **Then** a reason is required (typed, or chosen from the suggested ones), and an the confirm button stays disabled while the reason is empty, and Escape keeps the row.
3. **Given** a reason is given, **Then** the row is removed from today and the task's log gets a Moved out of today entry with the reason.
4. **Given** a plan row that is not tied to a task, **When** it is removed, **Then** the person is asked to confirm, as now.
5. **Given** yesterday's unfinished rows, **Then** they carry over to today as now, and show Carried over, with the day they started from.
6. **Given** the standup summary, **Then** it starts collapsed and opens on request.
7. **Given** a plan with nothing in it, **Then** Today says so and offers to add a task (empty state).

---

### User Story 3 - Doubts that are chased and kept (P2)

A person sees open doubts grouped by Person, Task or Age, can filter to Learning and Stale (2 or more days old), and adds several people to one doubt as chips with suggestions from past names. A large badge shows the age. A nudge composer offers a message to copy and a **Mark as nudged** button that restarts the 2-day clock. After an answer, it can be saved as a note or added to the task's log. Answered doubts sit in a collapsed section.

**Why this priority**: It is a self-contained page that reads task data from Story 1.

**Independent Test**: Add a doubt for two people, wait until it is stale (or set its date back), nudge it and confirm it is no longer stale, then answer it and save the answer as a note.

**Acceptance Scenarios**:

1. **Given** open doubts, **When** the grouping is changed, **Then** they regroup by Person, Task or Age, and the filters Learning and Stale narrow the list.
2. **Given** a doubt, **When** people are typed, **Then** each becomes a chip, a name asked before is suggested, and a person is never listed twice.
3. **Given** a stale doubt, **When** the nudge message is copied and **Mark as nudged** is pressed, **Then** the age used for staleness restarts from that moment, and the asked date is kept.
4. **Given** an answered doubt, **When** **Save as note** is chosen, **Then** a note is made that holds the question and the answer and is linked to the doubt's task; **and when** **Add to task log** is chosen, **Then** the task's log gets an entry.
5. **Given** answered doubts, **Then** they are in a collapsed section, and open doubts with no one asked still show.
6. **Given** no open doubts, **Then** the page says so (empty state).

---

### User Story 4 - Review with totals, interruptions and one Export menu (P2)

A person reviews a week: Done, Carried over and Blocked totals; an Interruptions chart that includes "Taken out of today"; a day-by-day list with a stepper; and a standup draft whose sections can be switched on and off, each with a copy button. One **Export** menu holds JSON, Markdown and Restore.

**Why this priority**: It only reads what the earlier stories record, and is the last to build.

**Independent Test**: With a week holding done, carried, blocked and removed work, confirm the three totals and the chart match the data, step through two days, and copy a standup section.

**Acceptance Scenarios**:

1. **Given** a week of data, **Then** the totals Done, Carried over and Blocked and the Interruptions chart (including Taken out of today) match the plan rows and the tagged log entries.
2. **Given** the day list, **When** the stepper is used, **Then** one day is shown at a time, and a day with nothing planned says so.
3. **Given** the standup draft, **When** a section is switched off, **Then** it leaves the draft, and each section has its own copy button.
4. **Given** the Export menu, **When** JSON or Markdown is chosen, **Then** a file with all the data is saved, with nothing left out.
5. **Given** the Export menu, **When** Restore is chosen and a backup is given, **Then** the person is asked to confirm, with the counts of what the backup holds, a copy of the current data is kept first, and only then is it replaced; cancelling changes nothing.
6. **Given** a week with no data, **Then** the page shows zero totals and an empty chart without error.

---

### Edge Cases

- Data from before this feature (no subtasks, extra log tags, nudge dates) opens unchanged; old log entries have no tag and are shown as plain progress.
- Moving a task to Done or out of Done while it is in today's plan keeps the plan row in step, as now.
- A task deleted while it has subtasks, a date or log entries: the existing delete confirmation still applies and says what goes with it.
- The same person typed twice or in different capitals on a doubt: one chip.
- A nudge on a doubt that is not stale still restarts the clock.
- A removal reason with only spaces is empty.
- Dates near midnight or a changed time zone: due state uses the person's local day.
- Dark mode and a 340 px window: every new control stays reachable and readable.
- A row on a touch screen: the **Move…** menu is the way to reorder, and it must have a touch target of at least 44 px.

## Requirements *(mandatory)*

### Functional Requirements

**Tasks**

- **FR-001**: A task's existing date or date range MUST serve as its due date: its card and detail MUST show overdue, due today and due soon states with text as well as colour. No second date field is added.
- **FR-002**: A task MUST be able to hold subtasks, each with text and a done mark, editable in the detail page, with progress shown on the card.
- **FR-003**: A card MUST show counts of linked notes, open doubts and boards, and show none when there are none.
- **FR-004**: Moving a task to Blocked MUST require a reason; moving it to Done with open subtasks MUST ask whether to tick them.
- **FR-005**: A board card MUST move by drag, by Left and Right keys when focused, and by a **Move to** button that lists the columns, so touch and keyboard users never need a drag.
- **FR-006**: Every status change, block, unblock, reopen, removal from today and progress note MUST be written to the task's log with a tag from: Started, Blocked, Unblocked, Done, Reopened, Moved out of today, Progress.
- **FR-007**: The progress log MUST be shown as a timeline with its tags; entries from before the feature MUST show without a tag.

**Today**

- **FR-008**: Plan rows MUST be reordered by drag, by Alt + Up and Alt + Down, or by a **Move…** button on each row whose menu offers Move up, Move down, Move to top and Move to bottom (the non-drag path for touch). The always-visible Up and Down buttons are removed.
- **FR-009**: Taking a task-linked row out of today MUST require a reason, written to the task's log as Moved out of today, and MUST remove the row only after the reason is saved.
- **FR-010**: Removing a row that is not tied to a task MUST ask for confirmation.
- **FR-011**: The standup summary MUST start collapsed. A carried-over row MUST show Carried over and the day it started from.

**Doubts**

- **FR-012**: Doubts MUST be groupable by Person, Task and Age, and filterable by Learning and Stale (2 or more days since asked or last nudged).
- **FR-013**: A doubt MUST hold several people, each once, with suggestions from names used before.
- **FR-014**: **Mark as nudged** MUST record when, and staleness MUST count from the later of asked and nudged; the asked date MUST be kept.
- **FR-015**: An answered doubt MUST be savable as a note (linked to its task, in the current note shape) or as a task log entry, and MUST record that it was kept and where. Answered doubts MUST be in a collapsed section.

**Review**

- **FR-016**: Review MUST show Done, Carried over and Blocked totals for the week and an Interruptions chart that includes Taken out of today, all computed from the stored plan rows and tagged log entries.
- **FR-017**: Review MUST show one day at a time with a stepper, a standup draft with sections that can be switched off, and a copy button on each section.
- **FR-018**: One Export menu MUST offer JSON, Markdown and Restore. Restore MUST ask for confirmation stating what will be replaced, and MUST keep a copy of the current data before replacing it (constitution I).
- **FR-019**: "Carried over" MUST have one meaning: the unfinished item keeps its existing marker, and the new item shows the day it started from, worked out from it. Week totals MUST count work carried within a week once, as now.

**Data and quality**

- **FR-020**: Data from earlier versions MUST open unchanged. New fields MUST be optional with empty defaults, added by migration, and none may be dropped. Each migration and each total MUST have a test.
- **FR-021**: Every drag in these pages MUST have a non-drag path, and every dialog (Blocked reason, Done with open subtasks, take out of today, Restore) MUST close with Escape, keep focus inside, return focus afterwards and use the same look as other dialogs.
- **FR-022**: All new controls MUST be real buttons or inputs with names, visible focus, light and dark mode and 340 px windows, using existing design tokens.
- **FR-023**: Every page MUST have an empty-state scenario (no tasks, nothing planned, no doubts, no data).

### Key Entities

- **Task**: gains a list of subtasks (text, done). Its existing date or range is its due date.
- **Log entry**: gains an optional tag (one of seven).
- **Plan item**: unfinished items keep their carried marker; a start day is shown for the new item.
- **Doubt**: gains when it was last nudged, when it was answered, and whether and where its answer was kept.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A person can set a date, add two subtasks and move the task to Blocked with a reason in under 1 minute.
- **SC-002**: 100% of data from the previous version opens with every task, doubt, plan item and note unchanged.
- **SC-003**: In every tested case, the Review totals and Interruptions chart equal the counts of the underlying plan rows and tagged log entries.
- **SC-004**: Every action that can be done by dragging can also be done without dragging, on keyboard and on touch, in every tested case.
- **SC-005**: A Restore never replaces data without a confirmation and a kept copy, in every tested case.
- **SC-006**: Every dialog on these pages closes with Escape and returns focus to where it came from.
- **SC-007**: Every page shows a sensible empty state with no error for an account with no data.
- **SC-008**: Pages stay usable at 340 px wide, light and dark.

## Assumptions

- Found while planning (2026-12-05): the app already has task dates with overdue, today and soon states; the log tags Blocked and Moved out of today; a reason when taking a task out of today; a nudge composer; an Export menu with a confirmed Restore; and the same sidebar as the mock. These are kept and extended, not added again. The mock's `due` is therefore the existing date, and its "Removed" tag is the existing "Moved out of today".

- Decisions made with the owner on 2026-12-05 after reviewing the mock: keep a **Move to** button on board cards for touch and non-keyboard use (the old always-visible dropdown is not kept); keep the app's existing carried-over marker as the source and show the start day from it; Restore keeps the app's confirmation and kept copy, taking only the mock's single Export menu layout; the mock's reason prompts are rebuilt on the app's existing dialog pattern.
- The mock folder is a design reference only: its own store (browser storage) and README are not part of the app. The mock's Notes page is superseded by specs 002 and 003; its README lines about a pin and a Collection dropdown are out of date.
- "Soon" follows the app's existing date rule (tomorrow, or inside a date range that has started), not a new window. "Stale" means 2 or more days, as in the mock.
- Phone browsers remain out of scope. Governed by constitution v1.3.0, especially rule I (data never lost), rule VI and the drag-alternative rule.

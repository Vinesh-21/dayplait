# Feature Specification: Action Priority Matrix

**Feature Branch**: `007-action-priority-matrix` (spec only; no branch created)

**Created**: 2026-12-11

**Status**: Draft

**Input**: User description: "write spec for this matrix" — rate each task by Effort and Impact, each Low or High, giving four groups: Quick Wins (low effort, high impact), Major Projects (high, high), Fill Ins (low, low) and Thankless Tasks (high effort, low impact). A Matrix view on the Tasks page beside Board and List with an Unrated tray, drag a task into a box to set both ratings, two small dropdowns on each task card, Quick Wins first in the Today "Add to today" picker, a Review line, and agent access to set and filter the ratings.

## Clarifications

### Session 2026-12-11

- Q: How should the Review line decide that a task was "finished this week"? → A: By the task's own log: it moved to Done that week and is still Done now. Planned or not, and tasks finished before this feature count too; a reopened task is not counted until it is finished again.
- Q: Should the app and the agent guide say what Low and High mean for Effort and Impact? → A: Yes, as a short plain hint only: Effort High means more than about half a day of work; Impact High means it clearly moves something that matters this week. The agent guide uses the same words. The person can still rate any way they like; the threshold is not a setting.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Rate a task and see where it falls (Priority: P1)

A person opens a task and sets its **Effort** (Low or High) and its **Impact** (Low or High). The task is then in one of four groups: **Quick Wins** (low effort, high impact), **Major Projects** (high effort, high impact), **Fill Ins** (low effort, low impact) or **Thankless Tasks** (high effort, low impact). The group is shown on the task, so the person can see at a glance which kind of work it is.

**Why this priority**: The two ratings are the foundation. Every other part of the feature reads them, and on their own they already help someone choose what to do next.

**Independent Test**: Open a task, set Effort to Low and Impact to High, and see "Quick Wins" on the task. Change Impact to Low and see "Fill Ins". Reload the app and see both ratings kept.

**Acceptance Scenarios**:

1. **Given** a task with no ratings, **When** the person sets Effort to Low and Impact to High, **Then** the task shows as a Quick Win.
2. **Given** a rated task, **When** the person clears one rating, **Then** the task is no longer in any group and is shown as unrated.
3. **Given** a task with only Effort set, **When** it is viewed anywhere, **Then** it is not placed in a group, and the missing rating is shown as not set.
4. **Given** the ratings are set from the keyboard on the task card, **When** the person uses only the keyboard, **Then** both ratings can be set and cleared, and each control has a label that names it.

---

### User Story 2 - Matrix view on the Tasks page (Priority: P1)

The Tasks page has a **Matrix** view next to Board and List. It shows four coloured boxes laid out as in the standard action priority matrix, with Impact running upward and Effort running to the right: Quick Wins top left, Major Projects top right, Fill Ins bottom left, Thankless Tasks bottom right. Each box lists the tasks in it. An **Unrated** tray holds every open task that has no complete rating. A person drags a task into a box to set both ratings at once, or drags it back to the tray to clear them.

**Why this priority**: This is the picture the feature is built around. Without it the ratings are only labels.

**Independent Test**: Open Tasks, switch to Matrix, drag an unrated task into Quick Wins, and see it listed there with Effort Low and Impact High on its card. Drag it to Major Projects and see Effort High and Impact High.

**Acceptance Scenarios**:

1. **Given** open tasks with various ratings, **When** the person opens Matrix, **Then** each task appears in exactly one box or in the Unrated tray.
2. **Given** a task in the Unrated tray, **When** it is dropped on a box, **Then** both of its ratings are set to that box's values and the change is kept.
3. **Given** a task in a box, **When** it is dropped on the Unrated tray, **Then** both ratings are cleared.
4. **Given** the person uses no pointer, **When** they use the keyboard, **Then** every action available by drag is also available by the dropdowns on the card, and a task moved this way appears in its new box.
5. **Given** a box has many tasks, **When** the page is shown, **Then** the box scrolls or grows, and no task is hidden or unreachable.
6. **Given** a narrow window, **When** Matrix is open, **Then** the boxes stack and every box, task and the tray stay reachable.
7. **Given** a task is Done, **When** Matrix is open, **Then** it is not listed in a box by default, so finished work does not crowd Quick Wins. A control shows finished tasks too.

---

### User Story 3 - Pick Quick Wins first for today (Priority: P2)

In the **Add to today** picker on the Today page, tasks are ordered by group: Quick Wins first, then Major Projects, then Fill Ins, then Thankless Tasks, then Unrated. Each task shows its group. The person can start the day with the cheap wins.

**Why this priority**: It turns the ratings into daily decisions, but only after people have rated tasks.

**Independent Test**: With one task in each group and one unrated, open the picker and see them in that order, each labelled with its group. Add the first and see it in today's plan.

**Acceptance Scenarios**:

1. **Given** tasks in every group, **When** the picker opens, **Then** they are listed in the order Quick Wins, Major Projects, Fill Ins, Thankless Tasks, Unrated.
2. **Given** two tasks in the same group, **When** the picker opens, **Then** they keep the order the picker used before this feature.
3. **Given** no task has a rating, **When** the picker opens, **Then** it looks and orders exactly as before.

---

### User Story 4 - See it in the weekly review (Priority: P3)

The Review page shows a line for the week such as "3 Quick Wins done, 2 Thankless Tasks still open", counting tasks finished in the week by group (a task counts when its own log shows it moved to Done that week and it is still Done) and tasks still open by group. When nothing is rated, the line is not shown.

**Why this priority**: A useful reflection, but it only has meaning once ratings are in use.

**Independent Test**: Finish two Quick Wins this week, leave one Thankless task open, open Review, and see the line with those numbers.

**Acceptance Scenarios**:

1. **Given** tasks finished this week in several groups, **When** Review is open, **Then** the line states how many Quick Wins were done and how many Thankless Tasks are still open, using the same week as the rest of the page, whether or not those tasks were planned for a day.
4. **Given** a task was moved to Done this week and then reopened, **When** Review is open, **Then** it is counted as open, not as done, until it is finished again.
5. **Given** a task was finished before this feature existed, **When** Review is open for that week, **Then** it is counted the same way as one finished after.
2. **Given** no task has a complete rating, **When** Review is open, **Then** the line is absent and the page is unchanged.
3. **Given** a count is zero, **When** the line is built, **Then** that part is left out, not shown as "0".

---

### User Story 5 - Agents can rate and filter tasks (Priority: P2)

An assistant connected to Dayplait can set Effort and Impact when it creates or updates a task, read them back, and list tasks by group. The setup guide includes a ready prompt such as "rate my open tasks and tell me which are Quick Wins". The assistant is told that ratings are a judgement the person may change, and values outside Low and High are refused with a message that names the allowed values.

**Why this priority**: An assistant can rate many tasks in a minute, which is where the feature saves the most effort. It builds on stories 1 and 2.

**Independent Test**: Through the agent connection, create a task with Effort Low and Impact High, list tasks filtered to Quick Wins and find it, update Impact to Low and no longer find it there.

**Acceptance Scenarios**:

1. **Given** an agent with write access, **When** it creates or updates a task with valid ratings, **Then** the ratings are stored and shown in the app.
2. **Given** an agent asks for one group, **When** it lists tasks, **Then** only open tasks in that group are returned, and the result states the group of each.
3. **Given** an agent sends an unknown value for a rating, **When** the request is made, **Then** nothing changes and the answer lists the allowed values.
4. **Given** an agent with read-only access, **When** it tries to set a rating, **Then** the request is refused as with every other change.
5. **Given** an agent asks for a group of unrated tasks, **When** it lists tasks, **Then** it gets the open tasks lacking a complete rating, so it knows what to rate.

---

### Edge Cases

- A task with only one rating is shown as unrated in the Matrix and in counts, but its single rating is kept and shown on the card.
- Data saved before this feature has no ratings; it opens unchanged and every task is unrated. Backups made before and after this feature restore without loss.
- A backup or an agent supplies a rating other than Low or High, (a number, "medium", an empty value and so on) is not stored. The task keeps no rating for that field, and the rest of the task is unaffected. Low and High in any letter case, with spaces around them, are accepted and stored as low and high.
- Dragging a task onto the box it is already in changes nothing and does not count as an edit.
- Two tasks changed at once from two places keep the usual rule for other task fields; ratings add no new conflict rule.
- Deleting a task removes it from its box and the counts; restoring it from Recently deleted brings back its ratings.
- A task that is duplicated or carried to another day keeps its ratings.
- Very many tasks (hundreds) in the Matrix stay usable and the page stays responsive.
- The four boxes have colour and a text label each, so the groups are told apart without colour (for people who cannot see colour differences) and in both light and dark themes.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Every task MUST be able to hold an Effort rating and an Impact rating, each either Low, High or not set. Both start as not set.
- **FR-002**: A task's group MUST be derived only from its two ratings: Quick Wins (Effort Low, Impact High), Major Projects (High, High), Fill Ins (Low, Low), Thankless Tasks (Effort High, Impact Low). A task missing either rating MUST have no group.
- **FR-003**: The group names and their meaning MUST be the same everywhere they appear: the task, the Matrix, the Today picker, the Review line and the agent answers.
- **FR-004**: A person MUST be able to set and clear each rating on a task from the Tasks page (card, list row and task detail), using dropdowns that work from the keyboard and have accessible labels. Next to the dropdowns a short hint MUST say what the levels usually mean: Effort High is more than about half a day of work, and Impact High is that it clearly moves something that matters this week. The hint is guidance only and is not enforced or configurable.
- **FR-005**: The Tasks page MUST offer a **Matrix** view beside Board and List. The chosen view (Board, List or Matrix) MUST be remembered on this computer and restored on the next visit.
- **FR-006**: The Matrix MUST show four labelled boxes arranged with Impact upward and Effort to the right, each listing the open tasks in it, and an **Unrated** tray with the open tasks that have no group.
- **FR-007**: Dropping a task on a box MUST set both ratings to that box's values; dropping it on the Unrated tray MUST clear both. Each such change MUST be saved like any other task change (task edits have no undo today, so none is added; moving a task back by drag or **Move to** reverses it).
- **FR-008**: Every action available by dragging in the Matrix MUST be available without a pointer.
- **FR-009**: The Matrix MUST NOT list Done tasks by default, and MUST offer a control to include them.
- **FR-010**: Each box and the tray MUST show how many tasks they hold.
- **FR-011**: The Today "Add to today" picker MUST order tasks by group (Quick Wins, Major Projects, Fill Ins, Thankless Tasks, Unrated), keep the existing order within a group, and show each task's group. When no task is rated it MUST look and order as before.
- **FR-012**: The Review page MUST show, for its week, how many tasks were finished and how many are still open in each group that has any, and MUST show nothing when no task is rated. A task is finished in the week when its own log records a move to Done in that week and it is still Done; planned or unplanned makes no difference, and no new date is stored on tasks for this.
- **FR-013**: Agents MUST be able to set Effort and Impact when creating or updating a task, to read them, and to list tasks by group, including the unrated ones. A rating is given as Low or High, or as `none` to clear it. Any other value MUST be refused with the allowed values named, and nothing changes; read-only access MUST refuse changes.
- **FR-014**: The agent guide and the generated agent reference MUST describe the ratings, the groups and the example prompt, MUST use the same meaning of Low and High as the hint in FR-004, and MUST say the ratings are the person's to change.
- **FR-015**: Data written before this feature MUST open unchanged; backups from before and after MUST restore; ratings found in a backup or file with an invalid value MUST be dropped for that field without losing the task.
- **FR-016**: Ratings MUST stay on this computer with the rest of the data. Nothing is sent anywhere.
- **FR-017**: Each group MUST be told apart by its text label as well as by colour, and its colour pair MUST be readable in light and dark themes.
- **FR-018**: The new view and controls MUST work in the smallest supported window and with side panels open, and must be tried in a running app with a throwaway data folder.

### Key Entities *(include if feature involves data)*

- **Task rating**: two optional values on a task, Effort and Impact, each Low or High. Not set is allowed for each.
- **Priority group**: one of Quick Wins, Major Projects, Fill Ins, Thankless Tasks, or none. It is worked out from the two ratings and never stored on its own.
- **Matrix view choice**: the person's preference for Matrix, Board or List on the Tasks page, kept on this computer, and whether finished tasks are included.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A person can rate a task, from opening it to seeing its group, in under 10 seconds with the pointer and in under 20 seconds with the keyboard alone.
- **SC-002**: A person can place 10 unrated tasks into boxes in the Matrix in under 2 minutes.
- **SC-003**: With any mix of rated and unrated tasks, 100% of open tasks appear in exactly one place in the Matrix, and the counts on the boxes and tray add up to the number of open tasks.
- **SC-004**: With ratings on 200 tasks, opening the Matrix and moving a task each take less than half a second.
- **SC-005**: An assistant can rate 30 open tasks and list the Quick Wins in a single conversation without the person editing any task by hand.
- **SC-006**: Data and backups saved before this feature open with every task, note, board and plan item unchanged; no data is lost by the change.
- **SC-007**: With no ratings set, Tasks, Today and Review look and behave as they did before this feature.
- **SC-008**: Every control added is reachable and usable by keyboard and has an accessible name, in the smallest supported window.

## Assumptions

- The group names are those chosen by the owner from the reference picture: Quick Wins (low effort, high impact), Major Projects (high, high), Fill Ins (low, low) and Thankless Tasks (high effort, low impact). Only the names and colours are taken from the picture; its logo and artwork are not used.
- Only two levels, Low and High, are used for each rating. A middle level is out of scope for this feature. The half-day and "matters this week" hints are wording, not a setting. "Not set" is how a person says they have not decided.
- A task's log already records each move to Done with its date; the Review line relies on that and needs no new field.
- Ratings are the person's own judgement; nothing is rated automatically, and an agent's rating can always be changed in the app.
- The Matrix shows open tasks only by default; Done tasks are available through a control.
- The Today picker, Review line and agent filter all use the same group rule as the Matrix.
- Plan items, notes and boards are not rated; only tasks are.
- "Open" means a task whose status is not Done, as elsewhere in the app.
- Effort and Impact do not change a task's due date, status or position on the Board.
- The desktop and browser builds behave the same; the wording in the app is plain and says what happens.

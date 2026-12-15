# Feature Specification: Fix Workspace Bugs

**Feature Branch**: `claude/dreamy-lovelace-696yyo`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "Fix six bugs: doubt answer empty on open (#5), Windows trackpad zoom (#4), collections forget open/closed state (#6), canvas board switches after leaving the page, sub page title not updating in the parent page, moved canvas items jumping back."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Saved doubt answer is shown and editable (Priority: P1)

A person answers a doubt, later opens it again to read or change the answer. The saved answer must appear, not an empty box.

**Why this priority**: The answer looks lost, which destroys trust in the data.

**Independent Test**: Answer a doubt, reopen it, choose to answer again: the saved text is there.

**Acceptance Scenarios**:

1. **Given** a doubt with a saved answer, **When** the person opens it for answering, **Then** the saved answer is loaded and can be read or edited.
2. **Given** an answered doubt that was reopened, **When** the person opens it, **Then** the previous answer is still shown.
3. **Given** a doubt with no answer, **When** the person opens it, **Then** the answer box is empty.

---

### User Story 2 - Moved canvas items stay where dropped (Priority: P1)

When moving an element, shape or text on a board, it must end exactly where the person drops it.

**Why this priority**: Work is silently undone, and it happens only sometimes, so it is hard to trust.

**Independent Test**: Move many items repeatedly, including quickly, and confirm each stays at its drop point.

**Acceptance Scenarios**:

1. **Given** a board with items, **When** an item is moved and dropped, **Then** it stays at the drop position, not its old one or a midway one.
2. **Given** an item was just moved, **When** the board saves or refreshes, **Then** the item does not move.
3. **Given** several items are selected, **When** they are moved together, **Then** all stay where dropped.

---

### User Story 3 - Canvas returns to the last open board (Priority: P2)

After leaving the canvas page and coming back, the person lands on the board they last had open.

**Independent Test**: Open Board B, visit another page, return: Board B is shown.

**Acceptance Scenarios**:

1. **Given** Board A was open, **When** the person leaves and returns to the canvas, **Then** Board A is shown.
2. **Given** the last board was deleted, **When** the person returns, **Then** the first remaining board is shown.

---

### User Story 4 - Collections remember open or closed (Priority: P2)

Notes and canvas collections keep their open or closed state after the app is closed and reopened.

**Independent Test**: Close one collection in each, restart the app: both stay closed.

**Acceptance Scenarios**:

1. **Given** a collection was closed, **When** the app is reopened, **Then** it is closed.
2. **Given** a collection was opened, **When** the app is reopened, **Then** it is open.
3. **Given** a collection was deleted, **When** the app is reopened, **Then** no error occurs.

---

### User Story 5 - Sub page title shows in the parent page (Priority: P2)

A sub page's name appears in its parent page right away when named and on every rename.

**Independent Test**: Create a sub page, name it, return to the parent: the name is shown; rename it and check again.

**Acceptance Scenarios**:

1. **Given** a new sub page is named, **When** the person views the parent, **Then** the name is shown.
2. **Given** a sub page is renamed, **When** the person views the parent, **Then** the new name is shown.

---

### User Story 6 - Pinch and two-finger zoom on Windows (Priority: P3)

On Windows, pinch and two-finger trackpad gestures zoom the canvas as they do on Mac.

**Independent Test**: On a Windows trackpad, pinch on a board: it zooms around the pointer.

**Acceptance Scenarios**:

1. **Given** a board on Windows, **When** the person pinches or spreads on the trackpad, **Then** the board zooms in or out around the pointer.
2. **Given** the same gesture on Mac, **Then** behaviour is unchanged.

---

### Edge Cases

- A doubt answer longer than the box; an answer of only spaces.
- Moving an item while the board is saving, or dropping outside the visible area.
- Stored state referring to a board or collection that no longer exists.
- Very small or very large gesture steps on a trackpad; a mouse wheel with Ctrl.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Opening a doubt for answering MUST show its saved answer.
- **FR-002**: Saving an edited answer MUST replace the stored answer; cancelling MUST keep it.
- **FR-003**: A moved canvas item MUST remain at its drop position through saves and redraws.
- **FR-004**: The canvas MUST reopen the last board the person had open.
- **FR-005**: If that board no longer exists, the canvas MUST show the first available board.
- **FR-006**: Each notes and canvas collection's open or closed state MUST be saved and restored across restarts.
- **FR-007**: Stored state for removed boards or collections MUST be ignored without error.
- **FR-008**: A sub page's title MUST show in its parent page on creation and on every rename.
- **FR-009**: Pinch and two-finger trackpad zoom MUST work on Windows with Mac-like behaviour.

### Key Entities

- **Doubt**: a question with an optional saved answer.
- **Board**: a canvas holding items with positions; one is last-opened.
- **Collection**: a group of notes or boards with an open or closed state.
- **Sub page**: a note inside a parent note, shown there by its title.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of reopened doubts show their saved answer.
- **SC-002**: Across 100 moves of items on a board, 0 end anywhere but their drop position.
- **SC-003**: After leaving and returning, the same board is shown in 100% of cases.
- **SC-004**: After restart, 100% of collections have the state they had when closing.
- **SC-005**: A sub page's name appears in the parent on the next view of the parent, for creation and every rename.
- **SC-006**: A pinch on a Windows trackpad visibly zooms the board within one gesture.

## Assumptions

- "Last open board" is remembered per device, not shared between devices.
- Existing data is kept; no migration is needed.
- Windows behaviour is checked on a real Windows trackpad, as it cannot be fully simulated here.
- Mac behaviour for these features stays as it is.

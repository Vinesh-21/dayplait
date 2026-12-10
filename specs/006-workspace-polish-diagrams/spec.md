# Feature Specification: Workspace Polish and Cleaner AI Diagrams

**Feature Branch**: `006-workspace-polish-diagrams` (spec directory only; work continues on the current branch)

**Created**: 2026-12-10

**Status**: Draft

**Input**: User description: "Resizable Notes sidebar; one-line linked-note reference; canvas zoom controls and sensitivity; fix canvas text vanishing while zooming; library elements placed as distinctly styled, auto-named groups; Templates section collapsed by default; urgent tasks also listed in Tasks with an Unplanned tag; collapse older tasks on the Tasks page; fully separate Notes and Canvas collections; clean arrow routing in AI/MCP-drawn diagrams; cohesive color palette in AI/MCP diagrams; AI/MCP diagrams use available library elements."

## Clarifications

### Session 2026-12-10

- Q: Where should existing shared collections end up when earlier data is opened? → A: Split by content (notes-only to Notes, boards-only to Canvas, mixed on both pages with only that page's items).
- Q: Which tasks go in the collapsed older group? → A: All completed tasks, plus any open task beyond the 20 most recent.
- Q: Should existing urgent tasks also get a main-list entry with the Unplanned tag? → A: Yes, once, on first open after this change.
- Q: What happens when no clean arrow route exists in an agent-drawn diagram? → A: Draw anyway with the least-overlapping route, do not move shapes, and report the unclean arrows.
- Q: What happens to a collection's contents when the collection is deleted? → A: Confirm first, keep the contents, and move them to Unsorted on the same page.
- Q: Does a backfilled urgent task come back if it is deleted? → A: No. The backfill runs once only, so a deleted backfilled task stays deleted.
- Q: What does "the 20 most recent" open tasks mean? → A: By latest activity (the newest log entry, else the creation date).
- Q: Does a task finished during the current visit move to Older tasks at once? → A: No. It stays where it is until the page is next opened.
- Q: Which bar gets the zoom buttons? → A: The centered top toolbar. The zoom controls at the bottom left stay.
- Q: Where does a collection that holds nothing go when data is split? → A: It stays on Notes.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Canvas text never disappears while zooming (Priority: P1)

A person types text on the canvas, then zooms in or out, and the text is lost. This is a data-loss bug. After the fix, text they typed stays exactly as typed through any zoom, including zooming while a text box is still being edited.

**Why this priority**: Losing typed content breaks the project's core promise that user data is never lost, and it affects everyday canvas use.

**Independent Test**: Type text on the canvas, zoom in and out by wheel, by buttons and by pinch, both mid-edit and after finishing the edit. The text must be present and unchanged each time.

**Acceptance Scenarios**:

1. **Given** a finished text element, **When** the person zooms in and out across the full zoom range, **Then** the text stays visible, readable at the matching scale, and its content is unchanged.
2. **Given** a text box being edited with typed but uncommitted text, **When** the person zooms, **Then** the text is kept, the box stays attached to the same spot on the canvas, and editing can continue.
3. **Given** text at extreme zoom levels, **When** it passes in and out of the visible area, **Then** it reappears intact when back in view.

---

### User Story 2 - Separate Notes and Canvas collections (Priority: P1)

Notes and Canvas each have their own collections. Creating, renaming, or deleting a collection in one never creates, renames, or deletes one in the other.

**Why this priority**: Shared collections confuse organisation and risk deleting the wrong content. The change also touches stored data, so it needs a safe migration.

**Independent Test**: Create a collection in Notes and confirm Canvas shows none new, and the reverse. Open data saved by an earlier version and confirm nothing is lost.

**Acceptance Scenarios**:

1. **Given** the Notes page, **When** the person creates a collection, **Then** the Canvas page's collections are unchanged.
2. **Given** the Canvas page, **When** the person renames or deletes a collection, **Then** the Notes collections are unchanged.
3. **Given** data saved before this change with shared collections, **When** the app opens it, **Then** every note and every board remains reachable, each in a collection on its own page, and no content is lost.
4. **Given** a backup made before this change, **When** it is restored, **Then** it opens with the same outcome as the previous scenario.

---

### User Story 3 - Urgent tasks appear in the main list as Unplanned (Priority: P2)

Adding an urgent task also puts it in the main Tasks list, marked with a small "Unplanned" tag, so the Tasks page is a complete record of the work done.

**Why this priority**: Urgent work is currently easy to miss in the main list. It is a small, self-contained change.

**Independent Test**: Add an urgent task, open the Tasks page, and find it once with the Unplanned tag.

**Acceptance Scenarios**:

1. **Given** the person adds an urgent task, **When** they open the main Tasks list, **Then** the task is listed there with a small "Unplanned" tag.
2. **Given** an urgent task, **When** it is completed, edited, or deleted from either place it is shown, **Then** the change shows in both places and no duplicate remains.
3. **Given** a normal planned task, **When** it is listed, **Then** it has no Unplanned tag.

---

### User Story 4 - Keep the Tasks page uncluttered (Priority: P2)

As tasks pile up, older or excess tasks collapse into a clearly labelled group on the same page. They stay reachable with one action and are never deleted.

**Why this priority**: A long list makes current work hard to see, and the person asked to keep everything on the same page.

**Independent Test**: With many tasks present, open Tasks and confirm older ones are collapsed under a count label; expand to see them; reload and confirm the choice is kept.

**Acceptance Scenarios**:

1. **Given** more tasks than fit the recent view, **When** the Tasks page opens, **Then** current tasks are shown and older ones are collapsed under a label that shows how many are hidden.
2. **Given** the collapsed group, **When** the person expands it, **Then** all hidden tasks appear on the same page and can be used as normal.
3. **Given** few tasks, **When** the page opens, **Then** no collapsed group is shown.
4. **Given** the person expanded or collapsed the group, **When** they come back later, **Then** that choice is remembered.

---

### User Story 5 - Resizable Notes sidebar (Priority: P2)

The person drags the vertical edge of the Notes sidebar to make it wider, up to a set maximum. When widened, it sits above the notes area instead of squeezing it.

**Why this priority**: Long note titles and nested lists are hard to read in a narrow sidebar.

**Independent Test**: Drag the sidebar edge wider and narrower, reload, and confirm the width is kept and limited at both ends.

**Acceptance Scenarios**:

1. **Given** the Notes page, **When** the person drags the sidebar edge, **Then** the sidebar width follows the pointer, within a minimum and a maximum.
2. **Given** the sidebar is wider than its default, **When** it overlaps the notes area, **Then** it is drawn above that area and does not move the notes content.
3. **Given** the person dragged past the maximum, **When** they release, **Then** the width stays at the maximum.
4. **Given** a resized sidebar, **When** the app is reopened, **Then** the width is restored.
5. **Given** there are no notes, or the only collection is empty, **When** the person drags the sidebar edge, **Then** it resizes the same way and the empty-state message stays readable at every width.

---

### User Story 6 - Canvas zoom controls and sensitivity (Priority: P2)

The person can zoom the canvas with zoom-in and zoom-out buttons in the center bar, and can set how sharply wheel or pinch zoom responds with a slider in the hamburger menu.

**Why this priority**: Zoom that is too fast or too slow makes the canvas hard to control, and buttons give a precise alternative.

**Independent Test**: Use the center-bar buttons to zoom, move the sensitivity slider and zoom by wheel, and confirm that a higher setting zooms faster.

**Acceptance Scenarios**:

1. **Given** the canvas, **When** the person presses zoom in or zoom out in the center bar, **Then** the view zooms one step around the middle of the view.
2. **Given** the hamburger menu, **When** the person changes the sensitivity slider, **Then** the same wheel movement zooms more or less accordingly.
3. **Given** a chosen sensitivity, **When** the app is reopened, **Then** the setting is kept.
4. **Given** the minimum or maximum zoom, **When** the person presses the matching button, **Then** nothing breaks and the button shows it is at its limit.

---

### User Story 7 - AI diagrams with clean arrow routing (Priority: P2)

When an AI agent draws a diagram on the canvas through MCP, arrows run between the shapes without crossing over or under other shapes, and they meet shapes at their edges rather than overlapping them.

**Why this priority**: Tangled or hidden arrows make generated diagrams hard to read, which defeats their purpose.

**Independent Test**: Have an agent draw a diagram with several connected boxes, including ones that sit between other connected boxes, and check that no arrow crosses an unrelated shape.

**Acceptance Scenarios**:

1. **Given** an agent draws connected shapes, **When** the diagram appears, **Then** no arrow passes over or under any shape other than the two it connects.
2. **Given** an arrow ends at a shape, **When** it is drawn, **Then** it ends at the shape's edge and does not overlap the shape's body.
3. **Given** a direct line would cross another shape, **When** the arrow is drawn, **Then** it bends around that shape.
4. **Given** a layout where no clean path exists, **When** the diagram is drawn, **Then** the result still draws, and the agent is told which arrows could not be routed cleanly.

---

### User Story 8 - AI diagrams use a cohesive palette and library elements (Priority: P3)

Diagrams drawn by an agent use one balanced set of colors that makes different components or sections easy to tell apart, and use suitable icons and elements from the library where they fit.

**Why this priority**: It improves the look and readability of generated diagrams, but they are usable without it.

**Independent Test**: Ask an agent for a diagram with several kinds of components (for example a user, a service, and a database) and check that each kind has its own color from one palette and an appropriate library element where one exists.

**Acceptance Scenarios**:

1. **Given** a diagram with several kinds of components, **When** an agent draws it, **Then** each kind gets a distinct color from one shared palette, with readable text on every fill.
2. **Given** a component for which the library has a suitable element, **When** the agent draws it, **Then** that library element is used.
3. **Given** a component with no suitable library element, **When** the agent draws it, **Then** a plain shape is used instead.
4. **Given** an agent asks which library elements are available, **When** it lists them, **Then** it receives their names so it can choose.

---

### User Story 9 - Library elements as distinct, auto-named groups (Priority: P3)

An element placed from the library stays a group, looks different from a regular group, and is named after the icon or element placed.

**Why this priority**: It helps people tell placed icons from their own groups and removes the need to rename each one.

**Independent Test**: Place a library icon, check it is a group named after the icon with its own style, then ungroup it and confirm it behaves like any group.

**Acceptance Scenarios**:

1. **Given** the person places a library element, **When** it lands on the canvas, **Then** it is a group named after that element.
2. **Given** a library group and a regular group, **When** both are shown, **Then** they are visibly different.
3. **Given** a library group, **When** the person ungroups, moves, or deletes it, **Then** it behaves like any other group.

---

### User Story 10 - Canvas Templates section collapsed by default (Priority: P3)

The Templates section in the canvas is collapsed when opened and expands when the person toggles it.

**Why this priority**: A small clean-up that gives the canvas panel more room.

**Independent Test**: Open the canvas and see Templates collapsed; toggle it to expand and collapse it.

**Acceptance Scenarios**:

1. **Given** the canvas panel is opened, **When** it first appears, **Then** the Templates section is collapsed.
2. **Given** it is collapsed, **When** the person toggles it, **Then** it expands, and toggling again collapses it.

---

### User Story 11 - One-line linked note reference (Priority: P3)

The "notes linked" message is replaced by a single line that shows the linked note's title.

**Why this priority**: A single line takes less space and says which note is linked.

**Independent Test**: Link a note and see one line with its title; link several and see the first title with a count.

**Acceptance Scenarios**:

1. **Given** a note is linked, **When** the reference is shown, **Then** it is one line containing the linked note's title and the old "notes linked" message is gone.
2. **Given** a very long title, **When** it is shown, **Then** it is cut to one line with an ellipsis, without changing the layout.
3. **Given** several linked notes, **When** the reference is shown, **Then** the first title is shown with a count of the others.
4. **Given** the reference line, **When** the person activates it, **Then** the linked note opens.
5. **Given** the linked note has no title, or has been deleted, **When** the reference is shown, **Then** it reads "Untitled note" or is left out, and is never blank.

---

### Edge Cases

- A sidebar width saved on a large screen is restored on a small window: the width is limited so the notes area stays usable.
- Collections: an existing collection holds both notes and boards, or the data has only one kind of content.
- Collections: the saved data cannot be read; the app must not write over it and must say so.
- A linked note was deleted or has no title: the reference line shows a clear placeholder instead of a blank.
- An urgent task is added with no other tasks present, or is added many times in a row without creating duplicates.
- Tasks with no date, or with the same date, when deciding which are "older".
- Zoom sensitivity at its lowest and highest settings, and pinch zoom on a trackpad.
- Diagrams with a very large number of shapes, shapes placed exactly in line, or arrows between a shape and itself.
- An agent asks for a library element that does not exist.
- A color palette in both light and dark appearance.

## Requirements *(mandatory)*

### Functional Requirements

**Notes page**

- **FR-001**: The person MUST be able to resize the Notes sidebar by dragging its vertical edge, within a defined minimum and maximum width.
- **FR-002**: A widened sidebar MUST be drawn above the notes area (highest stacking level, 999) and MUST NOT move the notes content.
- **FR-003**: The sidebar width MUST be remembered between sessions and MUST be limited to fit a smaller window.
- **FR-004**: The "notes linked" message MUST be removed and replaced by a single-line reference showing the linked note's title, shortened with an ellipsis when too long.
- **FR-005**: When more than one note is linked, the reference MUST show the first title and the count of the others, and activating it MUST open the linked note.

**Collections**

- **FR-006**: Notes collections and Canvas collections MUST be stored and managed independently; creating, renaming, reordering, or deleting a collection on one page MUST NOT change the other. Deleting a collection MUST ask for confirmation first and MUST keep its notes or boards, moving them to an Unsorted area on the same page.
- **FR-007**: Data saved before this change MUST open without loss, with collections migrated so every note and board stays reachable; backups made before this change MUST restore with the same result. Each existing collection MUST be split by content: one holding only notes goes to Notes, one holding only boards goes to Canvas, and a mixed one appears on both pages under the same name, holding only that page's items. A collection that holds nothing MUST stay on Notes.
- **FR-008**: The migration, and the saving of both kinds of collection, MUST be covered by tests, and data that cannot be read MUST NOT be overwritten.

**Canvas**

- **FR-009**: Text typed on the canvas MUST remain unchanged and visible through any zoom action, including zoom during editing.
- **FR-010**: The canvas MUST offer zoom-in and zoom-out buttons in the center bar, each zooming one step around the middle of the view and showing when a limit is reached. The zoom controls already at the bottom left MUST stay.
- **FR-011**: The hamburger menu MUST include a zoom sensitivity slider that changes how strongly wheel and pinch input zoom, and the setting MUST be remembered.
- **FR-012**: An element placed from the library MUST be kept as a group, named after the placed icon or element, and styled so it is visibly different from a regular group, while still ungrouping, moving, and deleting like any group.
- **FR-013**: The Templates section of the canvas MUST be collapsed by default and the person MUST be able to toggle it open and closed.

**Tasks**

- **FR-014**: Adding an urgent task MUST also list it in the main Tasks list with a small "Unplanned" tag, as the same task and not a copy; changes made in either place MUST show in both. Urgent tasks saved by earlier versions MUST be added to the main list once, tagged Unplanned, the first time the data is opened after this change, without creating duplicates on later opens. The backfill MUST run once only, so a backfilled task that is later deleted MUST NOT be created again.
- **FR-015**: The Tasks page MUST collapse older or excess tasks into a labelled group showing how many are hidden, expandable on the same page, with no task deleted or lost. The collapsed group MUST hold all completed tasks, plus any open task beyond the 20 most recent. "Most recent" means by latest activity (the newest log entry, otherwise the creation date). A task completed during the current visit MUST stay where it is until the page is next opened.
- **FR-016**: The collapsed or expanded state of the older-tasks group MUST be remembered, and the group MUST NOT appear when there are few tasks.

**AI and MCP diagrams**

- **FR-017**: Arrows drawn by an agent MUST NOT cross over or under any shape other than the two they connect, and MUST end at the edge of their shapes without overlapping them.
- **FR-018**: When a direct arrow would cross another shape, the arrow MUST route around it; when no clean route exists, the diagram MUST still be drawn using the least-overlapping route, shapes MUST NOT be moved automatically, and the agent MUST be told which arrows are not clean.
- **FR-019**: Diagrams drawn by an agent MUST use one cohesive, readable palette in which different kinds of components or sections get distinct colors, with legible text on every fill in light and dark appearance.
- **FR-020**: An agent MUST be able to list the available library elements and place suitable ones in a diagram, falling back to a plain shape when none fits; library elements placed this way follow FR-012.
- **FR-021**: Library content, names, and colors supplied by an agent MUST be validated before they are stored or drawn, in line with the rule that imported content is untrusted.

### Key Entities

- **Notes Collection**: A named group of notes, owned by the Notes page only.
- **Canvas Collection**: A named group of boards, owned by the Canvas page only, with no link to Notes collections.
- **Task**: A unit of work with a title, status, date, and an "Unplanned" flag set when it was added as urgent.
- **Library Group**: A group on the canvas created by placing a library element; carries the element's name and a style that marks it as library-made.
- **Diagram Palette**: The fixed set of colors, with matching text colors, used for agent-drawn components and sections.
- **Connector**: An arrow between two shapes, with the rule that it avoids all other shapes.
- **Display Preferences**: Remembered personal settings: sidebar width, zoom sensitivity, Templates section state, and older-tasks group state.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In 100% of tested zoom actions (wheel, buttons, pinch; before and during editing), typed canvas text is still present and unchanged afterwards.
- **SC-002**: Creating, renaming, or deleting a collection on one page changes nothing on the other in 100% of tested cases, and every note and board from earlier saved data and backups remains reachable after the change.
- **SC-003**: An urgent task appears exactly once in the main Tasks list, with the Unplanned tag, in 100% of tested cases.
- **SC-004**: With 200 tasks, the Tasks page first shows only the recent group, and a person can reach any older task within two actions.
- **SC-005**: A person can widen the Notes sidebar to its maximum in one drag, and the width is restored on the next visit.
- **SC-006**: A person can zoom the canvas from the center bar and adjust sensitivity from the menu without leaving the canvas, and a higher setting visibly zooms faster than a lower one.
- **SC-007**: In a set of at least 10 sample agent-drawn diagrams, no arrow crosses an unrelated shape, and arrows that cannot be routed cleanly are reported in 100% of such cases.
- **SC-008**: In the same sample diagrams, every kind of component has its own color and all text meets a readable contrast level in both light and dark appearance. Text on every fill has a contrast ratio of at least 4.5 to 1.
- **SC-009**: When the library has a matching element for a requested component, agents use it in at least 90% of sample diagrams.
- **SC-010**: At least 9 of 10 first-time users can tell a library group from a regular group on the canvas without being told.

## Assumptions

- This is a bundle of 12 related improvements to the existing Notes, Canvas, and Tasks pages and the agent access feature (spec 005); each user story can be built and tested alone.
- Collections today are shared between Notes and Canvas. They are split by content on first open after this change (see FR-007), and nothing may be lost.
- Tasks in the older group (see FR-015) are hidden only from view and never deleted.
- The sidebar has a default width, a minimum around the default, and a maximum of roughly half the window; exact numbers are chosen at planning.
- Zoom sensitivity has a sensible default so people who never open the slider see no change from today.
- Personal display settings are stored locally with the rest of the app's data; nothing is sent anywhere.
- The diagram palette is a fixed set of about 6 to 8 colors; people editing the diagram afterwards can still recolor anything.
- Agent-drawn diagrams use only elements from the app's own bundled library, never content from outside.
- Existing agent access behaviour (spec 005) stays as is except for the routing, palette, and library changes above.
- Constitution rules apply: no data loss, offline and private operation, imported or agent-supplied content treated as untrusted, and tests with any change to saving or migration.
- The exact place of the "notes linked" message is confirmed in the running app before US11 is built (tasks.md T003); the one-line reference replaces whichever count or message shows linked notes there.

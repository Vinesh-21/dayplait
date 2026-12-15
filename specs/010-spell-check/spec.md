# Feature Specification: Spell Check

**Feature Branch**: `claude/dreamy-lovelace-696yyo`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "Spell check (feature): Enable spell check where users type prose: notes, doubts and answers, canvas text, tasks and reminder titles. Skip code and technical fields."

## Clarifications

### Session 2026-12-15

- Q: Should people be able to turn spell checking off? → A: Yes: one setting in Settings, on by default, applying to every page.
- Q: Where do spelling suggestions appear in a note, where right-click opens the block menu? → A: The block menu stays on right-click; Shift + right-click shows the computer's menu with suggestions, and Settings and the usage guide say so.
- Q: Should the assistant chat box and quick capture be spell checked? → A: Yes, both.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Misspelled words are marked while writing notes (Priority: P1)

A person writes in a note and sees misspelled words marked, so they can fix them before sharing or exporting.

**Why this priority**: Notes hold the most prose, so this is where mistakes are most visible and most costly.

**Independent Test**: Type a misspelled word in a note: it is marked, and the usual correction choices appear.

**Acceptance Scenarios**:

1. **Given** a note being edited, **When** the person types a misspelled word, **Then** it is marked as misspelled.
2. **Given** a marked word, **When** the person asks for corrections, **Then** suggestions and an "add to dictionary" choice are offered.
3. **Given** a code block or inline code in a note, **When** it contains unusual words, **Then** nothing in it is marked.

---

### User Story 2 - Doubts and answers (Priority: P1)

A person writing a doubt, an answer to one, a nudge message or a note on one gets misspellings marked.

**Independent Test**: Type a misspelled word into the new doubt box and the answer box: both mark it.

**Acceptance Scenarios**:

1. **Given** the new doubt box, the doubt edit box and the answer box, **When** a word is misspelled, **Then** it is marked.
2. **Given** the "ask whom" field holding names, **When** names are typed, **Then** they are not marked.

---

### User Story 3 - Task titles and descriptions (Priority: P2)

Task titles, descriptions, sub task text and progress log text are spell checked. Task numbers, links and date fields are not.

**Independent Test**: Type a misspelled word in a task title and description: both mark it. Type an odd link: it is not marked.

**Acceptance Scenarios**:

1. **Given** a task title, description, sub task or log entry, **When** a word is misspelled, **Then** it is marked.
2. **Given** a link field, a task number or a date, **When** anything is typed, **Then** nothing is marked.

---

### User Story 4 - Text on the canvas (Priority: P2)

Text typed into shapes, sticky notes and text objects on a board is spell checked while editing. Code objects, diagram source and technical fields are not.

**Independent Test**: Add a text object, type a misspelled word: it is marked. Open a code object and type the same: it is not.

**Acceptance Scenarios**:

1. **Given** a text, shape or sticky note being edited, **When** a word is misspelled, **Then** it is marked.
2. **Given** a code object or diagram source, **When** it is edited, **Then** nothing is marked.
3. **Given** board names, collection names, search boxes and size or number fields, **When** typed in, **Then** nothing is marked.

---

### User Story 5 - Reminder titles (Priority: P3, reserved)

When reminders exist, their titles are spell checked. Reminders do not exist in the app yet, so this is a rule for when they arrive, not something to build or test now.

**Independent Test**: Not testable until reminders exist.

**Acceptance Scenarios**:

1. **Given** a reminder title being typed, **When** reminders exist, **Then** misspellings are marked.

---

### Edge Cases

- A person's own names, product names and abbreviations: they can be added to the dictionary, and the choice persists.
- Text in another language: marked or not according to the language the computer is set to check.
- A very long note: typing must stay smooth.
- Pasted text, imported Markdown and text brought in by an assistant: marked the same way once shown.
- Exported or saved text must be unchanged: marking never edits the text.
- A computer or window where spell checking is unavailable: the app works as before, with no error.
- The setting is turned off while a note is open: marks disappear straight away, without reopening the page; turning it on brings them back.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Misspelled words MUST be marked while typing in notes, doubts (new, edit, answer, nudge text), tasks (title, description, sub tasks, log text), canvas text, shape and sticky note text, quick capture, and the assistant chat box.
- **FR-002**: Reminder titles MUST be spell checked when reminders exist.
- **FR-003**: Code blocks, inline code, code objects, diagram source, links, task numbers, dates, names of people, board and collection names, search and filter boxes, file names, and number or size fields MUST NOT be marked.
- **FR-004**: The person MUST be able to choose a suggested correction, ignore a word, or add it to a dictionary, as they can in other apps on their computer. In a note, where right-click opens the block menu, Shift + right-click MUST show the computer's menu, and Settings and the usage guide MUST say so.
- **FR-005**: Words added to the dictionary MUST be remembered.
- **FR-006**: Marking MUST NOT change stored, exported or backed-up text, and MUST NOT slow typing noticeably.
- **FR-007**: Spell checking MUST work offline and MUST NOT send the person's text to any other service.
- **FR-008**: The app MUST work as before where spell checking is unavailable.
- **FR-009**: The language checked MUST follow the person's computer setting.
- **FR-010**: Settings MUST have one labelled on/off choice for spell checking, on by default, that applies to every page and is remembered after the app is restarted. Turning it off marks nothing anywhere; turning it on does not need a restart.

### Key Entities

- **Prose field**: any place the person writes sentences: a note, a doubt, an answer, a task text, a canvas text.
- **Technical field**: any place the person writes code, a link, an id, a name or a number; never spell checked.
- **Personal dictionary**: words the person has told the app to accept.
- **Spell check setting**: on or off for the whole app; on unless the person turns it off.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A misspelled word typed in each prose field listed in FR-001 is marked within 1 second.
- **SC-002**: 0 marks appear in any technical field listed in FR-003.
- **SC-003**: In a note of 20,000 words, the time from pressing a key to seeing the letter is within 20% of the time with spell checking off.
- **SC-004**: A word added to the dictionary is not marked again after the app is restarted.
- **SC-005**: Saved, exported and backed-up text is identical with and without spell checking.
- **SC-006**: No text leaves the computer because of spell checking.
- **SC-007**: With the setting off, 0 marks appear anywhere; the choice is the same after a restart.

## Assumptions

- Spell checking uses the checker that comes with the person's computer or window, not a dictionary shipped with the app; its languages and its personal dictionary follow the computer's.
- Where the computer offers no checker, nothing is marked and nothing breaks.
- Reminders are not built; their rule is reserved, as for the Archive.
- One setting turns spell checking off for the whole app; per-page switches are not needed.

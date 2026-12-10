# Feature Specification: Agent Access

**Feature Branch**: `005-agent-access`

**Created**: 2026-12-10

**Status**: Draft

**Input**: User description: "Expose each and every functionality of Dayplait so that other agents and harnesses (GitHub Copilot, Antigravity, Gemini CLI, Claude Code) can use Dayplait from their chat. On the canvas in particular: when the user describes something, for example an application flow or an architecture, the agent should be able to draw it."

## Clarifications

### Session 2026-12-10

- Q: What counts as one agent "session" for the restore point? → A: One copy per burst of work, made before the first agent change after 30 minutes without any agent change.
- Q: How can an agent's deletion of a single item be undone? → A: Deleted items go to a "recently deleted" list for 30 days, from which the person can restore them; agents never need confirmation.
- Q: How does Dayplait know a request comes from an assistant the person set up? → A: A secret access key made in Settings and pasted into each assistant's setup; requests without it are refused, and making a new key cuts off every assistant.
- Q: Can some data be kept out of agents' sight? → A: Yes, with one switch per page in Settings (Today, Tasks, Doubts, Notes, Canvas, Review). A page that is off is invisible to agents.
- Q: Where do agent-drawn boards go, and how are they told apart? → A: Into an "Agent diagrams" collection, created the first time an agent draws something, with each board named from its title and marked as drawn by an agent. The person can move a board out of the collection like any other.

### Changes made during planning, 2026-12-10

- Deleting a note or collection and linking or unlinking a task are human-only, because the constitution's Notes rules 4 and 11 require a confirmation or picker an agent cannot give. Recently deleted therefore covers tasks, plan items, questions and boards.
- Boards and pictures are returned and exported as SVG in this release; PNG stays in the app.
- FR-036 now says unsaved text that cannot be applied is kept in a backup and the person is told, matching how the app treats any change made elsewhere.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Describe a flow or architecture and get a diagram on the canvas (Priority: P1)

A person is working in an agent chat and writes, for example, "draw the checkout flow: the cart goes to a login check; if the user is logged in it goes to payment, otherwise to sign-in, then back to payment; payment ends in an order confirmation". The agent creates a new board in Dayplait containing that diagram. The shapes are neatly arranged, the labels fit inside them, nothing overlaps, and the arrows are attached to the shapes. The person opens Dayplait and finds a diagram they can read at once and keep editing by hand.

**Why this priority**: This is the headline use of the feature and the one the person asked for by name. It also exercises the whole path from chat to canvas, so it proves the idea on its own.

**Independent Test**: Give an agent a written description of a flow of about ten steps with one decision. Open the resulting board and check that every described step and connection is present, labelled and readable, that nothing overlaps, and that dragging a shape keeps its arrows attached.

**Acceptance Scenarios**:

1. **Given** an agent connected to Dayplait, **When** it is given a description of a flow with steps, a yes/no decision and labelled arrows, **Then** a new board appears with one shape per step, a decision shape for the decision, and labelled arrows matching the description.
2. **Given** a description of an architecture with grouped parts (for example Frontend, API and Data), **When** the agent draws it, **Then** each group is shown as a visible container holding its parts, and connections between parts in different groups are drawn between those parts.
3. **Given** a diagram the agent has just drawn, **When** the person moves, resizes or retypes a shape by hand, **Then** its arrows stay attached and follow it, exactly as on any board they drew themselves.
4. **Given** a diagram with long labels, **When** it is drawn, **Then** every label is fully readable inside its shape without being cut off or running over its neighbours.
5. **Given** an agent draws its first diagram, **When** the person opens the canvas, **Then** the board is in an "Agent diagrams" collection, named from its title, and marked as drawn by an agent. The person's own boards are unchanged.
6. **Given** the same description sent twice, **When** the agent draws it both times, **Then** the result is two separate boards and no existing board is changed.

---

### User Story 2 - Read what is in Dayplait from an agent chat (Priority: P1)

A person asks their agent "what is on my plate today?", "which tasks are blocked and why?", "who am I still waiting on?", "what did I note about the payment service?" or "draft my standup". The agent answers from the person's real Dayplait data: today's plan, tasks with their dates, progress logs and blocked reasons, open questions grouped by person, notes, and the weekly review and standup draft.

**Why this priority**: Reading is the safest and most broadly useful ability. It lets any agent work with the person's real context, and it needs no write permission.

**Independent Test**: With a data file holding tasks, doubts, notes and day logs, ask an agent each of the questions above and compare each answer with what the matching Dayplait page shows.

**Acceptance Scenarios**:

1. **Given** a data file with tasks in several states, **When** the agent asks for tasks that are blocked, **Then** it receives exactly the tasks the Tasks page shows as blocked, each with its reason.
2. **Given** open questions to several people, **When** the agent asks who the person is waiting on, **Then** the questions are grouped by person as on the Doubts page, with how long each has been waiting.
3. **Given** notes with tags and links, **When** the agent searches by a word or a tag, **Then** it receives the matching notes with their text and links.
   - **Empty states** (Notes rule 10): **Given** no notes at all, **When** the agent searches or asks for the notes tree, **Then** it receives an empty list and a plain sentence saying there are no notes, not an error. **Given** an empty collection, **When** the agent lists it, **Then** it receives an empty list for that collection. **Given** a note with no text, **When** the agent reads it, **Then** it receives the title and an empty body.
4. **Given** a week of activity, **When** the agent asks for the weekly review or the standup draft, **Then** the figures and wording match what Review shows.

---

### User Story 3 - Change Dayplait from an agent chat, under the same rules as the app (Priority: P2)

A person tells their agent "add a task to review the API contract, due Friday", "mark TASK-112 blocked because we are waiting on legal", "log that I finished the migration", "ask Priya about the staging key" or "add a note summarising this meeting". The agent makes the change in Dayplait. The change follows the same rules as the same action in the app: task numbers continue the sequence, a blocked task must have a reason, and unfinished plan items carry over to the next day.

**Why this priority**: Writing turns Dayplait from something an agent can look at into something it can work with. It depends on the read ability and on the safety rules in User Story 4, so it follows them.

**Independent Test**: Ask an agent to perform one change on each page (Today, Tasks, Doubts, Notes, Review). Check that each shows up in the app as if made by hand, and that an attempt to break a rule (blocking a task without a reason) is refused with a plain explanation.

**Acceptance Scenarios**:

1. **Given** agent writing is allowed, **When** the agent adds a task, **Then** it receives the next task number and the task appears on the Tasks page and on the board.
2. **Given** a task, **When** the agent marks it blocked without a reason, **Then** the change is refused and the agent is told a reason is required.
3. **Given** a plan item left unfinished yesterday, **When** the agent reads today's plan, **Then** it sees the item carried over, the same as the person would.
4. **Given** a note, **When** the agent appends text to it, **Then** the note keeps its existing content, formatting, tags and links.
5. **Given** the agent attempts an action the person has not allowed, **When** it makes the request, **Then** the request is refused with a message saying which permission is missing, and nothing changes.

---

### User Story 4 - Stay in control: off by default, clear permissions, nothing lost (Priority: P2)

A person who does not want any of this never has it. A person who does want it turns agent access on in Settings, chooses whether agents may only read or may also change things, and can see what agents did. If an agent makes a mistake, the person can get back to how things were. Actions that could wipe or replace the whole record (delete everything, restore a backup, change the storage folder, replace the data file) can never be done by an agent.

**Why this priority**: The app's promises are that it keeps data safe and sends it nowhere. This story protects both, and the writing ability must not ship without it.

**Independent Test**: With agent access never enabled, confirm no agent can read or change anything. Enable read-only access and confirm writes are refused. Enable writing, let an agent change several things, then use the restore point to return to the earlier state. Try each human-only action from an agent and confirm each is refused.

**Acceptance Scenarios**:

1. **Given** a fresh install or an upgrade from an earlier version, **When** the person has not enabled agent access, **Then** no agent can read or change anything through Dayplait's agent interface.
2. **Given** agent access set to read-only, **When** an agent tries to change anything, **Then** the attempt is refused and nothing changes.
3. **Given** writing is allowed, **When** an agent makes a change after at least 30 minutes without any agent change, **Then** a copy of the data is kept first, and the person can restore it from Settings. Further changes within that burst of work share the same copy.
4. **Given** agent access is on, **When** the person opens Settings, **Then** they can see a record of what agents changed, with when and what, and can turn access off at once.
5. **Given** any agent, **When** it asks to delete everything, restore a backup, replace the data file or change the storage folder, **Then** the request is refused and the person is told to do it in the app.
6. **Given** agent access is turned off while an agent is connected, **When** the agent makes its next request, **Then** it is refused and nothing is read or changed.
7. **Given** an assistant that does not have the access key, **When** it makes a request, **Then** the request is refused and nothing is read or changed. After the person makes a new key, assistants still using the old key are refused.
8. **Given** the Notes page is switched off for agents, **When** an agent searches for a word that appears only in a note, **Then** it gets no result and is not told that the note exists.
9. **Given** the app is running with unsaved changes, **When** an agent changes the same data, **Then** neither side's changes are lost: the app's existing protection against changes made elsewhere applies.

---

### User Story 5 - Keep working on a diagram together with the agent (Priority: P2)

A person asks the agent to "add a cache between the API and the database" or "rename Billing to Payments and add a retry arrow back to the queue". The agent changes only the diagram's parts it was asked to, even when the person has since moved shapes by hand, and keeps their layout where it was not asked to change it. The agent can also look at the result, read the diagram back as a list of parts and connections, and spot problems such as overlapping shapes or labels that do not fit, then fix them.

**Why this priority**: A diagram is rarely right the first time. Without this, every change means redrawing from scratch and losing hand edits.

**Independent Test**: Have an agent draw a diagram, move two shapes by hand, then ask the agent to add a part and rename another. Verify the hand-moved shapes stayed where they were and the requested changes are present.

**Acceptance Scenarios**:

1. **Given** a board the agent drew and the person then edited, **When** the agent is asked to read it, **Then** it receives every part, connection, group and label as they now are, including the person's edits.
2. **Given** that board, **When** the agent is asked to add one part and connect it, **Then** the new part appears with its connections and no existing shape moves.
3. **Given** a board, **When** the agent asks for a picture of it, **Then** it receives an image or drawing of the board as the person would see it, so it can check its own work.
4. **Given** a board with shapes that overlap or labels that do not fit, **When** the agent asks for a check, **Then** it receives a list of those problems and where they are.
5. **Given** a board the person drew entirely by hand, **When** the agent is asked to extend it, **Then** it can read what is there and add to it, and a restore point is kept first.

---

### User Story 6 - Draw from diagram text and more kinds of diagram (Priority: P3)

The agent can hand over a diagram in a common text form for diagrams (the kind many assistants already write), and Dayplait draws it. Beyond flows and architectures, it can draw sequence diagrams (who talks to whom, in order) and data-model diagrams (records with their fields and how they relate).

**Why this priority**: It widens what can be drawn and lets agents use the diagram text they already write well, but the first story already delivers the core value.

**Independent Test**: Provide a flowchart, a sequence diagram and a data-model diagram as text and confirm each produces a readable board with all parts present.

**Acceptance Scenarios**:

1. **Given** valid flowchart text, **When** it is imported, **Then** a board appears with the same parts and connections.
2. **Given** a sequence description with four participants and eight messages, **When** it is drawn, **Then** each participant has a vertical line and the messages appear top to bottom in the stated order.
3. **Given** a data-model description with three records and their relations, **When** it is drawn, **Then** each record shows its fields and each relation is drawn between the right records.
4. **Given** diagram text that is invalid or uses something unsupported, **When** it is imported, **Then** nothing is drawn and the agent is told what is wrong and where.

---

### User Story 7 - Agents can find out what they can do, and the person can set up each assistant (Priority: P3)

An agent that connects to Dayplait for the first time can ask what it can do and gets a clear list of abilities with what each needs and returns, without anyone writing instructions for it. The person has a guide in the usage documentation with the steps to connect each of the supported assistants (Claude Code, GitHub Copilot, Gemini CLI, Antigravity), and a command line that does the same things for tools that cannot connect directly.

**Why this priority**: Without it, the abilities exist but few people can use them. It adds no new ability, so it comes last.

**Independent Test**: Follow the guide for each assistant on a clean machine and have each one list its abilities and read today's plan.

**Acceptance Scenarios**:

1. **Given** a newly connected agent, **When** it asks what it can do, **Then** it receives every ability with a plain description, its inputs and its result, and the list matches what the app can do.
2. **Given** the usage guide, **When** the person follows the steps for any listed assistant, **Then** that assistant can read today's plan from Dayplait.
3. **Given** a tool that cannot connect directly, **When** the person uses the command line, **Then** it performs the same reads and, where allowed, the same changes.

---

### Edge Cases

- **Description is vague or empty:** the agent is told what is missing. An empty diagram is never drawn.
- **Diagram has mistakes:** a connection to a part that does not exist, two parts with the same name, or a part with no label. These are reported with the exact fault, and nothing is drawn.
- **Diagram is very large:** at least 200 parts are drawn; beyond a stated limit the agent is told the limit instead of getting a board that cannot be read.
- **Cycles and back-links:** a flow that loops back (retry, sign-in then payment) is drawn clearly, with the loop-back arrow not running through other shapes.
- **Labels with special content:** very long text, other scripts and languages, emoji, and text that looks like markup or an instruction. Labels are shown as plain text and never run or interpreted.
- **Text inside Dayplait that tells the agent what to do:** notes and tasks are returned to agents as content, marked as the person's data and not as instructions to follow.
- **Two writers at once:** an agent and the open app change the same data. The existing rule applies: neither loses work, and the version that was not saved is kept as a backup.
- **Data file damaged or storage folder unavailable:** reads and writes are refused with the same explanation the app gives, and nothing is written.
- **Switched-off page that others link to:** a task linking to a hidden note shows the agent only that a link exists, never the note's title or text.
- **Access key shared by mistake:** the person makes a new key in Settings, and every assistant using the old key is refused from then on.
- **Agent access turned off or the app closed mid-session:** the next request gets a clear answer saying why, and nothing is half-applied.
- **Restoring a deleted item whose number or name is now taken:** the item comes back with a new name or number, and the person is told.
- **A change fails part way:** a multi-step change such as drawing a diagram is applied entirely or not at all.
- **Many requests in a short time:** an agent making many changes shares one restore point per 30-minute burst of work, so it cannot fill the backups or push out the person's daily copies.
- **No notes, an empty collection or an empty note:** reading returns empty results with a plain sentence, never an error; creating the first note, adding to an empty collection and appending to an empty note work like any other.
- **Upgrading from an earlier version:** existing data opens unchanged, and agent access starts off.

## Requirements *(mandatory)*

### Functional Requirements

**Access and control**

- **FR-001**: Agent access through Dayplait's agent interface MUST be off until the person turns it on in Settings, including after an upgrade.
- **FR-002**: The person MUST be able to choose between read-only access and read-and-change access, and to turn access off at once.
- **FR-038**: The person MUST be able to choose, per page (Today, Tasks, Doubts, Notes, Canvas, Review), whether agents can see and change it. A page that is switched off MUST be invisible to agents: its contents are never returned, it is left out of searches and the list of abilities, and anything linked from another page shows only that a link exists.
- **FR-003**: Agent access MUST work only on the person's own computer, and MUST NOT send Dayplait data to any other computer or service. No usage data is collected.
- **FR-037**: Every request to Dayplait's agent interface MUST carry an access key made in Settings, and requests without the right key MUST be refused. The person MUST be able to make a new key at any time, which stops every assistant using the old one. The key MUST NOT be shown in the activity record or returned to agents.
- **FR-004**: Actions that delete or replace the whole record (delete everything, restore a backup, replace a damaged file, change the storage folder, change agent permissions) and actions that the app always confirms with a dialog or a picker (delete a note, delete a collection, link a task to a note, unlink one) MUST be available only to the person in the app, and MUST be refused or not offered when an agent asks.
- **FR-005**: Before an agent makes a change, the system MUST keep a copy of the data that the person can restore from Settings, unless an agent change was made in the last 30 minutes (a burst of work shares one copy). The copy MUST NOT use up the 14 daily copies, and each copy MUST be labelled with its time.
- **FR-006**: Settings MUST show a record of what agents changed, with when and what, so the person can review it.
- **FR-007**: Every refusal MUST say in plain words what was refused and why, and MUST leave the data untouched.

**Reading**

- **FR-008**: Agents MUST be able to read everything the app shows: today's plan and day logs, tasks (with dates, progress logs and blocked reasons), questions grouped by person, notes (with tags and links), the weekly review and the standup draft.
- **FR-009**: Agents MUST be able to search tasks, notes and questions, and to filter tasks by status and date.
- **FR-010**: Text from notes, tasks and the person's other content MUST be returned to the agent as the person's data, clearly separated from the system's own messages.

**Changing**

- **FR-011**: Where changes are allowed, agents MUST be able to do what a person can do on each page, except the actions in FR-004: plan the day, add unplanned work, write the day log, create and update tasks and their progress, add and resolve questions, create and edit notes and templates, and create and edit boards.
- **FR-012**: A change made by an agent MUST follow the same rules as the same change made in the app, including task numbering, the required reason for a blocked task, carry-over of unfinished items, and the validation of imported content.
- **FR-013**: A change made of several steps MUST be applied entirely or not at all.
- **FR-014**: An agent's changes MUST NOT overwrite data that the app has not yet seen or that was changed elsewhere, and MUST NOT lose changes made in the open app (anything that cannot be applied alongside an agent's change is kept in a backup, see FR-036).
- **FR-015**: When an agent deletes a single task, plan item, question or board, the item MUST move to a "recently deleted" list in the app for 30 days, from which the person can restore it. The agent MUST NOT need the person's confirmation, and the deletion MUST appear in the activity record.
- **FR-035**: Agents MUST be able to read and change data while the app is closed, and while it is open.
- **FR-036**: While the app is open, a change made by an agent MUST appear in it within 5 seconds without a restart. If the person has text not yet saved that cannot be applied alongside it, that text MUST be kept in a backup and the person MUST be told.

**Canvas diagrams**

- **FR-016**: An agent MUST be able to create a board from a description of parts, the connections between them and optional groups, without giving any positions or sizes.
- **FR-039**: A board drawn by an agent MUST be put in a collection named "Agent diagrams", created the first time an agent draws something, MUST be named from its title, and MUST show a mark that it was drawn by an agent. The person MUST be able to move it to another collection and remove the mark by editing the board.
- **FR-017**: Each part MUST be able to be a step, a decision, a start or end, a data store, an external system, a note or a block of code or text, and MUST carry a label.
- **FR-018**: Connections MUST support a label and a direction, MUST be attached to their parts so they follow when a part is moved, and MUST avoid running through other parts where an unobstructed route exists.
- **FR-019**: The system MUST arrange parts so that none overlap, there is clear space between neighbouring parts, flow reads in one direction, and each label fits wholly inside its shape.
- **FR-020**: Groups MUST be drawn as visible containers holding their parts, and a part MUST belong to at most one group.
- **FR-021**: The agent MUST be able to choose the flow direction (left to right or top to bottom) and a title for the board.
- **FR-022**: Agents MUST be able to read a board back as a list of parts, connections, groups and labels, including those drawn or edited by hand.
- **FR-023**: Agents MUST be able to add, rename, reconnect and remove parts on an existing board by their name, without moving shapes the agent was not asked to change.
- **FR-024**: Agents MUST be able to get a picture of a board (as an SVG drawing in this release) and a list of problems found on it (overlaps, labels that do not fit, connections through shapes, disconnected parts).
- **FR-025**: Agents MUST be able to add sticky notes, text, code blocks and pictures (PNG, JPEG, GIF or WebP, up to 5 MB) to a board, and to place them near an existing part. A picture that is too large, of another kind, or not a real image MUST be refused with a plain message.
- **FR-026**: Agents MUST be able to export a board as an SVG picture. PNG export stays in the app in this release.
- **FR-027**: Diagram text in a common text form for flowcharts MUST be accepted as an alternative to the part-and-connection description, and invalid or unsupported text MUST be refused with the position of the fault.
- **FR-028**: Sequence diagrams and data-model diagrams MUST be supported after flowcharts and architectures.
- **FR-029**: Diagrams drawn by agents MUST use the app's existing colours, fonts and hand-drawn style, and MUST follow the current light or dark theme.
- **FR-030**: Anything an agent supplies for a diagram (labels, pictures, imported text) MUST be validated or escaped as for any other imported content, and MUST NOT be able to add markup or run code.

**Discovery and setup**

- **FR-031**: An agent MUST be able to ask for the full list of abilities, each with a plain description, what it needs and what it returns, and the list MUST always match what the app can do.
- **FR-032**: Each ability MUST be reachable both from assistants that connect to tools directly and from a command line that prints results in a form programs can read.
- **FR-033**: The usage guide MUST link to setup steps for Claude Code, GitHub Copilot, Gemini CLI and Antigravity (kept in a separate agent guide, `docs/AGENTS.md`), and the change log MUST record the feature.
- **FR-034**: Every page and ability of the app MUST be covered, and a check MUST fail when a function listed in the usage guide has no matching agent ability or a recorded reason for leaving it out. A function that is not yet in the usage guide is caught in review, because the project requires the guide to change with every change in behaviour.

### Key Entities

- **Page switch**: a Settings choice for one page that lets agents see and change it or hides it from them completely.
- **Access key**: a secret made in Settings that an assistant must present with every request, and that the person can replace at any time.
- **Agent connection**: an assistant using Dayplait on the person's computer, with the permission level the person gave (none, read-only, read-and-change).
- **Ability**: one thing an agent can do or read, with a description, inputs and a result.
- **Diagram description**: what an agent supplies to draw a board: a title, a direction, parts, connections and groups.
- **Part**: one item in a diagram, with a stable name, a label and a kind (step, decision, start or end, data store, external system, note, code or text).
- **Connection**: a directed link between two parts, with an optional label.
- **Group**: a named container holding parts.
- **Board**: a canvas page holding shapes; may be drawn by an agent, by hand, or both. A board drawn by an agent is marked as such and kept in the "Agent diagrams" collection until moved.
- **Problem report**: the list of faults found on a board.
- **Recently deleted item**: a task, plan item, question or board deleted by an agent, kept for 30 days and restorable by the person.
- **Restore point**: a copy of the data kept before the first agent change after 30 minutes without any agent change, labelled with its time.
- **Activity record**: one line in the list of what agents changed, with time, kind of change and what it touched.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: From a written description of about ten steps, an agent produces a readable board in under 30 seconds, with no overlapping shapes and no label cut off.
- **SC-002**: In a set of 20 varied sample descriptions (flows, architectures, loops, groups), at least 90% produce a board that needs no manual repositioning to be readable.
- **SC-003**: After a diagram is drawn, moving any shape by hand keeps 100% of its arrows attached.
- **SC-004**: Asking an agent to add or rename one part leaves 100% of the other shapes where they were.
- **SC-005**: Every question in the Today, Tasks, Doubts, Notes and Review pages can be answered by an agent with the same figures the page shows.
- **SC-006**: With agent access off, 0 requests to Dayplait's agent interface read or change data.
- **SC-007**: With read-only access, 0 changes through the agent interface succeed.
- **SC-008**: After any agent session, the person can return to the state before it in under 1 minute.
- **SC-009**: 0 requests to the agent interface succeed at deleting everything, restoring a backup, replacing the data file or changing the storage folder.
- **SC-010**: A person can connect any one of the four named assistants by following the guide in under 10 minutes.
- **SC-011**: Every function on the app's pages is either available to agents or listed with a reason for being left out.
- **SC-012**: No data leaves the person's computer because of this feature, which can be verified by running the app with no network.
- **SC-013**: With the app open, an agent-drawn board appears on screen within 5 seconds with no restart. Anything the person had typed but not saved that could not be applied alongside it is kept in a backup and the person is told (FR-036).

## Assumptions

- Agents run on the same computer as Dayplait. Use from other computers or over a network is out of scope for the first release.
- A standard open protocol for connecting assistants to tools is the main way in, as Claude Code, GitHub Copilot, Gemini CLI and Antigravity all support it. A command line serves the rest.
- The first release covers flowcharts and architecture diagrams (User Story 1). Sequence and data-model diagrams, and diagram text import, follow (User Story 6).
- Freehand drawing, pixel-exact placement and editing of individual pen strokes are out of scope. Agents work with shapes, text, connections and groups.
- Agents may edit any board, including ones drawn by hand, because a restore point is always kept first.
- Agent access settings are kept with the app's other settings, and agent changes use the same data file and the same protections as the app.
- Content from agents is treated as untrusted, in line with how the app treats all imported content.
- The "recently deleted" list is new to the app. In this release it holds only items deleted by agents; items deleted by hand keep today's behaviour.
- No new paid or restrictively licensed component will be shipped. Any new dependency has to meet the project's licence rules and be justified in the change that adds it.
- In this spec "question" means a doubt on the Doubts page, and "plan item" means a row on Today.
- The access key and the switches control which assistants may use Dayplait's agent interface. They are not a wall against a program that can already read the person's files: an assistant with a shell can open the data file directly, and anything that starts the Dayplait program in its windowless mode reaches the same files. The usage guide says so plainly.
- Existing data opens unchanged. Agent access starts off for every existing user.
- Agents work whether or not the Dayplait window is open. When it is closed, changes are saved straight to the person's data and are there the next time the app opens. When it is open, the app takes up an agent's change as it happens, so a new diagram appears on screen without restarting. Decided with the maintainer.

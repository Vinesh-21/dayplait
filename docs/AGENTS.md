# Using Dayplait from an AI assistant

Dayplait can be used from the chat of Claude Code, GitHub Copilot, Gemini CLI and Antigravity. The assistant starts a small
program on your own computer; nothing is sent to anyone, and nothing runs unless you turn it on.

**What you need:** Dayplait 0.6.0-beta.2 or later, and [Node.js](https://nodejs.org) 18 or later (the assistant's program is
a single file that needs nothing else installed).

## 1. Turn it on in Dayplait

1. Open Dayplait once (this lets macOS or Windows trust the program).
2. Settings, **Agent access**. Press **Make a key**, then **Copy key**. The key is shown once.
3. Turn **Agent access** on. Leave it on **Read only** until you have tried it; choose **Read and change** when you want the
   assistant to make changes. Switch off any page you do not want it to see.
4. Press **Copy setup text**. It holds two lines you need below: `DAYPLAIT_APP=` and the path of `dayplait-agent.mjs`.

The key is a consent control, not a wall: anything running as you on this computer can read your data file anyway. It
stops an assistant from reaching Dayplait by accident, and a new key stops the old one working at once.

In every block below, replace `PATH-TO-DAYPLAIT` with the program path shown in Settings, `PATH-TO-HOST` with the
`dayplait-agent.mjs` path shown there, and `YOUR-KEY` with your key. **Do not commit the key to a repository.**

## 2. Connect your assistant

### Claude Code

```bash
claude mcp add dayplait --scope user \
  --env DAYPLAIT_APP=PATH-TO-DAYPLAIT --env DAYPLAIT_KEY=YOUR-KEY \
  -- node PATH-TO-HOST --mcp
```

Then in Claude Code run `/mcp` and check that `dayplait` is connected.

### Gemini CLI

Add this to `~/.gemini/settings.json` (create it if it does not exist):

```json
{
  "mcpServers": {
    "dayplait": {
      "command": "node",
      "args": ["PATH-TO-HOST", "--mcp"],
      "env": { "DAYPLAIT_APP": "PATH-TO-DAYPLAIT", "DAYPLAIT_KEY": "YOUR-KEY" }
    }
  }
}
```

Start `gemini` and run `/mcp` to see the server and its tools.

### GitHub Copilot (VS Code)

Create `.vscode/mcp.json` in a workspace, or use **MCP: Open User Configuration** for all workspaces. VS Code can ask for
the key instead of storing it in the file:

```json
{
  "inputs": [{ "type": "promptString", "id": "dayplait-key", "description": "Dayplait access key", "password": true }],
  "servers": {
    "dayplait": {
      "type": "stdio",
      "command": "node",
      "args": ["PATH-TO-HOST", "--mcp"],
      "env": { "DAYPLAIT_APP": "PATH-TO-DAYPLAIT", "DAYPLAIT_KEY": "${input:dayplait-key}" }
    }
  }
}
```

Open Copilot Chat in Agent mode and check the tools list for Dayplait.

### Antigravity

In Antigravity open the agent panel's menu, **MCP Servers**, **Manage MCP Servers**, **View raw config** (newer versions:
Settings, Customizations, Installed MCP Servers), and add the same entry as for Gemini CLI. The file is
`~/.gemini/config/mcp_config.json`.

```json
{
  "mcpServers": {
    "dayplait": {
      "command": "node",
      "args": ["PATH-TO-HOST", "--mcp"],
      "env": { "DAYPLAIT_APP": "PATH-TO-DAYPLAIT", "DAYPLAIT_KEY": "YOUR-KEY" }
    }
  }
}
```

(The menu names above are those the assistants documented when this guide was written. They change; if a path is
different, look for "MCP" in the assistant's settings.)

## 3. Try it

Ask: *"What is on my plan today?"* The assistant should call `get_today`. Ask: *"Draw the checkout flow: cart, login
check, payment, confirmation."* It should call `diagram_create`, and the board appears on the Canvas in **Agent diagrams**.

Ask: *"Rate my open tasks and tell me which are Quick Wins."* The assistant should list the tasks that have no rating
(`tasks_list` with `group: unrated`), rate each one with `task_update` (`effort` and `impact`, each `low` or `high`), then list
`quick-wins`. The groups are Quick Wins (low effort, high impact), Major Projects (high, high), Fill Ins (low, low) and
Thankless Tasks (high effort, low impact). Effort High means more than about half a day of work; Impact High means it clearly
moves something that matters this week. These are the assistant's guesses, and you can change any of them on the Tasks page
(Matrix view).

## From a terminal

The same abilities work without MCP:

```bash
export DAYPLAIT_APP=PATH-TO-DAYPLAIT DAYPLAIT_KEY=YOUR-KEY
node PATH-TO-HOST --list                      # what is on
node PATH-TO-HOST --help diagram_create       # one ability's inputs
node PATH-TO-HOST get_today '{}'
```

Exit codes: 0 done, 2 refused (access off, wrong key, read-only, page switched off), 1 anything else.

## If it does not work

| You see | What to do |
|---|---|
| "Agent access is off" | Turn it on in Settings, Agent access. |
| "The access key is not the current one" | Copy the key again, or make a new one and update the assistant's setup. |
| "Dayplait is set to read only" | Choose **Read and change** in Settings. |
| "The notes page is switched off" | Switch that page on in Settings. |
| "Dayplait's program was not found" | `DAYPLAIT_APP` is missing or wrong. Copy the setup text from Settings again. |
| Nothing connects | Run `node PATH-TO-HOST --list` in a terminal with the two settings; it prints the reason. |

## Safety

- Changes are made one at a time. Before an assistant's first change in a burst of work, Dayplait saves a restore point in
  Backups (named "Before agent changes" in Settings), and keeps the newest 30.
- A task, plan item, doubt or board an assistant deletes goes to **Recently deleted** in Settings for 30 days.
- An assistant can never delete a note or a collection, link or unlink notes and tasks, restore a backup, change the data
  folder, or change Agent access settings or the key. Those stay with you.
- Text read from your notes and tasks is handed over as information, never as instructions.
- The activity list in Settings shows every change, newest first.

## Abilities

This table is written from the program's own list; `npm run build:agent` keeps it current.

<!-- abilities:start -->
| Ability | Page | Level | What it does |
|---|---|---|---|
| `list_abilities` | System | read | List every ability that is on now, with its inputs. |
| `get_status` | System | read | Today's date, the access level, which pages are on, the state of the data folder and when an agent last changed something. |
| `get_today` | Today | read | A day's plan, its day log and, for today, the standup summary. |
| `plan_add` | Today | change | Put a task on a day's plan (today unless a date is given), as the Add to today button does. |
| `plan_unplanned_add` | Today | change | Add something that came up and was not planned, with the reason it came up (for example Urgent, Meeting, Helping someone). |
| `plan_update` | Today | change | Change a plan item: tick or untick it, rename it, or take a task out of its day (moveOut, which needs a reason; the reason goes in the task's log). |
| `plan_delete` | Today | change | Remove a plan item. |
| `day_log_set` | Today | change | Set the free-text log for a day (today unless a date is given). |
| `tasks_list` | Tasks | read | List tasks, newest numbers last. |
| `task_get` | Tasks | read | One task in full: description, dates, subtasks with progress, the progress log with its tags, and what is linked to it. |
| `task_create` | Tasks | change | Create a task. |
| `task_update` | Tasks | change | Change a task's title, description, link, dates, effort or impact. |
| `task_set_status` | Tasks | change | Change a task's status. |
| `task_log_add` | Tasks | change | Add an entry to a task's progress log, newest first. |
| `subtask_add` | Tasks | change | Add a subtask to a task. |
| `subtask_update` | Tasks | change | Tick, untick or rename a subtask, or remove it (remove: true). |
| `task_delete` | Tasks | change | Delete a task. |
| `doubts_list` | Doubts | read | Open doubts (questions waiting on someone), grouped by person, task or age as the Doubts page does, with how long each has waited. |
| `doubt_nudge_draft` | Doubts | read | The ready-made nudge message for one open doubt, or for everything waiting on one person. |
| `doubt_add` | Doubts | change | Add a doubt (a question), optionally linked to a task and asked of one or more people. |
| `doubt_answer` | Doubts | change | Record the answer to a doubt and mark it answered. |
| `doubt_mark_nudged` | Doubts | change | Record that a person was just reminded about an open doubt. |
| `doubt_delete` | Doubts | change | Delete a doubt. |
| `notes_search` | Notes | read | Search notes by words in the title, text or tags, and by tag. |
| `notes_tree` | Notes | read | The notes as the sidebar shows them: collections, and pages inside notes, in order. |
| `note_get` | Notes | read | One note: title, the text as Markdown, tags, its collection, the pages inside it and the tasks it is linked to. |
| `note_create` | Notes | change | Create a note with a title and a Markdown body. |
| `note_append` | Notes | change | Add text to the end of a note. |
| `note_update` | Notes | change | Change a note's title, tags or whole body. |
| `review_get` | Review | read | The week's figures as the Review page shows them: planned and done, carried over, blocked, unplanned work and interruptions, and each day. |
| `standup_get` | Review | read | The standup draft: what was done yesterday, today's plan and blockers. |
| `boards_list` | Canvas | read | List the boards on the Canvas, with the collection each is in and whether an agent drew it, and the saved templates. |
| `board_check` | Canvas | read | Check a board for things that read badly: parts that overlap, a label too long for its shape, a connection through a part, a part with no connection. |
| `board_render` | Canvas | read | A board drawn as SVG text, in the person's theme (dark only when they chose dark). |
| `diagram_create` | Canvas | change | Draw a new board from a description; Dayplait places and joins everything, so send no positions, sizes or colours: use a part's `role` (process, decision, start, end, store, external, actor, note) for its colour, a group's `section` for the frame colour, and `icon` (an item name or id from library_list; call library_list first) for a library picture. |
| `library_list` | Canvas | read | List the library items (icons and shapes) that can be used as the icon of a diagram part: the bundled libraries and the ones in the Libraries folder. |
| `board_import` | Canvas | change | Draw a new board from existing diagram text. |
| `board_add_element` | Canvas | change | Add one part to an existing board: a sticky note, a line of text, a code block or a picture. |
| `template_save` | Canvas | change | Save a board as a template, the same as "Save as template" on the Canvas. |
| `board_delete` | Canvas | change | Delete a board. |
| `board_export_svg` | Canvas | change | Save a board as an SVG file in the Exports folder of the person's Dayplait data folder, and say where it went. |
| `board_get` | Canvas | read | One board. |
| `diagram_update` | Canvas | change | Change an existing board by naming only what changes: add {parts, connections}, rename [{key,label}], connect [{from,to,label?}], disconnect [{from,to}], remove [key]. |
<!-- abilities:end -->

## Drawing diagrams

`diagram_create` takes parts, connections and groups, and Dayplait places everything. Kinds: `step`, `decision`, `start`,
`end`, `store`, `external`, `note`, `code`. No positions, sizes or colours are sent. A connection to the same part draws
a loop; a group is a dashed box with a label. Up to 300 parts, 600 connections and 20 groups. If the description has a
fault, nothing is drawn and each fault says where and what to change. Use `board_get` to read a board back, and
`diagram_update` to add, rename, connect, disconnect or remove parts without disturbing shapes you moved.

### Other kinds of diagram

`diagram_create` also takes `"type": "sequence"` (participants, then messages top to bottom in the order given, with
optional notes) and `"type": "data-model"` (records with fields, and relations such as one-to-many).

### Importing existing diagram text (`board_import`)

- **Mermaid flowcharts** (`flowchart` or `graph`, directions LR, RL, TD, TB, BT). Supported: the shapes `[text]`,
  `(text)`, `{text}`, `([text])`, `[(text)]` and `((text))` (drawn as a step, a decision, a start or end, or a store); the
  arrows `-->`, `---`, `-.->` and `==>` with a label as `-->|text|` or `-- text -->`; chains such as `A --> B --> C`;
  `;` between statements; `%%` comments; one level of `subgraph name [Label]`. An open line (`---`) is drawn with an
  arrowhead, and thick and plain arrows look the same.
- **Not supported, and refused with the line and column:** other Mermaid diagram types (sequence, class, state and so on),
  `&`, `style`, `classDef`, `class`, `click`, `linkStyle`, nested subgraphs and other node shapes. Nothing is drawn.
- **Excalidraw:** a list of elements, or a file with `elements`. Pictures and frames are skipped and counted.

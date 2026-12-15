# Using Dayplait

This guide goes through the app page by page. The pictures use made-up sample data. For each part it says **when you would use it**, what its buttons do and **where it connects** to other pages.

- [First start](#first-start)
- [How the pages fit together](#how-the-pages-fit-together)
- [On every page](#on-every-page)
- [Today](#today) · [Tasks](#tasks) · [Doubts](#doubts) · [Notes](#notes) · [Canvas](#canvas) · [Assistant](#assistant) · [Review](#review) · [Settings](#settings)
- [Daily routines](#daily-routines)
- [When something goes wrong](#when-something-goes-wrong)

## First start

The desktop app asks where to keep your data. Everything is stored in one file, `dayplait-data.json`, in that folder.

![The first-start screen asking where to keep your data](images/first-start.png)

| Button | Use it when |
|---|---|
| **Choose folder…** | You want the data in a synced or backed-up place such as iCloud Drive or Dropbox. |
| **Use the default location** | You just want to start. You can move it later in [Settings](#settings). |

A new workspace starts empty. A good first step is to add two or three tasks on the [Tasks](#tasks) page, then pull them into [Today](#today).

## How the pages fit together

**Tasks are the centre.** A task can have a place in a day's plan, progress log entries, doubts, notes and canvas boards. Each task gets a number such as `TASK-101`, and a number is never reused.

```mermaid
flowchart LR
  Capture([Quick capture]) --> Tasks
  Capture --> Doubts
  Capture --> Notes
  Capture --> Today
  Tasks -- Add to today --> Today
  Today -- tick off --> Tasks
  Tasks <--> Doubts
  Tasks <--> Notes
  Tasks <--> Canvas
  Today --> Review
  Doubts --> Today
  Notes --> Today
```

| When you… | …this also happens |
|---|---|
| Tick a task's plan item on Today | The task becomes **Done**. Unticking it makes it **In progress** again. |
| Set a task to **Done** on Tasks | Its plan items for today and later are ticked. Past days keep their own record. |
| Mark a task **Blocked** | You must give a reason. It is saved in the task's progress log and appears under Blockers in the standup. |
| Take a task out of today's plan | You must give a reason, saved in the task's progress log. |
| Leave a plan item unfinished | It appears on the next day marked **Carried over**. The earlier day still shows it as not done. |
| Add a doubt and name a person | It appears under that person on Doubts, in **Waiting on** on Today and in the standup's blockers. |
| Link a board or note to a task | It appears on that task. |
| Delete a task | Its progress log is deleted and it leaves today's plan. Its doubts, notes and boards are kept, without the link. Past days keep their record. |

## On every page

### Sidebar

| Button | What it does | Use it when |
|---|---|---|
| Page names | Opens that page. | |
| **Collapse sidebar** (icon beside the name) | Shrinks the sidebar to icons. Hover an icon to see its name. The choice is remembered. | You want more room, especially on the canvas. |
| **Quick capture** (`Ctrl`/`Cmd` + `K`) | Opens a small form without leaving the page. | Something comes up and you want to record it before you forget. |
| **Search** (`Ctrl`/`Cmd` + `Shift` + `F`) | Searches the whole workspace. | You remember a word but not where you wrote it. |
| **Dark mode** / **Light mode** | Switches the theme. | |

On a narrow window the sidebar becomes a bar along the top.

![The sidebar collapsed to icons](images/sidebar-collapsed.png)

### Quick capture

Pick what you are recording, type it and press **Add**. The window stays open so you can add several in a row.

![Quick capture with a doubt being added](images/quick-capture.png)

| Kind | Extra fields | Where it goes | Typical use |
|---|---|---|---|
| **Doubt** | Ask whom, Task, Learning question | Doubts | "I need to ask Ravi about this." |
| **Note** | Task | Notes | An idea or detail to write up later. |
| **Progress log** | Task (required) | That task's progress log | "Found the cause of the bug." |
| **Unplanned** | Reason | Today's plan, marked Unplanned | An urgent request interrupted you. |
| **Task** | | Tasks, in To do | New work to schedule later. |

### Search

Searches task titles and descriptions, progress logs, doubts and answers, notes and their tags, and canvas board names and text. Selecting a result opens that page on that item. A doubt linked to a task opens the task. Up to 12 results are shown.

![Search results across tasks, doubts, notes and boards](images/search.png)

## Today

**Use it for:** deciding what to do today, keeping track of what actually happened, and preparing your standup.

![The Today page with the day's plan, waiting-on list and standup summary](images/today.png)

### Today's plan

| Control | What it does |
|---|---|
| Checkbox | Marks the item done. For a task, the task is marked Done too. |
| Label beside the title | The task number or the reason for unplanned work, with the task's date if it has one. |
| Coloured tag | **Done**, **Unplanned**, **Carried over**, or the task's status. |
| **Move…** | Opens **Move up**, **Move down**, **Move to top** and **Move to bottom**, so the most important work is on top. You can also drag a row, or press `Alt` + `Up` / `Down` on it. |
| **✕** | For a task: moves it out of today. You must give a reason (type one or pick a suggested one). It is saved in the task's progress log as **Moved out of today**. For unplanned work: removes it after asking you to confirm. |
| **Fill from in-progress tasks** (top of page) | Adds every task that is In progress and not yet planned. Use it as a quick start to the day. |

### Add to today
An urgent item added here is also added to **Tasks**, tagged **Unplanned**, so it is counted and tracked like any other task. Items added before this change get their task the first time you open the app after updating.

- **A task button:** click any open task to plan it.
- **What came up + Reason + Add unplanned:** record work that was not planned (urgent bug, meeting, helping someone, other). These reasons are counted on [Review](#review), which shows what keeps interrupting you.

### Day log
Free text for today: what happened and what to remember. It is saved as you type. Earlier days' logs are shown day by day on [Review](#review) and included in both exports.

### Waiting on
**Use case:** see at a glance who owes you an answer. One card per person with open doubts, showing how many and how old the oldest is. **Nudge** appears when a question has waited two days or more. Selecting a card opens [Doubts](#doubts).

### Standup summary

| Button | What it does |
|---|---|
| **Generate** | Writes **Yesterday** (what you finished and logged on your last active day), **Today** (unticked plan items) and **Blockers** (blocked tasks with their reason, and doubts waiting on someone). |
| **⋯ → Copy to clipboard** | Copies the text, ready to paste into your team chat. |

You can edit the text before copying it.

![A generated standup summary and the day log](images/today-standup.png)

### Recent notes
Your three most recently changed notes. Selecting one opens it on [Notes](#notes).

## Tasks

**Use it for:** everything about a piece of work, from the first idea to done. Switch between **Board** and **List** at the top.

### Matrix view
**Use it for:** deciding what to do first. Rate a task's **Effort** and **Impact** (each Low or High; both are optional) and it lands in one of four boxes: **Quick Wins** (low effort, high impact), **Major Projects** (high, high), **Fill Ins** (low, low) and **Thankless Tasks** (high effort, low impact). Tasks missing either rating wait in **Unrated**.

Effort High means more than about half a day of work. Impact High means it clearly moves something that matters this week. These are your judgement; change them any time.

| Control | What it does |
|---|---|
| **Effort** and **Impact** on a card or on the task page | Set a rating. Clearing one returns the task to Unrated. |
| Drag a card onto a box | Sets both ratings. Dropping on **Unrated** clears them. |
| **Move to** on a card | The same as a drop, from the keyboard or by touch; it says where the task went. |
| **Show finished tasks** | Includes done tasks, shown faded. |

On **Today**, the **Add to today** list shows Quick Wins first, then Major Projects, Fill Ins, Thankless Tasks and unrated tasks, with each task's group beside it. **Review** shows how many tasks you finished this week in each group. An assistant connected through Agent access can rate tasks and list them by group.

### Board view
Finished tasks, and open ones beyond the 20 most recent, are tucked into an **Older tasks (N)** button below the board. Open it to see them in the same form; it stays open or closed as you left it. A task you finish while the page is open stays where you dropped it until you open the page again. A card with linked notes shows one line, **↗** and the first note's title (**+N** for more); click it to open that note.

**Use case:** see the state of all your work at once.

| Control | What it does |
|---|---|
| **New task title + Add** | Creates a task in To do. |
| Columns | **To do**, **In progress**, **Blocked**, **Done**, with a count. |
| Drag a card | Changes its status. Dropping it on Blocked asks for the reason. |
| **Move to** on a card | Opens the columns, so a card moves without dragging (touch and keyboard). A focused card also moves one column with `Left` and `Right`. |
| **Open** | Shows the task in List view with all its details. |

A card also shows its date and whether it is **overdue**, how many subtasks are done, and how many linked notes, open doubts and boards it has. Moving a task to **Done** while it has open subtasks asks whether to tick them. Each status change is written to the task's progress log with a tag (Started, Blocked, Unblocked, Done, Reopened, Moved out of today or Progress).

**Subtasks:** open a task and add subtasks under **Subtasks**. Tick, edit or remove each one.

![The task board with four status columns](images/tasks-board.png)

### List view
**Use case:** work on one task and keep its history. Pick a task on the left.

![One task with its status, dates and working notes](images/tasks-list.png)

**Details**

| Control | What it does |
|---|---|
| **Task title**, **Status** | Edit them directly. |
| **Link** | Keep the ticket number or web address with the task. |
| **No date / Date / Range** | Give a due date or a period. A label shows Overdue, Due today, Ends today, Starts tomorrow, Due tomorrow or In progress window. |
| **Working notes** | What the task is and what you have tried. |
| **Add to today** / **Move out of today's plan** | Plans or unplans it. Moving out asks for a reason. |
| **Delete task** | Deletes it after asking. See [what is kept](#how-the-pages-fit-together). |

**Progress log.** **Use case:** a dated record you can reread in a week, or quote in a standup or review. Type an update and press **Log progress**. Writing `#TASK-123` makes a link to that task. The **✕** deletes an entry.

**Doubts on this task.** **Use case:** keep open questions next to the work they hold up. Add a doubt, who to ask (separate names with commas) and whether it is a **Learning** question. **Mark answered** or **Reopen** changes its state. The same doubt appears on [Doubts](#doubts), where you can record the answer.

**Canvas boards.** Boards linked to this task, each with **Open board**. Link a board from the Boards panel on the [Canvas](#canvas).

**Notes and details.** **Use case:** keep references for this task. They use the same editor as the [Notes](#notes) page.

![A task's notes, shown formatted](images/tasks-notes.png)

| Control | What it does |
|---|---|
| **Note title**, details and **Add note** | Writes a new note for this task. It is saved when you press **Add note**. |
| A note | Click it, or press `Enter` on it, to edit it where it is. To-dos can be ticked and links followed without editing. |
| Dropping a picture on a note | Adds it to that note. |
| **Open in library** | Shows the note on [Notes](#notes). |
| **Delete** | Removes the note after asking. |

## Archive

Archive sets things aside without deleting them. Use **Archive** on a task, a plan entry, a doubt, a note, a board, or a collection of notes or boards. It leaves its page, and a message offers **Undo**.

The **Archive** page (in the sidebar) lists what you have set aside, grouped by type. Type in the search box to find something. **Restore** puts it back where it was; if its collection or parent page is gone, it goes to the top level or Unsorted and you are told. **Delete permanently** asks first, and offers Undo.

A note is archived with the pages inside it, and a collection with the notes or boards in it. Restoring any one of them brings the whole group back.

## Doubts

**Use case:** questions you are waiting on, so none is forgotten and you know whom to chase.

![Doubts grouped by person, with a nudge message ready to copy](images/doubts.png)

### Adding a doubt
**Write the doubt**, optionally **Ask whom** (one or several names), a **Task**, and **Learning** for things you want to understand rather than things blocking you. Press **Add doubt**.

### Filters
- **Group by Person / Task / Age:** how the open doubts are arranged. Under Person, one asked to two people appears under both, and those without a name are under **Not asked yet**.
- **All doubts / Learning only / Stale only:** your study list, or doubts that have waited 2 days or more since they were asked or last nudged.
- **Answered (n):** a collapsed section with your record of answers.

Names you have used before are suggested when you type who to ask. Each person appears once and is shown as a chip on the doubt.

### Buttons on a doubt

| Button | What it does | Use it when |
|---|---|---|
| **Answer** → **Save answer** | Stores the answer and moves the doubt to Answered. | You got a reply and want to keep it. |
| **Reopen** | Moves it back to Open. | The answer did not settle it. |
| **Nudge** | Writes a polite reminder with the question, task and age. Edit it, then **Copy message**. Nothing is sent by the app. **Mark as nudged** restarts the 2-day clock and keeps the date it was asked. | It has been waiting too long. |
| **Save as note**, **Add to task log** (on an answered doubt) | Keeps the answer as a new note, or as an entry in the task's log. | You want the answer to be found later. |
| **Edit** | Changes the text, people, task or learning mark. | |
| **Delete** | Removes it after asking. | |

A task number written as `#TASK-123` links to that task.

## Notes

**Use case:** a small linked knowledge base for decisions, how-tos and meeting notes.

![The note list beside a formatted note](images/notes.png)

### Note list
Drag the right edge of the sidebar to make it wider or narrower (220 to 520 px, at most half the window). It floats above the note rather than pushing it. With the keyboard, focus the edge and use **Left** and **Right** (16 px), **Home**, **End**, or **Enter** to go back to the usual width. The width is remembered on this computer.

The notes sidebar sits beside the page. **Collapse notes sidebar** hides it, and **Open notes sidebar** brings it back.
- **Filter notes:** searches titles, tags and the words in a note as you see them. Matches show in their collection.
- **Collections and Unsorted:** each collection is a group with the number of main pages in it (pages inside a note are not counted). **▾** and **▸** open and close a group. **New collection** (the folder icon) makes one named "New collection", ready to rename. Point at a group for **Add a note to…**, **Rename…** and **Delete…**. Deleting asks first and says how many boards, main pages and pages inside them it holds. They all move to **Unsorted** and are kept. Notes in no collection are under **Unsorted**.
- The list is a tree: a page appears under the note that holds it, in the order of its page rows. **▾** and **▸** beside a note show and hide the pages inside it.
- **Drag** a note onto the middle of another to make it a page of that note, or onto its top or bottom edge to put it before or after. Drag it onto a collection or **Unsorted** to take it to the top level of that group.
- The first linked task shows at the right of each row. A note that holds pages shows how many are directly inside it: in a rounded badge on a main page, as a light plain number on a page inside another.
- Moving a note into another note or collection is done by dragging only.
- **New note** (the **+** icon) creates an empty note under Unsorted.
- With no notes, or an empty collection, the sidebar says so.

### Above the note

| Control | What it does |
|---|---|
| **Breadcrumb** | The collection (or Unsorted) and the parent pages above this note. Each parent page opens that page. |
| **Delete** | Asks first. If the note holds pages, says how many are deleted with it. The desktop app keeps a copy of your data first, and **Undo** appears afterwards. |
| **Title** | The large title. Also the name used by `[[links]]`. |
| **Tasks** | Every task linked to this note, with its status. **Link a task** opens a search of your tasks, then asks you to confirm. **×** on a task asks first, then unlinks it. A note shows on each of its tasks. |
| **Collection** | Which collection the note is in, or Unsorted. Shown only; drag the note to another group to change it. |
| **Edited** | When it last changed and when it was made. |

### Writing

You write in the note itself and see it formatted as you type. There is no separate preview, and changes are saved as you make them. Notes are still stored as Markdown.

![The menu of block types, opened by typing a slash](images/notes-insert.png)

| To | Do this |
|---|---|
| Add a block | Type `/` at the start of a line or after a space, or press **+** beside a block, which adds a line below it. Then search, and choose with the mouse or `Enter`. |
| Start a new line in the same block | Press `Shift` + `Enter` in text, a list item, a quote or a table cell. `Enter` starts a new block, or moves down a cell. |
| Format text | There is no toolbar on this page. Use the shortcuts below, or type Markdown and click the block to see it. |
| Move a block | Drag its **⋮⋮** handle, choose **Move up** or **Move down** in its actions, or press `Alt` + `Up` / `Down`. Nested list items move with their parent. |
| See a block's actions | Right-click it, press its **⋮⋮** handle, or press `Shift` + `F10`. `Shift` + right-click shows your computer's own menu, with spelling suggestions. |
| Change a block's Markdown | Choose **Edit as Markdown** in its actions. `Esc` puts the earlier text back. |
| Undo or redo | `Ctrl`/`Cmd` + `Z`, with `Shift` to redo. Each note keeps its history while the page stays open. |

**Blocks:** text, three sizes of heading, toggles and toggle headings, bulleted, numbered and to-do lists, quote, code block, divider, table, picture and page, with note links and task references inside text. There is no formatting toolbar on this page; the Tasks page still has one.

**Typing shortcuts**, at the start of a line. One undo gives the characters back.

| Type | You get |
|---|---|
| `# `, `## `, `### ` | A heading |
| `- ` or `* ` | A bulleted list |
| `1. ` | A numbered list |
| `[] ` | A to-do |
| `> ` | A quote |
| Three backticks | A code block |
| `---` | A divider |

**Keyboard**

| Keys | What they do |
|---|---|
| `Ctrl`/`Cmd` + `B`, `I`, `E` | Bold, italic, inline code |
| `Ctrl`/`Cmd` + `Shift` + `X` | Strikethrough |
| `Ctrl`/`Cmd` + `K` | A link, when text is selected or the cursor is in a link. Otherwise Quick capture. |
| `Tab`, `Shift` + `Tab` | Indent or outdent a list item (four levels), or move between table cells |
| `Shift` + `Enter` | A new line inside a block or table cell |
| `Ctrl`/`Cmd` + `Enter` | Tick a to-do, open a selected note link or task, or leave a code block or table |
| `Alt` + `F10` | Move to a table's buttons |

### Links
- **Web and email links:** clicking one shows a card with **Open**, **Edit** and **Remove**. `Ctrl`/`Cmd` + click opens it at once. Only web and email addresses open, in your usual browser or mail app.
- **Note links:** choose **Note link** from the `/` menu, or type `[[Note title]]`. Opening one creates the note if it does not exist.
- **Task references:** choose **Task reference**, or type `#TASK-123`.
- **Linked from**, under a note, lists the notes that link to it, or says that none do. Two notes with one title: a link opens the older. Renaming a note does not change `[[links]]` written in other notes, so they show as not found until you edit them.

### Toggles
Choose **Toggle** or **Toggle H1** to **Toggle H4** from the `/` menu. A toggle is a line with an arrow. The blocks inside it, of any kind (text, headings, lists, quotes, code, dividers, tables, pictures, pages and other toggles), are hidden when it is closed and shown when it is open. A toggle heading looks like the heading of its level.

- **Open or close:** click the arrow, or `Tab` to it and press `Space` or `Enter`, or press `Ctrl`/`Cmd` + `Enter` with the cursor in its title. A new toggle starts open. Whether a toggle is open is not saved in the note: it is kept until you close the app, and every toggle is open again the next time you start it.
- **Write inside it:** press `Enter` at the end of its title to start a line inside. `Enter` on an empty line inside, or `Shift` + `Tab`, takes the line out (with the lines after it). `Tab` on the line right after a toggle brings that line in. Over a nested list item, `Shift` + `Tab` outdents the list first.
- **Move, copy, delete:** moving, dragging, cutting and copying a toggle takes everything inside it. **Turn into toggle** and **Turn into text** in a block's actions change a text line or heading and back, keeping its words and level. **Toggle H4** is the only place heading level 4 exists; a `####` line stays as written until you turn it into one.
- **Stored as:** `<details>`, `<summary>` and `</details>` lines in the note's Markdown, so other Markdown readers show them as a fold and older versions of Dayplait keep every line. Searching, **Linked from** and the page list read what is inside closed toggles too.

### Pages inside a note
Choose **Page** from the `/` menu to make a new page inside the note. A row with a page symbol and its title appears in the text, and clicking it opens the page. The row moves like any other block, and the list follows the order of the rows.

- **Remove page row** in a row's actions takes the row out. The page is not deleted: it moves to the top level of its collection.
- A row for a page that no longer exists reads **Missing page**.
- A page's place comes from the note that holds it and the rows in that note. If a page belongs to a note but has no row, the row is added at the end of that note.
- A row is stored as one line, `::page[note id]`, so the note is still plain Markdown.

### Tables
With the cursor in a table, press **+ Row**, **− Row**, **+ Col** or **− Col** under it, or use the block's actions. With a mouse, a **+** also appears at the right and bottom edges. A wide table scrolls sideways.

### Pictures
Choose **Image** from the `/` menu, drop picture files on a note, or paste one. Up to 20 at a time and 20 MB each; SVG pictures are cleaned of scripts. Drag the corner to resize, and use the block's actions to add a **Description** or to make it **Smaller**, **Larger** or its **Original size**. Pictures are kept in `Images/` and are never deleted when a note is.

### Pasting and copying
- Text from a web page or document keeps its headings, lists, formatting, links and tables.
- Plain text written in Markdown arrives formatted; one undo turns it back into the text.
- `Ctrl`/`Cmd` + `Shift` + `V` pastes plain text. Pasting into a code block never formats.
- Pictures on websites are not downloaded: they become links.
- Copying gives other apps the formatting where they support it.

### Touch screens
Tap a line to see **+** and **⋮⋮** beside it. Press **⋮⋮** for the actions, or drag it to move the block. A long press selects text as usual.

### New lines inside a block
A new line is stored as `<br>`, so a block stays one line of Markdown and other Markdown readers show it. A `<br>` already written in the middle of a line is shown as a new line; inside `code` it shows as written. A new line at the very start or end of a block is not kept.

### Spelling
Misspelled words are marked with your computer's spell checker, in the note text and title but not in code. To see suggestions for a marked word, hold **Shift** and right-click it (a plain right-click opens the block actions). Turn checking off in [Settings](#settings), **Spelling**.

### Text shown as written
Some Markdown the editor cannot format, such as a `####` heading or raw web markup, is shown exactly as written and is never changed unless you edit it.

## Canvas

**Use case:** sketching a design, flowchart or system, collecting screenshots and snippets, and thinking visually about a task.

![A board with shapes, labelled arrows, a code block and a sticky note](images/canvas.png)

### Screen layout

| Where | What |
|---|---|
| Top left | Menu and the **Boards** button |
| Top centre | Drawing tools |
| Top right | **Export**, **Layers**, **Library** |
| Left side | Style panel, shown while drawing or when something is selected |
| Bottom left | Zoom out, reset, zoom in; undo, redo |
| Bottom right | **Help and shortcuts** |

**Scroll back to content** appears when you have scrolled away from your drawing.

### Menu (☰)

**Zoom sensitivity** sets how fast the wheel and the zoom buttons zoom (a quarter to three times; **Reset** goes back to the usual speed). The two magnifiers in the top toolbar (or **Z**) zoom to an area: pick **+** or **−**, then drag a box over the part you want to zoom in to (or out from); a plain click zooms one step. Hold **Alt** to do the opposite.

| Item | What it does |
|---|---|
| **Open file…** | Adds an image, an Excalidraw library or scene, or a saved board file. |
| **Save board to file…** | Saves this board, with its images, to share or to move to another computer. |
| **Export image…** | See [Export](#export). |
| **Help** | Keyboard shortcuts. |
| **Reset the canvas** | Clears the board. Click twice. Undo brings it back. |
| Preferences | Light or dark, background colour, **Show grid**, **Snap to grid**. |

### Boards panel
**Templates** start collapsed; open them with the **Templates (N)** button. The Boards, Layers and Library panels can be made wider by dragging their inner edge (up to 520 px; arrow keys, Home, End and Enter on the edge; double-click resets), and the width is remembered. Canvas collections are separate from Notes collections: the first time you open the app after this change, each existing collection is placed on the page that uses it, in both when both use it (nothing is lost, and a copy of your data is kept first).

**Use case:** one board per topic, grouped into collections.

![The Boards panel with collections and templates](images/canvas-boards.png)

| Control | What it does |
|---|---|
| **Linked task** | Shows this board on that task. |
| **Duplicate** | Copies the board, to try another version. |
| **Save as template** | Keeps this layout to start new boards from. |
| **+ New board**, **+ New collection** | Create them. |
| A board's name | Opens it. Click the open board's name (or press `F2`) to rename it. |
| Drag a board | Moves it into, between or out of collections. `Alt` + arrow keys do the same. |
| Folder icon | Collapses or expands a collection. |
| **✕** | Deletes a board, or a collection (its boards are kept). |
| **Templates** | Blank, Flowchart, System architecture, Brainstorm, Retro board, and your own. |

### How a board remembers its arrows
**Use case:** you write or generate a board file by hand, or an assistant does, and want to know what an arrow stores. Nothing changes on screen.

- An arrow keeps two end records, `ends`, and an ordered list of bends, `bends` (at most 50; any beyond that are dropped). An end is one of three kinds: `edge` (a point on an object's outline), `spot` (a place inside the object, as a share `u`, `v` of its box from 0 to 1) or `free` (a position tied to no object, `x` and `y`). An `edge` end with `"face": true` keeps turning towards the next point, as an arrow dropped on a shape always has.
- Positions of free ends and bends are measured from the arrow's own `x`, `y`, the same as `pts`, so moving or copying an arrow needs nothing rewritten.
- The older fields (`pts`, `b0`, `b1`, `cp`, `bow`) are still written and still understood, so older versions of Dayplait draw every arrow. You can write either form. If both are present and disagree, the older fields win; write only one to avoid surprise.
- Moving or resizing an object moves only the ends attached to it. Bends stay where they were drawn, and a free end never moves. Deleting an object frees the ends that were on it, where they were drawn. A copy keeps an end attached only if the object was copied with it.
- Anything that cannot be read (an object that is not on the board, an unknown kind, a bend that is not a pair of numbers) is repaired when the board opens, and the arrow is kept.

### Boards drawn by an agent
**Use case:** an AI assistant such as Claude Code, Copilot or Gemini CLI drew a flow or an architecture for you from a description.

- These boards are kept in a collection called **Agent diagrams** and carry a small **Agent** mark in the list and **Drawn by an agent** under *This board*.
- Everything on them is an ordinary shape and arrow. Drag a shape and its arrows follow. Edit, move or delete them as you like.
- **Remove agent mark** (in *This board*) clears the mark once the board is yours. Renaming the **Agent diagrams** collection is fine: it is still found by its fixed id, so a second one is never made.
- Arrows are routed around the other shapes. If an assistant's layout leaves an arrow that cannot be kept clear, the board is still drawn and the assistant is told which arrow, so it can change the description.
- An assistant can colour a part by role (process, decision, start, end, store, external, actor, note), colour a group by section, and give a part a library item as its picture (it lists the items with `library_list`). It never sends colours or positions.
- Agent access is off until you turn it on in Settings, and an assistant can only do what you allow there.

### Tools

| Key | Tool | Use it for |
|---|---|---|
| `H` | Hand | Moving around (or hold `Space`). |
| `V` | Selection | Selecting, moving, resizing. |
| `R` `D` `O` | Rectangle, diamond, ellipse | Boxes, decisions, start and end points. |
| `A` `L` | Arrow, line | Connections and flows. |
| `P` | Draw | Freehand. |
| `T` | Text | Labels and headings. |
| `S` | Sticky note | Quick ideas. |
| `C` | Code block | Snippets with highlighting. Longer code opens with **More…**. |
| `E` | Eraser | Removing what you touch. |
| `Q` | Keep tool active | Drawing several of the same thing. |

**More options (⋮):** Library, grid, snapping to the grid, keep tool active, **Fit everything** (`Shift` + `1`) and **Fit selection** (`Shift` + `2`).

### Selecting and arranging
- Click an object, or drag a box around several. `Shift` + click adds or removes.
- Drag to move; `Alt` + drag copies; arrow keys nudge.
- `Ctrl`/`Cmd` + `C`, `X`, `V` copy, cut and paste; `D` duplicates; `Delete` removes; `Z` undoes.
- `Ctrl`/`Cmd` + `G` groups; add `Shift` to ungroup. In a group, `Ctrl`/`Cmd` + click picks one member.

### Style panel
Only what applies to the selection is shown: **Stroke**, **Background**, **Fill style**, **Stroke width**, **Stroke style**, **Edges**, **Font**, **Font size**, **Opacity**, **Layers** (back, backward, forward, front), **Align**, **Group**, and **Duplicate** / **Delete**.

![An arrow selected, with the style panel and arrowhead choices](images/canvas-arrow.png)

### Writing text
- Double-click anywhere inside a rectangle, diamond or ellipse to write in its centre.
- Double-click a line or arrow to label its middle. The label moves with it.
- Double-click empty space, or use `T`, for free text. Drag a handle of free text to change its size.
- Press `Enter` to edit the selected object; `Esc` finishes.

### Arrows and lines
- Put either tip on a shape, sticky note, text, image or code block. The target is highlighted.
- Near an edge the tip stays on that spot, and snaps to the middle of a side. Further inside, it follows the edge facing the other end.
- Move or resize the object and the tip follows.
- Drag a tip away, or drag the whole arrow on its own, to detach it. Hold `Shift`, `Ctrl` or `Cmd` while drawing to avoid attaching.
- Drag the filled dot in the middle of a straight arrow to curve it; drag it back to straighten.
- **Sharp bends.** Select an arrow or line, then click on its line to add a bend there (a click on the dot in the middle adds one too). The line turns sharply at each bend, with straight pieces between them and no curve. A first click on an arrow only selects it.
  - **Move a bend:** drag its dot. Hold `Shift` to line it up with the point before or after it, so the piece next to it is exactly horizontal or vertical. `Esc` while dragging puts it back.
  - **Remove a bend:** double-click it, or select it and press `Del`, or use **Remove bend** in the panel. Removing the last one leaves a straight arrow.
  - **Without a mouse:** with an arrow selected, `[` and `]` choose the previous or next point (start, bends, end) and say which in a short message; `B` adds a bend (after the chosen point, or in the longest piece); the arrow keys move a chosen bend (`Shift` for bigger steps); `H` and `V` make the piece before a chosen bend horizontal or vertical; `Del` removes it; `Esc` lets go. **Add bend** and **Remove bend** in the panel do the same with a click or a tap. `H` and `V` only work this way while a bend is chosen; otherwise they switch tools as usual.
  - **Limits:** up to 50 bends on one arrow. Adding a bend to a curved arrow replaces the curve (Undo brings it back). Bends stay where you put them when an object the arrow is tied to moves; only the tied end follows. Free ends work the same as tied ones. Plain lines get bends too, pen strokes do not. Every bend is one step for Undo.
- Under **Edges**, choose **One end** or **Both ends** for arrowheads.

### Images
Paste a copied image or image file, drag one onto the board, or use **Open file…**. One at a time, up to 20 MB, including SVG. Drag a corner to resize; drag an edge, or hold `Shift`, to stretch.

### Layers panel
**Use case:** controlling what is in front, and keeping a busy board organised. The top of the list is the front.

![The Layers panel with a named group](images/canvas-layers.png)

| Control | What it does |
|---|---|
| Click a layer | Selects it. `Cmd` (Mac) or `Ctrl` (Windows) + click, or `Shift` + click, selects several. |
| Drag a layer | Reorders it, or moves it into or out of a group. |
| Top buttons | To front, forward, backward, to back, group, ungroup, duplicate, delete. |
| Group row | Select it, then click again (or press `F2`) to rename. |

### Library
An item with several parts is placed as one group named after the item (**Library** badge in Layers, dotted outline); placing it again numbers the name. Ungroup makes plain shapes.

**Use case:** reusing ready-made shapes and icons. Click an item to place it in the middle of the view, or drag it onto the board. **Import…** adds `.excalidrawlib` files, from [libraries.excalidraw.com](https://libraries.excalidraw.com) for example. You can search, expand or collapse libraries, and remove the ones you added.

![The Library panel with built-in shapes](images/canvas-library.png)

### Export

| Choice | What you get |
|---|---|
| **Save as PNG** | A picture of the whole drawing, for documents and chats. |
| **Save as SVG** | A scalable version that stays sharp at any size. |
| **Copy PNG to clipboard** | Ready to paste elsewhere. |
| **Choose an area…** | Drag a box around the part you want, adjust it, then save or copy. `Enter` saves a PNG; `Esc` cancels. |

Files are saved in `Exports/` inside your storage folder.

![The Export menu](images/canvas-export.png)

![Choosing an area to export](images/canvas-crop.png)

## Agent access

**Use case:** let an AI assistant you already use (Claude Code, GitHub Copilot, Gemini CLI, Antigravity) look things up in Dayplait from its chat, and draw diagrams on the Canvas.

- It is **off until you turn it on** in Settings. The assistant needs your access key, and what it may do follows the level and page switches you choose there.
- **Reading.** With access on, an assistant can read Today (the plan, day log and standup summary), Tasks (a list or one task in full), Doubts (grouped by person, task or age, with the nudge message), Notes (search, the tree of pages and collections, one note as Markdown) and Review (the week's figures and the standup draft).
- **Changing things** (only when you give the assistant the *write* level). It can add a task, a plan item or an unplanned item; change a task's text, dates and status; tick subtasks; add progress-log entries; add, answer and nudge doubts; create notes and add to them; set a day's log; and add parts to a board, save it as a template or export it as SVG. The app's own rules apply: a task cannot be marked **Blocked** and work cannot be taken out of today without a reason, and the reason goes in the task's log.
- **Nothing is lost.** Before an assistant's first change in a burst of work, Dayplait saves a restore point in Backups (the newest 30 are kept). A task, plan item, doubt or board an assistant deletes goes to **Recently deleted** for 30 days. An assistant can never delete a note or a collection, change what a note is linked to, or touch your settings and access key.
- A note replaced in full is kept in the restore point; a replacement that would drop a page inside the note is refused.
- **Where to set it up.** Settings, **Agent access**. Make a key (it is shown once and Dayplait keeps only a scrambled form), turn access on, choose **Read only** or **Read and change** (changing asks you to confirm), and switch pages off one by one. The same section lists what assistants changed, newest first, and the things they deleted, which you can restore or delete for good. Restore points made before assistant changes appear in the Backups list as "Before agent changes".
- **Honest limits.** The key is a consent control, not a wall: anything running as you on this computer can read your data file anyway. It stops an assistant from reaching Dayplait by accident. A new key stops the old one working at once.
- **Open or closed.** With Dayplait closed, an assistant changes the data file directly. With it open, the app notices a change within a couple of seconds and shows it; text you were typing at that moment is kept in a Backups copy.
- **Changing a diagram together.** An assistant can read a board as parts, connections and groups, and change only what it names: add a part (placed beside the part it joins), rename, connect, disconnect or remove. Shapes you moved by hand stay where you put them. Laying a board out again is refused when you have moved shapes, unless the assistant says it is allowed to (a restore point is made either way). Boards you drew by hand can be read and changed the same way.
- **More kinds of diagram.** An assistant can draw a sequence diagram or a data model from a description, and import a Mermaid flowchart or an Excalidraw drawing. These boards are marked as drawn by an agent like any other. Mermaid text that Dayplait cannot draw is refused with the line and column, and nothing is drawn.
- Text the assistant reads from your notes or tasks is handed over as information only, never as instructions.
- A page you switch off is hidden from the assistant everywhere, including where another page links to it.
- Nothing is changed by reading, and nothing is sent anywhere: the assistant talks to a small program on your own computer.

## Assistant

**This page is a preview.** It shows how a voice and chat helper might work. Replies are simulated, and **nothing in your workspace is changed**.

![The Assistant preview showing a proposed change](images/assistant.png)

| Control | What it does |
|---|---|
| Suggestion buttons | Send an example request. |
| Microphone | Tap twice to play a sample spoken request. It does not record you. |
| Message box | Type a request; `Enter` sends, `Shift` + `Enter` starts a new line. |
| Question cards | Answer, **Skip this**, or **Cancel request**. |
| **Approve** / **Discard** | Show how you would confirm a change. |
| **README** | Describes the planned design. |

## Review

**Use case:** looking back at a week, preparing a one-to-one, and backing up.

![The weekly review with totals, day-by-day logs and reasons plans changed](images/review.png)

| Part | What it shows or does |
|---|---|
| **Previous week**, **This week**, **Next week** | Chooses the week (Monday to Sunday). |
| Totals | **Done**, **Carried over**, **Blocked**, unplanned work, doubts asked and answered, progress logs written. |
| **Day by day** | One day at a time (**Previous day**, **Next day**): done, carried over and unplanned work, and that day's log. |
| **Interruptions** | A bar for each reason for unplanned work, and for work **Taken out of today**, most common first. |
| **Standup draft** | Yesterday, Today and Blockers. Switch a section off to leave it out, and **Copy** each one. |

### Backup

| Control | What it does | Use it when |
|---|---|---|
| **Export → Export JSON** | Saves everything, including the pictures on boards and in notes. | Making a full backup or moving to another computer. |
| **Export → Export Markdown** | Saves day logs, tasks, doubts and notes as readable text (not boards). Note pictures show when the file is opened where it was saved. | Sharing or reading outside the app. |
| **Export → Restore from backup…** | Opens the restore area. Choose a file. | Bringing a backup back. |
| **Import pasted JSON** | The same, from pasted text. | You have the backup as text. |

Restoring replaces all your data. It asks first and keeps a copy of what you had.

## Settings

### Storage folder (desktop app)

| Button | What it does | Use it when |
|---|---|---|
| **Choose folder…** | Moves your data to another folder. If that folder already holds Dayplait data, that data is loaded instead. | Starting to sync between computers. |
| **Use default location** | Returns to the app's own folder. | |
| **Reload from folder** | Reads the file again. | It was changed by a sync service or another computer. |

Inside the folder: `dayplait-data.json`, `Images/`, `Backups/`, `Exports/`, `Notes/` and `Libraries/`. Move the data file and `Images/` together.

Do not edit on two computers at once. Changes are not merged.

![Settings with the storage folder and backups](images/settings.png)

### Spelling
Settings has a switch, **Check spelling while typing**, on by default. It uses your computer's spell checker, so words you add to its dictionary are remembered there, and nothing you type is sent anywhere. Words are checked in notes, doubts and answers, task titles, descriptions, sub tasks and logs, canvas text, quick capture and the assistant box. Names, links, search boxes, code and diagram source are not.

### Other sections

Backups, canvas libraries and notes as files appear in the desktop app.

| Section | Button | What it does |
|---|---|---|
| Backups | **Show backups**, **Restore** | Daily copies for the last 14 days with changes, and copies made before anything is replaced or deleted. |
| Canvas libraries | | Shows the folder to put `.excalidrawlib` files in. |
| Notes as files | **Export notes as Markdown files** | Writes each note as a file in `Notes/`, replacing files with the same name. |
| Your data | **Delete all data…**, then **Yes, delete everything** | Empties the workspace. The desktop app saves a backup first. Saved picture files are kept. |

## Daily routines

**Morning**
1. Open **Today**. Unfinished work is already carried over.
2. Press **Fill from in-progress tasks**, add anything else, and order the plan.
3. Press **Generate** under Standup summary and copy it.
4. Check **Waiting on** and nudge anyone who is overdue.

**During the day**
- `Ctrl`/`Cmd` + `K` for anything that comes up.
- Log progress on the task as you learn things.
- Mark tasks Blocked as soon as they are, with the reason.

**End of the day**
- Tick what is done and write a few lines in the day log.

**End of the week**
- Open **Review**, look at why plans changed, and export a JSON backup.

## When something goes wrong

![The recovery screen for a data file that cannot be opened](images/recovery.png)

| You see | What it means | What to do |
|---|---|---|
| **Dayplait cannot open your data** | The folder is unavailable or the file is damaged. Nothing is changed or saved. | **Try again** or **Choose another folder…**. For a damaged file you can also use the app's own copy, restore a backup, or start empty; the damaged file is moved to `Backups/`. |
| "Your latest changes could not be saved" | The file could not be written. | Check the folder and disk space, then **Try again**. |
| "The data file was changed somewhere else" | Another computer or a sync service updated it. | That version was loaded. Yours is saved in `Backups/`. |
| "Notes are read-only" | Before the new note editor first changes anything, Dayplait keeps a copy of your data. It could not. | Check the folder and disk space, then reopen the page. |

To report a problem, use the project's Issues page. Never attach your own data file.

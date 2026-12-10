# Research: Workspace Polish and Cleaner AI Diagrams

Each entry gives the decision, why, and what else was weighed. File and line references are to the code at the start of this work.

## R1. Splitting Notes and Canvas collections (FR-006, FR-007, spec Q1 and Q5)

**Today:** one list, `d.collections`, holds every collection. A note or board points at one with its `collection` field. `migrate()` (store.js, near line 296) empties a `collection` that is not in the list. `deleteCollection(id)` clears `collection` on both boards and notes, and `agentCollection(d)` puts the agent's "Agent diagrams" collection (`id: 'agent-diagrams'`) in the same list.

**Decision:** keep `collections` as the Notes list and add `boardCollections` for Canvas. Items keep their `collection` field; which list it refers to depends on the kind of item (a note's refers to `collections`, a board's to `boardCollections`).

Migration, run once and marked by `d.collSplit = 1`:

| A collection with this content | Result |
|---|---|
| Used by notes only | stays in `collections` |
| Used by boards only | moves to `boardCollections`, same id |
| Used by both | copied: stays in `collections` and gets a copy in `boardCollections`, same id and name |
| Used by nothing (empty) | stays in `collections` (Notes), as spec Q1 says Notes keeps what has no boards |
| `agent-diagrams` | `boardCollections` (it only ever holds boards) |

The same id may exist in both lists. This is safe because a reference is always resolved inside the list for its kind, and it keeps every `collection` field valid without rewriting a single note or board. The fixing step in `migrate()` that clears unknown references runs per kind.

**Backup before the split:** the first save after the split is the only point where the file changes shape. The desktop app already keeps daily backups; the tasks add one extra copy, `Backups/pre-collection-split-<stamp>.json`, written before that first save through the existing `save_backup` command. It is skipped for an install with no collections.

**Older copies of the app:** a version from before this change reads `collections` only, so it shows board collections as missing and clears each board's `collection` the next time it saves. No note or board is lost, only the grouping of boards. This is stated in the release notes. A way to avoid it is to keep board-only collections in `collections` as well, but that would show them in Notes, which is what the person asked to end, so it is rejected.

**Alternatives:** (a) a `kind` field on one shared list. Rejected: every reader of `collections` would need a filter, and an older copy would still show everything. (b) Rewrite all ids. Rejected: needless risk to references, backups and agent data.

**Deleting a collection (Q5):** Notes already confirms first, says what is kept, and moves notes to Unsorted (Notes rule 12). Canvas does the same through `canvas-editor.js` (`delcoll`, line 2590, and `collectionKept`). The only change is that each side's helper takes the kind: `collectionUse(kind, id)` and `deleteCollection(kind, id)`. A same-id collection on the other page is not touched.

## R2. Urgent tasks in the Tasks list (FR-014, spec Q3)

**Today:** "Add unplanned" on the Today page (`Main.dc.html`, `addUnplanned`) calls `WD.addUnplanned`, which adds a plan item with `unplanned: true` and a `reason` but **no task**. So the Tasks page never shows it. Review and Day pages count plan items with `unplanned` and must keep doing so.

**Decision:** `addUnplanned` also calls `addTask`, sets `task.unplanned = true` and `task.reason = <reason>`, and links the plan item to it (`p.task = task.id`). The plan item keeps `unplanned: true` and `reason`, so Today, Day and Review counts do not change. One task, one plan item, no copy. Status starts as `todo`; `setTaskStatus` already marks plan items done.

**Backfill (spec Q3, yes, once):** inside `migrate()`, before `carryOver`, every plan item with `unplanned: true` and `task === ''` gets a task created from its title, reason and date (`createdAt` from the item's date; status `done` if the item is done, else `todo`). The step runs once only, gated by `urgentBackfill`, so a backfilled task that is later deleted is not created again (spec Clarifications, 2026-12-10). Carried-over copies do not carry `unplanned` (carryOver builds them from `title` and `task` only), so a chain of carried copies cannot produce duplicates. An item that already has a `task` only gets `task.unplanned = true`.

**Numbering:** new tasks take the next number through `nextTaskId`, so old numbers are not reused. A backfill of many items numbers them in date order.

**Alternatives:** a separate "Unplanned" list on the Tasks page (rejected: the spec says the main list). Showing the plan item as if it were a task without creating one (rejected: it would have no id, status or log).

## R3. Older tasks on the Tasks page (FR-015, FR-016, spec Q2)

**Today:** the page has a Board view (columns To do, In progress, Blocked, Done; `Task.dc.html` line 472) and a List view, both from `d.tasks`.

**Decision:** a pure function in `store.js`, `olderTasks(tasks, keep = 20)`, returns the ids to hide: every task with status `done`, plus open tasks beyond the 20 most recent. "Most recent" is by last activity (latest log entry, else `createdAt`), so a task someone is still working on stays in view. Both views take their tasks from `d.tasks` minus that set, and a button "Older tasks (N)" with `aria-expanded` below them shows the rest in the same card or row form. The open or closed state is saved as `wd-tasks-older-open`. With 20 or fewer open tasks and nothing done, no button is shown.

**The Done column:** it stays as the drop target. A task moved to Done during the visit stays where it was dropped until the page is opened again, so a drop does not make the card disappear. After that it is in Older tasks. The Done column then shows a short line with the count and a link that opens the Older tasks section.

**Search and links:** a task opened from a link, the sidebar, a note or a board is shown even if it is in the older group (the group opens and scrolls to it).

**Alternatives:** archive flag per task (rejected: spec Q2 chose a rule, not a manual flag). Hiding by age (rejected in Q2).

## R4. The canvas text that vanishes while zooming (FR-009)

This is a bug, so it is reproduced before it is fixed (constitution IV). Causes to test, in order of likelihood, from reading `canvas-editor.js`:

1. **The edit box is not kept in step with the zoom.** `startEdit` (line 1279) reads `this.zoom` once into a local `z`, sets the box's font size and position from it, and `sizeIt` reuses that `z`. `setZoom` and the wheel pan (lines 1100 and 1710) redraw the board but never call `this.editing.size()`. Meanwhile `draw` leaves the element being edited out of the scene (`sceneSvg(..., this.editing.id)`), so after a zoom the text exists only in a box that is the wrong size and in the wrong place, which looks like it disappeared.
2. **Losing focus commits and may delete.** A zoom button, the `%` button or a wheel event on a control blurs the box, `commitEdit` runs, and for a `text` element with empty content it removes the element (line 1320). If the box was cleared by the zoom, the text is gone for good.
3. **Text is drawn too small or culled at extreme zoom** (fit and clamp at 0.1 and 4).

**Decision:** reproduce all three with Playwright (type, zoom by wheel with Ctrl, by button, by shortcut, mid-edit, then read the SVG and the board data). Then:
- `startEdit` stops caching `z`; `sizeIt` reads `self.zoom` and `self.screen` each call, and `setZoom`, `fit` and the pan code call `this.editing.size()` after they change the view.
- Zoom and pan never commit; only Escape, Ctrl+Enter or a real click elsewhere does.
- `commitEdit` never removes a `text` element because of what a zoom did; it removes it only when the person left it empty by typing.
- A regression test fails before the change and passes after.

If the reproduction shows a different cause, the fix follows the cause, and this entry is updated with it.

## R5. Zoom controls and sensitivity (FR-010, FR-011)

**Today:** bottom-left group (`cv-bl`) already has zoom out, the percentage and zoom in. Wheel zoom is `Math.exp(-deltaY * 0.01)` with Ctrl or Cmd; keyboard zoom steps by 1.2.

**Decision:**
- Sensitivity is a multiplier, `0.25` to `3`, default `1`, so the default changes nothing. `onWheel` uses `-deltaY * 0.01 * sensitivity`. Pinch on a trackpad arrives as the same Ctrl-wheel event, so one setting covers both. Saved as `wd-cv-zoom-sens`.
- The slider is an `input type="range"` with a visible label and value, placed in the main (hamburger) menu, which closes on an outside click, so the slider must not close it while it is dragged. The menu code (`openMenu`, line 1775) gets a "keep open on input" case.
- Zoom in and out buttons are added to the centered top toolbar (`cv-top`) beside the tool buttons, with `aria-label`s and `disabled` at 10 % and 400 %. They call the same step as the bottom-left group (`zoomin`/`zoomout`, line 2605), around the view center.
- The top bar must still fit at the smallest window width. If it does not, the two buttons go into the "More options" menu at that width. This is checked in the browser test at 340 px.

**Open point:** "center bar" is read as the centered top toolbar (the one with the tools). The bottom-left zoom group is kept, so nobody loses a control. If "center bar" meant something else, only the placement changes.

## R6. Library groups (FR-012)

**Today:** `insertConverted` (line 2495) converts an item with `fromExcalidraw`, places it and selects it. Groups are elements that share a `g` id, with the name in `gn` (`groupName`, line 680). Library items that are single elements are not grouped.

**Decision:**
- Every placement from the library assigns one new `g` to all its elements (even a single one), sets `gn` to the library item's name (falling back to the library's title, then "Library item"), and sets `gs: 'library'` on each element. `gs` is checked against the list `['library']` in `cleanEl`, so imported boards cannot carry other values.
- In the Layers panel the row gets a small "Library" badge and a distinct icon, and on the board the selected group shows a dashed accent outline instead of the plain one (`cv-ly-group` and the group outline near line 1141). Both use existing tokens and work in dark mode.
- Ungroup removes `g`, `gn` and `gs` from the members, as any group does. Moving, copying and deleting are unchanged. Copying keeps `gs` so a copy still reads as a library group.
- The name is not re-derived when the person renames the group: a rename sets `gn` and keeps `gs`.

**Alternative:** a separate element type for library items (rejected: it would break ungroup, export and the agent's `read`).

## R7. Templates section collapsed (FR-013)

`canvas-editor.js` line 1910 renders the "Templates" heading and rows inside the boards panel with no toggle. Decision: wrap them in a disclosure button with `aria-expanded`, collapsed by default, state saved as `wd-cv-tpl-open`, with the template count in the label so a collapsed section is not mistaken for an empty one.

## R8. Resizable Notes sidebar (FR-001 to FR-003)

**Today:** `.notes-side` is `flex: 0 0 288px; position: sticky; top: 0; height: 100vh` (Notes.dc.html line 30). Below 860 px it is stacked and full width.

**Decision:**
- A width variable `--sw` (default 288, minimum 220, maximum the smaller of 520 px and 50 % of the window). The aside gets `position: sticky; z-index: 999; width: var(--sw)`; its slot keeps the default flow width through `margin-right: min(0px, calc(288px - var(--sw)))`, so widening floats the sidebar over the notes area without moving it, while narrowing gives the room back.
- A handle on the right edge is `role="separator" aria-orientation="vertical" tabindex="0"` with `aria-valuemin/max/now`. It drags with pointer events (and pointer capture, so it works on touch and does not lose the drag over the notes area) and steps by 16 px with the arrow keys and to the limits with Home and End. Double-click or Enter resets to 288.
- The width is saved as `wd-notes-side-w` and re-clamped when the window changes, so a width saved on a big screen cannot fill a small one.
- Hidden at 859 px and below, where the layout is stacked.

## R9. One-line linked-note reference (FR-004, FR-005)

I could not find the literal text "notes linked" in the code. The nearest places are the note count on a task card (`notesText`, Task.dc.html line 504, shown as "1 note") and the Notes section on the task page. Decision: treat both as the target, replace the count with one line `↗ <title>` (first linked note, shortened with an ellipsis, plus "+N" when there are more), and make the line a link that opens the note. The first task in the build is to find the message in the running app and confirm this reading with the owner using a screenshot; the change is small either way.

## R10. Clean arrow routing in agent diagrams (FR-017, FR-018, spec Q4)

**Today:** `build()` in `diagram.js` (line 343) holds each arrow to the facing sides of its two parts, with a list of midpoints (`via`) from the layer layout, or a bow for backward links. The `check()` function reports `crosses-part` but nothing prevents it, and an arrow can end inside a neighbouring group frame.

**Decision:** a small router, `routeConnectors(parts, groups, edges)`, run after the layout and before `build` writes the arrow points:
1. Obstacles are the boxes of all parts, grown by a margin of 12 px; group frames count as obstacles only for arrows that do not belong inside them.
2. Each arrow leaves from the side facing its target and ends at the facing side of the target, always at the edge (never inside), at a spot spread along the side when several arrows share it so they do not overlap each other.
3. The path is orthogonal and found on a sparse grid made from the obstacle edges (an A* search with a cost for length and for each bend, and a large cost for sharing a segment with another arrow). Arrows are routed longest first.
4. A path that cannot avoid every obstacle is not refused: the least-crossing path is used, shapes are not moved (spec Q4), and the arrow is listed in the result under `routing: [{ connection, problem }]` so `diagram_create` and `board_check` can tell the agent which arrows to fix.
5. Arrows are drawn behind part labels but in front of group frames (the element order already decides this).

Time budget: the grid has at most 2 × (parts + groups) lines per axis; for 300 parts and 600 connections this stays inside 2 seconds, measured in a test.

**Alternatives:** keep the straight lines and only nudge the layout (rejected: arrows between layers that skip a layer still run through parts). A general graph layout library (rejected: new dependency, constitution V and VI; 005 already ruled out ELK for its licence).

## R11. Palette (FR-019)

**Today:** `COLORS` maps a part kind to a canvas color name: step `sky`, decision `yellow`, start `mint`, end `peach`, store `lavender`, external `gray`, note `yellow`. Decision and note share yellow, and everything of one kind is one color, so two services look alike.

**Decision:** a fixed palette of 8 existing canvas color names, assigned by **role** and not at random: process, decision, start, end, data store, external system, person or actor, note. A new optional `role` on a part (`"role": "service"`, `"actor"` and so on, validated against a fixed list) and an optional `section` on a group choose between palette entries, so two groups of the same kind can differ. Without either, the current kind mapping applies, with `note` changed away from yellow. Colors are names from the app palette, so they follow light and dark mode (the existing guarantee; no CSS color is ever accepted from an agent). A test checks that every name exists in the canvas theme and that text on every fill meets a 4.5:1 contrast in both light and dark.

## R12. Library elements in agent diagrams (FR-020, FR-021)

**Today:** the agent host never reads libraries. Libraries are read by the app (`WD.libs.list()`), and the files are in `libraries/` (bundled) and in the person's Libraries folder (`dir`, store.js line 1470).

**Decision:**
- A read ability `library_list` (page `canvas`, access `read`) returns, for each library and item, a short id (`lib:<library file>:<index>`), the name and the size. The search term is optional, and the answer is capped at 100 items per call with a way to ask for the next page.
- A part in a diagram description may have `icon: "<id or name>"`. The name is matched to an item the same way a person would search (the existing `near()` helper is reused for "did you mean"). An unknown icon is a fault with a hint, which is how the other faults work, so nothing is drawn and the agent can retry.
- A part with an icon is built as a library group (R6): the library item as its picture, its label as a text element under it, group name set to the part's label, `gs: 'library'`. Arrows attach to the group's bounding box, so the router treats it as one obstacle.
- The icon items go through `fromExcalidraw` and `cleanEl`, the same path as a dropped library file, so the constitution's rule for imported content holds. Images and frames inside an item are skipped as they are today.
- When no library is available (the host runs with no data folder libraries and no bundled ones), `library_list` returns an empty list and parts fall back to plain shapes.

## R13. Verification plan (constitution IV)

- Unit: migration on fixtures for each row in R1, on a mixed collection, on a damaged file (refused, not written), on a restore of a pre-change backup, and run twice; urgent backfill with carried-over copies; the `olderTasks` rule at 19, 20 and 21 tasks; router on crossing layouts, loops, shared sides and an unroutable layout; palette contrast.
- Browser: text survives zoom (wheel, buttons, shortcut, mid-edit) in chromium and webkit; sidebar drag, keyboard, overlay, restore and re-clamp; narrow window (340 px) with the zoom buttons and with panels open; dark mode; the Tasks older group; the library group look.
- A throwaway data folder for every desktop try-out.
- Not tried unless done: Windows trackpad pinch, and the unsigned Windows build opening migrated data. These are stated in the pull request.

## Open decisions (for the owner, none blocks the plan)

1. "Center bar" for the zoom buttons is read as the centered top toolbar (R5).
2. The "notes linked" message is read as the note count on a task card and the Notes section of a task, because the exact words were not found (R9).
3. The Done column keeps a card the person has just dropped there until the page is opened again (R3).
4. The main menu is kept open while the slider is used (R5).

## Build notes (added during implementation)

**R4 result (text vanishing on zoom).** Two causes were confirmed with failing tests in `tests/browser/canvas-zoom-text.spec.js` and fixed: (1) the edit box cached the zoom when editing began, so after any zoom it was the wrong size and place and the typed text seemed to vanish; `sizeIt` now reads the current zoom and `P.paint` re-sizes the box on every frame. (2) A click on a zoom button took focus from the box and ended the edit; the zoom buttons no longer take focus while editing. The third suspected cause (text culled or drawn too small at extreme zoom) was not reproduced: finished text is drawn at every zoom from 10% to 400%.

**R9 result (linked-note message).** The words "notes linked" do not exist in the code. The count on a task card (`notesText`, for example "1 note") was replaced by one line `↗ <first note title>` (+N for more) that opens the note. The Notes list on the task detail page was left as it was, because it already lists each note by title. Confirmation of this reading by the owner is still open.

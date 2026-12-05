# Research: Toggle Blocks in Notes

## R1. Flat blocks with a closing marker, not nested nodes (as built)

**Decision**: Keep the document flat. A toggle is a `toggle` block (title) and the blocks after it up to a hidden `toggleEnd` marker block, which is the stored `</details>` line. How deep a block sits (`fold`, 0 to 4) is counted from the markers and is not an attribute. This changed from the first plan, which counted `fold` on every block and synthesised the closing lines on write: the marker block keeps one document block per stored block, so the Markdown writer, Undo memory, "Edit as Markdown" and copy needed no second path. A plugin repairs unbalanced markers after any change.
**Rationale**: Lists already work this way (`depth` on `item`, with "nested items move with their parent", `moveBy` and the range helpers in `schema.mjs`). Reading, writing, copy, the page tree (`tree.rows` reads every block of the body) and "Edit as Markdown" all treat blocks one at a time, so nothing else has to learn about containers.
**Alternatives**: a ProseMirror node that contains blocks (rejected: every block lookup, `split`, clipboard and drag code would need a second path, and `tree.rows` would miss page rows inside it).

## R2. Stored form: HTML lines

**Decision**: A toggle is written as:

```
<details>
<summary>Title</summary>

inner blocks, written as they always are

</details>
```

and a toggle heading as `<summary><h2>Title</h2></summary>` (levels 1 to 4). Blank lines separate them from the blocks inside, so other readers format the inside as Markdown. The `open` attribute is never written.
**Rationale**: GitHub and most Markdown viewers draw `<details>` as a fold and show the title; text-only viewers show every line. Older versions of the app already read a line starting with an HTML tag as a `plain` block shown as written (`PLAIN` in `markdown.mjs`), so nothing is lost or changed when they save.
**Alternatives**: `::toggle[2] Title` markers (rejected: unreadable elsewhere), indentation (rejected: four spaces make a code block in other readers), `<details open>` (rejected: open state is not stored, FR-010).

## R3. Strict reading, plain fallback

**Decision**: Only the exact form above is read as a toggle: `<details>` alone on a line, then `<summary>…</summary>` alone on the next line, a closing `</details>` that balances it, and `fold` within 4. Anything else (`<details open>`, text on the same line, no closing line, too deep) stays a `plain` block as today.
**Rationale**: Keeps constitution I and III: never drop or reinterpret unknown text. Unbalanced text is the main risk, so it is checked on read.
**Alternatives**: a lenient HTML parser (rejected: scope and security).

## R4. Hiding blocks

**Decision**: A ProseMirror plugin in `folding.mjs` holds the set of closed toggles and draws a `nt-folded` node decoration on each block hidden by one. Toggling dispatches a transaction with `addToHistory: false` and no document change.
**Rationale**: No document change means no `onChange`, no `updatedAt`, no Undo step (FR-010); decorations are cheap, one pass over the blocks.
**Alternatives**: a `closed` attribute on the node (rejected: it changes the document, so it would be an edit and an Undo step).

## R5. Where the open state is kept

**Decision**: `Notes.dc.html` and `Task.dc.html` keep a map `note id -> list of closed toggles` in memory and pass it to the editor; the editor reports changes to it. A toggle is identified by its order among toggles plus its title text, so adding a toggle above another does not move the closed state to a neighbour; if the title is edited, that toggle opens. The state lasts until the app is closed, also across switching notes. Every toggle starts open when the app is next started.
**Rationale**: FR-011.
**Alternatives**: store it in the note (rejected: constitution Notes 2 and FR-010) or in `localStorage` (rejected: the spec asks for session memory only).

## R6. Keyboard

**Decision**: Enter at the end of an open toggle title starts an empty block inside (fold + 1). Enter on an empty inner block lowers its fold by one. Shift+Tab lowers an indented list item's list depth first, and lowers `fold` by one only on any other inner block or a list item at depth 1. Tab raises `fold` by one on a block that follows a toggle or an inner block (never above the toggle's own fold + 1). A block dropped between inner blocks takes the `fold` of its neighbour above. Enter at the end of a closed toggle's title starts an empty block after the toggle and its contents. The arrow button opens and closes with Enter and Space; `aria-expanded` carries the state. A cursor that ends up inside a hidden block (after a close, or by Undo) is moved to the toggle's title.
**Rationale**: Matches how lists leave a list on an empty item (feature 002 scenario 3) and meets FR-005, FR-009 and the edge case.

## R7. Heading level 4

**Decision**: Level 4 exists only on a toggle. Ordinary `####` lines stay `plain` (shown as written). "Turn into Toggle H4" turns such a line into a toggle title.
**Rationale**: The spec asks for toggle H1 to H4 only; adding a plain H4 would change how existing `####` text reads (FR-004).

## R8. Search, links, pages and export

**Decision**: No change to search, "Linked from", `tree.rows` or export: they read the stored Markdown or the flat block list, which holds every block of a closed toggle. `WDNotes.plain` (used for search text) must drop the `<details>`, `<summary>` and `</details>` tags so a search for "details" is not matched by them.
**Rationale**: FR-012, FR-016. A page row inside a toggle stays a normal block.

## R9. Performance

**Decision**: One decoration pass per open or close, over the blocks after the toggle only; a note with no toggles skips the plugin's work. Target: 500 blocks inside one toggle in under 100 ms (FR-019), checked in `history-speed.spec.js`.

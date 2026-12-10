# Data Model: Toggle Blocks in Notes

No stored field is added and nothing is migrated. A note's `body` stays Markdown (constitution Notes 1, 2).

## Editor block (in memory)

| Part | Type | Rules |
|---|---|---|
| `fold` (counted, not stored) | 0 to 4 | number of enclosing toggles, counted from the toggle and `toggleEnd` blocks; never an attribute and never stored as its own value |
| `toggleEnd` (new block type) | none | the stored `</details>` line; hidden; one per toggle; repaired if unbalanced |
| `toggle` (new block type) | title (inline text), `level` 0 to 4, `fold` | level 0 is a plain toggle, 1 to 4 a toggle heading; contents are the blocks after it up to its `toggleEnd` |

## View state (not stored)

| State | Where | Rules |
|---|---|---|
| closed toggles of a note | memory of the page, per note id, as order among toggles plus title text | lost when the app closes; kept across switching notes; starts all open; changing it is not an edit |

## Rules for the blocks

| Action | Result |
|---|---|
| Choose Toggle or Toggle Hn in "/" | a `toggle` block of that level at the cursor line; open; cursor in its title |
| Enter at the end of an open title | an empty paragraph with `fold + 1` right after the title |
| Enter on an empty inner line; Shift+Tab (on an indented list item it lowers `depth` first) | that block's `fold` is lowered by one (never below the toggle's own `fold`) |
| Tab on a block after a toggle or inner block | `fold` raised by one (at most the toggle's `fold` + 1) |
| Drop a block between inner blocks | it takes the `fold` of the block above |
| Move, drag, copy, delete, turn into text | applies to the toggle and every block with a larger `fold` that follows it, as list items do with their nested items |
| Turn a text or heading line into a toggle | its text becomes the title; a heading's level is kept (1 to 3); a `####` plain line becomes level 4; the blocks after it keep their `fold` |
| Turn a toggle into text | the title becomes a paragraph (a level 1 to 3 becomes a heading of that level; level 4 becomes a `#### text` plain line shown as written); its contents lower their `fold` by one and stay in place |
| Close a toggle | blocks with larger `fold` after it are hidden until the next block with a `fold` not larger; no document change |

## Stored form

See [contracts/toggle-marker.md](contracts/toggle-marker.md).

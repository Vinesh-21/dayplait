# Contract: Page Marker in Stored Markdown

Implemented in `note-editor/markdown.mjs`, tested with `node --test`.

## Stored form

A line that is exactly `::page[<noteId>]`, where the id has letters, digits, `-` and `_` only. No
leading or trailing spaces. Alone on its line like any other block.

## Rules

1. Such a line is a **page block**. Anything else (extra text, spaces inside, an indent, inside a code
   block) stays a normal paragraph or code line.
2. `read` yields `{ type: 'page', id }`; `write` writes it back as the same line. A body with
   unchanged blocks is written back byte for byte, as for every other block (feature 001 rules 7 to 9).
3. The editor shows the row with the child's icon and current title; "Missing page" if no such note.
4. The Markdown view of a page block shows the marker line and may be edited; if the edit no longer
   matches rule 1, it becomes an ordinary paragraph and the tree rules treat the row as removed.
5. `plain()` (search text) leaves a marker out; the child's title is found as a note of its own.
6. Export and backup keep the marker line as is.

## Tests (to write first)

- every old fixture reads and writes unchanged
- marker line alone, between blocks, at the start, at the end, with blank lines around
- near misses stay paragraphs: `::page[ab] x`, ` ::page[ab]`, `::page[]`, `::page[a b]`
- a marker inside a code fence is code

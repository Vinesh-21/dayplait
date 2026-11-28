# Contract: Stored Markdown and Conversion

Implemented in `note-editor/markdown.mjs`: pure functions with no DOM, testable with `node --test`.

## Functions

| Function | Result |
|---|---|
| `split(body)` | `{ segments, tail }` |
| `read(body)` | block descriptions for the editor, one per segment, plus empty paragraphs |
| `write(blocks, original)` | the new body |
| `plain(body)` | visible text without formatting symbols |
| `exportBody(body, prefix)` | body with picture paths rewritten |

## Block grammar

One line is one block, as the current preview treats it. First match wins.

| Stored | Block |
|---|---|
| A line starting with three backticks, to the next such line or the end | code block |
| `####` or more and a space, a nested quote (`> >`), a line starting with a markup tag or comment (`<name`, `</name`, `<!--`), or a footnote definition (`[^name]:`) | plain text block: shown exactly, no inline formatting |
| `#`, `##`, `###` + space + text | heading 1-3 |
| optional indent, `-` or `*`, space, `[ ]`, `[x]` or `[X]`, space | to-do item |
| optional indent, `-` or `*`, space | bulleted item |
| optional indent, digits, `.`, space | numbered item (the stored number is kept) |
| `>` + optional space | quote |
| `---` or `***` alone, three or more | divider |
| a `\|` line followed by a `\|---\|` line, with the `\|` lines after them | table |
| `![alt](Images/<name>)` or with `"width=N"`, alone on the line | picture |
| blank lines | between two blocks the first separates and each further one is an empty paragraph; at the start or end of a note each is an empty paragraph. The line ending of the last line is not a blank line |
| anything else | paragraph |

## Inline
`**bold**`, `*italic*` or `_italic_`, `~~strike~~`, `` `code` ``, `[text](address)`, bare web
addresses, `[[Note title]]`, `#TASK-123`, and backslash escapes. Anything else is literal text.

Pictures: `![alt](Images/<name> "width=480")`. The size sits in the standard title position, so
other Markdown readers show the picture and ignore it (FR-041). An unsized picture has no title.
Only `Images/<valid name>` is drawn; any other image address is shown as text and never loaded.

## Preservation rules

1. **Round trip**: `write(read(body), body) === body` for every string, including empty text,
   Windows line endings, trailing spaces and unclosed code blocks.
2. **Opening never writes**: the page saves only after a change made by the person.
3. **Unchanged blocks keep their text**: a block whose editor node equals the one first built from
   its segment is written as its `raw`, wherever it now stands (FR-020).
4. **Separators**: two blocks that were neighbours and still are keep the stored `gap`. New or
   newly adjacent blocks of any type, including code blocks, dividers and pictures, get one blank
   line between them; consecutive list items get a single line ending. A divider is never written
   directly under a line of text.
5. **Changed blocks** are written in one canonical form, keeping the block's list marker, indent
   and number where they still apply (FR-006). New lines use the note's most common line ending,
   or a line feed if it has none; a changed block keeps its own.
6. **Literal text stays literal**: a changed block is read back; characters that would become
   formatting are escaped until the result matches what is on screen. A plain text block is the
   exception: what is typed there is stored as typed (FR-021).
7. **Verify before saving**: the whole new body is read and compared with the editor's blocks. A
   block that does not match is written as fully escaped plain text, which may lose its formatting;
   the person is told and the editor keeps what they typed. Text is never dropped (FR-044).
8. **Markdown view**: applied text is stored exactly as typed, apart from rule 9, and split into new
   segments.
9. **Unclosed code block**: whenever one ends up with anything after it (a block added or moved,
   the code block itself moved, or an open fence typed in the Markdown view), a closing line of
   three backticks is added at the end of its own text. Nothing else in it changes.

## Pasted plain text

Plain clipboard text is read as Markdown only if at least one of these is present; otherwise it is
inserted literally (FR-030).

| Marker | Example |
|---|---|
| a line starting with `#` to `###` and a space | `## Plan` |
| a line starting with `- `, `* `, digits and `. `, or `> ` | `- one` |
| a line of three backticks | a code fence |
| a table row followed by its `\|---\|` line | a table |
| a complete link or picture | `[text](address)` |
| paired `**`, `~~` or backticks around text | `**bold**` |

Single `*` or `_` alone do not count, so sums and names stay literal. The text is first inserted
literally and then formatted as a second step, so one Undo returns the literal text. Paste as plain
text, and any paste inside a code block, is never formatted.

## Examples that tests must hold

| Input | After editing only the last line |
|---|---|
| `* one`<br>`3. three`<br>`end` | first two lines byte-identical |
| `See [[Plan]] and #TASK-101.`<br>`end` | first line has no added backslashes |
| `line a`<br>`line b`<br>`end` | still two separate blocks with no blank line added |
| `#### four`<br>`<b>x</b>`<br>`end` | both shown as text and unchanged |
| `\| a \|`<br>`\|---\|`<br>`end` | table lines unchanged; `end` stays outside the table |
| unclosed code block, then a new block added after it | one closing line added; the code is unchanged |
| an unclosed code block moved above another block | one closing line added; both blocks stay as they were |
| an open fence typed in the Markdown view of a middle block | one closing line added after the typed text; later blocks unchanged |
| a new divider added under `text` | a blank line between them |
| `a` with a final line ending | one block, no empty line |
| a new numbered item with none above | numbered 1 |
| `a`<br>blank<br>blank<br>`b` | two blocks with one empty line between |

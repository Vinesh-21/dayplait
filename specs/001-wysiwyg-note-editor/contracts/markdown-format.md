# Contract: Stored Markdown and Conversion

Implemented in `note-editor/markdown.mjs`: pure functions with no DOM, testable with `node --test`.

## Functions

| Function | Result |
|---|---|
| `split(body)` | `{ segments, tail }` |
| `read(body)` | block descriptions for the editor, one per segment, plus empty paragraphs |
| `remember(body)` | what an editor keeps about stored text: each block's own text and the spacing seen between blocks |
| `write(blocks, original)` | `{ body, fellBack }`: the new body, and the positions of blocks stored as plain text (rule 7). `original` is a body or what `remember` returned |
| `openBlock(blocks, memory, index)` | the Markdown view of one block: the body as stored now, and that block's text |
| `applyBlock(memory, blocks, view, body)` | the blocks after a view is applied, remembering the typed text and changing nothing remembered earlier |
| `replace(body, sid, typed)` | the body with one block's text replaced by Markdown view text (rules 8 and 9) |
| `inline(line)` | the formatted pieces of one line |
| `plainLinks(text)` | where the note links and task references are in a plain text block |
| `same(a, b)`, `isEmpty(block)` | whether two blocks look the same; whether a block is an empty line |
| `plain(body)` | visible text without formatting symbols |
| `exportBody(body, to)` | body with picture paths rewritten by a prefix or a function of the name |

## Block grammar

One line is one block, as the current preview treats it. First match wins.

| Stored | Block |
|---|---|
| A line starting with three backticks, to the next such line or the end | code block |
| Three or more tildes directly followed by a letter, digit or `{`, to the next line of exactly as many tildes and nothing else, or the end | code block; what follows the tildes is the language, and the word `text` means none |
| `####` or more and a space, a nested quote (`> >`), a line starting with a markup tag or comment (`<name`, `</name`, `<!--`), or a footnote definition (`[^name]:`) | plain text block: shown exactly, with no formatting; its note links and task references, found as under Inline, can be opened |
| `#`, `##`, `###` + space, then text, which may be empty | heading 1-3 |
| optional indent, `-` or `*`, space, `[ ]`, `[x]` or `[X]`, space | to-do item |
| optional indent, `-` or `*`, space | bulleted item |
| optional indent, digits, `.`, space | numbered item (the stored number is kept) |
| `>` + optional space | quote |
| `---` or `***` alone, three or more | divider |
| a `\|` line followed by a `\|---\|` line, with the `\|` lines after them | table, read with every row as wide as the widest; an unchanged table keeps its text |
| `![alt](Images/<name>)` or with `"width=N"`, alone on the line | picture |
| blank lines | between two blocks the first separates and each further one is an empty paragraph; at the start or end of a note each is an empty paragraph. The line ending of the last line is not a blank line |
| anything else | paragraph |

## Line breaks inside a block
`<br>` (also `<br/>`) in a paragraph, heading, list item, quote or table cell is a new line inside
that block, so a block stays one stored line. It is written as `<br>`. In inline code, after a
backslash, and in a line that starts with it (a plain text block) it stays text. A line break is
never bold, italic, struck or code; formatting is written on each side of it. A break at the very
start or end of a block is not stored.

## List depth
An item indented further than the item above it in the same list is one level deeper, however many
spaces that takes; a tab reaches the next multiple of four. A list ends at the next block that is
not an item; empty lines do not end it. A changed or moved item keeps its indent when it still reads
at its depth. Otherwise it takes the indent of its neighbours at that depth, or its parent's indent
plus the width of the parent's marker, and none at the first level. One case reaches an item that
was not moved: when moving away the block between two lists joins them, an item stored with an
indent and no item above it would now read one level deeper, so its indent is corrected to keep it
at the depth shown.

## Inline
`**bold**`, `*italic*` or `_italic_`, `~~strike~~`, `` `code` ``, `[text](address)`, bare web
addresses, `[[Note title]]`, `#TASK-123`, and backslash escapes. Anything else is literal text.

Bold, inline code, note links and task references are found together, as the current preview finds
them, even where standard Markdown would not: reading left to right, the earliest match wins.

| Format | Match |
|---|---|
| bold | `**`, text containing no `*`, `**` |
| inline code | a single backtick, text containing no backtick, a single backtick |
| note link | `[[`, text containing no `]`, `]]` |
| task reference | `#TASK-` and digits |

Inside inline code and note links everything is literal; the text inside bold is read again. These
matches must not break a web link or italic text around them, and one inside a web address is part
of the address. A backslash escaping the opening mark keeps it literal. Everything else follows
standard Markdown. A link with no words or no address stays as written, and a line with characters
in it never reads as an empty line.

Writing uses `**` and `*` where they read back correctly, and otherwise `__`, `_` or a different
nesting around a link. A link's title is kept. Markdown cannot express some combinations, mainly
italic or strikethrough that starts or ends with punctuation touching a letter; such a block falls
under rule 7.

Pictures: `![alt](Images/<name> "width=480")`. The size sits in the standard title position, so
other Markdown readers show the picture and ignore it (FR-041). An unsized picture has no title.
Only `Images/<valid name>` is drawn; any other image address is shown as text and never loaded.

Typed by hand in the editor, `[[Note title]]` becomes a note link as its last bracket is typed, and
`#TASK-123` becomes a task reference once the cursor leaves it; it is stored as one from the first
digit. Stored text written to be literal, such as `\[\[x\]\]`, stays literal.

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
5. **Changed blocks** are written in one canonical form, keeping the block's list marker, indent and
   number where they still apply (FR-006). New lines use the note's most common line ending, or a
   line feed if it has none; a changed block keeps its own. A changed or new code block uses three
   backticks, unless a line of its text starts with them or it is already fenced with tildes. It
   then uses tildes: one more than the longest run of tildes starting a line of its text, and at
   least three, followed by the language, or `text` if there is none. A language that does not begin
   with a letter, digit or `{` goes after `text` and a space.
6. **Literal text stays literal**: a changed block is read back; characters that would become
   formatting are escaped until the result matches what is on screen. A plain text block is the
   exception: what is typed there is stored as typed, and if it then reads as another type, the
   block becomes that type once the cursor leaves it (FR-021).
7. **Verify before saving**: the whole new body is read and compared with the editor's blocks. A
   block that does not match is written as fully escaped plain text, which may lose its formatting;
   the person is told and the editor keeps what they typed. Text is never dropped (FR-044). A plain
   text block that reads as another type (rule 6) is not a mismatch. Before a block is given up as
   plain text, it is first kept apart from its neighbours with a blank line.
8. **Markdown view**: the view's text is stored exactly as typed, as it is typed, apart from rule 9.
   Applying splits it into new segments. Escape or Cancel puts back the text stored when the view
   opened.
9. **Unclosed fence**: a block that opens a fence, of backticks or tildes, and does not close it in
   its own text gets a matching closing line at the end of that text as soon as anything follows it:
   a block added after it, the block itself moved, or such text typed in a Markdown view. Nothing
   else in it changes. Fences are read from top to bottom, so a later line never changes how an
   earlier closed block reads.

## Pasted plain text

Plain clipboard text is read as Markdown only if at least one of these is present; otherwise it is
inserted literally (FR-030).

| Marker | Example |
|---|---|
| a line starting with `#` to `###` and a space | `## Plan` |
| a line starting with `- `, `* `, digits and `. `, or `> `, after any indent | `- one` |
| a line of three backticks, or a tilde fence and its closing line | a code block |
| a table row followed by its `\|---\|` line | a table |
| a complete link or picture | `[text](address)` |
| paired `**`, `~~` or backticks around text | `**bold**` |

A picture on a website, in Markdown or formatted text, becomes a link to it; one that names a file
on the computer is left out; data carried inside the content is saved with the note; each paste
gives one notice. Single `*` or `_` alone do not count, so sums and names stay literal. The text is first inserted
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
| a code block given a line of three backticks | written between `~~~text` and `~~~`; reads back as one code block; other blocks unchanged |
| a line of tildes with nothing after them | shown as text |
| `** x **`, `**(x)**y` and `[**x**](https://example.com)` | bold, the last as a bold link |
| a backslash before an opening backtick | literal backticks |
| `#### see [[Plan]]` | shown as written; the note link opens |
| `` `[[text]]` `` | inline code, not a note link |
| `[page](https://example.com/#TASK-101)` | one web link, with no task reference |
| `#### four` edited to `### four` | stored as typed, with no backslashes; a level 3 heading |
| `a`<br>blank<br>blank<br>`b` | two blocks with one empty line between |

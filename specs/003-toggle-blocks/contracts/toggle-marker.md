# Contract: Toggle in the Markdown body

A toggle is stored as ordinary lines in the note's Markdown. Other Markdown readers draw it as a fold or show its text.

## Form

```
<details>
<summary>Title text</summary>

...blocks inside, each in its usual stored form...

</details>
```

Toggle heading, level 1 to 4 (the title is the inline text between the tags):

```
<details>
<summary><h2>Title text</h2></summary>

...

</details>
```

## Reading rules

1. `<details>` alone on a line (no attributes), followed on the next line by `<summary>…</summary>` (with or without one `<hN>…</hN>` pair, N from 1 to 4, wrapping the whole title) opens a toggle.
2. Every block after it, up to the balancing `</details>` alone on a line, has its `fold` raised by one.
3. A title is read as inline Markdown (bold, code, links, `[[Note links]]`, `#TASK-1`), as in any text block; a line break in a title is `<br>`.
4. Nesting is by balance: each `</details>` closes the nearest open toggle. At most 4 levels.
5. If any rule fails (an attribute such as `open`, text beside the tags, a missing or extra `</details>`, deeper than 4), the whole run of lines is read as `plain` blocks, shown as written and kept character for character.

## Writing rules

- A toggle is written in the form above with a blank line after the `<summary>` line and a blank line before `</details>`.
- `open` is never written. Open state is not stored.
- Text that was not changed keeps its stored characters (the same rule as every other block, `remember` in `markdown.mjs`).
- A toggle with no blocks inside is written as `<details>`, the `<summary>` line, a blank line and `</details>`.

## Compatibility

- Older versions: each of the three tag lines is a line that starts with an HTML tag, which they already read as a `plain` block and keep as written. The inner blocks read as usual. Nothing is lost on save.
- Export and backups carry the text unchanged.

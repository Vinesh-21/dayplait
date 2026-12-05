# Quickstart: checking Toggle Blocks

Run `npm run build`, then `npm test` and `npx playwright test`. Use a throwaway storage folder for any run of the desktop app.

1. **Add** (Story 1): in a note type `/toggle`, Enter, type a title, Enter, type a line. Close the toggle: the line hides. Open it: it returns. Reload the app: the toggle is open again, the text is there.
2. **Any block inside** (Story 1): inside a toggle add a heading, a bulleted list, a to-do, a quote, a code block, a divider, a table and a picture (`/image`), a page row (`/page`). Close and open: all unchanged and still editable.
3. **Headings** (Story 2): add Toggle H1, H2, H3 and H4 with a block inside each. Check each looks like its heading. Close an H1 holding an H2: both hide; open the H1: the H2 is as you left it.
4. **Convert** (Story 2): turn a heading into a toggle heading and back from the block's actions; text and level are kept. Turn a `####` line into Toggle H4.
5. **Keyboard** (Story 1): Enter at the end of an open title starts a line inside; Enter on the empty line leaves; Shift+Tab leaves; Tab to the arrow, Space toggles, the state is announced.
6. **Storage** (Story 3): open "Edit as Markdown" on the toggle: `<details>`, `<summary>`, `</details>`. Export a note with a closed toggle: all text present. Open the same data in the previous build: nothing missing.
7. **Move and find** (Story 4): Move up and Move down on a toggle move its contents; drag by the handle; search for a word inside a closed toggle; delete a toggle holding a page row: the child note is kept at the top level.
8. **Undo** (Story 3): add a toggle, undo (one step); close a toggle: undo does not reopen it and the edited time is unchanged.
9. **Narrow and dark**: 340 px window, light and dark mode.
10. **Size**: a toggle of 500 blocks opens and closes in under 100 ms.

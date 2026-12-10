# Quickstart: how to see each change working

Use a throwaway data folder, never your real one (constitution IV). Commands are from the repository root.

## Setup

```sh
npm install
npm test                 # unit tests, including the new ones
npm run build            # must pass
npx playwright test      # browser tests (npm run test:browser)
npm run tauri -- dev     # the desktop app; choose a new empty data folder when asked
```

For data from an earlier version, copy a pre-change `dayplait-data.json` (from `tests/fixtures/` or a backup) into the throwaway folder before opening the app.

## 1. Text survives zoom (story 1)

1. Open Canvas, press `T`, click the board and type "Hello".
2. Without leaving the box, press Ctrl and scroll, then press `Ctrl +` and `Ctrl -`. The box follows the zoom and the text stays.
3. Press Escape, then zoom all the way in and out with the wheel and the buttons. The text stays and is readable at each size.
4. Expected: the text is the same, in the same place on the board, throughout. The new browser test `canvas-zoom-text.spec.js` does this in chromium and webkit.

## 2. Collections are separate, and old data migrates (story 2)

1. Open the earlier-version file in the throwaway folder. Notes show the collections that hold notes, Canvas shows the collections that hold boards, and a mixed one shows on both with only that page's items.
2. In Notes create "Test". Open Canvas: it is not there. In Canvas rename a collection: Notes is unchanged.
3. Delete a collection on Canvas. A confirmation says what is kept; the boards appear in Unsorted; Notes is unchanged.
4. Check `Backups/` for `pre-collection-split-*.json`. Close and reopen: no second one, nothing changed.

## 3. Urgent task appears as Unplanned (story 3)

1. On Today, add "Fix login" with "Add unplanned".
2. Open Tasks: "Fix login" is in To do with an "Unplanned" tag, once.
3. Mark it done on Tasks: it is done on Today. Reopen the earlier file: its old urgent items each appear once, tagged.

## 4. Older tasks (story 4)

1. With 25 open tasks and 5 done (use the fixture or add them), open Tasks: 20 open tasks and a button "Older tasks (10)".
2. Open it: all 10 appear and work. Reload: the open or closed state is kept. With 5 tasks the button is not shown.

## 5. Sidebar resize (story 5)

1. On Notes drag the right edge of the sidebar: it widens to the limit and floats over the note without moving it.
2. Click the handle, press Left, Right, Home, End, Enter. Reload: the width is kept.
3. Narrow the window to 800 px: no handle, the sidebar is stacked as before.

## 6. Zoom buttons and sensitivity (story 6)

1. On Canvas use the zoom buttons in the top bar: one step each, disabled at the limits.
2. Open the main menu, move "Zoom sensitivity" up, close the menu, and scroll with Ctrl: the same scroll zooms faster. At 340 px wide the buttons are still reachable.

## 7. Agent diagrams (stories 7 and 8)

1. Start the agent host as described in `docs/` (005), with a throwaway data folder, and ask an assistant to draw: "a user, a web app, an API, a cache and a database, with the user calling the web app, the web app calling the API, the API calling the cache and the database".
2. Open the board: no arrow crosses a part, arrows meet the edges, each kind has its own color, and the user and database use library items if the library has them.
3. Run `board_check`: `routing` is empty. Ask for a crowded diagram: it still draws, `routing` lists any arrow that is not clean.
4. Run `library_list` with `query: "database"`: you get ids and names.

## 8. Library group and Templates (stories 9 and 10)

1. Open the library panel, click an item: one group named after the item, a Library badge in Layers, a dashed outline when selected. Ungroup it: it behaves like any group.
2. Open the boards panel: "Templates (N)" is closed. Open it, reload: it stays open.

## 9. Linked-note line (story 11)

1. Link a note to a task. The task card shows one line with the note's title. Link a second: `+1` follows. Click the line: the note opens.

## Not covered here

Anything on Windows, a trackpad pinch, and the unsigned Windows installer opening migrated data are checked on that system or stated as untried in the pull request.

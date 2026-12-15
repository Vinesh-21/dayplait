# Quickstart: Try Sharp-Bend Arrows

## Prerequisites

`npm ci`. To try it in a browser: `npm run dev` and open the Canvas page. To try it in the desktop app: use a **throwaway data folder** (constitution IV), never real data.

## Automated checks

```
node --test tests/bends.test.js tests/arrows.test.js tests/canvas.test.js tests/diagram.test.js
npx playwright test tests/browser/canvas-bends.spec.js --trace off
npm test && npm run build && (cd src-tauri && cargo test)
```

All must pass, including the 300-part diagram timing test in `tests/diagram.test.js`. That test failed on the GitHub runners at 0.6.0; task T003 clears it before this feature is checked in CI.

## By hand (about 5 minutes)

1. **Add.** Draw an arrow. Click it once (selects). Click the middle of its line: a bend handle appears. Drag it up: two straight pieces and a sharp corner. *(Story 1)*
2. **Second bend.** Click a piece again, drag it to take the arrow around a box. *(Story 1, SC-002)*
3. **Remove.** Double-click a bend: it goes and the arrow straightens. Remove the last one: single straight arrow. *(Story 2)*
4. **Undo and Escape.** Drag a bend and press `Escape`: it returns. Make a change, press Undo: it goes back. *(Story 2)*
5. **Snap.** Drag a bend with `Shift` held: the piece next to it becomes exactly horizontal or vertical. *(FR-019)*
6. **Keyboard.** Select the arrow, press `]` to choose a point, `B` to add, arrow keys to move, `Delete` to remove. *(FR-013)*
7. **Free and tied ends.** Do steps 1 to 3 on an arrow tied to nothing, then on one tied to two boxes. Move a box: the end follows and the bends stay. *(Story 3)*
8. **Keep.** Reload the app, then export and import the board and restore a backup: bends are the same. *(FR-006)*
9. **Everything else.** Add a label, dashes, arrowheads at both ends, a colour; erase and box-select; export a picture. *(Story 4)*
10. **Old curve.** Curve an arrow with the middle handle, then click its line: the curve is replaced by a bend. Undo brings the curve back.
11. **Narrow window and touch.** Repeat 1 and 3 in the narrowest window with the side panels open; with touch emulation use the **Add bend** and **Remove bend** buttons.
12. **Limit.** Add 50 bends (hold `B`): the 51st shows the message.

## Say plainly in the pull request

Anything not tried: real touch hardware, the installed Windows app, screen readers.

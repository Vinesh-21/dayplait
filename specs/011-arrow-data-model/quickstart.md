# Quickstart: validating the Arrow Data Model

Prerequisites: `npm install`.

1. `npm test`: `tests/arrow-model.test.js` loads `tests/fixtures/arrows-old.json` (edge, fixed spot, free, curved, bent, text, old connector) and checks: positions before and after loading are equal within half a pixel; saving twice gives the same bytes; counts match; every end kind survives save, reload, export and import; moving, resizing, rotating, deleting, copying and undoing give the results in the spec.
2. Older app: the same test runs the previous release's `canvas-editor.js` over a board written by the new code and checks every arrow is still there at the same place (SC-007).
3. `npx vite --port 8765 --strictPort`, open Canvas with a board that has arrows of every kind (the sample board from the fixture): take a screenshot, reload, take another: identical. Drag, resize and rotate an attached shape: the arrow follows as before; bends stay.
4. Performance: a generated 2,000-arrow board opens and a drag of an attached shape stays smooth; record open time and drag frame time before and after.
5. Hand-written bad data (missing object, unknown kind, 60 bends, text for a bend) opens with no error and nothing lost.

## Result of step 3 (2026-12-15, Chromium on the Vite server)

The fixture board (`tests/fixtures/arrows-old.json`, seven arrows of every old kind) was opened with the code from before this feature and with the new code, each opened and reloaded: the drawn SVG and the PNG screenshot were byte-identical in all four cases, and the saved board gained `ends`, `bends` and `lf` on every arrow. No console errors. Not tried: the desktop app on Mac and Windows.

## Result of steps 3 to 5 with the final code (2026-12-15)

- Step 3: after all phases the fixture board's SVG and screenshot are still byte-identical to the previous code's, before and after a reload.
- Step 4: see the numbers in `tasks.md` T020. The new code does about twice the work per settle on 2,000 arrows (3.8 ms to 7.4 ms), still under one frame; a drag on that board showed the same frame times as before.
- Step 5: a board with an end naming a missing object, an arrow attached to itself, `ends` as text, bends that are not pairs, 60 bends, an unknown kind, and an arrow written in the new form only opened with no console error and all four arrows kept.
- Not tried: the desktop app on macOS and Windows.

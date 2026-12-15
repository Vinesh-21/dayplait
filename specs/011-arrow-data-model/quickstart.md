# Quickstart: validating the Arrow Data Model

Prerequisites: `npm install`.

1. `npm test`: `tests/arrow-model.test.js` loads `tests/fixtures/arrows-old.json` (edge, fixed spot, free, curved, bent, text, old connector) and checks: positions before and after loading are equal within half a pixel; saving twice gives the same bytes; counts match; every end kind survives save, reload, export and import; moving, resizing, rotating, deleting, copying and undoing give the results in the spec.
2. Older app: the same test runs the previous release's `canvas-editor.js` over a board written by the new code and checks every arrow is still there at the same place (SC-007).
3. `npx vite --port 8765 --strictPort`, open Canvas with a board that has arrows of every kind (the sample board from the fixture): take a screenshot, reload, take another: identical. Drag, resize and rotate an attached shape: the arrow follows as before; bends stay.
4. Performance: a generated 2,000-arrow board opens and a drag of an attached shape stays smooth; record open time and drag frame time before and after.
5. Hand-written bad data (missing object, unknown kind, 60 bends, text for a bend) opens with no error and nothing lost.

## Result of step 3 (2026-12-15, Chromium on the Vite server)

The fixture board (`tests/fixtures/arrows-old.json`, seven arrows of every old kind) was opened with the code from before this feature and with the new code, each opened and reloaded: the drawn SVG and the PNG screenshot were byte-identical in all four cases, and the saved board gained `ends`, `bends` and `lf` on every arrow. No console errors. Not tried: the desktop app on Mac and Windows.

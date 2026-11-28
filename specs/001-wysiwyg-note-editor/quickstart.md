# Quickstart: Checking the Single-Surface Note Editor

How to prove the feature works. Formats and interfaces are in [contracts/](contracts/) and
[data-model.md](data-model.md).

## Prerequisites
- Node.js 20 or newer, Rust, and the Tauri prerequisites
- Once, for browser tests: `npx playwright install chromium webkit`
- For desktop checks, a **throwaway storage folder** chosen in Settings. Never use real data.

## Automated checks

| Command | Expected |
|---|---|
| `npm test` | conversion, preservation, backup, export and link-check tests pass |
| `npm run build` | succeeds |
| `cargo test --locked --manifest-path src-tauri/Cargo.toml` | includes the link test table |
| `npm run test:browser` (to be added) | Chromium, WebKit and touch projects pass, on macOS and Windows |
| `python3 scripts/third_party_notices.py` | lists every shipped package with its licence text |
| `python3 scripts/check-licences.py` (to be added) | no licence outside constitution V |

## Check your own notes locally
`node scripts/check-notes.mjs <path to a data file>` (to be added) reads the file, runs the round
trip on every note and prints only counts and note ids. It writes nothing and sends nothing.
Expected: every note identical.

## Scenarios

| # | Do | Expect | Spec |
|---|---|---|---|
| 1 | Open an old note with every kind of content, close it | formatted, no symbols; data file `body` and `updatedAt` unchanged | Story 1, SC-001 |
| 2 | Change one line | only that line differs in the data file | SC-002 |
| 3 | First start with old data, once beginning on Notes and once on Tasks | a `before-new-editor` backup exists before the first change | FR-023 |
| 4 | Format by toolbar, shortcuts and typing prefixes; reopen | looks the same | Story 2 |
| 5 | Insert every block from `/` and the button; add a picture, describe it and resize it | kept after reopening; size within limits | Story 3, FR-028 |
| 6 | Right-click a block, Edit as Markdown, click elsewhere | change applied; Shift + right-click shows spelling suggestions | FR-037, FR-038 |
| 7 | Paste samples from a web page, a word processor and a Markdown file | structure kept; web pictures become links with a notice; no network request | Story 4, SC-008 |
| 8 | Open a 10,000-word note, type in it, then paste 10,000 words; record the machine used | opens within 1 second, typing shows no noticeable delay, paste is usable within 1 second | SC-006, SC-010 |
| 9 | Move blocks by mouse, touch and Alt + arrows | nested items move with their parent | Story 5 |
| 10 | Edit several notes on one task; tick a to-do in one not being edited; switch between them and undo | one editor at a time; undo stays with its note and covers the tick | FR-032, FR-036 |
| 11 | Open a web link, an email link, a `file:` link and an email link with an attachment setting; try middle-click, dropping an address and Shift + right-click on a link | first two open outside the app; the others are explained or do nothing | FR-042 |
| 12 | Narrowest window, dark mode, offline, keyboard only | nothing out of reach | Story 6, SC-009 |
| 13 | Type in a note, then in a Markdown view, and each time switch note or quit at once | nothing lost | SC-007 |
| 14 | Export JSON, delete all, restore | notes and pictures return; exported Markdown shows pictures | FR-026, FR-027 |
| 15 | Add a block after an unclosed code block; move that code block up; type an open fence in a middle block's Markdown view | only closing lines are added; other blocks unchanged | FR-020 |
| 16 | Paste `5 * 3 * 2`, then `## Plan`, then Undo once | the sum stays literal; Undo turns the heading back into text | FR-030 |
| 17 | Add table rows and resize a picture with Shift + F10 | done without a mouse | FR-037, FR-039 |
| 18 | With a note and a Markdown view open, change the data file elsewhere, on Notes and on Tasks | outside version shown; undo cleared; copy kept as for other outside changes | Edge cases |
| 19 | With the keyboard only, tick a to-do and open a note link and a task reference | done with Ctrl/Cmd + Enter | FR-011, FR-014 |
| 20 | Type a line of three backticks inside a code block; reopen | still one code block | FR-022 |
| 21 | Change `#### four` to `### four`, then move to another line | a heading, with no backslashes stored | FR-021 |
| 22 | Open a Markdown view, type, then press Escape | stored text as before | FR-038 |
| 23 | With the keyboard only, write in a code block and a table and leave each; add a line above a table that starts a note | never stuck; no unwanted lines | FR-005 |
| 24 | Open a note with a note link in a `####` heading and use it; add a note on Tasks whose details start with an indented list item; type in the box again and switch task | the link opens; the new note is stored as written; the box is empty on the other task | FR-021, FR-036 |
| 25 | Drop a picture on the note being edited and on a still note on Tasks; open the note link list with a note titled `a]b` | each picture joins that note, with no library import or canvas message; that title is shown as unavailable | FR-015, FR-028 |

## Manual checks before release
- Try every change in the running app, including narrow windows and with side panels open.
- macOS app: scenarios 1-25, and every shortcut in the keyboard table with Cmd.
- Windows 10 or 11: scenarios 1-25, and every shortcut in the keyboard table with Ctrl. If this is
  not done, the release notes must say so.
- Japanese or Chinese input: typing shortcuts and `/` wait for the text to be committed.
- VoiceOver and Narrator: controls are announced.
- Five people who do not know Markdown try SC-004.

## Touch checklist

Run on a **real Windows touch-screen laptop** before release, using only the touch screen and, where
text is needed, the keyboard, with a convertible kept in laptop use. Repeat on a touch-screen MacBook Pro (macOS 27) if one is available;
if not, the release notes must say touch on macOS is untested.

- [ ] Tapping a block places the cursor and shows its handle and insert button.
- [ ] The insert button opens the menu, and each block type can be chosen (FR-007).
- [ ] Tapping the handle opens the actions menu; Edit as Markdown works (FR-037).
- [ ] Dragging the handle moves a block, with its nested items, to the place shown (FR-017).
- [ ] Swiping over text scrolls and never moves a block.
- [ ] A long press selects text and shows the system's own controls; Dayplait's menu does not open.
- [ ] Selecting text shows the toolbar without covering the system's selection controls.
- [ ] Tapping a link shows Open, Edit and Remove; nothing opens until Open is tapped (FR-042).
- [ ] A picture can be selected and resized by its corner, within the limits (FR-039).
- [ ] Table rows and columns can be added and removed, from the controls and the actions menu.
- [ ] A table wider than the note scrolls sideways by swiping.
- [ ] Tapping a note link or task reference opens it.
- [ ] Description, Smaller, Larger and Original size work from the actions menu.
- [ ] With no room below a selection the toolbar appears above it, clear of the touch keyboard.
- [ ] To-do boxes tick one at a time without hitting a neighbour.
- [ ] Every control is easy to hit (at least 44 px), including at the narrowest window.
- [ ] Every task in the user stories can be completed by touch (Story 6, SC-009).
- [ ] Mouse and keyboard still work on the same laptop.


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
| 3 | First start with old data | a `before-new-editor` backup exists | FR-023 |
| 4 | Format by toolbar, shortcuts and typing prefixes; reopen | looks the same | Story 2 |
| 5 | Insert every block from `/` and the button; add and resize a picture | kept after reopening; size within limits | Story 3 |
| 6 | Right-click a block, Edit as Markdown, click elsewhere | change applied; Shift + right-click shows spelling suggestions | FR-037, FR-038 |
| 7 | Paste samples from a web page, a word processor and a Markdown file | structure kept; web pictures become links with a notice; no network request | Story 4, SC-008 |
| 8 | Paste 10,000 words | shown, saved and accepting typing within 1 second | SC-010 |
| 9 | Move blocks by mouse, touch and Alt + arrows | nested items move with their parent | Story 5 |
| 10 | Edit several notes on one task | one editor at a time; undo stays with its note | FR-036 |
| 11 | Open a web link, an email link, a `file:` link and an email link with an attachment setting; try middle-click and dropping an address | first two open outside the app; the others are explained or do nothing | FR-042 |
| 12 | Narrowest window, dark mode, offline, keyboard only | nothing out of reach | Story 6, SC-009 |
| 13 | Type, then switch note or quit at once | nothing lost | SC-007 |
| 14 | Export JSON, delete all, restore | notes and pictures return; exported Markdown shows pictures | FR-026, FR-027 |
| 15 | Add a block after an unclosed code block; move that code block up; type an open fence in a middle block's Markdown view | only closing lines are added; other blocks unchanged | FR-020 |
| 16 | Paste `5 * 3 * 2`, then `## Plan`, then Undo once | the sum stays literal; Undo turns the heading back into text | FR-030 |
| 17 | Add table rows and resize a picture with Shift + F10 | done without a mouse | FR-037, FR-039 |

## Manual checks before release
- macOS app: scenarios 1-17, and every shortcut in the keyboard table with Cmd.
- Windows 10 or 11: scenarios 1-17, and every shortcut in the keyboard table with Ctrl. If this is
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
- [ ] Smaller, Larger and Original size work from the actions menu.
- [ ] With no room below a selection the toolbar appears above it, clear of the touch keyboard.
- [ ] To-do boxes tick one at a time without hitting a neighbour.
- [ ] Every control is easy to hit (at least 44 px), including at the narrowest window.
- [ ] Every task in the user stories can be completed by touch (Story 6, SC-009).
- [ ] Mouse and keyboard still work on the same laptop.


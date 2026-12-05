# Quickstart: Validating the Lite-Notion Note Page

Use a throwaway storage folder; never real data (constitution IV).

## Automated

```sh
npm test               # tree rules, marker round trip, migration
npm run build
npm run test:browser   # one spec per user story, light and dark, 340 px wide
cargo test --manifest-path src-tauri/Cargo.toml
```

## By hand, in a running app

1. **Old data**: open a data file from 0.5.1 with notes and tags. All notes at the top level, bodies
   unchanged, tags still in the file after a save. (FR-022, FR-025)
2. **Writing** (Story 1): empty note shows a prompt. Add heading, bullets, to-do, quote, code. Enter,
   Shift+Enter, Esc, empty-item Enter behave as listed. Tick a to-do in place.
3. **Slash and handles** (Story 2): "/" filters; Enter picks first match; no match closes menu. Drag a
   block; then move one with the keyboard or block menu.
4. **Sub pages** (Story 3): add two pages, reorder rows, sidebar order follows. Delete a row: child at
   top level. Drag a note onto another: row appended. Drag out: row gone. Drop on a note's top or bottom edge to place before or after; drop on a collection to move it there.
   Try moving a note into its own sub page: refused with a message.
5. **Repair**: edit the file by hand so a child has no row in its parent; open: row added at the end.
6. **Top bar** (Story 4): breadcrumb clicks, link a second task (picker, confirm, Back), unlink, title edit updates sidebar; Delete on a note with 2
   sub pages says 2; unlink task asks.
7. **Collections**: delete a collection: notes and boards remain, dialog says so.
8. **Links** (Story 5): `[[Title]]` opens; Linked from lists; empty message when none.
9. **Empty states**: no notes, empty collection, empty note, no task, no backlinks.
10. Keyboard only, then dark mode, then a 340 px window.

State plainly in the pull request anything not tried (for example Windows or touch hardware).

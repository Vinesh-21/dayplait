# Implementation Plan: Single-Surface Note Editor

**Branch**: `001-wysiwyg-note-editor` | **Date**: 2026-11-28 |
**Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-wysiwyg-note-editor/spec.md`

## Summary

Replace the Markdown text box and preview with one formatted, block-based editor on the Notes and
Tasks pages. The editor is built from TipTap's MIT-licensed packages on ProseMirror with Dayplait's
own flat block schema, menus and drag handling. Notes stay Markdown text. A Dayplait conversion
layer remembers each block's stored text, so blocks the person does not change are written back
exactly. The desktop app gains one checked command for opening web and email links.

## Platform scope (corrected 2026-11-28)

Dayplait is a desktop app for macOS and Windows. The editor works with mouse, keyboard and the
touch screen of a touch-screen laptop. Touch is required on Windows touch laptops. On Apple's
touch-screen MacBook Pro (macOS 27, on sale since 2026-11-06) it counts as supported once checked
on that hardware; until then the release notes say it is untested. Convertibles are covered in
laptop use only. There is no phone or tablet work, no mobile layout and no mobile app. Linux is not
a target. The smallest window stays 340 px wide.

## Technical Context

**Language/Version**: JavaScript (classic page scripts and ES modules), Rust 2021
**Primary Dependencies**: Tauri 2, bundled React 18 with `_runtime/dc.js`, Vite 6; new: TipTap
3.35.1, ProseMirror, `marked` 18.3.0, `tauri-plugin-opener` 2.7.3
**Storage**: `dayplait-data.json` (note `body` stays Markdown); pictures in `Images/`
**Testing**: `node --test`, `cargo test`; new: Playwright browser tests
**Target Platform**: macOS 10.13+ (WKWebView), Windows 10/11 x64 (WebView2), desktop browsers;
touch on touch-screen laptops (Windows required; macOS 27 once checked)
**Project Type**: desktop application
**Performance Goals**: 10,000-word paste usable within 1 s; under 100 ms per typed character
**Constraints**: offline; existing Content Security Policy unchanged; windows from 340 px wide;
controls at least 44 px on touch-screen laptops; licences allowed by constitution V
**Scale/Scope**: one user; two pages; notes up to about 10,000 words

No item is left as NEEDS CLARIFICATION.

## Constitution Check

*Checked before research and again after design, and against constitution 1.1.0 after the
`editor-safety` checklist fixes. Result: pass, with the notices and licence checks still to be
built before release.*

| Principle | How the design meets it | After design |
|---|---|---|
| I. User data is never lost | Source-preserving writes; verify before saving; first-use backup; picture files never deleted; pictures added to backups | Pass |
| II. Local and private | Everything bundled; web pictures are never fetched; links open only when asked | Pass |
| III. Imported content is untrusted | Strict schema; raw markup is text; pasted HTML parsed detached; SVG cleaned; link check in Rust; policy unchanged | Pass |
| IV. Verified before shipped | Preservation tests first; browser tests move into the repository; untested platforms stated | Pass |
| V. Free to use and share | Shipped additions are MIT or MIT/Apache-2.0; notices list every shipped package; licence check on every pull request and before release | Pass; development-only exception recorded |
| VI. Small and usable | Dependencies justified below; keyboard path for every action; narrow-window tests | Pass |

## Build or reuse

**Chosen: TipTap (open-source packages) on ProseMirror.** Full comparison with measurements:
[research.md](research.md#r1-build-or-reuse).

| Candidate | Verdict | Deciding reason |
|---|---|---|
| TipTap | **Chosen** | Framework-free, MIT throughout, mature engine, passes the style policy |
| Lexical | Runner-up | Larger here; menus and drag to build; 0.x |
| Milkdown | Rejected | Largest tree; its Markdown pipeline would be bypassed |
| BlockNote (core) | Rejected | MPL-2.0; menus need React and Mantine (about 1.47 MB gzip); style policy violations |
| Own editor | Rejected | Composed input, selection, undo, clipboard and tables carry the most risk |

**Justification required by the constitution (Principle VI).** A rich-text editor must handle
composed text input, touch selection, undo, clipboard parsing and table editing correctly. Writing
that ourselves would be the largest and riskiest code in the app. TipTap and ProseMirror provide
it for about 160 KB gzip, all MIT. We take only the packages listed below, and keep the parts that
decide data safety (Markdown conversion and saving) in our own code.

Not used: `@tiptap/starter-kit`, `@tiptap/markdown`, `@tiptap/extension-drag-handle` (native drag
events only, and it requires collaboration packages), any TipTap Pro or paid package, any
`@blocknote/*` package.

## New dependencies and licences

Resolved on 2026-11-28 in a clean folder. Versions are pinned exactly.

### Shipped in the app: JavaScript (36 packages, all MIT)

| Package | Version | Licence | Why |
|---|---|---|---|
| @tiptap/core | 3.35.1 | MIT | editor core |
| @tiptap/pm | 3.35.1 | MIT | ProseMirror bundle |
| @tiptap/extension-document, -paragraph, -text, -heading | 3.35.1 | MIT | blocks |
| @tiptap/extension-code-block, -horizontal-rule, -table, -image | 3.35.1 | MIT | blocks |
| @tiptap/extension-bold, -italic, -strike, -code | 3.35.1 | MIT | text formats |
| @tiptap/extensions | 3.35.1 | MIT | undo, placeholder, cursors |
| @tiptap/suggestion | 3.35.1 | MIT | `/` menu and link pickers |
| marked | 18.3.0 | MIT | inline Markdown reading |
| @floating-ui/dom | 1.8.0 | MIT | required by suggestion; positions menus |

Transitive, all MIT:

| Package | Version | Package | Version |
|---|---|---|---|
| @floating-ui/core | 1.8.0 | prosemirror-keymap | 1.2.3 |
| @floating-ui/utils | 0.2.12 | prosemirror-model | 1.25.13 |
| orderedmap | 2.1.1 | prosemirror-schema-list | 1.6.1 |
| prosemirror-changeset | 2.4.6 | prosemirror-state | 1.4.4 |
| prosemirror-commands | 1.7.2 | prosemirror-tables | 1.8.5 |
| prosemirror-dropcursor | 1.8.4 | prosemirror-transform | 1.12.7 |
| prosemirror-gapcursor | 1.4.1 | prosemirror-view | 1.44.0 |
| prosemirror-history | 1.5.2 | rope-sequence | 1.3.4 |
| prosemirror-inputrules | 1.7.0 | w3c-keyname | 2.2.8 |

Measured bundle: 501 KB minified, 159 KB gzip, built for Safari 13.

Web links use the editor's own mark, so that they are drawn without an address a click could
follow (see [contracts/open-link.md](contracts/open-link.md)); Tiptap's link extension is not used.

### Shipped in the app: Rust (3 new crates for macOS and Windows)

| Crate | Version | Licence | Platform |
|---|---|---|---|
| tauri-plugin-opener | 2.7.3 | Apache-2.0 OR MIT | both |
| open | 5.4.5 | MIT | both |
| tracing-attributes | 0.1.31 | MIT | Windows |

Compared with the earlier dependency tree (257 crates); no other crate compiled into the macOS or
Windows apps is added or changed. The lock file also gains entries used only on Linux.

### Development only, never shipped

| Package | Version | Licence |
|---|---|---|
| @playwright/test | 1.65.1 | Apache-2.0 |
| playwright | 1.65.1 | Apache-2.0 |
| playwright-core | 1.65.1 | Apache-2.0 |

**Flags**
- **No MPL-2.0 package is added.**
- **Accepted** (maintainer, 2026-11-28), the recorded development-only exception under
  constitution V: the test browsers Playwright downloads contain LGPL parts. They are never
  distributed or linked.
- `scripts/third_party_notices.py` lists every shipped package, direct and indirect, with version
  and licence text. It stops when a text is missing, and the release checks that the committed file
  is current.
- `scripts/check-licences.py` runs on every pull request and before a release, and fails on a
  licence outside constitution V.
- Five MPL-2.0 crates that Tauri already brings (cssparser, cssparser-macros, dtoa-short,
  option-ext, selectors) are flagged by name in that script; it also fails if one is ever patched.

## Design

### Pages and mounting
Notes and Tasks mount the editor the way Canvas does: the template provides a host element and the
page keeps it in step after each render. `window.WDNotes` is the interface
([editor-interface.md](contracts/editor-interface.md)). The old preview, mode buttons, syntax
buttons and `WD.mdBlocks` are removed.

### Storage compatibility
[markdown-format.md](contracts/markdown-format.md) defines the grammar and nine rules. In short:

1. The stored text is cut into **segments**, one per block, keeping every byte. Joining them gives
   the original exactly.
2. Each editor block remembers its segment. If the block is still equal to what was first built
   from it, its stored text is written back, even after it has been moved.
3. Only changed or new blocks are written in standard form.
4. The result is read back and compared with the screen before it is saved.
5. Nothing is written when a note is only opened.

Dayplait's rule that each line is its own block is kept, as are numbering, markers, spacing and
content the editor cannot format.

Related changes in existing files: pictures referenced by notes join backups; both Markdown
exports rewrite picture paths (embedding them in browser downloads); search and the note filter
use the visible text.

### Saving
Each change updates `note.body` and calls `WD.save()` at once, as typing does today. This includes
each keystroke in a Markdown view, so nothing waits for the app to close. A body changed from
outside reloads the editor on both pages within the change notification: the app's existing conflict
handling decides whether a copy is kept, any Markdown view closes, and that note's history is
cleared. The page refreshes its note list without redrawing the editor.

### Touch on touch-screen laptops
Full rules: [editor-interface.md](contracts/editor-interface.md#touch-on-touch-screen-laptops).

- Nothing depends on hover. Every control that appears on hover with a mouse also appears for the
  block that holds the cursor, which a tap sets, whatever the input.
- The block drag handle is our own and uses pointer events, so one code path serves mouse, touch
  and pen. A tap opens the block actions menu; a drag of 6 px or more moves the block.
- On a touch-screen laptop every control is at least 44 by 44 px (links within text excluded). Icons
  may look smaller; the area that responds may not.
- A long press is left to the system, so it keeps selecting text (FR-037).
- Table rows and columns and picture sizes are also in the block actions menu.
- Every action is reachable by tapping, even where a touch arrives as a click.

How the macOS web view reports touch is not yet known: Apple says existing apps receive touches as
clicks. The rules above do not rely on hover, but sizing and finger dragging must be checked on
that hardware.

### Desktop links
A new `open_link` command checks the address and calls the Tauri opener plugin. Only `http`,
`https` and `mailto` pass, without user names, hidden characters, extra email settings or encoded
control characters outside the message text; the page gets no opener permission; the plugin's automatic link script
is turned off; a navigation guard keeps the window on the app's pages. Web links are drawn without
an `href`, so no menu or gesture can open them by itself.
Full rules and test table: [open-link.md](contracts/open-link.md).

## Settled decisions

| Question | Decision |
|---|---|
| Large pastes | A 10,000-word paste is shown, saved and accepting typing within **1 second** (SC-010); typing stays under 100 ms (SC-006) |
| Pictures in pasted content | **Save with the note** picture files and embedded picture data; **turn web pictures into links** with a notice; drop local file paths with a notice; at most 20 pictures a paste, bad ones left out. Web pictures cannot be saved without downloading them, which the constitution forbids |
| Several notes on one task | All shown formatted; **one live editor**, the note being worked in; each keeps its undo history while the page is open |
| Ready-made drag handle | Not used; our own pointer-based handle, so it works by mouse, touch (pointer events) and keyboard |
| Older macOS | Keep 10.13 with three small shims; state that it is untested |
| Pasted plain text | Formatted only with clear Markdown markers; one Undo returns literal text |
| Table and picture actions | In the block actions menu; no new shortcuts |
| Touch on macOS | Supported once checked on hardware; release notes say untested until then |

## Project Structure

### Documentation (this feature)

```text
specs/001-wysiwyg-note-editor/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── markdown-format.md
│   ├── editor-interface.md
│   └── open-link.md
├── checklists/requirements.md
└── tasks.md              # created by /speckit-tasks
```

### Source Code (repository root)

The project keeps pages and shared scripts at the root. The editor is large enough for one folder.

```text
note-editor/                 NEW  ES modules, bundled by Vite
├── markdown.mjs                  conversion and plain text; no DOM
├── index.mjs                     window.WDNotes: create, view
├── schema.mjs                    blocks, marks, keymaps, typing shortcuts
├── menus.mjs                     actions menu, with table and picture actions
├── insert.mjs                    insert menu and button, note and task lists
├── toolbar.mjs                   selection toolbar, link card
├── blocks.mjs                    handle, dragging, pictures, Markdown view
├── clipboard.mjs                 paste and copy
├── links.mjs                     which web and email addresses may open
└── shims.mjs                     functions older WebKit lacks
note-editor.css              NEW  like canvas-editor.css
Notes.dc.html                     editor and preview replaced by a host
Task.dc.html                      note boxes replaced by hosts
Settings.dc.html                  delete-all says picture files are kept
store.js                          pictures (shared checks, note references), search, export,
                                  first-use backup; mdBlocks removed
canvas-editor.js                  picture checks moved to store.js
tauri-bridge.js                   openLink; picture paths in note files
responsive.css                    narrow-window rules
*.dc.html                         load markdown.mjs, needed by search on every page
vite.config.js                    bundle and copy the new files
src-tauri/src/lib.rs              open_link, plugin, navigation guard, tests
src-tauri/Cargo.toml              tauri-plugin-opener
scripts/third_party_notices.py    list all shipped packages; fail if one is missing
scripts/check-licences.py    NEW  fail on a licence outside constitution V
scripts/check-notes.mjs      NEW  local, read-only round-trip check of a data file
tests/notes-markdown.test.js NEW
tests/notes-schema.test.js   NEW  notes pass through the editor's document unchanged
tests/note-links.test.js     NEW
tests/fixtures/              NEW  invented notes, paste samples, link table, old preview parser
tests/browser/               NEW  Playwright
playwright.config.js         NEW
.github/workflows/test.yml        run browser tests on macOS and Windows, and the licence check
.github/workflows/release.yml     stop a release on a licence or notices failure
docs/USAGE.md, README.md, CHANGELOG.md, CONTRIBUTING.md
```

**Structure Decision**: follow the existing root layout and page pattern; add `note-editor/` for
the new modules, as `src-tauri/` and `tests/` already group their files.

## Order of work

Each step leaves the app usable and is tested before the next. [tasks.md](tasks.md) follows the
same order.

1. Licence checks, dependencies, build and browser test setup.
2. Conversion layer with preservation tests, local check script and first-use backup.
3. Story 1: Notes and Tasks pages, undo, search, Markdown view and outside changes.
4. Story 2: formatting, typing shortcuts and web links.
5. Story 3: insert menu, tables and pictures, with exports and backups.
6. Story 4: paste, copy and speed.
7. Story 5: dragging and keyboard moves.
8. Story 6: touch and narrow windows.
9. Documentation, notices, version and release checks.

Release only when all steps are done: a half-replaced editor would leave two ways to edit.

## Test strategy

| Area | How | Passes when |
|---|---|---|
| Round-trip on existing notes | `node --test` over invented fixtures covering every construct and edge case (including unclosed code blocks, blank lines and Windows line endings), plus thousands of generated notes; the fixtures define the expected blocks | `write(read(x)) === x` always; blocks as defined |
| Same meaning as the old preview | Compare with a frozen copy of the old parser kept as a test fixture, using what that parser formats and no other Markdown | same block kinds, formatting and text, apart from the exceptions in FR-018 |
| Changing one block, moving blocks, literal characters | `node --test` | other text unchanged; typed characters survive reopening |
| Your own data | `scripts/check-notes.mjs`, run locally, counts only | all identical |
| Outside changes | Browser tests on both pages, with and without a Markdown view open | outside version shown; the earlier editor never writes over it |
| Paste | Browser tests with saved samples (web page, word processor, Markdown, pictures, scripts) | structure kept, nothing runs, no requests |
| Keyboard shortcuts on Windows and macOS | Every row of the keyboard table, in browser tests on a macOS runner (Cmd; WebKit and Chromium) and a Windows runner (Ctrl; Chromium, the engine behind WebView2), including Ctrl/Cmd+K both ways; then by hand in each installed app | each action happens once on both systems, and neither the system nor the web view takes the shortcut |
| Narrow windows | Browser tests in desktop windows 340 px (the minimum) and 700 px wide | every function reachable, nothing off screen |
| Touch (emulated) | Playwright touch emulation (`hasTouch`, no mobile emulation) at 1366 by 768 and 340 px: taps in Chromium and WebKit; drags, resizing and long press in Chromium through real touch input events, because Playwright's own touchscreen only taps | every function reachable by touch; every control at least 44 px; scrolling never moves a block |
| Touch (real hardware) | The touch checklist in [quickstart.md](quickstart.md) on a real Windows touch laptop, and on a touch-screen MacBook Pro if one is available | Windows: all items pass before release. macOS: pass, or release notes say untested |
| Speed and saving | 10,000-word paste timing (SC-010); 50 type-and-leave trials; timings confirmed on a laptop with 8 GB of memory, no more than five years old | under 1 s; nothing lost |
| Pictures, backups, exports | `node --test` and `cargo test` | pictures restored and shown |
| Links | Shared table in `cargo test` and `node --test`, including email settings, user names and hidden characters; browser tests for middle-click, Shift + click, Enter and drops | only allowed addresses open, only from Open or Cmd/Ctrl + click |
| Pasted plain text | `node --test` over the marker table; browser test that one Undo returns literal text | literal text is never reformatted |
| Licences | Licence check on every pull request; notices checked at release | nothing outside constitution V; every shipped package listed |
| Policy | Browser tests under the desktop app's policy | no violations |
| Real platforms | Manual list in [quickstart.md](quickstart.md) | recorded, or stated as untested |

Emulated touch does not reproduce the system's selection handles, its long-press behaviour or
palm contact, and it does not show how macOS delivers touch. Those need real hardware.

## Risks

| Risk | Effect | Reduction |
|---|---|---|
| Conversion changes or drops text | Data loss | Segment invariant; verify before saving; first-use backup; build and test this first |
| Standard Markdown merges separate lines | Notes look different elsewhere or after editing | Own grammar; separator rules; fixtures for every adjacency |
| Page redraws disturb the editor | Lost cursor or text in the wrong note | Hosts keyed by note id; page never redraws inside them; browser test with reordering |
| Outside change while typing | One version overwritten | Existing compare-before-write; reload at once for bodies the editor did not save; browser test |
| Quitting at once after typing | Last change lost | Save on every change with no delay; check by quitting each installed app |
| macOS web engine differs from Chrome | Selection, drag or clipboard faults | WebKit tests; manual pass in the app |
| Menu **Paste** refused by the system | Paste does nothing | Say so and name the shortcut |
| Composed input (Japanese, Chinese) | Broken characters, early shortcuts | Engine support; check composing state; manual test |
| Touch dragging competes with scrolling | Accidental moves | Drag starts only on the handle, after a small movement; the rest of the page scrolls normally; Escape cancels |
| A long press on Windows raises the right-click event | Our menu replaces text selection | Open our menu only for mouse and keyboard; leave touch and pen to the system |
| macOS delivers touch as clicks | Small targets or no finger dragging on a touch MacBook | No hover dependence; menu and keyboard moves remain; check on hardware; say untested until then |
| Windows not tried | Unknown faults | Test on a real PC before release or say it is untested |
| Fast TipTap releases | Breakage on upgrade | Exact versions; upgrade deliberately with the tests; ProseMirror fallback |
| Old macOS engines | Editor fails to start | Shims; show notes read-only with a message if the editor cannot start |
| Size of the work | Long unfinished branch | Ordered steps; each tested |

## Complexity Tracking

No constitution violation needs justification.

New for this project, and accepted for the reasons above: third-party interface packages beyond
React and Tauri, a folder of ES modules for one feature, and a browser test dependency.

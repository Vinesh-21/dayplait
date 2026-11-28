# Research: Single-Surface Note Editor

Date: 2026-11-28. Figures marked *measured* come from throwaway installs made with install scripts
disabled, outside the repository. They compare libraries; they are not measurements of the finished
editor.

## R1. Build or reuse

**Decision**: use TipTap's open-source packages on ProseMirror, with Dayplait's own block schema,
menus, drag handling and Markdown conversion.

### How they were measured
- **Size**: a minimal editor with comparable features (text formats, lists, tables, code, links,
  history) bundled and minified, gzip size.
- **Markdown**: a 22-line sample in the style of existing notes was imported and exported by each
  library. Counted: non-blank input lines that came back exactly.
- **Speed**: a generated 10,000-word note, three runs, headless Chrome on the maintainer's Mac.
- **Policy**: loaded under `style-src 'self'; script-src 'self'`, matching how the desktop app's
  policy behaves.

### Comparison

| Criterion | TipTap | Lexical | Milkdown | BlockNote (core) | Own editor |
|---|---|---|---|---|---|
| Licence | MIT | MIT | MIT; one dependency MPL-2.0 or Apache-2.0 | **MPL-2.0** | MIT |
| Packages installed *(measured)* | 59, all MIT | 20, all MIT | 156 | 34 (76 with its interface) | 0 |
| Size, gzip *(measured)* | 152 KB | 170 KB | 147 KB | 192 KB without interface; 1.47 MB with it, plus 237 KB CSS | none added |
| Sample lines unchanged *(measured)* | 14 of 22 | 15 of 22 | 10 of 22 | 9 of 22 | our code |
| 10,000 words: load / slowest keystroke *(measured)* | 46-48 ms / 1 ms | 24-35 ms / 3 ms | 47-64 ms / 1 ms | 38-44 ms / 1 ms | unknown |
| Strict style policy *(measured)* | no violations (style injection off) | no violations | no violations | **2 violations** | ours to keep |
| Fit with this app (no framework in pages) | Framework-free | Framework-free; guides centre on React | Framework-free, Markdown-first | Menus need React and Mantine | Fits |
| Slash menu | Suggestion utility | Build it | Plugin | In the React interface only | Build it |
| Drag handle | Official one uses native drag events only and pulls in collaboration packages (+42 KB) | Build it | Block plugin | In the React interface only | Build it |
| Touch (not measured) | ProseMirror engine, long used with touch | Designed with touch devices in mind | Same engine as TipTap | Same engine as TipTap | We would carry all of it |
| Releases in 12 months / last push | 69 / 2026-11-27 | 15 / 2026-11-28, still 0.x | 15 / 2026-11-27 | 30 / 2026-11-27, still 0.x | n/a |
| Effort to meet the spec | Medium | Medium to high | Medium to high | Low with its interface, which is ruled out | Very high |

### Why TipTap
- Framework-free, so it mounts into a page the same way `canvas-editor.js` does.
- ProseMirror supplies the hard parts the spec depends on: selection, composed text input, undo,
  clipboard parsing and table editing, with a strict schema that discards unsupported content.
- Passed the strict style policy with `injectCSS: false`.
- Every package is MIT.
- The schema can be defined by us, which the source-preserving conversion (R2) needs.

### Why not the others
- **Lexical**: a sound choice and the runner-up. With its default Markdown transformers, tables
  stayed plain text and checklists came back as entity codes (a separate checklist transformer
  exists and was not enabled). Menus and drag handling must be written, it is larger here, and it
  is still 0.x.
- **Milkdown**: shares ProseMirror but adds a Markdown pipeline we would bypass, with the largest
  dependency tree and the weaker result on the sample.
- **BlockNote**: core is MPL-2.0; its menus need React and Mantine, which would add about 1.3 MB
  gzip and a second copy of React beside the bundled one; core alone broke the style policy; its
  Markdown export is documented by its own API name as lossy.
- **Own editor**: editing rich text by hand (composed input, touch selection, undo, clipboard,
  tables) is where most defects would come from. Nothing in the app does this today;
  `canvas-editor.js` edits plain text in a text box.
- **ProseMirror used directly** (not asked for): about 73 KB gzip, half the size, but task items,
  keymaps, typing shortcuts, suggestion and table wiring would all be ours. Kept as the way out if
  TipTap's release pace becomes a burden, since the schema and conversion layer would carry over.

### Reuse of what exists
| Existing | Reused for |
|---|---|
| Canvas mount pattern (`Canvas.dc.html` `mountEditor` / `syncEditor`) | Mounting the editor from page templates |
| `WD.images` (`store.js`) and the desktop `save_image` / `read_image` commands | Note pictures |
| Picture checks in `canvas-editor.js` (`preparePicture`, `prepareSvg`) | Moved to `store.js` and shared |
| Pointer drag pattern (`P.press`) | Block dragging by mouse and touch |
| `WD.confirm`, `WD.snapshot`, save and conflict handling | Dialogs, the first-use backup, saving |
| `[[note]]` and `#TASK-` rules (`WD.segs`) | In-app links |

## R2. Keeping untouched blocks exactly as stored

**Decision**: Dayplait's own line-based conversion layer that remembers the source text of every
block. No library serialiser is used for storage.

**Rationale**: no library returned the sample unchanged. All four renumbered `3.` to `2.` and
rewrote some markers or spacing; three escaped `[[...]]`; two turned literal `<b>` text into bold;
two absorbed the line after a table into the table. Dayplait also treats each line as its own
block, which standard Markdown does not.

**Inline parsing**: `marked`'s inline lexer (MIT, no dependencies). Raw HTML tokens are treated as
ordinary text. Bold, inline code, note links and task references are found first, together, as the
current preview finds them ([contract](contracts/markdown-format.md#inline)).

**Alternatives**: `@tiptap/markdown` (rewrites documents); `markdown-it` (a dependency under the
Python-2.0 licence, outside the allowed list); a hand-written inline parser (emphasis rules are
easy to get wrong).

Details: [contracts/markdown-format.md](contracts/markdown-format.md).

## R3. Opening links from the desktop app

**Decision**: a Dayplait command, `open_link`, that checks the address in Rust and then calls
`tauri-plugin-opener`. The webview is granted no opener permission.

**Rationale**: matches the existing pattern where the backend performs and checks every outside
action. The plugin's own default behaviour injects a script that opens `_blank` links and allows
`tel:`; it must be switched off with `open_js_links_on_click(false)`.

**Alternatives**: calling the plugin from the page with a scoped permission (works, but puts the
check in configuration and adds a JavaScript package); the `open` crate directly (not the
framework's API).

Details: [contracts/open-link.md](contracts/open-link.md).

## R4. Large pastes

**Decision**: a 10,000-word paste is shown, saved and accepts typing within **1 second**; typing in
a 10,000-word note stays under **100 ms** per character (SC-006).

**Evidence**: library loading of 10,000 words took 24-64 ms in desktop Chrome, leaving wide room.
The finished editor was measured on 2026-11-28 by `tests/browser/history-speed.spec.js` on an Apple
M5 laptop with 16 GB, in the test builds of Chromium and WebKit: opening 96-106 ms, typing 16-19 ms
at the 95th percentile, pasting 64-96 ms. That machine is faster than the one SC-006 and SC-010
name, so those still need checking there (quickstart.md scenario 8).

## R5. Pictures in pasted content

**Decision**:

| Pasted picture | What happens |
|---|---|
| An image file, or picture data carried inside the content | Saved with the note, after the same checks as canvas pictures |
| A web address (`http`, `https`) | Becomes a link to that address, with one notice per paste |
| A local file path (common from word processors) | Dropped, with the same notice |
| Beyond 20 pictures, over 20 MB, or unreadable | Left out, with the same notice; the rest is pasted |

**Rationale**: saving web pictures would require downloading them, which the constitution
(Principle II) and FR-029 forbid; dropping them silently would lose information. Embedded data is
already on the computer, so keeping it costs no network access. This also settles the item the
last clarification round left open.

## R6. Several notes on one task

**Decision**: every note shows formatted; the one being worked in becomes the editor (by click,
tap, or focus and Enter). Only one editor is live at a time.

**Rationale**: menus, toolbar, undo and block moves then belong to one obvious note (spec edge
case), and a task with many notes stays fast. Static notes are drawn from the same schema, so they
look identical. Each note's undo history is kept while the page stays open (FR-032).

**Alternatives**: every note live at once (many editors, ambiguous shortcuts); one expanded and the
rest collapsed to titles (hides content that is visible today).

## R7. Older macOS web engines

**Finding** *(measured on the bundle)*: the chosen packages call `Array.prototype.at`,
`Object.hasOwn` and `Array.prototype.findLast`, which Safari older than 15.4 lacks. The app
declares macOS 10.13 as its minimum. Regular-expression lookbehind in `marked` is guarded and
safe. The build already lowers newer syntax for Safari 13.

**Decision**: add three small shims, loaded before the editor, and keep the current minimum. State
in the release notes that older macOS versions are untested.

**Alternative**: raise the minimum to macOS 12.3. That is a support decision for the maintainer.

## R8. Browser testing

**Decision**: add `@playwright/test` (Apache-2.0) as a development dependency and keep browser
tests in `tests/browser/`.

**Rationale**: Chromium and WebKit engines, touch emulation, runs on macOS and Windows, and sizes
narrow windows in one tool, and it closes the gap the constitution recorded: today's browser checks are not in
the repository.

**Licence flag, accepted** (maintainer, 2026-11-28): the tool's packages are Apache-2.0, but the
browser builds it downloads to run tests contain LGPL parts (WebKit, and media libraries in
Chromium). They are development-only tooling, never shipped or linked into Dayplait: the recorded
exception under constitution Principle V.

## R9. Touch on touch-screen laptops

**Decision**: support touch on Windows touch laptops and on Apple's touch-screen MacBook Pro, with
one pointer-event code path, no reliance on hover, and controls of at least 44 px. No phone or
tablet work.

**Findings** (checked 2026-11-28):
- Apple announced the [MacBook Pro with PROLED XDR Display](https://www.apple.com/newsroom/2026/10/apple-unveils-groundbreaking-macbook-pro-with-proled-xdr-display/)
  on 2026-10-28, on sale 2026-11-06, with touch "built for macOS 27". Apple says many existing
  apps work right away because macOS "automatically translates touches into clicks".
- No Apple or WebKit documentation was found on how a web view reports these touches: whether
  pointer events say `touch`, or whether `any-pointer: coarse` matches. **Unverified.**
- Playwright's touchscreen offers only `tap()` (checked in version 1.65.1). Touch drags need real
  touch input events sent to Chromium; WebKit touch dragging cannot be automated this way.

**Consequences**: turn on the larger targets when the system reports a coarse pointer or when the
first touch event arrives, whichever comes first; keep every action reachable by tapping, so that a
touch delivered as a click still works; test on real hardware.

**Alternatives**: separate touch and mouse controls (two code paths to keep working); 44 px targets
for everyone (looser layout for mouse users, with no benefit to them); touch on Windows only
(leaves the new Macs unsupported).

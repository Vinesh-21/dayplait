# Research: Agent Access

Each entry gives the decision, why, and what else was considered. Facts about the code come from
`v0.6.0-beta.1`.

## R1. Reuse the app's own scripts in the host

**Decision**: the host loads `store.js`, `canvas-editor.js` and `diagram.js` into a Node `vm` sandbox,
exactly as `tests/helpers.js` (`page({ disk })`) does, with `invoke` wired to the real data folder.

**Rationale**: `store.js` already owns `migrate`, task numbering, carry-over, `setTaskStatus`,
`removeTask`, `weekStats`, `standup`, the notes tree and the compare-and-swap save with conflict backups.
`canvas-editor.js` exports `cleanBoard`, `settle`, `wrapText`, `textSize` and `renderEl` for tests. Running
them unchanged gives FR-012 (same rules as the app) without a second implementation.

**Alternatives**: rewrite the rules as a pure core module (large refactor of 1,400 and 2,700 line files,
high regression risk); edit the JSON directly (bypasses every rule).

**Consequence**: abilities must call the existing functions rather than patch `d` by hand. Where a
function does not exist (for example "add a task"), it is first added to `store.js` as a pure function
used by the page and the ability alike, with a test.

## R2. Reach the data folder through `Dayplait --io`

**Decision**: the desktop executable, started with `--io`, serves JSON lines on standard input and output
and runs the existing Rust functions. It exits when its input closes. It starts before any window code.

**Rationale**: Principle "Rust owns all file access" holds; one implementation of atomic write, identity
check, daily backup, `safe_name`, image paths and the iCloud placeholder error; the macOS universal build
and the NSIS installer already carry the executable.

**Risk and proof**: on Windows the release build uses the GUI subsystem, so a console would not show output.
Standard handles passed by a parent through pipes still work for a GUI-subsystem program, and Node's
`spawn` passes pipes. This is proved on a Windows runner in task T-spike-1 before slice 1 continues. If it
fails, the fallback is a second console binary shipped as an extra resource.

**Alternatives**: file rules re-written in Node with shared fixtures; a sidecar per target triple; a local
HTTP port served by the app (rejected: needs the app running, opens a port, conflicts with Principle II's
spirit and FR-035).

**Result (CI run 48493513211, 2026-12-10):** the real release build of `Dayplait --io` was driven over real pipes by `tests/agent-io.test.js` with the packed host and no `node_modules`. It passed on macOS and on Windows (windows-latest). The approach stands. The agreeing GitHub issue has not been opened.

## R3. A hand-written MCP subset

**Decision**: JSON-RPC 2.0 over newline-delimited standard input and output. Implemented methods:
`initialize` (answers with the client's `protocolVersion` if it is one of `2025-06-18`, `2025-03-26`,
`2024-11-05`, else the newest), `notifications/initialized`, `ping`, `tools/list`, `tools/call`,
`resources/list`, `resources/read`, and a clean error for the rest. Tool results use `content` text blocks
holding JSON, with `isError` for refusals. Nothing but protocol goes to standard output; logs go to
standard error.

**Rationale**: all four assistants run local stdio servers. The subset is a few hundred lines and removes
a dependency (Principle VI).

**Risk**: protocol drift between assistants. Mitigation: a scripted conformance test (`tests/mcp.test.js`)
and a manual check of each assistant in `quickstart.md`, with the result written in the release notes.

**Alternatives**: the official TypeScript SDK (an added dependency tree to justify and list in the notices).

## R4. Authorisation: key, level, page switches

**Decision**: `agent-access.json` in the data folder holds `{ enabled, level, pages, keySalt, keyHash }`.
Settings makes a 32-byte random key with `crypto.getRandomValues`, shows it once, stores
`SHA-256(salt + key)` made with Web Crypto, and never stores the key. The host reads its key from the
`DAYPLAIT_KEY` environment variable (set in the assistant's configuration), hashes it with Node's `crypto`
and compares in constant time. Each request is checked again against the file, so turning access off or
making a new key takes effect on the next request (FR-037, US4 scenario 6).

**Honest limit**: a program that can already read the person's files can read the data and the settings.
The key stops assistants that were not set up, wrong or old keys, and tools that find the host by chance.
It is a consent control, not a wall against code running as the same user. The user guide says so.

**Rationale**: hashing in JavaScript on both sides needs no Rust crate.

**Alternatives**: per-assistant keys (more Settings and more to explain; can be added later); no key (spec
answer Q3 chose a key).

## R5. Two writers: the lock file and compare-and-swap

**Decision**: `write_data_in` takes an exclusive lock file (`dayplait-data.lock`, created with
`create_new`, holding the process id and time, treated as stale after 10 seconds) around the
read-compare-rename. Both the app and `--io` mode call it. The existing `accept` list of known versions
stays the compare step. On Windows the rename is retried briefly when another process has the file open.

**The host's write loop**: load, apply the ability to the in-memory data, save. If the file changed in
between, load again and **re-apply the ability** (abilities are written as functions of the current data),
up to 3 tries, then refuse with "Dayplait's data changed while the change was made; try again". No agent
change is half-applied (FR-013).

**Rationale**: today the check is safe only inside one process. A second process makes the gap real.

## R6. The open app notices changes quickly

**Decision**: while the page is visible and ready, the store asks the backend for `data_stamp`
(modified time and size, from file metadata, not a read) every 2 seconds. A different stamp from the one it
last saw or wrote runs `hydrate(true)`, which already exists and already handles unsaved changes: the
unsaved version is kept in `Backups/` as a conflict copy, the file's version is shown, and a banner
explains. Window focus keeps its existing reload.

**Why this meets FR-036**: notes autosave immediately (Notes rule 7), so unsaved text exists only
between a keystroke and its write. A change that lands inside that gap is kept in `Backups/` and the
person is told. It is not silently lost, but it is not merged either (the constitution says changes are
not merged). A test writes through the host between an edit and its save and checks the backup copy.

**Alternatives**: a file watcher crate (a new dependency); asking the app to hold writes while the
person types (needs a presence file and more states).

## R7. Diagram layout written for this app

**Decision**: `diagram.js` implements a layered layout:

1. Check the description (`validate`), with exact error positions.
2. Make the graph acyclic by reversing back-links found in a depth-first search; reversed links are
   drawn as curved arrows (`bow`) so a retry loop reads as a loop.
3. Give each part a rank (longest path), break long links into short pieces so they can be routed
   around parts.
4. Reduce crossings with four barycentre sweeps, down and up.
5. Place parts with even spacing in each rank; centre ranks against each other.
6. Groups (one level): lay out each group's parts as a block, treat the block as one part in the outer
   layout, then draw a dashed container rectangle behind it. Links between groups bind to the real parts.
7. Build elements: `rect`, `diamond` (decision), `ellipse` (start, end), `rect` with a database look
   (store), `sticky` (note), `code`; arrows with `b0`/`b1` bound to the side that faces the other end,
   a label on the arrow, and `bow` or intermediate `pts` for back-links; then `cleanBoard` and `settle`.
8. Give every part a stable key in element field `dk` so later calls and `board_get` can name it.

Sizing uses the same `wrapText` and font table the renderer uses. In the host there is no canvas, so the
existing fallback width (0.55 of the font size per character) applies. `diagram.js` adds a safety margin
(one extra line of height and 12% of width) so labels still fit with real fonts. A browser test measures
the sample diagrams with real fonts to check the margin.

**Rationale**: ELK is EPL-2.0 (not allowed, Principle V). dagre is MIT but would still leave text
measuring, groups and binding to write, and adds a dependency. The layered method is well understood and
the scale (up to 300 parts) is small.

**Limits stated to the agent**: one level of groups; at most 300 parts and 600 connections; at most 200
characters in a label.

## R8. Reading a board back

**Decision**: `read(board)` returns parts (elements with text, or any shape that has arrows bound to it),
connections (arrows with both ends bound, or `links` pairs), and groups (a dashed container rectangle that
fully holds other parts, or elements sharing `g`). Stable names come from `dk`. A part without `dk`
(drawn by hand) gets a generated name made from its element id only (for example `part-3kf9a`), so it does not change when the person retypes the label, and `diagram_update` accepts it. Duplicated `dk`
values (after a copy and paste) are made unique with a number on read.

## R9. What can and cannot be tested here

- Node tests, the vm sandbox and the diagram checks run on Linux in this session.
- Real `--io` spawning, the Windows pipe behaviour, the Windows file-replace retry, Tauri packaging and the
  open-app refresh need macOS or Windows. They run in CI and are tried by hand with a throwaway data
  folder before a release. Anything not tried is said so in the release notes (Principle IV).

## R11. Notes and the host bundle

**Decision**: abilities that touch notes call `note-editor/tree.mjs` (the note tree rules) and
`note-editor/markdown.mjs` (`split`, `read`), which are plain ES modules that the existing tests already
import under Node, and never `note-editor/schema.mjs` (it needs TipTap and a document). The host is
built into one file, `dayplait-agent.mjs`, with the project's existing Vite (Rollup) so `marked` and these
modules are inlined and the installer carries no `node_modules`. No new build dependency is added.
`marked` is already listed in `THIRD-PARTY-NOTICES.md`.

**Consequence**: note bodies stay plain Markdown, sub pages stay `::page[<id>]` markers, and the tree
comes from `parent` plus those markers (Notes rules 1 and 3). A note ability that would break the tree
(a cycle, a missing parent) is refused by `canMove` and the existing checks.

## R10. Open decisions

| Decision | Recommendation | Needed by |
|---|---|---|
| PNG pictures from the headless host | Not in this release. SVG is returned and exported. If wanted later: an MPL-2.0 rasteriser in Rust inside `--io`, flagged as unmodified use, or ask the open app to render | Slice 5 |
| Do deletions by hand also go to "recently deleted"? | Not in this release. Only agent deletions, to keep the change small. The list is general enough to add it later | Slice 3 |
| Notes: may agents ever delete or link? | No (constitution Notes rules 4 and 11). Revisit only with an amendment | Now |
| Largest diagram | 300 parts, 600 connections, 200 characters per label | Slice 2 |
| Does the Windows pipe spike pass? | Prove it first (T-spike-1); fallback is a console binary | Slice 1 |
| Host needs Node 18+ | Document it. No bundled Node | Slice 1 |
| Per-assistant keys | Later, only if asked | After release |

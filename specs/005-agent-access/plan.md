# Implementation Plan: Agent Access

**Branch**: `005-agent-access` (developed on `claude/released-versions-count-4h8ahz`) | **Date**: 2026-12-10 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/005-agent-access/spec.md`

## Summary

Let coding agents (Claude Code, GitHub Copilot, Gemini CLI, Antigravity) read and change Dayplait, and
draw diagrams on the canvas from a description. Planning against the 0.6.0-beta.1 code showed a way to
do it with **no new dependency and no second copy of the app's rules**:

- The app's rules live in `store.js` and `canvas-editor.js`, which the tests already run inside a Node
  `vm` sandbox with a stand-in for the Rust commands (`tests/helpers.js`). The agent host does the same
  thing with the real files, so a task added by an agent goes through the same `migrate`, numbering,
  blocked-reason and carry-over code as one added by hand.
- The host reaches the data folder only through the desktop executable itself, started as
  `Dayplait --io`. That mode runs the **same Rust functions** the app uses (`read_data_in`,
  `write_data_in`, backups, images), so storage rules exist once, Rust still owns all file access, and
  the universal macOS build and Windows installer need no second binary.
- A small zero-dependency Node program speaks the Model Context Protocol over standard input and output
  (what all four assistants support) and also works as a command line. It starts when an assistant
  starts it. It opens no port, so nothing listens on the computer.
- Diagrams are described as parts, connections and groups. A new pure module, `diagram.js`, checks the
  description, lays it out (a layered layout written for this app), and builds real canvas elements
  with arrows bound to shapes. It also reads a board back as a graph and checks a board for faults.
- Safety is enforced in one place (`agent/guard.js`): access key, read-only or read-and-change, page
  switches, one restore point per 30-minute burst, an activity record, and a "recently deleted" list.
- When the app is open it notices the host's write within 2 seconds, by watching the data file's size and
  modified time, and loads it through the existing conflict-safe path.

Target release: the next pre-release on the 0.6.0 line (`0.6.0-beta.2`), built on `v0.6.0-beta.1`.

## Technical Context

**Language/Version**: JavaScript (classic-script `store.js` and `canvas-editor.js`, a new classic-script `diagram.js`; Node 18 or newer for the host, on the person's computer). Rust 2021 for `--io` mode and the new commands.

**Primary Dependencies**: none added, in JavaScript or Rust. The MCP protocol is a small JSON-RPC subset written for this app (research R3). Hashing uses Web Crypto in the app and Node's `crypto` in the host.

**Storage**: the existing `dayplait-data.json` (master copy, compare-and-swap writes, 14 daily backups). New optional data fields are added in `migrate()` (`trash`, `board.origin`, element `dk`). Two new small files beside it: `agent-access.json` (settings and key hash) and `agent-activity.jsonl` (record of agent changes). Restore points are ordinary files in `Backups/` named `agent-<stamp>.json`.

**Testing**: `node --test` (new `tests/agent-*.test.js`, `tests/diagram.test.js`, `tests/mcp.test.js`, `tests/agent-coverage.test.js`); Playwright (agent-drawn board opens, drags keep arrows, Settings section, narrow window, dark mode); `cargo test` (lock, stamp, `--io` protocol, folder resolution for macOS and Windows); a real `Dayplait --io` spawn test on macOS and Windows in CI.

**Target Platform**: macOS (Apple Silicon and Intel) and 64-bit Windows 10 or 11. The host needs Node 18 or newer on the person's computer; the installers do not ship Node.

**Project Type**: desktop app plus a small companion program that ships inside the installer.

**Performance Goals**: a ten-step flow drawn in under 30 seconds end to end (SC-001, expected under 1 second); layout of 300 parts and 600 connections in under 2 seconds; an agent change visible in the open app within 5 seconds (SC-013, design target 2 seconds); a read ability returns in under 500 ms on 500 tasks and 500 plan rows.

**Constraints**: constitution v1.3.0 (data never lost, local and private, imported content untrusted, verified before shipped, free to use, small). No listening port. No network use in the host. Standard output of the host carries protocol messages only.

**Scale/Scope**: about 40 abilities across 6 pages and system; one new data field group; one Settings section; one new pure module; one host of about 6 small files.

## Constitution Check

*GATE: passes before Phase 0 and again after Phase 1 design. Two spec adjustments came out of this check; see "Spec adjustments".*

| Rule | Status |
|---|---|
| I Data never lost: every host write is a compare-and-swap through the same `write_data_in`; a restore point is kept before an agent burst; multi-step changes are one file write; a damaged file or missing folder is refused; migrations are additive and tested; deletes go to "recently deleted" | Pass (FR-005, FR-013, FR-014, FR-015). A cross-process lock closes the race between two writers (research R5) |
| II Local and private: stdio only, no socket, no network import in the host (a test greps for it), no telemetry, nothing loaded from other sites; the key is stored as a salted hash | Pass |
| III Imported content untrusted: every agent-supplied value goes through the existing `cleanEl`/`cleanBoard`, the note Markdown path and `migrate`; labels are plain text; pictures only by existing names; file names pass `safe_name` | Pass (FR-030) |
| IV Verified before shipped: unit, browser (chromium, webkit, touch), `cargo test`, and a **Windows** run of the host and `--io` tests, because the pipe and file-replace behaviour differs there; a throwaway data folder for the desktop try-out; an honest note for anything not tried (research R9) | Pass, enforced in tasks. CI gets a Windows job for `cargo test` and the host tests |
| V Free to use: no dependency added, so `THIRD-PARTY-NOTICES.md` is unchanged and `check-licences.py` must still pass. ELK was ruled out because it is EPL-2.0, which is not on the allowed list | Pass |
| VI Small and usable: no dependency; every Settings control is a labelled button, switch or input with visible focus and keyboard use; plain wording; works at 340 px and in dark mode | Pass |
| Technical constraint: "Rust backend owns all file access" | Pass. The host never opens a file itself; it asks `Dayplait --io` (research R2) |
| Technical constraint: same sidebar on every page | Pass. No sidebar change; the new controls live in Settings |
| Notes rule 1 (Markdown only), 2 (migrations, nothing dropped), 3 (tree from `parent` plus markers) | Pass. Agents create and edit notes only through the app's note functions |
| Notes rule 4 (confirmation to delete a note or collection or to unlink a task) and rule 11 (linking through a picker and confirmation) | **Adjusts the spec.** An agent cannot confirm, so these four actions are human-only (see below) |
| Notes rule 7 (autosave, no save button) | Pass. Agent writes are immediate |

Re-check after design: no violations. Items needing a decision from the owner are listed under
"Open decisions" in [research.md](research.md).

### Spec adjustments made by this plan

1. **FR-004 grows** to name four more human-only actions: deleting a note, deleting a collection, linking
   a task to a note and unlinking one. Notes rules 4 and 11 say these always need a confirmation or a
   picker, and an agent has neither. Agents can still create notes, append to them, and write a task's
   number into text.
2. **FR-015 shrinks** to tasks, plan items, questions and boards (not notes). Those deletions are
   undoable from "recently deleted". Notes and collections are not deletable by agents at all.
3. **FR-026 and FR-024:** a headless host cannot draw a PNG without a new component. Boards are returned
   and exported as **SVG** in this release. PNG stays available in the app, and stays an open decision
   (research R10).
4. **FR-036 wording:** an agent's change appears within 5 seconds. Anything unsaved in the app that
   cannot be applied is kept in `Backups/` and the person is told, which is how the app already treats a
   change made elsewhere (the window is the instant between a keystroke and its save; research R6).

## Project Structure

### Documentation (this feature)

```text
specs/005-agent-access/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── abilities.md          # every ability: name, page, access, inputs, result
│   ├── diagram-description.md # what an agent sends to draw a board, and the checks
│   └── io-protocol.md        # host <-> `Dayplait --io` messages, agent-access.json, activity file
└── tasks.md                  # created by /speckit-tasks
```

### Source Code (repository root)

```text
diagram.js               # NEW classic script (window.WDDiagram): validate, layout, build board,
                         # read board as graph, check board. Pure; no DOM. Loaded by the host.
store.js                 # migrate (trash, board.origin), trash/restore helpers, purge after 30 days,
                         # external-change watch (2 s stat poll), collection "agent-diagrams" helper
canvas-editor.js         # _t exports gain what the host needs (measure, cleanBoard already exported);
                         # element field `dk` survives copy and duplicate without clashing
Settings.dc.html         # NEW "Agent access" section: switch, level, page switches, key, setup text,
                         # activity list, restore points, recently deleted
tauri-bridge.js          # new bridge calls: dataStamp, agentSettings, agentActivity, agentPaths
agent/                   # NEW, the host (zero dependencies, Node 18+)
├── host.js              # starts the vm sandbox, wires `invoke` to `Dayplait --io`
├── mcp.js               # JSON-RPC over stdio: initialize, tools, resources, ping
├── cli.js               # `dayplait-agent <ability> '<json>'` with JSON output
├── guard.js             # key, level, page switches, restore point, activity, trash
├── registry.js          # abilities are registered here; feeds tools/list, CLI help, docs, coverage
├── mermaid.js           # (slice 5) flowchart text to a diagram description
└── abilities/           # today.js tasks.js doubts.js notes.js review.js canvas.js system.js
scripts/build-agent.mjs  # NEW: bundles the host and the sources it loads into one file (existing Vite/Rollup)
src-tauri/src/
├── lib.rs               # new commands (data_stamp, agent_settings_*, agent_activity, agent_paths);
│                        # `write_data_in` takes a lock file; path functions no longer need AppHandle
├── io.rs                # NEW: `--io` mode loop (JSON lines on stdin and stdout)
└── main.rs              # one line: run `io::serve()` when started with `--io`
src-tauri/tauri.conf.json # bundle the host file as a resource
tests/
├── diagram.test.js          # NEW: layout invariants on 20 sample descriptions, build, read, check
├── agent-guard.test.js      # NEW: key, level, pages, restore burst, activity, trash
├── agent-abilities.test.js  # NEW: each ability against the vm sandbox and a stand-in backend
├── mcp.test.js              # NEW: scripted JSON-RPC session
├── agent-coverage.test.js   # NEW: FR-034, driven by headings in docs/USAGE.md
├── agent-io.test.js         # NEW: spawns the real `Dayplait --io` (skipped where not built)
├── data.test.js             # extended: old data opens unchanged
└── browser/agent-*.spec.js  # NEW: Settings section, agent board opens and keeps arrows, narrow, dark
.github/workflows/test.yml   # a Windows job for cargo test and the host tests
docs/USAGE.md, docs/AGENTS.md, CHANGELOG.md   # updated and new
```

**Structure Decision**: single project plus a small `agent/` folder. Anything two parts share is a pure
function in `store.js`, `canvas-editor.js` or `diagram.js`, so the same code serves the app, the host and
the tests.

## Delivery slices

| Slice | Delivers | Spec stories |
|---|---|---|
| 1 | Rust `--io` mode, lock, stamp; host and MCP skeleton; key, level and page switches; Settings section; read abilities | US2, US4 (partly) |
| 2 | `diagram.js` (validate, layout, build); `diagram_create`; the agent board mark and collection; SVG render; board check | US1 |
| 3 | Write abilities for every page; restore points; activity record; recently deleted; live refresh in the open app | US3, US4 |
| 4 | `board_get`, `diagram_update`, add elements, edits to hand-drawn boards | US5 |
| 5 | Mermaid flowchart import; sequence and data-model diagrams; `docs/AGENTS.md` per assistant; command line polish | US6, US7 |

Each slice ships with its tests, its `docs/USAGE.md` and `CHANGELOG.md` lines, and a passing
`check-licences.py`. Slices 1 to 3 are the minimum for `0.6.0-beta.2`.

## Complexity Tracking

| Departure | Why it is needed | Simpler alternative rejected because |
|---|---|---|
| The desktop executable has a second mode (`--io`) that is not a window | Keeps one implementation of the storage rules in Rust, keeps Rust as the only file accessor, and rides the existing universal macOS and Windows builds | Re-writing the rules in Node needs a parity suite and drifts. A separate sidecar binary needs one build per target and a joined universal binary on macOS. A JavaScript engine inside Rust is a large new dependency |
| A hand-written MCP subset | Zero new dependencies (Principle VI), and the protocol part needed is small: initialize, list and call tools, list and read resources, ping | The official SDK pulls in a schema library and more; each addition needs a justification, a notice entry and a licence check |
| A hand-written layered layout | ELK is EPL-2.0 and not allowed (Principle V); dagre (MIT) would add a dependency and still need our own text measuring, group containers and arrow binding | Using a library for 10% of the work and writing the other 90% anyway |
| A lock file around the compare-and-swap in Rust | Two processes (the app and the host) can now write; the existing check-then-rename is safe only inside one process | Trusting the narrow window; a rare lost write breaks Principle I |

# Quickstart: Validating Agent Access

Runnable checks that prove the feature end to end. Details of each interface are in
[contracts/](contracts/) and [data-model.md](data-model.md). Use a **throwaway data folder** for every
desktop check (Principle IV); never point these at real data.

## Prerequisites

- Node 18 or newer, Rust stable, `npm ci`.
- A throwaway folder: `export DP=$(mktemp -d)` (on Windows, a new empty folder).
- A built app for the desktop checks: `npm run build && npm run tauri -- build --bundles dmg` (Windows:
  `--bundles nsis`), or `npm run tauri -- dev` while developing.

## 1. Automated checks (any computer, no desktop needed)

```
npm test                                   # includes diagram, guard, abilities, mcp, coverage tests
python3 scripts/check-licences.py          # must still pass: no dependency was added
cargo test --locked --manifest-path src-tauri/Cargo.toml   # lock, stamp, --io protocol, folder rules
npx playwright test --trace off tests/browser/agent-*.spec.js
```

Expect: all pass. The `agent-io` test is skipped where the app is not built and runs in CI on macOS and
Windows.

## 2. Draw a flow (US1, SC-001 to SC-004)

1. Seed a data folder: `Dayplait --io --data-dir $DP` is started by the host; or open the app once with
   the folder chosen in Settings.
2. Start the host with a key and ask it to draw the flow in `contracts/diagram-description.md`:
   `DAYPLAIT_KEY=<key> node agent/dayplait-agent.mjs diagram_create '<json>'`.
3. Open the app on the same folder, go to Canvas, open the board in "Agent diagrams".

Expect: one shape per part, a diamond for the decision, labelled arrows, a dashed container for
"Backend", no overlap, every label inside its shape, the "agent" mark on the board. Drag the decision:
its arrows stay attached.

## 3. Read and change (US2, US3)

```
node agent/dayplait-agent.mjs get_today
node agent/dayplait-agent.mjs task_create '{"title":"Review the API contract","due":"2026-12-12"}'
node agent/dayplait-agent.mjs task_set_status '{"id":"TASK-130","status":"blocked"}'   # refused: reason needed
```

Expect: the first answers with today's plan; the second returns the next task number and the task shows on
the Tasks page; the third is refused with a plain sentence.

## 4. Stay in control (US4, SC-006 to SC-009, SC-012)

- With access off, every request is refused. Turn it on read-only: writes are refused.
- With writing on: make two changes 1 minute apart, then one 31 minutes later (set the clock, or use the
  test hook). Expect exactly two `Backups/agent-*.json` files, listed under Restore in Settings.
- Delete a task with `task_delete`; find it under "Recently deleted by agents" and restore it.
- Ask for each action in contracts/abilities.md under "Never offered": the host has no such ability and
  says so.
- Make a new key: the old key is refused at once.
- Switch Notes off: `notes_search` is not listed, and a task that links to a note shows `hidden`.
- Run the host with the network disabled: everything still works, and `grep -rn "require('net')\|http" agent/`
  finds nothing (also a test).

## 5. The open app follows along (SC-013)

Open the app on the throwaway folder, leave it in the background, create a task through the host.
Expect it in the app within 5 seconds with no restart. Then type in a note while the host writes: the
window shows the agent's change, your unsaved text is in `Backups/conflict-*.json`, and a banner says so.

## 6. Each assistant (US7, SC-010)

For Claude Code, GitHub Copilot, Gemini CLI and Antigravity: follow `docs/AGENTS.md` on a clean machine,
then ask "what is on my plate today?". Expect today's plan. Record which assistants were tried and which
were not in `docs/releases/v0.6.0-beta.2.md` (Principle IV).

## 7. Windows

The same checks 1 to 5 on Windows 10 or 11: the `--io` pipe works from a GUI-subsystem build, the data
file can be replaced while the app has it open, and paths with spaces and non-ASCII characters work.

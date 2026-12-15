# Implementation Plan: Arrow Data Model

**Branch**: `claude/dreamy-lovelace-696yyo` | **Date**: 2026-12-15 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/011-arrow-data-model/spec.md`

## Summary

Give every arrow two new stored records: for each end, what it is attached to and where (`ends`), and an ordered list of bend points (`bends`). The arrow's existing fields (`pts`, `b0`, `b1`, `cp`, `bow`) stay and are kept in step, so older Dayplait versions and every current drawing and editing path keep working. One new section in `canvas-editor.js` converts old arrows, repairs bad data and keeps the two forms in step; `settle()` (which already moves attached ends when an object changes) is extended to the new end kinds. Nothing about how a board looks or how it is edited changes.

## Technical Context

**Language/Version**: JavaScript (browser, no build step for pages), Node for tests, Rust Tauri shell (unchanged)

**Primary Dependencies**: none new

**Storage**: board data inside the saved data file (`board.els[]` elements); two new optional fields on arrows and lines; no new file, no new preference

**Testing**: `node --test` (`npm test`): `tests/arrow-model.test.js` loads `canvas-editor.js` as `tests/canvas.test.js` does; a browser check with Playwright on the Vite server for "looks the same"; the previous release's code as the "older app" in one test (FR-013)

**Target Platform**: Tauri desktop (macOS, Windows) and browsers

**Project Type**: desktop-app (web UI in a Tauri shell)

**Performance Goals**: a 2,000-arrow board opens and drags no slower than before (SC-005)

**Constraints**: offline, no new dependency, CSP unchanged; no visible change (FR-012); boards saved before this change open identically (FR-004); older versions still draw every arrow (FR-013)

**Scale/Scope**: one file touched for logic (`canvas-editor.js`), plus tests and docs

## Constitution Check

| Principle | Result |
|-----------|--------|
| I. User data never lost | Pass, and the focus of the work: the conversion only adds fields and never deletes `pts`, `b0`, `b1`, `cp` or `bow`; a backup is already taken before replacements; tests check arrow counts and positions before and after (SC-001, SC-002, SC-006). |
| II. Local and private | Pass: nothing leaves the computer. |
| III. Imported content untrusted | Pass: `cleanEl` repairs the new fields like the others (kinds from a fixed list, numbers checked and limited, ids matched against a safe pattern, at most 50 bends). Assistant and imported boards go through it. |
| IV. Verified before shipped | Gate: the migration is tested on sample boards of every old arrow kind; "looks the same" is checked in a running app with a before/after screenshot of the same board; the older-version case is tested with the previous release's code; what was not tried is stated. |
| V. Free and shareable | Pass: no dependency. |
| VI. Small and usable | Pass: no visible change, no new control. |

No violations. Re-check after design: still passes.

## Project Structure

### Documentation (this feature)

```text
specs/011-arrow-data-model/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── arrow-format.md
└── tasks.md             # created by /speckit-tasks
```

### Source Code (repository root)

```text
canvas-editor.js              # new section "arrow ends and bends": convert, repair, keep in step; settle() extended; cleanEl() calls it
tests/arrow-model.test.js     # new; added to the test script in package.json
tests/fixtures/arrows-old.json # old-format sample board (every arrow kind), used by the tests
docs/USAGE.md                 # the stored form, for people who write boards by hand or from an assistant
agent/coverage.json           # only if a new usage guide heading is added
CHANGELOG.md
```

**Structure Decision**: Single project. The logic stays in `canvas-editor.js` next to `settle()`, `loosen()` and `rebind()`, which it works with. No new module, so pages and tests need no loading changes.

## Dependencies and order

1. The format and conversion (pure functions, tested without a screen).
2. Wire it into loading (`cleanEl`) and into every change (`settle`).
3. Extend `settle` and the copy and paste paths to the new end kinds.
4. Check boards in a running app, then the docs and release notes.

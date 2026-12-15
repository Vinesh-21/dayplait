# Implementation Plan: Spell Check

**Branch**: `claude/dreamy-lovelace-696yyo` | **Date**: 2026-12-15 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/010-spell-check/spec.md`

## Summary

Use the spell checker that comes with the computer or web view, and control it from one place. Every writing field is marked as prose (checked) and every technical field is marked as technical (never checked); one Settings switch turns checking on or off for the whole app and the choice is remembered. A small script in `store.js` applies the rule to the fields on each page, including fields that appear later (notes editor, canvas text box). No dictionary is shipped and no text leaves the computer.

## Technical Context

**Language/Version**: JavaScript (browser, no build step for pages), Node for tests, Rust Tauri shell (unchanged)

**Primary Dependencies**: none new

**Storage**: one saved preference (on or off), kept where the other preferences are; the personal dictionary belongs to the computer's checker, not to Dayplait

**Testing**: `node --test` (`npm test`) for the rule and the setting; Playwright in a real browser for what each field is told; a check in the desktop app on Mac and Windows for the actual red marks (see research R5)

**Target Platform**: Tauri desktop (macOS WebKit view, Windows WebView2) and browsers

**Project Type**: desktop-app (web UI in a Tauri shell)

**Performance Goals**: no noticeable lag typing in a 20,000-word note

**Constraints**: offline, no telemetry, no new dependency, CSP unchanged, saved text unchanged

**Scale/Scope**: about 70 text fields across nine pages, two editors (notes, canvas text box)

## Constitution Check

| Principle | Result |
|-----------|--------|
| I. User data never lost | Pass: marking only sets a display attribute; stored, exported and backed-up text is untouched (test). The only new saved item is an on/off preference. |
| II. Local and private | Pass, with a check: the checker is the computer's own. Some browsers can send text to an online service for spell checking when a person turns that on in the browser; the desktop app must be confirmed not to do so (research R4). |
| III. Imported content untrusted | Pass: nothing imported is used; the script sets only fixed attribute values. |
| IV. Verified before shipped | Gate: the field list is tested in a browser; the real marks and suggestions must be tried in the desktop app on Mac and Windows with a throwaway storage folder; anything not tried is stated in the release notes. |
| V. Free and shareable | Pass: no dependency or dictionary added. |
| VI. Small and usable | Pass: one labelled setting, keyboard reachable; no new window. |

No violations. Re-check after design: still passes, with the right-click choice in research R3 settled (block menu kept; Shift + right-click for spelling).

## Project Structure

### Documentation (this feature)

```text
specs/010-spell-check/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── field-rules.md
│   └── settings-control.md
└── tasks.md             # created by /speckit-tasks
```

### Source Code (repository root)

```text
store.js                      # the setting, the rule applied to every field, watching for new fields
*.dc.html                     # technical fields marked; Settings gets the switch
note-editor/schema.mjs        # inline code marked as not checked
note-editor/blocks.mjs        # code block (already off)
note-editor/index.mjs         # marks the editing area as prose, re-applies when a note opens
agent/coverage.json           # "Spell check" usage guide entry (screen-only feature)
canvas-editor.js              # canvas text box checked; code and diagram boxes not
tests/spellcheck.test.js      # new
CHANGELOG.md docs/USAGE.md
```

**Structure Decision**: Single project. One rule in `store.js` so pages cannot drift apart.

## Complexity Tracking

None.

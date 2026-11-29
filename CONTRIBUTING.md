# Contributing to Dayplait

Thank you for helping. For anything larger than a small fix, please open an issue first so we can agree on the approach.

## Set up
You need Node.js 20 or newer. The desktop app also needs Rust and the [Tauri prerequisites](https://tauri.app/start/prerequisites/). Testing all the Rust code also needs [CMake](https://cmake.org/download/) and a C++ compiler, to build the speech engine (on a Mac: `brew install cmake`).

```
npm install
npm run dev            # web preview, data kept in the browser
npm run tauri -- dev   # desktop app
```

The desktop app uses your real Dayplait data. Choose a throwaway folder in Settings while developing.

## Check your change
```
npm test
npm run build
cargo test --workspace --manifest-path src-tauri/Cargo.toml
npm run test:browser          # after npm run build
python3 scripts/check-licences.py
```
Browser tests need `npx playwright install chromium webkit` once. `npm run test:browser` first builds the program that answers the assistant's commands; to run `npx playwright test` yourself, build it with `cargo build -p dayplait-assistant --example harness --manifest-path src-tauri/Cargo.toml`. They run the built app in the engines behind the Windows and Mac apps, also with a touch screen, under the desktop app's security policy. Use invented data only.

## Layout
| Path | Contents |
|---|---|
| `*.dc.html` | One page each: a template and a React component |
| `_runtime/dc.js` | Renders the templates. The syntax is described at the top of the file |
| `store.js` | Data, saving, backups and shared dialogs |
| `canvas-editor.js` | The whiteboard |
| `note-editor/`, `note-editor.css` | The note editor. `markdown.mjs` converts stored notes and needs no browser |
| `tauri-bridge.js`, `src-tauri/` | Desktop storage |
| `src-tauri/assistant/` | The assistant's rules, key storage and networking (being built); `assistant-ui.mjs` is its page's logic |
| `src-tauri/voice/` | Speech to text on the computer; `vendor/` holds the engine's source, unmodified |
| `tests/` | JavaScript tests; `tests/browser/` holds the browser tests |
| `scripts/` | Licence check, third-party notices, a local check of your own notes |
| `specs/` | Specifications and plans |

## Rules
- **Never lose user data.** A failed read must not lead to a write, and anything replaced must be recoverable. Add a test for changes to saving, migration or import.
- **Treat imported content as untrusted.** Check and escape values from backups, boards and libraries.
- **Stay offline.** Do not load scripts, fonts or images from other websites.
- **Keep it small.** Explain why any new dependency is needed.
- **Keep it accessible.** Controls need labels and must work from the keyboard.

## Licensing
By contributing you agree that your work is released under the [MIT License](LICENSE). Only add code, fonts, icons or drawings that you wrote or whose licence allows redistribution, and say where they came from. Do not add company logos. After changing dependencies, fonts or libraries, run `python3 scripts/third_party_notices.py` and `python3 scripts/check-licences.py`; pull requests are checked for both.

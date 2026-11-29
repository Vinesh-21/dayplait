<img src="app-icon.svg" alt="" width="96">

# Dayplait

A free, open-source desktop app that keeps your working day in one place. It runs on your own computer: no account, no server, and it sends your data nowhere.

![Today page with the day's plan, open questions and standup summary](docs/images/today.png)

## What it does
- **Today:** plan the day, note unplanned work and write a day log. Unfinished items carry over.
- **Tasks:** a board and a list, with dates, progress logs and a reason whenever something is blocked.
- **Doubts:** questions you are waiting on, grouped by person, with a ready-made nudge message.
- **Notes:** write formatted notes without knowing Markdown: a `/` menu, tables, pictures and links to other notes and tasks. They are stored as Markdown, with tags.
- **Canvas:** an Excalidraw-style whiteboard with boards and collections, layers and groups, images, arrows that stay attached to shapes, PNG and SVG export, and `.excalidrawlib` libraries.
- **Review:** a weekly summary and a standup draft.
- **Assistant:** a preview of a planned voice and chat helper. It is a mock and changes nothing.

![Canvas page with a flow diagram](docs/images/canvas.png)

## How to use it
The [usage guide](docs/USAGE.md) goes through every page: what each button does, when you would use it and how the pages connect.

## Download
Get the latest installer from the [Releases](../../releases/latest) page.

| System | File | Needs |
|---|---|---|
| macOS (Apple Silicon and Intel) | `Dayplait_<version>_universal.dmg` | macOS 10.15 or later (up to version 0.5.1: 10.13) |
| Windows | `Dayplait_<version>_x64-setup.exe` | 64-bit Windows 10 or 11 |

**macOS:** open the disk image and drag Dayplait onto Applications. The app is not notarised by Apple, so the first launch is blocked. Open **System Settings → Privacy & Security**, scroll down and choose **Open Anyway** (on older versions, right-click the app and choose Open).

**Windows:** run the setup file. It installs for your account only, so it does not ask for administrator rights, and fetches Microsoft's WebView2 runtime if it is missing. The installer is not code-signed: if SmartScreen appears, choose **More info**, then **Run anyway**.

`SHA256SUMS.txt` on each release lists the checksums of the installers.

## Storage
Open **Settings** in the app to choose where `dayplait-data.json` is kept. Exports go to `Exports/`, note files to `Notes/`, Excalidraw libraries (`.excalidrawlib`) to `Libraries/` and backups to `Backups/` inside that folder. Pictures added to notes and the canvas are kept in `Images/`, so move that folder together with the data file. A JSON export from Review includes them.

Dayplait protects that file:
- If it cannot be read, or the folder is unavailable, the app says so and writes nothing.
- If it was changed elsewhere (another computer or a sync service) while you had unsaved changes, that version is loaded and yours is saved to `Backups/`. Changes are not merged, so avoid editing on two computers at once.
- A copy is kept for each of the last 14 days on which the data changed, and before a restore or delete-all. Restore one in Settings.

## Upgrading from the previous name
This app was previously called Workday. On first start Dayplait picks up that app's settings and storage folder. `workday-data.json` is renamed to `dayplait-data.json`, with a copy saved as `Backups/before-rename.json`. If you used the default folder, its contents are copied to Dayplait's own folder.

Close the old app before starting Dayplait, and uninstall it afterwards. The two do not share data from then on.

## Canvas libraries
Download a library from <https://libraries.excalidraw.com>, then drop the file on the Dayplait window or use Library, then Import. Items can be clicked or dragged onto the board.

## Develop
```
npm install
npm run dev            # web preview at http://localhost:5173 (data kept in the browser)
npm run tauri -- dev   # desktop app with live reload (needs Rust)
npm run tauri -- build --bundles dmg   # build an installer (Windows: --bundles nsis)
npm test               # data, note format, canvas and page runtime tests
cargo test --workspace --manifest-path src-tauri/Cargo.toml   # desktop code tests (run npm run build first; needs CMake)
npx playwright install chromium webkit            # once per computer
npm run build && npm run test:browser             # the built app in real browser engines
python3 scripts/check-licences.py                 # every shipped licence is allowed
```
The note editor is in `note-editor/`; its design is in `specs/001-wysiwyg-note-editor/`.

## Release
1. Set the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, and in both lock files.
2. Add the changes to `CHANGELOG.md` and write the release notes in `docs/releases/v<version>.md`.
3. Optionally run the **Build and release** workflow by hand to check that the installers build; this publishes nothing.
4. Push a tag such as `v0.4.0`. The workflow tests and builds on macOS and Windows and, if both succeed, publishes the release with its installers and checksums.

## Contributing
Bug reports and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem, follow [SECURITY.md](SECURITY.md).

## Licence
Dayplait is released under the [MIT License](LICENSE). Bundled fonts, canvas libraries and dependencies keep their own licences, listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). After adding or upgrading a dependency, font or library, regenerate that file with `python3 scripts/third_party_notices.py`. Both files are included in the installers.

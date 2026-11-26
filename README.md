<img src="app-icon.svg" alt="" width="96">

# Dayplait

A free, open-source desktop app that keeps your working day in one place. It runs on your own computer: no account, no server, and it sends your data nowhere.

![Today page with the day's plan, open questions and standup summary](docs/today.png)

## What it does
- **Today:** plan the day, note unplanned work and write a day log. Unfinished items carry over.
- **Tasks:** a board and a list, with dates, progress logs and a reason whenever something is blocked.
- **Doubts:** questions you are waiting on, grouped by person, with a ready-made nudge message.
- **Notes:** Markdown notes with tags and links to other notes and tasks.
- **Canvas:** an Excalidraw-style whiteboard that imports `.excalidrawlib` libraries.
- **Review:** a weekly summary and a standup draft.
- **Assistant:** a preview of a planned voice and chat helper. It is a mock and changes nothing.

![Canvas page with a flow diagram](docs/canvas.png)

## Download
Get the latest installer for macOS or Windows from the [Releases](../../releases) page.
The builds are not code-signed. On macOS, right-click the app and choose Open the first time. On Windows, choose More info, then Run anyway.

## Storage
Open **Settings** in the app to choose where `dayplait-data.json` is kept. Exports go to `Exports/`, note files to `Notes/`, Excalidraw libraries (`.excalidrawlib`) to `Libraries/` and backups to `Backups/` inside that folder.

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
npm run tauri -- build # build an installer for your OS
npm test               # data, canvas and page runtime tests
cargo test --manifest-path src-tauri/Cargo.toml   # storage backend tests (run npm run build first)
```

## Release
Push a tag such as `v0.3.0`. The workflow in `.github/workflows/release.yml` builds macOS (Apple Silicon and Intel) and Windows installers and attaches them to a GitHub release.

## Contributing
Bug reports and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem, follow [SECURITY.md](SECURITY.md).

## Licence
Dayplait is released under the [MIT License](LICENSE). Bundled fonts, canvas libraries and dependencies keep their own licences, listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). After adding or upgrading a dependency, font or library, regenerate that file with `python3 scripts/third_party_notices.py`. Both files are included in the installers.

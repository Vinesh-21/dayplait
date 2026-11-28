# Dayplait Constitution

## Core Principles

### I. User Data Is Never Lost (NON-NEGOTIABLE)
- A data file that cannot be read, or a storage folder that is unavailable, MUST NOT lead to a
  write. The app MUST say so and offer a way to recover.
- The desktop app MUST keep a copy before data is replaced or wholly deleted, including restore,
  delete-all, replacing a damaged file and resolving a change made elsewhere.
- Deleting a single item MUST ask for confirmation or be undoable.
- Data written by earlier versions MUST still open. A change to the data format MUST migrate it.
- A change to saving, migration or import MUST come with a test.

Rationale: people keep their working record in Dayplait. Losing it costs more than any feature
is worth.

### II. Local and Private
- The app MUST work offline, with no account and no server.
- The app MUST NOT send user data anywhere, and MUST NOT collect telemetry.
- Scripts, fonts, images and libraries MUST ship with the app. Nothing is loaded from other
  websites.

Rationale: "it sends your data nowhere" is a promise made to every user.

### III. Imported Content Is Untrusted
- Values from backups, board files, libraries, pictures and the clipboard MUST be validated or
  escaped before they are stored or drawn.
- Imported content MUST NOT be able to run code or add markup. Scripts and event handlers MUST
  be removed from imported SVG.
- File names used by the desktop backend MUST be checked so that nothing is read or written
  outside the intended folders.
- Pages MUST work under the Content Security Policy in `src-tauri/tauri.conf.json`. Loosening it
  requires an amendment to this constitution.

Rationale: files are shared between people, so any of them may be hostile.

### IV. Verified Before Shipped (NON-NEGOTIABLE)
- A bug MUST be reproduced before it is fixed, and covered by an automated test wherever the
  repository's tests can express it.
- `npm test`, `npm run build` and `cargo test` MUST pass before a push to `main` and before a
  release tag.
- A change to what people see or click MUST be tried in a running app, including narrow windows
  and with side panels open.
- Anything not verified, such as behaviour on an operating system that was not tried, MUST be
  stated plainly in the pull request or release notes.
- Trying out the desktop app MUST NOT put real user data at risk. Use a throwaway storage folder.

Rationale: layout and platform faults pass unit tests, and an honest "untested" lets people judge
the risk.

### V. Free to Use and Share
- Dayplait is released under the MIT License, and contributions are accepted on the same terms.
- Code, fonts, icons and drawings MUST be original or carry a licence that allows
  redistribution, with their source recorded.
- Company logos MUST NOT be added.
- New code dependencies, direct and indirect, MUST be under MIT, BSD, Apache-2.0, ISC, Zlib or
  Unicode-3.0. Where a package offers a choice of licences, one of these being offered is enough.
- MPL-2.0 is allowed only for packages used unmodified, and each use MUST be flagged.
- GPL, AGPL, LGPL and commercial or paid packages MUST NOT be shipped.
- Tools used only for development and never distributed MAY use other licences when the maintainer
  records the exception.
- Every pull request MUST be checked automatically for licences outside these rules.
- `THIRD-PARTY-NOTICES.md` MUST be regenerated when dependencies, fonts or libraries change, MUST
  list every shipped package, direct and indirect, with its version and licence text, and MUST ship
  in the installers with `LICENSE`. A release MUST NOT proceed with a shipped package missing.

Rationale: anyone must be able to use, change and redistribute the whole product safely.

### VI. Small and Usable
- A new dependency MUST be justified in the change that adds it.
- Controls MUST have accessible labels and MUST work from the keyboard.
- No supported window size may put a function out of reach or make text unreadable. The
  smallest supported window is set in `src-tauri/tauri.conf.json`.
- User-facing text MUST be plain and say what happens.

Rationale: a small app is easier to trust and maintain, and a control nobody can reach does not
exist.

## Technical Constraints

- **Desktop shell:** Tauri 2 with a Rust backend that owns all file access.
- **Pages:** one `*.dc.html` file per page, rendered by `_runtime/dc.js` with the bundled React.
  Shared data and dialogs live in `store.js`; the whiteboard lives in `canvas-editor.js`.
- **Storage:** `dayplait-data.json` in the chosen folder is the master copy. A write MUST NOT
  overwrite a version the app has not seen. Pictures are kept in `Images/` and backups in
  `Backups/`.
- **Platforms:** macOS (Apple Silicon and Intel) and 64-bit Windows. A change MUST NOT rely on
  something only one of them provides without an equivalent on the other.
- **Sidebar:** every page carries the same sidebar, and a change to it MUST be made on all of
  them.

## Development Workflow and Release Gates

**Changes**
- Anything larger than a small fix starts with an issue that agrees the approach.
- Contributors work in a fork and open a pull request against `main`.
- A pull request states what changed, why, and how it was checked.
- A change in behaviour updates `docs/USAGE.md` and `CHANGELOG.md` in the same change.

**Releases**
1. Set the same version in `package.json`, `src-tauri/tauri.conf.json` and
   `src-tauri/Cargo.toml`.
2. Update `CHANGELOG.md` and write `docs/releases/v<version>.md`.
3. Confirm the checks in Principle IV.
4. Push the tag `v<version>`. The release workflow MUST test and build on macOS and Windows, and
   publishes only if both succeed.
5. Installers are published with their checksums. While they are unsigned, the release notes
   MUST say how to open them.

A published release MUST NOT have its installers replaced. Ship a new version instead.

## Governance

This constitution takes precedence over other project practices. `CONTRIBUTING.md` gives day to
day guidance; where the two disagree, this document applies and the other is corrected.

**Amendments** are made by a change to this file that states the reason and any work needed to
bring the project into line. The maintainer approves them.

**Versioning** follows semantic versioning:
- MAJOR: a principle is removed or redefined in a way that is not backward compatible.
- MINOR: a principle or section is added, or guidance is materially expanded.
- PATCH: wording is clarified without changing what is required.

**Compliance** is checked when each pull request is reviewed and before each release. A departure
MUST be explained in the pull request and approved by the maintainer. The principles marked
NON-NEGOTIABLE allow no departure.

**Version**: 1.1.0 | **Ratified**: 2026-11-28 | **Last Amended**: 2026-11-28

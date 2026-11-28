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
- The app is local by default: until the user adds a cloud model and agrees to it, user data
  MUST NOT leave the computer.
- The app MUST work offline, with no account of its own and no server of its own. Only a cloud
  model the user chose to add MAY need the internet and an account with its provider, and the
  speech model allowed below MAY need the internet to be downloaded. Everything else MUST work
  without them.
- The app MUST NOT send user data anywhere, except to a cloud model under the next rule. It MUST
  NOT collect telemetry.
- User data MAY be sent to a cloud model only when all of these hold:
  - the user added that model and has selected it;
  - the user agreed to that model before anything was sent to it, having been told what kinds of
    data can be sent and to whom. The agreement can be withdrawn, and is asked again if the
    model's provider, address or key changes. A new value in an environment variable the user
    named cannot be noticed, and the app says so when it is chosen;
  - it is sent because of a request the user makes, never in the background;
  - only what that request needs is sent, never the whole data file;
  - it goes to the address the user chose, through no server run by the project, though a proxy
    set by the user or their computer may carry it. The connection is encrypted unless it stays
    on the user's computer, and certificate checking is never turned off;
  - the user can see what was sent.
- With a model that runs on the user's computer, user data MUST NOT leave the computer. A model
  that is not known to run there counts as a cloud model.
- The app MUST NOT change to another model by itself.
- Keys, tokens and proxy passwords are supplied by the user. When the app stores one, it MUST
  use only protected storage: the system's secure storage, or where that is blocked and the
  system offers one, its per-user encrypted storage, apart from the data file, backups and
  exports. The user MAY instead name an environment variable, of which only the name is stored,
  or have a key held in memory until the app closes. They MUST NOT be written in readable form
  to the data file, backups, exports, logs, error messages, crash reports or the record of what
  was sent.
- Scripts, fonts, images and libraries MUST ship with the app. Nothing is loaded from other
  websites, with one exception: a speech model, downloaded only after the user agrees to that
  download, having been told its size and where it comes from. The app MUST check that the file
  is the expected one before using it. The model's licence MUST meet Principle V and be listed
  with the third-party notices.
- The readme, usage guide and release notes MUST say plainly when the app sends data, what it
  sends and to whom.

Rationale: the promise made to every user is that Dayplait sends their data nowhere unless they
choose a cloud model and agree to it, and then only what their request needs, to that provider.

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

**Amendment 2.0.0 (2026-11-28).** Principle II now has one exception to sending nothing: requests
to a cloud model the user chooses. It also says how such requests may travel and how keys, tokens
and proxy passwords are kept, and allows one download: a speech model the user agrees to. Reason:
the Assistant (`specs/002-ai-assistant/`) lets users bring their own model, in the cloud or on
their computer. Work needed before a release that can use a cloud model: build the rules above
with tests, and correct the readme, usage guide, release notes and the Assistant page's own notes
in that release.

**Compliance** is checked when each pull request is reviewed and before each release. A departure
MUST be explained in the pull request and approved by the maintainer. The principles marked
NON-NEGOTIABLE allow no departure.

**Version**: 2.0.0 | **Ratified**: 2026-11-28 | **Last Amended**: 2026-11-28

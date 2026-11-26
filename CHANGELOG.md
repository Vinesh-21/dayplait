# Changelog

## 0.3.0

First release as Dayplait, under the MIT License.

### Changed
- New name and logo. Settings and data from the previous app are picked up on first start.
- New page runtime. The AWS, Azure, HashiCorp and DevOps libraries are no longer bundled.
- Interface fonts are included, so the app works offline.
- Deleting asks for confirmation.

### Added
- Daily backups, a backup before restoring or deleting everything, and restore in Settings.
- Recovery screen when the data file cannot be used.

### Fixed
- A data file that could not be read could be overwritten with an empty workspace.
- A missing storage folder was silently replaced by the default one.
- Changes made on another computer could be overwritten.
- The weekly review lost unfinished work, and task changes rewrote past days.
- Task numbers could be reused.
- Imported canvas files could inject markup.
- Canvas problems with pasting, menus, undo, the keyboard and rotated shapes.
- Some buttons and the Assistant README window were unstyled.

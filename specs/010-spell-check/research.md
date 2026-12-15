# Research: Spell Check

## R1. Whose checker
- **Decision**: Use the checker built into the web view (Chromium in Windows WebView2, WebKit on macOS) through the standard `spellcheck` attribute on each field.
- **Rationale**: Offline, no dependency, follows the computer's language and personal dictionary (FR-007, FR-009, FR-005). The person gets suggestions, ignore and add-to-dictionary from the system menu.
- **Alternatives**: Ship a dictionary and a JavaScript checker (typo.js and similar): rejected, it adds a dependency, size and licence work, and needs its own dictionary UI. Online checker: rejected, it breaks the "nothing leaves the computer" rule.

## R2. What the app does today
- **Finding**: Only two places say anything: the code box on the canvas and the code block in notes are set to not check. Every other field uses the web view's default, which differs by field type and by platform, so what is marked today is unpredictable. Nothing is marked or unmarked on purpose.
- **Decision**: State it explicitly on every field: prose on, technical off, and let one setting override all of them.

## R3. Right-click in notes hides the spelling menu
- **Finding**: In a note, right-click opens Dayplait's own block actions menu and cancels the system menu (`note-editor/index.mjs`, the `contextmenu` handler). Spelling suggestions live in the system menu, so they are not reachable by a plain right-click in a note. Shift + right-click already falls through to the system menu.
- **Decision (needs your call)**: Recommended: keep the actions menu on plain right-click, and tell people that Shift + right-click shows spelling suggestions (in the usage guide and the Settings help line). Alternative: show the system menu on plain right-click and open the actions menu from the block handle only: better for spelling, but changes how notes are used today. The canvas ignores right-click on text boxes and is not affected.

## R4. Does the desktop view send text out
- **Finding**: Not confirmed. The desktop app uses the operating system's own checker, which works offline, but I have not checked it on either system here.
- **Decision**: Add a check to the verification pass: with the network off, marks and suggestions still work, and no request appears for typed text.

## R5. What can be tested here
- **Finding**: A headless browser here can show which fields are told to check and which are not (the `spellcheck` value), and that saved text is unchanged. It cannot show the red marks or the suggestion menu, and cannot run the Mac or Windows apps.
- **Decision**: Tests cover the rule per field; the marks themselves are a manual check on Mac and Windows, recorded in the release notes if not done.

## R6. Inline code inside a note
- **Decision**: Give the inline code element `spellcheck="false"` through the editor's code mark; web views skip a marked child inside an editable area. Code blocks are already off. To be confirmed in the desktop check.

## R7. The setting
- **Decision**: One preference, `wd-spellcheck`, on unless set to off, stored with the other preferences; Settings gets a labelled switch. The rule re-applies at once to every field, and a watcher applies it to fields that appear later (a note opened, a canvas text box, a dialog). No restart needed (FR-010).
- **Alternatives**: Per-page switches: rejected by the spec (Q1).

## R8. Reminders
- **Decision**: No reminders exist; the rule "reminder titles are prose" is written in the field rules and tested with a fake field only.

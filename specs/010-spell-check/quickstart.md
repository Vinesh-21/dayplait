# Quickstart: validating Spell Check

Prerequisites: `npm install`; a throwaway storage folder for the desktop app.

1. `npm test`: `tests/spellcheck.test.js` checks the rule for every field, the setting (default on, off, unreadable value), and that saved text is unchanged.
2. `npm run dev`, then in a browser: open each page; the test script reads each field's `spellcheck` value. Prose fields say true, technical fields false. Turn the setting off in Settings: every field says false at once; back on: restored, with no reload.
3. Desktop app on **macOS** and **Windows** (cannot be done in this environment):
   - Type `teh` into a note, a doubt, a doubt answer, a task title, a canvas text box, quick capture and the assistant box: each shows a mark.
   - Type `teh` in a code block, inline code, a canvas code object, a link field and a search box: none shows a mark.
   - Pick a suggestion; add a word to the dictionary and restart: it stays accepted.
   - Switch the network off: marks and suggestions still work.
   - Setting off: no marks anywhere.
4. Shift + right-click in a note shows the system menu with suggestions (research R3).

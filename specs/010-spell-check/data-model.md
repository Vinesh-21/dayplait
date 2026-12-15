# Data Model: Spell Check

No change to the stored data (notes, tasks, boards and the rest are untouched).

## Spell check setting

| Field | Type | Meaning |
|-------|------|---------|
| `wd-spellcheck` | boolean preference | Off only when the person turned it off. Missing, unreadable or any other value means on. |

Stored beside the other preferences (such as the notes sidebar width). It is not part of the data file or of backups, like the other display preferences.

## Field kinds

| Kind | Examples | Rule |
|------|----------|------|
| Prose | note text, doubt text and answer, nudge text, task title, description, sub task and log text, canvas text, shape and sticky text, quick capture, assistant box, reminder title | Checked when the setting is on |
| Technical | code and diagram source, links, task numbers, dates, people's names, board, collection and tag names, search and filter boxes, file names, number and size fields, inline code | Never checked |

A field is prose unless it is marked technical.

## Personal dictionary

Held by the computer's checker, not by Dayplait; not stored, exported or backed up by the app.

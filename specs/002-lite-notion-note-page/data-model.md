# Data Model: Lite-Notion Note Page

## Stored data

### Note (existing `d.notes[]`, two new fields)

| Field | Type | Rules |
|---|---|---|
| `id`, `title`, `body`, `tags`, `task`, `pinned`, `createdAt`, `updatedAt` | as today | unchanged; `tags` and `pinned` stay stored though no longer shown |
| `tasks` (new) | list of task ids | unique, non-empty strings; `task` is always its first entry (or empty); built from `task` for older notes |
| `parent` (new) | note id or empty | must name another existing note; never itself or one of its descendants; else emptied |
| `collection` (new) | collection id or empty | must name an existing collection; else emptied |

### Migration (in `migrate()` in `store.js`, safe to run repeatedly)

1. Every note without a text `parent` or `collection` gets an empty one. Nothing else is touched.
2. A `parent` that is missing, is the note itself, or forms a loop is emptied (a loop is cut at the note
   met twice).
3. A `collection` naming a missing collection is emptied.
4. For each note with a parent, if the parent's body has no `::page[<id>]` line, one is appended
   (clarification 1). Existing text and spacing are kept exactly.
5. `updatedAt` is not changed by migration.

Old data therefore opens as: every note at the top level, all content unchanged (FR-022, FR-025).

### Page row (in a note's `body`)

One line `::page[<noteId>]`, shown with a fixed page symbol (no icon field is stored). See [contracts/page-marker.md](contracts/page-marker.md).

### Collection (existing `d.collections[]`)

Unchanged fields. Deleting one clears `collection` on boards and notes.

## Derived data (never stored)

| Name | Definition |
|---|---|
| Children of N | notes whose `parent` is N, ordered by the position of their first row in N's body; any without a row are placed last (the repair then adds it) |
| Tree position | a note appears once, under its `parent`, at its first row's position |
| Descendants of N | children, their children, and so on |
| Backlinks of N | notes whose body holds `[[N's title]]` (existing rule) |
| Delete count of N | number of descendants |

## State changes

| Action | Result |
|---|---|
| Page from "/" menu | new note (`parent` = current, same `collection`, empty body, title "Untitled"); row inserted at the cursor |
| Delete page row | row removed; child `parent` emptied; child's collection unchanged |
| Drag onto the middle of note T | allowed only if T is not the note or a descendant; row removed from the old parent's body; `parent` = T; row appended to T's body |
| Drag out / "Top level" | row removed from old parent's body; `parent` emptied |
| Delete note | desktop: a backup is kept first (FR-025a); note and all descendants removed; its row removed from its parent's body; browser: an Undo is offered |
| Drop on the top or bottom edge of note T | the note takes T's parent (its row goes beside T's row) or, if T is top level, T's collection and a place beside it in the stored order |
| Drop on a collection group or Unsorted | row removed from the old parent; `parent` emptied; `collection` set for the note and its pages |
| Delete collection | `collection` emptied on notes and boards (they show under Unsorted); none deleted |
| Delete task | the id is removed from every note's `tasks`, and `task` becomes the first remaining |
| Move a note to another collection | `collection` set; descendants keep their own (a child may sit in another collection) |

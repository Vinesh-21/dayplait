# Data Model: Single-Surface Note Editor

## Stored data

Nothing about a note's stored shape changes. `body` remains Markdown text.

### Note (existing, `d.notes[]`)
| Field | Type | Rules |
|---|---|---|
| `id` | text | unique |
| `title` | text | used by `[[links]]` |
| `body` | text, Markdown | changed only by editing (FR-019, FR-020) |
| `tags` | list of text | unchanged |
| `task` | task id or empty | unchanged |
| `pinned` | true or false | unchanged |
| `createdAt`, `updatedAt` | time | `updatedAt` moves only when `body` or another field changes |

### Workspace flag (new, `d.noteEditor`)
| Value | Meaning |
|---|---|
| absent | The new editor has not yet been used with this data |
| `1` | The first-use copy has been made (FR-023) |

Transition: on first opening a page with the editor, if absent, make a backup named
`before-new-editor-<time>`, then set `1`. Editing stays disabled until the backup succeeds. If it
fails, notes are shown read-only with the reason. Browser mode has no backup folder and only sets
the flag. Every change from either page, including ticking a to-do in a static note, waits for
this. `store.js` must keep this field through loading and repair.

### Picture (existing storage, new use)
| Item | Rules |
|---|---|
| Name | `<sha-256>.<png\|jpg\|gif\|webp\|svg\|bmp>`, as today |
| Place | `Images/` beside the data file; IndexedDB in a browser |
| Limit | 20 MB; SVG stripped of scripts and event handlers; same checks as the canvas |
| Reference | an image line in a note body, or a canvas element |
| Deletion | never by this feature (FR-043) |

`WD.images.names(data)` must also collect names referenced by note bodies, so that JSON backups
and board files keep including every picture in use.

## Editing model (in memory only)

### Segment
One block's slice of the stored text.

| Field | Meaning |
|---|---|
| `sid` | number identifying the segment within this load |
| `gap` | blank lines before the block, exactly as stored |
| `raw` | the block's own lines including line endings, exactly as stored |
| `node` | the editor node first built from it (kept for comparison) |

Invariant: for any text, all `gap + raw` in order, plus the trailing text, equals the input.

### Block (editor node)
A flat list: every block is a direct child of the document. List depth is a property, not nesting.

| Type | Properties | Content |
|---|---|---|
| `paragraph` | | inline text |
| `plain` | | the stored characters exactly, no marks; its note links and task references can be opened |
| `heading` | `level` 1-3 | inline text |
| `item` | `kind` bullet, ordered or todo; `depth` 1-4; `indent` as stored; `marker`; `number`; `checked` | inline text |
| `quote` | | inline text |
| `codeBlock` | `info`, fence, closed or not | plain text |
| `divider` | | none |
| `table` | column alignment | rows of cells of inline text |
| `picture` | `name`, `alt`, `width` or none | none |

All types carry `sid` (absent for new blocks).

Validation:
- `depth` shown is capped at 4; a deeper stored `indent` is kept unless the person changes the
  level (FR-006).
- The drawn width is held within 48-1200 and the height within 1600; a stored `width` outside
  that is left as written (FR-040).
- One paste or drop adds at most 20 pictures of at most 20 MB each (FR-028).
- Pasted or imported content that fits no type is turned into text (FR-031).
- A table cell and a picture description are each stored on one line; a line break in a cell is
  stored as `<br>` (FR-005, FR-028).

### Inline marks
`bold`, `italic`, `strike`, `code`, `link` (`href`, with its title kept as `linkTitle`). Two inline atoms: `noteLink` (`title`) and
`taskRef` (`id`), and `hardBreak`, a new line inside a block. Raw HTML is never a node; it is text.

### Editor session
| Item | Lifetime |
|---|---|
| Live editor | at most one per page |
| History per note | while the page stays open; discarded when an outside change reloads the note (FR-032) |
| Segments of the loaded body | and of applied Markdown views, until reload; never overwritten, so that Undo is exact |
| Last saved body | to tell the app's own save from an outside change |
| Text before the Markdown view | until the view closes; Escape or Cancel puts it back |

State changes:

```text
static view --activate--> editing --leave or other note--> static view
editing --open block's Markdown--> markdown view (each keystroke saved) --apply or leave--> editing
                                   markdown view --Escape / Cancel--> editing (earlier text back)
editing --body changed outside--> close any Markdown view, load the outside version, clear this
                                  note's history (a copy is kept by the existing conflict handling)
```

## Derived values

| Value | From | Used by |
|---|---|---|
| Plain text of a body | conversion layer, cached by body | search, the note filter (FR-025) |
| Backlinks | `[[Title]]` in other bodies, as today | "Linked from" |
| Export body | body with `Images/` paths rewritten | both Markdown exports (FR-026) |

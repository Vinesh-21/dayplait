# Contract: Diagram description

What an agent sends to `diagram_create`, and what `board_get` returns in graph form (FR-016 to FR-024).
No positions, sizes or colours are sent.

## Shape

```json
{
  "title": "Checkout flow",
  "direction": "right",
  "parts": [
    { "key": "cart",  "label": "Cart",         "kind": "step" },
    { "key": "login", "label": "Logged in?",   "kind": "decision" },
    { "key": "pay",   "label": "Payment API",  "kind": "step", "group": "backend" },
    { "key": "done",  "label": "Order placed", "kind": "end" }
  ],
  "groups": [ { "key": "backend", "label": "Backend" } ],
  "connections": [
    { "from": "cart",  "to": "login" },
    { "from": "login", "to": "pay",  "label": "yes" },
    { "from": "pay",   "to": "done" }
  ]
}
```

## Fields

| Field | Rule |
|---|---|
| `title` | 1 to 80 characters, becomes the board name |
| `direction` | `right` (default) or `down` |
| `parts[].key` | 1 to 60 characters, letters, digits, `-`, `_`, `.`; unique. Stored as `dk` |
| `parts[].label` | 1 to 200 characters, plain text |
| `parts[].kind` | `step` (default), `decision`, `start`, `end`, `store`, `external`, `note`, `code` |
| `parts[].group` | a key in `groups`; at most one |
| `groups[]` | `key`, `label`; one level only |
| `connections[]` | `from`, `to` (keys of parts), optional `label` up to 80 characters, optional `style` (`solid`, `dashed`); a connection to the same part is allowed (a loop) |
| limits | 300 parts, 600 connections, 20 groups |

For `kind: "code"` the label is the code text and the part is drawn as a code block.

## Checks before drawing (nothing is drawn if any fails)

Each fault is reported as `{ "path": "connections[2].to", "problem": "no part with key \"pya\"",
"hint": "did you mean \"pay\"?" }`.

- duplicate or invalid keys; an empty label
- a connection to a part that does not exist; a part in a group that does not exist
- more than the limits; a description with no parts
- text that looks like markup is accepted and drawn as plain text; it is never interpreted

## Result of `diagram_create`

```json
{ "boardId": "b7k2m9", "collection": "agent-diagrams",
  "graph": { "parts": [...], "connections": [...], "groups": [...] },
  "problems": [] }
```

## `board_get` (graph form)

Same shape as the description, plus `"hand": true` on parts that were drawn by hand and received a
generated key, and `"moved": true` on parts whose position no longer matches the layout. A part that is
not in the graph (a drawing, a picture) is listed under `"other"` with its kind and position so an agent
can place new items near it.

## `diagram_update`

```json
{ "id": "b7k2m9",
  "add":        { "parts": [ { "key": "cache", "label": "Cache" } ], "connections": [ { "from": "api", "to": "cache" } ] },
  "rename":     [ { "key": "billing", "label": "Payments" } ],
  "disconnect": [ { "from": "api", "to": "db" } ],
  "connect":    [ { "from": "cache", "to": "db" } ],
  "remove":     [ "legacy" ] }
```

- Parts named in the request are the only ones that can change. Others keep their position and size.
- New parts are placed in the nearest free spot next to the part they connect to, not by re-running the
  whole layout. `"relayout": true` asks for a full layout, and is refused when the person has moved parts
  unless `"force": true` is also given (a restore point is made either way).
- Removing a part removes its connections. The change is one write.

## What the builder produces

`rect`, `diamond`, `ellipse`, `sticky` and `code` elements; a dashed `rect` behind each group's parts,
with the group label as text above it; arrows with `b0` and `b1` bound to the sides that face each other,
`text` for the label, `bow` or `pts` for back-links; every element through `cleanEl`, the board through
`cleanBoard` and `settle`. Colours come from the app's palette so the board follows the light or dark theme.

## Other kinds of diagram: `type`

`diagram_create` takes `type`: `"flow"` (the default, everything above), `"sequence"` or `"data-model"`.
A different `type` has its own shape. Nothing is drawn when a check fails; faults use the same
`{ path, problem, hint }` form.

### `type: "sequence"`

```json
{ "type": "sequence", "title": "Login",
  "participants": [ { "key": "u", "label": "User" }, { "key": "api", "label": "Auth API" } ],
  "messages": [
    { "from": "u", "to": "api", "label": "POST /login" },
    { "note": "checks the password hash", "over": "api" },
    { "from": "api", "to": "u", "label": "token", "style": "dashed" } ] }
```

- `participants[]`: `key` (as for parts), `label` 1 to 80 characters. At most 20.
- `messages[]` are drawn top to bottom in the order given. A message has `from`, `to` (participant keys),
  optional `label` (80) and `style` (`solid` or `dashed`, a reply). `from` equal to `to` draws a message to itself.
  A note has `note` (1 to 200 characters) and `over` (one key, or two keys for a note across both).
  At most 200 messages and notes.
- Drawn as a box per participant, a dashed vertical line under each (`dk` `life.<key>`), and a horizontal arrow
  per message. Messages are not joined to the lines, so moving a participant does not move its messages.
- Checks: duplicate or invalid keys, a message to an unknown participant (with a "did you mean"), limits.

### `type: "data-model"`

```json
{ "type": "data-model", "title": "Shop",
  "records": [
    { "key": "user",  "label": "User",  "fields": [ { "name": "id", "type": "int", "key": "pk" }, "email" ] },
    { "key": "order", "label": "Order", "fields": [ { "name": "user_id", "key": "fk" } ] } ],
  "relations": [ { "from": "user", "to": "order", "kind": "one-to-many" } ] }
```

- `records[]`: `key`, `label` (80), `fields[]` each a text (80), or `{ name, type?, key? }` with `key` `pk` or `fk`.
  At most 40 records with 40 fields each.
- `relations[]`: `from`, `to` (record keys), `kind` (`one-to-one`, `one-to-many` (default), `many-to-one`,
  `many-to-many`), optional `label` (80), which replaces the words for the kind. At most 200.
- Drawn as one box per record (name, a rule, then the fields) in a grid, with arrows held to the boxes.
- Checks: duplicate or invalid keys, a relation to an unknown record, unknown kind, limits.

### `board_import`

`board_import` draws a board from `mermaid` text (flowcharts only; see `docs/AGENTS.md` for what is supported)
or from `excalidraw` JSON (a list of elements, or a file with `elements`). Anything unsupported in Mermaid is
refused with the line and column. Excalidraw pictures and frames are skipped and counted.
Imported boards go into **Agent diagrams** and are marked as drawn by an agent.

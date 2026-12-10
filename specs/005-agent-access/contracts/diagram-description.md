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

# Contract: agent diagram changes

Changes to what an agent sends and receives when it draws on the canvas. Builds on `specs/005-agent-access/contracts/diagram-description.md` and `abilities.md`; anything not mentioned here is unchanged. An older description that uses none of the new fields draws as before, except for the routing and palette, which apply to every diagram.

## Description: new optional fields

| Where | Field | Type | Meaning |
|---|---|---|---|
| part | `role` | one of `process`, `decision`, `start`, `end`, `store`, `external`, `actor`, `note` | Picks the palette entry. Default comes from `kind` as today. |
| part | `icon` | string, up to 80 characters | A library item: an id from `library_list` (`lib:<file>:<index>`) or a name. |
| group | `section` | one of the palette roles | Colors the group frame. |

Unknown values are faults with a hint (`did you mean "store"?`). The existing rules still apply: no positions, sizes or colors from the agent, labels are plain text, at most 300 parts.

## `diagram_create`, `board_import`, `diagram_update`: result

The result gains one list:

```json
{
  "routing": [
    { "connection": "api>db", "problem": "no clear path; passes near \"Cache\"" }
  ]
}
```

- Empty or absent means every arrow is routed clear of every part it does not connect.
- An entry means the diagram was still drawn, using the route that crosses least, and no part was moved. The agent is expected to fix it by changing the description (for example by reordering, grouping differently or removing a connection) and calling again.
- `problems` (from `check()`) keeps its existing meaning; `crosses-part` appears there only for an arrow listed under `routing`.

## `board_check`

Also returns `routing`, computed from the board as it is now, so an agent can check a board a person edited.

## New ability: `library_list`

```text
name: library_list      page: canvas      access: read
input:  { query?: string (<= 80), limit?: integer (1..100, default 50), after?: string }
output: { items: [ { id: "lib:<file>:<index>", name: string, library: string, w: integer, h: integer } ],
          next?: string, total: integer }
```

- Reads the bundled libraries and the person's Libraries folder through the host, never the network.
- `query` matches the item name and the library title, ignoring case; results are sorted by library, then position.
- An empty library set gives `{ items: [], total: 0 }`, not an error.
- It is a read ability, so it works in read-only mode. It appears in the abilities list, in `agent/coverage.json`, and in the MCP tool descriptions.

## Placing a part with an icon

The part becomes a library group: the library item's elements, a label under it, one group id, `gn` = the part's label, `gs: 'library'`. Arrows attach to the group's outer box. An icon that is not found, or an item with nothing drawable (only images or frames), is a fault and nothing is drawn.

## Descriptions the MCP tools show

`diagram_create` and `board_import` state, in plain words: send no colors; use `role` for color; use `icon` for library items, after calling `library_list`; read `routing` and fix what it lists.

## Tests

- A diagram with a part in the middle of two connected parts draws with no `crosses-part` and an empty `routing`.
- A layout that cannot be cleared still draws, lists the arrow, and moves no part.
- Every palette name exists in the canvas theme and has 4.5:1 text contrast in light and dark.
- `icon` with an id, with a name, with an unknown name (fault with a hint), and with no libraries present (fault, not a crash).
- `library_list` paging, query, empty set, and read-only mode.
- A hostile library item (script text in a name, an SVG with an event handler) is cleaned the same way as an imported file.

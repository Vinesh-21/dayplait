# Contract: Data format

No change to the board format beyond spec 011's (`specs/011-arrow-data-model/contracts/arrow-format.md`). Both forms are written; an arrow with bends looks like this in the older form:

```json
{ "id": "a1", "type": "arrow", "x": 100, "y": 200, "w": 160, "h": 80,
  "pts": [[0,0],[120,0],[120,80],[160,80]],
  "b0": {"id": "r1"}, "b1": {"id": "r2", "u": 0, "v": 0.5} }
```

Bends are the middle entries (`[120,0]` and `[120,80]`).

## Cleaning on load (`cleanEl`)

- `pts`: keep only `[number, number]` pairs; if fewer than 2 remain, use `[[0,0],[w,h]]` (existing). `bends` and `ends` are repaired by 011 (`cleanEndsAndBends`).
- `cp`, `bow`, `smooth`: **unchanged on load**, so every existing board looks as it did. They are cleared only when a person adds a bend (see data-model rule 4).
- Nothing from a file is ever used to build markup other than as numbers.

## Not part of this contract

Agent abilities (`diagram_draw`, `diagram_update`, `board_get`) do not gain a way to set bends. `board_get` already lists an arrow's points; research R8 covers keeping a hand-made bend through a write back.

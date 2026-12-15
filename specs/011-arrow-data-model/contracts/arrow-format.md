# Contract: the stored arrow

For people who write boards by hand or from an assistant. Either form below is accepted when a board is loaded; the editor writes both.

## Old form (still valid, still written)

```json
{ "id": "a1", "type": "arrow", "x": 100, "y": 100, "w": 200, "h": 80,
  "pts": [[0, 0], [200, 80]],
  "b0": { "id": "r1" },
  "b1": { "id": "r2", "u": 0.5, "v": 0.5 } }
```

## New form

```json
{ "id": "a2", "type": "arrow", "x": 100, "y": 100,
  "ends": [
    { "to": "r1", "kind": "edge", "u": 1, "v": 0.5, "face": true },
    { "to": null, "kind": "free", "x": 300, "y": 120 }
  ],
  "bends": [[150, 0], [150, 120]] }
```

- `kind`: `edge` (on the outline, optionally turning to face the next point), `spot` (inside, at `u`, `v` of the object's box), `free` (a position).
- `u`, `v` are 0 to 1. A free position (`x`, `y`) and bends are free of any object, and are measured from the arrow's own `x`, `y`, the same frame as `pts`, so moving or copying an arrow needs no rewriting.
- At most 50 bends; extra ones are dropped from the end.
- If both forms are present and disagree, the rule in research R3 decides; write only one form to avoid surprise.

## What the editor repairs on load

- An end that names an object that is not on the board, or the arrow itself: becomes free where it is drawn.
- An unknown `kind`, or `edge` or `spot` with no `to`: becomes free.
- `u`, `v` outside 0 to 1: clamped. Bends that are not a pair of numbers: dropped.
- Missing `pts`: built from `ends` and `bends`; missing `ends`: built from `pts`, `b0`, `b1`.

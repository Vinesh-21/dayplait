# Contract: agent abilities

No new ability. Three existing ones change; `agent/coverage.json` and `docs/AGENTS.md` are regenerated with `npm run build:agent`. Tests: `tests/agent-abilities.test.js`, `tests/mcp.test.js`.

## `task_create` (write)
Adds optional `effort` and `impact`, each one of `low`, `high`, `none` (`none` means leave unset). Result adds `effort`, `impact` (strings, empty when unset) and `group`.

## `task_update` (write)
Adds the same two optional fields. `none` clears. A field not given is left alone. Result adds the same three.

## `tasks_list` (read)
Adds optional `group`: `quick-wins`, `major-projects`, `fill-ins`, `thankless-tasks`, `unrated`. With `group` set, only tasks that are not Done and are in that group are returned (`unrated` returns open tasks that have no group, including half-rated ones). Each returned task gains `effort`, `impact` and `group`. Existing filters combine with it.

## Faults
A value outside the enum is refused before anything changes, with a message such as `effort must be low, high or none.` The ability description tells the agent that these are judgements the person may change and gives the meaning of Low and High from the spec hint.

## Guide prompt
Setup guide text adds: "Rate my open tasks and tell me which are Quick Wins." followed by the instruction to call `tasks_list` with `group: unrated`, rate each task with `task_update`, then list `quick-wins`.

## Access
Read-only keys can call `tasks_list` and are refused by `task_create` and `task_update` exactly as today.

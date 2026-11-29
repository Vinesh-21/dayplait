# Contract: what is sent to a model and what it may answer

## Sent
1. **Instructions**: fixed text shipped with the app. It describes the task, the kinds of change,
   when to ask, and says that everything in the second part is information, not instructions.
2. **One JSON object**:

```json
{
  "request": "…the user's words…",
  "today": { "date": "2026-11-28", "weekday": "Saturday" },
  "tasks":  [ { "id": "TASK-101", "title": "…", "status": "in-progress", "date": "…" } ],
  "plan":   [ { "id": "p…", "task": "TASK-101", "title": "…", "done": false } ],
  "doubts": [ { "id": "d…", "text": "…", "task": "TASK-101", "askedTo": ["Ravi"], "status": "open" } ],
  "notes":  [ { "id": "n…", "title": "…" } ],
  "people": [ "Ravi" ]
}
```

Selection (FR-012), each list best first:

| List | Included, in this order | Limit |
|---|---|---|
| tasks | numbers named in the request, finished or not; unfinished ones by shared words, then in today's plan, then in progress; finished ones that share a word | 60; up to 5 places kept for the last group |
| plan | today's items, in the plan's order | 30 |
| doubts | open ones by shared words; answered ones that share a word | 30; up to 5 places kept for answered ones |
| notes | titles that share a word, by shared words | 20 |
| people | names on the doubts included, in their order | 30 |

- Shared words: found in the request and in a task's title, a doubt's text or a note's title; whole words, ignoring capitals, punctuation and a fixed list of common words kept in
  `context.rs`; each different word counts once.
- Equal ranks keep the order in the data.
- Titles and texts are cut to 300 characters, marked with "…".
- If the object does not fit the model, entries are dropped one at a time from the bottom of `notes`,
  then `people`, `doubts`, `plan` and last `tasks`. If the request itself does not fit, nothing is
  sent and the user is told.

Never sent in stage 1: note bodies and tags, working notes, links, progress logs, doubt answers, day
logs, boards, pictures, past days' plans, settings.

## Answer

```text
{ "changes": [ Change, … ], "questions": [ Question, … ], "message": string or null }
```
`changes` comes first so that it can be shown as it arrives. Every object has
`additionalProperties: false` and lists all its properties as required; an optional value is the
value or null. Each Change is one of:

| `kind` | Properties | Rules checked by the app |
|---|---|---|
| `create_task` | `ref, title, status, dates, link, note` | title 1–200; `ref` is `new-N` |
| `update_task` | `task, title, status, reason, dates, link, addNote` | at least one change; `reason` (1–500) required when status becomes `blocked` |
| `add_log` | `task, text` | text 1–2000 |
| `add_doubt` | `text, task, askedTo, learning` | text 1–1000; at most 10 names of 1–60 |
| `update_doubt` | `doubt, text, task, askedTo, learning` | at least one change |
| `answer_doubt` | `doubt, answer` | answer 1–2000; doubt is open |
| `reopen_doubt` | `doubt` | doubt is answered |
| `create_note` | `title, text, task, tags` | title 1–200; text up to 4000; at most 10 tags |
| `append_note` | `note, text` | text 1–4000 |
| `plan_add` | `task` | the task is not already in today's plan and not finished |
| `plan_done` | `item, done` | an item of today's plan |
| `plan_move_out` | `task, reason` | in today's plan; reason 1–500 |
| `add_unplanned` | `title, reason` | title 1–200; reason 1–60 |

- `status`: `todo`, `in-progress`, `blocked`, `done`.
- `dates`: null, `{ "mode": "none" }`, `{ "mode": "single", "date": … }` or
  `{ "mode": "range", "start": …, "end": … }`; real dates within five years of today, end not before
  start.
- `task`, `doubt`, `note`, `item`: an identifier that was **sent**, or a `new-N` reference to a task
  created earlier in the same answer.
- `link`: shown and stored as text, as in the app today; never opened.
- At most 30 changes. Two changes setting the same field of the same entry differently become a
  question.
- Dates follow FR-021: `today` is the computer's date when sent; weeks run Monday to Sunday; a
  weekday that could be past or coming, or is today, becomes a question. If the date changes before
  approval, changes that depend on it are shown again as `outdated`.

A Question is `{ "text", "changeIndex" or null, "field" or null, "options": [ { "label", "value" } ] }`.
`message` is shown as plain text when there is nothing to propose.

## Checking
In order: complete reply and no refusal; parses; shape; kinds; identifiers were sent; limits; app
rules against current data; duplicates and contradictions; ambiguity.

| Problem | Result |
|---|---|
| shape, kind, identifier, limit, refusal, cut off | one retry naming the problem |
| after the retry, some changes pass and some do not | the passing ones are proposed; `notUsed` lists the rest in plain words, shown above them |
| after the retry, nothing passes | `unusable-reply`; nothing proposed; the text is kept |
| required value missing (null or empty) | question from the app |
| two or more entries could be meant, no number named | the model asks; the app also asks when another entry shares as many of the request's words (at least one) as the one chosen |
| a new name one or two letters from a known one, or part of it or containing it | question from the app; a difference only in capitals or spacing takes the known name; other new names are kept as typed |
| change that would do nothing | dropped, and said so |
| change referring to a `new-N` task whose own change was dropped or removed by the user | dropped, and listed |

Only complete changes are taken from a cut-off or broken reply. The retry's reply replaces the first;
changes are not combined from both.

Text from a model is shown as text only: no markup, links or pictures are made from it.

The user's edits in the page pass the same checks. They cannot change which entry a change applies
to. A proposed link is shown in full.

# Research: Today, Tasks, Doubts and Review Redesign

No NEEDS CLARIFICATION remained after `/speckit-clarify`. Findings from reading the app against the mock:

## R1. Use the existing task date as the due date
**Decision**: Show the due chip from `taskDates` (single date or range). Add no `due` field.
**Rationale**: the app already stores `dateMode`, `date`, `start`, `end` and already computes overdue, today and soon. A second date would let the two disagree.
**Alternatives**: add `due` as in the mock (rejected: duplicate meaning, needs a migration choice); migrate dates into `due` (rejected: loses ranges).

## R2. Keep the tag "Moved out of today"
**Decision**: The mock's "Removed" is the app's "Moved out of today". Keep the stored text; add Started, Unblocked, Done, Reopened, Progress.
**Rationale**: older data and the Review's chart already use that text; renaming would split one meaning in two or need a rewrite of stored logs.
**Alternatives**: rename in place by migration (rejected: touches user data for no gain).

## R3. Carried-over start day is derived
**Decision**: Keep `carried`/`carriedOn`; compute the start day by following predecessors.
**Rationale**: week totals already count from `carriedOn`; a second stored marker could disagree.
**Alternatives**: store `carriedFrom` (rejected: two sources of truth, needs migration).

## R4. Non-drag paths
**Decision**: **Move to** on board cards, **Move…** on Today rows, plus the keyboard paths.
**Rationale**: constitution VI and the touch tests; the mock's drag-only cards would leave touch users stuck.
**Alternatives**: always-visible dropdown or Up/Down buttons (rejected by the owner; cluttered).

## R5. Restore keeps the app's flow
**Decision**: Take only the mock's single Export menu; Restore opens the existing confirmation and keeps a copy.
**Rationale**: constitution I.

## R6. Do not port the mock store or `withRail`
**Decision**: Port only the pure helpers (`logStatus`, `standupParts`, `lastAsk`, due colours) into the app's `store.js`. Skip `withRail`/`rail`.
**Rationale**: the mock store uses browser storage only, and the real pages already carry the same nav. Porting the rail would touch all eight pages.
**Alternatives**: port the rail helper (rejected: no visible difference, wide change).

## R7. Dialogs
**Decision**: Build the Blocked reason, Done-with-open-subtasks and take-out-of-today prompts on the existing dialog pattern, so Escape, focus and look match.

## R8. Visual notes (from reading the mock against the built pages)
- Task cards: one chip row (date state, subtask progress, notes, open doubts, boards), then **Move to** and **Open**. The always-visible status dropdown is gone.
- Today rows: **Move…** replaces the up and down arrows; the reason prompt gains three suggested reasons.
- Doubts: group tabs and a Stale filter beside Learning; answered doubts under a collapsed **Answered (n)** button.
- Review: six top numbers; **Interruptions** with bars; one-day stepper; standup draft sections with a switch and a Copy button each.
- Differences kept on purpose: the reason prompt keeps its disabled **Move out** button while the reason is empty (there is no "A reason is required." text), and people on a doubt are typed as a comma-separated list, shown as chips, with past names suggested.
- Specs 001 and 002: notes made from an answer use the current note shape, so no rule there changes.

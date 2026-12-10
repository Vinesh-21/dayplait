# Quickstart: trying the Action Priority Matrix

Use a throwaway data folder, never your real one.

## Automatic checks
```bash
npm test                       # includes tests/matrix.test.js
npm run build && npx playwright test tests/browser/tasks-matrix.spec.js tests/browser/workflow-today.spec.js tests/browser/workflow-review.spec.js
npm run build:agent            # regenerates docs/AGENTS.md
cargo test --manifest-path src-tauri/Cargo.toml
python3 scripts/check-licences.py
```

## By hand in the app (throwaway folder)
1. Create five tasks. Open Tasks, switch to **Matrix**: all five are in **Unrated (5)**.
2. Drag the first into **Quick Wins**: its card now shows Effort Low and Impact High. Reload the app: still there, and Matrix is still the chosen view.
3. On the second, use **Move to > Thankless Tasks** with the keyboard only. A message says where it went.
4. Set only Effort on the third: it stays in Unrated and shows "Effort: High".
5. Tick **Show finished tasks**, finish the first task, and see it appear dimmed; untick and it goes.
6. Today: open **Add to today**: Quick Wins first with its name on the button.
7. Finish a Quick Win and open **Review**: "This week: 1 Quick Win done, ... still open". Reopen it and the done count drops.
8. Narrow the window to its smallest: the regions stack and every task and select is reachable. Check light and dark.
9. Agent: connect with a write key, call `tasks_list` with `group: unrated`, `task_update` with `effort: "low", impact: "high"`, then `tasks_list` with `group: quick-wins`. Try `effort: "medium"` and see it refused.
10. Open a data file made before this feature (`tests/fixtures/pre-split-data.json` works): every task is unrated and nothing is lost.

## Not covered by automatic tests
The Tauri desktop shell itself and Windows; say so in the pull request if they were not tried.

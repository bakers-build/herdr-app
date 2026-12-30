# For agents working in this repository

[WORKFLOW.md](WORKFLOW.md) holds the steps of a ticket, [docs/architecture.md](docs/architecture.md) the code.

## Window tests: select locally, run all in CI

The window tests (`tests/e2e/`) take minutes and share one server and one screen, so they cannot run side by
side.

- **Locally**, run only the window tests that fit the change. For a change to who gets the keyboard
  (`core/front.js`, `core/overlays.js`, `ui/keyboard.js`) choose generously: all tests on overlays, the
  search and a terminal's keyboard, since nearly every window test depends on it.
- **The full suite** runs in the CI job `e2e` on every push. Do not repeat it locally on the same commit.
- **Before a ticket goes to `review`**, the job `e2e` must be green on the commit handed over. A red, missing
  or skipped job is not a pass.
- `bun run test:e2e` takes no selection. To select, copy `tests/e2e/run.ts` into the ignored
  `assets-ai/<TICKET>/`, make its imports and `ROOT` absolute, and give its `bun test` the test file and
  `-t "<name>"`.

This is about window tests only: `bun run check` always runs in full.

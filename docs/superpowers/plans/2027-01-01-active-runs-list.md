# Active Runs List Implementation Plan (HERDRAPP-78)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The user's active runs stand at the lower left in place of Herdr's agents, a click opens one in the overlay, and Esc closes every overlay of the mod.

**Architecture:** `core/escape.js` binds Esc while an overlay with a terminal is open and hands it back after. The list is a presenter over the ticket store and the runner store, drawn by a new view in the layout's node `agents`. `core/keyboard.js` stays the only place that gives the keyboard.

**Tech Stack:** The mod's plain JavaScript with JSDoc types (gpui-kit, gpui-base), `bun test`, window tests and shots in Docker.

**Spec:** [2027-01-01-active-runs-list-design.md](../specs/2027-01-01-active-runs-list-design.md)

## Global Constraints

- All texts are the spec's, word for word. Key context, exactly: `Terminal && !Input`.
- `core/ form/ list/ ui/ shell/` name no domain module; only `view/` and `register.js` import `ui/` or draw (`tests/architecture.test.ts`).
- Views use token names only. No new dependency, no new request to bakers. Never rename a shared key, route or layout id.
- Existing tests keep their assertions unless a criterion changes what they check; name each changed one in the commit.
- Each task ends with `bun run check` green and a commit. No Bun on the machine: use the image `herdr-shots` (`WORKFLOW.md`, *bb-phase-validate*).
- First bring the branch up to date with `next`.

## Review Focus

1. The run ends by itself while its overlay is open: the overlay goes, and the next Esc in a tab reaches its program (Task 1).
2. A run's overlay replaces another one: Esc still closes the new one (Task 1).
3. The user's own `escape` in `keys.json`, section `terminal`: it works again after the overlay (Task 1).
4. The list changes its order between looking and pressing Enter: the selected run opens, not the one now in its place (Task 3).
5. The runners are not read yet or the read fails: the block says so, never "No active runs" (Task 3).

---

### Task 1: Esc closes an overlay with a terminal

**Files:** Create `mods/bakers/core/escape.js`, `tests/core/escape.test.ts`. Modify `mods/bakers/core/keyboard.js`, `core/router.js`, `ui/components/terminal-bar.js`, `ticket/view/run-bar.js`, `thread/view/bar.js`. Test also `tests/core/keyboard.test.ts`, `tests/e2e/thread-modal.e2e.test.ts`, `tests/e2e/layout.e2e.test.ts`.

**Interfaces:** Produces

```js
// core/escape.js
holdEscape(cx, id): void      // the first held id binds { keystroke: "escape", action: "overlay.close", context: "Terminal && !Input" }
releaseEscape(cx, id): void   // the last released id binds the same key and context to the action to hand back; an unknown id does nothing
escapeCloses(): boolean       // false after bind_keys threw
sendEscape(terminal): void    // run("terminal.send_key", { keys: "escape", terminal }), then focusPane({ terminal })
// core/keyboard.js
overlayOpens(): void          // called by openRoute and openTerminal before they open: remembers focusedBlock(), unless an
                              // overlay of the mod is open already (then the block of before the first one counts)
terminalOverlay(id, by): void // by: "runs" | null. Called by openTerminal
// ui/components/terminal-bar.js
terminalBar({ name, title, where, goesOn, terminal })   // goesOn: the view's finished text, such as "the run goes on": ui/ names no module
```

The action to hand back is the string bound to `escape` in the section `terminal` of `keys()`, else `terminal.send_key:escape`.

- [ ] **Step 1: Failing unit tests.** `escape.test.ts`: hold binds once for two ids; release of one of two binds nothing, of the last hands back; hold new before release old keeps `overlay.close` last; a user's `escape: "terminal.copy"` is what comes back; a throwing `bind_keys` makes `escapeCloses()` false and release bind nothing. `keyboard.test.ts`, rule **K18**: an overlay with a terminal closed by a key gives the keyboard with `by: "runs"` to the list, whatever had it before; else to the terminal block remembered by `overlayOpens`, when that is still on screen, also with the palette in between; else K4 to K6 decide; when a tab was opened meanwhile, to nobody. Both bars: the spec's texts.
- [ ] **Step 2:** `bun test tests/core tests/ticket tests/thread` fails on these. **Step 3:** Implement. Both bar views call `holdEscape(cx, props().overlay)` in `init` and `releaseEscape` in `close`; `keyboardAsked().by` learns `"runs"`. **Step 4:** They pass.
- [ ] **Step 5: Window tests, real keys.**
  - `thread-modal`: the assertion that Esc lands in the terminal turns round. Esc right after opening and after `abc` closes, `typed()` holds no `1b`, the terminal is live. `Send Esc` (left of Close) gives `1b`, the overlay stays, `d` typed next arrives.
  - `layout`, in "a run takes keys in its tab and in the overlay": press into the run's terminal first (the side was hidden before, which took the keyboard), then *Large* from cmd-K; Esc closes it, and `mn` typed next reaches the run in the tab; then Esc there gives `1b` (AC7).
  - New, "Esc in Herdr's own tab is the program's before and after an overlay": `1b` both times, and once more after an overlay whose terminal was killed while open; with the find bar open Esc closes it and gives no byte.
- [ ] **Step 6:** Run `test:e2e thread-modal` and `test:e2e layout -t "overlay"`. Commit `feat(ui): Esc closes the overlay of a run and of a thread`.

### Task 2: Esc closes every other overlay

**Files:** Create `tests/e2e/escape.e2e.test.ts`. Modify only the view a failing case names.

- [ ] **Step 1: Window tests**, one case for each route of the spec's table but the last row: open it as a user does, wait for it in `status().overlays`, press Esc once, it is gone and nothing else closed. First step: the palette one page deep goes back. A form with a select's list open closes whole, as today. Top first: a menu over the palette or a form, as far as the mod opens one there; two Escs close two.
- [ ] **Step 2:** Run `test:e2e escape`. A case that fails is a bug to repair here, test first; one that passes is kept as it is.
- [ ] **Step 3:** Commit `test(e2e): Esc closes each overlay of the mod, the top one first`.

### Task 3: The list of active runs

**Files:** Create `mods/bakers/ticket/presenter/active-runs.js`, `ticket/view/active-runs.js`, `tests/ticket/active-runs.test.ts`, `tests/ticket/view/active-runs.test.ts`. Modify `run/state.js`, `run/presenter/dot.js`, `ticket/terminal.js`, `ticket/register.js`.

**Interfaces:** Consumes `terminalOverlay(id, "runs")`. Produces

```js
terminalOfRun(run, its): any            // run/state.js: the live terminal of this run among its ticket's
asksFor(status): string | null          // run/presenter/dot.js: the reason of a blocked status
activeRuns({ records, me, runner, machine, terminals, now }): ActiveRun[]   // presenter, pure
// ActiveRun: { key: run uuid, ticket: identifier, title, dot: RowDot, needs: string | null, reason: string | null, terminal: address | null }
openRun(id, address, by)                // ticket/terminal.js, by as in terminalOverlay
define("route", "ticket.active-runs", { view: ActiveRuns })
define("action", "ticket.openActiveRun", …)   // ticket, address
```

- [ ] **Step 1: Failing presenter tests.** In: `claimed`, `running`. Out: `expired`, ended, another owner, runner offline, runner unknown, no signed-in user. Two runs of one ticket give two rows, each with the terminal of its number. Order: blocked, then newest, `started_at: null` newest, equal ones by identifier. `needs` is `needs you · Asks for permission`; `reason` is `runReason`'s text without a terminal, `null` with one: for a runner with another executor `The run's terminal is in <executor>, not in Herdr`, for two runs of one ticket on two machines each its own machine.
- [ ] **Step 2: Failing view tests.** Heading with the number; `No active runs`; `Loading…` before the first read; the failure with Retry. Click and Enter open with the run's address, and call neither `openTicket` nor `showDetail`; on a row with a reason they open nothing. After a new order Enter opens the run selected before; when that run ended, the selection goes to the row now in its place.
- [ ] **Step 3:** Both fail. **Step 4:** Implement: the view follows `core/signal.js` (`follow`, `poll`) and takes the keyboard by `keyboardTaker("runs")`; rows use `runDot`, `mono` and the row style of `ticket/view/tree-rows.js`. **Step 5:** They pass.
- [ ] **Step 6:** Commit `feat(ticket): a list of your active runs`.

### Task 4: The block in the layout

**Files:** Modify `scripts/layout.js`, `mods/bakers/core/front.js`, `core/overlays.js`, `ticket/view/tree.js`, `ui/components/menu.js`, `ticket/view/actions.js`. Test `tests/install.test.ts`, `tests/core/front.test.ts`, `tests/e2e/layout.e2e.test.ts`.

- [ ] **Step 1: Failing tests.** `install`: `agents` has `{ mod: "bakers", props: { view: "ticket.active-runs" } }`, its id, `min: 90` and weight 1; over the previous layout a clicked height of `agents` in `.state/bakers.json` stays; a second install writes nothing.
- [ ] **Step 2:** Implement in `placeTree`. Remove `pressedOutside`, `agentsHeight`, `pressed` and the agent branch of `followTerminals`, `pressGoesOn` and `light`, and their tests. `pressedPast` stays: `closedByKey` needs it.
- [ ] **Step 3: Window tests.** "a press on the agent that had the keyboard last brings the terminals" goes with the block. "a press in or beside a comment, over the agents" stays, over the new block. New:
  - a run started with `startTerminal` and a seeded active run stands in the list; a click opens the overlay, `ab` reaches the agent, the middle's child is unchanged; Esc closes, and Down then Enter opens again without the mouse;
  - a run without a terminal: a click opens nothing and the row has its reason;
  - a run that starts, ends and blocks shows without a refresh (AC2).
  The probe (`PATCHES`) shares the rows' boxes. The seed needs an active run on an online runner of `fixture-agent`; extend `tests/contract/` only if it has none.
- [ ] **Step 4:** `test:e2e layout` and `test:e2e signal`. Commit `feat(ui): your active runs in place of Herdr's agents`.

### Task 5: Documents and shots

**Files:** Modify `README.md`, `docs/architecture.md`, `docs/screenshots.md`, `docs/herdr-reference.md`, `tests/shots/scenes.ts`.

- [ ] **Step 1:** README: status, the block, the overlay's Esc and *Send Esc*, the keys. Architecture: the layout tree, `core/escape.js`, K18 and K2's list, the removed press. Screenshots: the row *Agents* of *Known differences*. Herdr reference: the four key contexts (`Herdr`, `Mod`, `Overlay`, `Terminal`), that a layout overlay has no `Overlay`, and that a binding cannot be taken back. `grep -rn "Esc goes to the agent\|Herdr's Agents"` finds only the bar's fallback.
- [ ] **Step 2:** Scenes `active-runs` (blocked, working, one without a terminal), `active-runs-none`, `active-run-open` (the overlay with its bar).
- [ ] **Step 3:** `npm run shots`, open every picture, correct, commit, repeat; then `npm run shots:serve` and `ports_up` with `shots`. Commit `docs: the active runs and Esc in overlays`.
- [ ] **Step 4:** `bun run check`, push, and the CI job `e2e` green on the commit handed over (AC10).

## Coverage

AC1, 2, 3, 11: Tasks 3, 4. AC4, 6, 7, 12: Task 1. AC5: Tasks 1, 2. AC8: Task 4. AC9: Tasks 1, 2, 4, 5. AC10, 13: Task 5.

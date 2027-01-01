# Only the Active Runs at the Start: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Start, full refresh and signals read only claimed and running runs; an open ticket still has all of its own.

**Architecture:** `findRuns` in `ticket/repository.js`, which the start and the rounds share, filters by state. The store keeps rows with active runs and details with all runs, and a round marks a detail stale that misses an ended run.

**Tech Stack:** Plain ES-module JavaScript with JSDoc types, JSON:API, Bun 1.4.4 tests, Biome. No new dependency.

**Spec:** `docs/superpowers/specs/2027-01-01-active-runs-only-design.md`; criteria 1 to 9 in the ticket's description.

## Global Constraints

- Active states, exactly: `claimed`, `running`. Never decide "active" by `closed`.
- `readTicket` and `DETAIL_INCLUDE` do not change; neither does the thread module.
- Reads only in `repository.js`; `core/` and `shell/` name no module (`tests/architecture.test.ts`).
- Tests are named for the behavior. Each task ends with `bun run check` green and a commit.
- Paths are under `mods/bakers/` unless they start with `tests/` or `docs/`.

## Review Focus

- The open ticket has ended runs and nothing changed: a signal reads and redraws nothing (Task 2).
- A run starts and ends between two signals while its ticket is open: the tab Run lists it (Task 2).
- The same happens to a ticket read earlier and not open: its Spaces dialog reads it again (Task 2).
- A run ends during the open ticket's first read: that ticket is read once more (Task 2).
- The Spaces dialog is open while such a run comes and goes: it reads the ticket again (Task 2).
- A closed ticket that was read and has ended runs: a round that names it again does not make it stale (Task 2).
- An expired run without an end time: neither `Still running` nor a growing duration (Task 1).

---

### Task 1: Active means claimed or running

Criteria 3, 7.

**Files:** Modify `runner/model.js`, `runner/repository.js`, `ticket/rules.js`, `ticket/presenter/context.js`. Test: `tests/ticket/{store,presenter,terminal,head,project-runs}.test.ts`, `tests/ticket/view/side.test.ts`.

**Interfaces:**
- Produces in `runner/model.js`: `ACTIVE_RUN_STATES: string[]` = `["claimed", "running"]`; `runner/repository.js` `activeRuns` uses it.
- Produces in `ticket/rules.js`: `isActiveRun(run: any): boolean`; `activeRun` and `runOwners` filter by it instead of `!r.closed`.

- [ ] **Step 1: Write the failing tests.**

```ts
// store.test.ts
test("an expired run is not active, although the server leaves it open", () => {
  const expired = { state: "expired", closed: false, owner: "a" };
  expect(activeRun([expired])).toBeNull();
  expect(runOwners([expired])).toEqual([]);
  for (const state of ["claimed", "running"]) {
    expect(activeRun([expired, { ...expired, state }])).toMatchObject({ state });
    expect(runOwners([{ ...expired, state }])).toEqual(["a"]);
  }
});
```

  In `presenter.test.ts`, `"an expired run has ended"`: the facts of `{ state: "expired", closed: false, started_at, ended_at: null }` have neither `Ended` nor `Duration`, and `runs.reason` is null.
- [ ] **Step 2:** `bun test tests/ticket/store.test.ts tests/ticket/presenter.test.ts`; expected: the two new tests fail.
- [ ] **Step 3:** Implement. In `runList` `isActiveRun(r)` takes the place of `!r.closed`, twice. Fixtures of active runs that have only `closed: false` get `state: "running"` (`head`, `presenter`, `terminal`, `store`).
- [ ] **Step 4:** `bun run check`; expected: green. Commit `fix(ticket): an expired run counts as ended`.

### Task 2: Lists and signals read only active runs

Criteria 1, 2, 4, 5, 6, 7.

**Files:** Modify `ticket/repository.js`, `ticket/store.js`, `ticket/changes.js`, `ticket/model.js` (the `Ticket` typedef's comment), `docs/architecture.md`. Test: `tests/ticket/{repository,window,reads,spaces,changes}.test.ts`, `tests/ticket/view/tree.test.ts`, `tests/contract/api.contract.test.ts` and a contract-only seed script.

**Interfaces:**
- Consumes: `ACTIVE_RUN_STATES`, `isActiveRun` (Task 1).
- `repository.js` `findRuns(its)` sends `[its, ["state", "IN", ACTIVE_RUN_STATES]]`. Signatures of `listRuns(tabs)` and `newestChange()` stay.
- `changedTickets(since, named)` returns `{ tickets: Ticket[], ended: Map<string, { uuid: string, state: string, closed: boolean, ended_at: string | null }[]>, newest: Since }`. `ended`: by ticket uuid, the changed or named runs that have a state and are not active. Its question about runs asks for the fields `ticket_id`, `state`, `closed` and `closed_date`, and has no state filter.
- `changes.js` `sameRow`: compares active runs only. So a full detail and a round's row are the same when those are.
- `store.js` `place`: the row takes `runs: runs.filter(isActiveRun)`. The details keep every run.
- `store.js` `take(answer, ended, seq)`: a ticket is outdated (`outdate`) when its row differs, as today, or when `missesEnd(id, left(ended.get(id), seq))`: true when a detail is held and one of these runs is not in `detail.runs` with the same `state`, `closed` and `ended_at`; without a detail, when there is such a run and a read of the ticket is under way. An ended run alone places no row. It signals once, when it newly marks an unselected detail `all`, so that an open Spaces dialog hears of it; not again while that is marked.

- [ ] **Step 1: Write the failing tests.** All over the fake server, whose filters are real.

  `repository.test.ts`:
  - `"no list of runs is asked for without the active states"`: after `listRuns(["SHOP-49"])` and a `changedTickets(SINCE)` with one changed run, every `/bb_run/ticket?` URL with `include=conductor_id` has the path `state`, operator `IN` and the values `claimed` and `running`.
  - Change `"a ticket whose run changed comes with all its runs"` to `"… comes with its active runs, and the ended ones are named"`: `r1` (`done`, changed at 200) and `r2` (`running`): `a1.runs` is `[r2]`, `ended` has for `a1` one run, `{ uuid: "r1", state: "done", closed: true }` and its end time.

  `window.test.ts`, `"the start asks for active runs only, whatever has ended"`: a ticket with 120 `done` runs and one `running`, nothing selected. After the window task exactly two `/bb_run/ticket?` requests: one with the state filter, and the one with `page[limit]=1` whose run fieldset is `changed` alone. The same two after `stale.invalidate()` and a tick.

  `reads.test.ts`, each with the server's list and by time, as its existing pairs do:
  - `"a run that ended leaves dot, number and My runs"`: the row's `run` is null, `bakers.myRuns.count` falls to 0.
  - `"a run that starts shows without a Refresh"`.
  - `"a signal without a change does not read the open ticket with ended runs again"`: selected, two `done` runs and one `running`; after the signal `wholes("w1")` is empty and `rev` is unchanged.
  - `"the open ticket lists a run that began and ended between two signals"`: it is read once, `cached(id).runs` has the run, and the next signal does not read it again.
  - `"a run that begins and ends during the open ticket's first read is listed"`: the row never shows it running.
  - `"an expired run that the server closes later gets its end time"`: one read.
  - `"a closed ticket with ended runs stays fresh when a round names it again"`: read, not selected, not in the list; `staleOf(id)` is null after two rounds.
  - `"opening and leaving a ticket with ended runs leaves its row alone"`: `byId(id).run`, `since` and `runOwners` are the same before, while selected and after.

  `spaces.test.ts`, `"a run that came and went since the ticket was read gives the modal its folder"`: read, not selected, one round that names the ended run, open the modal: one read, and the row has the new run's folder. `"an open modal hears of a run that came and went"`: the same with the modal open before the round; a second round without a change signals nothing.

  `changes.test.ts`, `"ended runs make no other row"`: `sameRow` of a ticket with and without a `done` run is true.

  `view/tree.test.ts`, `"a folded project tells its open tickets and running agents, and unfolding asks for nothing"`: two tickets, one with a running run and one whose only run is `expired`: one agent, one dot; no request on the click.
- [ ] **Step 2:** `bun test tests/ticket`; expected: red are the filter's tests (`repository`, `window`) and `changes`. The tests in `reads`, `spaces` and `tree` mostly pass already: they guard today's behavior and turn red when rows are filtered without `ended`. Prove that once: with only `findRuns`, `place` and `sameRow` changed, the run that began and ended between two signals, the one during the first read, the late end time and both of `spaces` fail.
- [ ] **Step 3:** Implement. Correct the comments that say "all their runs" (`listRuns`, `changedTickets`, the head of `store.js`, `Run[]` in `model.js`) and, in `docs/architecture.md`, the repository's line, the start's row under *Who loads, and when* (their active runs) and *What changed* (a detail that misses an ended run is stale).
- [ ] **Step 4:** Contract test. Seed one ticket whose only run is `expired` with `closed` false, in a script only the contract run uses (`shop.php` also feeds the shots and their figures). `listRuns` equals the active ones among `include=runs`; `readTicket` has the same active runs and, for the seeded ticket, the expired one, which `listRuns` lacks; `changedTickets` since 0 names it in `ended`. Adapt the tests that compare with all runs.
- [ ] **Step 5:** `bun run check` and `bun run test:contract`; expected: green. Commit `feat(ticket): start and signals read only active runs`.

### Task 3: Figures, window tests, pictures

Criteria 8, 9.

**Files:** Create `assets-ai/HERDRAPP-76/start.ts` (ignored by git). No product code.

- [ ] **Step 1:** The script calls `listOpen()`, `listRuns()` and `newestChange()` of the checkout it is given, each twice, and prints rows, requests and time of each. It only reads. Run it on `0653b2b` and on the branch: against the live server if `bakers auth token` works there, else against the seeded contract server with 1800 ended runs added. Expected on the branch: 1 request for the runs, with fewer than 51 active ones.
- [ ] **Step 2:** Write both results into the handoff, saying on which server each was measured. Without the live server criterion 8 stays open there, with the command for cw.
- [ ] **Step 3:** Window tests that fit: `bun run test:e2e signal` and `bun run test:e2e filter`; expected: pass. Push; the CI job `e2e` is green on that commit.
- [ ] **Step 4:** Pictures as `WORKFLOW.md` says. What a user can see differs only for an expired run. `npm run shots`, compare every picture with the one before: no difference is expected. Name the expired run's state as not shown by a scene.

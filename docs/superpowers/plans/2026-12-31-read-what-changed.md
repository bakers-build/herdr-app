# Read only what changed Implementation Plan (HERDRAPP-71)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After a write by a runner or a stop of an agent the app reads only what changed; everything is read only at start and on Refresh, which gets a visible button.

**Architecture:** `core/stale.js` collects what is stale and has the modules read it, in rounds. The stores of tickets and threads take changed entries. `runner/signal.js` and `core/watch.js` tell of writes.

**Tech Stack:** The mod's plain JavaScript with JSDoc types, `bun test`, the contract server, the window tests.

**Spec:** [2026-12-31-read-what-changed-design.md](../specs/2026-12-31-read-what-changed-design.md)

## Global Constraints

- `core/` names no module, not in comments either. Only `repository.js` reads (`tests/architecture.test.ts`).
- No timer sends a request for tickets, runs, threads or comments.
- A time filter is sent in Unix seconds. Overlap 60 s, gathering 250 ms, a round's deadline 30 s.
- Texts: `Refresh`, `Refreshing…`, `updated 5m ago`.
- Existing tests keep their assertions unless a criterion changes them (the threads' timers, a project opened again).
- Each task ends with `bun run check` green and a commit. No new dependency.

## Review Focus

1. A signal while Refresh is open: the refresh must not put older rows over newer ones (Task 3).
2. A round that never answers: the next signal is served after 30 s, a save at once (Task 1).
3. A ticket closed and opened again, and one that moves to closed while it is selected (Task 3).
4. A runner's checkout without `.bakers`, or a runner removed while the app is open (Task 6).
5. A run's heartbeat: it makes its ticket "changed" but must neither redraw nor read the open ticket in full (Task 3).

---

### Task 1: `invalidate` and the rounds

**Files:** Create `mods/bakers/core/stale.js`, `tests/core/stale.test.ts`. Modify `mods/bakers/shell/register.js`.

**Interfaces:**
- Consumes: `all("reads")` of `core/registry.js`; `signal`, `lasting` of `core/signal.js`.
- Produces, for Tasks 3 to 7:

```js
/** @typedef {{ types: string[], onScreen(type: string): boolean, stale(type: string, full: boolean): void,
 *   read(o: { full: boolean, types: string[] }): Promise<void>, one(type: string, id: string): Promise<unknown>,
 *   failed(error: unknown): void }} Reads   registered as define("reads", <module>, …) */
invalidate(type?: string, id?: string): void
written(): void                          // every registered type
serve(now = Date.now()): Promise<void>   // begins what is due; resolves when what it began is over
serveAsked(): Promise<void>              // only entries and a full read; resolves when these are over, never waits for a round of changes
serveIn(cx): void                        // lasting(cx, serveAsked) when an entry or a full read waits
asked(type: string, id: string): boolean // noted and not begun
anyAsked(): boolean                      // an entry or a full read noted and not begun
refreshing(): boolean                    // a full read is noted or open
fullAt(): number | null
fullDone(at: number): void               // the start's own load
```

`read` gets only the types on screen and also marks what it holds of them but does not show (other tickets, other projects). `stale` is called for the other types; `full` tells that the later read must be a full one.
`invalidate` signals only when it notes something new. The promise of a round ends at its deadline at the latest.
`failed` is called when `read` rejects or passes 30 s. `fullAt` is the time the last answer of a full read landed, set only when every `read` of it resolved.
A rejected `one` is swallowed: the store keeps it.

- [ ] **Step 1: Failing tests**, with two fake modules (`a`: types `x`, `y`; `b`: type `z`) whose reads are promises the test settles. Names and what they assert:
  - `three signals within 250 ms make one round` (`read` once with `types: ["x", "y"]`)
  - `nothing is begun before 250 ms` (`serve(now + 249)` calls nothing)
  - `a signal during a round makes one more, not two`
  - `a type not on screen is marked stale and not read`
  - `an entry is read at once, also beside an open round`
  - `invalidate() reads at once over an open round and drops what waited`
  - `a second invalidate() while a full read is noted or open adds none`
  - `a round without an answer for 30 s has failed, once, and the next is served`
  - `a failed read is not begun again without a new call` (10 more `serve()` a second apart: no call)
  - `fullAt stays when one module's full read fails`
  - `with nothing noted serve() calls nothing`
  - `noting the same twice signals once` (`version()`)
  - `serveAsked() begins no round and does not wait for one`
  - `a type not on screen learns that the read was a full one`
- [ ] **Step 2:** `bun test tests/core/stale.test.ts` fails: module not found.
- [ ] **Step 3:** Write `core/stale.js`. State: `ones` (Map type → Set), `wide` (Set), `since`, `full`, `round` (`{ full, began }` or null). A late end of an expired or overtaken round changes nothing but its own promise.
- [ ] **Step 4:** In `shell/register.js`: `define("window.task", "shell.reads", { every: 250, run: () => void serve() })`, and `shell.asked` without interval, which `follow`s with `serveIn`, so a save does not wait for the tick.
- [ ] **Step 5:** Tests pass; commit `feat(core): one invalidate and rounds of reads`.

### Task 2: Asking the server for changes

**Files:** Modify `mods/bakers/ticket/repository.js`, `mods/bakers/thread/repository.js`, `mods/bakers/core/format.js`, `tests/fixtures/jsonapi-server.ts` (operator `>=`, comparing as the server does: an ISO value matches nothing). Test: `tests/ticket/repository.test.ts`, `tests/thread/repository.test.ts`, `tests/contract/api.contract.test.ts`.

**Interfaces, produced** (times are Unix seconds):

```js
seconds(v: unknown): number | null                     // core/format.js, from toMs, rounded down
// ticket/repository.js
newestChange(): Promise<{ tickets: number, runs: number }>   // 0 without a row; sort "-changed", limit 1, field "changed"
changedTickets(since: { tickets: number, runs: number }): Promise<{ tickets: Ticket[], newest: { tickets: number, runs: number } }>
changedComments(ticket: string, since: number): Promise<Comment[]>   // ticket: uuid; every one with its body
// thread/repository.js
newestChange(project: string): Promise<{ threads: number, runs: number }>
changedThreads(project: string, since: { threads: number, runs: number }): Promise<{ threads: Thread[], newest: { threads: number, runs: number } }>
```

`changedTickets` works in two steps: the ids of tickets with `changed >=` and the `ticket_id` of `bb_run--ticket` with `changed >=` (only these fields); then for all these ids, 50 at a time, the rows with `LIST_INCLUDE` and `LIST_FIELDS` and **all** their runs, as `listRuns` reads them. Without ids there is no second step. `changedThreads` does the same with `listThreads`' query.

- [ ] **Step 1: Failing unit tests:** `a time is sent in Unix seconds`; `a ticket whose run changed comes with all its runs`; `without a change only the two questions are sent`; `51 changed tickets are asked for in two parts`; `a changed thread keeps its newest run`; `changed comments come with their body`.
- [ ] **Step 2:** Run both files: fail.
- [ ] **Step 3:** Implement; share the paths with `listOpen`, `listRuns` and `listThreads`.
- [ ] **Step 4: Contract tests:** `every type is filtered by its change time` (for ticket, ticket run, thread run, thread and comment: since 0 gives rows, since 4000000000 none); `newestChange is the newest row's time`; `an ISO time finds nothing` (records why seconds are sent).
- [ ] **Step 5:** `bun run test:contract` passes; commit `feat(ticket): ask for what changed since`.

### Task 3: The tickets take what changed

**Files:** Modify `mods/bakers/ticket/store.js`, `register.js`, `window.js`, `view/context.js`, `view/tree.js`, `view/inspector.js`. Create `mods/bakers/ticket/changes.js` (pure), `tests/ticket/changes.test.ts`, `tests/ticket/reads.test.ts`.

**Interfaces:**
- Consumes: Tasks 1 and 2.
- Produces:

```js
// changes.js
sameRow(a: Ticket, b: Ticket): boolean   // only what toTicket gives; labels in any order; runs by uuid, without executor
mergeClosed(rows: any[], changed: any[], project: string): any[]   // records: replaces by uuid, drops reopened ones, adds the project's closed ones, newest closedDate first
// store (createStore)
store.readAll(): Promise<void>           // a refresh; resolves when the tickets landed, not the user's name; rejects on failure or when overtaken by expire()
store.readChanges(): Promise<void>       // rejects on failure
store.readComments(id: string): Promise<void>
store.markStale(what: "tickets" | "comments"): void
store.staleOf(id: string): "all" | "comments" | null
store.closedChanges(): { seq: number, rows: any[] }   // records of the last round's closed or reopened tickets
```

- `refresh()` also calls `api.newestChange?.()`, begun with the lists, and keeps it as the point to ask from. Without one, `readChanges()` does a refresh.
- `readChanges()` takes a number like every read. A row a later read brought stays (`rowAt`, `listed`). A row that is the same is left alone, without a signal. One that differs is placed by `place()`; the selected ticket is then read by `store.ticket()`, any other held detail is stale (`"all"`).
- With every round that asks for comments, each held detail but the open one is marked `"comments"` (`"all"` stays).
- `readComments(id)` asks from the newest `created` held minus 60 s, puts the comments into the detail by id, and raises the revision only for a difference. With a detail read later than it began it changes nothing.
- A failure of either is told by `failure()` until the next success of any of them or a refresh.
- The registration `define("reads", "ticket", …)`: `types: ["tickets", "runs", "comments"]`; tickets and runs are always on screen, comments with `front() === "ticket"` and a selected ticket. `read({ full: true })` is `readAll()`; otherwise `readChanges()` for tickets or runs and `readComments(selected)` for comments, side by side. `one("comments", id)` is `readComments`, else `store.ticket(id)`.
- `requestTicket(id)` = `invalidate("tickets", id)`, `requestRefresh()` = `invalidate()`, `serve(cx)` = `serveIn(cx)`, `serveRequested()` = core's `serveAsked()` (the inspector waits for it after a label goes, so it must not wait for a round), `refreshRequested()` = core's `anyAsked()`. `readPending` asks core's `asked`. The set `asked` and the flag `requested` go, and the window task `ticket.requested`.
- `context.js` `check`: a ticket in front with `staleOf(id) === "comments"` calls `invalidate("comments", id)`, which is silent while it is noted; `"all"` counts as not fresh, and `this.key` includes the mark. The mark goes when the read begins, so a failure starts no loop.
- `tree.js`: R and Retry call `invalidate()`; `check` puts `closedChanges()` into the pages it holds when `seq` moved.
- `window.js`: after `ready()` without `loadError()` it calls `fullDone(store.updated)`.

- [ ] **Step 1: Failing tests** in `changes.test.ts` (`a run's executor is no difference`; `labels or runs in another order are none`; `a run's state is one`; `a ticket closed now stands first`; `a reopened one goes`; `another project's stays out`) and in `reads.test.ts`, against the fake server, counting requests:
  - `a ticket created elsewhere shows after written(), and no list is read`
  - `a ticket closed elsewhere leaves the tree`
  - `a ticket closed and opened again is back with its runs`
  - `the selected ticket stays when it was closed`
  - `a new comment on the open ticket comes alone` (one comment request, no `bb_ticket/bb_ticket/<uuid>`)
  - `a heartbeat neither redraws nor reads the open ticket` (a ticket with **three** runs; `version()` unchanged)
  - `a refresh that answers after a round keeps the round's rows`
  - `a failed round keeps the rows, shows the failure and asks from the same time next`
  - `an entry gone from the server goes on Refresh only`
  - `a ticket that is not open is read when it is opened`; `one with nothing but new comments asks only for those`, also when it was held while another ticket was open
  - `a stale ticket opened from an overlay is asked for once` (the follow loop rests)
  - `a hanging read of the user's name does not fail the Refresh`
  - `selection, filter and unfolded projects stay after Refresh`
  - `100 ticks with nothing noted send no request`
- [ ] **Step 2:** They fail. **Step 3:** Implement. **Step 4:** All of `tests/ticket` passes.
- [ ] **Step 5:** Commit `feat(ticket): take only what changed`.

### Task 4: Runs and threads that start, end or stop working

**Files:** Create `mods/bakers/core/watch.js`, `mods/bakers/thread/watch.js`, `tests/core/watch.test.ts`, `tests/thread/watch.test.ts`. Modify `mods/bakers/ticket/watch.js`, `thread/register.js`, `tests/ticket/watch.test.ts`.

**Interfaces, produced:** `observe(seen, terminals, hosts, label)` in `core/watch.js`, today's function with the label's name as a parameter. The architecture test refuses a module's name anywhere in `core/`, so parameters, types and comments say "host" and "entry"; an event is `{ id, kind }` instead of `{ ticket, kind }`. `thread/watch.js`: `watchTask(): { every: 1000, run(now?: number): Promise<void> }`.

- `ticket/watch.js`: each event asks for its ticket as today and calls `written()` once per look. The reads after 3 s and 10 s stay as they are.
- `thread/watch.js`, label `bakers.thread`: an event calls `written()`. After a start or an end `invalidate("threads", <open project>)` follows, with a project in front, at 3 s and 10 s while the thread known (`threadOf`) does not fit: running after a start, not running after an end; an unknown thread does not fit a start.

- [ ] **Step 1: Failing tests:** the `observe` tests move to `tests/core/watch.test.ts` with their assertions, once per label; `a run that stops has its ticket read and the types asked`; `two events in one look call written() once`; `a thread's stop on a connected machine calls written()`; `a thread the server still shows running after its end is asked for after 3 s and 10 s, then never`; `none when the server agrees`.
- [ ] **Step 2:** Fail. **Step 3:** Implement. **Step 4:** Pass; commit `feat(thread): notice when an agent stops`.

### Task 5: Threads without a timer

**Files:** Modify `mods/bakers/thread/store.js`, `register.js`, `tests/thread/store.test.ts` and the thread tests that call `serve(Date.now() + 5000)`.

**Interfaces:** Consumes Tasks 1, 2 and 4. Produces: `requestThreads()` = `invalidate("threads", selectedProject())`, nothing without one; `one("threads", project)` reads that project beside a round, and an older answer is dropped (the newer one asked from the same time); `define("reads", "thread", { types: ["threads"], … })`, on screen with `front() === "project"` and an open project; `openStale(): void`, the window task `thread.opened` (1 s, local): the project in front is unread or stale, however it came to the front, or it failed and was opened again since (`bakers.projectAt`) → `invalidate("threads", project)`. The mark goes when the read begins.

- `LIVE_MS`, `IDLE_MS`, `last`, `due` and the task `thread.refresh` go; the action `thread.refresh` stays.
- An entry holds `stale` and the time to ask from. A round marks every other project's entry stale; a full one also clears its time, so that its next read is a full one with the labels. First read, full read and a read without a time: `listThreads` with `newestChange`; else `changedThreads`, put in by uuid and sorted by `inOrder`. Labels are read with the first and every full read, and after `requestThreads()` when their last read failed. Failed reasons are asked again after `requestThreads()`, as today.

- [ ] **Step 1:** Replace the interval tests by: `an open project sends nothing for ten minutes while a thread runs`; `a signal asks only for what changed`; `a changed thread is replaced, the others stay the same objects`; `a project not in front is stale and read when opened`, also when another project was in front; `one that comes back from Herdr's terminals is read when stale`; `after Refresh a project opened later loses its deleted threads`; `a thread ended here is read at once, beside a hanging round`; `opened again without a change it is not read`; `a failed read keeps the rows and waits for Retry`; `a full read drops a thread gone from the server`. The tests on reasons, labels and late answers keep their assertions.
- [ ] **Step 2:** Fail. **Step 3:** Implement. **Step 4:** `bun test tests/thread` passes; commit `feat(thread): read on events, not on a timer`.

### Task 6: The runners' signal

**Files:** Create `mods/bakers/runner/signal.js`, `tests/runner/signal.test.ts`. Modify `runner/checkout.js`, `runner/register.js`, `tests/harness.ts` (a `watchFolder` stub the test resolves or rejects, with `cancel()`).

**Interfaces, produced:** `localFolders(): string[]` in `checkout.js` (own runners with a folder whose `connectionTo` is connected with `herdr === null`; normalized, each once, sorted); `signalTask(): { every: 5000, run(now?: number): Promise<void> }`, registered as window task `runner.signal`.

- `run` compares `localFolders()` with the watches: new ones begin with `watchFolder(folder + "/.bakers")`, gone ones are cancelled.
- A batch with a path ending in `/.bakers/ui-refresh`, or with the folder itself (Herdr's "everything"), calls `written()`; other files do not. Then the folder is watched again at once. `[]` (cancelled or reclaimed by Herdr) waits for the next `run`. A rejection waits 30 s and tells nothing.
- Herdr cancels the watches of a copy that closed, and `register()` runs only once. So the window task `runner.signal.start`, without interval and defined before `runner.signal`, runs with each new status block and forgets the watches of the one before (`forgetWatches()`).

- [ ] **Step 1: Failing tests:** `the touched file calls written() and the folder is watched again`; `another file in .bakers does nothing`; `a checkout of two runners is watched once`; `a runner on another machine is not watched`; `a missing folder is tried again after 30 s, without a request`; `a runner that went has its watch cancelled`; `an empty batch does not spin` (one call per `run`); `a new status block watches again`.
- [ ] **Step 2:** Fail. **Step 3:** Implement. **Step 4:** Pass; commit `feat(runner): follow the runners' signal`.

### Task 7: The row below the tree

> Void since 2027-01-01, with the visible button in the goal above: see the last section of the spec,
> `docs/superpowers/specs/2026-12-31-read-what-changed-design.md`.

**Files:** Create `mods/bakers/ticket/presenter/fresh.js`, `tests/ticket/fresh.test.ts`. Modify `mods/bakers/ticket/view/tree.js`, `tests/ticket/view/tree.test.ts`.

**Interfaces, produced:** `freshness({ busy, at, now }: { busy: boolean, at: number | null, now: number }): { label: string, age: string | null, disabled: boolean }`; ids `tree-foot`, `tree-refresh`, `tree-updated`. `busy` = `refreshing() || getStore().loading`.

- [ ] **Step 1: Failing tests:**

```ts
expect(freshness({ busy: false, at: 0, now: 300_000 })).toEqual({ label: "Refresh", age: "updated 5m ago", disabled: false });
expect(freshness({ busy: true, at: 0, now: 300_000 })).toEqual({ label: "Refreshing…", age: "updated 5m ago", disabled: true });
expect(freshness({ busy: false, at: null, now: 1 }).age).toBeNull();
```

  In `tree.test.ts`: `the row stands outside the scrolling rows`; `a click asks for one full read, a second one while it is open for none`; `a round after a signal leaves the age and the button`; `the narrow tree has no row`.
- [ ] **Step 2:** Fail. **Step 3:** Implement with `button()` (`h: 24, px: 8, size: 12`), a row like `tree-head` with a border on top. **Step 4:** Pass; commit `feat(ticket): a Refresh button below the tree`.

### Task 8: In the real window, and the documents

**Files:** Create `tests/e2e/signal.e2e.test.ts`. Modify `tests/contract/threads.php`, `tests/e2e/session.ts`, `README.md`, `docs/architecture.md`, `tests/shots/scenes.ts`.

- [ ] **Step 1:** The seeded runner gets a checkout on this computer: `threads.php` sets the fixture runner's `workspace_root` to `/tmp/herdr-checkout`, and `session.ts` writes `machine.config.js` with `machine_id` = that runner's machine's `host_key` into the window's `BAKERS_HOME`. Not tried yet. Where the real checkout must differ per window, set `workspace_root` from the test and wait for the runners' read (60 s).
- [ ] **Step 2:** Window tests: `a ticket created elsewhere shows after the runner's signal` (create it with the CLI, see that it is absent, touch the file, it is found within 5 s); `a run's terminal that ends has the tickets asked`. Run `bun run test:e2e signal`, then `layout` and `app` by the names that touch the tree.
- [ ] **Step 3:** README: the row, `...`, R, and when the app reads; `docs/architecture.md`: the file list, the extension point `reads`, the window tasks, *Who loads, and when* with the table of the spec, no word left of a thread timer.
- [ ] **Step 4:** The tree's scenes show the row. A scene `tree-narrow` only if none shows the narrow tree. `npm run shots`, open every picture; *Refreshing…* cannot be held still, so the handoff names it.
- [ ] **Step 5:** `bun run check`; commit `docs: who loads, and when`; push; CI job `e2e` green on that commit.

# One Status per Run: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every dot of a run, ticket, thread and epic shows one status, derived in the new module `run/`.

**Architecture:** `run/status.js` derives a status from a run, its terminal and the clock, without Herdr. `run/state.js` finds the terminals, remembers since when they rest and signals changes from one window task. `ticket` and `thread` turn that into `{ state, title }`, which `ui/components/dot.js` draws.

**Tech Stack:** Plain ES-module JavaScript with JSDoc types, Herdr's mod API, Bun 1.4.4 tests, Biome. No new dependency.

**Spec:** `docs/superpowers/specs/2027-01-01-one-run-status-design.md`; criteria AC1 to AC13 in the ticket's qualification.

## Global Constraints

- Names and order, exactly: `blocked`, `waiting`, `unknown`, `working`, `starting`, `idle`. `WAITING_AFTER_MS = 600_000`, the only place with the 10 minutes; exactly 10 minutes is `idle`.
- `run/` imports `core/` only. No other module imports `run/status.js`.
- No request for a dot. The watcher only reads `terminals()`, `agents()` and `machines()`.
- `runTerminal(id, uuid)` and `threadTerminal(uuid)` keep what they return.
- Marks, colors and tooltips are those of the spec's table, word for word.
- Tests are named for the behavior. Each task ends with `bun run check` green and a commit.
- Paths are under `mods/bakers/` unless they start with `tests/`, `docs/`, `design/` or `README.md`.

## Review Focus

- A terminal of an earlier run is left behind, idle for an hour, while a new run works: the ticket is `working`, not `waiting` (Task 3).
- A machine drops for a minute while its agent rests: the 10 minutes go on (Task 3).
- The window starts with an agent that already rests and that `agents()` does not list: `idle`, and `waiting` 10 minutes later (Task 3).
- A remote clock is ahead, so `since` lies in the future: `idle`, no negative time (Task 2).
- A ticket of the list Recently closed, which the store does not hold, is drawn: no dot and no error (Task 4).

---

### Task 1: What Herdr really does

AC13. Nothing of the app changes. Notes go to `assets-ai/herdrapp-80/probe.md` (not committed), the answers to the handoff.

- [ ] **Step 1: The time.** In the container of the shots (`WORKFLOW.md`, *Window tests*), start a window as `tests/e2e/session.ts` does and a terminal labelled `bakers.ticket` without a pane that prints `\x1b]7501;state=idle:app=claude\x07`. Write down its entry of `hc ls --json`. Look for a field that says since when it has its state, and whether it survives a restart of the window and of herdr-core.
- [ ] **Step 2: The redraw.** With the tree open and `SHOP-41` running, have its terminal print `state=blocked`, then `state=working`. Take a picture with `herdr-app shot` 1 s after each. To tell a redraw by Herdr from one by a signal, run a copy of the mod without `age()` and `shell.reads`. Write down whether the red dot came and went.
- [ ] **Step 3: bwrap and VM.** Run the same `printf` under `bwrap --new-session` in a terminal of herdr-core and read its status. Read in the `herdr-core` addon how an isolated agent gets its terminal. Without a VM runtime in the container, say "not tried" for the VM.
- [ ] **Step 4: Decide.** A time in Step 1 becomes the second source in `sinceOf` (Task 3) with a test of its own. Nothing else of the plan depends on the answers.

### Task 2: The module `run/`: type and status

AC2, AC4, AC12.

**Files:**
- Create: `run/model.js`, `run/status.js`. Test: `tests/run/status.test.ts`, `tests/run/model.test.ts`
- Modify: `ticket/model.js`, `ticket/rules.js`, `runner/model.js`, `thread/model.js`, and every importer of what moves (`ticket/{repository,changes,store,watch,terminal}.js`, `ticket/operations/actions.js`, `ticket/presenter/{context,head,properties}.js`, `runner/repository.js`), `tests/architecture.test.ts`, `tests/thread/repository.test.ts`, `tests/contract/api.contract.test.ts`

**Interfaces (produces):**
- `run/model.js`: typedef `Run` (unchanged), `toRun(r)`, `ACTIVE_RUN_STATES`, `isActiveRun(run)`, `activeRun(runs)`, moved unchanged. `Thread.run` is `Run | null`, made by `toRun`.
- `run/status.js`:
  - typedef `Seen = { status: string | null, kind: string | null, since: number | null }`, a terminal as the status needs it
  - typedef `Status = { name: "blocked"|"waiting"|"unknown"|"working"|"starting"|"idle", since: number | null, kind: string | null, seen: boolean }`; `seen`: there is a terminal
  - `WAITING_AFTER_MS`, `statusOf(run: Run | null, seen: Seen | null, now: number): Status | null`, `strongest(statuses: (Status | null)[]): Status | null` (of equals the first)

- [ ] **Step 1: Write the failing tests.**

```ts
// tests/run/status.test.ts
const NOW = 1_800_000_000_000;
const MIN = 60_000;
const run = (state: string) => ({ state }) as any;
const seen = (status: string | null, ago = 0, kind: string | null = null) => ({ status, kind, since: NOW - ago });
const name = (r: any, s: any) => statusOf(r, s, NOW)?.name ?? null;

test.each([
  ["running", seen("blocked"), "blocked"],
  ["claimed", seen("blocked"), "blocked"],
  ["running", seen("idle", 10 * MIN + 1), "waiting"],
  ["running", seen("done", 10 * MIN + 1), "waiting"],
  ["running", null, "unknown"],
  ["running", seen(null), "unknown"],
  ["running", seen("working", 60 * MIN), "working"],
  ["claimed", null, "starting"],
  ["claimed", seen(null), "starting"],
  ["running", seen("idle", 10 * MIN), "idle"],
  ["running", seen("done"), "idle"],
  ["expired", seen("working"), null],
  ["done", null, null],
])("a %s run with the terminal %p is %p", (state, terminal, expected) => {
  expect(name(run(state), terminal)).toBe(expected);
});

test("without a run only a blocked terminal counts", () => {
  expect(name(null, seen("blocked"))).toBe("blocked");
  for (const s of ["working", "idle", "done", null]) expect(name(null, seen(s, 60 * MIN))).toBeNull();
});

test("a rest without a known time, or one that begins in the future, is idle", () => {
  expect(name(run("running"), { status: "idle", kind: null, since: null })).toBe("idle");
  expect(name(run("running"), seen("idle", -5 * MIN))).toBe("idle");
});

test("the most urgent status wins, whatever the order", () => {
  const order = ["blocked", "waiting", "unknown", "working", "starting", "idle"];
  const all = order.map((n) => ({ name: n, since: null, kind: null, seen: true })) as any[];
  for (let i = 0; i < order.length; i++) {
    expect(strongest([...all.slice(i)].reverse())?.name).toBe(order[i] as any);
    expect(strongest([null, ...all.slice(i)])?.name).toBe(order[i] as any);
  }
  expect(strongest([null, null])).toBeNull();
});
```

  `tests/run/model.test.ts`: `toRun` of a normalized run with only `id` and `state` gives null for every other field but `closed: false`; `activeRun` returns the newest of two active runs in both orders, and null for an expired one. In `tests/thread/repository.test.ts` and the contract test the thread's `run` is compared with `toMatchObject` and also has its `uuid` and `number`.

- [ ] **Step 2: Architecture tests.** Add `"run"` to the top level and to `MODULES`, and expect `["machine", "run"]` without a route. In *the framework names no module* the pattern for `run` is `/\/run\/|"run\.[a-z]/`, with a comment that the word is Herdr's function and a verb. New test: *run imports only the framework's logic*: every edge from `run/` goes to `run` or `core`; and no file outside `run/` imports `run/status.js`. Until Task 3 creates `run/register.js`, the route test needs an empty `register()`; create it here and call it in `main.js` after `registerRunner()`.
- [ ] **Step 3: Run them.** `bun test tests/run tests/architecture.test.ts` → FAIL, the module is missing.
- [ ] **Step 4: Implement** both files, move the four names, delete `ThreadRun`, change the importers. No re-export stays at the old places.
- [ ] **Step 5:** `bun run check` → green. Commit `refactor(run): one run module with the type and its status`.

### Task 3: Terminals, the time of rest and the watcher

AC3, AC5, AC6, AC9.

**Files:** Create `run/state.js`. Modify `run/register.js`, `ticket/terminal.js`, `thread/terminal.js`. Test: `tests/run/state.test.ts`.

**Interfaces:**
- Consumes: Task 2; `machineIn(address)` from `core/herdr.js`, `signal()` from `core/signal.js`.
- Produces:
  - `liveTerminals(label: string, names: (string | undefined)[]): any[]`: live terminals whose label has one of the names
  - `firstOf(terminals: any[]): any`: a blocked one, else the first, else undefined; `runTerminal` and `threadTerminal` are built from these two (a thread's keeps taking the first one)
  - `statusOfRuns(runs: Run[], terminals: any[], now?: number): Status | null`: pairs them as the spec says and takes the strongest
  - `look(now?: number): void`: one look of the watcher; `strongest` passed on; `_resetForTests()`
- `run/register.js`: `define("window.task", "run.watch", { every: 500, run: () => look() })`.

- [ ] **Step 1: Write the failing tests** with the harness's `env.terminals`, `env.agents`, `env.machines`. `T0` is a fixed time; `version()` is `core/signal.js`'s.

| Test | Steps and assertions |
|---|---|
| idle turns to waiting by itself | `idle` at `look(T0)`; at `T0 + 600_000` still `idle`; `look(T0 + 600_001)` raises `version()` by 1 and the status is `waiting` with `since: T0` |
| looking at a done agent does not start the time anew | `done` at T0, `idle` at T0 + 5 min: `version()` unchanged, `waiting` at T0 + 600_001 |
| work or a question in between does | `idle`, then `working` (and in a second case `blocked`) at 5 min, `idle` at 6 min: `idle` at 15 min, `waiting` at 16 min + 1 ms |
| agents() knows better than the memory | `agents()` says `since: T0 - 11 min` at the first look: `waiting` at once |
| a machine that drops keeps the time | `vps/t7` idle at T0; at 5 min the terminal is gone and `vps` is `unavailable`; back at 6 min: `waiting` at T0 + 600_001 |
| a terminal that went is forgotten | gone with its host `ready`, back later: the time begins anew |
| each change signals once, in both directions | `working` → `blocked` → `working`, a changed `kind`, a terminal that comes, one that goes: one signal each; a second look with nothing changed: none |
| what has no label of ours signals nothing | another terminal goes from `working` to `idle`: no signal |
| a terminal left by an earlier run | runs `[{ number: 4, running }]`, terminals of run 3 (`idle` for an hour) and run 4 (`working`): `working`; the one of run 3 `blocked`: `blocked` |
| several runs, for the labels of a ticket and of a thread | runs 4 and 5, terminals `working` and `idle` for 11 min: `waiting`; run 5 without a terminal: `unknown` |
| no label of a run, or a run without a number | the terminal counts for the newest active run |
| no request | `env.calls` has no `exec` and no fetch after ten looks |

- [ ] **Step 2: Run.** `bun test tests/run/state.test.ts` → FAIL.
- [ ] **Step 3: Implement.** The memory is a `Map<address, { rest: string, since: number }>` with `rest` `"rest"` for `idle` and `done`, else the status; made on first use. `sinceOf(terminal)` is `agents()`'s, (a time of `terminals()` if Task 1 found one,) else the memory's. An entry goes only when its host is this computer or `ready`. The watcher compares one JSON string of `[address, labels, rest, kind, waiting]` per labelled live terminal; the first look signals only when there are any.
- [ ] **Step 4:** `tests/ticket/terminal.test.ts` and `tests/thread/*` pass unchanged (AC9). `bun run check` → green. Commit `feat(run): a watcher tells when an agent's status changes`.

### Task 4: One dot everywhere

AC1, AC2, AC4, AC5, AC6, AC7, AC8.

**Files:**
- Create: `run/presenter/dot.js`, `ticket/presenter/dot.js`. Test: `tests/run/dot.test.ts`, `tests/ticket/dot.test.ts`
- Delete: `ticket/needs.js`, `ticket/presenter/field/agent-line.js`, `tests/ticket/needs.test.ts`, the agent line tests in `tests/ticket/presenter.test.ts`
- Modify: `ui/components/dot.js`, `core/side.js` (`RowDot`), `design/herdr.yml` (then `bun run tokens`), `ticket/store.js`, `ticket/presenter/{head,stats,runs,tree,properties}.js`, `ticket/view/{tree-rows,comments,properties,project-runs}.js`, `thread/presenter/list.js`, `project/view/context.js`
- Test: `tests/ui/dot.test.ts`, `tests/tokens/contrast.test.ts`, and the tests that name `run-dot-running`, `run-dot-attention` or `Run running`

**Interfaces:**
- `core/side.js`: `RowDot = { state: "blocked"|"waiting"|"unknown"|"working"|"starting"|"idle", title: string }`; `Head.dot` and the property row use it too.
- `run/presenter/dot.js`: `dotOf(status: Status | null, now: number, why?: string | null): RowDot | null`; `why`: why there is no terminal here.
- `ticket/presenter/dot.js`: `ticketStatus({ id, uuid, runs }, now?): Status | null`; `ticketDot({ id, uuid, runs, machine }, now?): RowDot | null`, whose `why` is `runReason({ runs, claim_machine: machine }, undefined)`.
- `ticket/store.js`: a record also has `runs`, its active runs; `TicketRow` has `runs` and `machine` in place of `running`.
- `thread/presenter/list.js`: `dotOf(t)` is null unless `t.state === "running"`, else from `statusOfRuns([t.run], …)` with `whyNotOpen(t)` as `why`.
- `runDot(state, { title })` keeps its name and the id `run-dot-<state>`; it also sets `accessibility_label(title)`.

- [ ] **Step 1: Write the failing tests.**

```ts
// tests/run/dot.test.ts: title of each status; s() fills { since: null, kind: null, seen: true }
expect(title(s("blocked", { kind: "question", since: NOW - 5 * MIN }))).toBe("Blocked · Asked a question · 5m");
expect(title(s("blocked", { kind: "permission" }))).toBe("Blocked · Asks for permission");
expect(title(s("blocked", { kind: "auth" }))).toBe("Blocked · Needs you to sign in");
expect(title(s("blocked", { kind: "other" }))).toBe("Blocked · Waits for you");
expect(title(s("waiting", { since: NOW - 12 * MIN }))).toBe("Waiting · idle for 12m");
expect(title(s("unknown", { seen: false }), "No live run terminal")).toBe("Unknown · No live run terminal");
expect(title(s("unknown"), "No live run terminal")).toBe("Unknown · Its terminal reports no status");
expect([title(s("working")), title(s("starting")), title(s("idle"))]).toEqual(["Working", "Starting", "Idle"]);
expect(dotOf(null, NOW)).toBeNull();
```

  `tests/ui/dot.test.ts`: one test per state with the sizes, colors and the loop of the spec's table; *the six marks differ without color*: the drawn trees with every `bg` and `border_color` removed are six different ones, in both themes. `contrast.test.ts`: `run_waiting` reaches 3:1 on the surface in both modes.

  `tests/ticket/dot.test.ts` and `tests/thread/section.test.ts`: each of the six states reaches the row's dot, for a ticket (`related-SHOP-1` in the project's Runs, and its row in the tree) and a thread (`related-t1`). A thread in state `waiting`, `new` or `ended` has none; a `running` one whose run has expired only while its terminal is blocked. With only an earlier run's terminal live the ticket says `Unknown · No live run terminal`. A ticket without a run has none, unless its terminal is blocked. A row of a closed ticket the store does not hold has none.

  Changed: in `overview.test.ts` an epic shows `waiting` over `working` and `blocked` over both, with that ticket's tooltip. In `tree.test.ts`, mounted with the watcher: after `env.terminals` changes to `blocked` and back to `working`, `run.watch`'s next run redraws the tree with the new dot each time and `fetched()` is `[]`. In `context.test.ts` the open overview redraws after that signal and has no timer of 300 ms but its `check`.
- [ ] **Step 2: Run.** `bun test tests/run tests/ui tests/ticket tests/thread tests/project` → FAIL.
- [ ] **Step 3: Implement.** `strongestDot` takes `strongest` of `ticketStatus` over the epic's tickets and draws the dot of the ticket it came from. Comments marks the newest question while `ticketStatus` is `blocked` with the kind `question`. In Properties the Agent's `since` is that of a `blocked` status, and its `beside` is `on <machine>, <age>`, with `machineOf(runTerminal(…))` from `core/herdr.js`; only the age on this computer (a test for each in `tests/ticket/presenter.test.ts`). In `project-runs.js` the `poll` compares `relatedSeen` only.
- [ ] **Step 4: Nothing else derives.** `grep -rnE '"blocked"|"attention"|needsYou|agentLine' mods/bakers --include=*.js` finds only `run/`, `core/side.js`, `ui/components/dot.js` and the tab status of Herdr's own tabs in `shell/view/tabs.js`. The count at a project (`badge` in `tree-rows.js`) stays.
- [ ] **Step 5:** Read the diff of `tests/__snapshots__/golden.test.ts.snap` before taking it: only dots may differ. `bun run check` → green. Commit `feat(run): one status for every dot of a run`.

### Task 5: Documents, pictures, the whole

AC10, AC11, AC13.

**Files:** Modify `docs/architecture.md`, `docs/screenshots.md`, `README.md`, `core/signal.js` (comment of `poll`), `tests/shots/scenes.ts`, `tests/contract/shop.php` if a run is missing.

- [ ] **Step 1: `docs/architecture.md`.** `run/` in the tree, the list of modules, rule 1 and rule 10 (its exception); `project.stats`; `run.watch` in `window.task`; *Where "needs you" comes from* becomes *Where a run's status comes from* (table, order, since when, watcher); the sentence on what Herdr tells of its terminals, as Task 1 found it. The same correction in `core/signal.js`.
- [ ] **Step 2: `README.md`**, lines 24 to 28, 71 to 76 and 351: the six marks in words.
- [ ] **Step 3: Scenes.** `project-runs` shows `blocked`, `working` and a run without a terminal; `project-threads` shows `idle`. A claimed run in `shop.php` shows `starting`. Run `npm run shots`, open every picture, correct, repeat.
- [ ] **Step 4: `waiting`.** One local picture with `WAITING_AFTER_MS` at 1000, in both themes, into `assets-ai/herdrapp-80/`. Put the constant back; `git diff` shows no trace. The handoff names the state as missing from the scenes.
- [ ] **Step 5: Window tests.** Locally `layout` and `app` (`bun run test:e2e <file>`), since terminals and the overview changed. Then push; the CI job `e2e` is green on that commit.
- [ ] **Step 6:** `bun run check` → green. Commit `docs(run): describe the status of a run`.
- [ ] **Step 7: Acceptance.** The marks are cw's to see: ask once, in `working` at a green gate, with the link to the pictures.

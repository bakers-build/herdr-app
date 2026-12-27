# Management Overlay Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> Changed after building: projects are not part of the overlay (see the spec). What this plan says about them was removed.

**Goal:** One overlay lists and edits runners, machines and projects; a runner starts from the
overlay, its ticket and cmd-K (HERDRAPP-53, AC1 to AC14).

**Architecture:** New modules `machine/` (with the machine state, `state.js`) and `runner/` (with a store that the window
tasks load and that runs start and stop from a queue); `project/` gets a detail. The overlay is a frame in `shell/`; modules register `manage.section`. Overlay, ticket and palette ask the store and
draw its state. The shell and the palette get small generic extension points.

**Tech Stack:** Herdr mod JavaScript (ES modules, JSDoc types), `bun test` with `tests/harness.ts`, Biome, `tsc`.

**Spec:** `docs/superpowers/specs/2026-12-27-management-overlay-design.md`

## Global Constraints

- Herdr 0.1.21 API; no new dependency; `bun run check` passes after every task.
- Reads only in each module's `repository.js`; `bakers` and `bakers_*` calls only in its `commands.js`.
- Imports point one way: `ticket/` to `runner/` to `machine/`, only through public parts. `shell/` imports no module; the framework names none (reword the "machine" comments in `core/herdr.js`).
- Names: **Manage bakers**, **Start runner**, **Stop runner**, **Keep running**. Always "runner", never "conductor"; only names the server owns stay (`bb_conductor`, `conductor_id`, `bakers_conductor_*`).
- Shared keys: `bakers.manageList` (`"runners" | "machines" | "projects"`), `bakers.machineIds`
  (`{ [herdr name]: machine_id }`), `bakers.waitingOffline` (runner uuids and labels). Identifiers only.
- Overlay copies start no load and no process: they call `requestLoad()` and `enqueue()`.
- Success of start or stop is the runner's state read back, never the exit code alone.

## Review Focus

1. Two bakers machines named `keytec-prod`, Herdr knows one by that name without a readable identity: neither is matched.
2. `runner stop` exits 0 with "could not stop runner …": the error shows, the runner stays online.
3. The palette or overlay closes right after Start: the start still runs and its result reaches ticket and overlay.
4. A folder or runner name with a space or a quote (`cw-framework-Northside shop-conductor`): the remote command stays one argument.
5. A failed refresh after a good one: the rows stay, with the error; no runner flips to offline because of it.

---

### Task 1: Check the unverified facts (no product code)

Needs the developer's machine with a signed-in `bakers` CLI and Herdr; a sandboxed run cannot do it.
Ask the person to run what the run itself cannot. Record results in the ticket's `test` evidence and under *Verified* in the spec.

- [ ] **Step 1: Field names and rights (read only)**

```bash
bakers dropsh read bb_machine/bb_machine/b4a8c626-0c75-454f-8105-972fc9ae83de
bakers dropsh read bb_conductor/bb_conductor/83aa7d00-6eb3-451e-80df-368e5863228b
bakers dropsh update bb_machine/bb_machine/b4a8c626-0c75-454f-8105-972fc9ae83de --fields
bakers dropsh update bb_conductor/bb_conductor/83aa7d00-6eb3-451e-80df-368e5863228b --fields
```

  Record the attribute for the SSH address (expected `connection_url`), SSH user (expected `ssh_user`), *Private network*
  and assignment. Compare with the web's machine page, and record the web address of a project page.
- [ ] **Step 2: Can the owner write them?** One no-op write per field: send the value just read, on the
  person's own machine `cw-framework`, only with the approval named in the ticket. Read back.
  Accepted and unchanged: the field joins `WRITABLE`. Refused: read only.
- [ ] **Step 3: Remote start.** With Herdr connected to `worker`, on an offline runner the person names: the
  command of Task 5 through `hc run --on worker`; the runner must still be online one minute later.
- [ ] **Step 4: Herdr.** Record `machines()` for a connected and for an unreachable machine, and how `exec` with `on` rejects.
- [ ] **Step 5:** If a result contradicts a decision in the spec, stop and ask before Task 3. Else commit:
  `docs(manage): record the checked bakers and Herdr facts`.

### Task 2: Say "runner" everywhere

**Files:** Modify `mods/bakers/ticket/` (`placement.js`, `view/{actions,inspector,field-picker}.js`, `form/confirm.js`,
`presenter/field/agent-line.js`, `repository.js`, `model.js`, `commands.js` and their callers), `README.md`,
`docs/architecture.md`, the tests and the golden snapshot; add a rule to `tests/architecture.test.ts`.

**Interfaces, produces:** `listRunners(project)`, `ticket.runner` (uuid), `runnerInfo`, `setRunner(ticket, runner)`;
the inspector group *Agent and runner* (`group-agent-and-runner`).

- [ ] **Step 1: Failing test** `the mod says runner: "conductor" appears only in names the server owns`: every match of
  `/\w*conductor\w*/i` in `mods/bakers` is one of `bb_conductor`, `conductor_id`, `conductor_name`, `bakers_conductor_list`,
  `bakers_conductor_update`, or the tool argument `conductor` in a `commands.js`.
- [ ] **Step 2:** `bun test tests/architecture.test.ts` fails and lists today's places. **Step 3:** rename; no behaviour changes.
- [ ] **Step 4:** `bun run check` passes; the snapshot diff holds only the new words. **Step 5: Commit** `refactor(ticket): say runner instead of conductor`

### Task 3: Model, reads and the machine state

**Files:** Create `mods/bakers/machine/{model,repository,state}.js`, `mods/bakers/runner/{model,repository}.js`, `core/liveness.js`, `tests/machine/{repository,state}.test.ts`, `tests/runner/repository.test.ts`;
modify `tests/fixtures/shop.ts` (runner and machine attributes, owner), `tests/architecture.test.ts` (`MODULES`, top-level list).
`main.js` calls each new `register.js`. `machine/` and `runner/` own no route yet: the test's rule that every module has one applies from Task 6 on.

**Interfaces, produces:**
- `Runner { uuid, label, name: string|null, online, folder: string|null, autostart, assignment: string|null, machine: string|null, project: {uuid,name}|null, owner: {uuid,name}|null }` (`machine` is the uuid)
- `Machine { uuid, hostKey, name, max: number|null, taken: number|null, owner, address: string|null, sshUser: string|null, privateNetwork: boolean|null }`
- `isOnline(attrs, nowMs): boolean` in a new `core/liveness.js`: status `online`, `last_seen` at most 600 s old, lease not expired (the CLI's rule). `ticket/repository.js` `listRunners` and `ticket/model.js` `runnerInfo` use it too.
- In both `model.js`: `WRITABLE: string[]` from Task 1; `whyLocked(field, entity, me): string|null`:
  "Only <owner> can change it", "Can only be changed on the web", or null.
- `machine/`: `listMachines()`; `runner/`: `listRunners()`, `activeRuns(runner)` (`{ ticket, number }[]`, run state `claimed` or `running`)
- In `machine/state.js`: `connectionOf(machine, all, ids): { state, herdr: string|null|undefined, verified, reason: string|null, text }`; `herdr` null is this computer, undefined no match.
- `readIdentities(): Promise<void>`: per Herdr machine with a ready layout, runs
  `sh -c 'sed -n "s/.*machine_id[\"'\'']*[[:space:]]*:[[:space:]]*[\"'\'']\([^\"'\'']*\)[\"'\''].*/\1/p" "${BAKERS_HOME:-$HOME/.bakers}/machine.config.js"'`
  with `{ on }`; keeps the first line in `bakers.machineIds`. A UUID is compared in lower case. On Windows, this computer's file is read with `readTextFile`.

- [ ] **Step 1: Failing tests** in `tests/machine/state.test.ts`:
  - `worker with the identity cw-framework is connected as worker, verified, once`
  - `worker stays cw-framework while its layout is unavailable: unreachable, with Herdr's reason`
  - `two machines keytec-prod: a Herdr machine of that name matches neither; two identities match each its own`
  - `a name that exactly one machine has matches, unverified, and reads "Connected, matched by name only"`
  - `layout loading: connecting; no match with an address: not-set-up, naming the unmatched Herdr machines; without: no-address`
  - `two Herdr machines with one identity: the connected one counts`
  - `this computer is matched by its own machine_id`
  - `only the machine_id leaves the machine` (the command holds no `cat`; an answer without an id stores nothing)
  
  and in the two `repository.test.ts`: every page is read; a machine without a runner is listed; status `online` with an old heartbeat or lapsed lease is offline, also in the ticket's Runner picker.
- [ ] **Step 2:** `bun test tests/machine tests/runner` fails: modules missing. **Step 3:** implement. **Step 4:** passes, `bun run check` too.
- [ ] **Step 5: Commit** `feat(runner): read runners and machines and derive one connection state per machine`

### Task 4: Store, window tasks and the waiting dot's data

**Files:** Create `mods/bakers/runner/{store,commands}.js`, `mods/bakers/machine/commands.js`, `tests/runner/store.test.ts`; modify `ticket/{store,window}.js`, `tests/ticket/window.test.ts`.

**Interfaces, produces:**
- `getRunners(): { runners, machines, me, error, updated, runner(uuid), machine(uuid), connection(machineUuid), job(uuid) }`
- `requestLoad(): void`, `serveRequested(): Promise<void>` (window task, 1 s), `load()` (60 s). A failed load keeps the rows and sets `error`. An open load older than 30 s counts as failed.
- `enqueue(kind: "start"|"stop", uuid, { toast?: boolean })`, `serveJobs()` (window task, 1 s): one job per runner, does not hold up the others.
  `job(uuid)`: `{ kind, state: "running"|"failed", error: string|null } | null`.
- `whyNoStart(uuid): string|null`, `whyNoStop(uuid): string|null`, the four conditions of decision 8 in that order.
- `waitsForRunner(row): boolean` on the ticket store (public): decision 17. The list reads `blocked_by`; a blocker counts while it is among the open tickets.
- `waitingOffline(rows, runners, projects, me): string[]` in `ticket/window.js`: your offline runners with such a ticket; published as `bakers.waitingOffline`.
- `runnerCall(c, verb, herdr): { cmd, args, options }` and `setAutostart(uuid, on)` in `runner/commands.js`; `setField(uuid, field, value)` in both `commands.js`.

- [ ] **Step 1: Failing tests:**
  - `a failed load keeps the rows and names the error`; `an overlay's request is read by the window task`
  - `whyNoStart: another's runner, no folder, not connected, unverified match, in this order; null when all hold`
  - `waitingOffline: counts an open ticket without a run; not a frozen one, a running one, one asking you, one with an open blocker, one outside the chosen projects, one on an online or another's runner`
- [ ] **Step 2 to 4:** fails, implement, passes. **Step 5: Commit** `feat(runner): load runners in the window and tell which offline ones have waiting tickets`

### Task 5: Start and stop

**Files:** Modify `mods/bakers/runner/{commands,store}.js`; test `tests/runner/jobs.test.ts`.

- [ ] **Step 1: Failing tests.** Calls, for folder `/projects/herdr-app` and name `conductor` or `qa`:

```js
// this computer
["bakers", ["runner", "start", "--no-update-check"], { cwd: "/projects/herdr-app", timeout: 120000 }]
["bakers", ["--runner", "qa", "runner", "stop"], { cwd: "/projects/herdr-app", timeout: 120000 }]
// on worker: the login shell finds bakers on the PATH
["sh", ["-c", 'exec "${SHELL:-/bin/sh}" -lic "$0"', "cd '/projects/herdr-app' && exec bakers runner start --no-update-check"], { on: "worker", timeout: 120000 }]
```

  - `a folder and a name with a space or a quote stay one argument`
  - `start: exit 0 and online on a later read is success; exit 1 shows the last output line`
  - `stop: exit 0 with "could not stop runner x: stale-pid" and still online fails with that line`
  - `start: exit 0 but not online within 30 s fails with "It did not come online within 30 s"`
  - `stop: accepted ("stopped runner x") stays running past 30 s until the server says offline; a lapsed heartbeat alone does not end it`
  - `toast: one toast with the result, its action bakers.manage:<uuid>; none without it`
  - `a second enqueue while one runs does nothing`; `a rejected exec is the error`
  - `whyNoStart is checked again when the job runs: a machine gone meanwhile starts nothing`
- [ ] **Step 2 to 4:** fails, implement (poll every 2 s with `cx.timer` or the 1 s task tick, no `setTimeout`), passes.
- [ ] **Step 5: Commit** `feat(runner): start and stop a runner and confirm it by its state`

### Task 6: The overlay

**Files:** Create `shell/view/manage.js`, `ui/form/field.js` (one field edited in place), and in each of `machine/`, `runner/`, `project/` a
`presenter/detail.js` and `view/detail.js`; modify their `register.js` and `shell/register.js`; test `tests/shell/manage.test.ts`, `tests/{machine,runner,project}/detail.test.ts`.

**Interfaces, produces:** route `shell.manage` (`open: { kind: "window", key: "bakers.manage", width: 0.8, height: 0.8 }`),
props `{ list?, id? }`; registry type `manage.section`: `{ order, label, rows(): { id, label, note }[], route }` (`runners`, `machines`, `projects`; `route` is the detail view: `runner.detail`, `machine.detail`, `project.detail`, props `{ id }`);
action `manage.open` `(list?, id?)`; actions `runner.start`, `runner.stop` `(uuid)`; command `manage` with the label `Manage bakers`; `manage:<uuid>` opens that runner.

- [ ] **Step 1: Failing tests:**
  - `lists on the left, the object on the right; typing filters; Up and Down select` (AC1)
  - `Esc cancels an edit, then a pending stop, then closes; bakers.selected is unchanged; a press outside does not close` (AC1)
  - `opens on the last list; list and id in the props win`
  - `runner: online, assignment, autostart, folder, Start or Stop` (AC2)
  - `autostart calls bakers_conductor_update { runner, autostart }, reads back and shows the server's value; a refusal shows its words` (AC3)
  - `machine: connection text, load "7 of 20", its runners (a click opens one), name, parallel runs, private network, SSH user` (AC4)
  - `a field in WRITABLE of my machine is edited in place; another's, or one not in it, is read only with its reason` (AC5)
  - `parallel runs takes a whole number from 1; other text writes nothing and says so`
  - `project: name, workspace, runners, no edit; Open on the web` (AC6)
  - `every machine has exactly one of the five states` (AC7)
  - `Stop names the active tickets in place, opens no overlay, and runs only after Stop runner; unreadable runs are said` (AC13)
- [ ] **Step 2 to 4:** fails, implement with the keyboard claims of `ui/keyboard.js` as `ticket/view/actions.js` does, passes.
  The web link uses the base URL of `core/api.js` (new export `baseUrl(): string|null`) and the project page's path recorded in Task 1.
  Move `openUrl` from `ticket/view/inspector.js` to `ui/open-url.js`, used by both.
- [ ] **Step 5: Commit** `feat(shell): one overlay for runners, machines and projects`

### Task 7: Gear, ticket and cmd-K

**Files:** Modify `shell/view/rail.js`, `ticket/view/{inspector,actions}.js`, `ticket/presenter/context.js`, `runner/register.js` (the palette rows);
create `shell/view/gear.js`, `ui/icons/gear.svg`; tests `tests/shell/rail-and-toast.test.ts`,
`tests/ticket/view/{inspector,actions}.test.ts`, `tests/runner/palette.test.ts`; golden snapshots.

**Interfaces:** `rail.item` definitions take `bottom?: boolean`. The gear reads only the shared `bakers.waitingOffline`: `{ id, label }[]`. New registry type `palette.rows`:
`{ rows(query: string): { key, label, reason: string|null, action: any[] }[] }`; the palette lists them under Bakers.

- [ ] **Step 1: Failing tests:**
  - `rail: bottom items sit at the foot; the gear reads "Manage bakers" and opens the last list` (AC10)
  - `the gear's dot shows exactly while bakers.waitingOffline has entries, and its tooltip names the runners` (AC12)
  - `Agent and runner: "cw-framework · herdr-app offline", "The ticket waits until it runs.", Start runner` (AC11)
  - `an offline runner on a ticket in review, blocked, frozen or closed: offline, but no "The ticket waits"`
  - `Start runner shows "Starting…", then online; a failure shows its words; off with the reason when it cannot run`
  - `Open beside Runner and the runner's name open that runner; the Runner value still opens its picker` (AC10)
  - `overlay and ticket show the same connection text for one machine` (AC9)
  - `cmd-K: Manage bakers always; "Start runner herdr-app · cw-framework" only with text, enqueues at once with a toast and opens nothing` (AC12)
  - `two runners of one project and machine carry their label; an online or another's runner has no start row`
- [ ] **Step 2 to 4:** fails, implement, passes; look through the golden snapshot diff: only rail, inspector and palette change.
- [ ] **Step 5: Commit** `feat(shell): open the overlay from the rail and a ticket, start a runner from ticket and cmd-K`

### Task 8: Docs, contract test and the real window

**Files:** Modify `README.md` (status, *Terminal deviations* `inspector:agent-and-runner`, *Data*), `docs/architecture.md`
(module, routes, `palette.rows`, `rail.item.bottom`, shared keys, the `dropsh update` deviation), `tests/contract/api.contract.test.ts`,
`tests/e2e/app.e2e.test.ts`.

- [ ] **Step 1:** Contract test: `listRunners` and `listMachines` answer against the seeded server. If its pinned 0.11.0 lacks a field
  from Task 1, assert the fields it has and name the missing one; do not raise the pin here.
- [ ] **Step 2:** E2E test: `herdr-app do bakers.manage` opens the overlay (`herdr-app status` lists it).
- [ ] **Step 3:** `bun run check`, `bun run herdr-check`; then the manual list of the ticket's test plan in a real Herdr window.
- [ ] **Step 4: Commit** `docs(manage): describe the management overlay`

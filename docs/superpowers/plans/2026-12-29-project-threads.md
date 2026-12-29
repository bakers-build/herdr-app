# Project Threads Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The open project lists its threads; you create one on your own herdr-core runner, talk to its agent in a modal and end it.

**Architecture:** A new module `thread/` contributes one `manage.related` list to the open project. The framework gains three generic parts: buttons and reasons in related lists, an overlay with a terminal, and a multi-choice form field. The run reads move to the server's new resource first, because CI is red without that.

**Tech Stack:** Plain ES-module JavaScript with JSDoc types, gpui-kit, JSON:API, `bakers tools`, Bun 1.4.4 tests, Biome.

**Spec:** `docs/superpowers/specs/2026-12-29-project-threads-design.md`

## Global Constraints

- `core/`, `form/`, `list/`, `ui/` name no module, not even in comments (words ticket, runner, machine, project, shell, thread). `runner/`, `machine/`, `project/`, `ticket/` do not import `thread/`. `define(` only in `register.js`. JSON:API reads only in `repository.js`, `bakers tools` only in `commands.js`.
- The word "conductor" only in names the server owns; as a tool argument only in `commands.js`.
- The only executor id the app opens: `herdr-core`. The terminal label: `bakers.thread=<uuid>`.
- Texts, exact: `Threads`, `New thread`, `Start`, `End`, `Close`, `Esc goes to the agent`, `Not started`, `Waiting for its runner`, `Waiting for its runner, which is offline`, `Ended`, `Ended: <reason>`, `Only <owner> can open it`, `Its terminal is in <executor>, not in Herdr`, `On <machine>: <text>`, `No live terminal`, `You have no runner in this project whose executor is herdr-core`, `bakers does not know the executor of your runner in this project yet`, `Without its own worktree a thread on the host only reads.`, `An own worktree and an isolating runtime exclude each other: bakers ends such a thread.`, `The run's terminal is in <executor>, not in Herdr`.
- No new dependency, default key, layout child, CI or `mod.json` change.
- Herdr's runtime has no `setTimeout` or `structuredClone`, and its `localeCompare` ignores options.
- Every task ends with `bun run check` green.

## Review Focus

- The user opens another project while the first one's threads are loading: the late answer must not show under the wrong project (Task 4).
- The thread ends between the press and the modal: no empty modal; the item shows its reason (Task 6).
- *New thread* pressed, thread created, start refused, title edited, sent again: no second thread (Task 5).
- A title with 255 emoji is allowed, one of only spaces is not (Task 5).
- 60 failed threads: their reasons are read a few at a time and once each, never 60 processes at once (Task 4).

---

### Task 1: Read runs where the server has them, and name a foreign executor

**Files:**
- Modify: `mods/bakers/ticket/repository.js`, `mods/bakers/runner/repository.js`, `mods/bakers/ticket/model.js` (`toRun`), `mods/bakers/ticket/terminal.js` (`runReason`)
- Modify: `tests/fixtures/shop.ts` (resource type `bb_run--ticket`, attribute `executor`)
- Test: `tests/ticket/repository.test.ts`, `tests/ticket/window.test.ts`, `tests/ticket/terminal.test.ts`, `tests/contract/api.contract.test.ts`

**Interfaces:**
- Produces: `Run` gains `executor: string | null`. `ticket/terminal.js` exports `EXECUTOR = "herdr-core"`.

- [ ] **Step 1: Write the failing tests**
  - `repository.test.ts`, `window.test.ts` and the contract test expect `/bb_run/ticket?` and `fields[bb_run--ticket]`; the generic uses of `bb_run/bb_run` in `tests/core/api.test.ts` stay, since they only exercise the transport.
  - `terminal.test.ts`:

```ts
const foreign = (executor: string | null) => ({
  runs: [{ uuid: "r1", closed: false, executor }],
  claim_machine: "studio-mac", // Herdr is not connected to it
});
test("runReason names another executor, before the machine", () => {
  expect(terminal.runReason(foreign("orca"), undefined)).toBe("The run's terminal is in orca, not in Herdr");
});
test("runReason: herdr-core and an unknown executor behave as before", () => {
  for (const e of ["herdr-core", null])
    expect(terminal.runReason(foreign(e), undefined)).toBe("The run is on studio-mac, which Herdr is not connected to");
});
test("runReason: an ended run's executor does not count", () => {
  const ended = { runs: [{ uuid: "r1", closed: true, executor: "orca" }], claim_machine: null };
  expect(terminal.runReason(ended, undefined)).toBe("No live run terminal");
});
```

- [ ] **Step 2: Run** `bun test tests/ticket`. Expected: the new and changed tests FAIL.
- [ ] **Step 3: Implement.** `search("bb_run", "ticket", …)` in `listRuns` and `activeRuns`; `RUN_FIELDS` key `bb_run--ticket`. `toRun` maps `executor: r.executor ?? null`. The list's sparse fields stay without `executor`: only the ticket's detail reaches `runReason`.
- [ ] **Step 4: Run** `bun run check`. Expected: PASS.
- [ ] **Step 5: Commit** in two: `fix(ticket): read runs from bb_run/ticket, where bakers 0.36.0 has them`, then `feat(ticket): Show agent names a foreign executor`.
- [ ] **Step 6: Push** and read the CI jobs `contract` and `e2e`. Expected: both green. On 2026-12-29 both were red with the mod unchanged: `contract` because of the 404 on `bb_run/bb_run`; `e2e` in "lists the seeded project's open tickets" and the test after it, probably for the same reason. If `e2e` stays red there, find that cause before Task 2.

### Task 2: The generic parts

**Files:**
- Modify: `mods/bakers/ui/components/related.js`, `mods/bakers/core/router.js`, `mods/bakers/ui/form/inputs.js`, `mods/bakers/form/state.js`, `mods/bakers/project/view/context.js` (`state?.(uuid)`; the change key `seen` includes `tool`)
- Test: `tests/ui/related.test.ts`, `tests/core/router.test.ts` (create if missing), `tests/form/inputs.test.ts` (create if missing)

**Interfaces:**
- Produces:
  - `manage.related` definitions may have `tool(id): { label: string, action: any[], reason: string | null } | null`; `state` is called as `state(id)`. A row may have `reason?: string | null` and `tools?: { id: string, label: string, action: any[] }[]`. An `action` is what `perform` takes.
  - `openTerminal(route: string, params: Record<string, unknown>, terminal: string): any` in `core/router.js`: the overlay id, or null for an unknown route.
  - Form field `{ name, type: "multi", heading?, options: string[], value?: string[], one?: (option: string) => string }`: options with the same `one(option)` exclude each other. A field may have `note?: string`, drawn muted below it. `choice` draws `heading`.

- [ ] **Step 1: Write the failing tests**
  - `related.test.ts`: "a tool stands beside the label and performs its action"; "a tool with a reason is disabled and shows the reason as tooltip"; "a row with a reason is no link and shows it" (a click performs nothing; texts end with the reason); "a row's tools perform their own action, not the row's"; "state gets the object's id".
  - `router.test.ts`: `openTerminal("gadget.bar", { gadget: "g1" }, "vps/t7")` records exactly this overlay:

```ts
{
  kind: "dialog", modal: true, width: 0.8, height: 0.8,
  layout: { id: "terminal-overlay", type: "column", children: [
    { id: "terminal-overlay-bar", type: "block", size: { px: 40 }, resizable: false,
      content: { mod: "bakers", props: { view: "gadget.bar", gadget: "g1" } } },
    { id: "terminal-overlay-terminal", type: "block", size: { weight: 1 }, content: { terminal: "vps/t7" } },
  ] },
}
```

    and then runs `pane.focus` with `{ terminal: "vps/t7" }`; an unknown route opens nothing and gives null.
  - `inputs.test.ts`: with `one: (o) => o.split(":")[0]`, choosing `agent:a`, `runtime:x`, `agent:b` leaves `["runtime:x", "agent:b"]`; a second press on `agent:b` leaves `["runtime:x"]`; an untouched multi field's value is `[]`.
- [ ] **Step 2: Run** `bun test tests/ui tests/core tests/form`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** A tool or row tool stops propagation, so the row's own click does not run. `FormState` starts a `multi` field at `f.value ?? []`; toggling sets a new array.
- [ ] **Step 4: Run** `bun run check`. Expected: PASS, including "the framework names no module".
- [ ] **Step 5: Commit** `feat(ui): related lists with buttons and reasons, a terminal overlay, a multi choice`

### Task 3: What a thread is, reading and changing one

**Files:**
- Create: `mods/bakers/thread/model.js`, `thread/repository.js`, `thread/commands.js`
- Modify: `mods/bakers/runner/model.js` (`executor: c.executor ?? null` in `toRunner` and the typedef), `tests/fixtures/shop.ts` (threads, thread runs, a runner's `executor`), `tests/server/bakers-server.ts` (runs the seed), `tests/architecture.test.ts` (module `thread`)
- Create: `tests/contract/threads.php`, `tests/thread/repository.test.ts`, `tests/thread/commands.test.ts`
- Test also: `tests/contract/api.contract.test.ts`, `tests/e2e/writes.e2e.test.ts`

**Interfaces:**
- Produces:
  - `model.js`: `Thread = { uuid: string, title: string, state: "new" | "waiting" | "running" | "ended", created: string, runner: string | null, runnerLabel: string | null, owner: { uuid: string, name: string | null } | null, run: { state: string, executor: string | null, runtime: string | null } | null }`; `owner` is the runner's owner. `toThread(entity, run)`; `inOrder(threads: Thread[]): Thread[]` (not ended first, then newest `created` first).
  - `repository.js`: `listThreads(project: string): Promise<Thread[]>`; `listLabels(workspace: string): Promise<string[]>`, sorted, only names beginning with `agent:` or `runtime:`.
  - `commands.js`: `create({ runner, title, labels, worktree }): Promise<{ uuid: string, state: string }>`; `start(uuid)`; `end(uuid)`; `reasonOf(uuid): Promise<string | null>` (`bakers_thread_read`, field `reason`).

- [ ] **Step 1: Write the failing tests**
  - `repository.test.ts`: two threads of `p1` and one of `p2`: `listThreads("p1")` gives two, the ended one last; the newest run of a thread wins; a thread without a run has `run: null`; a deleted runner gives `runner: null`; `listLabels("w1")` drops `ready-to-test`.
  - `commands.test.ts`, the exact tool data: `create({ runner: "c2", title: "Hi", labels: [], worktree: false })` sends `{"conductor":"c2","title":"Hi"}`; with labels and worktree also `"labels":["agent:claude"],"worktree":true`; `start` and `end` send `{"thread":"<uuid>"}`.
  - Contract: the seeded thread comes back from `listThreads(PROJECT)` with title `Contract thread`, state `running`, `run.executor` `herdr-core`, `run.runtime` `host`; `listRunners()` has a runner with `executor` `herdr-core`; `listLabels` contains `agent:contract`.
  - `writes.e2e.test.ts`, "a runner's owner creates, starts and ends a thread", through the real CLI on `myRunner()`: `create` gives state `new`; after `start` `listThreads` shows `waiting`; after `end` it shows `ended`, and `reasonOf` gives null; `start` on the ended thread rejects with the server's words.
- [ ] **Step 2: Run** `bun test tests/thread`. Expected: FAIL (no module).
- [ ] **Step 3: Implement.** Threads: `search("bb_thread", "bb_thread", { filter: [["project_id.id", "=", project]], include: ["conductor_id", "conductor_id.owner_user_id"], sort: "-created", limit: 50, all: true })`. Runs: `search("bb_run", "thread", { filter: [["thread_id.project_id.id", "=", project]], fields: { "bb_run--thread": ["state", "executor", "runtime", "thread_id"] }, sort: "id", limit: 50, all: true })`, the last one per thread wins. Both in parallel. `threads.php` follows `comments.php`: as `fixture-agent`, set `executor` `herdr-core` on that user's runner of the project, create the label `agent:contract` in the project's workspace, a `bb_thread` in state `running` on that runner, and a `bb_run` of bundle `thread` with `state` `running`, `executor` `herdr-core`, `runtime` `host`.
- [ ] **Step 4: Run** `bun run check`, push, read the CI jobs `contract` and `e2e`. Expected: PASS and green. If the CLI does not serve `bakers_thread_*` with exit 4 `unknown tool`, stop: that is a technical problem for the developers, not something to work around.
- [ ] **Step 5: Commit** `feat(thread): read, create, start and end a project's threads`

### Task 4: The section in the open project

**Files:**
- Create: `mods/bakers/thread/store.js`, `thread/rules.js`, `thread/terminal.js`, `thread/presenter/list.js`, `thread/register.js`
- Modify: `mods/bakers/main.js` (`registerThread()` between runner and ticket), `mods/bakers/ticket/register.js` (`project-tickets` gets `order: 2`)
- Test: `tests/thread/store.test.ts`, `tests/thread/rules.test.ts`, `tests/thread/section.test.ts`

**Interfaces:**
- Consumes: Task 2's `manage.related` parts, Task 3's module.
- Produces:
  - `store.js`: `threadsOf(project): Thread[]`; `threadOf(uuid): Thread | null`; `stateOf(project): { loaded: boolean, error: any }`; `reasonFor(uuid): string | null`; `labelsOf(project): { labels: string[], error: any, loaded: boolean }`; `requestThreads()`; `serve(now?: number): Promise<void>`; `_resetForTests()`.
  - `rules.js`: `EXECUTOR = "herdr-core"`; `offeredRunners(project): Runner[]` (mine, of the project, executor `herdr-core`; online first, then by label); `whyNoNew(project): string | null`; `isMine(thread): boolean`; `whyNotOpen(thread): string | null`.
  - `terminal.js`: `threadTerminal(uuid): any`, the live terminal labelled `bakers.thread`.
  - `presenter/list.js`: `threadRow(thread)`: `{ id, label, note, reason, tools }`.
  - Actions `thread.open`, `thread.new`, `thread.start`, `thread.end` (Tasks 5 and 6 give them their work), `thread.refresh` (`requestThreads`).

- [ ] **Step 1: Write the failing tests**
  - `rules.test.ts`, `whyNotOpen`, one test per row of the spec's table, in its order; plus "a live terminal opens whatever the run's executor says", "unknown executor without a terminal: No live terminal", "someone else's running thread with a live terminal here still does not open". `whyNoNew`: runners not read yet gives `Loading the runners…`; a failed read gives its message; only own runners with an unknown executor gives `bakers does not know the executor of your runner in this project yet`; none of my own, or only one with executor `orca`, gives `You have no runner in this project whose executor is herdr-core`.
  - `store.test.ts`: reads only while `panelShows("project")`; at once for a project just selected or after `requestThreads()`; every 5 s with a waiting or running thread, else every 30 s; "a late answer of another project is dropped"; "a failed read keeps the rows and sets the error"; "a read open for 30 s fails as offline"; "reasons: only ended threads whose `run.state` is `failed`, at most 3 at a time, each once" (with 60 of them); "a reason that could not be read leaves `Ended` and is not asked again until `requestThreads()`".
  - `section.test.ts`, on the mounted `project.context`: the section stands between Runners and Open tickets; texts of a running row `["Fix the build", "cw-macbook · acme-shop · running · host"]`, without runtime the last part is missing; *End* only on my open threads, *Start* only on my new ones; a failed read shows Retry and never `None`.
- [ ] **Step 2: Run** `bun test tests/thread`. Expected: FAIL.
- [ ] **Step 3: Implement.** `define("window.task", "thread.refresh", { every: 1000, run: serve })`; `serve` decides whether a read is due and never overlaps reads of one project. Labels are read once per project and again on `requestThreads()`, with the workspace from `project/state.js` `workspaceOf`. `define("manage.related", "project-threads", { of: "projects", label: "Threads", order: 1, … , retry: ["thread.refresh"] })`. For the machine reason use `connectionTo(runner.machine)` and `machineOf`.
- [ ] **Step 4: Run** `bun run check`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(thread): the open project lists its threads`

### Task 5: New thread

**Files:**
- Create: `mods/bakers/thread/form/create.js`
- Modify: `mods/bakers/thread/register.js` (form `thread-create`; action `thread.new` opens it with `form.open`)
- Test: `tests/thread/create.test.ts`

**Interfaces:**
- Consumes: `offeredRunners`, `labelsOf`, `requestThreads`, `commands.create`, `commands.start`, field type `multi`.
- Produces: `createForm({ project: string })`: a form definition, built synchronously, so the dialog draws it in its first frame.

- [ ] **Step 1: Write the failing tests**
  - Fields in order `title`, `runner`, `labels`, `worktree`; the first online runner preselected; an offline one offered as `<label> (offline)`; two runners with one label told apart as `projectOptions` does; no label chosen, worktree off; the two notes present.
  - `title: "   "` gives `A thread needs a title.`; 256 characters give `The title has 256 characters; at most 255 are allowed.`; 255 emoji pass.
  - "sends create, then start, then asks for a read", with the exact tool data of Task 3.
  - "a refused create keeps the input and shows bakers' words", message `Not created: <reason>`.
  - "a refused start says so, and sending again only starts, also after the title was edited": message `Thread created; not started: <reason>`, one `bakers_thread_create` in all, and a read was requested.
  - "labels that could not be read": the note is `Labels could not be loaded: <reason>. A thread without labels can still be created.` and no `labels` field is offered. No such labels in the workspace: neither field nor note.
- [ ] **Step 2: Run** `bun test tests/thread/create.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** with two `steps`; the created uuid lives in the definition's closure, and the create step has no `uses`, so a retry skips it.
- [ ] **Step 4: Run** `bun run check`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(thread): create a thread on an own herdr-core runner`

### Task 6: The modal, Start and End

**Files:**
- Create: `mods/bakers/thread/view/bar.js`, `mods/bakers/thread/form/end.js`
- Modify: `mods/bakers/thread/terminal.js`, `thread/register.js` (route `thread.bar`, form `thread-end`, the actions)
- Test: `tests/thread/open.test.ts`, `tests/thread/end.test.ts`, create `tests/e2e/thread-modal.e2e.test.ts`

**Interfaces:**
- Consumes: `openTerminal`, `whyNotOpen`, `threadTerminal`, `commands.start`, `commands.end`.
- Produces: `openThread(uuid: string): void` in `terminal.js`; `endForm({ thread: string })`.

- [ ] **Step 1: Write the failing tests**
  - `open.test.ts`: a press on a running row calls `openTerminal` with route `thread.bar`, `{ thread: uuid }` and the terminal's address, also `worker/t7`; "a thread that ended since the last draw opens nothing and asks for a read"; the bar shows title, `<runner> · <runtime>`, `Esc goes to the agent` and `Close`; Close calls `closeOverlay` with the bar's `props().overlay` and no `terminal.kill`, no `bakers_thread_end`.
  - `end.test.ts`: title `End "Fix the build"?`, text `Its runner closes the terminal. An ended thread cannot start again.`, buttons `Keep it running` (`keepSolid`) and `End thread`; nothing is sent before the primary button; a refusal shows in the dialog; success asks for a read. *Start* sends `bakers_thread_start`; its refusal toasts `Thread not started` with the reason.
  - `thread-modal.e2e.test.ts`, from the spike on `feat/herdrapp-58-threads-in-th-spike` (`tests/e2e/modal-terminal.e2e.test.ts`), with a copy of the mod as in `popup-scroll.e2e.test.ts` whose `main.js` calls the real `openTerminal`: typing **without** a press reaches the terminal; Esc arrives as byte `1b` and the overlay stays; a press on Close takes `layout` out of `status().overlays` and `hc ls` still lists the terminal as live; a second opening of the same terminal takes input again. Compare only whether `layout` is among the overlays: Herdr's `frame-welcome` and the mod's own `bakers` stand there too.
- [ ] **Step 2: Run** `bun test tests/thread`. Expected: FAIL.
- [ ] **Step 3: Implement.** `openThread` checks `whyNotOpen` again right before opening.
- [ ] **Step 4: Run** `bun run check`, push, read the CI job `e2e`. Expected: PASS and green. If only "without a press" fails: ask for the focus again from the bar with `claimLater` (`ui/keyboard.js`); if that fails too, press into the terminal in the test and record it in the handoff, as the spec's Call allows.
- [ ] **Step 5: Commit** `feat(thread): talk to a thread's agent in a modal, and end it`

### Task 7: Documentation

**Files:**
- Modify: `docs/architecture.md` (tree, extension points `manage.related`, routes, modules in the rules, `openTerminal`, the deviation for `bakers_thread_read`, tests table), `README.md` (section *Projects*, the module list), `mods/bakers/main.js` (header comment)

- [ ] **Step 1: Write** the changes. The README says in at most six sentences: where Threads stands, what New thread needs, that Esc goes to the agent and Close leaves the thread running, and that End is final.
- [ ] **Step 2: Run** `bun run check` and `git grep -n "bb_run/bb_run" -- mods docs`. Expected: PASS and no match.
- [ ] **Step 3: Commit** `docs(thread): threads in the project panel`

## Acceptance criteria and their proof

| AC | Task | Proof |
|---|---|---|
| AC1, AC2 | 3, 4 | `repository.test.ts`, `section.test.ts`, contract |
| AC3, AC4, AC5, AC6 | 4, 5 | `create.test.ts`, `rules.test.ts`, `writes.e2e.test.ts` |
| AC7, AC8, AC9 | 6 | `thread-modal.e2e.test.ts`, `open.test.ts` |
| AC10 | 6 | `end.test.ts`, `writes.e2e.test.ts` |
| AC11, AC12 | 4 | `rules.test.ts`, `store.test.ts`, `section.test.ts` |
| AC13 | 1 | `terminal.test.ts` |
| AC14 | all | `bun run check`, every CI job |

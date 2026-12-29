# Tickets refresh on a change Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tickets are read at start, on Refresh and one at a time after a change; "needs you" comes only from the run terminal's status in Herdr.

**Architecture:** `ticket/needs.js` answers "needs you" from `terminals()` while views draw. The store reads one ticket into both its list and its details, orders reads by when they began, and fires one signal (`core/signal.js`) that views wait for. A local one-second tick (`ticket/watch.js`) turns terminal starts, ends and stops into single reads.

**Tech Stack:** Plain ES-module JavaScript with JSDoc types, JSON:API, Bun 1.4.4 tests, Biome.

**Spec:** `docs/superpowers/specs/2026-12-29-tickets-refresh-on-change-design.md`; acceptance criteria in the ticket's qualification `88a72703`, with AC8 and AC9 as the spec changes them.

## Global Constraints

- Words, exactly: `Refresh`, `Refreshing…`; `Asks for permission` (kind permission), `Asked a question` (question), `Needs you to sign in` (auth), else `Waits for you`; `Claude Code needs you`.
- Times: re-reads 3 s and 10 s after the event, then never; load deadline `LOAD_TIMEOUT_MS` (30 s); field note `NOTE_MS` (10 s); watch tick 1000 ms.
- No request on a timer. The only timers left in `mods/bakers/ticket` are one-time ones, the palette's debounce, and the local window ticks `ticket.run`, `ticket.watch` and `ticket.waiting`.
- Unchanged: `runner.*` and `thread.*` tasks, the project module's own reads, route names, `bakers.myRuns` as `{count, ids, updated}` (the E2E test reads `updated`: the last full read).
- `docs/architecture.md`'s rules hold (`tests/architecture.test.ts`): `core/` names no module, reads only in `repository.js`, no drawing in module logic.
- The mod's runtime has no `setTimeout` and no `structuredClone`. Do not lower the coverage floor. No new dependency.
- Tests named below replace those that pin the removed behavior; name tests for the behavior, without ticket IDs. Update goldens only for the differences a task names, and read the snapshot diff.
- `bun install --frozen-lockfile` first; the sandbox may lack Bun 1.4.4: install the pinned version outside the repo.

## Review Focus

- A waiting terminal whose run the server does not show yet: the header still says that the agent needs you (Task 1).
- A save answered while a slow Refresh, begun before it, is still open: the new value stays (Task 2).
- A ticket read that never answers: the next request for that ticket is still served, and the failure shows (Task 2).
- A failing ticket in the panel while other changes arrive: it is not read again on every signal (Task 3).
- A machine that drops and returns while a run ended: exactly that ticket is read, no burst for the others (Task 5).

---

### Task 1: "Needs you" from the run's terminal

AC7, AC8, AC12, AC14.

**Files:**
- Rewrite: `mods/bakers/ticket/needs.js`
- Modify: `ticket/rules.js` (drop `deriveWhy`, `question`; `since`, `waitsForRunner`), `ticket/store.js`, `ticket/window.js`, `ticket/repository.js` (drop `planComments`), `ticket/presenter/{card,full,context}.js`, `ticket/presenter/field/agent-line.js`, `ticket/view/{list,document,context}.js`, `ui/components/entry.js` (only if `marked` has no user left)
- Delete: `ticket/presenter/notification.js`, `ui/components/callout.js`
- Test: create `tests/ticket/needs.test.ts`; modify `tests/harness.ts` (stub `agents()` from `env.agents`, default `[]`), `tests/ticket/{presenter,store,window,repository,filter,list}.test.ts`, `tests/ticket/view/{panel,list,context}.test.ts`, `tests/shell/rail-and-toast.test.ts`, `tests/contract/api.contract.test.ts`, goldens

**Interfaces:**
- Produces: `needsYou(id: string, uuid?: string): { text: string, since: number | null } | null`; `since(runs: any[]): number | null` (newest run's start, ms); `agentLine(r: { run, runner }, terminal, now, needs = null)`; `card(record, { selected, now, needs })`; `full(detail, { terminal, now, needs })`; `context(detail, { ..., needs })`. Records and details no longer have `why`.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/ticket/needs.test.ts
const term = (o: any = {}) => ({ address: "t7", state: "live", status: "blocked", labels: { "bakers.ticket": "SHOP-41" }, ...o });

test("a ticket needs you exactly while its live run terminal is blocked", () => {
  for (const status of ["working", "done", "idle", null]) {
    env.terminals = [term({ status })];
    expect(needsYou("SHOP-41")).toBeNull();
  }
  env.terminals = [term({ state: "finished" })];
  expect(needsYou("SHOP-41")).toBeNull();
  env.terminals = [term()];
  expect(needsYou("SHOP-41")).toEqual({ text: "Waits for you", since: null });
  expect(needsYou("SHOP-56")).toBeNull();
});
test("the label may be the uuid, and any of several terminals counts", () => {
  env.terminals = [term({ status: "working" }), term({ address: "vps/t2", labels: { "bakers.ticket": "u41" } })];
  expect(needsYou("SHOP-41", "u41")).not.toBeNull();
});
test("the report's kind words the reason; agents() tells since when", () => {
  env.agents = [{ address: "t7", since: 1000 }];
  for (const [kind, text] of [["permission", "Asks for permission"], ["question", "Asked a question"], ["auth", "Needs you to sign in"], ["other", "Waits for you"]]) {
    env.terminals = [term({ report: { kind } })];
    expect(needsYou("SHOP-41")).toEqual({ text, since: 1000 });
  }
});
```

In the other files:
- `presenter.test.ts`: `agentLine({ run: running, runner: "c1" }, { address: "studio-mac/t7" }, NOW, { text: "Asked a question", since: min(35) }).line` is `"Claude Code needs you on studio-mac, 35m"`; with `since: null` it is `"Claude Code needs you on studio-mac"`; with `run: null` and `needs` set the text is `"The agent needs you"`, tone `blocked`, `ring` false. `card(...)` has `why: needs?.text ?? null`. `full(...)` has no key `needs`.
- `panel.test.ts`: no `needs-card` in any state; key `a` sends nothing and is not handled; in state `plan` without any comment the state pill's menu offers `Working...`, which opens the form `state` with `{ ticket, from: "plan", to: "working" }`; G shows the agent.
- `list.test.ts`: with SHOP-41 frozen and labelled Question and no terminal, its card has no reason line; after `env.terminals = [term()]` and a new `render()` it has, with no request in between (`fetched()` unchanged).
- `window.test.ts`: a terminal changing to `blocked` between two runs of every ticket window task posts no `notify` call. `waitsForRunner` is false for `plan` and `review`, true for `qualification` and `working`.
- `store.test.ts`: a refresh calls `listOpen` and `listRuns` only.

- [ ] **Step 2: Run them.** `bun test tests/ticket tests/shell` — Expected: FAIL, `needsYou` is not exported.
- [ ] **Step 3: Implement.** `needsYou` looks only at terminals with state `live`, status `blocked` and the label. The list, the panel and the document pass its answer to the presenters; presenters stay free of Herdr calls. `waitsForRunner` refuses the states `plan` and `review` in place of `!row.why`. Remove `card()`, `act()` and the key A from `view/document.js`, `watchNeeds`, `planComments` and its contract test, and `rules.js`'s header on the old derivation. `KEY_HINT` does not name A. The command `open:<id>` stays.
- [ ] **Step 4: Run** `bun run check`. Expected: exit 0; golden differences only in the needs-you line, the missing card and the comment mark.
- [ ] **Step 5: Commit** `feat(ticket): needs you comes from the run terminal in Herdr`

### Task 2: The store reads one ticket

AC2, AC3, AC6, AC10 (the store's half).

**Files:**
- Modify: `mods/bakers/ticket/store.js`, `ticket/repository.js` (`DETAIL_INCLUDE` gains `runs.conductor_id`), `ticket/fields.js`, `ticket/commands.js`, `ticket/form/{confirm,create,edit,section}.js`, `ticket/view/actions.js`, `ticket/register.js`
- Test: `tests/ticket/{store,repository,writes,window}.test.ts`, `tests/ticket/view/{field-picker,inspector,actions}.test.ts`, `tests/contract/api.contract.test.ts`

**Interfaces:**
- Produces, on the store: `ticket(idOrUuid): Promise<detail>` always reads, into the list and the details; `ensure(idOrUuid): Promise<detail>` gives the detail when it is fresh, else joins or starts a read; `isFresh(idOrUuid): boolean`; `epoch(): number`, raised when a refresh begins; `rev(idOrUuid): number`, raised when a read brought different content; `fail(id, error)`; `expire()` also ends ticket reads older than `LOAD_TIMEOUT_MS`.
- Produces, on the module: `requestTicket(id: string): void`; `serveRequested(): Promise<void>` serves the full request and every requested ticket, without one holding back another; `loadError()` is the refresh's failure, else the first failed ticket's.

- [ ] **Step 1: Write the failing tests** in `store.test.ts`, with an `api` whose reads are deferred promises:
  - `"one ticket read replaces its row, facts and runs, and no other"`: after `store.ticket("SHOP-41")` answers state `review` with an active run of owner `u-me`, `byId("SHOP-41").state` is `"review"`, `myRuns().ids` contains it, `listOpen` was called once in all.
  - `"a new ticket joins the list; a closed one leaves it unless it is selected"`; rows stay sorted by `changed`, newest first. A closed ticket that was not in the list is not added.
  - `"a slow refresh does not undo a newer ticket read"`: begin `refresh()`, then `ticket("SHOP-41")`; answer the ticket (title `"new"`), then the refresh (title `"old"`): the title is `"new"`. The same for a ticket the later read added, and for one it closed.
  - `"requests for a ticket under way cause one more read"`: three `ticket("SHOP-41")` calls during one read give two `readTicket` calls in all; the last two calls resolve with the second answer.
  - `"a read with the same content leaves rev alone"`.
  - `"after a refresh other details are not fresh but still cached"`; the selected ticket is read with the refresh, once.
  - `"a ticket read that never answers fails after 30 s and frees the ticket"`: `expire` at 30 000 ms makes `loadError()` an offline failure, and the next `ticket()` calls `readTicket` again.
  - `"a failed requested ticket keeps its row and is named by loadError until it is read or refreshed"`.

  In `writes.test.ts`: `saveField` on `priority` sends one `readTicket` before the write and, once served, one after it, and no list request; a conflict writes nothing, gives the note `CONFLICT` and leaves the server's value in the store; a refused write gives the server's message at the field. Each form of `confirm.js`, `edit.js`, `section.js` and the actions `ticket.classify` and `ticket.labels` request exactly their ticket. `create.js` requests the created identifier before it selects it. In `actions.test.ts`: the palette sends no request for a fresh ticket.
- [ ] **Step 2: Run** `bun test tests/ticket`. Expected: FAIL on the new names.
- [ ] **Step 3: Implement.** One counter numbers list and ticket reads when they begin; keep the number last applied per uuid, also for a ticket that left. `rev` compares the JSON of the detail. A row made from a detail drops `comments` and `description`. `saveField` compares against `readTicket` directly (as `form/section.js` does), so the check does not land in the store. `requestRefresh` stays for the full read only. A detail for an unknown workspace still brings its catalog (`readNewCatalogs`).
- [ ] **Step 4: Contract test:** `readTicket`'s runs equal `listRuns`' for the same ticket, owners included (`uuid`, `state`, `closed`, `owner`). Run `bun run test:contract` where Docker can reach the image, else read the CI job. If the server refuses the nested include, `readTicket` reads the runs with the filter `ticket_id.id` as `listRuns` does, in parallel.
- [ ] **Step 5: Run** `bun run check`. Expected: exit 0.
- [ ] **Step 6: Commit** `feat(ticket): read one ticket after a change, in the list and the panel`

### Task 3: Views wait for a signal

AC5, AC13.

**Files:**
- Create: `mods/bakers/core/signal.js`, `tests/core/signal.test.ts`
- Modify: `ticket/store.js` (replaces `onChange` and `listeners`), `ticket/{tabs,filter,fields}.js`, `ticket/operations/project.js`, `project/state.js` (`setProjects`), `ticket/view/{list,context,document}.js`, `shell/view/status.js`, `project/view/{list,context}.js`, `ticket/register.js`
- Test: `tests/ticket/view/{list,context,inspector,panel}.test.ts`, `tests/ticket/{window,project}.test.ts`, `tests/project/{list,context}.test.ts`, `tests/shell/status.test.ts`

**Interfaces:**
- Consumes: `ensure`, `epoch`, `rev`, `isFresh`, `serveRequested` (Task 2).
- Produces: `version(): number`; `signal(): void`; `changed(since: number): Promise<number>`, resolved at once when `since` is behind; `share(key: string, value: unknown): void`, which sets the shared value and signals, and does nothing when its JSON is unchanged; `follow(cx, fn: (cx) => void): void`, a `cx.spawn` loop that calls `fn` and then `cx.notify()`. A `window.task` without `every` runs once and may loop.

- [ ] **Step 1: Write the failing tests**

```ts
test("a change between two waits is not missed", async () => {
  const v = version();
  signal();
  expect(await changed(v)).toBe(v + 1);
});
test("signals in one turn wake a follower once", async () => {
  const c = cx(); let n = 0;
  follow(c, () => n++);
  await flush(); signal(); signal(); await flush();
  expect(n).toBe(1);
});
test("share signals only a different value", () => {
  share("bakers.x", { a: 1 }); const v = version();
  share("bakers.x", { a: 1 });
  expect(version()).toBe(v);
});
```

  Views, with no `fireTimers` in between:
  - the list and the panel redraw (`notified` rises) after `requestTicket` is served, after `selectTicket`, `setFilter`, `setProjects` and a cleared search; the project list shows the new open count.
  - neither view registers a repeating timer: `env.timers.filter((t) => t.every)` is empty after mounting it.
  - selecting SHOP-56, then SHOP-41, then SHOP-56 again reads SHOP-56 once; after a refresh, selecting it reads it once more and shows the known data meanwhile.
  - a refresh with the same content sends no `bb_activity` request; a changed ticket sends one.
  - with `readTicket` failing, five `signal()` calls send no further request for the ticket; the panel shows the failure with Retry, which reads that ticket.
  - a server list's page left open ends as a failure when `fireTimers(30000)` runs; a field's note goes at `fireTimers(10000)`.
- [ ] **Step 2: Run** `bun test tests/core/signal.test.ts tests/ticket/view tests/project tests/shell`. Expected: FAIL, no `core/signal.js`.
- [ ] **Step 3: Implement.** The store signals when data, `loading`, `error`, `user` or a catalog changes. The panel reads when `id|epoch` changes and the ticket is not fresh, and its activity when `id|rev` changes; the rise its own first load causes does not read the activity again. The document takes its detail from the store on each signal. The list's `check` runs in `follow`; every `setShared` of `bakers.selected`, `bakers.filter`, `bakers.projects`, `bakers.searchCleared` and `bakers.fieldNote` becomes `share`. `ticket.requested` becomes a task without `every` that waits for `changed` and calls `serveRequested`; `requestRefresh` and `requestTicket` signal. The project views keep their own timers for threads and deadlines and gain `follow`. A `fn` must not signal unless something differs, or the loop never rests.
- [ ] **Step 4: Run** `bun run check`. Expected: exit 0.
- [ ] **Step 5: Real window.** Run `bun run test:e2e` (`xvfb-run -a` on Linux), else push the branch and read the CI job `e2e` (CI runs on every push). Expected: green. If a view does not redraw on the shared promise there, STOP: the design goes back to the requester.
- [ ] **Step 6: Commit** `feat(ticket): views redraw on a change instead of checking every 300 ms`

### Task 4: No interval; a Refresh button

AC1, AC4.

**Files:**
- Modify: `mods/bakers/ticket/window.js`, `ticket/view/list.js`, `ticket/register.js`
- Test: `tests/ticket/window.test.ts`, `tests/ticket/view/{list,list-header}.test.ts`, `tests/shell/status.test.ts`, goldens

**Interfaces:**
- Consumes: `refresh()`, `loadError()`, `follow` (Tasks 2, 3).
- Produces: `windowTask(): { run(): Promise<void> }` without `every`; list element ids `refresh` (button) and `list-failure` (strip above the rows).

- [ ] **Step 1: Write the failing tests**
  - `"after the first load nothing is read while nothing happens"`: mount `shell.status`, `ticket.list` and `ticket.context`, `await flush()`, clear `env.calls`, then ten rounds of `fireTimers(60000)` and `flush()`: no URL in `fetched()` contains `bb_ticket`, `bb_run/ticket` or `bb_comment`.
  - `"a failed first load waits for Retry"`: with `env.fetch` failing, the same rounds send no ticket request; a click on `retry` sends one full read.
  - `"Refresh reads the open tickets and the shown ticket, once each"`; while it is open the button's text is `Refreshing…` and it has no `on_click`. R and the "..." entry send the same requests, and none while a refresh is open.
  - `"a failed refresh keeps the rows and shows why above them, with Retry"`: `list-failure` holds the message; a good refresh removes it.
  - header order: text field, Refresh, `...`, New ticket.
- [ ] **Step 2: Run** `bun test tests/ticket tests/shell`. Expected: FAIL: a request after 60 s, no element `refresh`.
- [ ] **Step 3: Implement.** The window task runs once: sweep leftover tabs, `loadChoices`, `ready()`, `publishMyRuns`. My runs is published on each signal when its JSON differs. All refresh entries go through one function of the list; it starts a server list over.
- [ ] **Step 4: Run** `bun run check`. Expected: exit 0; golden differences only in the header button.
- [ ] **Step 5: Commit** `feat(ticket): refresh with a button, never on an interval`

### Task 5: A run that starts, ends or stops reads its ticket

AC9, AC10.

**Files:**
- Create: `mods/bakers/ticket/watch.js`, `tests/ticket/watch.test.ts`
- Modify: `ticket/register.js` (window task `ticket.watch`, every 1000)

**Interfaces:**
- Consumes: `requestTicket`, `ensure`, `loadExpired`, `getStore().byId` (Tasks 2, 3).
- Produces: `observe(seen: Seen | null, terminals: any[], machines: any[]): { seen: Seen, events: { ticket: string, kind: "started" | "ended" | "stopped" }[] }`, pure; `watchTask(): { every: 1000, run(now?: number): Promise<void> }`.

- [ ] **Step 1: Write the failing tests** for `observe`, each on two or three consecutive looks:

| Look | Events |
|---|---|
| first look, two live runs | none |
| a labelled terminal appears | `started` |
| it goes, or its state is `finished` | `ended` |
| `working` → `blocked`, `done`, `idle` or `null` | `stopped` |
| `blocked` → `working`, `done` → `idle` | none |
| `vps` becomes `ready` for the first time with three runs | none |
| `vps` turns `unavailable` and its terminals go | none |
| `vps` is `ready` again: one run ended, one unchanged, one new | `ended`, `started` |
| a terminal labelled `bakers.exec` or without a label | none |

  For the task, with `now` passed in: an event requests its ticket once; a ticket that ended but still has an active run is read again at +3000 and +10000 and never after (nothing at +60000); a start without an active run likewise; an answer that agrees ends it; while another terminal of the ticket is live an end causes one read; a newer event of the ticket replaces the older one's re-reads; a stop causes one read. A failed read for a ticket not in the list is not shown by `loadError()`. After an end, once the server says the run is closed, `myRuns()` no longer holds the ticket.
- [ ] **Step 2: Run** `bun test tests/ticket/watch.test.ts`. Expected: FAIL, no module.
- [ ] **Step 3: Implement.** The machine is the part of the address before `/`, null for this computer, which counts as ready unless `machines()` says otherwise; a named machine must be listed as `ready`. The tick also calls `loadExpired()`, which signals when it ends a load.
- [ ] **Step 4: Run** `bun run check`. Expected: exit 0.
- [ ] **Step 5: Commit** `feat(ticket): read a ticket when its run starts, ends or stops`

### Task 6: Architecture document and the real window

AC11, AC15.

**Files:**
- Modify: `docs/architecture.md`, `tests/e2e/app.e2e.test.ts`

- [ ] **Step 1: Document.** In `docs/architecture.md`: the tree (`core/signal.js`, `ticket/needs.js`, `ticket/watch.js`; `callout` gone), the `window.task` row (`every` optional, the task names), and a section *Who loads, and when* with the spec's table of causes, how views learn of a change, and where "needs you" comes from. Remove every mention of the 60 s refresh, the lists' poll, the Needs-you card, key A and the question toast: `grep -nE "60 s|poll|Needs-you|asks a question|deriveWhy|toast click" docs/architecture.md mods -r` leaves only true statements.
- [ ] **Step 2: E2E.** Add `"no interval reads the tickets; a run's start reads its one"` after the test that opens a ticket: open a ticket, note `bakers.myRuns.updated`, and change its state on the server with `bakers tools bakers_ticket_transition` (`plan`, or `qualification` when it is in `plan`). After 65 s `bakers.panelTicket` still has the old state and `updated` is the same. Then `start({ "bakers.ticket": id })`: within 10 s `bakers.panelTicket` has the new state and `updated` is still the same. End that terminal. Give the test a timeout of 120 s. The Refresh click stays with the unit tests and the manual check, since `herdr-app do` offers no click.
- [ ] **Step 3: Run** `bun run check`, then push; the CI jobs `test`, `contract`, `herdr-check` and `e2e` are green, and `pr-title` once the merge request is open.
- [ ] **Step 4: Commit** `docs(ticket): who loads tickets, when, and where needs you comes from`

## Manual check in Herdr (for the requester, at review)

1. Let a bakers run ask something: within a second its card and the panel's header say so; Herdr posts one toast, the mod none. Answer it: the line goes.
2. Change a priority in the panel: the list and the panel show it at once.
3. Leave Herdr alone for three minutes: "updated n min ago" keeps counting. Press Refresh: it starts again.
4. Let a run end or move its ticket: the ticket's state follows without Refresh.

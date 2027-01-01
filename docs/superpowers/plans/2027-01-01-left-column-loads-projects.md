# The left column loads only the projects: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The start reads the projects only; a project's open tickets and active runs are read when it is unfolded or opened.

**Architecture:** The store keeps one list of held tickets and, beside it, a read state per project. `serveScope` reads what is wanted (unfolded, in front, named by the filter). Filter and search ask the server and hold what they find. Lists ask for runs by state; only a ticket read on its own has all of its runs. The user's agents are one small read of their own, which the numbers at the projects come from.

**Tech Stack:** Plain ES-module JavaScript with JSDoc types, JSON:API, Bun 1.4.4 tests, Biome. No new dependency.

**Spec:** `docs/superpowers/specs/2027-01-01-left-column-loads-projects-design.md` (AC1 to AC15 are defined there)

## Global Constraints

- Words, exactly: `Loading tickets…`, `No open tickets`, `Retry`, `Searching…`, `Only the first 50 matches are shown. Type more to narrow.`
- Active states: `claimed`, `running`. Deadline of every read: `LOAD_TIMEOUT_MS` (30 s). Search pause: 300 ms.
- Reads only in `repository.js`; `core/` and `shell/` name no module (`tests/architecture.test.ts`). Requests begin in long-lived copies, through `lasting(cx, fn)`.
- `bakers.myRuns` keeps its shape `{ count, ids, updated }`; it counts the tickets of the user's agents, longest first (Task 2). `updated`: when the last refresh was over.
- The runtime has no `setTimeout`. Route names never change. Views use names from `ui/theme.js`, no numbers of their own.
- Tests are named for the behavior. Tests that pin the full load are replaced, not kept beside the new ones. Each task ends with `bun run check` green and a commit.
- Paths below are under `mods/bakers/` unless they start with `tests/` or `docs/`.

## Review Focus

- A signal arrives while a project is loading: the change is not lost (Task 4).
- The open ticket's ended runs and its row's active ones differ: a signal without a change reads and redraws nothing (Task 1).
- A project is folded while it loads, then fails: the failure shows (Task 5).
- `bakers.unfolded` holds `other` or a project that is gone: no request for `other`, no failure for the gone one (Task 3).
- The filter or the search text changes while the old answer is under way: the old answer is dropped (Tasks 6, 7).
- My runs is on at the start: it loads until the read of the signed-in user is over, and shows nothing when that fails, never `Loading tickets…` for good (Task 7).

---

### Task 1: Lists read only active runs

AC12.

**Files:** Modify `runner/model.js`, `runner/repository.js`, `ticket/rules.js`, `ticket/repository.js`, `ticket/store.js`, `ticket/changes.js`, `ticket/presenter/context.js`. Test: `tests/ticket/{store,reads,changes,presenter,repository}.test.ts`, the contract test. `tests/ticket/spaces.test.ts` stays as it is and green: it proves the dialog's exception.

**Interfaces:**
- `runner/model.js`: `ACTIVE_RUN_STATES = ["claimed", "running"]`, used by `runner/repository.js` and `ticket/rules.js`.
- `rules.js`: `isActiveRun(run): boolean`; `activeRun`, `runOwners` use it. `since(runs)` unchanged.
- `repository.js`: `findRuns(...its: Condition[])` always adds `["state", "IN", ACTIVE_RUN_STATES]`. `readTicket` keeps reading all runs.
- `store.js` `place`: a row keeps only the active runs of a ticket read on its own. `changes.js` `sameRow`: compares active runs only.
- `context.js` `runList`: whether a run goes on is `isActiveRun`, not `closed`. An ended run without an end time has neither `Ended` nor `Duration`.

- [ ] **Step 1:** Tests: `activeRun([{ state: "expired", closed: false }])` is `null`, and `runOwners` of it `[]`; each of `claimed` and `running` is active; the tab Run lists every run of the open ticket, newest first, an expired one without `Still running`; the row of an open ticket with two ended runs and one active holds one run; a signal that names this unchanged ticket neither reads its detail nor raises `rev`; no request for the runs of several tickets lacks the state filter.
- [ ] **Step 2:** Run them; expected: fail. **Step 3:** Implement. Contract test: `listRuns` equals the active ones among `include=runs`, and the seed has an ended run that does not come.
- [ ] **Step 4:** `bun run check`, `bun run test:contract`; commit `fix(ticket): lists read only claimed and running runs`.

### Task 2: The signed-in user's agents

AC1, AC2, AC5, AC7 (the exception).

**Files:** Create `ticket/agents.js`, `tests/ticket/agents.test.ts`. Modify `ticket/repository.js`, `ticket/store.js` (`failure`, `myRuns`), `ticket/register.js`, `ticket/reads.js`, the contract test.

**Interfaces:**
- `repository.readAgents(runners: string[]): Promise<Agent[]>`, `Agent = { run, ticket, identifier, project, runner, started_at }` (uuids): `conductor_id.id IN` (`inParts`) and the active states, include `ticket_id`, sparse fields.
- `agents.js`: `ownRunners(): string[] | null` (`getRunners()`: online, `owner.uuid === me.uuid`; null until they were read), `readAgents(): Promise<void>`, `agents(): Agent[] | null` (those on a runner that is still one of `ownRunners()`), `agentCount(project): number | null` (null until a read answered), `agentsError()`, `dropAgents(runs: string[])`, `_resetForTests()`.
- Window task `ticket.agents`, every 1000 ms, local: it calls `readAgents()` when `ownRunners()` holds a runner the last read did not ask for, and ends a read older than 30 s as failed. An empty list sends no request and counts 0. Of two reads the newer wins.
- `store.failure()` also tells `agentsError()`. A full read calls `readAgents()`; `reads.drop` calls `dropAgents`.

- [ ] **Step 1:** Tests: two own online runners, one own offline and one of another person: one request, which names the two; no own online runner: no request, count 0; the projects are drawn while the read of the runners or of the agents hangs; a failed first read gives null and a failure, a failed later one keeps the numbers; 100 ticks without a change send nothing; a runner that comes online causes one read; one that goes offline lowers the count without one; two agents of one project count 2; a deleted run goes.
- [ ] **Step 2:** Run them; expected: fail. **Step 3:** Implement. Contract test: `readAgents` of all seeded runners equals the active runs found one by one, each with its ticket's project.
- [ ] **Step 4:** `bun run check`, `bun run test:contract`; commit `feat(ticket): the signed-in user's agents are read for all projects at once`.

### Task 3: A read state per project

AC1, AC3, AC6, AC8.

**Files:** Modify `ticket/repository.js`, `ticket/store.js`, `ticket/window.js`, `ticket/view/tree.js` (`check` only), `ticket/reads.js`. Create `ticket/scope.js`. Test: `tests/ticket/{store,window,reads,repository}.test.ts`.

**Interfaces:**
- `repository.readProject(uuid): Promise<Ticket[]>`: open tickets and active runs (`ticket_id.project_id.id`, `ticket_id.closed = false`) in parallel, joined. `repository.newestChange(): Promise<number>`: of the tickets alone. `listOpen` and `listRuns` go.
- Store: `want(projects: string[])`, `projectState(uuid): { read: boolean, loading: boolean, error: any }`, `isRead(uuid)`, `retryProject(uuid)` (forgets the failure, notes the project as asked for and signals; the next `serveScope` reads what is wanted or asked for, also a folded one), `hold(reason: "filter" | "search", tickets, seq)`.
- `scope.js`: `wantedProjects(): string[]` (unfolded without `other`, the open project once it has been in front for 300 ms, `currentFilter().project`), `serveScope(cx)`, called by `Tree.check` and by the follower of `window.js`.
- `refresh()` reads `read ∪ failed ∪ wanted` projects, each on its own. `loading`, `updated`, `settled()` and `readAll()` are about `newestChange` and the user alone and never wait for a project. A project already loading is read once more after that read, at most once. A project's failure stays with the project. `reads.behind()` names `tickets` while a project has failed; `readChanges` then reads that project again in full.

**Rules the signatures do not tell:**
- `listed` goes. A project's landing sets `rowAt` for its tickets and a number of its own; a single ticket read or a round counts when it began after both.
- A landing replaces the rows of its project, but keeps those a later read brought. It drops rows no reason holds.
- `expire()` also ends project reads past the deadline, each as a failure of its project.

- [ ] **Step 1:** Tests. `window.test.ts`: with nothing unfolded, no filter and nothing open, the start sends no request to `/bb_run/` but the one of the user's agents, none without an online runner of one's own, and to `/bb_ticket/` only the one with `page[limit]=1`. `store.test.ts`: `want([a])` twice before the answer reads `a` once, and again after it reads nothing; two projects fail and land independently; a failed one is not read again by `want`, but by `retryProject`, also when it is not wanted; while `a` hangs, a refresh ends, `ready()` resolves and R works again; a project that never answers fails after 30 s; a refresh reads `a` and not the unread `b`; the selected ticket of an unread project is held and `isRead` stays false; a ticket read that began after the project's read keeps its row. `reads.test.ts`: two unfolded projects are read at the start by one request pair each; `other` sends none; passing three projects with Down within 300 ms reads the tickets of the last one only; an unfolded project that is gone ends as read and empty.
- [ ] **Step 2:** Run them; expected: fail. **Step 3:** Implement. Port the existing tests of ordering, expiry, catalogs and the signed-in user to a store that wants its projects.
- [ ] **Step 4:** `bun run check`; commit `feat(ticket): a project's tickets are read when it is wanted`.

### Task 4: Signals within what was read

AC7, AC12.

**Files:** Modify `ticket/repository.js`, `ticket/store.js`, `ticket/watch.js`, `ticket/view/tree.js` (`checkPages`). Test: `tests/ticket/{reads,watch,repository}.test.ts`, contract test.

**Interfaces:**
- `repository.changedTickets(scope: { projects: string[], tickets: string[], all: boolean }, since: number, named: Uuids | null): Promise<{ tickets: Ticket[], runs: Map<string, Run[]>, newest: number }>`. `tickets`: the uuids of all held ones. Named and held: by uuid. Named and not held: by uuid within `projects`, or anywhere with `all`. Without names: `changed >= since` within `projects`, and by uuid among `tickets` (`inParts`). `runs`: the active runs of the scope's tickets; no request for runs when `named` has neither tickets nor runs.
- `all` is true while the filter's state is `closed`. Then tickets outside the scope only go to `closedChanges()`.
- A round does not wait for a loading project; it notes that one for one more read after the one under way.
- A round that names runs, or asks by time, also calls `readAgents()`, with nothing held too.
- `store.holds(id): boolean`; `watch.js` asks for a ticket only when it is held, else it marks a cached detail stale. For one that is not held, `contradicted` looks at the agents, and the reads 3 s and 10 s later are `invalidate("runs")`.

- [ ] **Step 1:** Tests, each with the server's list and by time, as the pairs in `reads.test.ts` do: a named ticket of an unread project sends no request and leaves `isRead` false; a run that ended (named, or by time) clears the row's dot and the project's number; when its ticket is open, that one is read once and lists the run as ended; no request for the runs of several tickets lacks the state filter; an agent that starts or ends in an unread project changes its number and sends no ticket request; a new ticket of a read project joins; one that moved to an unread project leaves; a change during a project's read shows after one more read of it, and another project's change shows at once although the first hangs; with nothing held a round sends no ticket request, and none for runs but the agents'; a terminal that starts on a ticket of an unread project has no ticket read; Recently closed takes a ticket closed in an unread project, and is read anew after it was left.
- [ ] **Step 2:** Run them; expected: fail. **Step 3:** Implement; `Since` becomes a number.
- [ ] **Step 4:** `bun run check`, `bun run test:contract`; commit `feat(ticket): a signal reads only within the projects that were read`.

### Task 5: The tree with its lines

AC2, AC4, AC5, AC11.

**Files:** Modify `ticket/presenter/tree.js`, `ticket/view/tree.js`, `ticket/view/tree-rows.js`, `ticket/view/project-runs.js` (`runCount`), `project/presenter/tile.js`. Test: `tests/ticket/tree-rows.test.ts`, `tests/ticket/view/tree.test.ts`, `tests/project/tile.test.ts`.

**Interfaces:**
- `treeRows({ …, state: (uuid) => { read, loading, error }, answered: boolean })`. `answered`: the filter's or search's server answer is in. `ProjectRow.running: number | null` is `agentCount(uuid)`, whatever is read, searched or filtered. `ProjectRow.open: number | null`, null when the project is unread and the server has not answered, the search found only its name, or its matches were cut at 50.
- New row `{ kind: "note", project: string, state: "loading" | "empty" | "failed", text: string }`, drawn by `noteLine(r, { retry })` with the id `note-<project>`, indented like a ticket. `retry` calls `store.retryProject`.
- `projectRow({ name, open, running })`: each part of the badge only for a number above 0, so an unread project with agents shows their part alone; its `badge.open` becomes `string | null`.

- [ ] **Step 1:** Presenter tests: every project is listed, also without tickets; an unread one has `open: null`; an unfolded one that is empty or has failed has exactly that note; an unread one has the loading note also below a held ticket, and no number of open tickets; `runCount` of an unread project is 0; a failed folded one has its note; while a read project is read again its rows and numbers stay and there is no note.
- [ ] **Step 2:** View tests: the projects are drawn while a ticket read hangs; Down from a loading project goes to the next project; with the cursor on a project below, it stays there when the tickets above land; Retry, below an unfolded and below a folded project, sends the requests of that project only, and another project unfolds meanwhile.
- [ ] **Step 3:** Run them; expected: fail. **Step 4:** Implement. Keys use the rows without notes; `scroll_to_item` the index among all rows. `result().loading` depends on the project list alone.
- [ ] **Step 5:** `bun run check`; commit `feat(ticket): the tree shows projects at once and says what loads`.

### Task 6: Search beyond what was read

AC9, AC10 (cmd-K).

**Files:** Modify `ticket/repository.js`, `ticket/store.js`, `ticket/view/tree.js`, `ticket/view/actions.js`. Test: `tests/ticket/view/{tree,actions}.test.ts`, `tests/ticket/repository.test.ts`, contract test.

**Interfaces:**
- `repository.findOpen(q): Promise<{ tickets: Ticket[], more: boolean }>`: open, `identifier CONTAINS q` and `title CONTAINS q`, limit 50 each, then their active runs. `repository.searchTickets(query, projects)`: `identifier CONTAINS` instead of `STARTS_WITH`, and one `title CONTAINS` condition per word. `repository.recentOpen(limit): Promise<{ identifier, title, state, closed }[]>`, sorted `-changed`.
- Store: `search(q: string)`, `searchState(): { asked: string, loading: boolean, more: boolean, error: any }`. An empty `q` lets go of what was found.

- [ ] **Step 1:** Tests: a ticket of a folded, never read project is found and opened by Enter, and the project stays unread; typing three letters within 300 ms asks once; an older answer after a newer one is dropped; a full page shows the line about 50 matches; `Searching…` while it runs; a failure stands above the rows with Retry and held matches stay; with a filter on, or with every project read, nothing is asked. cmd-K: the page tickets with an empty field lists the newest open tickets when nothing was unfolded; typing `41`, or two words of a title that do not stand together, finds the ticket of an unread project.
- [ ] **Step 2:** Run them; expected: fail. **Step 3:** Implement. **Step 4:** `bun run check`, `bun run test:contract`; commit `feat(ticket): search asks the server for projects not read`.

### Task 7: The filter asks the server

AC8, AC9, AC10 (My runs).

**Files:** Modify `ticket/filter.js`, `ticket/repository.js`, `ticket/store.js`, `ticket/scope.js`, `ticket/presenter/filter.js`, `ticket/view/filter.js`, `ticket/view/tree.js`. Test: `tests/ticket/{filter,store,repository}.test.ts`, `tests/ticket/view/{filter-menu,tree}.test.ts`, contract test.

**Interfaces:**
- `filter.js`: `serverFilter(f, { user, names }): { conditions: Condition[], runsOf: string | null } | null`. Null for the default, for `closed` and with a project. State: `state =`. Mine: `assignee_user_id.id =`. Label, Type: `labels.id` / `ticket_type.id IN` the uuids `names` has for the name when every workspace's catalog was read without an error, else `labels.name` / `ticket_type.name =`. `runsOf`: the user's uuid for My runs.
- `repository.findMatches(q): Promise<Ticket[]>`: with `runsOf` first the active runs with `conductor_id.owner_user_id.id`, then their tickets; no second request without a run. All pages.
- Store: `filterBy(q | null)`, `matchState(): { answered: boolean, loading: boolean, error: any }`, compared by the query's JSON.
- `counts(records, user, filter, catalog, isRead)`: a number is `null` unless `isRead(patch.project ?? filter.project)`; the dropdown then has no `hint`.

- [ ] **Step 1:** Contract test, before anything else: for each state, each label and type of the seed, Mine and My runs, `findMatches` then `applyFilter` gives the same identifiers as `applyFilter` over all open tickets. A condition the server refuses or that leaves a ticket out is dropped from `serverFilter`, with a comment why.
- [ ] **Step 2:** Unit tests: each kind finds its tickets in projects never read and leaves them unread; a filter that is on at the start loads its matches; it waits until the reads of the signed-in user and the catalogs are over, and says `Loading tickets…`; without a user My runs then shows nothing; with one catalog failed a label is asked by name; a changed filter drops the old answer; a round that names a ticket, or asks by time, asks again, a named one without changes does not; Refresh reads the matches; letting the filter go drops what only it held; Project reads that project and no other. Dropdown: no number without a read project, right ones with the filter on a read one; Project offers all.
- [ ] **Step 3:** Run them; expected: fail. **Step 4:** Implement. **Step 5:** `bun run check`, `bun run test:contract`; commit `feat(ticket): a filter asks the server for its tickets`.

### Task 8: Runs, Overview and what else used the full list

AC5, AC10.

**Files:** Modify `ticket/presenter/stats.js`, `ticket/register.js`, `project/presenter/overview.js`, `ticket/view/project-runs.js`, `ticket/model.js`, `ticket/store.js`, `ticket/form/create.js` (only if a test shows a need). Test: `tests/project/overview.test.ts`, `tests/ticket/project-runs.test.ts`, `tests/ticket/view/{properties,dialog-create}.test.ts`.

**Interfaces:**
- `project.stats.open(project): number | null | undefined`: null while it is not read (tile `…`), undefined when its read failed (`–`).
- Project Runs: `state()` is `{ loaded: isRead(project), error }`; its Retry is a new action `ticket.retryProject`, which calls `store.retryProject(project)`.
- `TicketDetail.blockedBy[]` also has `closed: boolean`; `waitsForRunner(row)` counts a blocker as open when it is held and open, or the detail says it is.

- [ ] **Step 1:** Tests: opening a folded, unread project reads it once, `bakers.unfolded` is unchanged, and Runs and the tile fill; a hanging read shows `…` and the loading text, a failed one its reason and Retry; a runner's ticket blocked by an open ticket of an unread project does not say that it waits for its runner; New ticket in an unread project creates, selects and reads the ticket.
- [ ] **Step 2:** Run them; expected: fail. **Step 3:** Implement. **Step 4:** `bun run check`; commit `feat(project): an opened project reads its tickets`.

### Task 9: Docs, window tests, shots, measurement

AC13, AC14, AC15.

**Files:** Modify `docs/architecture.md` (tree of files, `project.stats`, `reads`, all of *Who loads, and when*, *The store*), `tests/e2e/{app,layout,filter,signal}.e2e.test.ts`, `tests/shots/scenes.ts`.

- [ ] **Step 1:** Adapt the window tests that expect tickets without an unfold, and add one: after a start with everything folded, unfolding a project draws its rows, and a second unfold keeps them.
- [ ] **Step 2:** Run `bun run test:e2e layout`, `filter`, `signal` and `app`, in the container of the shots when there is no screen (`WORKFLOW.md`). Expected: all pass.
- [ ] **Step 3:** Scenes `tree-start` (all folded, only numbers of agents), `tree-empty` (a project without open tickets unfolded), `tree-loading` and `tree-failed` (the server's container paused, then stopped, and started again after the picture). Run `npm run shots`, open every picture, correct, repeat. A state no scene can reach is named in the handoff.
- [ ] **Step 4:** Measure the start with a probe in `assets-ai/herdrapp-76/` that runs the mod's own reads and counts requests and time until the tree is complete, each twice: on `0653b2b` and on the branch, against the seeded server. Hand over the same command for the live server; its numbers come from a person's machine, and stay marked missing, and AC13 open, until then.
- [ ] **Step 5:** `bun run check`; commit `docs: who loads tickets, and when`; push; wait for the CI job `e2e` on that commit.

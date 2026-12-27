# Project List Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Projects tab lists every readable project; a project opens in the right panel, read only, and leads to its tickets and runners.

**Architecture:** `project/` gains a list view, a panel view and a detail loader. The open project is a panel child of its own (`project`) in Herdr's `panel-body` stack. Tickets and runners reach the project views only through the registry (`manage.related` of `projects`, new `project.count`), so threads can join later the same way.

**Tech Stack:** Plain ES-module JavaScript with JSDoc types, gpui-kit, JSON:API, Bun 1.4.4 tests, Biome.

**Spec:** `docs/superpowers/specs/2026-12-27-project-list-design.md`

## Global Constraints

- `core/`, `form/`, `list/`, `ui/` name no module, not even in comments (words ticket, runner, machine, project, shell). `project/` imports neither `ticket/` nor `runner/`. `define(` only in `register.js`. Reads only in `repository.js`.
- Texts, exact: `Projects`, `Show tickets`, `Open on the web`, `None`, `None that you can see`, `Not readable for you`, `Loading projects…`, `No readable projects`, `‹ <project name>`.
- Counts: `3 open`, `1 run`, `2 runs`; not read yet `…`; read failed without earlier numbers `–`.
- Shared state holds uuids, times and flags only: `bakers.project` (uuid), `bakers.projectAt` (ms), `bakers.panelShown` (`{ child, at }`), `bakers.searchCleared` (ms).
- Never keep or show `env_vars`. No new dependency, default key, CI or `mod.json` change. No trace of threads in the app.
- Herdr's runtime has no `setTimeout`, and its `localeCompare` ignores options.

## Review Focus

- A project was opened while the run area's layout write was under way: the panel stays on the project (Task 1).
- Only the Projects tab is open, without Tickets: it must not be moved again on every frame (Task 1).
- The project list or the detail read never answers: a failure with Retry after 30 s, not "Loading" for ever (Tasks 2, 4, 5).
- The user moves on while a detail is loading: the late answer must not replace the newer project (Task 2).
- An installed layout from before this change has no `project` child: opening a project must not leave the panel showing a ticket as if nothing happened; it toasts `Run the bakers installer again to show projects` (Task 5).

---

### Task 1: Home tabs in order, and a panel that stays where it was put

**Files:**
- Modify: `mods/bakers/core/tabs.js` (`parseName`, `kindOf`, `reconcile`), `mods/bakers/core/herdr.js` (`showPanel`), `mods/bakers/ticket/terminal.js` (`writeTree`, `syncRun`), `mods/bakers/ticket/tabs.js` (`panelShowsTicket`)
- Test: `tests/core/tabs.test.ts`, `tests/core/herdr.test.ts`, `tests/ticket/terminal.test.ts`

**Interfaces:**
- Produces: a `tab` definition's `match` is optional (a kind with only a `home`). `home.index` is the order among the home tabs that are open. `core/herdr.js`: `panelShows(child: string): boolean`; `showPanel(child)` also sets shared `bakers.panelShown = { child, at: Date.now() }`; `lastShown(): { child: string, at: number } | null`.

- [ ] **Step 1: Write the failing tests**
  - `tabs.test.ts`, with kinds `a` (`home: { name: "A", index: 1 }`, a match) and `b` (`home: { name: "B", index: 2 }`, no match):
    - "a kind without match has a home and no keyed tabs": `parseName("B")` is null, `isHome("B")` is `"b"`, `preview()` does not throw with `bakers.preview = { id: "X-1", index: null }`.
    - "home tabs take the first places in order": tabs `B`(1), `sh`(2), `A`(3) give `tab.move` of A to 1 and of B to 2.
    - "a lone home tab stays first": only `B` at index 1 gives no `tab.move`; `B` at 2 behind `sh` moves to 1.
  - `herdr.test.ts`: "showPanel remembers the child asked for", "panelShows is false while the panel is hidden or on another child".
  - `terminal.test.ts`:
    - "a child shown right after a selection keeps the panel": `selectTicket("SHOP-41")` with a live run, then `showPanel("files")` within 2 s; `syncRun()` writes no tree with `panel-body.active === "ticket"` and shows no run.
    - "a child shown during a write is shown again after the answer": start the write, `showPanel("files")`, let the answer arrive; the last `layout.select` is `{ stack: "panel-body", child: "files" }`.
- [ ] **Step 2: Run** `bun test tests/core tests/ticket/terminal.test.ts`. Expected: the new tests FAIL, the rest pass.
- [ ] **Step 3: Implement.** `reconcile` sorts the kinds' open home tabs by `home.index` and wants them at 1, 2, ...; it moves only those elsewhere. `syncRun`: `fresh` also requires `(lastShown()?.child ?? "ticket") === "ticket"`. `writeTree`: after the answer, when `lastShown()` is newer than the write's `now` and not `ticket`, call `showPanel` with that child, unless the panel was hidden since.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `fix(shell): keep the panel on the child asked for last`

### Task 2: What a project is, and reading one

**Files:**
- Modify: `mods/bakers/project/model.js`, `project/repository.js`, `project/state.js`, `mods/bakers/core/api.js`
- Create: `mods/bakers/project/detail.js`
- Modify: `tests/fixtures/shop.ts`
- Test: `tests/project/state.test.ts`, `tests/project/detail.test.ts` (new), `tests/core/api.test.ts`, `tests/contract/api.contract.test.ts`

**Interfaces:**
- Produces:
  - `core/api.js`: `serverUrl(): string | null`, the session's base; null through dropsh or before a token.
  - `model.js`: `Project` gains `key: string`; `Workspace` gains `slug: string | null`. `asDetail(p): ProjectDetail` = `Project & { description: string | null | undefined, repository: { url: string, branch: string } | null | undefined }`; undefined = the server left the field out; `""` counts as null; `branch` is `default_branch || "main"`. `asEnvironment(e): { uuid, name, tier: string | null, branch: string | null, url: string | null }`.
  - `repository.js`: `listEnvironments(project: string)`: `search("bb_environment", "bb_environment", { filter: [["project_id.id", "=", project]], sort: "name", fields: { "bb_environment--bb_environment": ["name", "tier", "branch", "base_url"] }, limit: 50, all: true })`, mapped with `asEnvironment`. `webUrl(p: Project): string | null` = `${serverUrl()}/${slug}/project/${key.toLowerCase()}`, null when a part is missing.
  - `state.js`: `selectedProject(): string | null`; `selectProject(uuid)`; `openProject(uuid)` (selects, sets `bakers.projectAt`, `showPanel("project")`); `projectOf(uuid): Project | null`; `reloadChoices(): Promise<Project[]>` (always a new listing, keeps the old rows on failure); `listState(): { loaded: boolean, error: any }`, which also turns a listing older than `LOAD_TIMEOUT_MS` into the offline error `bakers offline: the projects did not load within 30 s`.
  - `detail.js`: `class ProjectDetails { load(uuid): Promise<void>; expire(now?: number): boolean; get(uuid): { project: { data, error, loading }, environments: { data, error, loading } } }`. The two reads are apart. Data of an earlier read stays during a reload and beside its error. A newer `load` of the same project wins over an older one. `expire` ends reads older than 30 s with an offline error and tells whether it did.

- [ ] **Step 1: Extend the fixture.** `projects[]` takes `description`, `repository`, `leaveOut: string[]` (attributes the server omits) and `workspace.slug`; default `description: null`, `repository: null`, slug = the workspace's name. New option `environments: { id, name, project, tier?, branch?, base_url? }[]`, served as `bb_environment--bb_environment`.
- [ ] **Step 2: Write the failing tests**

```ts
expect(asDetail({ id: "p1", name: "a", key: "A", description: "", repository: { url: "git@x:a.git", default_branch: null } }))
  .toMatchObject({ description: null, repository: { url: "git@x:a.git", branch: "main" } });
expect(asDetail({ id: "p1", name: "a", key: "A" }).description).toBeUndefined();
// after a read, workspace slug "acme", key ACMESHOP
expect(webUrl(project)).toBe("https://bakers.test/acme/project/acmeshop");
expect(webUrl({ ...project, workspace: null })).toBeNull();
```

  Further tests: "environments of this project only, by name"; "the environments fail alone" (404 for `bb_environment`: `project.data` set, `environments.error` set, `environments.data` null); "a late answer does not replace a newer read"; "a read without an answer fails after 30 s"; "a hanging listing fails after 30 s and reloads"; "a failed reload keeps the projects and tells the error"; "openProject selects, stamps and shows the panel child project"; "nothing kept holds env_vars" (serve `env_vars`, `JSON.stringify` of choices and detail lacks it).
- [ ] **Step 3: Contract tests:** `listProjects`: each has a `key` matching `/^[A-Z][A-Z0-9]{1,9}$/` and a workspace slug. For every listed project `listEnvironments` and `asDetail(readProject)` answer; `description` is a string or null and `repository` null or `{ url, branch }`; one seeded project (`GLE2E`) has a description when it is among them.
- [ ] **Step 4: Run** `bun test tests/project tests/core/api.test.ts`. Expected: FAIL, the functions do not exist.
- [ ] **Step 5: Implement**, then run again. Expected: PASS.
- [ ] **Step 6: Commit** `feat(project): read a project's description, repository and environments`

### Task 3: Tickets and runners contribute to projects

**Files:**
- Modify: `mods/bakers/ui/components/related.js`, `mods/bakers/runner/register.js`, `mods/bakers/ticket/register.js`, `mods/bakers/ticket/view/list.js` (`check`)
- Create: `mods/bakers/ticket/presenter/project.js`, `mods/bakers/ticket/operations/project.js`
- Test: `tests/ui/related.test.ts` (new), `tests/ticket/project.test.ts` (new), `tests/runner/detail.test.ts`

**Interfaces:**
- Consumes: `openProject`'s module only through names; `setProjects` (`project/state.js`), `clearFilter`, `ensureTicketsTab`, `selectTicket`.
- Produces:
  - `manage.related` definition: `{ of, label, list?, rows(id), order?, state?(): { loaded: boolean, error: any }, open?(id): any[], retry?: any[] }`. Without `open` a click performs `["manage.open", list, id]` as today; without `state` it draws as today. With an error: the failure and Retry (performs `retry`), then the rows it has. Not loaded: `Loading…`. Loaded and empty: `None`. Long labels truncate.
  - `project.count` definition: `{ order, state(): { loaded, error }, of(uuid): number, text(n: number): string }`; ids `open-tickets` (order 0, `` `${n} open` ``) and `active-runs` (order 1, `1 run`, else `` `${n} runs` ``).
  - `manage.related` ids `project-runners` (order 0, label `Runners`, list `runners`, retry `["manage.refresh"]`) and `project-tickets` (order 1, label `Open tickets`, `open: (id) => ["ticket.open", id]`, retry `["ticket.refresh"]`).
  - `ticket/presenter/project.js`: `projectCounts(tickets): Map<string, { open: number, runs: number }>` (one pass, remembered per `store.tickets` array); `ticketRows(records, project): { id, label, note }[]` (label `` `${id} ${title}` ``, note state, sorted by `STATES`, then as in the store).
  - Actions: `ticket.open` (`selectTicket(id)`), `ticket.ofProject` (`showTicketsOf(uuid)` in `operations/project.js`: `setProjects([uuid])`, `clearFilter()`, shared `bakers.searchCleared = Date.now()`, `ensureTicketsTab()`). The Tickets list's `check` empties its search field when `bakers.searchCleared` is newer than the one it last saw; a list just mounted takes the present value as seen.
  - The ticket contributions' `state()` calls `loadExpired()` first and returns `{ loaded: updated !== null, error: loadError() }`; the runners' returns the same from `getRunners()`.

- [ ] **Step 1: Write the failing tests**

```ts
// tickets: two open of p1 (one with 2 open runs and 1 closed run), a closed one of p1 with an open run, one open of p2
expect(projectCounts(tickets).get("p1")).toEqual({ open: 2, runs: 2 });
expect(projectCounts(tickets).get("p3")).toBeUndefined(); // of("p3") is 0
expect(ticketRows(records, "p1").map((r) => r.note)).toEqual(["plan", "working"]);
```

  Further tests: `showTicketsOf("p2")` with `bakers.projects = ["p1", "p3"]` and My runs on leaves `bakers.projects` `["p2"]`, the default filter, and opens or selects the Tickets tab; an open Tickets list with `xyz` in its search field has it emptied at the next check; `related` draws the four states of `state()`, an error with rows shows both, Retry performs `retry`, `open` wins over `list`; the machine detail's related list draws as before (existing test unchanged); a runner of another project is not in `project-runners`; its click performs `manage.open` with `runners` and its uuid.
- [ ] **Step 2: Run** `bun test tests/ui tests/ticket/project.test.ts tests/runner`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement**, run again. Expected: PASS.
- [ ] **Step 4: Commit** `feat(ticket): tell a project's tickets, runs and runners through the registry`

### Task 4: The Projects tab

**Files:**
- Create: `mods/bakers/project/view/list.js`, `project/view/rail.js`, `project/presenter/list.js`, `mods/bakers/ui/icons/folders.svg`
- Modify: `mods/bakers/project/register.js`, `mods/bakers/ui/theme.js` (`icons.folders`), `tests/harness.ts` (`ScrollHandle.new()` records `scroll_to_item` calls in `env.scrolls: number[]`, emptied by `reset()`; add `release`)
- Test: `tests/project/list.test.ts` (new), `tests/shell/rail-and-toast.test.ts`, golden snapshot `shell.rail`

**Interfaces:**
- Consumes: Task 1 home tabs; Task 2 `state.js`; Task 3 `project.count`.
- Produces:
  - Registry: `route` `project.list`, `project.rail`; `tab` `project` = `{ home: { name: "Projects", route: "project.list", index: 2 } }`; `rail.item` `project` = `{ order: 1, route: "project.rail" }`.
  - `presenter/list.js`: `listItems(groups, query, counts): ({ heading: string, key: string } | { project: Project, workspace: string, counts: string[] })[]`: groups in the order of `workspaceGroups()`, only those with a match; a match is a case-insensitive substring of name, key or workspace name.
  - Element ids: `rail-projects`, `projects`, `project-filter`, `project-rows`, `project-ws-<uuid>`, `project-row-<uuid>`.

- [ ] **Step 1: Write the failing tests**, driven through the route `project.list` over the fixture backend:
  - "AC1: the rail button opens the Projects tab, or selects it".
  - "AC2, AC3: every project under its workspace with name, key, workspace, open tickets and runs".
  - "AC4: 40 projects: Down 39 times selects the last one and scrolls to it" (the last `env.scrolls` value is the row's index among the children of `project-rows`, headings counted); "Up onto a group's first row scrolls to its heading"; "a search keeps the selection and scrolls to it when it shows"; Enter, cmd-Enter and a double click call for the panel child `project`; one click only selects; `/`, Esc and R work; Enter with the selection hidden by the search opens the first row shown; Enter without rows does nothing.
  - "AC11": projects 500 → the server's words and Retry, not `No readable projects`; a listing that hangs 30 s → the offline text; tickets failed → rows with `–` and one failure line with Retry; tickets not answered → `…`; a failed ticket refresh after a good one keeps the numbers beside the failure.
- [ ] **Step 2: Run** `bun test tests/project/list.test.ts`. Expected: FAIL, unknown view.
- [ ] **Step 3: Implement**, after `ticket/view/list.js`. Rows and headings are direct children of the scrolling `project-rows`, which tracks a `ScrollHandle` made in `init` and released in `close`. A timer of 300 ms compares the drawn data as JSON and notifies only on a change. Ask for a scroll only when selection, search or the first rows change, so a wheel scroll is left alone.
- [ ] **Step 4: Run** `bun test tests/project tests/shell`, then `bun test tests/golden.test.ts -u`; the snapshot diff may hold only the new rail button. Expected: PASS.
- [ ] **Step 5: Commit** `feat(project): list the projects in a tab of their own`

### Task 5: The open project and the way back

**Files:**
- Create: `mods/bakers/project/view/context.js`, `project/presenter/detail.js`
- Modify: `mods/bakers/project/register.js`, `project/state.js` (`openProject`: the toast), `scripts/layout.js`, `mods/bakers/ticket/view/context.js`
- Test: `tests/project/context.test.ts` (new), `tests/install.test.ts`, `tests/shell/tabs.test.ts`, `tests/ticket/view/context.test.ts`, golden snapshots of the ticket panel

**Interfaces:**
- Consumes: Task 1 `panelShows`; Task 2 `ProjectDetails`, `webUrl`, `openProject`; Task 3 `related("projects", uuid)`, `ticket.ofProject`.
- Produces:
  - Registry: `route` `project.context`; `tabs.panel` `project` = `{ order: 3, label: "Project", bordered: true, enabled: () => selectedProject() !== null }`; `action` `project.open` = `openProject`.
  - `scripts/layout.js`: `panel-body` gains `{ id: "project", type: "block", content: { mod: "bakers", props: { view: "project.context" } } }` after `ticket`, once.
  - Element ids: `project-panel`, `project-show-tickets`, `project-web`, `project-description`, `project-repository`, `project-environments`, `environment-<uuid>`, and `ticket-project` in the ticket panel.

- [ ] **Step 1: Write the failing tests**
  - "AC6: description, repository with default branch, environments, runners with state, open tickets"; "AC6: nothing held reads None"; "a field the server leaves out reads Not readable for you".
  - "AC7": a click on a ticket sets `bakers.selected` and shows `ticket`; in the ticket panel `ticket-project` reads `‹ acme-shop`, and its click sets `bakers.project` and shows `project`; it reads `‹ Project` when the name is not known.
  - "AC8": a runner's click opens `shell.manage` with `list: "runners"` and its uuid.
  - "AC9": Show tickets, from the My runs filter with two other projects chosen.
  - "AC10": Open on the web runs the system's opener with `https://bakers.test/acme/project/acmeshop`; disabled with a reason without an address; the panel holds no input.
  - "AC11": the project's read fails, the environments' read fails, each alone, each with Retry; 30 s without an answer.
  - "reads only while the panel shows it": hidden panel or child `ticket` → no `bb_environment` request; shown → one; opened again → one more.
  - `install.test.ts`: `panel-body` children are `["files", "changes", "ticket", "project"]`; applying the layout twice changes nothing.
  - `tabs.test.ts`: no Project button without a selection, one with it.
  - "a layout without the child": `openProject` toasts `Run the bakers installer again to show projects`, and sends no `layout.select`.
- [ ] **Step 2: Run** `bun test tests/project tests/install.test.ts tests/shell tests/ticket/view/context.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement**, after `ticket/view/context.js`: a 300 ms check with the key `<bakers.project>|<bakers.projectAt>`, gated by `panelShows("project")`, which also calls `expire()`. Header and name come from the list until the read answers. `openProject` tests the live `layout()` for the node `project`; a null layout counts as present.
- [ ] **Step 4: Run** the same tests, then `bun test tests/golden.test.ts -u`; the diff may hold only the project link above the ticket's header. Expected: PASS.
- [ ] **Step 5: Commit** `feat(project): open a project in the panel, and back from its tickets`

### Task 6: Documents, the real window, the whole check

**Files:**
- Modify: `docs/architecture.md` (module tree, registry table with `project.count` and the new parts of `manage.related`, routes, panel and shared state), `README.md` (where it names the mod's views), `tests/e2e/app.e2e.test.ts`

- [ ] **Step 1: E2E test** "the Projects tab opens": `tab.new` with `{ mod: "bakers", props: { view: "project.list" }, name: "Projects" }`; wait for `Projects` in `herdr-app ls` and for a uuid in `bakers.project` of `shared.json`; no errors in `status`; the installed layout's `panel-body` holds `project`.
- [ ] **Step 2: Update the documents** to what was built. Name in `architecture.md` that a later module joins a project through `manage.related`, `project.count` and `tabs.panel`.
- [ ] **Step 3: Run** `bun run check`. Expected: exit 0, coverage above the floor. Search the mod for a trace of threads: `grep -rniw "threads\?" mods/bakers`. Expected: no match.
- [ ] **Step 4: Commit** `docs: describe the project list`. Push; CI jobs `test`, `contract`, `herdr-check` and `e2e` must be green.

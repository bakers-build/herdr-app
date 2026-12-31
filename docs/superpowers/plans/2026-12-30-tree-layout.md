# Tree Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A tree of projects and tickets in place of Spaces, the open one in the middle, its sub-objects in a tabbed sidebar.

**Architecture:** `main` (Herdr's tabs) becomes one child of the stack `center`; two detail columns are the others. `core/front.js` alone decides what is in front, `core/areas.js` alone writes terminal blocks into the tree. Modules add sidebar tabs (`side.tab`) and terminal areas (`layout.area`) through the registry; the shell draws them and knows no module.

**Tech Stack:** plain ES modules in Herdr 0.1.21 (`gpui-kit`, `gpui-base`, `herdr`), Bun 1.4.4 tests, no new dependency.

**Spec:** `docs/superpowers/specs/2026-12-30-tree-layout-design.md`

## Global Constraints

- The rules of `docs/architecture.md` hold (`tests/architecture.test.ts`): the framework names no module, `project/` imports neither `ticket/` nor `runner/`, reads only in `repository.js`, writes only in `commands.js`, `define(` only in `register.js`.
- Never rename the layout ids `run`, `run-header`, `run-stack`, `run-terminal`, nor an existing route. Removed routes, each in the task that deletes its view: `shell.rail`, `ticket.rail`, `project.rail`, `ticket.list`, `project.list`, `project.filter`.
- New layout ids, exactly: `center`, `detail-project`, `project-overview`, `thread-stack`, `thread-main`, `thread-terminal`, `detail-ticket`, `side-tabs`, `side`.
- Sizes: sidebar 280 px, `spaces` weight 2, `agents` weight 1, `center` weight 2, `panel` min 280 and no max, `side-tabs` 36 px, tree narrow below 120 px.
- No terminal is ended, relabelled or moved by showing or hiding something.
- The mod's runtime has no `structuredClone`, `setTimeout` or locale-aware `localeCompare`.
- `bun run check` is green at every commit, but for Knip in Tasks 1, 2 and 4, whose exports the next tasks use. Knip rejects unused exports: export only what the task's code or tests import.
- Bun runs in the image `herdr-shots` when the machine has none.

## Review Focus

1. A shell had the keyboard, the user clicks a ticket and types: nothing reaches the shell (Task 10, e2e).
2. The main thread or run ends while its block, or its overlay, is open: the next thread or the reason shows, no dead block stays (Tasks 2, 7).
3. The user clicks through tickets quickly while a tree write is under way: the last one's run shows (Task 2).
4. An installed window with a hidden sidebar and a dragged panel is updated: the tree is visible and the ticket opens half and half (Task 3).
5. A project vanishes (access lost) or a load fails while it is unfolded: rows read before stay, the failure shows with Retry, the unfolded state is kept (Task 5).

---

### Task 1: What is in front

**Files:** Create `mods/bakers/core/front.js`, `tests/core/front.test.ts`.

**Interfaces:**
- Consumes: `findNode` (`core/herdr.js`), `share` (`core/signal.js`).
- Produces: `front(): "project" | "ticket" | "terminals"`; `showDetail(kind, { keyboard = true } = {})`; `showTerminals()`; `keyboardAsked(): { by: "tree" | "detail", at: number } | null` (the last wish and who shall fulfil it: `detail` while `sidebar` is hidden or narrower than 120 px; `bakers.keyboard`); `followTerminals(now)` (compares the active space and tab with the last look); `pressedOutside({ position, bounds }, now)`; `syncWidth(now)`.

- [ ] **Step 1: failing tests**

```ts
test("showDetail selects the child and asks the tree for the keyboard", () => {
  env.layout = tree({ center: "main" });
  showDetail("ticket");
  expect(runs()).toEqual([["layout.select", { stack: "center", child: "detail-ticket" }]]);
  expect(keyboardAsked()).toEqual({ by: "tree", at: NOW });
});
test("with the sidebar hidden, or 44 px wide, the detail's own block shall take it");
test("the wish counts while layout() lags, for 2 s; then center.active does");
test("the active tab vanished: the detail stays and asks for the keyboard again");
test("without keyboard it asks for none"); // showDetail("ticket", { keyboard: false }) leaves keyboardAsked() null
test("a new active tab brings the terminals to the front");      // select main, then pane.focus on that tab's pane
test("a tab the mod did not see before the first look does not"); // first followTerminals() only remembers
test("a press below the tree, left of its right edge, with a focused pane shows the terminals on the next look");
test("the same press without a focused pane, or right of the tree, does nothing");
test("a layout without center counts as terminals and nothing is run");
test("each front gets its own width back"); // panel {px:420} on ticket; to project: layout.resize {id:"panel",weight:1}; back: {id:"panel",px:420}
test("a width layout() still tells from the front before is not stored for the new one"); // within 2 s of the resize
```

- [ ] **Step 2:** `bun test tests/core/front.test.ts` fails: module not found.
- [ ] **Step 3: implement.** Widths in `bakers.widths` `{ [front]: size }`, defaults `{ ticket: { weight: 2 }, project: { weight: 1 }, terminals: { px: 368 } }`. `followTerminals` ignores a change for 1 s after the mod's own `tab.*` or `space.*` command.
- [ ] **Step 4:** the tests pass. **Step 5:** commit `feat(core): know what is in front, the detail or the terminals`.

### Task 2: One writer for terminal blocks

**Files:** Create `mods/bakers/core/areas.js`, `tests/core/areas.test.ts`. Modify `mods/bakers/core/herdr.js` (`withNode` may put a node last in a stack: `after` null).

**Interfaces:**
- Consumes: `setLayout`, `withNode`, `findNode`.
- Produces: registry type `layout.area`: `{ stack: string, parent: string, column?(): node, want(): { kids: { id, terminal }[], active: string, visible: boolean } | null, fixed?: string[] }`; `syncAreas(now = Date.now())`; `focusTerminal(address)` (shared `bakers.focus` `{ terminal, at }`, dropped after 5 s); `_resetForTests()`.

- [ ] **Step 1: failing tests.** Move the cases of `tests/ticket/terminal.test.ts` that test writing (one at a time, `GIVE_UP` 3500 ms, a refused write told once, no write into a hidden place, `layout.select` for a change of the active child only) to a fake area, and add:

```ts
test("two areas that change at once are written in one layout.set");
test("an area whose terminals ended loses them and keeps its fixed children"); // kids [] -> ["thread-main"], active "thread-main"
test("a refused area does not stop the other one");
test("a wish that changed during a write is written after its answer"); // Review Focus 3
test("focusTerminal focuses once layout() shows the block, and is dropped after 5 s");
```

- [ ] **Step 2:** they fail. **Step 3:** move `write`, `writeTree`, `refused`, `holds`, `column`, `settleFocus` from `ticket/terminal.js`, by area. The old file keeps its copy until Task 3.
- [ ] **Step 4:** pass. **Step 5:** commit `feat(core): one writer for the terminal blocks of the layout`.

### Task 3: Layout and installer, with a shell that draws them

**Files:** Modify `scripts/layout.js`, `scripts/install.ts`, `mods/bakers/core/herdr.js`, `shell/register.js`, `shell/view/tabs.js`, `shell/view/status.js`, `ticket/register.js`, `project/register.js`, `project/state.js`, `ticket/tabs.js`, `ticket/terminal.js` (it becomes the area `ticket.run`: parent `panel-body`, stack `run-stack`; its own tree writing goes, or it would move the run back below the panel). Create `shell/view/side.js`. Delete the three `rail.js`. Tests: `tests/install.test.ts`, `tests/shell/*.test.ts`.

**Interfaces:**
- Produces: registry type `side.tab`: `{ of: "project" | "ticket", order, label(id): string, route, shown?(id): boolean, child?(id): "side" | "run" }`; routes `shell.side` (the tab bar) and `shell.side-body` (the chosen tab's view); `chosenTab(kind, id): string` and `chooseTab(kind, tabId)` in `core/front.js` (`bakers.sideTab`); `openObject(): { kind, id, label } | null` through the registry type `front.object` `{ id(): string | null, label(id): string }`, defined by `project` and `ticket`.

- [ ] **Step 1: failing tests** in `tests/install.test.ts`, for `herdr-main.json` and `herdr-main-0.1.21.json` both:

```ts
test("the tree replaces the content of spaces; header, agents and footer stay as they were");
test("main sits untouched in center beside the two details"); // same content.tab and pane, radius 8 as today
test("no node has the id bakers-rail, ticket or project, also from a layout that carries them");
test("applying it twice gives the same tree");
test("an install over the old layout forgets its clicks on the moved blocks");
// .state/bakers.json { nodes: { sidebar: { hidden: true }, panel: { size: { px: 900 } }, other: { hidden: true } } } -> { nodes: { other: … } }
test("a second install leaves layouts/.state/bakers.json byte for byte");
test("--dry-run names the clicks it would forget and writes nothing");
```

and in `tests/shell/`: the tab bar's first entry is the open object, is active only while a detail is in front, and calls `showDetail`; a click on a tab calls `showTerminals` before `tab.select`; Files brings the terminals to the front; `shell.side` draws the shown `side.tab`s in order; a chosen tab that is no longer shown gives way to the first.
- [ ] **Step 2:** fail. **Step 3:** implement. The status block starts the tasks `shell.front` (every 250 ms: `followTerminals`, `syncWidth`) and `shell.areas` (every 1000 ms: `syncAreas`). `BAKERS_KEYS` stays. Until Task 5 the route `ticket.tree` draws the old Tickets list, and until Tasks 6 to 8 the old project and ticket panels draw the middle, so the window works at this commit.
- [ ] **Step 4:** `bun run check` green. **Step 5:** commit `feat(shell): the detail beside Herdr's terminals, a tabbed sidebar`.

### Task 4: The tree's rows

**Files:** Create `mods/bakers/ticket/presenter/tree.js`, `tests/ticket/tree-rows.test.ts`. Modify `ticket/filter.js` (add `matches(record, query)`).

**Interfaces:**
- Produces: `treeRows({ projects, records, filter, query, user, unfolded }): { rows: Row[], matches: number | null }`, `Row = { kind: "project", uuid, name, open: number, unfolded: boolean } | { kind: "ticket", id, uuid, project, state, title }`; `matches` is null without filter and search.

- [ ] **Step 1: failing tests**

```ts
test("projects by name, with the number of open tickets; done and cancelled do not count");
test("a project without open tickets is missing, and found by its name or key");
test("a filter leaves the matching tickets, unfolds their projects and counts");
test("without the filter the projects are folded as unfolded says");
test("a project found only by its name keeps its fold");
test("My runs and Label together narrow both");
test("tickets of a project the list does not know stand under Other");
```

- [ ] **Step 2:** fail. **Step 3:** implement with `applyFilter`. **Step 4:** pass. **Step 5:** commit `feat(ticket): rows of a tree of projects and tickets`.

### Task 5: The tree's view

**Files:** Create `mods/bakers/ticket/view/tree.js`, `tests/ticket/view/tree.test.ts`. Modify `ticket/register.js`, `ticket/view/commands.js`, `ticket/view/status.js`, `ticket/window.js`. Delete `ticket/view/list.js`, `project/view/list.js`, `project/presenter/list.js`, `ui/components/card.js`, `ticket/presenter/card.js`, and the project choice: `project/view/filter.js`, `project/presenter/filter.js`, `ticket/operations/project.js`, in `project/state.js` `currentProjects`, `setProjects`, `toggleProject`, `pruneProjects`, and their use in `ticket/filter.js`, `ticket/store.js` and `ticket/presenter/counts.js`; with their tests.

**Interfaces:**
- Consumes: `treeRows`, `showDetail`, `keyboardAsked`, `pressedOutside`.
- Produces: route `ticket.tree`; shared `bakers.unfolded: string[]`; `openTicket(id)` in `ticket/tabs.js` (replaces `selectTicket`: `bakers.selected`, then `showDetail("ticket")`).

- [ ] **Step 1: failing tests:** a click on a row opens it, on the arrow only folds; the fold survives a new mount; Down onto a ticket opens it; Right, Left, `/`, Esc, N, R; the menu's State, Label, Type, Mine; My runs with its number; `<n> tickets`; the detail stays when its ticket is filtered out; *Recently closed* with *Show 50 more*; a failed load shows Retry above rows that stay, `bakers.unfolded` untouched (Review Focus 5); below 120 px one button that runs `layout.resize {id:"sidebar",px:280}`; the handle takes the keyboard after `showDetail` when asked `by: "tree"`, not after Show agent; with two workspaces a project's row names its own, with one it does not; at start tabs `Tickets` and `Projects` with only the mod's pane close, one with a terminal stays, the last tab of a space gets a terminal tab first.
- [ ] **Step 2:** fail. **Step 3:** implement; closed pages move over from `list.js`. **Step 4:** `bun run check`. **Step 5:** commit `feat(ticket): the tree in place of Spaces`.

### Task 6: The project's overview

**Files:** Modify `project/view/context.js`, `project/state.js`, `project/register.js`, `ticket/register.js` (no `project-tickets`), `thread/register.js` (no `project-threads`). Test: `tests/project/context.test.ts`.

**Interfaces:** Produces: shared `bakers.overviewFolded: boolean`; `openProject(uuid)` ends in `showDetail("project")`.

- [ ] **Step 1: failing tests:** description, repository, environments, runners and machines show as before; Threads, Open tickets and Show tickets do not; the fold control leaves the header (48 px, `layout.resize`) and brings back weight 1; it reads only while `front()` is `project`; its handle takes the keyboard when asked `by: "detail"` (the ticket's middle does the same, Task 8).
- [ ] **Steps 2 to 5:** fail, implement, `bun run check`, commit `feat(project): the overview above the main thread`.

### Task 7: Main thread, Threads and Runs

**Files:** Create `thread/main.js`, `thread/view/main.js`, `thread/view/threads.js`, `ticket/view/project-runs.js`, `ticket/view/run-bar.js`, tests `tests/thread/main.test.ts`, `tests/ticket/project-runs.test.ts`. Modify `thread/register.js`, `thread/store.js` (serves while `front()` is `project`), `thread/operations/thread.js`, `ticket/register.js`.

**Interfaces:**
- Produces: `mainThread(project): Thread | null`; `startConversation(project)`; area `thread.main` (stack `thread-stack`, fixed `["thread-main"]`); side tabs `threads` (order 0) and `runs` (order 1), `of: "project"`; `openRun(id)` opens `openTerminal("ticket.run-bar", { ticket: id }, address)`.

- [ ] **Step 1: failing tests**

```ts
test("the main thread is the user's oldest that has not ended"); // others' and ended ones skipped, new and waiting count
test("when it ends, the next one follows"); // Review Focus 2
test("one without a terminal here says why; a new one offers Start");
test("one runner: Start conversation creates and starts at once"); // { title: "Main thread", labels: [], worktree: false }
test("several runners are asked about in a menu, offline ones say so");
test("a second click while it is created sends nothing");
test("created but not started: the thread stays and offers Start");
test("without a runner it is off with whyNoNew's words");
test("below Start conversation stands that a thread without its own worktree only reads on the host");
test("Threads marks the main thread; its click focuses the middle, another one's opens the overlay");
test("Runs lists only this project's active runs, says why a terminal is not here, and Ticket opens the ticket");
```

- [ ] **Steps 2 to 5:** fail, implement, `bun run check`, commit `feat(thread): the project's main thread in the middle`.

### Task 8: The ticket's sidebar

**Files:** Create `ticket/view/runs.js`, `ticket/view/properties.js`, `ticket/view/comments.js`, `ticket/view/comment.js`, `ticket/view/testing-tab.js` and tests beside `tests/ticket/view/panel.test.ts`. Modify `ticket/view/context.js` (canvas only), `ticket/view/document.js`, `ticket/view/run.js` (Large in place of Hide), `ticket/placement.js`, `ticket/repository.js`, `ticket/model.js`, `tests/contract/api.contract.test.ts`.

**Interfaces:**
- Produces: side tabs `run`, `properties`, `comments`, `testing` (orders 0 to 3, `of: "ticket"`); `run` has `child: (id) => live ? "run" : "side"`; route `ticket.comment` (dialog, 0.6 x 0.8, props `ticket`, `comment`); `Run` gains `number`, `step`, `ended_at`.

- [ ] **Step 1: contract test** that `bb_run--ticket` accepts and returns `number`, `state_at_start` and `closed_date`; `bun run test:contract`. If the server refuses one, leave it out, show what is there and name it in the handoff; the run's end then comes from the activity's `run_ended`.
- [ ] **Step 2: failing tests:** the middle holds only text and documents; Testing appears with `ready-to-test` only; Comments has the number in its label and a click opens the full text, read there when it was not loaded; without a live run Run lists earlier runs, newest first, and a click unfolds result, start, end and duration; Large opens the shown tab's terminal (agent or shell) and the run goes on after Close; every group and picker of `tests/ticket/view/inspector.test.ts` works in Properties; `T` goes round the shown tabs; Show agent (G) shows Run and focuses the terminal.
- [ ] **Steps 3 to 5:** implement, `bun run check`, commit `feat(ticket): run, properties, comments and testing in the sidebar`.

### Task 9: Commands, cmd-K, Open as space

**Files:** Modify `ticket/view/commands.js`, `ticket/view/actions.js`, `ticket/tabs.js`, `runner/operations/space.js`, `shell/register.js`. Create `shell/palette.js`. Tests: `tests/ticket/commands.test.ts`, `tests/runner/space.test.ts`, `tests/shell/palette.test.ts`.

- [ ] **Step 1: failing tests:** `tickets` shows the sidebar and gives the tree the keyboard; `panel` shows the detail, or, when it is in front, toggles the panel; cmd-K lists under *Spaces and terminals* every space and its tabs (registry `palette.rows` gains an optional `group`), a choice brings the terminals to the front; *Open as space* does too, also when that space is already the active one; the actions of cmd-K are those of the ticket while `front()` is `ticket`.
- [ ] **Steps 2 to 5:** fail, implement, `bun run check`, commit `feat(shell): own terminals and spaces in cmd-K`.

### Task 10: The real window

**Files:** Modify `tests/e2e/app.e2e.test.ts`, `tests/e2e/herdr.ts`, `tests/e2e/session.ts` (no `bakers.projects`), `tests/e2e/writes.e2e.test.ts`, `tests/e2e/popup-scroll.e2e.test.ts`. Replace `tests/e2e/panel-split.e2e.test.ts` by `tests/e2e/layout.e2e.test.ts`.

- [ ] **Step 1: write** in `layout.e2e.test.ts`, with xdotool and the window moved to 0,0 (it opens elsewhere, so coordinates would miss):
  - type into a shell, open a ticket, type: the shell gets nothing more, with the sidebar shown and hidden (Review Focus 1);
  - `tab.new` with the detail in front: `center` is `main` and the typed text arrives;
  - click on the agent in Herdr's Agents block whose pane had the keyboard last: `center` is `main`;
  - a ticket opens with the panel at half the width (48 to 52 % of the middle and the panel together), a project narrower than the middle; drag, change, come back, restart: each width is kept;
  - main thread (a terminal labelled `bakers.thread=<uuid>`) shows in `thread-terminal`; after its end the reason shows;
  - the run in block and overlay takes keys in both; Close leaves it live;
  - install the merge base's version, hide the sidebar, drag the panel, install this one: the tree is visible; install again: no file changes;
  - at 1440 px and 1100 px nothing in the tree's head or the sidebar's tabs is cut off (`cutOff`).
- [ ] **Step 2:** `bun run test:e2e`; fix what it finds, each with a unit test where one can show it. **Step 3:** commit `test(e2e): the tree layout in the real window`.

### Task 11: Documents and shots

**Files:** `README.md` (Status, Projects, Keys, Terminal deviations with the ids `tests/ticket/placement.test.ts` wants, the known limit), `docs/architecture.md` (layout, front, areas, new registry types, routes, shared keys, rules), `docs/screenshots.md`, `tests/shots/scenes.ts`, `tests/contract/threads.php` or a sibling for a second project state.

- [ ] **Step 1:** scenes `project-thread`, `project-empty`, `ticket-run`, `ticket-idle`, `tree-filtered` with `only: { ticket: "HERDRAPP-68", side: "after" }`; the scenes `tickets`, `ticket`, `projects`, `project` get `side: "before"`. Live terminals come from `hc run` with the labels `bakers.thread` and `bakers.ticket`; `SceneWindow` gains `terminal(labels)`.
- [ ] **Step 2:** `bun run check`, `bun run test:contract`, `bun run herdr-check`, `bun run test:e2e`.
- [ ] **Step 3:** commit `docs: the tree layout`, then `npm run shots`, open every picture, correct, commit, repeat (`WORKFLOW.md`).

## Criteria and tasks

| AC | Task | AC | Task | AC | Task |
|---|---|---|---|---|---|
| 1 | 3, 5 | 9 | 7 | 17 | 1, 10 |
| 2, 3, 4, 5 | 4, 5 | 10 | 7 | 18 | 5, 6, 9 |
| 6 | 5 | 11 | 7 (none) | 19 | 1, 3, 9, 10 |
| 7 | 6, 7 | 12, 13, 15, 16 | 8 | 20 | 3, 10 |
| 8 | 7 | 14 | 8, 10 | 21, 22 | 11 |

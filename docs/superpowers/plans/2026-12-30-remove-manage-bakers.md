# Remove Manage bakers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The overlay *Manage bakers* is gone; runners are stopped and configured in the open project's runner list.

**Architecture:** A `manage.related` contribution may name a `route`; the project panel makes that view once and `related()` draws it in place of rows. `runner/view/project.js` is the first such view. Then every link moves to the runner's project, and only then the overlay is deleted, so each commit works.

**Tech Stack:** Plain ES-module JavaScript with JSDoc types, gpui-kit, Bun 1.4.4 tests, Biome, Knip.

**Spec:** `docs/superpowers/specs/2026-12-30-remove-manage-bakers-design.md`

## Global Constraints

- `core/`, `form/`, `list/`, `ui/` name no module, not even in comments. `project/` does not import `runner/`. `define(` only in `register.js`. Only `view/` and `register.js` import from `ui/`. Say "runner", never "conductor".
- Existing texts stay exact; they come from `runnerStatus`, `stopText`, `AUTOSTART_HINT` and `whyLocked`. No new text except lower-case `online` / `offline`.
- `machine/model.js`, `machine/state.js`, `machine/store.js` and the reads in `runner/store.js` do not change.
- No new dependency, default key, layout child, CI or `mod.json` change.
- An `InputState` is never made while drawing.
- Every task ends with `bun run check` green and one commit.

## Review Focus

- The stop question is open and another project is selected: the question is gone, nothing was stopped (Task 1).
- The stop question stood open for 20 minutes and runs began meanwhile: *Stop runner* reads and asks again (Task 1).
- Two runners in one project: question, note and failure show only at their own runner (Task 1).
- A refresh fails while a runner is unfolded: the failure shows above, the runner stays usable (Task 1).
- The ticket's runner belongs to a project the user cannot read: plain text, no dead link (Task 2).

---

### Task 1: Operate runners in the open project

**Files:**
- Create: `mods/bakers/runner/view/project.js`
- Modify: `mods/bakers/ui/components/related.js`, `mods/bakers/project/view/context.js` (`init`, `render`), `mods/bakers/runner/register.js`
- Test: create `tests/runner/project.test.ts`; modify `tests/ui/related.test.ts`, `tests/project/context.test.ts`, `tests/main.test.ts`, `tests/runner/detail.test.ts`

**Interfaces:**
- Produces: route `runner.project`, default export `ProjectRunners` with `show(project: string)` and `render()`. Without a project it draws an empty element.
- Produces: `related(of, id, views = {})`, `views: Record<string, { show(id: string): void, render(cx?: any): any }>` by contribution id. For a contribution with a view it always calls `show(id)`, also without rows, so the view learns of every project change; with at least one row it draws `render()` instead of the rows. Head, failure, `Loading…` and `None` stay as they are.
- Element ids: `runner-<uuid>` (block), `runner-<uuid>-name` (folds), `runner-<uuid>-start`, `runner-<uuid>-stop`, `runner-<uuid>-ask`, `runner-<uuid>-ask-yes`, `runner-<uuid>-ask-no`; fields `field-<uuid>-autostart` and `field-<uuid>-assignment`, choices with `-on`, `-off`, `-machine`, `-allow`, `-forbid` appended.

- [ ] **Step 1: Write the failing tests.** `related.test.ts`: with a view its `render` replaces the rows; without rows `None` shows, `show` was called and `render` was not. `context.test.ts`: AC6 expects each runner's name, state and button in `related-project-runners`; AC8 becomes "a click on a runner's name opens no overlay and unfolds its settings". `project.test.ts` takes the cases of `tests/runner/detail.test.ts` over to `world()` and project `p1` with the new ids, and adds:

```ts
test("settings are folded until the name is clicked", …
  expect(find(root(), "field-c1-autostart")).toBeUndefined();
  click(find(root(), "runner-c1-name"));
  expect(find(root(), "field-c1-autostart")).toBeDefined();
  expect(find(root(), "field-c2-autostart")).toBeUndefined();
test("Stop asks at its own runner; Keep running changes nothing", …
  expect(find(root(), "runner-c2-ask")).toBeDefined();
  expect(find(root(), "runner-c1-ask")).toBeUndefined();
  click(find(root(), "runner-c2-ask-no"));
  expect(store.getRunners().job("c2")).toBeNull();
test("another project ends the question", …   // view.show("p2"); view.show("p1")
  expect(find(root(), "runner-c2-ask")).toBeUndefined();
  expect(store.getRunners().job("c2")).toBeNull();
test("a runner that went offline is not asked about", …
test("an answer older than 60 s is read again before anything stops", …   // setSystemTime(+61 s), runs now SHOP-41
  click(find(root(), "runner-c2-ask-yes"));
  expect(store.getRunners().job("c2")).toBeNull();
  await flush();
  expect(texts(find(root(), "runner-c2-ask"))[0]).toStartWith("1 run is active: SHOP-41.");
  click(find(root(), "runner-c2-ask-yes"));
  expect(store.getRunners().job("c2")).toMatchObject({ kind: "stop" });
test("a refusal shows the server's words and the old value", …
  expect(texts(find(root(), "field-c1-autostart"))).toContain("Only the owner may change it.");
  expect(find(root(), "field-c1-autostart-off").calls.selected).toEqual([true]);
test("another's runner: button off with the reason, fields as text", …
  expect(texts(find(root(), "runner-c3"))).toContain("Only pg can start it");
  expect(texts(find(root(), "field-c3-autostart"))).toContain("Only pg can change it"); // unfolded
```

  `context.test.ts` also: after a failed `runners.load()` the section holds the failure, `Retry` and the still unfolded runner.
- [ ] **Step 2: Run** `bun test tests/runner tests/ui tests/project tests/main.test.ts`. Expected: the new and changed tests FAIL.
- [ ] **Step 3: Implement `ProjectRunners`.** State: `project`, `open: Set<string>`, `ask: { uuid, runs, error, at } | null` (`at`: when the runs were read or failed to; after 60 s *Stop runner* calls `askStop` again instead of `enqueue`), one `Fields({ after: requestLoad })` made in the constructor. Field names are `<uuid>-autostart` and `<uuid>-assignment`; both carry the visible label, options, `locked` and `save` of `runner/view/detail.js`. `show` with another project clears `open` and `ask` and calls `fields.reset()`. Status, question and `askStop` follow `runner/view/detail.js`; folder, machine, project and owner are not drawn.
- [ ] **Step 4: Wire it.** `related.js` as in Interfaces. `ProjectPanel.init` makes one view per contribution that has a `route` with `viewOf`, and `render` passes them. `runner/register.js`: define the route, set `route: "runner.project"` on `project-runners`, drop its `list`. Delete the project-list test in `tests/runner/detail.test.ts`; the file goes in Task 3.
- [ ] **Step 5: Run** `bun run check`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(runner): stop and configure runners in the open project`

### Task 2: Lead to the runner's project

**Files:**
- Create: `mods/bakers/runner/presenter/project.js`
- Modify: `mods/bakers/runner/store.js` (`finish`), `mods/bakers/project/register.js`, `mods/bakers/ticket/presenter/runner.js`, `mods/bakers/ticket/view/inspector.js`
- Test: `tests/runner/jobs.test.ts`, `tests/ticket/view/runner-line.test.ts`, `tests/project/state.test.ts`

**Interfaces:**
- Produces: `openableProject(runner: Runner | null): string | null` in `runner/presenter/project.js`: the uuid of the runner's project when `projectOf` (`project/state.js`) knows it, else null. It takes the runner, not a uuid, so `store.js` can import it without a cycle.
- Produces: command `project`, `run(uuid)` → `openProject(uuid)`, nothing without a uuid, no `label` (so it is not in cmd-K). Toast action: `{ name: "bakers.project:<uuid>" }`.
- `runnerLine(tk)` gains `project: string | null`.

- [ ] **Step 1: Write the failing tests**
  - `jobs.test.ts`: with the projects listed, both toasts carry `action: { name: "bakers.project:p1" }`; without them the toast has no `action` key.
  - `runner-line.test.ts`: `ticket-runner-name` and `runner-open` each set `env.shared["bakers.project"]` to `p1`, select the panel's child `project` and open no overlay; `value-conductor_id` still opens `ticket.field-picker`. With the runner in project `p9`, which is not listed: `ticket-runner-name` has no `on_click`, `runner-open` is undefined.
  - `state.test.ts`: `get("command", "project").run("p1")` selects `p1` and shows the panel; `run("")` changes nothing; its `label` is undefined.
- [ ] **Step 2: Run** `bun test tests/runner tests/ticket tests/project`. Expected: FAIL.
- [ ] **Step 3: Implement.** The inspector opens with `perform(["project.open", uuid])`. For `runner-open` the runner is `getRunners().runner(p.base)`.
- [ ] **Step 4: Run** `bun run check`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ticket): a ticket's runner opens its project`

### Task 3: Remove the overlay

**Files:**
- Delete: `mods/bakers/shell/view/manage.js`, `mods/bakers/shell/view/gear.js`, `mods/bakers/ui/icons/gear.svg`, `mods/bakers/runner/view/detail.js`, `mods/bakers/machine/view/detail.js`, `mods/bakers/machine/presenter/detail.js`, `mods/bakers/machine/commands.js`, `tests/shell/manage.test.ts`, `tests/runner/detail.test.ts`, `tests/machine/detail.test.ts`
- Modify: `shell/register.js`, `shell/view/rail.js` (no `bottom`), `runner/register.js`, `machine/register.js`, `ticket/window.js`, `ticket/register.js`, `ui/theme.js`, `ui/components/related.js`, `ui/form/field.js` (all under `mods/bakers/`), comments that name the overlay
- Test: `tests/main.test.ts`, `tests/shell/rail-and-toast.test.ts`, `tests/ticket/window.test.ts`, `tests/ticket/view/actions.test.ts`, `tests/runner/palette.test.ts`, `tests/ui/related.test.ts`, `tests/project/context.test.ts`, `tests/__snapshots__/golden.test.ts.snap`, `tests/e2e/app.e2e.test.ts`, `tests/e2e/writes.e2e.test.ts`

**Interfaces:**
- Removes: routes `shell.manage`, `shell.gear`, `runner.detail`, `machine.detail`; type `manage.section`; `manage.related` id `machine-runners` and the property `list`; action `manage.open`; command `manage`; window task `ticket.waiting`; `waitingOffline`, `publishWaiting`. `waitsForRunner` stays.
- Renames: action `manage.refresh` → `runner.refresh`, also in `retry` of `project-runners`.
- `related()`: a row is a link only when its contribution has `open` and the row has no `reason`.
- `Fields` keeps `save`, `reset`, `draw`, `note`, `saving` and the option `after`; `Field` keeps `name, label, value, text, locked, hint, options, save`. Typing (`open`, `input`, `start`, `commit`, `cancel`, `read`, `focus`, `onClick`) goes.

- [ ] **Step 1: Write the failing tests**
  - `main.test.ts`: the route list without the four.
  - `rail-and-toast.test.ts`: `find(root, "rail-manage")` and `find(root, "rail-bottom")` are undefined; the two gear tests go.
  - `palette.test.ts`, `actions.test.ts`: no `cmd-manage`; the Start runner cases stay as they are.
  - `related.test.ts`: a row without `open` has no `on_click`.
  - `context.test.ts`: the row in *Machines not in Herdr* has no `on_click`, its *Add* button works as before.
  - `window.test.ts`: the `waitingOffline` tests go; its assertion on `waitsForRunner` stays as a test of its own.
  - New in `main.test.ts`, "nothing leads to the overlay": no `.js` file under `mods/bakers` matches `/manage bakers|manage\.open|shell\.manage|bakers\.manage/i`.
- [ ] **Step 2: Run** `bun test tests/main.test.ts tests/shell tests/ui tests/runner tests/ticket tests/project`. Expected: FAIL.
- [ ] **Step 3: Delete and trim** as listed. Regenerate the golden snapshot with `bun test tests/golden.test.ts -u` and read its diff: only the gear and `rail-bottom` may go.
- [ ] **Step 4: Replace the e2e test.** In `app.e2e.test.ts`, after the Projects test: "a runner's toast link opens its project in the panel" takes the uuid in `readShared(HOME)["bakers.project"]`, runs `bakers.project:<uuid>`, waits until `readShared(HOME)["bakers.panelShown"]?.child` is `project`, and expects no `bakers` among the overlays and no status errors. In `writes.e2e.test.ts` the machine tests and imports go; the runner's and thread's stay.
- [ ] **Step 5: Run** `bun run check`. Expected: PASS, Knip included.
- [ ] **Step 6: Commit** `feat(shell): remove Manage bakers`. No `!` and no `BREAKING CHANGE:` footer: either can force a major release, which is cw's decision.

### Task 4: Documentation

**Files:** Modify `README.md`, `docs/architecture.md`

- [ ] **Step 1: README.** *Projects*: "a runner opens in Manage bakers" goes. The section *Manage bakers* becomes **Runners**: start, stop, autostart and assignment in the open project, start also at the ticket and in cmd-K, whose runners and why a button is off, a ticket's runner leads to its project, a runner whose project you cannot open is managed on the web or with the CLI. The `machine_id` paragraph moves to *Machines*, which adds that a machine's fields are changed on the web.
- [ ] **Step 2: architecture.md.** Module tree, registry table (`route` on `manage.related`; no `manage.section`, no `bottom`), route table, window tasks, commands, *Writes* (only a runner's assignment uses `dropsh update`), *Where state lives*.
- [ ] **Step 3: Check.** `grep -rniE 'manage bakers|manage\.(open|section|refresh)|shell\.(manage|gear)|waitingOffline|manageList' README.md docs/*.md mods tests` finds only the guard test of Task 3. Then `bun run check`. Expected: PASS.
- [ ] **Step 4: Commit** `docs: runners in the open project, no Manage bakers`
- [ ] **Step 5: Push** and read the PR's CI. Expected: `test`, `herdr-check`, `contract`, `e2e` and `pr-title` green.

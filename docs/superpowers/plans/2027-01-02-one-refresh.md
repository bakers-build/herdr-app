# One Refresh at the Foot of the Left Column: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One global refresh at the foot of the left column, by click, cmd-shift-R and `R` in a project, and a question for what changed when the developer comes back to the window.

**Architecture:** All causes run the existing `refreshAll` (`ticket/view/commands.js`), which asks `core/stale.js` for a full read. The ticket module draws the new layout block `bakers-refresh` beside Herdr's footer. Two looks join the shell's window tasks: one hides the block in the rail, one calls `written()` on the return to the window.

**Tech Stack:** Plain ES-module JavaScript with JSDoc types, Herdr's mod API, Bun tests. No new dependency.

**Spec:** `docs/superpowers/specs/2027-01-02-one-refresh-design.md`; criteria AC1 to AC12 in the ticket's `acceptance` comment.

## Global Constraints

- Paths are under `mods/bakers/` unless they start with `tests/`, `scripts/`, `docs/` or `README.md`.
- Route `ticket.refresh`, block `bakers-refresh`, row `footer-row`, command `bakers.refresh`, key `cmd-shift-r`. Layout ids are stored in files: never rename them.
- Block width 76 px; hidden while `treeNarrow()`; 10 000 ms between two questions on a return.
- Views, presenters and `register.js` hold no markup; `project/` imports neither `ticket/` nor `runner/`; `core/` and `shell/` name no module (`tests/architecture.test.ts`).
- Colours, type, spacing by name from `ui/theme.js` (`tests/ui/fixed-values.test.ts`).
- Snapshots change only for `ticket.status` → `ticket.refresh`, the empty `shell.status` and the keys of *Refresh*; read every changed line.
- Each task ends with `bun run check` green and one commit. Where the VM has no `bun`, run it in the image `herdr-shots` (WORKFLOW.md, `bb-phase-validate`); there the package test and two ssh tests fail for lack of `zip` and `ssh`, nothing else may.

## Review Focus

- A click while the start's first load still runs: no second read (Task 1).
- A full read that fails or expires after 30 s: the icon stops and `offline` shows, without another signal (Tasks 1, 2).
- The developer's own binding on cmd-shift-R: it stays, and tooltip and cmd-K name no key (Tasks 2, 3).
- The sidebar made a rail and wide again, also over a restart: Herdr's two buttons whole, then our block back (Task 3).
- Quick switching between windows, and a start with the window in the background: at most one question in 10 s, none at the first look (Task 4).

---

### Task 1: One function for every refresh

AC3, AC4, AC7.

**Files:**
- Modify: `core/stale.js`, `ticket/view/commands.js`, `ticket/register.js`, `project/register.js`, `runner/register.js`, `runner/store.js`
- Test: `tests/core/stale.test.ts`, `tests/ticket/commands.test.ts`, `tests/project/context.test.ts`

**Interfaces:**
- Produces: action `refresh.all` (`refreshAll(): void`); `reading(): boolean` in `ticket/view/commands.js`, which is `getStore().loading || refreshing()`; `reads` in `runner/store.js` (`Reads`, types `["runners"]`, `onScreen: () => true`, `read({ full })` calls `requestLoad()` only when `full`, the rest empty, as `project/detail.js` has it). The registry type `project.refresh` is gone.

- [ ] **Step 1: Write the failing tests**
  - `stale.test.ts`, "the end of a full read is told": after `invalidate()` and `serve`, take `version()` once every module's read has landed but for the last; land it; `expect(refreshing()).toBe(false)` and `expect(version()).toBe(before + 1)`. The same when it ends by the 30 s deadline. A round of changes adds none.
  - `commands.test.ts`, "a second refresh while one is open reads nothing more": two `refreshAll()`, the window's tasks served, `epoch()` rose by exactly 1; the same with the first load still open (rose by 0).
  - `context.test.ts`, "R in Properties also reads the runners again" stays as it is; new "R in a project reads the tickets too": a request for `/bb_ticket/bb_ticket?` after `key(copy.middle(), "r")`.
- [ ] **Step 2: Run them**: `bun test tests/core/stale.test.ts tests/ticket/commands.test.ts tests/project/context.test.ts`. Expected: the new ones fail, but for the second refresh, which may pass already and then pins what is there.
- [ ] **Step 3: Implement.** `end(own)` in `core/stale.js` calls `signal()` for a full round that was the current one. `refreshAll` is `if (!reading()) requestRefresh()`. `projectKey` performs `["refresh.all"]` on `r`; the private `refresh` and its imports go. Existing project tests that press `r` mount the status block or call `serve`, so that the window's task reads.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: `bun run check`, then commit** `feat(project): R in a project reads everything, as Refresh does`.

### Task 2: What the foot shows

AC1, AC3, AC4, AC5; the keys in cmd-K of AC6.

**Files:**
- Create: `ticket/presenter/refresh.js`, `ticket/components/refresh.js`, `ticket/view/refresh.js`, `ui/icons/refresh.svg` (two arrows in a circle, drawn as the other icons: 24 px box, `currentColor`, stroke 2)
- Delete: `ticket/presenter/counts.js`, `ticket/view/status.js`
- Modify: `ui/theme.js` (`icons.refresh`), `core/herdr.js`, `ticket/view/actions.js`, `ticket/register.js`
- Test: `tests/ticket/presenter.test.ts`, new `tests/ticket/view/refresh.test.ts`, `tests/shell/status.test.ts`, `tests/main.test.ts`, `tests/golden-views.test.ts`

**Interfaces:**
- Consumes: `refreshAll`, `reading` (Task 1).
- Produces: `refreshLine({ updated, failure, reading, keys, now }) → { text: string | null, tooltip: string, reading: boolean }`, `failure` from `classify`; `refreshButton({ text, tooltip, reading, onClick })`, element id `bakers-refresh`; `keysOf(command: string): string | null` in `core/herdr.js`, the label of the key bound to `bakers.<command>` (takes over `keyLabel` and the lookup in `ticket/view/actions.js`); route `ticket.refresh`.

- [ ] **Step 1: Write the failing tests**
  - Presenter, in place of "counts: the status", with `keys: "cmd-shift-R"`:

```ts
expect(line({ updated: min(1) })).toEqual({ text: "1m ago", tooltip: "updated 1m ago (cmd-shift-R)", reading: false });
expect(line({ updated: min(1), reading: true })).toEqual({ text: null, tooltip: "Refreshing… (cmd-shift-R)", reading: true });
expect(line({ updated: min(1), failure: offline })).toMatchObject({ text: "offline", tooltip: `${offline.message} (cmd-shift-R)` });
expect(line({ updated: min(1), failure: failed })).toMatchObject({ text: "1m ago", tooltip: "HTTP 500, updated 1m ago (cmd-shift-R)" });
expect(line({ updated: null, failure: failed })).toMatchObject({ text: null, tooltip: "HTTP 500 (cmd-shift-R)" });
expect(line({ updated: null })).toMatchObject({ text: null, tooltip: "Refresh (cmd-shift-R)" });
expect(line({ updated: min(1), keys: null }).tooltip).toBe("updated 1m ago");
```

  - `refresh.test.ts`, over the mounted route beside a mounted `shell.status`: "a click reads everything, a second one meanwhile nothing" (requests for `/bb_ticket/bb_ticket?` counted; the `svg` has `spin` while the read is open and none after it); "offline a click tries again" (CLI missing → `offline`; then `backend()`, click → `1m ago`); "the age moves on without a signal" (`setSystemTime` + 5 min, `fireTimers(300)`, one redraw, `6m ago`).
  - `status.test.ts`: its first two tests become one, "the status block draws nothing and still runs the tasks": `texts(root)` is `[]` and `bakers.myRuns` is shared as before.
  - `commands`/`actions` golden: with `env.keys` holding `cmd-shift-r → bakers.refresh`, the row *Refresh* shows `cmd-shift-R`.
- [ ] **Step 2: Run them**: `bun test tests/ticket tests/shell tests/main.test.ts tests/golden-views.test.ts`. Expected: FAIL, no module `presenter/refresh.js`.
- [ ] **Step 3: Implement.** The view's `init` calls `follow(cx)` and `poll(cx, look)`, where `look` gives the line to draw. The button fills its block, right-aligned, `type.meta`, `muted`, hover as the tree's rows, the footer's top border, icon 13 px, `spin(900)` while reading. The click calls `refreshAll`. No `define("status.item", …)` is left; the type stays (`tests/shell/status.test.ts` covers it).
- [ ] **Step 4: Run the same command**, with `--update-snapshots` once for the three places the constraints name. Expected: PASS.
- [ ] **Step 5: `bun run check`, then commit** `feat(ui): the refresh says how old the data is`.

### Task 3: Its place, its key and the rail

AC1, AC2, AC6, AC9.

**Files:**
- Modify: `scripts/layout.js` (and its head comment), `shell/register.js`; create `shell/foot.js`
- Test: `tests/install.test.ts`, new `tests/shell/foot.test.ts`

**Interfaces:**
- Consumes: route `ticket.refresh` (Task 2).
- Produces: `placeFoot(l)` in `scripts/layout.js`; `syncFoot(): void` in `shell/foot.js`, run by the window task `shell.front`.

- [ ] **Step 1: Write the failing tests**
  - `install.test.ts`, for both fixture layouts: `footer-row` stands where `sidebar-footer` stood and has its size (`32` and `69` px) and `resizable: false`; its children are `["sidebar-footer", "bakers-refresh"]`; Herdr's node keeps its `content` and has `{ weight: 1 }`; ours has `{ px: 76 }` and `{ mod: "bakers", props: { view: "ticket.refresh" } }`. `bakersLayout(bakersLayout(main))` equals once. A layout without `sidebar-footer` gets neither node and no error. An installed layout of the version before (today's `bakersLayout` output, kept as a fixture) gains the row, and `forgotten` of it is `[]`.
  - Keys: `BAKERS_KEYS["cmd-shift-r"]` is `bakers.refresh`; with `"cmd-shift-r": "pane.zoom"` the binding stays and `conflicts` is `["cmd-shift-r is pane.zoom, not bakers.refresh"]`.
  - `foot.test.ts`: sidebar 44 px → one `layout.hide { id: "bakers-refresh" }`, none while it is hidden; 280 px → one `layout.show`; no such block in the layout → nothing.
- [ ] **Step 2: Run them**: `bun test tests/install.test.ts tests/shell/foot.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `syncFoot` compares `treeNarrow()` with the node's `hidden` and repeats nothing while `layout()` still tells the old state, as `syncHead` does (`LAG_MS`).
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: `bun run check`, then commit** `feat(layout): the refresh stands beside Herdr's footer, with cmd-shift-R`.

### Task 4: Back to the window

AC8.

**Files:**
- Create: `core/back.js`; Modify: `shell/register.js`
- Test: new `tests/core/back.test.ts`

**Interfaces:**
- Produces: `lookBack(now?: number): void` and `_resetForTests()` in `core/back.js`; window task `shell.back`, `every: 250`.

- [ ] **Step 1: Write the failing tests**, `env.window = { active }`, counting reads of a registered `reads` probe after `serve`:
  - first look active → none; active → active → none; inactive → active → one, `full: false`.
  - inactive → active again after 9 999 ms → none, and none later while it stays active; after 10 000 ms → one.
  - first look inactive, then active → one. `env.window = null` between two looks at an active window → none.
- [ ] **Step 2: Run** `bun test tests/core/back.test.ts`. Expected: FAIL, no module.
- [ ] **Step 3: Implement** with `window()?.active` from `herdr` and `written()`.
- [ ] **Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5: `bun run check`, then commit** `feat: coming back to the window asks what changed`.

### Task 5: Documentation

AC10.

**Files:** `README.md` (the paragraph on *Refresh*; *Keys*: a row cmd-shift-R, and `R` in the row Project), `docs/architecture.md` (file tree; registry tables: `project.refresh` out, `reads` with `runner`, `status.item` "none today", `window.task` with `shell.back`, actions; *The routes*; *Who loads, and when*: the refresh row, a row for the return to the window, the paragraph on changes made on the web; the offline row of the failures), `docs/herdr-reference.md` (the footer's owner and its 160 px limit, `window()?.active` as tried, cmd-shift-R free in 0.1.21).

- [ ] **Step 1: Write them**; `git grep -n "project.refresh\|ticket.status\|bakers offline"` in `README.md`, `docs/*.md` and `mods` names nothing that is gone.
- [ ] **Step 2: `bun run check`, then commit** `docs: the refresh, its key and the return to the window`.

### Task 6: The real window, the pictures and CI

AC2, AC3, AC6, AC8, AC9, AC11, AC12.

**Files:** `tests/e2e/signal.e2e.test.ts`, `tests/e2e/layout.e2e.test.ts`, `tests/shots/scenes.ts`; `tests/shots/Dockerfile` only if needed (Step 1).

- [ ] **Step 1: Build the image.** When `@bakers-build/bakers@next` can not be installed, change that line to `@latest`, as CI's job `e2e` has it, in a commit of its own, `build(shots): the released bakers CLI`.
- [ ] **Step 2: Write the window tests.** In `signal.e2e`, each with `comesWith(id, title, cause)`:
  - "a ticket created elsewhere shows after a click on the refresh"
  - "… after cmd-shift-R in a terminal" (`super+shift+r` with a new tab in front; before it, ctrl+r leaves `bash` in its history search)
  - "… after the window was left and entered" (`xdotool windowfocus` to the root window, 1 s, and back)

  In `layout.e2e`: "Herdr's footer opens its machines and its settings beside the refresh, and in the rail" (clicks, `status().overlays` is `["sheet-side"]` and `["frame-settings"]`, at 280 px and 44 px; the block is hidden in the rail and back at 280 px). The two tests "an update from the layout …" also expect `footer-row`.
- [ ] **Step 3: Run them**: `bun run test:e2e signal`; `bun run test:e2e layout -t "footer"`; `bun run test:e2e layout -t "an update from"`; `bun run test:e2e layout -t "tree's head"`. They share one server and screen: one after the other. Expected: PASS.
- [ ] **Step 4: Pictures.** Every scene shows the foot; add the scene `sidebar-rail` (sidebar 44 px). Commit, `npm run shots`, open every picture, light and dark, `npm run shots:serve`, `ports_up` with `shots`. Named in the handoff as not shown: the turning icon, `offline`, the tooltip.
- [ ] **Step 5: Push**; the CI jobs `test` and `e2e` are green on the commit handed over.

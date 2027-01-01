# Thread Groups Implementation Plan (HERDRAPP-79)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The tab Threads shows active and resolved threads in two groups, and the user resolves, reopens and deletes their own from a `...` menu.

**Architecture:** What an ended thread means is one pure function on the thread and its newest run. The generic list `ui/components/related.js` learns groups and a keyboard cursor; the
thread module gives it rows as data. Writes stay in `thread/commands.js`; start and reopen share one "under way" helper.

**Tech Stack:** The mod's plain JavaScript with JSDoc types (gpui-kit, gpui-base), `bun test`, the seeded bakers server, window tests and shots in Docker.

**Spec:** [2027-01-01-thread-groups-design.md](../specs/2027-01-01-thread-groups-design.md)

## Global Constraints

- All texts are the spec's, word for word (`…` in `reopening…`, `...` in menu items).
- `core/ form/ list/ ui/ shell/` name no domain module; only `view/` and `register.js` import `ui/`; reads in `repository.js`, tools in `commands.js` (`tests/architecture.test.ts`).
- Views use token names only (`tests/ui/fixed-values.test.ts`). No new dependency. No change to bakers or Herdr. Never rename a shared key, route or layout id.
- Existing tests keep their assertions unless a criterion changes what they check; name each changed one in the commit.
- Each task ends with `bun run check` green and a commit. No Bun on the machine: use the image `herdr-shots` (`WORKFLOW.md`, *bb-phase-validate*).
- First bring the branch up to date with `next`: HERDRAPP-76 and 78 may touch the same files.

## Review Focus

1. Reopened, failed, reopened, failed again between two reads: the row leaves `reopening…` and shows the **second** reason (Tasks 1 and 3).
2. The runners or threads are not read yet, or the read fails: the remembered conversation is not forgotten (Task 2).
3. The row under the keyboard cursor is deleted or its group closes: the next key works and never acts on another thread (Task 5).
4. The server hides `closed` from this reader (`null`): items stay on, bakers decides (Tasks 1 and 4).
5. A read under way when a thread is deleted does not bring its row back (Task 4).

---

### Task 1: What a thread says about its end

**Files:** Modify `mods/bakers/thread/model.js`, `repository.js`, `rules.js`, `store.js`, `commands.js`; `tests/fixtures/shop.ts` (threads take `owner`, runs take `closed`, `folder`, `kept`). Test `tests/thread/{repository,rules,store,commands}.test.ts`, `tests/contract/api.contract.test.ts`.

**Interfaces:** Produces

```js
/** ThreadRun gains uuid: string, closed: boolean | null (null: the server does not say).
 *  Thread.owner: the runner's owner; without a runner the thread's own.
 *  Thread.kept: { path, reason } | null | "unknown": the kept worktree, of the newest run with a worktree_path;
 *  "unknown": the server does not send worktree_kept. */
outcomeOf(thread): "resolved" | "failed" | "stopped" | null     // model.js; null: not ended
whyStopped(thread): string | null                                // model.js; the spec's two texts
resume(thread): Promise<void>; remove(thread): Promise<void>     // commands.js: bakers_thread_resume, bakers_thread_delete
```

- [ ] **Step 1: Failing tests.**
  - `repository`: the run carries `uuid` and `closed`, `null` when the server leaves it out; a thread without a runner has its own owner (include `owner_user_id`, run fields `closed`, `worktree_path`, `worktree_kept`); `kept` comes from the newest run with a path, also when a later run has none.
  - `rules`, `outcomeOf` by row of the spec's table: `failed` → failed; `expired` → stopped; runner null with no run, and with `closed: false` → stopped; runner null with `closed: true` → resolved; `cancelled`, `done` → resolved.
  - `store`: `"a second failure after a reopen shows its own reason"`: run r1 failed "No agent x", then run r2 failed "Update the runner" → `reasonFor("t")` is the second. Reasons are kept by run uuid.
  - `commands`: both tools get `{ thread }`; `resume` answered with `{ state: "ended" }` rejects with `bakers closed it again, since one of its labels was renamed or deleted`; an `unknown tool` error rejects with the spec's sentence for an old CLI, still `unknownTool`.
  - `whyNotOpen` of an ended thread: `Resolved`, `Failed: No agent x`, `Failed`, `Stopped: Its runner was deleted`.
- [ ] **Step 2:** `bun test tests/thread` fails on these. **Step 3:** Implement. **Step 4:** It passes.
- [ ] **Step 5:** Contract test: the seeded thread's run has a `uuid` and a boolean `closed`, and `kept` is not `"unknown"`. Commit `feat(thread): tell a failed or stopped thread from a resolved one`.

### Task 2: The conversation stays

**Files:** Modify `mods/bakers/thread/main.js`, `register.js`. Test `tests/thread/main.test.ts`.

**Interfaces:** Produces `rememberMain(): void` (main.js). `mainThread(project)` keeps its signature; it returns the remembered thread while that is the user's and has not ended, else the oldest as today. Shared key `bakers.conversations`: `{ [project]: thread uuid }`.

- [ ] **Step 1: Failing tests.** `"an older thread that is reopened does not replace the conversation"`: `new` (day 5, running) is main, then `old` (day 1) goes from ended to waiting → main is still `new`, `inStack()` unchanged.
  `"when it ends, the oldest that goes on follows"`. `"without a conversation a reopened thread becomes it"`. `"a failed read or unknown runners do not forget it"`: the shared value stays. `"each project has its own"`.
- [ ] **Step 2–4:** Fail; implement; pass. `rememberMain` runs in the window task `thread.opened`, after `openStale`, writes only a thread found and only when it differs, and never while drawing.
- [ ] **Step 5:** Commit `feat(thread): the conversation stays until it ends`.

### Task 3: Reopen, and the reads after it

**Files:** Create `mods/bakers/thread/operations/moves.js`. Modify `operations/thread.js`, `watch.js`, `store.js`, `register.js`. Test `tests/thread/{open,watch,store}.test.ts`, create `tests/thread/reopen.test.ts`.

**Interfaces:** Consumes Task 1. Produces

```js
moves(send, from)   // moves.js → { begin(uuid, project?): Promise<void>, underWay(uuid): boolean, refusal(uuid): string | null, reset() }
isReopening(uuid): boolean; whyNotReopened(uuid): string | null; reopenThread(uuid): Promise<void>   // operations/thread.js
lookAfter(uuid, kind: "reopened" | "resolved", now = Date.now()): void                              // watch.js
reveal(uuid): void; isRevealed(uuid): boolean; hideRevealed(): void                                  // store.js
```

`underWay` ends when the thread's state is not `from`, its newest run's uuid is not the one at `begin`, the call was refused, or 60 s after the server took it. The exported names of Start stay and use `moves(start, "new")`.

- [ ] **Step 1: Failing tests.**
  - `reopen`: two presses send one `bakers_thread_resume`; refused → `whyNotReopened` is bakers' sentence and the thread is unchanged; ended again with another run → no longer under way; resolve and reopen a second time sends again; the thread is revealed at the press.
  - `watch`, with a fixed `now`: reopened and still waiting → asked for at 3, 10, 30, 60 s, then never; running with a live terminal, or ended → no more; resolved or terminal ended with `run.closed === false` → at 3 and 10 s; closed → none.
  - `store`: a held thread that goes from waiting or from running to failed or stopped is revealed; one that is so in the first read, or that is resolved, is not. Whose it is, `threadGroups` asks (Task 5).
- [ ] **Step 2–4:** Fail; implement; pass. The action `thread.reopen` has `lasts: true`, since the menu closes at the choice; a test performs it with a closing copy (`closingCopy` in `tests/harness.ts`) and sees the call end.
- [ ] **Step 5:** Commit `feat(thread): reopen a resolved thread`.

### Task 4: Menu and dialogs

**Files:** Create `mods/bakers/thread/presenter/menu.js`, `form/delete.js`, `tests/thread/menu.test.ts`, `tests/thread/delete.test.ts`. Rename `form/end.js` → `form/resolve.js`, `tests/thread/end.test.ts` → `resolve.test.ts`. Modify `register.js`, `presenter/palette.js`, `form/create.js` (`bakers stops such a thread`), `tests/ui/boards.test.ts` (drop `dialog-thread-end`: its words changed).

**Interfaces:** Consumes Tasks 1 and 3. Produces `threadMenu(thread): MenuItem[]`; actions `thread.menu`, `thread.resolve`, `thread.reopen`, `thread.delete` (each takes the uuid); forms `thread-resolve`, `thread-delete`. `thread.end` and `thread-end` go.

- [ ] **Step 1: Failing tests.**
  - `menu`: `[label, reason]` for new, waiting, running, resolved, failed, never ran, run unclosed, `closed: null`, runner deleted, being reopened, exactly as the spec's table; Delete is `danger`. `thread.menu` opens it, and asks for a read when a run is unclosed.
  - `resolve`: the texts for a running and for a new thread; the default sends nothing; the refusal `Not resolved: …`; afterwards `lookAfter(uuid, "resolved")`.
  - `delete`: title and text in the first frame, without a worktree, with one and its reason, and with `"unknown"`; the dialog sends no request before the button; the default sends nothing; success drops the row before any read, and a read under way does not bring it back; the refusal `Not deleted: …` keeps the row.
  - `palette`: `Resolve conversation...` performs `["thread.resolve", "talk"]`.
- [ ] **Step 2–4:** Fail; implement; pass. The delete form is built at once from `threadOf(uuid).kept`. Success calls `drop({ threads: [uuid] })`, then `requestThreads(project)`.
- [ ] **Step 5:** Commit `feat(thread): resolve, reopen and delete from one menu`.

### Task 5: Groups and the keyboard

**Files:** Create `mods/bakers/thread/presenter/groups.js`, `mods/bakers/ui/cursor.js`, `tests/ui/cursor.test.ts`. Modify `ui/components/related.js`, `ui/components/list-row.js`, `core/side.js` (types), `thread/presenter/list.js`, `thread/view/threads.js`, `thread/register.js`. Test `tests/ui/related.test.ts`, `tests/thread/section.test.ts`.

**Interfaces:** Consumes Tasks 1 to 4. Produces

```js
/** core/side.js: Group = { id, label, count, open, toggle: action, rows: Row[] }; rows: those to draw, also below a closed heading */
threadGroups(project): Group[]                       // thread/presenter/groups.js; empty groups left out; the conversation is in none
relatedList(r, id, { hover, cursor })                // draws r.groups(id) when the list has it, else r.rows(id)
class Cursor { at: string | null; move(lines, by); line(lines) }   // ui/cursor.js; lines: { key, kind: "group" | "row", … } as drawn
```

Action `thread.group` (group id): flips `bakers.threadGroups` (`{ active: true, resolved: false }` at first) and calls `hideRevealed()`.

- [ ] **Step 1: Failing tests.**
  - `section`: headings `Active threads 2` and `Resolved threads 1`; Resolved closed at first; an empty group is absent, both empty → `None`; a click toggles, and the choice survives `reread()`; a resolved thread moves, a reopened one stands in Active as `reopening…`, each without opening the project again; both show below a **closed** heading, as does an own one that just failed, but not a foreign one, until a group is toggled; the meta line and the line below for each row of the spec's table; `...` only at own threads, under the pointer or the cursor, and at one without a runner for its owner.
  - Change the tests that name End to the menu, and name them in the commit. `threadCount` counts the Active rows.
  - `cursor` and `section`, by keys: Down from nothing takes the first heading; Enter toggles a heading and opens a row's terminal; Left and Right on a heading; `.` opens that row's menu and does nothing on a heading or a foreign row; after the cursor's row is gone the next Down takes the first line and `.` before it does nothing; `r` still reaches the project's keys.
  - `"no text of the app says End or ended"`: string literals in `mods/bakers/thread/**/*.js`, without the exact states `"ended"` and tool names, do not match `/\b(end|ends|ended)\b/i`.
- [ ] **Step 2–4:** Fail; implement; pass. The view takes the keyboard like `project/view/properties.js` (handle, press, `on_key_down`) and scrolls the cursor into view like `ticket/view/tree.js`. The heading uses `icons.down`, `icons.right` and `count()`.
- [ ] **Step 5:** Commit `feat(thread): active and resolved threads in two groups`.

### Task 6: The real server and the real window

**Files:** Modify `tests/contract/threads.php`, `tests/e2e/writes.e2e.test.ts`, `tests/e2e/layout.e2e.test.ts`.

- [ ] **Step 1:** Seed on the user's runner an ended thread "Resolved thread" with a closed `cancelled` run, and one "Open run thread" whose run is not closed.
- [ ] **Step 2:** `writes`: the first resumes to `waiting`, resolves, and is deleted and no longer listed; the second refuses resume and delete with a reason; a thread that never ran refuses resume, and is deleted. Each refusal leaves the state as it was.
- [ ] **Step 3:** `layout`: `"the groups of the tab Threads open by mouse and by keyboard, and '.' opens a thread's menu"`: a press on `group-resolved`, the row appears, Up/Enter closes it again, Right opens it, Down and `.` show the overlay `bakers`, Escape closes it.
- [ ] **Step 4:** `bun run test:e2e writes`, `bun run test:e2e layout -t "the groups of the tab Threads"`, `bun run test:e2e layout -t "the main thread's terminal"`, `bun run test:contract` pass. The image `php:next` had both tools on 2027-01-01.
- [ ] **Step 5:** Commit `test(thread): resume and delete on the server, the groups in the window`.

### Task 7: Docs and shots

**Files:** Modify `README.md` (Main thread, Tab Threads, the table of keys, "Rows are not reached by keyboard"), `docs/architecture.md` (the tree of `thread/` and `ui/`, `related` with groups, both shared keys, the timed reads, the row in *Who loads, and when*), `docs/screenshots.md` if the seed's description changes, `tests/contract/shop.php`, `tests/shots/scenes.ts`.

- [ ] **Step 1:** `shop.php -- threads` adds two own ended threads: "Compare search engines" (run `cancelled`, closed) and "Upgrade the image library" (run `failed`, closed).
- [ ] **Step 2:** Scenes, `only` this ticket's `after`: `project-threads` shows both groups open (its board stays); `thread-menu-active`, `thread-menu-resolved`, `thread-delete`. `thread-end` becomes `thread-resolve` and keeps the board `dialog-thread-end`, since each board needs one scene.
- [ ] **Step 3:** Write the docs, in the words of the spec. `bun run check`.
- [ ] **Step 4:** Commit, `npm run shots`, open **every** picture, correct, repeat. Then `npm run shots:serve` and `ports_up` with `shots`. The states *reopening…* and a refusal have no scene: name them in the handoff.
- [ ] **Step 5:** Push; the job `e2e` is green on the commit handed over. The handoff says how AC10 was solved, and lists the manual check: reopen a real Claude thread and see its earlier conversation.

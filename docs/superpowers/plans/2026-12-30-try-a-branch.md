# Try a branch in a second Herdr Implementation Plan (HERDRAPP-67)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `bun run try <ticket|branch>` opens a branch's mod in a second Herdr beside the everyday one; `--close` removes it.

**Architecture:** `scripts/try.ts` reads the arguments and runs the steps. Pure decisions (branch, paths, environment, layout) and the handling of a window are files under `scripts/try/`. The branch's own installer runs unchanged as a program in a home of its own.

**Tech Stack:** Bun 1.4.4, git, Herdr 0.1.21, herdr-core 0.1.23. No new dependency.

**Spec:** [2026-12-30-try-a-branch-design.md](../specs/2026-12-30-try-a-branch-design.md)

## Global Constraints

- `mods/`, `scripts/install.ts`, `scripts/layout.js` and `types/herdr-version.json` do not change.
- Folder `~/.herdr-try/<key>/`; key: slug of at most 16 characters, `-`, 6 hex digits of the branch's SHA-256; session `try-<6 hex>`.
- No call of herdr-core without both `HC_SESSION` and `HC_SOCKET` of the test window.
- Socket paths: at most 103 bytes. Only macOS and Linux.
- Window title `Herdr try: <branch> @ <commit>`; bar 24 px; commit 7 digits.
- `scripts/try.ts` is an entry in `knip.jsonc`; every file under `scripts/` is loaded by a test (coverage floor 92 % lines, 90 % functions).

## Review Focus

1. Started in a terminal of the everyday Herdr, with `HC_*` and `HERDR_APP_HOME` set: they never reach the test window (Task 1).
2. `HERDRAPP-6` beside `HERDRAPP-66`, or two branches of one ticket: never a silent wrong pick (Task 1).
3. No herdr-core, or `bakers` not signed in: a message with the way out, nothing written (Task 3).
4. The fetch fails on a second run: the old test window keeps running (Task 3).
5. The branch was deleted on `origin` after its merge: `--close` still works (Task 3).

---

### Task 1: Branch, paths, environment

**Files:**
- Create: `scripts/try/branch.ts`, `scripts/try/place.ts`
- Test: `tests/try-branch.test.ts`, `tests/try-place.test.ts`

**Interfaces:**
- Produces: `pickBranch(wanted: string, branches: string[]): string` (throws `Error` with the message for the user);
  `type Place = { key; session; dir; record; code; home; socket; log; bin; coreState: string; ref: string }`;
  `placeOf(branch: string, env: Env, userHome: string): Place`;
  `tryEnv(base: Env, place: Place, tools: { herdr: string; core: string }): Record<string, string>`;
  `bakersWrapper(real: string, base: Env): string`; `checkSockets(place: Place): void`.

- [ ] **Step 1: Write the failing tests**

```ts
const all = ["main", "feat/herdrapp-6-a", "feat/herdrapp-66-b", "fix/herdrapp-7-x", "fix/herdrapp-7-x-2"];
expect(pickBranch("HERDRAPP-6", all)).toBe("feat/herdrapp-6-a");
expect(pickBranch("herdrapp-66", all)).toBe("feat/herdrapp-66-b");
expect(pickBranch("main", all)).toBe("main");
expect(pickBranch("fix/herdrapp-7-x", all)).toBe("fix/herdrapp-7-x");
expect(() => pickBranch("HERDRAPP-7", all)).toThrow(/fix\/herdrapp-7-x\b.*fix\/herdrapp-7-x-2/s);
expect(() => pickBranch("HERDRAPP-8", all)).toThrow(/HERDRAPP-8/);
expect(() => pickBranch("feat/herdrapp", all)).toThrow(/feat\/herdrapp/); // part of a name is no match
```

  `placeOf`: `feat/a` and `feat-a` give different keys; the same branch gives the same key; the folder's name has at most 23 characters; `coreState` follows `XDG_STATE_HOME`, else `~/.local/state`, and ends in `herdr-core/<session>`.
  `tryEnv` with `HC_SESSION`, `HC_SOCKET`, `HC_TERMINAL`, `HERDR_APP_HOME`, `HERDR_APP_ID`, `BAKERS_HOME`, `HOME` in `base`: `HC_TERMINAL` is gone, the first three others have the test window's values, `BAKERS_HOME` and `HOME` stay, `HERDR_APP_NO_UPDATE` is `1`, `PATH` starts with `bin`, the folder of `herdr`, the folder of `core`.
  `bakersWrapper`: written to a file and run with a stub as `real` that prints `$HC_SESSION|$HC_SOCKET|$*`, it prints the values of `base`, empty when `base` has none; arguments with spaces and a `real` path with a quote survive.
  `checkSockets`: throws for a `home` that makes `herdr-app.sock`, or `hc.holder.<8 hex>.sock` beside `hc.sock`, longer than 103 bytes, and names the path.

- [ ] **Step 2:** `bun test tests/try-branch.test.ts tests/try-place.test.ts` → FAIL, modules missing
- [ ] **Step 3: Implement both files**
- [ ] **Step 4:** the same command → PASS
- [ ] **Step 5: Commit** `feat(try): find the branch and give its test window a place of its own`

### Task 2: The label

**Files:**
- Create: `scripts/try/label/main.js`, `scripts/try/label/mod.json` (name `bakers-try`), `scripts/try/label.ts`
- Modify: `tests/harness.ts` (stub and record `setWindowTitle`)
- Test: `tests/try-label.test.ts`

**Interfaces:**
- Produces: `withLabel(layout: any, label: { branch: string; commit: string }): any`, pure; `addLabel(home: string, label): Promise<void>` copies the mod to `home/mods/bakers-try` and rewrites `layouts/bakers.json`.

- [ ] **Step 1: Write the failing tests**
  - On `bakersLayout` of both fixtures `tests/fixtures/herdr-main.json` and `herdr-main-0.1.21.json`: the last child of `work` is `{ id: "bakers-try", type: "block", size: { px: 24 }, resizable: false, content: { mod: "bakers-try", props: { branch, commit } } }`, the rest is unchanged, and the input is not mutated.
  - Applied twice: one bar, with the newer commit.
  - A layout without `work`: the root is a column `bakers-try-root` of the old root and the bar; the window fields (`titlebar`, `traffic_lights`, `background`, `terminal_padding`, `options`) are on the new root.
  - The view, mounted with the harness, draws `TEST WINDOW`, the branch, the commit and `real tickets: changes are real`, and sets the title `Herdr try: feat/x @ a1b2c3d` once, not on every render.
- [ ] **Step 2:** `bun test tests/try-label.test.ts` → FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4:** the same command → PASS
- [ ] **Step 5: Commit** `feat(try): label the test window with its branch and commit`

### Task 3: The command

**Files:**
- Create: `scripts/try.ts`, `scripts/try/window.ts`, `scripts/try/tools.ts`
- Modify: `package.json` (`"try": "bun scripts/try.ts"`), `knip.jsonc`
- Test: `tests/try.test.ts`

**Interfaces:**
- Consumes: Tasks 1 and 2; `herdrApp(home, cmd, callMs)` is not used, since it takes no environment.
- Produces: `findTools(env: Env, userHome: string): Promise<{ herdr: string; core: string; bakers: string; version: string }>`;
  in `window.ts`: `openWindow(bin, env, log)`, `closeWindow(bin, env, platform)`, `stopCore(core, env)`, `runTickets(core, env): Promise<string[]>`;
  `open(wanted: string, o?: Options)`, `close(wanted: string, o?: Options)` with `Options = { repo?; env?; userHome?; platform?; log?; timeoutMs?; pollMs? }`.

- [ ] **Step 1: Write the failing tests**, with a temp user home, a bare `origin` made with `tests/git-fixture.ts`, and stub programs `herdr-app`, `hc` and `bakers` that log their arguments with `HERDR_APP_HOME`, `HC_SESSION` and `HC_SOCKET`. The stub `herdr-app` writes `layouts/main.json` on a start and answers `status` while a marker file exists. The branch holds this repository's `mods/bakers`, `scripts/install.ts` and `scripts/layout.js`.
  - `opens a ticket's branch`: the installed mod is the branch's, `bakers.json` has the bar, `layout.switch` ran after the last start, `try.json` holds branch and commit.
  - `leaves the checkout alone`: branch, `git status --porcelain`, an uncommitted edit, `git worktree list` and `FETCH_HEAD` are the same before and after.
  - `leaves the everyday home alone`: a hash of every file is the same, and no logged call has its `HERDR_APP_HOME`.
  - `copies settings and keys into a new home, and keeps them on a second run`.
  - `no match, several matches, no herdr-app, no herdr-core, not signed in, a socket path too long`: each rejects with its own message, and `~/.herdr-try` does not exist.
  - `a branch without scripts/install.ts`, and `a fetch that fails on a second run`: rejects; no close was sent to the running window; `code` is as before.
  - `a second run takes the newest commit`: new commit in `try.json` and in the bar; another branch's folder and window are untouched.
  - `close removes what try made`: the folder, the core's state and the ref; `hc server stop` ran with both variables; works with the branch deleted on `origin`; a second branch's window stays.
  - `close refuses`: with `HC_SESSION` of that window in the environment; with a terminal labelled `bakers.ticket`, naming the ticket; with a window that stays open past the timeout. Nothing is removed.
  - `close without a match names the test windows there are`.
  - `a folder without try.json is never removed`.
  - `no argument, or an unknown option`: usage on stderr, exit 1.
- [ ] **Step 2:** `bun test tests/try.test.ts` → FAIL
- [ ] **Step 3: Implement** in the order of the spec's *The command*. Start Herdr with `Bun.spawn` and `detached: true`, output to `herdr.log`, then `unref()`. For the labels read `hc ls --json`; take its real shape from herdr-core v0.1.23, not from the stub.
- [ ] **Step 4:** the same command → PASS; then `bun run check` → exit 0
- [ ] **Step 5: Commit** `feat(try): open a branch in a second Herdr with bun run try`

### Task 4: Two real windows

**Files:**
- Create: `tests/e2e/try.e2e.test.ts`

The run's window (`BAKERS_E2E_HOME`) plays the everyday Herdr. `origin` is a temp repository made from `git ls-files` of the checkout, since CI's clone is shallow.

- [ ] **Step 1: Write the test**; it skips without `BAKERS_E2E_HOME`, and an `afterAll` closes both test windows.
  - Start a shell in the everyday core; hash the everyday home's `mods`, `layouts`, `keys.json` and `settings.json`.
  - `bun scripts/try.ts HERDRAPP-900`: exit 0; `herdr-app status` of the test home has layout `bakers`, no `errors` and no `overlays`. `bakers.myRuns.updated` in its `shared.json` becomes a number, so the mod is signed in and has read tickets.
  - The everyday window has answered with the same process id throughout; its hashes are the same.
  - A second branch opens a second test window. A new commit and a second run for the first replaces only that one.
  - `--close` of the first: its socket, folder and core state are gone; the second test window, the everyday window and the everyday shell live.
  - Save a `herdr-app shot` of the test window to `assets-ai/HERDRAPP-67/` when that folder exists, for a look at the bar.
- [ ] **Step 2:** run it in the container of `tests/shots/Dockerfile` (the runner has no Bun): `xvfb-run -a bun run test:e2e` → PASS. Then take `HC_SESSION` and `HC_SOCKET` out of `tryEnv`, see the test fail on the everyday shell, and restore them.
- [ ] **Step 3: Commit** `test(try): two real Herdr windows side by side`

### Task 5: README and conventions

**Files:**
- Modify: `README.md` (section *Try a branch* after *Install*), `docs/conventions.md` (one row)

- [ ] **Step 1: Write the section**: both commands, what is needed, what the bar and the title say, that a second run takes the newest commit, `--close`, and every line of the spec's *Limits*. In bold: **The test window works on real tickets: a change made there is real.**
- [ ] **Step 2:** `bun run check` → exit 0
- [ ] **Step 3: Commit** `docs(try): describe bun run try`

## macOS check for the coding handoff

cw, with the everyday Herdr open and one agent running in it:

1. `bun run try <ticket>`: a second window opens with the amber bar; the everyday one stays open.
2. The Tickets tab of the test window lists tickets.
3. `hc ls` in a terminal of the everyday Herdr still shows the agent; both windows react.
4. Run it again: only the test window is replaced.
5. `bun run try --close <ticket>`: the test window goes, `ls ~/.herdr-try` is empty, the agent still runs.

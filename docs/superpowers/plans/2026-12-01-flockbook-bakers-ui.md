# Flockbook bakers UI port Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The bakers prototype (Flockbook fork + bakers-ask + bakers-switcher, layout `flockbook`) lives in herdr-app,
installs with `bun run install:herdr` next to the bakers mod, and passes `bun run check`, looking and working 1:1 as today.

**Architecture:** Vendored copy of the prototype from `~/Projects/flockbook/herdr-app` (branch `bakers-proto`, working
tree) into `mods/`, `layouts/`, `themes/`, with its tests in `tests-flockbook/` run by a second Bun run. Then each
repo check is made to pass in turn: tests, Biome, types, coverage, installer and release, docs. No runtime change.

**Tech Stack:** Herdr app mods (plain ES modules, gpui-kit), Bun 1.4.4, Biome 2.6.7, TypeScript 7.0.2 (`tsc -p
jsconfig.json`, JSDoc types), the Rust helper `flockbook-modfeed` v0.15.1 as a pinned download.

**Spec:** `docs/superpowers/specs/2026-12-01-flockbook-bakers-ui-design.md`

## Global Constraints

- 1:1: the port changes types, formatting, tests and packaging, never what a person sees or can do. A JSDoc type,
  a cast or a format change is fine; a changed condition, default, fallback value, string or style is not. Where a
  type finds a real bug, stop and report it instead of fixing it (the controller asks Pascal).
- Source of truth for the copy: `~/Projects/flockbook/herdr-app` (working tree, uncommitted) as installed today in
  `~/.config/herdr-app/mods/{flockbook,bakers-ask,bakers-switcher}`. Do not change `~/Projects/flockbook`.
- Names stay: `mods/flockbook`, `mods/bakers-ask`, `mods/bakers-switcher`, layout `flockbook`; the helper at
  `<app home>/flockbook/bin/flockbook-modfeed`, remote helpers at `<app home>/flockbook/remote/<target>/`.
- `mods/bakers` and its tests stay unchanged.
- Helper: minchenlee/flockbook release `v0.15.1`, assets `flockbook-modfeed-universal-apple-darwin`,
  `flockbook-modfeed-x86_64-unknown-linux-musl`, `flockbook-modfeed-aarch64-unknown-linux-musl`, each checked
  against a SHA-256 committed in `types/flockbook-helper.json`.
- Repo rules (docs/conventions.md): Bun `1.4.4`; Biome `2.6.7`; `tsc` with `strict`, `noImplicitAny`,
  `strictNullChecks`; coverage floor 92 % lines, 90 % functions over both runs; every tracked file under `mods/`
  measured; no `mods/**/*.d.ts` or `mods/**/jsconfig.json` committed; Conventional Commits; branch from `next`.
- Flockbook is MIT (c) 2026 Minchen Lee: its LICENSE text ships in `mods/flockbook/LICENSE`.
- Writing in docs and comments: plain dash "-", never the em dash.

## Review Focus

- A type fix that quietly changes behaviour (a `?? 0`, a narrowed `if`, a default parameter): the reviewer diffs each
  file in `mods/` against `~/.config/herdr-app/mods/` and checks every non-comment, non-format change is type-only.
- CI or a developer running only one of the two test runs and still seeing "coverage ok": `coverage.ts` fails when
  `coverage/flockbook/lcov.info` is missing (Task 1 pins this with a test).
- The installer overwriting a person's own key, layout or theme: an existing binding wins and is reported; a theme or
  layout file the person changed is not overwritten (Task 9 pins both).
- A helper download that fails or does not match its SHA-256, or an unsupported platform: the installer stops before
  writing anything and says why (Task 9 pins it).
- Flockbook's own update ("Update" in its settings runs the helper's `install`) replacing the fork: the installer
  writes no `<app home>/flockbook/install.json`, so the helper's installer refuses files it did not put there
  (Task 9 pins that the file is not written).

---

### Task 1: Vendor the prototype and run its tests as a second Bun run

**Files:**
- Create (copied, see Step 1): `mods/flockbook/**`, `mods/bakers-ask/**`, `mods/bakers-switcher/**`,
  `mods/flockbook/LICENSE`, `layouts/flockbook.json`, `layouts/flockbook.keys.json`, `themes/{bakers-midnight,
  flockbook,flockbook-light,flockbook-mac,flockbook-mac-light}.json`, `tests-flockbook/**`
- Create: `tests-flockbook/setup.mjs`, `tests/flockbook-run.test.ts`
- Modify: `bunfig.toml`, `package.json` (`test` script), `scripts/check/coverage.ts`, `tests/coverage.test.ts`,
  `tests/architecture.test.ts:232` ("there is one mod")

**Interfaces:**
- Produces: `bun run test` = herdr-app run (`root = "tests"`, lcov in `coverage/`) then the prototype run
  (`bun test --coverage --coverage-dir coverage/flockbook --preload ./tests-flockbook/setup.mjs ./tests-flockbook`)
  then `bun run coverage`. `coverage.ts` reads `coverage/lcov.info` and `coverage/flockbook/lcov.info`:
  `export function readReports(dir?: string): string` (both files joined; throws `missing coverage/flockbook/lcov.info`
  when the second is absent).
- Produces for later tasks: the prototype's test command, the list of failing prototype tests in the ledger.

- [ ] **Step 1: Copy.** From `~/Projects/flockbook/herdr-app`: `mods/flockbook`, `mods/bakers-ask`,
  `mods/bakers-switcher` (without `gpui-kit.d.ts`, `jsconfig.json`), `layouts/flockbook.json`, `keys.json` as
  `layouts/flockbook.keys.json`, the five themes, `test/` as `tests-flockbook/` (rewrite `../mods/` stays valid since
  the folder sits at the repo root). The worktree already holds an earlier copy from the planning experiment: replace
  it. `~/Projects/flockbook/LICENSE` to `mods/flockbook/LICENSE`. Drop the tests of Flockbook's own installer and
  release tooling, which herdr-app's installer replaces: `install.test.mjs`, `known-files.test.mjs`,
  `helper-release.test.mjs`, and `sidecar.real.test.mjs` if it needs a built helper.
- [ ] **Step 2: Preload.** `tests-flockbook/setup.mjs` mocks `gpui-kit` and `gpui-base` with `./stub/ui.mjs` and
  `herdr` with `./stub/herdr.mjs` (`mock.module`, once).
- [ ] **Step 3: Failing test for the coverage reader**

```ts
test("readReports joins both runs and fails without the prototype's", () => {
  // tmp dir with coverage/lcov.info "SF:a\nLF:2\nLH:2\nend_of_record" and coverage/flockbook/lcov.info "SF:b\nLF:2\nLH:1\nend_of_record"
  expect(totals(readReports(dir)).lines).toBe(0.75);
  // remove coverage/flockbook/lcov.info
  expect(() => readReports(dir)).toThrow("missing coverage/flockbook/lcov.info");
});
```

- [ ] **Step 4: Run it, expect FAIL** (`readReports` not defined): `bun test tests/coverage.test.ts`
- [ ] **Step 5: Implement** `readReports` in `scripts/check/coverage.ts` and use it in the main block; `bunfig.toml`
  gets `root = "tests"` under `[test]` and `"tests-flockbook/**"` in `coveragePathIgnorePatterns`; `package.json`
  `test` runs both runs and the coverage check (the floor may fail until Task 7: that is expected now).
- [ ] **Step 6: "there is one mod"** becomes "the mods are bakers and the Flockbook layout's three", asserting the
  sorted folder names `["bakers", "bakers-ask", "bakers-switcher", "flockbook"]`.
- [ ] **Step 7: Run** `bun test` (herdr-app run). Expected: all pass. Run the prototype run. Expected: it runs every
  file; write each failing test's name into the ledger as Task 1's red list (about 38 today).
- [ ] **Step 8: Commit** `feat(flockbook): vendor the bakers prototype on Flockbook v0.15.1` (body: source path,
  MIT, that it is not yet type-checked or installed).

### Task 2: The prototype's red tests

**Files:** Modify: `tests-flockbook/*.test.mjs` from Task 1's red list; delete `tests-flockbook/side-needs.test.mjs`
and the Needs-you parts of `cards.test.mjs` (they import the deleted `needs.js`).

- [ ] **Step 1:** For each red test decide, and write the decision into the ledger: the feature was removed by the
  prototype (delete the test), or changed (update its assertions to what the prototype does today, read from the
  code and confirmed by the 1:1 rule), or a real bug (stop, report to the controller). Never change `mods/` here.
- [ ] **Step 2: Run** the prototype run. Expected: 0 fail.
- [ ] **Step 3: Commit** `test(flockbook): bring the prototype's tests in line with the prototype`

### Task 3: Biome

**Files:** Modify: everything under `mods/flockbook`, `mods/bakers-ask`, `mods/bakers-switcher`, `tests-flockbook`
that `biome format` or `biome lint` reports; `biome.json` only to exclude `tests-flockbook/stub/**` if a stub must
break a rule on purpose (say why in the commit).

- [ ] **Step 1:** `bunx biome format --write mods tests-flockbook`, then `bun run lint`; fix each lint error by hand
  (unused import or variable: remove; floating promise: `void` or `.catch(() => null)` as the code around it does;
  `console` in `mods/`: none in the prototype expected).
- [ ] **Step 2: Run** `bun run lint && bun run format:check` (expected clean) and both test runs (expected green).
- [ ] **Step 3: Commit** `style(flockbook): Biome format and lint`

### Task 4: Types, shared base

**Files:** Modify: `mods/flockbook/{state,config,sidecar,motion,timing,metrics}.js`, `mods/flockbook/bk/{ui,cli,api,
jsonapi,data}.js`; Create: `mods/flockbook/types.js` (JSDoc typedefs only, no runtime code beyond `export {}`).

**Interfaces:**
- Produces: in `mods/flockbook/types.js` the typedefs `Row` (a ticket row of `bk/data.js` `rows()`, fields as
  `load()` builds them plus `terminal`, `cli`), `CliAgent` (`{ pane: string, status: string, cwd: string }`),
  `Theme` (`Record<string, import("gpui-kit").Color>`), and `tokens(): Theme` in `state.js` as the one cast of
  `theme()` (as `mods/bakers/ui/theme.js` `tokens()` does). Tasks 5 to 7 import these instead of declaring their own.

- [ ] **Step 1:** `bun run typecheck 2>&1 | grep -E 'mods/flockbook/(state|config|sidecar|motion|timing|metrics|bk/(ui|cli|api|jsonapi|data))\.js'`
  lists this task's errors. Add JSDoc parameter and return types, class field declarations, and narrowing that does
  not change behaviour.
- [ ] **Step 2: Run** the same filter (expected: no line) and both test runs (green).
- [ ] **Step 3: Commit** `refactor(flockbook): types for the shared base`

### Task 5: Types, flockbook views (parallel with Tasks 6 and 7, after Task 4)

**Files:** Modify: `mods/flockbook/{chat,composer,cards,resources,top,side,overview,ticket,palette,settings,phone,
menu,glance,since,estimate,helpercard,mdblocks,blocks,ctxview,drag,feedstate,termbar,main}.js`

- [ ] **Step 1:** As Task 4 Step 1 for these files, using Task 4's typedefs and `tokens()`.
- [ ] **Step 2: Run** the filter for these files (no line) and the prototype run (green).
- [ ] **Step 3: Commit** `refactor(flockbook): types for the views`

### Task 6: Types, bakers parts of flockbook (parallel with 5 and 7)

**Files:** Modify: `mods/flockbook/bk/{cliask,context,prompt-io,prompt-parse,ticketdoc,transcript,voice}.js`

- [ ] As Task 5, for these files. Commit `refactor(flockbook): types for the bakers parts`.

### Task 7: Types, bakers-ask and bakers-switcher (parallel with 5 and 6)

**Files:** Modify: `mods/bakers-ask/*.js`, `mods/bakers-switcher/main.js` (they cannot import flockbook's files:
declare their own typedefs at the top of the file that needs them).

- [ ] As Task 5, for these files. After Tasks 5 to 7: `bun run typecheck` exits 0. Commit
  `refactor(bakers-ask): types for the Asks screen and the switcher`.

### Task 8: Coverage to the floor

**Files:** Create or modify tests in `tests-flockbook/`; no change to `mods/` (a file that cannot be tested without a
change: stop and report).

- [ ] **Step 1:** Run `bun run test`; read `coverage/flockbook/lcov.info` per file. Today the lowest are
  `bk/jsonapi.js`, `bk/prompt-parse.js`, `bakers-ask/engine.js`, `bk/transcript.js`, `ticket.js`, `cards.js`,
  `ctxview.js`, `bk/cliask.js`, `bakers-ask/io.js`, `bk/prompt-io.js`, `bk/api.js`, `bakers-ask/cli.js`.
- [ ] **Step 2:** For each, tests of its behaviour as the prototype shows it in the window (render and click through
  the stub's `byId`/`textOf`, fake `exec` answers as in `bakers-ask.test.mjs`), lowest file first, until `bun run
  test` passes the floor (92 % lines, 90 % functions over both runs). Each test names the behaviour, not the line.
- [ ] **Step 3: Commit** per file group, `test(flockbook): cover <what>`.

### Task 9: Installer, helper and release

**Files:** Modify: `scripts/install.ts`, `scripts/layout.js`, `scripts/release/package.ts`, `tests/install.test.ts`,
`tests/release-package.test.ts`; Create: `types/flockbook-helper.json`, `scripts/flockbook-helper.ts`,
`tests/flockbook-helper.test.ts`

**Interfaces:**
- Produces: `types/flockbook-helper.json` = `{ "repo": "minchenlee/flockbook", "version": "0.15.1", "assets": {
  "universal-apple-darwin": "<sha256>", "x86_64-unknown-linux-musl": "<sha256>", "aarch64-unknown-linux-musl":
  "<sha256>" } }` with the values from the release's `SHA256SUMS`, checked once by hand against the files.
- `scripts/flockbook-helper.ts`: `export function hostTarget(platform: string, arch: string): string | null`
  (`darwin` any arch -> `universal-apple-darwin`; `linux` `x64` -> `x86_64-unknown-linux-musl`, `arm64` ->
  `aarch64-unknown-linux-musl`; else null) and `export async function installHelper(home: string, o: { fetch?:
  typeof fetch, dryRun?: boolean, log?: (s: string) => void }): Promise<void>`: downloads all three assets, checks each
  SHA-256, and only when all match writes `<home>/flockbook/bin/flockbook-modfeed` (the host's, mode 0755) and
  `<home>/flockbook/remote/<target>/flockbook-modfeed` plus `<home>/flockbook/remote/SHA256SUMS`. Never writes
  `<home>/flockbook/install.json`.
- `install.ts` also copies the three mods, `layouts/flockbook.json` to `<home>/layouts/flockbook.json`, the five
  themes to `<home>/themes/`, and merges `layouts/flockbook.keys.json` into `<home>/keys.json` with the same rule as
  the bakers keys (`mergeKeys`: a key the person already binds keeps its command and is reported).

- [ ] **Step 1: Failing tests** in `tests/flockbook-helper.test.ts`: `hostTarget` for the five platform/arch pairs
  above and `("win32","x64")` -> null; `installHelper` with a fake fetch serving three blobs whose SHA-256 match ->
  the four files written with the host's binary executable and no `install.json`; one blob altered -> throws
  `flockbook-modfeed-x86_64-unknown-linux-musl does not match its SHA-256` and nothing written; fetch rejects ->
  throws and nothing written.
- [ ] **Step 2: Run, expect FAIL.** `bun test tests/flockbook-helper.test.ts`
- [ ] **Step 3: Implement** `scripts/flockbook-helper.ts` (`fetch` the release asset URL
  `https://github.com/<repo>/releases/download/v<version>/flockbook-modfeed-<target>`, `Bun.CryptoHasher("sha256")`).
- [ ] **Step 4: Failing tests** in `tests/install.test.ts` (its existing style): the dry run lists the three mods,
  the layout, the five themes, the merged keys and the helper; an existing `cmd-k` of the person's in
  `layout:flockbook` stays and is reported; a theme file the person changed since the last install is not
  overwritten and is reported (same rule `install.ts` has for `layouts/bakers.json`).
- [ ] **Step 5: Implement** in `install.ts` and `layout.js`; then `release/package.ts` `FILES` adds the three mods,
  `layouts/`, the five themes, `types/flockbook-helper.json`, `scripts/flockbook-helper.ts`; extend
  `tests/release-package.test.ts` for the new paths.
- [ ] **Step 6: Run** `bun run check` (expected green but `herdr-types` locally, see spec) and commit
  `feat(install): install the Flockbook layout, its mods and the pinned helper`.

### Task 10: Docs

**Files:** Modify: `README.md`, `docs/conventions.md`

- [ ] README: a section "Flockbook layout" (what it is, `bun run install:herdr` installs it, cmd-shift-L switches,
  the helper download with its pin, credit and MIT for Flockbook v0.15.1). conventions.md: rows for the second test
  run (why: stub leaks, spec) and the helper pin. Commit `docs: the Flockbook layout`.

### Task 11: 1:1 check in the real window, then the PR

- [ ] **Step 1:** Before installing, the controller asks Pascal: `install:herdr` quits and restarts Herdr (his
  agents keep running in herdr-core). Then `bun run install:herdr` from the worktree.
- [ ] **Step 2:** `herdr-app check` on the three mods; `herdr-app shot` of sidebar, Tickets, a ticket page (Ticket,
  Run, Ask), Asks, the cmd-K palette and its Needs you page, compared with shots taken before the install: same.
- [ ] **Step 3:** Whole-branch review (fresh reviewer, Review Focus above), fixes, then push and open the PR into
  `next`: title `feat(flockbook): bakers UI on Flockbook as a second layout`, body with what, how to try, the 1:1
  check, the decisions table from the spec, and the attribution line. Watch CI to green.

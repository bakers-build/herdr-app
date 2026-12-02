# Bakery into the bakers mod's architecture Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Bakery layout runs on the bakers mod (`mods/bakers`), built like its `ticket`, `project` and `shell`
modules, and looks and works exactly as it does today; `mods/bakery`, `mods/bakers-ask`, `mods/bakers-switcher`
and the second test run are gone.

**Architecture:** A mod cannot import another mod's files (`mods/bakery/main.js:2`), so the Bakery is rebuilt
inside `mods/bakers` beside the legacy mods, which stay frozen and keep running the installed layout. Tasks 1-3
build the safety net: one test harness for both worlds, tree and call baselines of every Bakery screen and flow,
and the architecture contracts. Tasks 4-19 port the code module by module into routes that no layout uses yet;
each route's baseline turns into a parity test (legacy tree = new tree) the moment the route is registered.
Task 20 switches the layout, keys and installed copies over, Task 21 deletes the legacy mods and the second
test run and retires their installed copies, Task 22 moves ticket content out of `shared` (no consumer of the
old feed is left), Task 23 documents the result.

**Tech Stack:** Herdr mods (plain ES modules, gpui-kit, gpui-base, herdr), Bun 1.4.4 (`bun test`, `mock.module`,
snapshots), Biome 2.6.7, TypeScript 7.0.2 over JSDoc (`tsc -p jsconfig.json`), the pinned helper
`flockbook-modfeed` 0.15.1.

**Spec:** `docs/superpowers/specs/2026-12-01-bakery-into-bakers-architecture-design.md` (with its Astra section);
Astra's evidence: `.superpowers/sdd/2026-12-01-flockbook-bakers-ui/astra-architecture-review.md`; Astra's review of
this plan (findings 1-11, write-equivalence table): `.superpowers/sdd/2026-12-01-flockbook-bakers-ui/astra-plan-review.md`.

## Corrections to the spec (the code wins)

1. **Tests are copied, not moved.** A mod cannot import another mod's files (`mods/bakery/main.js:2`,
   `mods/bakery/bk/prompt-io.js:1`), so the legacy code keeps running until Task 20 and keeps its tests:
   `scripts/check/coverage.ts` (`notMeasured`) fails any tracked file no test loads. Each task copies its tests
   from `tests-bakery/` into `tests/` against the new code; the originals go with the legacy code in Task 21.
2. **Module `agent/` is `chat/`.** The scanner (`tests/architecture.test.ts:178`) forbids a module name in the
   framework; "agent" is in `core/format.js:40-45`, `ui/components/status-line.js` and `ui/components/card.js`.
   `chat` appears in no framework file.
3. **Module `ask/` collides with framework text twice.** `core/api.js:3` says "asks the CLI", which the scanner
   reads as the module `ask`; Task 3 rewords it, Task 5 rewords `sidecar.js:66` ("A failed ask") as it moves to
   `core/helper.js`. The settings schema holds the literal `"ask"` (`remote_helper`, `config.js:18`, `:32`), which
   must stay a string and must not be built to dodge the scanner: the schema is module code, `shell/store.js`
   (Task 5), which the scanner does not read. The legacy copies (`mods/bakery/bk/api.js`,
   `mods/bakers-ask/api.js`) are not touched and stop being byte-identical; they go in Task 21.
4. **"core/ unchanged" does not hold.** Core gains `helper.js` (helper transport), `terminal.js` (terminal I/O),
   `timing.js`, `markdown/` (Markdown parse and measure, correction 15), `router.js` `openLayout` and an optional
   `what` in `cli.js` `call` (correction 7); none names a module. The settings file and the update check are not
   framework: `setSetting("check_updates", true)` awaits `pollUpdate()` at once (`config.js:118-122`), so both stay
   one module's public part, `shell/store.js`; the only generic file access is herdr's `readTextFile` and
   `writeTextFile`, which needs no core wrapper.
5. **The terminal I/O is framework, not `ask/repository.js` and `ask/commands.js`.** `bakers-ask/io.js` and its
   copy `bk/prompt-io.js` serve both the Asks screen and the chat's cards and CLI card (`bk/cliask.js:7`,
   `cards.js:9`); a module's repository and commands are not public (`tests/architecture.test.ts:17`), and the
   code is Herdr technique (hc read, keys; the herdr CLI), so it goes to `core/terminal.js`.
6. **The write rule regex is wrong both ways.** `tests/architecture.test.ts:110` (`"bakers_`) would flag the
   settings key `"bakers_scope"` (`bk/data.js:30`, `settings.js:44`) and misses the Bakery's tool names
   `"tool_api__bakers_…"` (`bk/commands.js:12`). Task 3 tightens it.
7. **The writes are shared (Pascal, 2026-12-01).** The Bakery and the Asks send `tool_api__bakers_*`, the bakers mod
   `bakers_*`: one tool through the CLI's alias (`bakers-cli/addons/dropsh/src/index.ts:84` `toolNameFor`: the
   prefix is added outside a run, removed inside one). So they use the bakers mod's functions in
   `ticket/commands.js` (Task 6), with three repairs from Astra's write-equivalence table:
   - **Error text per caller.** `core/cli.js` `run(argv, label)` puts the label in `BakersError.tool` and in
     "bakers returned unreadable output for <label>" (`core/cli.js:81`). `call(tool, args, what = tool)` and an
     optional last `what` on each shared function keep each caller's words: the Bakery's `approve plan`, `answer`,
     `unfreeze` and its `tool_api__…` names, the Asks' `tool_api__…` names (`ticket/commands.js` `WHAT`).
   - **The comment tool.** `publish()` calls `bakers_comment_publish`, which the server no longer defines:
     bakers-build commit d13a2597 (2026-11-17) renamed it to `bakers_comment_create`. An existing bug of the
     bakers mod's comments, hidden because every test mocks the old name (`tests/ticket/writes.test.ts:11`).
     Task 6 fixes it, its mocks, and adds a guard that fails on a tool the server does not define.
   - **The answer.** No shared function sent the Question label off and unfroze in one call (`setFrozen` has no
     labels, `labels()` also refreshes the reference store). Task 6 adds `answered()` (one update, both fields,
     one server save) and `answer()` (the comment first, stopping on its failure, then `answered()`), as the
     Bakery and the Asks do today (`bk/commands.js:26-33`, `bakers-ask/commands.js:6-13`).
8. **JSDoc type imports are import edges.** The scanner's regex (`tests/architecture.test.ts:40`) matches
   `import("…")` in comments; typedefs move to `model.js` files and `ui/theme.js` so no logic file names a view.
9. **Same-named icons differ.** Bakery's `chevron-down`, `chevron-right`, `check`, `send`, `terminal` differ from
   the bakers mod's and bakers-ask's files of the same name, so they keep their own folders.
10. **Bakery's `tokens()` is the bakers mod's.** `mods/bakery/state.js:22` and `mods/bakers/ui/theme.js:22` are
    the same cast; no new token code.
11. **Coverage counts a file twice when both runs load it.** `coverage.ts` `totals` sums all records; once the
    baselines (Task 2) load legacy files in the first run, they appear in both reports. Task 2 merges by file.
12. **The harness serves one command queue** (`tests/harness.ts:284`); Herdr hands each key to every copy
    waiting (`mods/bakery/top.js:112-115`). Task 1 models that delivery.
13. **Resources logic precedes the chat view.** `chat.js` imports `KEY_JUMP`, `KEY_INPUT_H`, `term` and
    `readingLayout` from `resources.js`; Astra's order puts all of Resources after the chat. Its logic moves in
    Task 11, its panel in Task 15.
14. **The menu precedes the chat.** `chat.js` and `composer.js` open `menu.js`'s popup; it moves with navigation
    (Task 10), not with the shell composition (Task 19).

Astra's review of this plan (findings 1-11), all applied (finding 1: correction 7; finding 3: corrections 3, 4):

15. **Markdown parse and measure are core, drawing is ui (finding 2).** `rowHeight()` calls `markdownHeight()`
    (`estimate.js:425-441`); in `ui/markdown/measure.js` that is a module-logic import of `ui`, which
    `tests/architecture.test.ts:78` rejects. `blocks.js` and the measuring part of `estimate.js` are pure, so they
    go to `core/markdown/{blocks,measure}.js`; `mdblocks.js` (draws) to `ui/markdown/view.js` (Task 4).
16. **An ended run's log opens through chat state (finding 4).** `openDetail()` calls `findLog(r.branch)` when no
    terminal is left (`bk/data.js:374-400`); `findLog` lands in `chat/repository.js`, which `ticket/state.js` may
    not import. `chat/state.js` `openRunLog(r, waits)` resolves and opens it (Task 10).
17. **Virtual lists are expanded before serialising (finding 5).** `tests/golden.ts:13` turns every function into
    `"[fn]"`, so a list's rows are gone once `serialise` ran: two lists drawing "ORIGINAL ROW" and "BROKEN ROW"
    serialised alike. `snapshot()` expands first, then serialises and normalises (Task 2).
18. **The cutover retargets the legacy layout and key tests (finding 6).** `tests-bakery/skeleton.test.mjs:9-88`
    reads the repo's layout and keys, and `tests/install.test.ts:549` expects `not bakery.actions`; both change in
    Task 20, the legacy runtime tests stay until Task 21.
19. **Custom and cloned key bindings are migrated (finding 7).** A chord the person bound to
    `mod.open:bakers-switcher` or `bakery.overview`, and a cloned layout's own key section, keep the chord and get
    the new target (Task 20); what cannot be migrated is named when the mods retire (Task 21).
20. **The old feed ends only after its last consumer (finding 8).** Legacy Asks and switcher read
    `shared("bakers.tickets")` (`bakers-ask/main.js:1024`, `bakers-switcher/main.js:96`), and the switcher draws
    `mods/bakery/icons/spinner.svg` (`bakers-switcher/main.js:208`). So the installer retires all three installed
    legacy mods (Task 21) before the feed leaves `shared` (Task 22); no legacy entry point stays supported, and a
    layout or key that still names one is reported. Tasks 21 and 22 swap places against the first draft (the
    startup-look decision that named "Task 21" now applies to Task 22).
21. **The E2E test asserts a successful load (finding 9).** A revision is published after a failure too
    (`bk/data.js:118-124`), so "a revision exists" proves nothing; Tasks 20 and 22 assert the success flag and
    open a seeded ticket, which works only when its row was loaded.
22. **Registration exceptions are explicit and temporary (finding 11).** A module that exists before its first
    route is listed in `UNREGISTERED` (Task 3); the task that registers its first route removes it, the last in
    Task 15. The registration-file and non-empty-route checks stay for every other module throughout.
23. **The startup look is decision 1 (finding 10).** Offline or with a refused token at a Herdr start, the
    Bakery stays in its loading or error state until a load succeeds, where today it shows the last session's
    rows. Pascal kept the rule; Task 22 states what the person sees, keeps it pinned to today's no-rows
    snapshots and adds cold-start tests with persisted rows and a failed or successful first refresh.

## Pre-flight rulings (2026-12-01)

Decided after the pre-flight scan (`.superpowers/sdd/2026-12-01-bakery-into-bakers-architecture/preflight.md`); each
task's own text now states its ruling.

1. **Reference route list (Tasks 3, 10, 12-19):** `tests/main.test.ts` asserts the reference routes only, filtering every Bakery route; Task 3 edits it, Tasks 10 and 12-19 say it stays unchanged.
2. **Card writes (Tasks 2, 6, 9, 13, 18):** the chat cards send no ticket write; Task 13's card write test and Consumes line and Task 2's two card flows go; `WHAT.bakery.answer` stays for Task 6's parity only; the palette calls `transition(id, "working", WHAT.bakery.approvePlan)` directly (Tasks 6, 18).
3. **Chat log and the shell (Tasks 10, 22):** Task 22 keeps `bakery.chat.log.rev` as the on/off flag the shell reads and clears; `chat/state.js` owns the memory; Task 10 names the shell's shared reads.
4. **Seeding helpers (Tasks 1, 7, 9, 10, 12, 13, 14, 17, 18, 19, 22, M5):** `seedFeed`, `seedChatLog`, `seedDoc` (and the readers `feedOf`, `chatLogOf`, `docOf`) in Task 1; every copy task seeds through them; Task 22 changes only the helpers, lists T7's parity test and `tests/ticket/bakery.test.mjs`, allows their snapshot `-u`, and resets the memory in the harness `reset()`.
5. **Switcher and Asks read path (Tasks 9, 12, 18):** rows through `bakery.data("mine")` / `("all")`, CLI agents through `cliAgents()`; Task 22 needs no change in them.
6. **Comments `newest` (Tasks 7, 12):** `bakery.comments(ticket, type?, newest = 5)`; the Asks pass 5 for a question and 1 otherwise.
7. **Command flows (Tasks 2, 10):** `scene: null` for command flows; readiness = `dispatch` exists and every `needs` entry is registered; Task 10 says which command flows run when.
8. **Switcher opening (Tasks 2, 18):** `normalise` maps both sides' opening to one form without `kind`; changed against the code: also without `width` and `height`, because the legacy `mod.open` call carries none (`mods/bakers-switcher/mod.json` holds them); Task 18's `switcher-keys` test asserts kind, width and height.
9. **Unknown commands (Task 10):** `dispatch` dismisses for every name that is not a registered `keep` command, unknown ones included (1:1 with `top.js:93`); the "visible states changed" line is gone.
10. **`YELLOW` (Tasks 4, 17):** in Task 4's `marks.js` list; Task 17 consumes it.
11. **Counts (Tasks 2, 4, 21):** 30 icons, read from the legacy folder, never a literal; keys 38 in `layout:bakery` + 2 in `mod:bakers-switcher`; Task 21 turns the icon test into a literal list of the 30 names.
12. **Task 21 `rg` check (Task 21):** narrowed to `rg -n "mods/(bakery|bakers-ask|bakers-switcher)/" mods/bakers scripts` finding nothing; README waits for Task 23, kept key names are outside it.
13. **Vacuous routes test (Task 3):** declared scaffolding until Task 10.
14. **Mandated duplication (Global Constraints, Tasks 4-19, 21):** each task says it; Tasks 11 and 18 name the in-mod duplicates (`term` twice; the switcher's `terminalOf`/`why`/`rank`, palette close, `RED`/`YELLOW`); Task 21 lists them as follow-ups.
15. **`world()` resets (Tasks 1, 21):** all three `api.js` caches until Task 21; `unworld()` restores the harness fetch stub; Task 21 drops the two legacy resets.
16. **Peek (Tasks 10, 19):** Task 10 ports `peekAtEdge` through `openRoute` and exports `PEEK_W`, `PEEK_GAP`, `EDGE_PX`; Task 19 drops `shell/state.js` from Modify (`SETTINGS_W/H` are the route's fixed `open`, so not exported).
17. **Task 16 dependency (Task 16):** depends on 15 as well.
18. **Task 20 push (Task 20, Global Constraints):** new Step 4a: the controller pushes to PR #32 and waits for the CI `e2e` job before Step 5.
19. **Reword lists (Tasks 4, 5):** `blocks.js:1` added to Task 4, `bk/data.js:130-131` to Task 5.
20. **Test homes (Tasks 11, 17, 19, M5):** Task 11 copies the `sinceCard` case (`summary.test.mjs:292-330`); Task 17 copies the Projects case (`top.test.mjs:519-545`, Task 19 skips it) and its overview drops `startTop`.

## Plan decisions

- **Module names:** framework `core form list ui`; modules `ticket project shell` plus `ask chat resources phone`.
- **Names that run beside the reference ones carry `bakery`:** `ticket/bakery.js` (the Bakery's ticket feed,
  exported from `ticket/store.js` as `bakery`), `ticket/presenter/bakery.js`, `bakeryTickets`. Writes have no
  `bakery` variant: one function per write (correction 7).
- **Shared keys keep their names** (none collides with the bakers mod's); only ticket content leaves `shared`
  (Task 22).
- **Pascal's decisions after Astra's plan review (2026-12-01), binding:**
  1. Ticket content lives in memory, as `docs/architecture.md` "Where state lives" says; `shared` holds only
     identifiers, counts and flags. Accepted visible change: after a Herdr start the Bakery shows its no-rows
     texts until the first successful load, also when offline or with a refused token (Task 22).
  2. The Bakery's and the Asks' writes use `ticket/commands.js`, with each caller's error words kept
     (correction 7).
  3. Task 18 Step 0 and Task 20 Step 5 run without asking again.
- **One runtime owner:** the route `shell.top` starts every `bakery.task` and is the only Bakery copy that runs
  `bakery.command`s. Registry types are scoped by layout: the reference reads `command` and `window.task`, the
  Bakery `bakery.command`, `bakery.task`, `bakery.dismiss`.
- **The switcher's keys move into `layout:bakery`** (no `mod:bakers` section, no `focusable` on the bakers mod):
  `ctrl-tab` → `bakers.switcher`, `ctrl-shift-tab` → `bakers.switcher:prev`, `cmd-shift-k` →
  `bakers.switcher:open`. The owner opens the switcher (or runs `tab.prev`) when none is open; an open switcher
  moves through its own command loop. `palette.js:173-180` shows that layout keys reach a Bakery copy holding the
  keyboard.
- **The floating terminal stays a mixed layout overlay,** opened through a generic `core/router.js`
  `openLayout()`, so only the router opens a bakers overlay.
- **Copied tests keep `node:test`, `node:assert/strict` and `.test.mjs`;** only imports and view construction
  change, so their assertions stay byte-identical apart from write tool names and assertions that only name a
  route (the M5 rule).
  `tests/fixtures/bakery.ts` gives them their old vocabulary (`fake`, `log`, `byId`, `textOf`) over the common
  harness.
- **Parity:** every test that compares the new code with the legacy code also records a snapshot of the new side;
  Task 21 deletes only the legacy side.
- **Task order:** Astra's steps 1 and 2 are swapped: the baselines render legacy views under the common harness,
  which first needs their host APIs. Astra's step 22 is split into 21 (deletion, installer retirement, release,
  coverage, atomic) and 23 (README, architecture doc): the prose is reviewed against the finished code. Astra's
  step 21 (persisted-state migration) becomes 22, after the retirement (correction 20).

## Maps

### M1 Routes (`BAKERY_ROUTES` in `scripts/layout.js`, Task 2)

| Legacy key (`<mod>:<view>`) | Route | View file under `mods/bakers/` | Fixed `open` | Task |
|---|---|---|---|---|
| `bakery:top` | `shell.top` | `shell/view/top.js` | - (block `top`) | 19 |
| `bakery:side` | `shell.side` | `shell/view/side.js` | - (block `side`; peek adds `{ kind: "window", frame: "none", at, width: 260, height }`) | 19 |
| `bakery:menu` | `shell.menu` | `shell/view/menu.js` | `{ kind: "popup", width: 220 }` (+ `at`, `height` per call) | 10 |
| `bakery:settings` | `shell.settings` | `shell/view/settings.js` | `{ kind: "dialog", width: 760, height: 0.8 }` | 16 |
| `bakery:chat` | `chat.screen` | `chat/view/chat.js` | - | 14 |
| `bakery:termbar` | `chat.termbar` | `chat/view/termbar.js` | - (block in `openLayout`) | 14 |
| `bakery:context` | `chat.context` | `chat/view/context.js` | `{ kind: "dialog", width: 520, height: 0.72 }` | 13 |
| `bakery:overview` | `ticket.overview` | `ticket/view/overview.js` | - | 17 |
| `bakery:ticket` | `ticket.page` | `ticket/view/page.js` | - | 17 |
| `bakery:tickethead` | `ticket.head` | `ticket/view/head.js` | - | 17 |
| `bakery:palette` | `ticket.palette` | `ticket/view/palette.js` | `{ kind: "dialog", width: 560, height: 760 }` | 18 |
| `bakers-switcher:` | `ticket.switcher` | `ticket/view/switcher.js` | `{ kind: K, width: 560, height: 460 }` (K: Task 18 Step 0) | 18 |
| `bakery:resources` | `resources.panel` | `resources/view/panel.js` | `{ kind: "window", frame: "none" }` (+ `at`, `width`, `height`) | 15 |
| `bakers-ask:` | `ask.screen` | `ask/view/screen.js` | - (layout props keep `page: true`) | 12 |

Contribution routes (no legacy block): `phone.section` (16), `chat.summary-settings` (16), `project.groups` (17),
`chat.terminal-button` (14), `ticket.switcher-button` (18), `ask.side-item` (19), `ticket.side-item` (19).

### M2 New registry types

| Type | Id | Definition | Read by |
|---|---|---|---|
| `bakery.command` | command name (text before `:`) | `{ run(arg: string): unknown, keep?: boolean }`; `keep`: does not dismiss overlays first | `shell/state.js` `dispatch` |
| `bakery.task` | `<module>.<name>` | `{ every: number \| null, now: boolean, run(cx, owner): unknown }`; `every: null` runs once | `shell/state.js` `startBakery` |
| `bakery.dismiss` | `<module>.<name>` | `{ run(): unknown }`: closes an overlay that a non-`keep` command replaces | `dispatch` |
| `top.tool` | id | `{ order, route }`: a button after "+" in the top bar's tools capsule | `shell/view/top.js` |
| `side.item` | id | `{ order, route }`: a row after "New tab" in the sidebar | `shell/view/side.js` |
| `side.section` | id | `{ order, route }`: a section after the Workspaces list | `shell/view/side.js` |

Contribution views follow `shell/view/contributions.js` (`launch`, `draw`, `stop`). Settings parts are data in
`shell/view/settings.js` (`SECTIONS`); a part or section with `route` draws that route's view.

### M3 Keys (`layouts/bakery.keys.json`, Task 20)

Every `bakery.<cmd>` becomes `bakers.<cmd>`. `ctrl-tab` `mod.open:bakers-switcher` → `bakers.switcher`;
`ctrl-shift-tab` `tab.prev` → `bakers.switcher:prev`; `cmd-shift-k` `mod.open:bakers-switcher` →
`bakers.switcher:open`. The section `mod:bakers-switcher` leaves the repo file. All other bindings stay.

Installed `keys.json` (Task 20, `migrateBakeryKeys`, before `mergeKeys`): in `layout:bakery` and the key
sections of every layout that mounts the Bakery shell (`shell.top`), a binding equal to its chord's legacy
default becomes this table's binding; then every remaining binding in any section except the prototype's
(`layout:flockbook`, `mod:flockbook`) and `mod:bakers-switcher` keeps its chord and is retargeted:
`bakery.<rest>` → `bakers.<rest>`, `mod.open:bakers-switcher` → `bakers.switcher:open`. `mod:bakers-switcher`
has no equivalent scope (the switcher
is a route of the bakers mod, and there is no `mod:bakers` section); it stays until its mod retires (Task 21),
which removes it when it equals the legacy defaults and else keeps and reports it.

### M4 Source map (legacy → new, under `mods/bakers/`)

| Legacy | New | Task |
|---|---|---|
| `bakery/LICENSE` | `LICENSE-flockbook` | 4 |
| `bakery/icons/*.svg` | `ui/icons/flockbook/*.svg` | 4 |
| `bakery/state.js` `SPIN_MS FADE SPRING`, `motion.js` | `ui/motion.js` | 4 |
| `bakery/blocks.js` | `core/markdown/blocks.js` | 4 |
| `bakery/estimate.js` except `rowHeight`, `sizes` | `core/markdown/measure.js` | 4 |
| `bakery/mdblocks.js` | `ui/markdown/view.js` | 4 |
| `bakery/bk/ui.js` | `ui/components/marks.js` | 4 |
| `bakery/types.js` `Theme` | `ui/theme.js` typedef | 4 |
| `bakery/sidecar.js:1-87` | `core/helper.js` | 5 |
| `bakery/config.js` except `textScale`, `stepTextSize`; `sidecar.updateCheck` | `shell/store.js` | 5 |
| `bakery/timing.js` | `core/timing.js` | 5 |
| `bakers-ask/io.js` (= `bk/prompt-io.js`), `bk/data.js` `loadCli` | `core/terminal.js` | 5 |
| `bk/api.js`, `bk/cli.js`, `bk/jsonapi.js`, `bakers-ask/{api,cli,jsonapi}.js` | `core/api.js`, `core/cli.js`, `core/jsonapi.js` (exist) | 5 |
| `bk/repository.js`, `bakers-ask/repository.js` | `ticket/repository.js` `bakery*` | 6 |
| `bk/commands.js`, `bakers-ask/commands.js` | `ticket/commands.js` shared functions, `answered`, `answer`, `WHAT` | 6 |
| `bakery/types.js`, `bakers-ask/types.js` ticket typedefs; `bk/data.js` row mapping | `ticket/model.js` | 6 |
| `bk/data.js` `rank light why turnWaits runLine ATTENTION_TEXT cliOf` | `ticket/presenter/bakery.js` | 6, 7 |
| `bk/data.js` feed | `ticket/bakery.js` (`ticket/store.js` `export * as bakery`) | 7 |
| `bk/transcript.js`, `bk/context.js`, `sidecar.js:88-224` reads | `chat/repository.js`, pure parts `chat/model.js` | 8 |
| `sidecar.js` writes (`approve answer send pasteImage installHelper removeHelper`) | `chat/commands.js` | 8 |
| `bk/voice.js` | `chat/voice.js` | 8 |
| `bakers-ask/parse.js` (= `bk/prompt-parse.js`), ask typedefs | `ask/model.js` | 9 |
| `bakers-ask/state.js` | `ask/state.js` | 9 |
| `bakers-ask/engine.js` | `ask/engine.js` | 9 |
| `bakery/state.js` frame part, `top.js` `command startTop syncScreen`, `menu.js` `openMenu` | `shell/state.js` | 10 |
| `bakery/menu.js` view and items | `shell/view/menu.js` | 10 |
| `bk/data.js` navigation, `palette.js` `frontTicket` | `ticket/state.js` | 10 |
| `state.js` `openTerminal KEY_TERM`, `config.js` `textScale stepTextSize`, `chat.js` `KEY_CHAT_LOG` | `chat/state.js` | 10 |
| `bakery/metrics.js` | `chat/presenter/metrics.js` | 11 |
| `estimate.js` `rowHeight sizes` | `chat/presenter/estimate.js` | 11 |
| `bakery/feedstate.js` | `chat/presenter/feed.js` | 11 |
| `since.js` pure part, `glance.js` `facts` | `chat/presenter/since.js` | 11 |
| `since.js` `sinceCard` | `chat/view/since.js` | 11 |
| `glance.js` rest | `chat/glance.js` | 11 |
| `resources.js` exports other modules read, helper call | `resources/state.js`, `resources/repository.js`, pure parts `resources/presenter/groups.js` | 11 |
| `bakers-ask/main.js`, `bakers-ask/icons` | `ask/view/screen.js`, `ask/icons/` | 12 |
| `composer.js`, `cards.js`, `bk/cliask.js`, `ctxview.js`, `helpercard.js` | `chat/view/{composer,cards,cli-ask,context,helper-card}.js` | 13 |
| `chat.js`, `termbar.js` | `chat/view/{chat,termbar}.js` | 14 |
| `resources.js` view | `resources/view/panel.js` | 15 |
| `settings.js` frame | `shell/view/settings.js`; generic rows `ui/components/settings.js` | 16 |
| `settings.js` summary part | `chat/view/summary-settings.js` | 16 |
| `phone.js` | `phone/{repository,commands,state}.js`, `phone/view/section.js` | 16 |
| `overview.js`, `ticket.js`, `bk/ticketdoc.js` | `ticket/view/{overview,page,head}.js`, `ticket/presenter/doc.js` | 17 |
| `side.js` `projects()` | `project/view/groups.js` | 17 |
| `palette.js`, `bakers-switcher/main.js` | `ticket/view/{palette,switcher}.js`; open/close logic `ticket/state.js` | 18 |
| `top.js` view, `side.js` rest, `drag.js` | `shell/view/{top,side}.js`, `shell/drag.js`, `shell/presenter/side.js` (`tabMarks monogram`), `ui/components/side-row.js` | 19 |

### M5 Tests (legacy `tests-bakery/<name>.test.mjs` → new, Task)

`imports` → `tests/harness-bakery.test.ts` (1) · `themes` → `tests/ui/themes.test.mjs` (4) · `blocks` →
`tests/core/markdown/blocks.test.mjs` (4) · `mdblocks`, `links` → `tests/ui/markdown/{view,links}.test.mjs` (4) ·
`estimate` → `tests/core/markdown/measure.test.mjs` (4; `rowHeight`/`sizes` cases →
`tests/chat/presenter/estimate.test.mjs`, 11) · `bk-api` →
`tests/core/api.bakery.test.mjs` (5) · `timing` → `tests/core/timing.test.mjs` (5) · `bakers-ask-io` io cases and
`bk-context-ui-io` io cases → `tests/core/terminal.test.mjs` (5) · `bk-context-ui-io` ui cases →
`tests/ui/components/marks.test.mjs` (4) · `bk-repository`, `bakers-ask-repository` read cases →
`tests/ticket/repository.bakery.test.mjs` (6) · `bk-commands`, `bakers-ask-commands` →
`tests/ticket/commands.bakery.test.mjs` (6) · `bk-data` → pure cases `tests/ticket/presenter/bakery.test.mjs` (6),
feed cases `tests/ticket/bakery.test.mjs` (7), navigation cases `tests/ticket/state.test.mjs` (10) ·
`bk-transcript` → `tests/chat/repository.test.mjs` (8) · `bk-context-ui-io` context cases →
`tests/chat/model.test.mjs` (8) · `bakers-ask-parse`, `bk-prompt-parse`, parse cases of `bakers-ask` and
`bakers-ask-repository` → `tests/ask/model.test.mjs` (9; identical cases once) · `bakers-ask-engine` →
`tests/ask/engine.test.mjs` (9) · `bakers-ask-io` state cases → `tests/ask/state.test.mjs` (9) · `viewswitch`,
`runopen`, `top` command cases, `remote` `machineOf` cases → `tests/shell/state.bakery.test.mjs`,
`tests/ticket/state.test.mjs` (10) · `menu` → `tests/shell/view/menu.test.mjs` (10) · `metrics`, `rowgolden`
(+ `rowgolden.texts.mjs`), `since-vectors` (non-settings cases), `since` (cases without the chat view),
`summary` (glance cases) → `tests/chat/presenter/*.test.mjs`, `tests/chat/glance.test.mjs` (11; its `sinceCard` case,
`summary.test.mjs:292-330` → `tests/chat/view/since.test.mjs`, 11) ·
`resources-vectors` → `tests/resources/vectors.test.mjs` (11) · `bakers-ask-screen`, `bakers-ask` view cases →
`tests/ask/view/screen.test.mjs` (12) · `composer`, `cards`, `ctxview`, `bk-cliask`, `remote` →
`tests/chat/view/*.test.mjs` (13) · `chat`, `since` chat cases → `tests/chat/view/chat.test.mjs` (14) ·
`resources`, `resources-{doc-kinds,height,perf,polish,progressive}` → `tests/resources/*.test.mjs` (15) ·
`settings`, `phone`, settings cases of `summary` and `since-vectors` → `tests/shell/view/settings.test.mjs`,
`tests/phone/section.test.mjs` (16) · `overview`, `ticket-page`, `ticketdoc` → `tests/ticket/view/*.test.mjs`,
`tests/ticket/presenter/doc.test.mjs` (17) · `palette`, `bakers-switcher` → `tests/ticket/view/{palette,
switcher}.test.mjs` (18) · `top` (render cases; the Projects case `top.test.mjs:519-545` → `tests/project/view/groups.test.mjs`, 17), `side-marks`, `space-drag`, `edge` → `tests/shell/view/{top,side}.test.mjs`,
`tests/shell/presenter/side.test.mjs` (19) · `skeleton` layout and key cases → `tests/bakery/layout.test.ts` (20;
its render cases stay in `tests-bakery/` until Task 21) · fixtures
`tests-bakery/fixtures/flockbook-swift-tests/**` → `tests/fixtures/flockbook-swift-tests/**` (4).

A copied test changes only: import paths, `new X(cx)` → `const x = new X(); x.init(props(), cx)`, reads of
moved shared data through the new accessor, seeds and reads of the ticket content keys (`bakers.tickets`,
`bakers.tickets.all`, `bakers.chat.log`, `bakers.ticket.doc`) through `seedFeed`, `seedChatLog`, `seedDoc` and `feedOf`,
`chatLogOf`, `docOf` (Task 1; Task 22 changes only those helpers), in write assertions the tool name `tool_api__bakers_<x>` →
`bakers_<x>` (correction 7; payload, order and error text stay), and assertions that only name a route:
`mod: "bakery"` → `"bakers"`, a legacy view name → its M1 route, a menu item's `act` → its action id (as Tasks
14-16 and 19 did). It is split by the functions it imports when its file splits.

## Global Constraints

- **1:1.** "Bakery must keep looking and working exactly as it does today." The reference states: "the 1:1
  screenshots taken today (Tickets, ticket page, Run as chat and terminal, Asks, cmd-K palette, Needs you,
  settings, switcher) stay the reference."
- **Port edits.** A port may change only: import paths; `constructor(cx)` → `init(_props, cx)`;
  `openOverlay({ mod: "bakery", … })` → `openRoute(route, params, extra)` or `openLayout`; reads of another
  module's data through its public parts; a write through the shared `ticket/commands.js` function with the
  caller's `WHAT` words (correction 7); comment wording that would name a module in the framework; typedef
  locations; splitting a file along M4. A changed condition, default, string, style value, order or timer is a
  finding: stop and report it to the controller, never fix it in passing (also for bugs found in legacy code).
- **Reads.** "Only through JSON:API with the CLI's token (`bakers auth token`; `bakers dropsh` for an older
  CLI), as `mods/bakers/core/api.js` does." It "applies to bakers entity reads; terminals, transcripts and local
  config keep their own channels."
- **Writes.** "Through `bakers tools` from one commands file, as `mods/bakers/ticket/commands.js` does." One
  function per write, shared by the reference, the Bakery and the Asks (decision 2): the same payloads, order and
  error text as today; the tool name is the plain `bakers_*`, the CLI's alias of `tool_api__bakers_*`.
- **Licence.** Flockbook's MIT notice (Copyright (c) 2026 Minchen Lee) stays with the vendored code:
  `mods/bakery/LICENSE` until Task 21, `mods/bakers/LICENSE-flockbook` from Task 4 on.
- **Text.** Plain dash "-" in code, comments and docs, never the em dash.
- **Dependencies.** No new npm dependency.
- **Legacy frozen.** From Task 4 to Task 19, `git diff --stat $BASE -- mods/bakery mods/bakers-ask
  mods/bakers-switcher layouts tests-bakery` prints nothing (`$BASE` = HEAD before the task). Bakery keeps
  running from the installed layout through Task 19 because nothing it loads changes.
- **Duplication is mandated** until Task 21: the legacy code and `tests-bakery` stay beside the ported code and tests,
  verbatim (correction 1; a port merges nothing). A reviewer does not flag it; the duplicates inside `mods/bakers` are
  follow-ups after Task 21 (named in Tasks 11, 18 and 21).
- **Snapshots** are written once and never updated with `-u`, except where a task says so.
- **Never** run the installer, never touch `~/.config/herdr-app`, never call the real bakers API or CLI, except
  in the two live checks: Task 18 Step 0 and Task 20 Step 5 are controller steps that run without asking again
  (decision 3).
- **Every task ends with CHECKS and SHUFFLE green, then one commit** (Task 6: two, the bug fix first; Task 20 is also
  pushed to PR #32 by the controller, Step 4a;
  Conventional Commits, the subject given in the task, ending with the trailer):
  `git commit -m "<subject>" -m "Claude-Session: https://claude.ai/code/session_01MAQeEkuGbWx6ZtePyfxrzu"`.

**CHECKS** (each must exit 0):

```bash
bun run test          # both runs while tests-bakery exists; last line: coverage: lines >= 92.00 %, functions >= 90.00 %
bun run lint
bun run format:check
bun run typecheck
bun run hygiene
```

A new file under `mods/` must be loaded by a test in the same commit (coverage `notMeasured`).

**SHUFFLE** (run with bash; zsh does not split words). Every seed prints `0 fail`:

```bash
shuffle() { python3 -c "import sys,random; l=sys.stdin.read().split(); random.seed($1); random.shuffle(l); print(' '.join('./'+x for x in l))"; }
for seed in 1 2 3 4; do
  [ -d tests-bakery ] && bun test --preload ./tests-bakery/setup.mjs $(ls tests-bakery/*.test.mjs | shuffle $seed) | tail -3
  bun test $(find tests -name '*.test.ts' -o -name '*.test.mjs' | sort | shuffle $seed) | tail -3
done
```

## Review Focus

1. **An upgrade with a customised Bakery layout or keys** (a resized sidebar, cmd-K bound elsewhere, a chord of
   their own on `mod.open:bakers-switcher`, a cloned layout): after install the Bakery still opens, the person's
   changes stay, their chords reach the new targets, a changed key is reported. Tests in Task 20.
2. **One key, several live copies** (top bar, palette, switcher, chat all mod `bakers`): ctrl-` and cmd-K act
   once, not twice. Test in Task 10.
3. **The switcher and the keyboard:** a second ctrl-tab moves and never opens a second switcher; Esc and a
   landing give the keyboard back to Herdr. Tests in Task 18, live check in Task 20.
4. **bakers offline or a refused token:** within a session the Tickets screen, sidebar and switcher keep the last
   rows and show the error, also after ticket content moves to memory; after a Herdr start they show today's
   no-rows texts until a load succeeds (decision 1). Tests in Tasks 7 and 22.
5. **A two-step write fails half-way** (comment posted, unfreeze failed): the Asks card stays, shows the error and
   is not hidden; a retry posts no second comment silently. Tests in Tasks 6 and 12.

---

### Task 1: Extend the common test harness

Depends on: -

**Files:**
- Modify: `tests/harness.ts`
- Create: `tests/fixtures/bakery.ts`, `tests/harness-bakery.test.ts`

**Interfaces:**
- Consumes: `tests-bakery/stub/herdr.mjs`, `stub/ui.mjs`, `fake-cx.mjs`, `fixtures.mjs`, `bakers-world.mjs` as the
  behaviour to reproduce.
- Produces (`tests/harness.ts`):
  - `env` gains `agents: any[]`, `appHome: string` (default `"/home/dev/.config/herdr-app"`), `home` (default
    `"/home/dev"`), `window` (default `{ platform: "macos", titlebar: "none", buttons: false, maximized: false,
    fullscreen: false, active: true }`), `settings` (`{ zoom: 1 }`), `places: Record<string, any>`,
    `readText: ((p) => any) | null`, `writeText: ((p, text, expected) => any) | null`, `themePrefix: string`
    (`""`), `log: { run, exec, notify, shared, overlays, shown, order, writes, closed }` (one object for the
    process; `reset()` gives its fields new arrays).
  - herdr mock gains `agents`, `appHome`, `setAgentOrder`, `watchFolder` (never resolves), `writeTextFile`,
    `pickFolder` (null), `playSound` (null); `home`, `window`, `settings` read `env`; `readTextFile` uses
    `env.readText` when set; `openOverlay` puts a keyed window where that key's window was (`env.places`,
    `log.shown`); `theme()` answers `${env.themePrefix}${token}`; every call also lands in `env.log` in the
    legacy stub's shape (`log.exec` entries `[cmd, args, opts]`, an `hc(args)` call as `["hc", args, undefined]`).
  - `deliver(command: string): void`: resolves every `nextCommand()` waiting now (each copy gets each key);
    `nextCommand()` still serves `env.commands` first.
  - gpui-base gains `Scrollbar.vertical()`, `v_virtual_list(id, n, sizes, key, render)` (kind
    `"v_virtual_list"`, `arg` the five fields), `VirtualListScrollHandle.new()` (pushes `["scroll_to_item", i, s]`
    and `["bottom"]` into `scrolls`).
  - `El` getters for the legacy tests: `tag` (div `div`, svg `svg`, image `image`, v_flex `v`, h_flex `h`,
    markdown `md`, Input `input`, Textarea `ta`, v_virtual_list `vl`, Scrollbar `sb`), `kids` (= `nodes`), `_a`
    (each non-handler call's last arguments, one argument unwrapped; plus `path` of svg and image, `id` and
    `text` of markdown, `state` of Input), `_h` (last handler of each `on_*` and `hover`; a right-button
    `on_mouse_down` as `on_mouse_down_right`; `on_action:<name>`), `_args` (`arg` of a virtual list), `track`
    (the `track_scroll` argument).
  - `InputStub` gains `_h` (= `handlers`) and `replace(x)` (appends).
  - exports `made: { textarea: number }` (never reset), `scrolls: any[]` (never reset), `let lastList`.
- Produces (`tests/fixtures/bakery.ts`): `fake` (is `env`), `log` (is `env.log`), `reset()` (harness `reset()`,
  then the legacy defaults: `home "/home/test"`, `appHome "/home/test/.config/herdr-app"`, `themePrefix "#"`,
  `exec` answering `{ code: 127, stdout: "", stderr: "no exec in tests" }`, `hc` through `env.exec("hc", args)`,
  and every field a test added to `fake` deleted), `byId(el, id)`, `textOf(el)`, `fakeCx()` (as
  `fake-cx.mjs`), `made`, `lastList` (live re-export), `calls` (= `scrolls`), `world(route, other?)`
  (calls `_resetForTests()` of all three `api.js` copies, `mods/bakers/core/api.js`, `mods/bakery/bk/api.js` and
  `mods/bakers-ask/api.js`, as `tests-bakery/bakers-world.mjs:28-31` does, because the legacy readers run in the same
  process and `bk/api.js` keeps a module-level session; then installs its `fetch`; Task 21 drops the two legacy
  resets) and `unworld()` (restores the harness's own `fetch` stub, `harness.ts:288`, captured when the fixture
  loads, not the real `fetch`), `seedFeed(which: "mine" | "all", data | undefined)` (sets
  `env.shared["bakers.tickets"]` or `["bakers.tickets.all"]`; `undefined` deletes), `seedChatLog(record | null)`
  (`bakers.chat.log`), `seedDoc(doc)` (`bakers.ticket.doc`) and their readers `feedOf(which)`, `chatLogOf()`,
  `docOf()`: the only way a copied test seeds or reads ticket content, shared until Task 22 changes only these
  helpers; `res`, `refused`, `decoded`, `agent`, `space`.

**Tests (first):** `tests/harness-bakery.test.ts`
- `fake is the harness env and log records what legacy tests read`: `fake === env`; after the herdr mock's
  `run("tab.select", { id: "x" })`, `log.run` equals `[["tab.select", { id: "x" }]]` and `env.calls` has `fn: "run"`.
- `reset clears every field a test added to fake`: `fake.sendResult = 1; reset(); "sendResult" in fake === false`.
- `an element shows the legacy stub's view`: `div().id("x").w(10).on_click(f).child("a")` gives `tag "div"`,
  `kids ["a"]`, `_a.id "x"`, `_a.w 10`, `_h.on_click f`; `svg("p.svg")._a.path "p.svg"`;
  `TextView.markdown("m", "t")` gives `tag "md"`, `_a.text "t"`; `h_flex().on_mouse_down("right", f)
  ._h.on_mouse_down_right === f`; `v_virtual_list("l", 3, s, k, r)` is `lastList`, `tag "vl"`, `_args.n 3`.
- `a keyed window opens where that key's window was`: two opens with `key: "k"` at `{1,2}` then `{9,9}` →
  `log.shown[1].at` equals `{ x: 1, y: 2 }`.
- `deliver hands one key command to every waiting copy`: two pending `nextCommand()` both resolve `"x"`; a queued
  `env.commands` entry is served before.
- `the theme answers token names, with the legacy # prefix after the Bakery reset`.
- `world resets all three api caches and unworld restores the harness's fetch`: a token cached by a `bk/api.js` call
  and by a `bakers-ask/api.js` call in one test is gone in the next after `world()`; after `unworld()`,
  `globalThis.fetch` is the harness stub (a call lands in `env.calls` with `fn: "fetch"`).
- `seedFeed, seedChatLog and seedDoc write the shared keys the legacy code reads, and feedOf, chatLogOf and docOf
  read them back; seedFeed("mine", undefined) deletes the key`.
- `every name a mods/bakers file imports from gpui-kit or gpui-base is one that module exports` (from
  `tests-bakery/imports.test.mjs`, reading the `declare module` blocks of `types/gpui-kit.d.ts`).

**Same look and behaviour:** test-only. The reference suite must not change: `git diff --exit-code
tests/__snapshots__` and the same pass count as before plus the new tests. Visible states changed: none.

**architecture.test.ts:** none.

- [ ] Step 1: Write `tests/harness-bakery.test.ts` as above.
- [ ] Step 2: Run `bun test tests/harness-bakery.test.ts`. Expected: FAIL (`deliver` is not exported, `_a` is
  undefined).
- [ ] Step 3: Extend `tests/harness.ts` and create `tests/fixtures/bakery.ts` per Interfaces.
- [ ] Step 4: Run `bun test tests/harness-bakery.test.ts` → PASS; `bun test` → same reference results.
- [ ] Step 5: CHECKS, SHUFFLE.
- [ ] Step 6: Commit `test(harness): one harness runs the Bakery code and the reference tests`.

### Task 2: Capture contracts and visual baselines

Depends on: 1

**Files:**
- Modify: `scripts/layout.js` (`BAKERY_ROUTES`), `scripts/check/coverage.ts`, `tests/coverage.test.ts`
- Create: `tests/bakery/scenes.ts`, `tests/bakery/normalise.ts`, `tests/bakery/screens.test.ts`,
  `tests/bakery/flows.test.ts`, `tests/bakery/layout.test.ts`

**Interfaces:**
- Produces:
  - `scripts/layout.js`: `export const BAKERY_ROUTES: Record<string, string>`, the 14 rows of M1.
  - `tests/bakery/scenes.ts`: `T0 = Date.UTC(2026, 11, 1, 10)`; `FEED_MINE`, `FEED_ALL`, `FEED_ERROR`, `ERR`;
    `SCENES: Scene[]` with
    `Scene = { name, key: string /* M1 legacy key */, props?: object, setup(): void, needs?: string[] }`;
    `renderLegacy(scene): Promise<El>` (mounts `mods/bakery/main.js`, `mods/bakers-ask/main.js` or
    `mods/bakers-switcher/main.js` default class with `env.props = { view, ...props }`, `await flush()`,
    `render`); `renderRoute(scene): Promise<El>` (mounts `mods/bakers/main.js` with `{ view: BAKERY_ROUTES[key],
    ...props }`); `modernReady(scene): boolean` (`viewOf` finds the scene's route and every route in `needs`).
  - `tests/bakery/normalise.ts`:
    - `expand(tree: El): El`: a copy in which each `v_virtual_list` element, while its raw `key` and `render`
      callbacks still exist, becomes an element of the same kind with `arg` `{ id, n, sizes, keys }`
      (`keys[i] = key(i)`) and as nodes the rows `render({ start: 0, end: n })` returns, expanded in turn.
    - `normalise(value)`: rewrites `mods/bakery/icons/` → `mods/bakers/ui/icons/flockbook/`,
      `mods/bakers-ask/icons/` → `mods/bakers/ask/icons/`, overlay specs and layout blocks
      `{ mod: "bakery"|"bakers-ask"|"bakers-switcher", props: { view } }` →
      `{ mod: "bakers", props: { view: BAKERY_ROUTES[...] } }`, `run("mod.open", { name: "bakers-switcher" })` and
      the new side's switcher `openOverlay` → one form, `{ overlay: "ticket.switcher" }`, without `kind`, `width` or
      `height` (the legacy call carries none, `mods/bakers-switcher/mod.json` holds the size; Task 18's `switcher-keys`
      test asserts kind K and the size), menu items' `act` names → M4 action ids (Task 10), and in bakers `tools`
      calls the tool name `tool_api__bakers_<x>` → `bakers_<x>` (the CLI alias, correction 7; the `--data` JSON,
      the call order and every error text are compared as they are).
    - `snapshot(tree: El): unknown` = `normalise(serialise(expand(tree)))`, in this order: `serialise` turns
      functions into `"[fn]"` (`tests/golden.ts:13`), so rows must be drawn before it runs.
    - `effects(calls)`: the normalised `run`, `setShared`, `openOverlay`, `closeOverlay`, `notify` and bakers
      `tools` calls, without the keys `bakery.command`, `*.at`, `*.loading.*`.
  - `coverage.ts` `totals(lcov)`: a file present in several records counts once: lines = distinct `DA` lines,
    hit if any record hits them; functions = the record's highest `FNF`/`FNH`.
- Fixture rows (`FEED_MINE`, scope `mine`, `me: { uuid: "u-me" }`, `at: T0 - 60_000`, `error: null`):

  | identifier | title | state | project | attention | run | branch |
  |---|---|---|---|---|---|---|
  | HERDRAPP-41 | Answer the CI question | working | `p-app` herdr-app | question | #7 running since T0-1 h, claude | herdrapp-41 |
  | HERDRAPP-42 | Plan the release | plan | `p-app` | plan_ready | - | herdrapp-42 |
  | HERDRAPP-43 | Port the chat | working | `p-app` | - | #9 running since T0-10 min | herdrapp-43 |
  | HERDRAPP-44 | Tidy the README | qualification | `p-app` | - | - | - |
  | SHOP-12 | Review checkout | review | `p-shop` shop | review | - | shop-12 |

  `FEED_ALL` = the same plus `SHOP-13 "Someone else's ticket"` working in `p-shop`. `FEED_ERROR` = `{ rows: [], at: T0,
  error: ERR }`, `ERR = "bakers offline: the bakers CLI was not found"` (`core/cli.js:71`): exactly what a refresh
  stores when its first load fails (`bk/data.js:118-124`; no `me`, no `scope`). Terminals
  `t7` (labels `bakers.ticket: HERDRAPP-41`, `bakers.run: 7`, status blocked) and `t9` (HERDRAPP-43, working). Space `sp1`
  "app" active with tabs `tb1` (t7, active), `tb2` (t9), `tb3` (a shell, no agent); space `sp2` "shop". Clock
  `setSystemTime(T0)`. Config file absent. The helper answers `feed` for `t7` with a user row "Run the tests",
  an assistant row "All 12 pass." holding a code block and a 2x2 table; `t7`'s screen is a Claude Code
  permission dialog "Do you want to run bun test?" with options "1. Yes" and "2. No"; HERDRAPP-41 has one
  `summary` comment (`### 🎯 Outcome`, `### ➡️ Next action`), one `qualification` comment (AC-1, AC-2) and one
  question comment.

**Tests (first):**
- `tests/bakery/screens.test.ts`, one test per scene: `expect(snapshot(await renderLegacy(s))).toMatchSnapshot()`;
  when `modernReady(s)`, also `toEqual` that against `snapshot(await renderRoute(s))`. Scenes: `top`,
  `top-sidebar`, `side`, `side-peek`, `tickets`, `tickets-all`, `tickets-project`, `head-ticket`, `head-run`,
  `head-ask`, `ticket-page`, `ticket-page-note`, `chat`, `chat-log`, `chat-no-helper`, `termbar`, `context`,
  `asks`, `asks-ticket`, `palette-root`, `palette-needs`, `palette-tickets`, `palette-ticket`, `palette-new`,
  `switcher`, `settings-bakers`, `settings-voice`, `settings-general`, `settings-phone`, `settings-updates`,
  `resources`, `menu-tab`; and the no-rows states Task 22 must keep: `tickets-loading`, `side-loading`,
  `switcher-loading`, `asks-loading` (no feed) and `tickets-error`, `side-error`, `switcher-error`, `asks-error`
  (`FEED_ERROR`).
  - `the chat snapshot holds its fixture rows`: `JSON.stringify(snapshot(chat))` contains "Run the tests",
    "All 12 pass.", the code block's text and the four table cells.
  - `a changed virtual-list row fails the comparison`: two trees whose `v_virtual_list` renders "ORIGINAL ROW"
    and "BROKEN ROW" give `snapshot(a)` not equal to `snapshot(b)`.
- `tests/bakery/flows.test.ts`, one test per flow; a flow is data: `{ name, scene: string | null, steps, needs }` (`scene: null` for a command flow: effects only, no render, so it never waits for the route that draws a screen), a step is
  `{ click: id }`, `{ key: [id, keystroke] }`, `{ modifiers: [id, mods] }` or `{ command: "<name>[:<arg>]" }`
  (legacy: `mods/bakery/top.js` `command`; new: `mods/bakers/shell/state.js` `dispatch`, Task 10). The legacy
  run's `effects()` → `toMatchSnapshot()`; when the new side is ready (`dispatch` exists, the scene's route when the flow has one, and every `needs` entry, a route
  or a `bakery.command` name, are registered; a command flow needs its command name and the route its effect opens,
  e.g. `settings` needs `settings` and `shell.settings`) → `toEqual`. Flows: every legacy command
  (`terminal` on a one-agent tab and on `tb3`, `actions`, `pal:needs`, `pal:tickets`, `pal:new`,
  `open:HERDRAPP-41`, `asks`, `needs`, `sidebar`, `overview`, `settings`, `resources` off and on,
  `text-smaller`, `text-larger`, `text-default`, `move-left`, `move-right`, `nosuch`); Tickets row click, scope
  All, project chip; head tab Run with a live terminal, with a herdr CLI run log, with no log (note "No run of
  this ticket left a log on this computer."), head tab Ask; palette Enter on a Needs you row, freeze, unfreeze,
  state, approve plan (HERDRAPP-42), cancel run, new ticket, cmd-K on a ticket row, Esc; switcher ctrl-held tab then ctrl release, Esc,
  Enter on a CLI run, cmd-shift-K stays open after release; top tab click, close, right-click menu, drag;
  sidebar space drag, Asks, Tickets, a project ticket's Run button, peek open and leave; Asks answer a question,
  answer failing at unfreeze, approve plan twice within 4 s, an agent option key; chat send, card approve;
  composer opens the context dialog; settings opened twice, choose `bakers_scope` All; Resources toggle; the CLI
  printing unreadable output for a palette state change, the palette's approve plan and an Asks answer (the shown
  error names `tool_api__bakers_ticket_transition`, `approve plan`, `tool_api__bakers_comment_create`). There are no
  card write flows: the chat cards send no ticket write (`cards.js:431` answers the agent through the helper).
- `tests/bakery/layout.test.ts`: `the Bakery layout's geometry` (the layout with every `content` replaced by
  `"<content>"` → `toMatchSnapshot()`: ids, order, sizes 56/100/250 (220-320), hidden flags, `window_drag` only
  on `top`, stack `screen` active `chat`, `tab-panes` padding 8 and pane style, `traffic_lights [18, 22]`,
  themes `flockbook-mac-light`/`flockbook-mac`); `the Bakery layout's blocks` (each block's `content` equals
  the literal list today); `the Bakery keys` (`layouts/bakery.keys.json` equals the literal bindings: 38 in `layout:bakery`, 2 in `mod:bakers-switcher`);
  `BAKERY_ROUTES covers every legacy view` (keys = `bakery:` + `VIEWS` of `mods/bakery/main.js` parsed from
  source, `bakers-ask:`, `bakers-switcher:`; routes unique).
- `tests/coverage.test.ts`: `a file in both reports counts its lines once: a line hit in either run is hit`.

**Same look and behaviour:** this task is the reference: every snapshot is taken from the legacy code, in the
harness's tree format. Visible states changed: none.

**architecture.test.ts:** none.

- [ ] Step 1: Write the coverage test; run `bun test tests/coverage.test.ts` → FAIL (counted twice).
- [ ] Step 2: Change `totals` → PASS.
- [ ] Step 3: Add `BAKERY_ROUTES`; write `scenes.ts`, `normalise.ts`, the three test files.
- [ ] Step 4: Run `bun test tests/bakery` twice: the first run writes the snapshots, the second passes against
  them; open `tests/bakery/__snapshots__/*.snap` and check each scene shows its fixture rows (no "Loading"), the
  `chat*` scenes their expanded list rows, and only the `*-loading` and `*-error` scenes the no-rows texts.
- [ ] Step 5: CHECKS, SHUFFLE.
- [ ] Step 6: Commit `test(bakery): pin the Bakery's routes, layout, keys, screens and flows`.

### Task 3: Architecture and registration contracts

Depends on: 2

**Files:**
- Modify: `tests/architecture.test.ts`, `tests/main.test.ts` (the route list), `mods/bakers/core/api.js:3` (comment only)
- Create: `tests/bakery/routes.test.ts`

**Interfaces:**
- Consumes: `BAKERY_ROUTES`.
- Produces: the rules every later task meets.
  - `MODULES` = `domain()` (every top-level directory that is not framework), no longer a constant.
  - `PLANNED = ["ask", "chat", "phone", "resources"]`: the name scan uses `domain() ∪ PLANNED`.
  - `UNREGISTERED: string[] = []`: modules that exist before their first route, each added by the task that
    creates the module and removed by the task that registers its first route (chat 8 → 13, ask 9 → 12,
    resources 11 → 15; Task 15 deletes the emptied constant). The route test keeps today's rule for every other
    module: `register.js` exists, defines at least one route, each named `<module>.` and reaching the router. A
    listed module may lack `register.js` or routes; a listed module that defines a route fails with
    `<m> has a route: remove it from UNREGISTERED`.
  - `tests/main.test.ts` (`:10-33` asserts the exact sorted list of all registered routes and mounts each): it keeps only
    the reference routes, dropping every id in `Object.values(BAKERY_ROUTES)` and the seven contribution routes of M1
    (`phone.section`, `chat.summary-settings`, `project.groups`, `chat.terminal-button`, `ticket.switcher-button`,
    `ask.side-item`, `ticket.side-item`, a literal list in the test), so the Bakery routes of Tasks 10-19 never change
    it; `tests/bakery/routes.test.ts` covers them.
  - The write rule: `/"(?:tool_api__)?bakers_[a-z]+_[a-z_]+"/` or an import of `core/cli.js` outside a
    `commands.js` is a write.

**Tests (first):**
- `tests/architecture.test.ts`: `the framework names no module, not even planned ones` (with `PLANNED`; fails on
  `core/api.js:3` "asks"); `a bakers tool name outside commands.js is a write; the setting bakers_scope is not`
  (unit check of the regex on `"tool_api__bakers_ticket_update"`, `"bakers_comment_create"`,
  `"bakers_scope"`); `every module but those in UNREGISTERED has register.js with a route`, and with a fixture
  list `["ticket"]` the stale-exception check fails (`ticket has a route: remove it from UNREGISTERED`).
- `tests/main.test.ts`: the existing route test, filtered: the asserted list stays today's 14 reference routes.
- `tests/bakery/routes.test.ts` (`every registered Bakery route mounts` is declared scaffolding: it loops over zero routes in
  Tasks 3-9 and goes live when Task 10 registers `shell.menu`; Task 19 adds `every route of BAKERY_ROUTES is registered`;
  a reviewer does not flag it as vacuous): `each Bakery route names a module`; `every registered Bakery route mounts through
  Bakers.init` (for each route with `viewOf(route)`: `mount(Bakers, { view: route, ...props })` renders without
  `"bakers: unknown view"` and the view class's constructor takes no argument).

**Same look and behaviour:** test and comment only (`tests/main.test.ts` changes only by the filter; its reference assertions stay). Visible states changed: none.

- [ ] Step 1: Write the tests; run `bun test tests/architecture.test.ts tests/bakery/routes.test.ts` → FAIL on
  `core/api.js:3 names ask`.
- [ ] Step 2: Reword `core/api.js:3` ("and gets a new one from the CLI" in place of "and asks the CLI"); change the
  rules and filter `tests/main.test.ts` per Interfaces → PASS.
- [ ] Step 3: CHECKS, SHUFFLE.
- [ ] Step 4: Commit `test(architecture): the rules know the Bakery's modules before they arrive`.

### Task 4: Shared visual primitives and assets

Depends on: 1, 3

**Files:**
- Create: `mods/bakers/LICENSE-flockbook`, `mods/bakers/ui/icons/flockbook/*.svg` (30, the legacy folder's count), `ui/motion.js`,
  `core/markdown/{blocks,measure}.js` (pure, correction 15), `ui/markdown/view.js` (draws),
  `ui/components/marks.js`
- Modify: `mods/bakers/ui/theme.js`, `tests/architecture.test.ts` (tops)
- Tests: M5 rows of Task 4; `tests/fixtures/flockbook-swift-tests/**`

**Interfaces:**
- Produces:
  - `ui/theme.js`: `flockIcon(name: string): string` → `"mods/bakers/ui/icons/flockbook/<name>.svg"`;
    `/** @typedef {Record<string, import("gpui-kit").Color>} Theme */`.
  - `ui/motion.js`: `SPIN_MS = 900`, `FADE = { duration: 180, easing: "ease-out" }`,
    `SPRING = { response: 320, damping: 0.82 }`, `Appear` (as `motion.js`).
  - `core/markdown/blocks.js`: `TABLE_SEP`, `tableStarts`, `tableCells`, `splitBlocks` (+ `CodeBlock`,
    `TableBlock`, `MdBlock` typedefs). Imports nothing.
  - `core/markdown/measure.js`: `READ_W = 760`, `GUTTER = 24`, `FS = 16`, `proseLines`, `cellLines`, `wrapLines`,
    `lineHeight`, `markdownHeight`, `tableCells`, `textWidth`, `colWidths`, `columnWidth` (+ `Span`). Imports only
    `./blocks.js`; module logic (`chat/presenter/estimate.js`, `resources/`) and `ui/markdown/view.js` import it.
  - `ui/markdown/view.js`: `splitBlocks`, `tableCells` (re-exported from `core/markdown/blocks.js`), `linkHref`,
    `linkedMarkdown`, `codeCopyText`, `codeMarkdown`, `codeBlockAt`, `markdownView`.
  - `ui/components/marks.js`: `RED`, `YELLOW`, `lightMark`, `labelChip`, `kindChip`, `mono`, `row`, `segmented`,
    `outline`.
  - Signatures unchanged from the M4 sources.

**Tests (first):** the copied M5 files of Task 4, plus `tests/ui/flockbook.test.ts`: `the Flockbook icons are the
Bakery's, byte for byte` (each file of `mods/bakery/icons/`, 30 today, listed from the folder and never counted by a literal, equals `mods/bakers/ui/icons/flockbook/<name>.svg`, and both folders hold the same names; Task 21 turns it into a literal list of the 30 names) and `LICENSE-flockbook is the
Bakery's MIT notice` (equals `mods/bakery/LICENSE`; Task 21 turns it into: names "Minchen Lee" and "MIT License").

**Same look and behaviour:** the copied tests' numeric goldens (line counts, heights, column widths) pass
unchanged against the new files; `diff -u` of each M4 pair shows only port edits. Visible states changed: none.

**architecture.test.ts:** tops list gains `"LICENSE-flockbook"`; the existing layer rules (core imports only core,
ui only core, form and ui; module logic no ui) hold `core/markdown/` and `ui/markdown/` apart.

**Duplication:** mandated until Task 21 (correction 1, Global Constraints): the code and tests copied here stay verbatim beside their legacy originals; nothing is merged or deduplicated, and a reviewer does not flag it.

- [ ] Step 1: Copy the tests and fixtures, retarget them; run `bun test tests/ui tests/core/markdown` → FAIL
  (modules not found).
- [ ] Step 2: Create the files per M4; reword comments that name `chat`, `ticket`, `ask`, `resources` or `phone`
  (`blocks.js:1`, `estimate.js:83,214,338`, `mdblocks.js:11-12,200`, `bk/ui.js:1,70,132`).
- [ ] Step 3: `bun test tests/ui tests/core/markdown tests/architecture.test.ts` → PASS.
- [ ] Step 4: CHECKS, SHUFFLE, legacy-frozen check.
- [ ] Step 5: Commit `refactor(ui): Flockbook icons, motion and Markdown in the framework`.

### Task 5: Generic helper and configuration plumbing

Depends on: 1, 3. Takes the terminal I/O from Astra's step 9 (correction 5): the ticket store (Task 7) already
reads the herdr CLI agents through it.

**Files:**
- Create: `mods/bakers/core/{helper,terminal,timing}.js`, `mods/bakers/shell/store.js`
- Tests: `tests/core/helper.test.ts`, `tests/shell/store.test.ts`, M5 rows of Task 5

**Interfaces:**
- Produces:
  - `core/helper.js`: `PROTOCOL = 1`, `sidecarPath(): string`, `cachePath(): string`,
    `parseAnswer(stdout: unknown): Answer`, `call(cmd: string, args?: string[]): Promise<Answer>`,
    `hasCommand(name: string): Promise<boolean>`, `forgetCommands(): void`;
    `Answer = { header, end, error: { code, message } | null, lines }`.
  - `core/terminal.js`: `isCli`, `cliAgents`, `cliStatus`, `read`, `screenMsg`, `probe`, `keys`, `sendText`
    (as `bakers-ask/io.js`), `loadCli(): Promise<void>` (as `bk/data.js`, keys `bakers.cli`, `bakers.cli.at`).
  - `core/timing.js`: `now`, `timingOn`, `loadTiming`, `record`, `flush`.
  - `shell/store.js` (public; corrections 3, 4): `config.js` without `textScale` and `stepTextSize`, values
    unchanged: `KEY_CONFIG = "bakery.config"`, `KEY_UPDATE = "bakery.update"`, `KEY_UPDATE_AT =
    "bakery.update.at"`, `KEY_UPDATE_SEEN = "bakery.update.seen"`, `DEFAULTS` and `CHOICES` (with the literals
    `remote_helper: "ask"` and `["ask", "never"]`), `configPath()`, `parseConfig(text)`, `setting(key)`,
    `configBad()`, `loadConfig(): Promise<ConfigState>`, `setSetting(key, value): Promise<boolean>` (on
    `check_updates`: clears `KEY_UPDATE_AT` and `KEY_UPDATE`, then awaits `pollUpdate()` when on, as
    `config.js:118-122`), `pollUpdate(now?)`, `updateShown()`, `updateDot()`, `updateSeen()`,
    `dismissUpdate()`; `sidecar.updateCheck(dismiss?)` becomes its private `updateCheck` over
    `core/helper.js` `call("update-check", …)`. Imports only `herdr` and `core/`. Every other module reads
    settings from here (Tasks 7, 8, 10, 11, 13, 16).

**Tests (first):**
- `tests/core/helper.test.ts`: `call runs the helper with --home last`
  (`call("feed", ["--terminal", "t7"])` → exec `"/home/dev/.config/herdr-app/flockbook/bin/flockbook-modfeed"`,
  `["feed", "--terminal", "t7", "--home", "/home/dev/.config/herdr-app"]`); `an answer without header or end is
  the error "The Flockbook sidecar did not answer: <stderr>"`; `exit 127 is no-sidecar`; `another protocol says
  both numbers` ("The sidecar speaks protocol 2; this mod needs 1. Update both together."); `hasCommand asks
  version once and asks again after a failure`; parity `each answer equals mods/bakery/sidecar.js call's`
  (table of stdout/exit/throw cases; snapshot + `toEqual`).
- `tests/shell/store.test.ts`: parity with `mods/bakery/config.js` (same `log.writes`, `log.shared`, `log.exec`,
  return values) over: no file, not JSON, unknown fields kept on write, `writeTextFile` rejecting a stale
  snapshot, `check_updates` change clearing `bakery.update` and `bakery.update.at`, `pollUpdate` within and after
  an hour, dismissed, the dot before and after `updateSeen`; and `remote_helper keeps the literal "ask"`
  (`DEFAULTS.remote_helper === "ask"`, `CHOICES.remote_helper` equals `["ask", "never"]`, `setting
  ("remote_helper")` is `"ask"` without a file); `turning check_updates on asks the helper before setSetting
  returns` (when `setSetting("check_updates", true)` resolves, `log.exec` holds the `update-check` call and
  `bakery.update` holds its `update` line).
- Copied: `bk-api` (against `core/api.js`, `core/cli.js`, `core/jsonapi.js`), `timing`, the io cases of
  `bakers-ask-io` and `bk-context-ui-io`.

**Same look and behaviour:** parity tests above; the helper's error texts are byte-identical. Visible states
changed: none.

**architecture.test.ts:** none: `shell/store.js` imports only core, and the framework-name scan, unchanged and
with `PLANNED`, passes because the schema is module code and `core/helper.js`'s comment is reworded.

**Duplication:** mandated until Task 21 (correction 1, Global Constraints): the code and tests copied here stay verbatim beside their legacy originals; nothing is merged or deduplicated, and a reviewer does not flag it.

- [ ] Step 1: Write and copy the tests → FAIL.
- [ ] Step 2: Create the files per M4; reword `sidecar.js:66` ("A failed ask is asked again next time") in
  `core/helper.js`, e.g. "A failed lookup is tried again next time", and the comment `bk/data.js:130-131` ("matched to a ticket by the worktree folder") that comes with `loadCli` into `core/terminal.js`, e.g. "matched to its run by the worktree folder" → PASS.
- [ ] Step 3: CHECKS, SHUFFLE, legacy-frozen check.
- [ ] Step 4: Commit `refactor(core): helper transport, terminal I/O and timing in the framework, settings in the
  shell`.

### Task 6: Bakery ticket reads and model; the shared ticket writes

Depends on: 1, 3

**Files:**
- Modify: `mods/bakers/core/cli.js` (`call` gains `what`),
  `mods/bakers/ticket/{repository,commands,model,register}.js`, `tests/harness.ts` (`cli()` guard),
  `tests/core/cli.test.ts`; the tests that mock `bakers_comment_publish`: `tests/ticket/{writes,form}.test.ts`,
  `tests/ticket/view/{dialog-create,dialog-freeze,dialog-run,dialog-section,dialog-state,label-picker,panel}.test.ts`,
  `tests/ui/menu.test.ts`
- Create: `mods/bakers/ticket/presenter/bakery.js`, `tests/fixtures/bakers-tools.ts`,
  `tests/ticket/tool-names.test.ts`
- Tests: M5 rows of Task 6, `tests/ticket/bakery-parity.test.ts`

**Interfaces:**
- Produces:
  - `ticket/repository.js`: `export { me }` (from `core/api.js`); `bakeryTickets(mine: boolean, owner: string |
    null): Promise<any[]>`; `bakeryRuns(owner: string | null): Promise<any[]>`; `bakeryTicket(identifier):
    Promise<{ identifier, title, state, url, description, branch_name, type, recipe, assignee }>`;
    `bakeryComments(identifier: string, types: string[], newest: number): Promise<{ id, type, body, created,
    author }[]>`. Values from `bk/repository.js`: fields lists, `ALL_LIMIT = 100`, mine `limit: 50, all: true`,
    sort `-changed`, comments sort `-created,-drupal_internal__id`, the `IS NULL` read for `comment`.
  - `core/cli.js`: `call(tool: string, args?: Record<string, unknown>, what?: string)`: `what` (default `tool`) is
    the `run()` label, so it lands in `BakersError.tool` and in "bakers returned unreadable output for <what>".
    Nothing else in `cli.js` changes.
  - `ticket/commands.js`, one sender per write, each with an optional last `what` passed to `call`:

    | Function | Tool | Args |
    |---|---|---|
    | `publish(ticket, type, body, what?)` | `bakers_comment_create` (was `bakers_comment_publish`) | `{ ticket, type, body }` |
    | `comment(ticket, body, what?)` | through `publish` | `{ ticket, type: "comment", body }` |
    | `transition(ticket, state, what?)` | `bakers_ticket_transition` | `{ ticket, state }` |
    | `setFrozen(ticket, frozen, what?)` | `bakers_ticket_update` | `{ ticket, frozen }` |
    | `cancelRun(ticket, reason, what?)` | `bakers_run_cancel` | `{ ticket, reason }` |
    | `create(fields, what?)` | `bakers_ticket_create` | `fields` as given (the Bakery: `{ title, workflow: "bb_work", project }`) |
    | `answered(ticket, what?)` (new) | `bakers_ticket_update`, one call | `{ ticket, labels_remove: ["Question"], frozen: false }` |
    | `answer(ticket, body, what?: { comment?, update? })` (new) | `comment(ticket, body, what?.comment)` awaited; if it rejects, the rejection propagates and `answered` is not sent; then `answered(ticket, what?.update)`, whose rejection propagates | as above |

    `answer` and `answered` do not refresh the reference store (as `bk/commands.js`; unlike `labels()`); neither
    retries. `describe`, `edit`, `setConductor`, `classify` and `labels` stay as they are.
    `WHAT`, each caller's words as it showed them before (Astra's table):
    `{ bakery: { transition: "tool_api__bakers_ticket_transition", approvePlan: "approve plan", setFrozen:
    "tool_api__bakers_ticket_update", cancelRun: "tool_api__bakers_run_cancel", create:
    "tool_api__bakers_ticket_create", answer: { comment: "answer", update: "unfreeze" } }, asks: { approvePlan:
    "tool_api__bakers_ticket_transition", answer: { comment: "tool_api__bakers_comment_create", update:
    "tool_api__bakers_ticket_update" } } }`. It lives in `commands.js` so the write rule (Task 3) stays strict.
  - `ticket/model.js`: typedefs `BakeryRow`, `BakeryRun`, `BakeryData`, `RunTerminal`, `CliAgent`, `Detail`
    (from `bakery/types.js`, `bakers-ask/types.js`); `bakeryRun(r): BakeryRun`; `bakeryRow(t, run): BakeryRow`
    (`terminal: null`), the mapping of `bk/data.js:79-104`.
  - `ticket/presenter/bakery.js`: `ATTENTION_TEXT`, `turnWaits(r)`, `rank(r)`, `light(r)`, `why(r)`,
    `runLine(r)`.
  - `ticket/register.js`: actions `ticket.answer` `(ticket, body, by: "bakery" | "asks")` →
    `answer(ticket, body, WHAT[by].answer)`; `ticket.approvePlan` `(ticket, by)` → `transition(ticket, "working",
    WHAT[by].approvePlan)`. Only the Asks screen calls them, with `"asks"` (Tasks 9, 12). The Bakery's chat cards send no
    ticket write (they answer the agent through the helper, `cards.js:431`; `actions.answer` has no caller in
    `mods/bakery`), so `WHAT.bakery.answer` exists for the parity of `bk/commands.js` only; the Bakery palette, in this
    module, calls `transition(id, "working", WHAT.bakery.approvePlan)` and the other functions with `WHAT.bakery`
    directly (Task 18).
  - `tests/fixtures/bakers-tools.ts`: `SERVER_TOOLS`, the 43 `bakers_*` tool ids of bakers-build
    `config/sync/mcp_server_tool_bridge.mcp_tool_config.bakers_*.yml` at commit a4cb9810 (2026-12-01), as a
    literal list with that source in a comment (no read of `~/Projects/bakers-build` at test time).
  - `tests/harness.ts` `cli(replies)`: throws `cli(): <tool> is not a bakers server tool` for a reply key that is
    not in `SERVER_TOOLS` (with the `tool_api__` prefix removed), so a mock of a tool the server lacks fails.

**Tests (first):**
- `tests/ticket/writes.test.ts` (mocks now `bakers_comment_create`): `publish posts through bakers_comment_create,
  the server's comment tool`; `comment is a publish of type comment`.
- `tests/core/cli.test.ts`: `what names a failed call` (unreadable stdout → message "bakers returned unreadable
  output for approve plan" and `tool` `"approve plan"` with `what`; the tool name without it).
- `tests/ticket/tool-names.test.ts`: `every bakers tool mods/bakers sends is one the server defines` (each
  `/"(?:tool_api__)?(bakers_[a-z_]+)"/` literal in `mods/bakers/**/commands.js`, group 1, is in `SERVER_TOOLS`;
  with today's `publish()` it fails on `bakers_comment_publish`); `cli() refuses a reply for a tool the server
  lacks`.
- Copied: `bk-repository`, the read cases of `bakers-ask-repository`, `bk-commands`, `bakers-ask-commands` (tool
  names per the M5 rule, payloads and order unchanged), the pure cases of `bk-data`.
- `tests/ticket/bakery-parity.test.ts`: `every Bakery read sends the request it sent before` (for each read with
  fixed args, `fetched()` equals that of `bk/repository.js`; `bakeryComments(id, ["question"], 5)` also equals
  `bakers-ask/repository.js comments(id, "question", 5)` except the missing-ticket check, which reads the ticket
  with type and recipe); `every Bakery and Asks write sends what it sent before` (each `bk/commands.js` and
  `bakers-ask/commands.js` function against its shared call with the caller's `WHAT`: `tools()` equal after the
  M5 tool-name rule, same `--data` JSON, same order); `every write fails with the words it failed with before`
  (for each pair, the CLI answering unreadable stdout, a refusal `{"error":{"message":"Ticket X is closed and can
  no longer be changed."}}` and exit 127: `message` and `tool` of the `BakersError` equal the legacy function's;
  e.g. unreadable output gives "bakers returned unreadable output for approve plan" for the Bakery's approve and
  "… for tool_api__bakers_ticket_transition" for the Asks' approve); `bakeryRow maps a ticket as bk/data load
  did`; `rank, light, why and runLine equal bk/data's for every fixture row`.
- `answer: a refused comment sends no update`; `answer: a failed unfreeze after the posted comment rejects with the
  CLI's message, posts no second comment and names unfreeze for the Bakery, tool_api__bakers_ticket_update for the
  Asks` (Review Focus 5); `answered sends both fields in one call`.

**Same look and behaviour:** the parity tests. Visible states changed: none for the Bakery and the Asks (same
payloads, order and error words; the tool name differs only by the CLI's alias). The reference mod's comments,
which failed against the server with an unknown tool, now post (a bug fix, its own commit).

**architecture.test.ts:** none.

**Duplication:** mandated until Task 21 (correction 1, Global Constraints): the code and tests copied here stay verbatim beside their legacy originals; nothing is merged or deduplicated, and a reviewer does not flag it.

- [ ] Step 1: Write `tool-names.test.ts` and the `cli()` guard; run `bun test tests/ticket tests/ui/menu.test.ts`
  → FAIL on `bakers_comment_publish` (source and mocks).
- [ ] Step 2: `publish()` sends `bakers_comment_create`; rename the mocks in the files listed → PASS; CHECKS,
  SHUFFLE; commit `fix(ticket): comments go through bakers_comment_create, the tool the server defines`.
- [ ] Step 3: Write and copy the remaining tests → FAIL.
- [ ] Step 4: Add `what`, `answered`, `answer`, `WHAT`, the reads, typedefs, presenter and actions → PASS.
- [ ] Step 5: CHECKS, SHUFFLE, legacy-frozen check.
- [ ] Step 6: Commit `refactor(ticket): the Bakery's reads and row rules in the ticket module, its writes shared`.

### Task 7: Scoped Bakery ticket store

Depends on: 5, 6

**Files:**
- Create: `mods/bakers/ticket/bakery.js`
- Modify: `mods/bakers/ticket/store.js` (one line), `ticket/presenter/bakery.js` (`cliOf`)
- Tests: `tests/ticket/bakery.test.mjs`, parity in `tests/ticket/bakery-parity.test.ts`

**Interfaces:**
- Consumes: Task 6 reads, `bakeryRow`; `shell/store.js` `setting`; `core/terminal.js` `cliAgents`.
- Produces (`import { bakery } from "../ticket/store.js"`; `store.js` adds `export * as bakery from
  "./bakery.js";`): `KEY = "bakers.tickets"`, `KEY_ALL = "bakers.tickets.all"`, `KEY_SCOPE = "bakers.scope"`,
  `KEY_PROJECT = "bakery.tickets.project"`, `scope(): "mine" | "all"`, `data(which?): BakeryData | null`,
  `load(which?)`, `refresh(force?, which?)` (lock `bakers.tickets.loading.<which>`, `EVERY_MS = 20000`,
  `STALE_LOCK_MS = 15000`), `setScope(s)`, `findRow(id)`, `rows({ project, which }?)`, `projects(which?)`,
  `runTerminalOf(identifier)`, `comments(ticket, type?, newest = 5): Promise<{ comments }>` (`bakeryComments(ticket, type ? [type] : [], newest)`; the Asks pass 5 for a question and 1 for a plan or summary, `bakers-ask/main.js:341`),
  `_resetMeForTests()`. `ticket/presenter/bakery.js` gains `cliOf(r)`. The old shared schema is the store's
  schema until Task 22; it is also the compatibility feed the installed legacy Asks and switcher read until
  Task 21 retires them.

**Tests (first):** copied feed cases of `bk-data`; parity `refresh writes the same shared feed as bk/data.js` for
mine, all, an empty mine (no runs read), a held lock, a refused token (`refused(401, …)`); `a failed refresh keeps
the last rows and sets the error` (Review Focus 4); `comments(id, "question", 1)` reads with `newest` 1 and `comments(id)` with 5, as
`bk/data.js:421-422`. Its parity snapshot of `log.shared` holds the feed writes that Task 22 removes; Task 22 updates it.

**Same look and behaviour:** parity over `log.shared`. Visible states changed: none.

**architecture.test.ts:** none.

**Duplication:** mandated until Task 21 (correction 1, Global Constraints): the code and tests copied here stay verbatim beside their legacy originals; nothing is merged or deduplicated, and a reviewer does not flag it.

**Seeds:** copied tests seed `bakers.tickets`, `bakers.tickets.all`, `bakers.chat.log` and `bakers.ticket.doc` through `seedFeed`, `seedChatLog` and `seedDoc`, and read them through `feedOf`, `chatLogOf` and `docOf` (Task 1, the M5 rule); Task 22 changes only those helpers.

- [ ] Step 1: Write and copy the tests → FAIL.
- [ ] Step 2: Create `ticket/bakery.js` per M4 → PASS.
- [ ] Step 3: CHECKS, SHUFFLE, legacy-frozen check.
- [ ] Step 4: Commit `refactor(ticket): the Bakery's ticket feed as a store of the ticket module`.

### Task 8: Agent and session I/O and commands

Depends on: 5

**Files:**
- Create: `mods/bakers/chat/{model,repository,commands,voice}.js`
- Modify: `tests/architecture.test.ts` (tops)
- Tests: M5 rows of Task 8, `tests/chat/adapters.test.ts`

**Interfaces:**
- Consumes: `core/helper.js` `call`, `cachePath`; `shell/store.js` `setting`.
- Produces (signatures unchanged from M4 sources):
  - `chat/repository.js`: helper reads `feed(terminal, cursor?)`, `older(terminal, before, path)`,
    `status(terminal)`, `card(terminal, all?, answers?, question?)`, `commands(terminal)`, `glance()`,
    `summaryModels(by)`, `summaryUsage(since)`, `summary(terminal)`; transcripts `findLog(branch)`,
    `readLog(path)`, `readChatRows(path)`; context `contextOf`, `sessionOf`, `contextReport`, `cwdOf`.
  - `chat/commands.js`: `approve(terminal, request, allow)`, `answer(terminal, request, answers)`,
    `send(terminal, text, files?, seen?)`, `pasteImage()`, `installHelper(machine, sha256)`,
    `removeHelper(machine)`.
  - `chat/model.js`: `AGENT_CHANGED`, `agentChanged`, `keysMayBeIn`, `NEW_CONVERSATION`, `newConversation`,
    `MODELS`, `EFFORTS`, `modelName`, `parseContext`, `parseLog`, `toolsLine`, `chatRows`, chat typedefs.
  - `chat/voice.js`: `PROVIDERS`, `provider`, `isListening`, `toggleVoice`.
  - `openCheck(path)` goes with its only caller, `resources/repository.js` (Task 11).

**Tests (first):** copied `bk-transcript`, the context cases of `bk-context-ui-io`;
`tests/chat/adapters.test.ts`: `every helper adapter sends the argv sidecar.js sent` (each read and write with
fixed args, including `send` with files and `seen`, so `--expect-kind` and `--expect-path` are compared; snapshot +
`toEqual`).

**Same look and behaviour:** the argv parity. Visible states changed: none.

**architecture.test.ts:** tops gain `"chat"`; `UNREGISTERED` gains `"chat"` (no `register.js` before Task 10, no
route before Task 13).

**Duplication:** mandated until Task 21 (correction 1, Global Constraints): the code and tests copied here stay verbatim beside their legacy originals; nothing is merged or deduplicated, and a reviewer does not flag it.

- [ ] Step 1: Write and copy the tests → FAIL.
- [ ] Step 2: Create the files → PASS.
- [ ] Step 3: CHECKS, SHUFFLE, legacy-frozen check.
- [ ] Step 4: Commit `refactor(chat): transcripts, context, voice and helper calls in a chat module`.

### Task 9: Asks logic and answer operations

Depends on: 6, 7

**Files:**
- Create: `mods/bakers/ask/{model,state,engine}.js`
- Modify: `tests/architecture.test.ts` (tops)
- Tests: M5 rows of Task 9

**Interfaces:**
- Consumes: `core/terminal.js`; `ticket/store.js` `bakery.data`; actions `ticket.answer` and `ticket.approvePlan`
  with `by` `"asks"` (Task 6).
- Produces: `ask/model.js` `parseScreen`, `parseReport`, `wizardOn`, `declinedOn`, `ATTENTION`, `SOURCE`,
  `waitingTickets`, `questionOf`, `excerpt`, `parseQuestion`, `answerBody`, `midPath` (+ `Option`, `Report`,
  `Ask`, `Probe` typedefs); `ask/state.js` `KEY = "bakers-ask.state"`, `MAX_ASKS`, `KEEP_MS`, `readState`,
  `update`, `hash`, `statusOf`, `reportOf`, `msgOf`, `liveTerminal`, `stillAsking`, `agentFor`, `agentName`,
  `age`; `ask/engine.js` `Engine` (its `tick(cx)` as today). `waitingTickets` takes `bakery.data("mine")`, and the engine's own read of `bakers.tickets` (`engine.js:87`) goes through `bakery.data("mine")` too (a port edit: the feed leaves `shared` in Task 22).

**Tests (first):** copied `bakers-ask-parse`, `bk-prompt-parse` (cases identical to the first are kept once),
`bakers-ask-engine`, state cases of `bakers-ask-io`, parse cases of `bakers-ask` and `bakers-ask-repository`;
through `perform(["ticket.answer", id, body, "asks"])`: `an Asks answer posts the comment, then sends the Question
label off and unfreezes in one update` (`tools()` equals `[["bakers_comment_create", { ticket, type: "comment",
body }], ["bakers_ticket_update", { ticket, labels_remove: ["Question"], frozen: false }]]`); `a refused comment
sends no update`; `unreadable output names tool_api__bakers_comment_create, then tool_api__bakers_ticket_update`
(the Asks' words today); `ticket.approvePlan with "asks" sends bakers_ticket_transition { ticket, state: "working" }
and names tool_api__bakers_ticket_transition on unreadable output`.

**Same look and behaviour:** the copied assertions. Visible states changed: none.

**architecture.test.ts:** tops gain `"ask"`; `UNREGISTERED` gains `"ask"` (no route before Task 12).

**Duplication:** mandated until Task 21 (correction 1, Global Constraints): the code and tests copied here stay verbatim beside their legacy originals; nothing is merged or deduplicated, and a reviewer does not flag it.

**Seeds:** copied tests seed `bakers.tickets`, `bakers.tickets.all`, `bakers.chat.log` and `bakers.ticket.doc` through `seedFeed`, `seedChatLog` and `seedDoc`, and read them through `feedOf`, `chatLogOf` and `docOf` (Task 1, the M5 rule); Task 22 changes only those helpers.

- [ ] Step 1: Copy and write the tests → FAIL.
- [ ] Step 2: Create the files → PASS.
- [ ] Step 3: CHECKS, SHUFFLE, legacy-frozen check.
- [ ] Step 4: Commit `refactor(ask): the Asks parser, engine and question state in an ask module`.

### Task 10: Navigation and one scoped runtime owner

Depends on: 7, 8, 9

**Files:**
- Create: `mods/bakers/shell/state.js`, `shell/view/menu.js`, `ticket/state.js`, `chat/state.js`,
  `chat/register.js`, `ask/register.js`
- Modify: `mods/bakers/core/router.js` (`openLayout`), `ask/state.js` (`showAsks`), `shell/register.js`,
  `ticket/register.js`, `main.js` (`registerAll` calls `ask` and `chat` before `shell`)
- Tests: M5 rows of Task 10, `tests/shell/owner.test.ts`, `tests/core/router.test.ts`

**Interfaces:**
- Produces:
  - `core/router.js`: `openLayout(layout: object, extra?: Record<string, unknown>): any`: every block whose
    `content` is `{ route, params? }` becomes `{ mod: "bakers", props: { view: route, ...params } }`; returns
    `openOverlay({ layout, ...extra })`.
  - `shell/state.js` (public): `BAR_H = 56`, `KEY_SCREEN = "bakery.screen"`, `shownScreen()`,
    `showScreen(child)`, `KEY_AGENT`, `KEY_VIEW`, `KEY_REMOVE`, `KEY_SIDEBAR`, `KEY_PEEK`, `KEY_WIN_H`,
    `KEY_WIN_W = "bakery.window.width"`, `KEY_SIDE_W = "bakery.sidebar.width"`, `KEY_SETTINGS`, `sidebarShown`,
    `toggleSidebar`, `loadSidebar`, `EDGE_PX = 4`, `PEEK_W = 260`, `PEEK_GAP = 8`, `peekAtEdge` (`openRoute("shell.side", { peek: true }, { kind: "window", frame: "none", at: { x: PEEK_GAP, y: PEEK_GAP }, width: PEEK_W, height: (shared(KEY_WIN_H) ?? 800) - PEEK_GAP * 2 })`, id null until Task 19 registers `shell.side`, as `showSettings` and `toggleResources`; the rest as `state.js:92-106`), `endPeek`, `peekClosed`, `watchEdge`, `noteWindowHeight`,
    `machineOf`, `spaceAgents`, `activeSpace`, `spaceTabs`, `activeTab`, `tabAgents`, `currentAgent`,
    `currentTerminal`, `tabLabel`, `agentName`, `screenFor`, `canSwitchView`, `setTabView`, `showTab`, `closeTab`,
    `closeAgent`, `showAgent`, `openTab`, `needing`, `showSpace`, `showOverview`, `showSettings`,
    `settingsClosed`, `openMenu(items, at?)` (→ `openRoute("shell.menu", { items }, { at, height })`, height
    `6 * 2 + n * 28 + seps * 9 + 2`); `startBakery(cx, owner: { seen?: string | null }, commands: boolean): void`
    (runs each `bakery.task` now when `now`, then every `every` ms, `every: null` once; with `commands`, loops
    `nextCommand()`, skips the same command within 150 ms through `shared("bakery.command")`, calls `dispatch`,
    then `cx.notify()`); `dispatch(c: string): Promise<void>` (`[name, ...rest] = c.split(":")`; unless a registered `bakery.command`
    named so has `keep`, every `bakery.dismiss` runs first, for an unknown name too, as `top.js:93` closes the palette
    before every command but `terminal`, `actions` and `pal:`; then `run(rest.join(":"))` when a command is
    registered, else nothing); `syncScreen(owner)`. `canSwitchView` reads, and `showTab`, `showAgent`, `openTab`
    and `showSpace` clear, the shared `bakers.chat.log` as `state.js:215,230,254,309,324` do (the shell imports no
    module; Task 22 keeps this through the revision `bakery.chat.log.rev`).
  - `shell/view/menu.js`: `MenuView` (route `shell.menu`), `tabItems`, `spaceItems`; an item's `act` is an action
    id: `chat.terminal`, `shell.panes`, `shell.chat`, `shell.open-agent`, `shell.open-tab`,
    `shell.remove-helper`, `shell.settings`, `chat.agent-cmd`, and the built-in `copy`.
  - `ticket/state.js`: `KEY_DETAIL = "bakers.detail"`, `KEY_TICKET = "bakers.ticket.open"`,
    `KEY_FOCUS = "bakers.pendingFocus"`, `KEY_OPEN_REQUEST = "bakers.open.request"`, `leaveDetail`,
    `openDetail(r, tab?)`, `openTicket(r)`, `openRun(r)`, `focusRun(address)`, `focusPending()`, `frontTicket()`.
    `openDetail(r, "run")` without a live terminal (correction 16): `openRunLog(r, why(r))`; resolved `true` →
    `showScreen("chat")`; resolved `false` → `KEY_DETAIL` gains `tab: "ticket"`, `note: "No run of this ticket
    left a log on this computer."`, then `showScreen("ticket")`; rejected → `showScreen("ticket")` without a
    note. The same effects in the same order as `bk/data.js:374-400`.
  - `chat/state.js`: `KEY_CHAT_LOG = "bakers.chat.log"`, `KEY_TERM = "bakery.terminal"`, `textScale()`,
    `stepTextSize(c)` (both over `shell/store.js` settings), `openRunLog(r: BakeryRow, waits: string | null):
    Promise<boolean>` (the public way to an ended or herdr CLI run's log: `findLog(r.branch)` from
    `chat/repository.js`; no path → `false`, nothing written; a path → sets `KEY_CHAT_LOG` to the record of
    `bk/data.js:383-396`, title and note texts unchanged, then `true`; a `findLog` rejection propagates),
    `openTerminal(a)` (`openLayout` of the legacy spec: window, key `bakery-terminal`, 0.7 x
    0.7, frame none, column background `background`, radius 16, border 1 `border`, shadow `lg`, a 42 px block
    `{ route: "chat.termbar", params: { terminal, name } }` above `{ terminal }`).
  - `ask/state.js`: `showAsks()`.
  - Registrations:

    | Type | Id | Run | Module |
    |---|---|---|---|
    | `bakery.command` | `sidebar`, `overview`, `move-left`, `move-right` | `toggleSidebar`, `showOverview`, `tab.move` | shell |
    | `bakery.command` | `open` | `setShared("bakers.open.request", arg)` | ticket |
    | `bakery.command` | `asks`, `needs` | `showAsks` | ask |
    | `bakery.command` | `terminal` (`keep`) | `setTabView` where `canSwitchView`, else `openTerminal(currentTerminal())` | chat |
    | `bakery.command` | `text-smaller`, `text-larger`, `text-default` | `stepTextSize(name)` | chat |
    | `bakery.task` | `shell.screen` | `{ every: 300, now: false }` `syncScreen(owner)` | shell |
    | `bakery.task` | `shell.sidebar` | `{ every: null, now: true }` `loadSidebar`, notify | shell |
    | `bakery.task` | `shell.settings` | `{ every: 60000, now: true }` `loadConfig`, `pollUpdate`, notify | shell |
    | `bakery.task` | `ticket.refresh` | `{ every: 5000, now: true }` `refresh()`, `loadCli()`, notify | ticket |
    | `bakery.task` | `ticket.focus` | `{ every: 300, now: false }` `focusPending()` | ticket |
    | `route` | `shell.menu` | `MenuView`, `{ kind: "popup", width: 220 }` | shell |
    | `action` | `shell.panes`, `shell.chat`, `shell.open-agent`, `shell.open-tab`, `shell.remove-helper`, `shell.settings` | as `menu.js` `act` | shell |

**Tests (first):** copied `viewswitch`, `runopen`, `menu`, navigation cases of `bk-data`, command cases of `top`,
`machineOf` cases of `remote`; `tests/shell/owner.test.ts`: `one key command reaches every live copy and runs
once` (owner `startBakery(cx("top"), {}, true)` and a second copy waiting on `nextCommand`; `deliver("terminal")`
→ one `layout.select`) (Review Focus 2); `bakers.tickets, the bakers layout's key, does nothing in the Bakery`;
`the same command within 150 ms runs once`; `a non-keep command, an unknown one included, runs the dismissers first, and a keep command does not`;
`tests/core/router.test.ts`: `openLayout turns route blocks into bakers blocks and keeps terminal blocks`;
`tests/ticket/state.test.mjs`, through `ticket/state.js` `openDetail(row, "run")` with no terminal and `findLog`
mocked: `a found log opens the chat with that log` (`chatLogOf()` equals the legacy record for an ended run and
for a herdr CLI run, then `bakery.screen` is `chat`), `no log falls back to the ticket tab with the note "No run
of this ticket left a log on this computer."` (`bakers.detail.tab` `ticket`, `bakery.screen` `ticket`, `chatLogOf()` null), `a failed lookup shows the ticket tab without a note`; each equals the legacy `openDetail`'s
`log.shared` sequence. The command flows of `tests/bakery/flows.test.ts` whose `needs` are registered now run their new side (`settings` waits for
`shell.settings`, Task 16; `resources` for Task 15; `actions` and `pal:*` for Task 18); each later task enables the
flows it makes ready.

**Same look and behaviour:** the command flows' parity; `menu-tab` scene parity. Visible states changed:
none (an unknown command closes the palette first, as `top.js:93` does).

**architecture.test.ts:** none new; the existing rules cover `shell/` importing no module (it reads registry
types only), `ticket/state.js` reaching the log only through `chat/state.js` (public), and the new modules'
imports. `chat` and `ask` stay in `UNREGISTERED` (their `register.js` has no route yet).

**Duplication:** mandated until Task 21 (correction 1, Global Constraints): the code and tests copied here stay verbatim beside their legacy originals; nothing is merged or deduplicated, and a reviewer does not flag it.

**Seeds:** copied tests seed `bakers.tickets`, `bakers.tickets.all`, `bakers.chat.log` and `bakers.ticket.doc` through `seedFeed`, `seedChatLog` and `seedDoc`, and read them through `feedOf`, `chatLogOf` and `docOf` (Task 1, the M5 rule); Task 22 changes only those helpers.

**Reference tests:** `tests/main.test.ts` stays unchanged: since Task 3 it asserts the reference routes only, and this task's routes are covered by `tests/bakery/routes.test.ts`.

- [ ] Step 1: Copy and write the tests → FAIL.
- [ ] Step 2: Implement per Interfaces → PASS.
- [ ] Step 3: CHECKS, SHUFFLE, legacy-frozen check.
- [ ] Step 4: Commit `refactor(bakery): one runtime owner and the Bakery's navigation`.

### Task 11: Agent calculations, feed state and Resources logic

Depends on: 4, 8, 10 (`resources.js` reads `currentAgent`, `machineOf`, `showScreen`, `sidebarShown`). Includes
Resources' logic: correction 13.

**Files:**
- Create: `mods/bakers/chat/presenter/{metrics,estimate,feed,since}.js`, `chat/view/since.js`, `chat/glance.js`,
  `mods/bakers/resources/{repository,state}.js`, `resources/presenter/groups.js`
- Modify: `tests/architecture.test.ts` (tops)
- Tests: M5 rows of Task 11, `tests/chat/view/since.test.mjs`

**Interfaces:**
- Consumes: `core/markdown/measure.js` `markdownHeight`, `GUTTER`, `columnWidth` (Task 4; never `ui/`);
  `shell/store.js` `setting`, `loadConfig`, `KEY_CONFIG` (glance, Task 5).
- Produces: `chat/presenter/metrics.js` (all of `metrics.js`); `chat/presenter/estimate.js` `rowHeight(row, width,
  open?, k?, zoom?)`, `sizes(rows, width, open?, k?, zoom?)`; `chat/presenter/feed.js` `emptyFeed`, `olderFrom`,
  `applyOlder`, `applyFeed`; `chat/presenter/since.js` `AWAY_MS`, `span`, `words`, `about`, `clock`, `arrive`,
  `sinceLeft`, `countLine`, `facts`; `chat/view/since.js` `sinceCard`; `chat/glance.js` `KEY_GLANCE`,
  `KEY_MARKS`, `KEY_SUMMARY`, `SUMMARY_BATCH`, `GLANCE_MS`, `marksPath`, `term`, `glanceOn`, `glanceFor`,
  `glancedAt`, `forgetGlance`, `pollGlance`, `summariesOn`, `summaryFor`, `summarize`, `markSeen`, `seenFor`;
  `resources/repository.js` `resources(terminal, since?, chunk?)`, `openCheck(path)`; `resources/state.js` every
  `resources.js` export another module imports (`KEY_JUMP`, `KEY_INPUT_H`, `KEY_ON`, `term`, `readingLayout`,
  `toggleResources`, `pollResources`, `badgeFor`, `panelOpen`, `placement`, …) with `KEY_WIN_W`, `KEY_SIDE_W`
  read from `shell/state.js`; `resources/presenter/groups.js` the pure functions (`extOf`, `groupOf`,
  `applyAnswer`, `sameItems`, `newest`, `removedOf`, `isRemoved`, `visible`, `isNew`, `badgeCount`, `grouped`,
  `layoutGroups`, `toggleGroup`, `ago`, `emptyText`, `loadingText`).

**Tests (first):** copied `metrics`, `rowgolden` (+ texts), `rowHeight`/`sizes` cases of `estimate`, pure cases
of `since`, non-settings cases of `since-vectors`, glance cases of `summary`, `resources-vectors`; the `sinceCard` case of `summary` (`summary.test.mjs:292-330`) → `tests/chat/view/since.test.mjs`, so `chat/view/since.js` is loaded by a test in this commit (coverage `notMeasured`);
`rowHeight and sizes equal estimate.js's over every rowgolden text at widths 360, 760, 1200 and zoom 1, 1.25`.

**Same look and behaviour:** the numeric row goldens pass unchanged; the height parity. Visible states changed:
none.

**architecture.test.ts:** tops gain `"resources"`; `UNREGISTERED` gains `"resources"` (no route before Task 15).
`module logic draws nothing` now covers `chat/presenter/estimate.js` importing `core/markdown/measure.js`.

**Duplication:** mandated until Task 21 (correction 1, Global Constraints): the code and tests copied here stay verbatim beside their legacy originals; nothing is merged or deduplicated, and a reviewer does not flag it. In this task `term` lands twice: `chat/glance.js` (`glance.js:32`) and `resources/state.js` (`resources.js:69`), identical; a follow-up after Task 21.

- [ ] Step 1: Copy and write the tests → FAIL.
- [ ] Step 2: Split and create the files → PASS.
- [ ] Step 3: CHECKS, SHUFFLE, legacy-frozen check.
- [ ] Step 4: Commit `refactor(chat): row heights, feed state, Since you left and Resources logic as modules`.

### Task 12: Asks screen and question presentation

Depends on: 4, 9, 10

**Files:**
- Create: `mods/bakers/ask/view/screen.js`, `mods/bakers/ask/icons/{check,send,terminal,x}.svg`
- Modify: `ask/register.js` (route `ask.screen`), `tests/architecture.test.ts` (`UNREGISTERED` loses `"ask"`)
- Tests: `tests/ask/view/screen.test.mjs`

**Interfaces:**
- Consumes: Task 9; `ticket/store.js` `bakery`: the rows through `bakery.data("mine")` and `bakery.data("all")`
  (`bakers-ask/main.js:1024,1031`, a port edit in place of `shared("bakers.tickets")` and `shared("bakers.tickets.all")`),
  the comments through `bakery.comments(ticket, type, newest)` with `newest` 5 for a question and 1 otherwise
  (`main.js:341`); actions `ticket.answer` and `ticket.approvePlan` with `by`
  `"asks"`; `ticket/state.js` `KEY_DETAIL`; `ui/motion.js`.
- Produces: route `ask.screen` (`Asks`, `init(_props, cx)` as today: timers `after(50)`, `every(2000)`); icons at
  `mods/bakers/ask/icons/<name>.svg`.

**Tests (first):** copied `bakers-ask-screen` and view cases of `bakers-ask` (tool names per the M5 rule); `a
ticket answer whose unfreeze fails keeps its card with the error and does not hide it; a second send posts again
only on the person's press` (Review Focus 5); `the card shows the Asks' words for a failed write` (unreadable
output on the comment: the card's error is "bakers returned unreadable output for
tool_api__bakers_comment_create"; on approve: "… for tool_api__bakers_ticket_transition"), `tools()` holding
`bakers_comment_create` then `bakers_ticket_update` with today's payloads.

**Same look and behaviour:** scenes `asks`, `asks-ticket`, `asks-loading`, `asks-error` and the Asks flows run
their new side. Visible states changed: none.

**architecture.test.ts:** `UNREGISTERED` loses `"ask"` (the route test now requires its route).

**Duplication:** mandated until Task 21 (correction 1, Global Constraints): the code and tests copied here stay verbatim beside their legacy originals; nothing is merged or deduplicated, and a reviewer does not flag it.

**Seeds:** copied tests seed `bakers.tickets`, `bakers.tickets.all`, `bakers.chat.log` and `bakers.ticket.doc` through `seedFeed`, `seedChatLog` and `seedDoc`, and read them through `feedOf`, `chatLogOf` and `docOf` (Task 1, the M5 rule); Task 22 changes only those helpers.

**Reference tests:** `tests/main.test.ts` stays unchanged: since Task 3 it asserts the reference routes only, and this task's routes are covered by `tests/bakery/routes.test.ts`.

- [ ] Step 1: Copy and write the tests → FAIL.
- [ ] Step 2: Port the view → PASS; `bun test tests/bakery` shows the Asks parity tests running.
- [ ] Step 3: CHECKS, SHUFFLE, legacy-frozen check.
- [ ] Step 4: Commit `refactor(ask): the Asks screen as the route ask.screen`.

### Task 13: Chat dependencies

Depends on: 5, 8, 9, 11, 12

**Files:**
- Create: `mods/bakers/chat/view/{composer,cards,cli-ask,context,helper-card}.js`
- Modify: `chat/register.js`, `tests/architecture.test.ts` (`UNREGISTERED` loses `"chat"`)
- Tests: M5 rows of Task 13

**Interfaces:**
- Consumes: `chat/{repository,commands,model,voice,state}.js`, `ask/model.js`, `core/terminal.js`,
  `ticket/store.js` `bakery`, `shell/state.js` (`openMenu`, `currentAgent`, …), `shell/store.js` `setting`,
  `chat/commands.js` `answer` for a card's reply (`cards.js:431`). The cards send no ticket write (no `ticket.answer`
  or `ticket.approvePlan` here), as today.
- Produces: `Composer`, `Cards` (+ `CARD_MS`, `typeable`, `pasteAnswer`, `wanted`, `answersFor`, `draftFor`,
  `MAX_QUESTIONS`, `digit`), `CliAsk`, `HelperUI` (+ `isRemoteProblem`, `mb`), `ContextView` (route
  `chat.context`, `{ kind: "dialog", width: 520, height: 0.72 }`, opened by the composer with
  `openRoute("chat.context", { path })`); actions `chat.terminal` (open the agent's terminal window) and
  `chat.agent-cmd` (`setShared("bakers.pick.<kind>.<address>", value)`, then `send(address, text, [], null)`).

**Tests (first):** copied `composer`, `cards`, `ctxview`, `bk-cliask`, `remote` (helper card cases; tool names
per the M5 rule); `a reply after another agent took the pane sends nothing and shows AGENT_CHANGED` (keep if
`composer` already pins it).

**Same look and behaviour:** scene `context` and the composer and card flows run their new side. Visible states
changed: none.

**architecture.test.ts:** `UNREGISTERED` loses `"chat"` (`chat.context` is its first route).

**Duplication:** mandated until Task 21 (correction 1, Global Constraints): the code and tests copied here stay verbatim beside their legacy originals; nothing is merged or deduplicated, and a reviewer does not flag it.

**Seeds:** copied tests seed `bakers.tickets`, `bakers.tickets.all`, `bakers.chat.log` and `bakers.ticket.doc` through `seedFeed`, `seedChatLog` and `seedDoc`, and read them through `feedOf`, `chatLogOf` and `docOf` (Task 1, the M5 rule); Task 22 changes only those helpers.

**Reference tests:** `tests/main.test.ts` stays unchanged: since Task 3 it asserts the reference routes only, and this task's routes are covered by `tests/bakery/routes.test.ts`.

- [ ] Step 1: Copy and write the tests → FAIL.
- [ ] Step 2: Port the views with `init` lifecycles where they are routes → PASS.
- [ ] Step 3: CHECKS, SHUFFLE, legacy-frozen check.
- [ ] Step 4: Commit `refactor(chat): composer, cards, CLI asks, context dialog and helper card`.

### Task 14: The complete chat view

Depends on: 10, 11, 13

**Files:**
- Create: `mods/bakers/chat/view/{chat,termbar,terminal-button}.js`
- Modify: `chat/register.js`
- Tests: `tests/chat/view/chat.test.mjs`, `tests/chat/view/termbar.test.mjs`

**Interfaces:**
- Produces: routes `chat.screen` (`ChatView`; its constructor's work moves to `init(_props, cx)`: timers 700 ms,
  `CHECK_MS`, timing flush 1000 ms as today; no `startTop`), `chat.termbar` (`TermBar`), `chat.terminal-button`
  (renders the top bar's terminal button when `currentTerminal()` exists, else `[]`); `top.tool`
  `chat.terminal-button` `{ order: 0, route: "chat.terminal-button" }`.

**Tests (first):** copied `chat` and the chat cases of `since` (not the `sinceCard` case, Task 11); `chat.terminal-button draws nothing without a
current terminal`.

**Same look and behaviour:** scenes `chat`, `chat-log`, `chat-no-helper`, `termbar` and the chat flows run their
new side; the virtual list's sizes, keys and expanded rows are part of the compared tree (`snapshot`, Task 2).
Visible states changed: none.

**architecture.test.ts:** none.

**Duplication:** mandated until Task 21 (correction 1, Global Constraints): the code and tests copied here stay verbatim beside their legacy originals; nothing is merged or deduplicated, and a reviewer does not flag it.

**Seeds:** copied tests seed `bakers.tickets`, `bakers.tickets.all`, `bakers.chat.log` and `bakers.ticket.doc` through `seedFeed`, `seedChatLog` and `seedDoc`, and read them through `feedOf`, `chatLogOf` and `docOf` (Task 1, the M5 rule); Task 22 changes only those helpers.

**Reference tests:** `tests/main.test.ts` stays unchanged: since Task 3 it asserts the reference routes only, and this task's routes are covered by `tests/bakery/routes.test.ts`.

- [ ] Step 1: Copy and write the tests → FAIL.
- [ ] Step 2: Port → PASS.
- [ ] Step 3: CHECKS, SHUFFLE, legacy-frozen check.
- [ ] Step 4: Commit `refactor(chat): the chat screen and the terminal window's bar as routes`.

### Task 15: Resources

Depends on: 5, 8, 14

**Files:**
- Create: `mods/bakers/resources/view/panel.js`, `resources/register.js`
- Modify: `main.js` (`registerAll` calls `resources`), `tests/architecture.test.ts` (`UNREGISTERED` deleted)
- Tests: M5 rows of Task 15

**Interfaces:**
- Produces: route `resources.panel` (`ResourcesView`, `{ kind: "window", frame: "none" }`; `toggleResources`
  passes `at`, `width`, `height` and replaces the window itself, no `key`); `bakery.command` `resources`
  (`shared(KEY_ON) === true ? toggleResources() : null`); `bakery.task` `resources.poll`
  `{ every: 3000, now: true }` `pollResources(cx)`.

**Tests (first):** copied `resources`, `resources-doc-kinds`, `resources-height`, `resources-perf`,
`resources-polish`, `resources-progressive`.

**Same look and behaviour:** scene `resources` and the Resources flow (window spec, refit, jump to the chat) run
their new side. Visible states changed: none.

**architecture.test.ts:** `UNREGISTERED` loses `"resources"`, its last entry, and the constant goes: from here on
every module needs `register.js` with a route that reaches the router, as before Task 3 (finding 11).

**Duplication:** mandated until Task 21 (correction 1, Global Constraints): the code and tests copied here stay verbatim beside their legacy originals; nothing is merged or deduplicated, and a reviewer does not flag it.

**Reference tests:** `tests/main.test.ts` stays unchanged: since Task 3 it asserts the reference routes only, and this task's routes are covered by `tests/bakery/routes.test.ts`.

- [ ] Step 1: Copy the tests → FAIL.
- [ ] Step 2: Port the panel, register → PASS.
- [ ] Step 3: CHECKS, SHUFFLE, legacy-frozen check.
- [ ] Step 4: Commit `refactor(resources): the Resources panel as a module`.

### Task 16: Bakery settings and Phone

Depends on: 5, 8, 15 (and 10 for `showSettings`). 15 because this task adds the route `chat.summary-settings` to
`chat/register.js` (its first route is Task 13's, in 15's chain) and edits `main.js` and `tests/architecture.test.ts` after
Task 15 emptied `UNREGISTERED`.

**Files:**
- Create: `mods/bakers/shell/view/settings.js`, `ui/components/settings.js`, `chat/view/summary-settings.js`,
  `mods/bakers/phone/{repository,commands,state,register}.js`, `phone/view/section.js`
- Modify: `shell/register.js`, `chat/register.js`, `ticket/register.js`, `main.js`, `tests/architecture.test.ts`
  (tops)
- Tests: M5 rows of Task 16

**Interfaces:**
- Consumes: `shell/store.js` (Task 5): `setting`, `setSetting`, `CHOICES`, `configBad`, `KEY_CONFIG`,
  `updateShown`, `dismissUpdate`; the phone and summary parts read and write settings through it too.
- Produces:
  - `ui/components/settings.js`: the generic drawing of `settings.js` (a choice row, `smallButton(t)`, a heading,
    the key handling `picks`), naming no module.
  - `shell/view/settings.js`: `SettingsView` (route `shell.settings`, `{ kind: "dialog", width: 760, height: 0.8 }`),
    `SETTINGS`, `SECTIONS` (data as today; the `bakers_scope` row has `action: "ticket.scope"`, run with the
    value after `setSetting`; the part `WHAT AGENTS DID` is `{ route: "chat.summary-settings" }`; the section
    `phone` is `{ route: "phone.section" }`), `updateLine(t, owner, full?)`; `bakery.command` `settings` →
    `showSettings`.
  - `chat/view/summary-settings.js`: route `chat.summary-settings`: the three summary rows, the model field (its
    `InputState`, `loadModels`, `loadUsage`, `KEY_USAGE`, `KEY_MODELS`) and the rule that another `summary_by`
    empties the model.
  - `phone/repository.js` `status()` (`call("phone", ["status"])`); `phone/commands.js` `on()`, `off()`;
    `phone/state.js` `KEY_PHONE`, `phoneOn`, `pollPhone`, `phoneWaitsForServe`, `PHONE_TICK_MS`, `phoneTick`,
    `setPhone`, `setPhoneOption`, `appRel`, `phoneBlocked`, `phoneChoose`, `phoneUser`; `phone/view/section.js`
    route `phone.section` (the login `InputState`, `pollPhone(false)` at init, `phoneTick` every
    `PHONE_TICK_MS`).
  - action `ticket.scope` → `bakery.setScope`.

**Tests (first):** copied `settings`, `phone`, settings cases of `summary` and `since-vectors`; `the login and
model fields belong to the settings dialog's copy` (`ownerOf(state)` is the dialog's copy).

**Same look and behaviour:** scenes `settings-*` and the settings flows run their new side. Visible states
changed: none.

**architecture.test.ts:** tops gain `"phone"`.

**Duplication:** mandated until Task 21 (correction 1, Global Constraints): the code and tests copied here stay verbatim beside their legacy originals; nothing is merged or deduplicated, and a reviewer does not flag it.

**Reference tests:** `tests/main.test.ts` stays unchanged: since Task 3 it asserts the reference routes only, and this task's routes are covered by `tests/bakery/routes.test.ts`.

- [ ] Step 1: Copy and write the tests → FAIL.
- [ ] Step 2: Split and port → PASS.
- [ ] Step 3: CHECKS, SHUFFLE, legacy-frozen check.
- [ ] Step 4: Commit `refactor(bakery): Bakery settings composed from the modules, the Phone page as a module`.

### Task 17: Bakery ticket views and project groups

Depends on: 4, 7, 10, 12, 14

**Files:**
- Create: `mods/bakers/ticket/view/{overview,page,head}.js`, `ticket/presenter/doc.js`,
  `mods/bakers/project/view/groups.js`
- Modify: `ticket/register.js`, `project/register.js`
- Tests: M5 rows of Task 17

**Interfaces:**
- Consumes: `ui/components/marks.js` `YELLOW` (the page, Task 4).
- Produces: routes `ticket.overview` (`OverviewView`; no `startTop`, as the chat in Task 14: the commands and tasks run in
  `shell.top`; init keeps its own timers: All warm every 5000 ms when
  scope is all, no `all` data or older than 60000 ms; notify every 30000 ms), `ticket.page` (`TicketView`),
  `ticket.head` (`TicketHead`), `project.groups` (the Projects list, folded state `bakers.side.open`);
  `side.section` `project.groups` `{ order: 0, route: "project.groups" }`; `ticket/presenter/doc.js`
  `mdSections`, `acsOf`, `acShort`.

**Tests (first):** copied `overview`, `ticket-page`, `ticketdoc`, and the Projects case `top.test.mjs:519-545` (`only the shown ticket's row is selected; its project's head only while folded`) against `project/view/groups.js` → `tests/project/view/groups.test.mjs`.

**Same look and behaviour:** scenes `tickets*`, `head-*`, `ticket-page*` and the Tickets and head flows run their
new side. Visible states changed: none.

**architecture.test.ts:** none.

**Duplication:** mandated until Task 21 (correction 1, Global Constraints): the code and tests copied here stay verbatim beside their legacy originals; nothing is merged or deduplicated, and a reviewer does not flag it.

**Seeds:** copied tests seed `bakers.tickets`, `bakers.tickets.all`, `bakers.chat.log` and `bakers.ticket.doc` through `seedFeed`, `seedChatLog` and `seedDoc`, and read them through `feedOf`, `chatLogOf` and `docOf` (Task 1, the M5 rule); Task 22 changes only those helpers.

**Reference tests:** `tests/main.test.ts` stays unchanged: since Task 3 it asserts the reference routes only, and this task's routes are covered by `tests/bakery/routes.test.ts`.

- [ ] Step 1: Copy the tests → FAIL.
- [ ] Step 2: Port → PASS.
- [ ] Step 3: CHECKS, SHUFFLE, legacy-frozen check.
- [ ] Step 4: Commit `refactor(ticket): the Tickets screen, ticket page and project groups as routes`.

### Task 18: Palette and switcher routes

Depends on: 10, 12, 14, 17

**Files:**
- Create: `mods/bakers/ticket/view/{palette,switcher,switcher-button}.js`
- Modify: `ticket/state.js`, `ticket/register.js`
- Tests: M5 rows of Task 18, `tests/ticket/view/switcher-keys.test.ts`

**Interfaces:**
- Consumes: `ticket/commands.js` (Task 6), from the palette, with the Bakery's words: `transition(id, s,
  WHAT.bakery.transition)`, `setFrozen(id, frozen, WHAT.bakery.setFrozen)`, `cancelRun(id, reason,
  WHAT.bakery.cancelRun)`, `create({ title, workflow: "bb_work", project }, WHAT.bakery.create)`; approve plan
  as `transition(id, "working", WHAT.bakery.approvePlan)`, called directly like the others (the Bakery palette is its only
  Bakery caller, `palette.js:291`; no action). The switcher reads its rows through `bakery.data("mine")`
  (`bakers-switcher/main.js:96,222`) and the herdr CLI agents through `core/terminal.js` `cliAgents()` (`:49`), port
  edits in place of `shared("bakers.tickets")` and `shared("bakers.cli")`: the feed leaves `shared` in Task 22.
- Produces:
  - `ticket/state.js`: `KEY_PALETTE = "bakery.palette"`, `KEY_SWITCHER = "bakers-switcher.overlay"`,
    `closePalette()`, `togglePalette()`, `openPalette(page?)`, `openSwitcher()`, `switcherOpen()`.
  - Routes `ticket.palette` (`{ kind: "dialog", width: 560, height: 760 }`), `ticket.switcher`
    (`{ kind: K, width: 560, height: 460 }`), `ticket.switcher-button` (`top.tool` `ticket.switcher-button`
    `{ order: 1, route: "ticket.switcher-button" }`, opens the switcher).
  - `bakery.command`: `actions` (`keep`) → `togglePalette`; `pal` (`keep`) → `openPalette(arg)`; `switcher`
    (`keep`): arg `""` opens when none is open; `"prev"` runs `tab.prev` when none is open; `"open"` opens when
    none is open. `bakery.dismiss` `ticket.palette` → `closePalette`.
  - The switcher view's own loop: `switcher` → next, `switcher:prev` → previous, `focus` → focus; the rest
    ignored. It keeps the palette exclusion, Ctrl-release landing, Esc and `handle.release()` on close.

**Tests (first):** copied `palette`, `bakers-switcher` (tool names per the M5 rule);
`tests/ticket/view/switcher-keys.test.ts`: `a second ctrl-tab while the switcher is open moves and never opens a
second`; `ctrl-shift-tab with no switcher runs tab.prev`; `bakers.switcher:open with a switcher open changes
nothing` (the target of a migrated custom `mod.open:bakers-switcher`, Task 20); `Esc and a landing release the
keyboard and clear bakers-switcher.overlay` (Review Focus 3); `the switcher opens as K, 560 x 460` (Task 2's normaliser
compares the opening without kind, width and height; this test asserts them, K from Step 0); `the palette's writes keep the Bakery's words`
(freeze, unfreeze, state, cancel run, new ticket: `tools()` holds `bakers_ticket_update`,
`bakers_ticket_transition`, `bakers_run_cancel`, `bakers_ticket_create` with today's payloads; unreadable output
gives the notify body "bakers returned unreadable output for tool_api__bakers_ticket_update", "…
tool_api__bakers_ticket_transition", "… tool_api__bakers_run_cancel", "… tool_api__bakers_ticket_create", and
for approve plan "… approve plan").

**Same look and behaviour:** scenes `palette-*`, `switcher*` and the palette and switcher flows run their new side.
Visible states changed: the switcher's overlay kind, if Step 0 finds none that matches `mod.open` exactly (then
stop and report).

**architecture.test.ts:** none.

**Duplication:** mandated until Task 21 (correction 1, Global Constraints): the code and tests copied here stay verbatim beside their legacy originals; nothing is merged or deduplicated, and a reviewer does not flag it. In this task the switcher's own `terminalOf`, `why` and `rank` (`bakers-switcher/main.js:42-83`) and its palette close (`:151-153`) land beside `ticket/presenter/bakery.js` (`cliOf`, `rank`, `why`) and `ticket/state.js` `closePalette`, and `RED` and `YELLOW` exist in the switcher and in `ui/components/marks.js`: all follow-ups after Task 21, not merged in the port.

**Seeds:** copied tests seed `bakers.tickets`, `bakers.tickets.all`, `bakers.chat.log` and `bakers.ticket.doc` through `seedFeed`, `seedChatLog` and `seedDoc`, and read them through `feedOf`, `chatLogOf` and `docOf` (Task 1, the M5 rule); Task 22 changes only those helpers.

**Reference tests:** `tests/main.test.ts` stays unchanged: since Task 3 it asserts the reference routes only, and this task's routes are covered by `tests/bakery/routes.test.ts`.

- [ ] Step 0 (controller; runs without asking again, decision 3): open the switcher with `mod.open` in an
  isolated Herdr (as `tests/e2e/run.ts` starts one) or in Pascal's window; take `herdr-app shot`. Dimmed and centred → K =
  `"dialog"`; centred, not dimmed → `"window"`. Record K in the task brief.
- [ ] Step 1: Copy and write the tests → FAIL.
- [ ] Step 2: Port → PASS.
- [ ] Step 3: CHECKS, SHUFFLE, legacy-frozen check.
- [ ] Step 4: Commit `refactor(ticket): the cmd-K palette and the ticket switcher as routes`.

### Task 19: The Bakery shell composition

Depends on: 15, 16, 17, 18

**Files:**
- Create: `mods/bakers/shell/view/{top,side}.js`, `shell/drag.js`, `shell/presenter/side.js`,
  `ui/components/side-row.js`, `ask/view/side-item.js`, `ticket/view/side-item.js`
- Modify: `shell/register.js`, `ask/register.js`, `ticket/register.js` (`shell/state.js` stays as it is:
  Task 10 ported the peek, `peekAtEdge` and `PEEK_W`, `PEEK_GAP`, `EDGE_PX`, which `SideView` imports)
- Tests: M5 rows of Task 19

**Interfaces:**
- Produces: routes `shell.top` (`TopView`: `init` calls `startBakery(cx, this, true)`; draws the tab capsule, "+"
  and the `top.tool` contributions), `shell.side` (`SideView`: New tab, the `side.item` contributions, the
  Workspaces list, the `side.section` contributions, the update line, Bakery settings, Settings);
  `ui/components/side-row.js` `sideRow(t, id, icon, label, action, badge?, on?)`; `ask.side-item` ("Asks" with
  its badge, `side.item` order 0), `ticket.side-item` ("Tickets", `side.item` order 1); `shell/presenter/side.js`
  `tabMarks`, `monogram`; `shell/drag.js` `DRAG_PX`, `dropPlace`, `dragger`. After this task every M1 route is
  registered.

**Tests (first):** copied `top` (render cases, not the Projects case `top.test.mjs:519-545`, Task 17), `side-marks`, `space-drag`, `edge`; `routes.test.ts` gains
`every route of BAKERY_ROUTES is registered`.

**Same look and behaviour:** scenes `top*`, `side*` and the top, sidebar and peek flows run their new side; every
scene and flow now runs both sides. Visible states changed: none.

**architecture.test.ts:** none (`shell imports no other module` proves the composition).

**Duplication:** mandated until Task 21 (correction 1, Global Constraints): the code and tests copied here stay verbatim beside their legacy originals; nothing is merged or deduplicated, and a reviewer does not flag it.

**Seeds:** copied tests seed `bakers.tickets`, `bakers.tickets.all`, `bakers.chat.log` and `bakers.ticket.doc` through `seedFeed`, `seedChatLog` and `seedDoc`, and read them through `feedOf`, `chatLogOf` and `docOf` (Task 1, the M5 rule); Task 22 changes only those helpers.

**Reference tests:** `tests/main.test.ts` stays unchanged: since Task 3 it asserts the reference routes only, and this task's routes are covered by `tests/bakery/routes.test.ts`.

- [ ] Step 1: Copy and write the tests → FAIL.
- [ ] Step 2: Port → PASS; `bun test tests/bakery` runs both sides of every scene and flow.
- [ ] Step 3: CHECKS, SHUFFLE, legacy-frozen check.
- [ ] Step 4: Commit `refactor(shell): the Bakery's top bar, sidebar and menus in the shell`.

### Task 20: Cut over the layout and installed entry points

Depends on: 19

**Files:**
- Modify: `layouts/bakery.json` (contents only), `layouts/bakery.keys.json` (M3), `scripts/layout.js`,
  `scripts/install.ts`, `tests/install.test.ts`, `tests/bakery/layout.test.ts`, `tests/e2e/app.e2e.test.ts`,
  `tests-bakery/skeleton.test.mjs` (correction 18: its two tests that read the repo's layout blocks and keys,
  `:18-37` and `:57-88`, go; their checks live on in `tests/bakery/layout.test.ts`; its window-drag and render
  tests stay until Task 21)
- Tests: as below

**Interfaces:**
- Produces (`scripts/layout.js`):
  - `LEGACY_BAKERY_KEYS`: today's `bakery.keys.json`, as data.
  - `migrateBakeryLayout(layout): { layout, changed: number, unknown: string[] }`: pure, idempotent; each node
    with `content.mod` in `bakery`, `bakers-ask`, `bakers-switcher` and a `BAKERY_ROUTES` entry for
    `<mod>:<props.view ?? "">` gets `{ ...content, mod: "bakers", props: { ...props, view: route } }`; other
    keys go to `unknown`.
  - `migrateBakeryKeys(keys, bakerySections: string[]): { keys, changed: { section, chord, from, to }[] }`
    (correction 19): pure, idempotent, runs before `mergeKeys`. (1) In each section of `bakerySections`
    (`layout:bakery` and `layout:<name>` of every layout that mounts the Bakery shell, the route `shell.top`
    (`mountsBakeryShell`), after this install, migrated now or before), a binding equal to
    `LEGACY_BAKERY_KEYS["layout:bakery"][chord]` becomes M3's binding for that chord (so a clone's
    `ctrl-shift-tab: tab.prev` becomes `bakers.switcher:prev`, while `layout:main`'s stays `tab.prev`). (2) In
    every section except `layout:flockbook`, `mod:flockbook` and `mod:bakers-switcher` (M3), a remaining
    `bakery.<rest>` → `bakers.<rest>` and `mod.open:bakers-switcher` → `bakers.switcher:open`. Chords never
    change. `changed` holds one `{ section, chord, from, to }` per binding.
  - `mergeKeys(keys, extra?)`: unchanged; after `migrateBakeryKeys` an untouched default equals M3, so only a
    binding the person changed is a conflict.
- `scripts/install.ts`: layouts first: `layouts/bakery.json` kept as customised is migrated in place (its sha is
  not recorded, so the next install still keeps it), and so is every other `<home>/layouts/*.json` but
  `flockbook.json` (the prototype's, never touched) with a block of any of the three mods; logs `migrated your
  layouts/<name>.json: <n> blocks use the bakers mod`, dry run `would migrate …`; unknown views are reported.
  Then keys: `migrateBakeryKeys(installed, ["layout:bakery", ...the sections of the layouts that mount the Bakery
  shell])`, each change logged
  `migrated your key: <section> <chord> <from> → <to>`, with " (the switcher opens only in a Bakery layout now)"
  for a `mod.open:bakers-switcher` retargeted outside `bakerySections`; then `mergeKeys(…, repo keys)` as
  today. `mod:bakers-switcher` in `keys.json` and the installed legacy mods stay (Task 21).

**Tests (first):**
- `tests/install.test.ts`: `a customised layouts/bakery.json is migrated: its blocks use the bakers routes, the
  person's sizes stay` and `an old default key in layout:bakery is replaced; a key the person changed stays and is
  reported` (Review Focus 1); `a chord the person bound to a legacy target keeps its chord and gets the new
  target` (`layout:bakery` `cmd-j: bakery.overview` → `bakers.overview`; `global` `cmd-alt-k:
  mod.open:bakers-switcher` → `bakers.switcher:open`, logged with the Bakery-layout note); `a clone of the Bakery
  layout is migrated with its own key section` (`layouts/mine.json` with `bakery` and `bakers-ask` blocks → the
  bakers routes; `layout:mine` `ctrl-tab: mod.open:bakers-switcher` → `bakers.switcher`, `ctrl-shift-tab:
  tab.prev` → `bakers.switcher:prev`, `cmd-k: bakery.actions` → `bakers.actions`); `the prototype's flockbook
  layout and its key sections are left alone`; `layout:main's ctrl-shift-tab tab.prev stays`;
  `migrateBakeryLayout and migrateBakeryKeys are idempotent; unknown views are reported`. Existing tests
  retargeted in this commit: `a cmd-k the person binds in layout:bakery stays and is reported` now expects
  `layout:bakery cmd-k is my.palette, not bakers.actions` (`:549-550`); `install brings the bakery mods, layout,
  themes, keys and the helper` expects no `mod:bakers-switcher` section on a fresh home (`:521`).
- `tests/bakery/layout.test.ts`: geometry snapshot unchanged; blocks now `shell.side`, `shell.top`, `ticket.head`,
  `chat.screen`, `ticket.overview`, `ticket.page`, `{ view: "ask.screen", page: true }`, the native `tab-panes`;
  keys equal M3; copied `skeleton` checks: `every Bakery block names a registered route`, `only top has
  window_drag`, `every bakers.<name> in layout:bakery has a bakery.command`, `the bakers layout's keys are
  untouched`.
- `tests/e2e/app.e2e.test.ts`, describe `the Bakery layout in the real Herdr window` (correction 21): before the
  switch it writes `<HOME>/flockbook/config.json` `{"bakers_scope": "all"}`; `switches without mod errors`
  (`layoutName` is `bakery`, `statusErrors` empty); `loads the tickets through the bakers mod` (after
  `bakers.overview`, `bakers.tickets` and `bakers.tickets.all` both reach `error === null`, the explicit success
  a failed load never shows; then `bakers.open:<id>` for one identifier of `openTickets()` makes
  `bakers.ticket.open` equal `<id>`, which happens only when that seeded ticket's row was loaded, `findRow` in
  `focusPending`); `bakers.overview shows the Tickets screen` (`bakery.screen` is `overview`); `bakers.actions
  opens the palette and bakers.switcher replaces it` (`bakery.palette` set, then `bakers-switcher.overlay` set
  and `bakery.palette` null).

**Same look and behaviour:** layout geometry snapshot unchanged; all parity tests green; the remaining
`tests-bakery` run green; CI job `e2e` green on the pushed branch (Step 4a); the live check below. Visible states changed:
none intended; `ctrl-shift-tab` without a switcher reaches `tab.prev` through the mod.

**architecture.test.ts:** none.

- [ ] Step 1: Write the tests → FAIL.
- [ ] Step 2: Change the layout, keys, `scripts/layout.js`, `scripts/install.ts`, `skeleton.test.mjs` → PASS.
- [ ] Step 3: CHECKS, SHUFFLE.
- [ ] Step 4: Commit `feat(bakery): the Bakery layout runs on the bakers mod; installs migrate its layouts and keys`.
- [ ] Step 4a (controller): push the branch to PR #32 and wait for the CI job `e2e`; it must be green before Step 5. A
  failure stops the plan before Step 5.
- [ ] Step 5 (controller; runs without asking again, decision 3): `bun run install:herdr`; `herdr-app check
  ~/.config/herdr-app/mods/bakers` passes; compare with today's 1:1 shots: Tickets, ticket page, Run as chat and
  as terminal, Asks, cmd-K palette, Needs you, settings, switcher; keys: ctrl-tab held + tab + release lands,
  cmd-shift-K stays, Esc cancels and cmd-K works after, ctrl-shift-tab without a switcher goes to the previous
  tab, ctrl-` flips, cmd-B; the bakers layout's ctrl-tab and cmd-K as before. A failure stops the plan before
  Task 21.

### Task 21: Delete the legacy mods and the second test run; retire their installed copies

Depends on: 20. Before Task 22: the old feed may leave `shared` only once nothing reads it (correction 20).

**Files:**
- Delete: `mods/bakery/`, `mods/bakers-ask/`, `mods/bakers-switcher/`, `tests-bakery/`, `tests/bakery-run.test.ts`
- Modify: `package.json` (`test`: `bun test --coverage && bun run coverage`), `bunfig.toml`,
  `scripts/check/coverage.ts` (`readReports` reads `coverage/lcov.info`), `scripts/release/package.ts` (FILES
  without the three mods), `scripts/install.ts` (`MODS = ["bakers"]`, retired mods), `scripts/layout.js`
  (comment), `.github/workflows/ci.yml` (comment), `docs/conventions.md` (rows Tests, Coverage, Second test run
  removed, Release artifact), `tests/{architecture,ci,coverage,install,release-package}.test.ts`,
  `tests/bakery/{screens,flows}.test.ts`, `tests/bakery/scenes.ts` (`renderLegacy` removed),
  `tests/bakery/layout.test.ts` (`BAKERY_ROUTES covers every legacy view` keeps today's view list as a literal:
  `mods/bakery/main.js` is gone), every parity test (legacy side removed), `tests/ui/flockbook.test.ts`,
  `tests/fixtures/bakery.ts` (`world()` loses the resets of `bk/api.js` and `bakers-ask/api.js`)

**Interfaces:**
- `scripts/install.ts`: `RETIRED = ["bakery", "bakers-ask", "bakers-switcher"]`. Each installed
  `<home>/mods/<name>` is removed (log `removed mods/<name>: retired, the bakers mod serves the Bakery`; dry run
  `would remove …`), also when something still names it: no legacy entry point stays supported, because a kept
  Asks or switcher would read a feed that Task 22 ends and a spinner from the removed `mods/bakery/icons`
  (correction 20). Before removing, every remaining reference is named: a `<home>/layouts/*.json` block with
  `mod: "<name>"` (`layouts/<file> block <id> still names the retired mods/<name>`) and a `keys.json` binding
  `mod.open:<name>` or `<name>.…` (`keys.json <section> <chord> still names the retired mods/<name>`); after
  Task 20 these are only the prototype's files and blocks with views that never existed. `keys.json` section
  `mod:bakers-switcher` is removed when its bindings equal `LEGACY_BAKERY_KEYS["mod:bakers-switcher"]`, else kept
  and named (no equivalent scope, M3).

**Tests (first):** `install removes the three retired mods and names what still refers to them` (a prototype
`layouts/flockbook.json` with a `bakers-ask` block and `layout:flockbook` `ctrl-tab: mod.open:bakers-switcher`:
the three directories are gone, both references are logged, the prototype's files are byte-identical); `the
default mod:bakers-switcher section goes; a customised one stays and is named`; `a dry run removes nothing and
says what it would remove`; `the release ZIP holds mods/bakers only`; `readReports reads the one report and fails
without it`; `there is one mod: bakers`; `LICENSE-flockbook names Minchen Lee and the MIT License`; `the Flockbook icon folder holds exactly the Bakery's 30 names` (a literal list; replaces the byte test against `mods/bakery/icons`).

**Same look and behaviour:** `tests/bakery/screens.test.ts` and `flows.test.ts` render only the new routes and
match the snapshots of Task 2 without `-u`: the whole Bakery equals today's. Each parity test loses only its
legacy side; its new-side assertions stay, among them the write assertions of Tasks 6, 9, 12, 13 and 18 (tool,
payload, order and each caller's error words). Visible states changed: the installed legacy mods are gone; a
layout or key that still names one (the prototype's) shows Herdr's missing-mod state and is named in the install
log.

**architecture.test.ts:** `the mods are bakers and the Bakery layout's three` → `there is one mod: bakers`;
`PLANNED` removed (all exist).

- [ ] Step 1: Write the tests → FAIL.
- [ ] Step 2: Delete, then change installer, release, coverage, scripts, CI comment, conventions → PASS.
- [ ] Step 3: CHECKS (one run now), SHUFFLE (tests/ only); `bun run release:package 0.0.0-test` lists no legacy
  mod; `rg -n "mods/(bakery|bakers-ask|bakers-switcher)/" mods/bakers scripts` finds nothing (no file under `mods/bakers/` or
  `scripts/` loads or names a legacy mod's path). The README waits for Task 23; the kept key names (`bakers-ask.state`,
  `bakers-switcher.overlay`, `bakers-switcher.recent`) and the retirement tables' names are outside this check.
- [ ] Step 4: Commit `chore(bakery): remove the legacy Bakery mods and the second test run`.
- Follow-ups (reported to Pascal, not done in this plan): `term` exists twice (`chat/glance.js`, `resources/state.js`); the
  switcher's own `terminalOf`, `why`, `rank` and palette close sit beside `ticket/presenter/bakery.js` (`cliOf`, `rank`,
  `why`) and `ticket/state.js` `closePalette`; `RED` and `YELLOW` exist in the switcher and in `ui/components/marks.js`.

### Task 22: Finish the persisted-state migration

Depends on: 21 (no consumer of the old feed is left, correction 20). Applies decision 1.

**Files:**
- Modify: `mods/bakers/ticket/bakery.js`, `ticket/state.js`, `ticket/view/page.js`, `ticket/view/palette.js`, `chat/state.js`,
  `chat/view/{chat,cli-ask}.js`, `shell/state.js` (the chat log's revision), `tests/harness.ts` (`reset()`),
  `tests/fixtures/bakery.ts` (the seed and read helpers), `tests/bakery/{scenes,normalise}.ts`,
  `tests/bakery/__snapshots__/flows.test.ts.snap`, `tests/ticket/bakery-parity.test.ts` and its snapshot (Task 7's parity
  records the `bakers.tickets` writes), `tests/ticket/bakery.test.mjs`, every other new-side snapshot or `log.shared`
  assertion that holds a moved key (`rg -n "bakers\.(tickets|chat\.log|ticket\.doc)" tests`; Task 10's `openDetail` cases
  are the known one), `tests/e2e/app.e2e.test.ts`
- Create: `tests/ticket/bakery-cold.test.ts`

**Interfaces:**
- Produces: `ticket/bakery.js` keeps `{ mine, all }` in module memory (created on first use), one load at a time
  per scope in memory (no `bakers.tickets.loading.*`), the last rows and the error on failure (a first-ever
  failure stores `{ rows: [], error }`, as `bk/data.js:118-124`), and `setShared("bakery.tickets.rev", { mine:
  Rev | null, all: Rev | null })` after each load or failure, `Rev = { at: number, error: boolean, count: number }`
  (a time, a flag and a row count; the message and the rows stay in memory); `_setForTests(which, data)`. The
  cadence is unchanged: the `ticket.refresh` task every 5000 ms, a load when the last result, success or failure,
  is older than `EVERY_MS = 20000`. The ticket page's document cache (`bakers.ticket.doc`) moves to `ticket/state.js` memory with the revision
  `bakery.ticket.doc.rev`. The chat log (`bakers.chat.log`) moves to `chat/state.js` memory (`chatLog()`, `setChatLog(record
  | null)`; `openRunLog`, Task 10, writes it); its shared revision `bakery.chat.log.rev` (`number | null`, the time it was
  set) stays the on/off flag, because `shell/state.js` imports no module: `canSwitchView` reads it and `showTab`, `showAgent`,
  `openTab` and `showSpace` set it to null to clear (the shell's reads of Task 10); `chat/state.js` treats a null revision as
  "no log" and drops its memory. The consumers read the log through `chatLog()`: `chat/view/chat.js`, `chat/view/cli-ask.js`,
  `ticket/view/palette.js`, `ticket/view/page.js`, `ticket/state.js`. The switcher, the Asks (and its engine) and the sidebar
  already read rows through `bakery.data()` (Tasks 9, 12, 18), so none changes here. On its first
  start the owner sets `bakers.tickets`, `bakers.tickets.all`, `bakers.tickets.loading.mine`,
  `bakers.tickets.loading.all`, `bakers.ticket.doc` and `bakers.chat.log` to null once when they hold a value.
  Durable preferences (`bakers.scope`, `bakery.tickets.project`, `bakery.tab.view`, `bakers.side.*`,
  `bakers-ask.state`, the switcher's recent list, `bakery.config`) stay.
- What the person sees after a Herdr start (decision 1, accepted): memory starts empty, so until the first load
  answers the Tickets screen and the sidebar's Projects show "Loading tickets…", the switcher "Loading tickets…
  (the Bakery layout loads them)", Asks "Waiting for bakers data". When that load fails (offline, a refused
  token), the store holds `{ rows: [], error }` and the views show what Bakery shows today when it has no rows
  and an error: the Tickets screen the red line "bakers: <error>" above "No open tickets.", the sidebar "No open
  tickets on your conductors.", the switcher "No open tickets", Asks "bakers: <error>". This lasts until a load
  succeeds, tried every 20 s; today the last session's rows would show instead. These are the Task 2 scenes
  `*-loading` and `*-error`, whose snapshots stay.

**Tests (first):**
- `tests/bakery/scenes.ts`: the `*-loading` scenes now start cold (`env.shared["bakers.tickets"]` = `FEED_MINE`, as
  the last session left it; the owner's first start runs; the first refresh has not answered), the `*-error`
  scenes the same with the first refresh failing with `ERR` (`bakers auth token` exits 127). Their Task 2
  snapshots must match without `-u`: the same no-rows texts as today, never the persisted rows. Every other
  scene seeds memory with `_setForTests` and stays equal.
- `tests/ticket/bakery-cold.test.ts`: `persisted rows and a failed first refresh: no row survives the start`
  (`bakers.tickets` is null, no `env.shared` value and no rendered text of the four routes contains a `FEED_MINE`
  title, `bakery.tickets.rev.mine` is `{ at: T0, error: true, count: 0 }`, no load at T0 + 19 s, one at
  T0 + 20 s); `persisted rows and a successful first refresh: the loaded rows show` (the Tickets screen lists
  `FEED_MINE`'s five titles, `bakers.tickets` is null, `rev.mine` is `{ at: T0, error: false, count: 5 }`).
- `the window's shared values hold no ticket content` (after a refresh, no value in `env.shared` contains a
  fixture title); `the persisted old feed is cleared once at the first start`; `the shell clears the chat log through its revision` (`showTab` sets
`bakery.chat.log.rev` to null and `chatLog()` is then null; `canSwitchView` is false while a revision is set); `a failed refresh keeps the rows
  in memory and the error` (within a session, Review Focus 4); `every copy redraws after a load` (a `setShared`
  of the revision follows each load).
- `tests/e2e/app.e2e.test.ts` `loads the tickets through the bakers mod` (correction 21): waits until
  `bakery.tickets.rev.mine.error` and `bakery.tickets.rev.all.error` are both `false` (a failure publishes
  `true`); then the same `bakers.open:<id>` → `bakers.ticket.open` check as Task 20.

**Same look and behaviour:** all scenes still equal, the cold `*-loading` and `*-error` ones included; the flows'
snapshot and Task 7's parity snapshot (and any other new-side snapshot holding a moved key) change only by the `setShared`
entries of the moved keys (the reviewer reads each `.snap` diff: the only allowed `-u`, with `tests/ticket/bakery.test.mjs`
retargeted by the helpers). The seed and read helpers of Task 1 now write and read the memory, so the copied tests stay
unchanged, and `tests/harness.ts` `reset()` clears the new memory (`_resetForTests()` of `ticket/bakery.js`, `ticket/state.js`,
`chat/state.js`) so SHUFFLE stays green. Visible states changed: after a Herdr start the Bakery shows its no-rows texts (above) until the
first successful load instead of the last session's rows; offline or with a refused token at start that is the
error state until a load succeeds (decision 1, accepted).

**architecture.test.ts:** none.

- [ ] Step 1: Write the tests → FAIL.
- [ ] Step 2: Implement → PASS.
- [ ] Step 3: CHECKS, SHUFFLE.
- [ ] Step 4: Commit `refactor(ticket): the Bakery's ticket content in memory, only revisions shared`.

### Task 23: README and architecture docs

Depends on: 22. Split from Astra's step 22: the prose is reviewed against the finished code.

**Files:**
- Modify: `README.md` (the Bakery section: one mod, its routes, keys `bakers.*`, the installer's migration of
  layouts and keys, the retired mods and what the install log names, the licence at
  `mods/bakers/LICENSE-flockbook`, no rows after a start until the first load), `docs/architecture.md` (modules
  `ask`, `chat`, `resources`, `phone`; the routes table with M1; the registry types table with M2; the rules:
  `MODULES` from the directories, the write regex, `core/markdown/` beside `ui/markdown/`; the shared writes and
  `WHAT`; the Bakery runtime owner; `openLayout` as the one mixed-overlay exception; "Where state lives" with the
  Bakery's shared keys and `bakery.tickets.rev`; the tests table with `tests/bakery/` and
  `tests/fixtures/bakery.ts`)

**Tests:** none new; a docs task. `rg -n '\x{2014}' README.md docs/architecture.md` (the em dash) finds nothing.

- [ ] Step 1: Write the sections; check every route, type, key and file named exists (`rg` each).
- [ ] Step 2: CHECKS.
- [ ] Step 3: Commit `docs: the Bakery in the bakers mod's architecture`.

## Open questions for Pascal

1. **The prototype layout loses its legacy mods (Task 21).** Decision 1 ends the ticket feed in `shared`
   (Task 22), and a kept legacy Asks or switcher would need it and `mods/bakery/icons`. So the installer removes
   all three legacy mods even when the old `flockbook` layout or its keys still name `bakers-ask` or
   `bakers-switcher`, and names each such place in its log (README already says to remove the prototype once
   the Bakery runs). The alternative is keeping the old feed and assets for the prototype, against decision 1.
   The plan takes the removal unless you say otherwise.

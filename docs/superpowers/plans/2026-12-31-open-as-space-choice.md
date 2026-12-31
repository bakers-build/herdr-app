# Open as Space: Choice and Ticket Implementation Plan

> **Superseded, do not execute.** The spec was revised on 2026-12-31 (one modal *Spaces*). A new plan follows its approval.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** *Open as space* asks among several checkouts and opens an open ticket's worktree.

**Architecture:** `runner/` keeps finding and making spaces. `ticket/` works out folder and machine from its runs and calls the action `space.show` by name.

**Tech Stack:** ES modules with JSDoc, gpui-kit, Bun 1.4.4 tests, Biome.

**Spec:** `docs/superpowers/specs/2026-12-31-open-as-space-choice-design.md`

## Global Constraints

- `ticket/` imports of other modules only `model.js`, `state.js`, `store.js`, `presenter/`, `list/`; `define(` only in `register.js`.
- Texts exactly as in the spec's table; also `Open as space`, `No space opened`.
- No change to `RUN_FIELDS`, dependencies, CI or the layout.
- Each task: failing test, see it fail, code, `bun run check` green, commit.
- Task 2's VM row waits for cw's answer (spec, *Open*).

## Review Focus

- The newest run has no folder yet, an older one has: the older counts (Task 2).
- The newest run was in a VM, an older one was not: off, the folder is the VM run's now (Task 2).
- The machine goes between drawing and click: toast, no space (Task 3).
- The space exists under another name or with a trailing slash: shown, not made again (Task 3).
- The ticket closes while its tab is open: the button goes (Task 3).

### Task 1: The project asks (AC1 to AC5)

**Files:** Modify `mods/bakers/runner/checkout.js`, `runner/operations/space.js`, `README.md`, `docs/architecture.md`. Test `tests/runner/{checkout,space}.test.ts`, `tests/project/context.test.ts`.

- [ ] Test in `space.test.ts`: `served(RUNNERS)` (one here, one on `worker`), `open()` gives one `openOverlay` with headings `This computer`, `cw-framework`, and `runs()` is `[]`. Tests about one checkout serve `[RUNNERS[1]]`. Drop the test of `chosen`.
- [ ] Remove `chosen`; `openSpace` calls `showSpace(checkouts[0])` when `checkouts.length === 1`.
- [ ] `showSpace` does not normalize what it is given yet: it now compares and passes `normalized(folder, herdr)`; test: a folder given with a trailing slash finds its space.
- [ ] README and architecture: "always asks with several". Commit `feat(project): Open as space asks among several checkouts`.

### Task 2: Where a ticket's worktree is (AC6 to AC8)

**Files:** Modify `mods/bakers/ticket/model.js`; create `ticket/presenter/space.js`. Test `tests/ticket/repository.test.ts`, `tests/ticket/space.test.ts` (new); adapt the exact runs in `store.test.ts` and `tests/contract/api.contract.test.ts` (null in lists).

**Produces:** `Run` gains `folder`, `runtime`, `machine` (uuid), each `string | null`, from `worktree_path`, `runtime`, `conductor_id.machine.id`. `spaceOf(detail): { folder, herdr, name, reason } | null`; null: closed; `herdr` null: this computer; `reason` null: can open.

- [ ] Test: `readTicket` gives the three fields, null when absent.
- [ ] Tests of `spaceOf`: closed is null; each row of the spec's table with its exact text; run 3 without a folder and run 2 with one uses run 2; run 3 in `microsandbox` over run 2 on `host` is off; `docker`, `host` and null can open; `name` is the identifier; own machine gives `herdr: null`, `cw-framework` gives `worker`.
- [ ] Write both with `isClosed` (`rules.js`), `connectionTo` and `machineOf` (`machine/state.js`). Commit `feat(ticket): know the folder of a ticket's last run`.

### Task 3: The button (AC6 to AC12)

**Files:** Create `ticket/operations/space.js`; modify `ticket/register.js`, `ticket/view/{run,runs}.js`. Test `tests/ticket/space.test.ts`, `tests/ticket/view/{run,side}.test.ts`.

**Produces:** action `ticket.space` → `openTicketSpace(id)`; async; it reads `getStore().cached(id)`, runs `spaceOf` again, awaits `exec("test", ["-d", folder], { on: herdr, timeout: 15000 })` (not on local Windows) and performs `["space.show", { folder, herdr, name }]`, or notifies `{ title: "No space opened", body: reason, level: "warning" }`.

- [ ] Tests of the action: makes `["space.new", { name: "SHOP-41", folder, machine: "" }]`; shows an existing space of another name; a machine gone since drawing gives the toast and no `space.*`; the ticket's tab stays in `bakers.openTabs` (AC10).
- [ ] View tests: ids `run-space` (header, between `run-execute` and `run-large`) and `runs-space`; off with its reason; absent for a closed ticket and, in the header, before the full read; drawing makes no `space.*` call (AC9, AC11).
- [ ] Write it. `Runs.render` draws the button above `runs.reason`.
- [ ] AC12 tests: exit 1 gives `The folder is gone: <folder>`, also when a space of that folder exists; exit 255 and a rejected `exec` give `The folder could not be checked: <error>`; none calls `space.*` or `layout.select`; the check runs on the run's machine.
- [ ] Commit `feat(ticket): open a ticket's worktree as a space`.

### Task 4: Docs, shots, handover (AC13)

- [ ] README (*Tickets*, the tab Run; VM runs) and `docs/architecture.md` (tree of files, actions, the run's header).
- [ ] The scenes `ticket-idle` and `ticket-run` show the button; `npm run shots`, open every picture. The menu needs two checkouts, which the seed lacks: name it in the handoff.
- [ ] `bun run check`; window tests by name; push; CI job `e2e` green on that commit.

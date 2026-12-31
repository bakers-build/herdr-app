# Spaces Modal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** *Spaces...* in the `...` of a project and of a ticket opens a modal that opens or shows a space per runner.

**Architecture:** `runner/` owns the modal and makes spaces. Who has rows contributes them to the registry type `spaces.of`: `runner/` for projects, `ticket/` for tickets. The project's runner controls move into the modal.

**Tech Stack:** ES modules with JSDoc, gpui-kit, Bun 1.4.4 tests, Biome.

**Spec:** `docs/superpowers/specs/2026-12-31-open-as-space-choice-design.md`

## Global Constraints

- Modules import of one another only `model.js`, `state.js`, `store.js`, `presenter/`, `list/`; `define(` only in `register.js`.
- Texts exactly as in the spec. The app never calls `space.close`.
- No change to `RUN_FIELDS`, dependencies, CI or the layout.
- Each task: failing test, see it fail, code, `bun run check` green, commit.

## Review Focus

- The newest run on a runner has no folder yet, an older one has: the older counts (Task 3).
- The newest run on a runner was in a VM, an older one not: *Open* is off (Task 3).
- The machine goes between drawing and click: toast, no space (Task 1).
- The space has another name or a trailing slash: *Show*, not *Open* (Task 1).
- The modal is open while a runner starts or a machine connects: it redraws (Task 2).

### Task 1: Rows, and opening one

**Files:** Modify `mods/bakers/runner/checkout.js`, `runner/operations/space.js`. Test `tests/runner/{checkout,space}.test.ts`.

**Produces:**
- `SpaceRow = { runner: string, label: string, online: boolean, owner: string | null, herdr: string | null, machine: string, folder: string | null, name: string, reason: string | null }`; `owner` null: you; `herdr` null: this computer; `reason` null: can open.
- `spaceRows(project): SpaceRow[]`, `whyNoRows(project): string | null` in `checkout.js`, in place of `checkoutsOf`, `chosen`, `whyNoCheckout`.
- `spaceOf(row)`: the row's Herdr space or null; `showSpace(row): Promise<void>`, action `space.show`.

- [ ] Tests of rows: another person's runner on a connected machine is listed with `owner`; one on a machine not connected is not; two runners of one folder are two rows; no folder gives `The folder of this runner is not known`; order as today. `whyNoRows` keeps today's texts, `your runner` reworded to `a runner`, `You have no runner in this project` to `This project has no runner`.
- [ ] Tests of `showSpace`: selects or makes as today; compares and passes `normalized(folder, herdr)`; not connected now gives the toast `No space opened` (warning) with the connection's text. First it awaits `exec("test", ["-d", folder], { on: herdr, timeout: 15000 })`, not for a local folder on Windows: exit 1 gives `The folder is gone: <folder>`, also with a space left over; another exit or a rejection `The folder could not be checked: <error>`; none calls `space.*` or `layout.select`.
- [ ] Write it. Commit `feat(runner): spaces of every runner Herdr reaches`.

### Task 2: The modal, at the project

**Files:** Create `runner/view/spaces.js`; modify `runner/register.js`, `runner/view/project.js`, `project/view/{context,properties}.js`, `ui/components/related.js`. Test `tests/runner/{spaces,project}.test.ts`, `tests/project/context.test.ts`, `tests/ui/related.test.ts`.

**Produces:**
- registry `spaces.of`, ids `project` and `ticket`: `{ title(id), rows(id): SpaceRow[], empty(id): string, controls: boolean }`.
- route `runner.spaces` (dialog, modal, width 560), props `{ of, id }`; action `spaces.open(of, id)`; element ids `space-<runner>-open`, `space-<runner>-show`.

- [ ] View tests: title `Spaces: <name>`; *Open* without and *Show* with a space, off with its reason; either closes the modal and performs `space.show`; no row shows `empty`; drawing makes no `space.*` call (AC9); rows are there in the first frame; a changed row redraws (poll with `core/signal.js`).
- [ ] With `controls`, each row holds what `ProjectRunners.runner(r)` draws (Start, Stop and its question, unfolded settings). Keep its tests, run through the modal.
- [ ] `project.action` `space` gets the label `Spaces...`, action `["spaces.open", "project", uuid]`, reason null. The header draws `project.action` as one button `project-more` (`...`) with `openMenu`; the lines of reasons go.
- [ ] Remove `project-runners`, `runner.project`, `space.open` and the then unused `route` of `manage.related`. `project-machines` stays; test that Properties shows no runners (AC14).
- [ ] Commit `feat(project): Spaces modal with the project's runners`.

### Task 3: At the ticket

**Files:** Modify `ticket/model.js`, `ticket/operations/{actions,more}.js`, `ticket/placement.js`, `ticket/register.js`; create `ticket/presenter/spaces.js`. Test `tests/ticket/{repository,spaces,presenter}.test.ts`; adapt exact runs in `store.test.ts` and `tests/contract/api.contract.test.ts` (null in lists).

**Produces:** `Run` gains `folder`, `runtime`, `runner`, `machine` (uuids), each `string | null`, from `worktree_path`, `runtime`, `conductor_id.id`, `conductor_id.machine.id`. `ticketSpaces(id): SpaceRow[]` and `whyNoTicketSpace(id): string` read `getStore().cached(id)`; labels and owners come from `getRunners()`.

- [ ] Tests of rows: one per runner with its newest run that has a folder; `microsandbox` and `sbx` off with `Run <n> worked in a VM: its files are not on the machine`, while `docker`, `host` and null can open; machine not connected: no row, and the empty text is `<machine>: <connection text>`; no folder at all: the spec's text; `name` is the identifier.
- [ ] Tests of the menu: `Spaces...` before Copy identifier with `["spaces.open", "ticket", id]`; absent on a closed ticket (AC7), in the palette too.
- [ ] Write it; `Spaces` last in the placement's `actions`, deviation `actions:spaces` in the README. The ticket's tab stays in `bakers.openTabs` after `space.show` (AC10).
- [ ] Commit `feat(ticket): open a ticket's worktrees as spaces`.

### Task 4: Docs, shots, handover (AC13)

- [ ] README (*Projects*, *Tickets*, *Runners*, VM runs) and `docs/architecture.md` (files, registry types, routes, actions).
- [ ] Scenes: the modal at a project and at a ticket, `project-properties` without runners; `npm run shots`, open every picture.
- [ ] A window test in `tests/e2e/layout.e2e.test.ts`: the modal opens from the header, *Open* brings the terminals to the front.
- [ ] `bun run check`; window tests by name; push; CI job `e2e` green on that commit.

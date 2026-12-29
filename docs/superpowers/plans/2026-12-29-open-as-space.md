# Open as Space Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The open project's button *Open as space* shows the Herdr space of the project's checkout, or makes one.

**Architecture:** `runner/checkout.js` decides which checkout, `runner/operations/space.js` finds or makes the space. A new registry type `project.action` puts the button into the project panel, so `project/` imports neither `runner/` nor `ticket/`.

**Tech Stack:** Plain ES-module JavaScript with JSDoc types, gpui-kit, Bun 1.4.4 tests, Biome.

**Spec:** `docs/superpowers/specs/2026-12-29-open-as-space-design.md`

## Global Constraints

- `core/`, `form/`, `list/`, `ui/` name no module, not even in comments (ticket, runner, machine, project, shell, thread). `define(` only in `register.js`. Module logic imports nothing from `ui/`: open the menu with `openRoute("menu", …)` from `core/router.js`.
- The word "conductor" stays out of the mod's own names.
- `space.new` always gets `machine`: the Herdr name, or `""` for this computer.
- Texts, exact: `Open as space`, `This computer`, `No space opened`, `Loading the runners…`, `The runners could not be read: <message>`, `You have no runner in this project`, `The folder of your runner in this project is not known`, `<machine>: <connection text>` joined by `; `, `The machine of your runner in this project is not known`, and the existing `UNKNOWN_USER`.
- Herdr's runtime has no `setTimeout` or `structuredClone`, and its `localeCompare` ignores options: compare lowercased names.
- No new dependency, default key, layout child, CI or `mod.json` change.
- Every task ends with `bun run check` green (Bun 1.4.4, `bun install --frozen-lockfile` first).

## Review Focus

- The active space is on another machine: a checkout here must still open here, so `machine: ""` (Task 2).
- `/work/shop` and `/work/shop-api`: a common beginning is no match (Task 2).
- Two runners in the same folder, one written with a trailing slash: one checkout, no question (Task 1).
- The machine disconnects between drawing and press: a toast with the reason, no space (Task 2).
- The runners' refresh fails after a good read: the button stays usable (Task 1).

---

### Task 1: Which checkout a project has here

**Files:**
- Create: `mods/bakers/runner/checkout.js`
- Test: `tests/runner/checkout.test.ts`

**Interfaces:**
- Consumes: `getRunners()` (`runner/store.js`: `runners`, `me`, `updated`, `error`), `connectionTo`, `machineOf` (`machine/state.js`), `UNKNOWN_USER` (`machine/model.js`), `classify` (`core/errors.js`), `home` (`herdr`).
- Produces:
  - `@typedef {{ folder: string, herdr: string | null, machine: string, name: string }} Checkout` (folder normalized; herdr null: this computer; machine: its label; name: the project's name)
  - `normalized(folder: string, herdr: string | null): string`
  - `checkoutsOf(project: string): Checkout[]` (own, reachable, once per herdr and folder; this computer first, then by machine, then by folder)
  - `chosen(checkouts: Checkout[]): Checkout | null` (null: none, or the person has to choose)
  - `whyNoCheckout(project: string): string | null` (null when `checkoutsOf` has one)

- [ ] **Step 1: Write the failing tests.** Serve with `world({ jsonapi: { runners } })` and `await store.load()` as `tests/runner/palette.test.ts` does; `RUNNERS`: c1 on `worker` (cw-framework, offline), c2 here, c3 pg's. The stub's home is `/home/dev`.

```ts
const mine = (id: string, folder: string | null, machineId = "m2") => ({ ...RUNNERS[1], id, folder, machineId });

test("AC4: normalized", () => {
  expect(checkout.normalized("/work/shop//", null)).toBe("/work/shop");
  expect(checkout.normalized("/", null)).toBe("/");
  expect(checkout.normalized("~", null)).toBe("/home/dev");
  expect(checkout.normalized("~/shop/", null)).toBe("/home/dev/shop");
  expect(checkout.normalized("~x/shop", null)).toBe("~x/shop");
  expect(checkout.normalized("~/shop/", "worker")).toBe("~/shop");
});
test("AC6: own runners only, offline ones too, this computer first", async () => {
  await served(RUNNERS);
  expect(checkout.checkoutsOf("p1")).toEqual([
    { folder: "/work/acme-shop", herdr: null, machine: "This computer", name: "acme-shop" },
    { folder: "/projects/acme-shop", herdr: "worker", machine: "cw-framework", name: "acme-shop" },
  ]);
});
test("one folder counts once", async () => {
  await served([mine("a", "/work/shop"), mine("b", "/work/shop/")]);
  expect(checkout.checkoutsOf("p1")).toHaveLength(1);
});
test("AC5: chosen", () => {
  const here = (folder: string) => ({ folder, herdr: null, machine: "This computer", name: "s" });
  const there = (folder: string) => ({ folder, herdr: "worker", machine: "cw-framework", name: "s" });
  expect(checkout.chosen([])).toBeNull();
  expect(checkout.chosen([here("/a"), there("/b")])).toEqual(here("/a"));
  expect(checkout.chosen([there("/b")])).toEqual(there("/b"));
  expect(checkout.chosen([here("/a"), here("/b")])).toBeNull();
  expect(checkout.chosen([there("/a"), there("/b")])).toBeNull();
});
```

  AC7, one test per reason, each asserting `whyNoCheckout("p1")` and `checkoutsOf("p1")` = `[]`:
  - before any load: `Loading the runners…`
  - first load fails (`env.fetch` answers 500): starts with `The runners could not be read: `
  - runners read, `me` null (`setMachines({ me: null })` after the load): `UNKNOWN_USER`
  - only `RUNNERS[2]`: `You have no runner in this project`
  - `[mine("a", null)]`: `The folder of your runner in this project is not known`
  - only `RUNNERS[0]`, `env.machines` with `worker` `loading`: `cw-framework: Connecting`
  - two own runners on that machine: the same text once
  - `[mine("a", "/work/shop", "gone")]`, a machine the server does not list: `The machine of your runner in this project is not known`

  And: `RUNNERS` read, then a failing `store.load()`: `whyNoCheckout("p1")` is null.

- [ ] **Step 2: Run** `bun test tests/runner/checkout.test.ts`. Expected: FAIL, cannot find `runner/checkout.js`.
- [ ] **Step 3: Implement `runner/checkout.js`** with the signatures above. Reasons in the spec's order; the machine's name in a reason is `machineOf(uuid).name`. The head comment says that Open as space needs this file and the runner read even without any management of runners (HERDRAPP-64).
- [ ] **Step 4: Run** the same command, expected PASS; then `bun run check`.
- [ ] **Step 5: Commit** `feat(runner): find the checkouts of a project that Herdr reaches`

### Task 2: Show or make its space

**Files:**
- Create: `mods/bakers/runner/operations/space.js`
- Modify: `mods/bakers/ui/components/menu.js` (`Menu`: its width from `props().width`, default 220)
- Modify: `mods/bakers/runner/register.js` (actions `space.open`, `space.show`)
- Test: `tests/runner/space.test.ts`, `tests/ui/menu.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces: `openSpace(project: string): void` (action `space.open`), `showSpace(checkout: Checkout): void` (action `space.show`).

- [ ] **Step 1: Write the failing tests** (`runs()` lists the `run` calls as `[name, args]`; spaces are `{ id, name, folder, machine, active, tabs: [] }`):
  - AC3: no space, `RUNNERS`: exactly `["space.new", { name: "acme-shop", folder: "/work/acme-shop", machine: "" }]`, also while the active space is on `worker`.
  - AC3: only `RUNNERS[0]`: `space.new` with `/projects/acme-shop`, `machine: "worker"`.
  - AC2: a space `{ id: "s7", name: "renamed", folder: "/work/acme-shop/", machine: null }`: exactly `["space.select", { id: "s7" }]`.
  - AC4: runner folder `~/shop`, space folder `/home/dev/shop`: selected. Without the space: `space.new` gets `/home/dev/shop`.
  - AC2: the same folder on `worker`, and `/work/acme-shop-api` here, are no match: `space.new`.
  - Two matches, the second active: the second is selected.
  - AC5: two folders here and one on `worker`: no `run`; one `openOverlay` with `width: 420` and `props: { view: "menu", width: 420, items }`, `items` being heading `This computer` (`heading: true, disabled: true`), its two folders (`sub: true`), heading `cw-framework`, its folder; each folder's `action` is `["space.show", checkout]`. Performing one selects or makes that space. Without a choice nothing else is called.
  - AC9: `env.machines` empty at the press: no `run`, one `notify` `{ title: "No space opened", body: whyNoCheckout("p1"), level: "warning" }`.
  - `menu.test.ts`: `props.width` 420 draws the picker with `w(420)`; without it `w(220)`.
- [ ] **Step 2: Run** `bun test tests/runner/space.test.ts tests/ui/menu.test.ts`. Expected: FAIL on the missing file and on `w(420)`.
- [ ] **Step 3: Implement** both functions, the menu width and the two actions. A comment at `machine: ""` says why: without it Herdr takes the active space's machine. A comment at `run` says that Herdr itself shows a refusal as a toast.
- [ ] **Step 4: Run** the same command, expected PASS; then `bun run check`.
- [ ] **Step 5: Commit** `feat(runner): show or make the space of a checkout`

### Task 3: The button in the open project

**Files:**
- Modify: `mods/bakers/project/view/context.js` (`header`, `check`)
- Modify: `mods/bakers/runner/register.js` (`define("project.action", "space", …)`)
- Modify: `README.md` (section Projects), `docs/architecture.md` (module list, registry table and its "who reads what", the list of rules)
- Test: `tests/project/context.test.ts`, `tests/architecture.test.ts`

**Interfaces:**
- Consumes: `whyNoCheckout`, action `space.open`.
- Produces: registry type `project.action`: `{ order, label, of(project: string) → { action: any[], reason: string | null } }`. Element ids: button `project-action-<id>`, reason `project-action-reason-<id>`.

- [ ] **Step 1: Write the failing tests**
  - AC1: the header's texts are the present ones followed by `Open as space`; a click runs `space.new` for `/work/acme-shop`.
  - AC7: with `runners: []` the button is disabled with the tooltip, and the node `project-action-reason-space` shows `You have no runner in this project`. With a checkout that node is absent.
  - AC8: only `RUNNERS[0]`, `worker` `ready`: enabled; set `env.machines` `worker` to `unavailable`, `fireTimers(300)`: the mounted copy was notified and shows the reason; back to `ready`: enabled again. The same for a runner that appears with a later `runners.load()`.
  - AC10, `architecture.test.ts`: no edge from `project/` to `ticket/` or `runner/`.
- [ ] **Step 2: Run** `bun test tests/project tests/architecture.test.ts`. Expected: FAIL on the header texts and the missing ids; the AC10 test passes from the start, since it guards what holds today.
- [ ] **Step 3: Implement.** Buttons as the two existing ones (`h: 24, size: 12`), the reason below the row, 11 px, muted. `check` adds every action's `of(uuid)` to `seen`.
- [ ] **Step 4: Document.** README: what the button does, which checkout it takes, when it asks, and the limit (symlinks, and `~` on other machines, are not resolved: Herdr may make a second space or refuse the folder). `docs/architecture.md`: the two new files and `project.action`.
- [ ] **Step 5: Run** `bun run check`, expected: all green.
- [ ] **Step 6: Commit** `feat(project): open a project as a Herdr space`

## Manual check

In a real Herdr with the branch installed (`bun install`, `bun run install:herdr`, `herdr-app do layout.switch --name bakers`). No test covers these; report each as run or not run.

1. **M1, AC3:** show a space on another machine, open a project with a checkout here, press *Open as space*: the new space is on this computer and its terminal starts in the checkout.
2. **M2, AC2:** rename that space, show another, press again: the renamed space shows and no second one is made.
3. **M3, AC3:** a project whose only reachable checkout is on another machine: the space is made there.
4. **M4, AC9:** move the checkout away for a moment, close its space, press: Herdr's toast `space.new failed` gives the reason. This was only read in Herdr's source. If no toast appears, `runner/operations/space.js` has to run `herdr-app do space.new <json>` and show its `error`, as `setLayout` in `core/herdr.js` does.

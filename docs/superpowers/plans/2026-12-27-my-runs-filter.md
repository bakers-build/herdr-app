# My runs filter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Tickets filter "Needs me" becomes "My runs": the open tickets with an active run on a conductor the signed-in user owns.

**Architecture:** `listRuns` reads each run's conductor and that conductor's owner in the search it already makes. The store puts the owners of a ticket's active runs on its record (`runOwners`); one rule in `ticket/rules.js` compares them with the signed-in user. The filter, its counts, the rail, the status item and the "Tickets n" tab all use that rule.

**Tech Stack:** Plain ES-module JavaScript with JSDoc types, JSON:API, Bun 1.4.4 tests, Biome.

**Spec:** the Design section below; acceptance criteria AC1 to AC7 in the ticket's qualification.

## Design

- **Active run:** `closed` is false. **Mine:** the uuid of the run's own conductor's owner (`bb_run.conductor_id` -> `bb_conductor.owner_user_id`) is the signed-in user's uuid. Not the ticket's current conductor (it may have changed since), nor names or machines.
- **One match is enough:** a ticket with several active runs matches when any is on a conductor of mine.
- **Unknown means no match:** no user, no conductor or no readable owner. The toggle stays clickable and counts 0. It does not fall back to showing everything, as Mine does.
- **Closed tickets never match,** as with Needs me; so Recently closed with My runs on lists nothing.
- **The reason stays separate:** `deriveWhy`, the reason lines, the Needs-you card, "Claude Code needs you", `waitsForRunner` and the question toast (`ticket/needs.js`) do not change.
- **Look stays:** the counts keep their place, weight and `blocked` color. Only the words change.
- **Not chosen:** a second search for my conductors (one more request on each refresh, and two answers to reconcile); the runner store (it loads only when the management overlay asks).

## Global Constraints

- Label everywhere: `My runs`. Status item: `My runs 2`. Rail: `b 2`, aria `bakers, My runs: 2 tickets` / `bakers, My runs: 1 ticket`. Empty text: `No other active runs on your runners.`
- Names: filter field `myRuns` (was `needsMe`), control id `filter-my-runs`, list id `my-runs`, file `ticket/list/my-runs.js`, store method `myRuns(projects)` (was `needs`), `publishMyRuns` (was `publishNeeds`), shared key `bakers.myRuns` (was `bakers.needs`, same shape `{count, ids, updated}`).
- The list sorts by `since`, oldest first, as Needs me did.
- No new request, dependency, or change to CI or `mod.json`. Earlier files under `docs/superpowers/` stay as they are.

## Review Focus

- The signed-in user cannot be read: nothing matches and the filter shows no error (Tasks 2 and 3).
- The server leaves a conductor out of `included` (not readable): its run is not mine and the list still loads (Task 1).
- The user's read answers after the first count was shared: the rail count follows without waiting for the next 60 s refresh (Task 3).
- The ticket was moved to another conductor while its run goes on: the run's conductor decides (Task 1).
- A shared filter saved by the old version holds `needsMe: true`: it filters nothing and does not count as active (Task 2).

---

### Task 1: Runs carry the owner of their conductor

**Files:**
- Modify: `mods/bakers/ticket/repository.js` (`RUN_FIELDS`, `listRuns`), `mods/bakers/ticket/model.js` (`Run`, `toRun`)
- Modify: `tests/fixtures/shop.ts` (run `r1` of `u41` gets `runner: "c1"`; the default runner `c1` gets `owner: "u-me"`)
- Test: `tests/ticket/repository.test.ts`, `tests/contract/api.contract.test.ts`

**Interfaces:**
- Produces: `Run.owner: string | null`, the uuid of the run's conductor's owner; null when not read or not readable. `listRuns(tabs)` keeps its signature.

- [ ] **Step 1: Write the failing tests** in `repository.test.ts`. In the existing test "listRuns searches the runs ... sparse", set `RUN_FIELDS` to `fields[bb_run--bb_run]=state,agent,harness,started_at,closed,ticket_id,conductor_id`, and replace its `not.toContain("include=")` with:

```ts
expect(u).toContain("include=conductor_id");
expect(u).toContain("fields[bb_conductor--bb_conductor]=owner_user_id");
```

New tests, each serving tickets with their own `runs` and `runners` through the fixture backend:

```ts
// "listRuns gives each run the owner of its own conductor":
// ticket on runner c2 (owner u-pg), its open run on c1 (owner u-me)
expect(runs.get("a1")?.[0].owner).toBe("u-me");

// "a run whose conductor or owner cannot be read has no owner":
// a1: conductor omitted from `included` (omit: ["bb_conductor--bb_conductor"]);
// a second case: run without a conductor; a third: conductor without an owner
expect(runs.get("a1")?.[0].owner).toBeNull();
```

- [ ] **Step 2: Run them.** `bun test tests/ticket/repository.test.ts`. Expected: FAIL, the include is missing and `owner` is undefined.
- [ ] **Step 3: Implement.** Add `conductor_id` to the run fields and `"bb_conductor--bb_conductor": ["owner_user_id"]` to the same fieldset object; pass `include: ["conductor_id"]` in both searches of `listRuns`; `toRun` sets `owner: r.conductor_id?.owner_user_id?.id ?? null`.
- [ ] **Step 4: Extend the contract test** "the sparse list keeps what the list reads, and listRuns equals include=runs": include `["runs", "runs.conductor_id"]` in the full read, and expect `owner: r.conductor_id?.owner_user_id?.id ?? null` on each run. In "the bb_run search by project, closed and identifier with a fieldset is accepted", send the new fieldset and include. The contract job in CI is the proof that the real server accepts them.
- [ ] **Step 5: Run** `bun test tests/ticket/repository.test.ts`. Expected: PASS. Other suites that compare whole runs gain `owner`; update those expectations only.
- [ ] **Step 6: Commit** `feat(ticket): read who owns the conductor of each run`

### Task 2: The rule, the record and the filter

**Files:**
- Modify: `mods/bakers/ticket/rules.js`, `mods/bakers/ticket/store.js` (facts, `row`, `needs`, `publishNeeds`, comments), `mods/bakers/ticket/filter.js`, `mods/bakers/ticket/list/index.js`, `mods/bakers/ticket/register.js`
- Rename: `mods/bakers/ticket/list/needs-me.js` -> `mods/bakers/ticket/list/my-runs.js`
- Modify callers so the suite loads: `ticket/window.js`, `ticket/view/{list,rail,status,context}.js`
- Test: `tests/ticket/store.test.ts`, `tests/ticket/filter.test.ts`, `tests/ticket/list.test.ts`, `tests/main.test.ts`, `tests/project/filter.test.ts`

**Interfaces:**
- Consumes: `Run.owner` (Task 1).
- Produces:
  - `rules.js`: `runOwners(runs: any[]): string[]`, the distinct owners of the runs that are not closed, without nulls; `onMyRunner(record: any, user: { uuid?: string } | null): boolean`.
  - record field `runOwners: string[]`, `[]` for a closed ticket.
  - `filter.js`: `Filter.myRuns: boolean`, `counts().myRuns: number`; the `User` typedef gains `uuid`.
  - `store.myRuns(projects?: string[]): { count: number, ids: string[] }`, sorted by `since` ascending; `publishMyRuns(): void` shares `bakers.myRuns`.

- [ ] **Step 1: Write the failing tests.**

`store.test.ts` (give the fake runs `owner`: r1 `"u-me"` open, r2 `"u-me"` closed, r3 `"u-pg"` open; `currentUser` answers `{ uuid: "u-me", name: "pg", names: ["pg"] }`):

```ts
expect(runOwners([{ closed: false, owner: "a" }, { closed: false, owner: "a" }, { closed: true, owner: "b" }, { closed: false, owner: null }])).toEqual(["a"]);
expect(onMyRunner({ runOwners: ["b", "a"] }, { uuid: "a" })).toBe(true);
expect(onMyRunner({ runOwners: ["b"] }, { uuid: "a" })).toBe(false);
expect(onMyRunner({ runOwners: ["a"] }, null)).toBe(false);
expect(onMyRunner({ runOwners: [] }, {})).toBe(false);
expect(onMyRunner({}, { uuid: "a" })).toBe(false);
// after load: the question without my run, the plan and the review do not match
expect(store.myRuns()).toEqual({ count: 1, ids: ["SHOP-41"] });
// the same store when currentUser answers null, and when it throws
expect(store.myRuns()).toEqual({ count: 0, ids: [] });
expect(store.error).toBeNull();
```

Move the sorting and project tests of `needs()` to `myRuns()`, with my open runs on two tickets of p1 and one of p2: all three in `since` order, `myRuns(["p1"])` the two, `myRuns(["p2"])` the one. Add a closed ticket with an open run of mine: it is not in `myRuns()`. The `deriveWhy` tests stay untouched and green.

`filter.test.ts` records: `runOwners: ["u1"]` on SHOP-41 (working) and SHOP-57 (qualification, no `why`), `["u2"]` on SHOP-58, `[]` on SHOP-56 and SHOP-60, which keep their `why`:

```ts
expect(run({ myRuns: true })).toEqual(["SHOP-41", "SHOP-57"]);
expect(run({ myRuns: true, state: "working" })).toEqual(["SHOP-41"]);
expect(run({ myRuns: true, type: "feature" })).toEqual(["SHOP-57"]);
expect(run({ myRuns: true, label: "auto", mine: true })).toEqual(["SHOP-41"]);
expect(run({ myRuns: true }, null)).toEqual([]);
expect(counts(records, user).myRuns).toBe(2);
expect(counts(records, null).myRuns).toBe(0);
expect(counts(records, user, { ...DEFAULT_FILTER, myRuns: true }).states).toEqual({ qualification: 1, plan: 0, working: 1, review: 0 });
expect(listForFilter({ ...DEFAULT_FILTER, myRuns: true }).def.id).toBe("my-runs");
// a filter the old version shared
env.shared["bakers.filter"] = { needsMe: true, mine: false, state: "open", label: null, type: null };
expect(isActive(currentFilter(), user)).toBe(false);
expect(applyFilter(records, currentFilter(), { user })).toHaveLength(5);
```

Convert the other `needsMe` cases there (AND with Mine, every count is what its choice shows, project choice) to `myRuns` with the same structure. `list.test.ts`: list `my-runs` sorts by `since` ascending, drops closed records, and is the fallback of `listFor("nope")`. `main.test.ts`: list ids `["my-runs", "open", "closed"]`.

- [ ] **Step 2: Run** `bun test tests/ticket/store.test.ts tests/ticket/filter.test.ts tests/ticket/list.test.ts tests/main.test.ts`. Expected: FAIL on the missing exports.
- [ ] **Step 3: Implement** the interfaces above. `applyFilter` uses `(!f.myRuns || onMyRunner(r, user))`; `store.myRuns` filters its records by `onMyRunner(r, store.user)` and the projects. The definition `my-runs` has `label: "My runs"`, `derived: [(r) => !r.closed]` (the filter chooses the tickets, the list only sorts them), the old `sort`, `exposed` and `count`, and the new empty text. Rename the callers.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ticket): filter by active runs on my conductors`

### Task 3: Every place that shows it, and the docs

**Files:**
- Modify: `mods/bakers/ticket/view/list.js` (toggle, `needsFor`, comments), `ticket/view/rail.js`, `ticket/view/status.js`, `ticket/presenter/counts.js`, `ticket/register.js` (`decorate` comment), `ticket/window.js` (comment), `mods/bakers/list/run.js` (comment on `derived`)
- Modify: `README.md` (Tickets tab row), `docs/architecture.md` (filter, `list/`, registry table, lookup steps, `derived`, shared keys), `docs/screenshots.md` (R2-4 filter, Status bar row)
- Test: `tests/ticket/view/list-header.test.ts`, `tests/ticket/view/list.test.ts`, `tests/ticket/presenter.test.ts`, `tests/shell/{status,rail-and-toast,tabs}.test.ts`, `tests/ui/menu.test.ts`, `tests/golden.test.ts` and its snapshot, `tests/e2e/app.e2e.test.ts`; `bakers.needs` -> `bakers.myRuns` in every other test that sets it

**Interfaces:**
- Consumes: `counts().myRuns`, `store.myRuns(projects)`, `publishMyRuns()`, `bakers.myRuns` (Task 2).

- [ ] **Step 1: Write the failing tests.**

```ts
// list-header: with the shop fixture only SHOP-41 has a run of u-me
expect(ids.slice(0, 2)).toEqual(["filter-projects", "filter-my-runs"]);
expect(texts(find(root, "filter-my-runs"))).toEqual(["My runs", "1"]);
click(find(root, "filter-my-runs")); // shares { ...DEFAULT, myRuns: true }; a second click clears it
// list-header, signed-in user unknown: count "0", a click lists no row, and the
// text is "Nothing matches these filters."
// presenter
expect(railLabel(2)).toEqual({ text: "b 2", aria: "bakers, My runs: 2 tickets", tone: "blocked" });
expect(railLabel(1).aria).toBe("bakers, My runs: 1 ticket");
// statusParts, count 2: { text: "My runs 2", tone: "blocked", strong: true }; count 0: no such part
// status
expect(texts(root)).toEqual(["All projects", "My runs 1", "updated 1m ago"]);
expect(env.shared["bakers.myRuns"]).toMatchObject({ count: 1, ids: ["SHOP-41"] });
// rail click and status click share { ...DEFAULT_FILTER, myRuns: true }
```

In `list.test.ts`, the user's read answers after the tickets and after the first shared count: before it `bakers.myRuns.count` is 0, after the next check (`CHECK_MS`) it is 1, without another ticket read. The question toast test in `rail-and-toast.test.ts` keeps its assertions, and also passes for a ticket whose run is not mine.

- [ ] **Step 2: Run** `bun test tests/ticket tests/shell tests/ui`. Expected: FAIL on the old label and texts.
- [ ] **Step 3: Implement.** The toggle: `toggle("filter-my-runs", f.myRuns, "My runs", n.myRuns, { myRuns: !f.myRuns })`. In `check`, the key of the last shared count (rename `needsFor` to `myRunsFor`) holds the chosen projects and `store.user?.uuid`; leave the `scope` that keys the server list as it is.
- [ ] **Step 4: Update the docs** with the new name, rule and shared key. Under the README's Tickets tab row add: My runs lists the tickets with an active run on one of your runners.
- [ ] **Step 5: Regenerate the snapshot** with `bun test tests/golden.test.ts --update-snapshots` and read its diff: only the filter control, the counts and texts, and the cards My runs no longer lists may change.
- [ ] **Step 6: Search for leftovers:** `git grep -nEi "needs.?me|bakers\.needs|publishNeeds|need you" -- mods tests README.md docs ':!docs/superpowers'`. Expected: only `needsMe` in the old-shared-filter test. "needs you" (reason lines, agent line, card) stays.
- [ ] **Step 7: Run** `bun run check`. Expected: exit 0, coverage above the floor.
- [ ] **Step 8: Commit** `feat(ticket): My runs replaces Needs me in the bar, rail and status`

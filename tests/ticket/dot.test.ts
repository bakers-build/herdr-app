// The dot of a ticket's run, in the tree and in the project's Runs: each status reaches the row.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { activeSpace, applies, backend, live, NOW, resetMod } from "../fixtures/shop";
import { env, find, flush, load, mount, reset } from "../harness";

const { openProject }: any = await import("../../mods/bakers/project/state.js");
const store: any = await import("../../mods/bakers/ticket/store.js");
const { ticketDot }: any = await import("../../mods/bakers/ticket/presenter/dot.js");

const MIN = 60_000;
beforeEach(() => {
  reset();
  resetMod();
  setSystemTime(new Date(NOW));
});
afterEach(() => setSystemTime());

const ticket = (id: string, runs: any[]) => ({
  id: id.toLowerCase(),
  identifier: id,
  title: `Title ${id}`,
  state: "working",
  project: "p1",
  runs,
});
const run = (state: string, number = 3) => ({
  id: `r${number}`,
  number,
  state,
  agent: "claude",
  started_at: new Date(NOW - 60 * MIN).toISOString(),
  closed: false,
});

/** The tooltip of SHOP-1's dot, by its state, in the tree and in Runs. */
async function dots(runs: any[], terminal?: any, since?: number) {
  activeSpace();
  env.shared["bakers.unfolded"] = ["p1"];
  const projects = [{ id: "p1", name: "acme-shop", key: "SHOP", workspace: null }];
  backend({ jsonapi: { tickets: [ticket("SHOP-1", runs)], projects } });
  openProject("p1");
  await applies();
  await store.ready();
  env.terminals = terminal ? [live("t7", "SHOP-1", terminal)] : [];
  env.agents = since === undefined ? [] : [{ address: "t7", since }];
  const Bakers = await load("bakers/main.js");
  const of = async (view: string, row: string) => {
    const copy = mount(Bakers, { view });
    await flush();
    const at = find(copy.render(), row);
    const names = ["blocked", "waiting", "unknown", "working", "starting", "idle"];
    return Object.fromEntries(
      names
        .map((n) => [n, find(at, `run-dot-${n}`)?.calls.tooltip[0]])
        .filter(([, title]) => title !== undefined),
    );
  };
  return [await of("ticket.tree", "row-SHOP-1"), await of("ticket.project-runs", "related-SHOP-1")];
}

test.each([
  [
    "running",
    { status: "blocked", report: { kind: "question" } },
    5,
    { blocked: "Blocked · Asked a question · 5m" },
  ],
  ["running", { status: "idle" }, 12, { waiting: "Waiting · idle for 12m" }],
  ["running", undefined, undefined, { unknown: "Unknown · No live run terminal" }],
  ["running", {}, undefined, { unknown: "Unknown · Its terminal reports no status" }],
  ["running", { status: "working" }, 60, { working: "Working" }],
  ["claimed", undefined, undefined, { starting: "Starting" }],
  ["running", { status: "done" }, 5, { idle: "Idle" }],
] as [string, any, number | undefined, any][])(
  "a %s run with the terminal %p",
  async (state, terminal, ago, expected) => {
    const since = ago === undefined ? undefined : NOW - ago * MIN;
    expect(await dots([run(state)], terminal, since)).toEqual([expected, expected]);
  },
);

test("with only an earlier run's terminal the run has none here", async () => {
  const expected = { unknown: "Unknown · No live run terminal" };
  expect(await dots([run("running", 4)], { status: "idle" })).toEqual([expected, expected]);
});

test("without a run there is a dot only while a terminal is blocked", async () => {
  expect((await dots([], { status: "working" }))[0]).toEqual({});
  env.terminals = [live("t7", "SHOP-1", { status: "blocked" })];
  const row = { ...store.getStore().records()[0] };
  expect(ticketDot(row)).toEqual({ state: "blocked", title: "Blocked · Waits for you" });
});

test("a closed ticket the store does not hold has no dot", () => {
  const { id, uuid, runs, machine } = store.getStore().row({
    id: "u9",
    identifier: "SHOP-9",
    title: "Gone",
    state: "done",
    closed: true,
  });
  expect(ticketDot({ id, uuid, runs, machine })).toBeNull();
});

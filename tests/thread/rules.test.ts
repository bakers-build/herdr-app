// thread/rules: who may start a thread here, and why one cannot be opened.
import { beforeEach, expect, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import { broken, CORE, intercept, opened, read, terminalOf, thread } from "../fixtures/threads";
import { env, reset } from "../harness";

const rules: any = await import("../../mods/bakers/thread/rules.js");
const model: any = await import("../../mods/bakers/thread/model.js");
const store: any = await import("../../mods/bakers/thread/store.js");
const runners: any = await import("../../mods/bakers/runner/store.js");

beforeEach(() => {
  reset();
  resetMod();
});

/** Why the thread cannot be opened, read as t1. */
async function why(state: string, o: any = {}, extra: any = {}) {
  await read([thread("t1", state, o)], extra);
  return rules.whyNotOpen(store.threadOf("t1"));
}
const inExecutor = (executor: string | null) => ({
  runs: [{ id: "r1", n: 1, state: "running", executor }],
});
const closedAs = (state: string, closed = true) => ({ runs: [{ id: "r1", n: 1, state, closed }] });
const failed = { runs: [{ id: "r1", n: 1, state: "failed" }] };

test("new", async () => expect(await why("new")).toBe("Not started"));

test("waiting, and waiting for a runner that is offline", async () => {
  expect(await why("waiting")).toBe("Waiting for its runner");
  expect(await why("waiting", { runner: "c1" })).toBe("Waiting for its runner, which is offline");
});

test("resolved, failed with bakers' reason when it has one, or stopped", async () => {
  const bakers_thread_read = () => ({ reason: "No agent x" });
  expect(await why("ended", closedAs("cancelled"))).toBe("Resolved");
  expect(await why("ended", failed)).toBe("Failed");
  resetMod();
  expect(await why("ended", failed, { bakers_thread_read })).toBe("Failed: No agent x");
  expect(await why("ended", { runner: null, runs: [] })).toBe("Stopped: Its runner was deleted");
});

test("outcomeOf: what an ended thread came to, by its newest run and its runner", async () => {
  const gone = "Its runner was deleted";
  const table: [string, any, string | null, string | null][] = [
    ["running", {}, null, null],
    ["ended", closedAs("failed"), "failed", null],
    ["ended", closedAs("expired"), "stopped", "Its runner did not start it in time"],
    ["ended", { runner: null, runs: [] }, "stopped", gone],
    ["ended", { runner: null, ...closedAs("cancelled", false) }, "stopped", gone],
    ["ended", { runner: null, ...closedAs("cancelled") }, "resolved", null],
    ["ended", closedAs("cancelled"), "resolved", null],
    ["ended", closedAs("cancelled", false), "resolved", null],
    ["ended", closedAs("done"), "resolved", null],
    ["ended", { runs: [] }, "resolved", null],
  ];
  for (const [state, o, outcome, reason] of table) {
    await read([thread("t1", state, o)]);
    const t = store.threadOf("t1");
    expect([state, o, model.outcomeOf(t), model.whyStopped(t)]).toEqual([
      state,
      o,
      outcome,
      reason,
    ]);
    resetMod();
  }
});

test("someone else's running thread with a live terminal here still does not open", async () => {
  env.terminals = [terminalOf("t1")];
  expect(await why("running", { runner: "c3" })).toBe("Only pg can open it");
});

test("a live terminal opens, whatever the run's executor says", async () => {
  env.terminals = [terminalOf("t1")];
  expect(await why("running", inExecutor("orca"))).toBeNull();
  env.terminals = [terminalOf("t1", "worker/t7")];
  expect(rules.whyNotOpen(store.threadOf("t1"))).toBeNull();
});

test("a finished terminal, or another thread's, does not count", async () => {
  env.terminals = [terminalOf("t1", "t7", { state: "exited" }), terminalOf("t2", "t8")];
  expect(await why("running")).toBe("No live terminal");
});

test("another executor is named, before the machine", async () => {
  expect(await why("running", { ...inExecutor("orca"), runner: "c1" })).toBe(
    "Its terminal is in orca, not in Herdr",
  );
});

test("a machine Herdr is not connected to is named, with how Herdr reaches it", async () => {
  await read([thread("t1", "running", { runner: "c1" })]);
  env.machines = [
    { name: null, layout: "ready" },
    { name: "worker", layout: "unavailable" },
  ];
  expect(rules.whyNotOpen(store.threadOf("t1"))).toBe(
    "On cw-framework: Not reachable: Herdr cannot reach it",
  );
});

test("an unknown executor without a terminal: No live terminal", async () => {
  expect(await why("running", inExecutor(null))).toBe("No live terminal");
});

test("isMine: the runner's owner decides; without a runner the thread's own", async () => {
  await read([
    thread("a"),
    thread("b", "running", { runner: "c3" }),
    thread("c", "new", { runner: null }),
    thread("d", "ended", { runner: null, owner: "u-me" }),
  ]);
  expect(["a", "b", "c", "d"].map((id) => rules.isMine(store.threadOf(id)))).toEqual([
    true,
    false,
    false,
    true,
  ]);
});

const only = (...of: any[]) => ({ jsonapi: { runners: of } });
const [c1, c2, c3] = CORE;

test("offeredRunners: my own of this project in herdr-core, online first", async () => {
  await opened(
    [],
    only(
      c1,
      c2,
      c3,
      { ...c2, id: "c4", project: "p2" },
      { ...c2, id: "c5", executor: null },
      {
        ...c2,
        id: "c6",
        executor: "orca",
      },
    ),
  );
  expect(rules.offeredRunners("p1").map((r: any) => r.uuid)).toEqual(["c2", "c1"]);
  expect(rules.whyNoNew("p1")).toBeNull();
});

test("whyNoNew: none of my own, or none in herdr-core", async () => {
  const none = "You have no runner in this project whose executor is herdr-core";
  await opened([], only(c3));
  expect(rules.whyNoNew("p1")).toBe(none);
  resetMod();
  await opened([], only({ ...c2, executor: "orca" }, { ...c1, executor: null }));
  expect(rules.whyNoNew("p1")).toBe(none);
});

test("whyNoNew: only runners of mine whose executor is unknown", async () => {
  await opened([], only({ ...c2, executor: null }, c3));
  expect(rules.whyNoNew("p1")).toBe(
    "bakers does not know the executor of your runner in this project yet",
  );
});

test("whyNoNew: the runners are still read, or could not be read", async () => {
  await opened([], {}, { runners: false });
  expect(rules.whyNoNew("p1")).toBe("Loading the runners…");
  intercept("/bb_conductor/", broken);
  await runners.load();
  expect(rules.whyNoNew("p1")).toBe("HTTP 500: bb_conductor/bb_conductor");
});

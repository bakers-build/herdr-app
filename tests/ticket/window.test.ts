// The ticket module's window task: leftover ticket tabs from the time tickets opened as tabs are
// closed once per window; the Tickets tab stays.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { activeSpace, backend, resetMod } from "../fixtures/shop";
import { env, flush, reset, runs } from "../harness";

const { windowTask } = await import("../../mods/bakers/ticket/window.js");

const modPane = (tab: string) => ({
  pane: `p-${tab}`,
  terminal: null,
  mod: "bakers",
  tab,
  title: "bakers",
});

beforeEach(() => {
  reset();
  resetMod();
});

afterEach(() => setSystemTime());

test("the window task closes leftover ticket tabs once, never the Tickets tab", async () => {
  activeSpace();
  backend();
  env.spaces[0].tabs.push(
    { id: "t5", name: "SHOP-41 working", index: 2 },
    { id: "t6", name: "SHOP-49 closed", index: 3 },
  );
  env.panes = ["t5", "t6"].map(modPane);
  const task = windowTask();
  await task.run();
  await flush();
  const closes = () => runs().filter((r) => r[0] === "tab.close");
  expect(closes()).toEqual([
    ["tab.close", { id: "t5" }],
    ["tab.close", { id: "t6" }],
  ]);
  env.calls.length = 0;
  await task.run();
  await flush();
  expect(closes()).toEqual([]);
  expect(runs().some((r) => r[0] === "tab.rename")).toBe(false);
});

test("the sweep leaves a tab with an agent or a terminal pane, whatever its name", async () => {
  activeSpace();
  backend();
  env.spaces[0].tabs.push(
    { id: "t5", name: "SHOP-41 working", index: 2, panes: 1, status: null },
    { id: "t7", name: "ABC-12 notes", index: 3, panes: 2, status: null },
    { id: "t8", name: "SHOP-56 plan", index: 4, panes: 1, status: "working" },
  );
  env.panes = [
    modPane("t5"),
    modPane("t7"),
    { pane: "p-t7b", terminal: "t3", tab: "t7", title: "zsh" },
    modPane("t8"),
  ];
  await windowTask().run();
  await flush();
  expect(runs().filter((r) => r[0] === "tab.close")).toEqual([["tab.close", { id: "t5" }]]);
});

// HERDRAPP-51 review N4
test("the first good load after a failed one posts no toast for questions already open", async () => {
  activeSpace();
  backend();
  const serve = env.fetch;
  env.fetch = async () => new Response("down", { status: 500 }) as any;
  const task = windowTask();
  await task.run();
  env.fetch = serve;
  const { getStore } = await import("../../mods/bakers/ticket/store.js");
  await getStore().refresh();
  await task.run();
  expect(getStore().needs().count).toBeGreaterThan(0);
  expect(env.calls.filter((c) => c.fn === "notify")).toEqual([]);
});

// HERDRAPP-51 review N1: without a Tickets list the window serves an overlay's request.
test("a requested refresh is read once by the window's own task", async () => {
  activeSpace();
  backend();
  const { getStore, ready, requestRefresh } = await import("../../mods/bakers/ticket/store.js");
  const { get } = await import("../../mods/bakers/core/registry.js");
  await ready();
  const reads = () =>
    env.calls.filter((c) => c.fn === "fetch" && /bb_run\/bb_run/.test(String(c.args[0]))).length;
  const before = reads();
  requestRefresh();
  expect(getStore().started).toBeNull(); // asking starts no read in the asking copy
  const task = get("window.task", "ticket.requested");
  expect(task?.every).toBe(1000);
  await task?.run();
  const once = reads();
  expect(once).toBeGreaterThan(before);
  await task?.run();
  expect(reads()).toBe(once);
});

// HERDRAPP-51 review R1: bakers was unreachable when Herdr started and nobody presses Retry.
for (const [name, broken] of [
  ["failed", async () => new Response("down", { status: 500 }) as any],
  ["hanging", () => new Promise(() => {})],
] as const) {
  test(`the tick after a ${name} first load reads the tickets again`, async () => {
    activeSpace();
    backend();
    const serve = env.fetch;
    const { getStore, loadError } = await import("../../mods/bakers/ticket/store.js");
    env.fetch = broken as any;
    const task = windowTask();
    const first = task.run();
    await flush();
    expect(getStore().updated).toBeNull();
    env.fetch = serve;
    setSystemTime(new Date(Date.now() + 60_000));
    await task.run();
    await first;
    expect(loadError()).toBeNull();
    expect(getStore().tickets.length).toBeGreaterThan(0);
    expect((env.shared["bakers.needs"] as any).count).toBeGreaterThan(0);
  });
}

// The ticket module's window tasks: leftover tabs of older versions are closed, the tickets are loaded
// and what is asked for is read.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { activeSpace, backend, live, resetMod } from "../fixtures/shop";
import { world } from "../fixtures/runners";
import {
  click,
  counted,
  cx,
  env,
  fetched,
  find,
  fireTimers,
  flush,
  load,
  mount,
  reset,
  runs,
  texts,
} from "../harness";

const { all, get } = await import("../../mods/bakers/core/registry.js");
const { signal }: any = await import("../../mods/bakers/core/signal.js");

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

test("a window task closes leftover ticket tabs, and leaves a tab whose panes are not told", async () => {
  activeSpace();
  backend();
  env.spaces[0].tabs.push(
    { id: "t5", name: "SHOP-41 working", index: 2, panes: 1 },
    { id: "t6", name: "SHOP-49 closed", index: 3, panes: 1 },
  );
  env.panes = ["t5", "t6"].map(modPane);
  get("window.task", "ticket.leftover")?.run(cx());
  await flush();
  const closes = () => runs().filter((r) => r[0] === "tab.close");
  expect(closes()).toEqual([
    ["tab.close", { id: "t5" }],
    ["tab.close", { id: "t6" }],
  ]);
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
  get("window.task", "ticket.leftover")?.run(cx());
  await flush();
  expect(runs().filter((r) => r[0] === "tab.close")).toEqual([["tab.close", { id: "t5" }]]);
});

// After a restart the window has no spaces yet, then spaces, then their panes.
test("old lists' tabs are closed once the spaces and their panes are there, each once", async () => {
  backend();
  setSystemTime(new Date(1_000_000));
  env.spaces = [];
  const sweep = get("window.task", "ticket.leftover");
  expect(sweep?.every).toBeGreaterThan(0);
  const closes = () => runs().filter((r) => r[0] === "tab.close" || r[0] === "tab.new");
  sweep?.run(cx());
  const tabOf = (id: string, name: string, panes = 1) => ({ id, name, index: 1, panes });
  env.spaces = [
    {
      id: "s1",
      name: "a",
      active: true,
      tabs: [tabOf("t1", "Tickets"), tabOf("t2", "Projects"), tabOf("t3", "Tickets", 2)],
    },
    { id: "s2", name: "b", active: false, tabs: [tabOf("t4", "Tickets")] },
  ];
  sweep?.run(cx());
  expect(closes()).toEqual([]);
  env.panes = ["t1", "t2", "t3", "t4"].map(modPane); // t3's terminal is still to come
  sweep?.run(cx());
  sweep?.run(cx()); // spaces() may still tell them
  expect(closes()).toEqual([
    ["tab.close", { id: "t1" }],
    ["tab.close", { id: "t2" }],
    ["tab.new", { space: "s2", focus: false }],
    ["tab.close", { id: "t4" }],
  ]);
  // later it looks at a space no more
  setSystemTime(new Date(1_060_000));
  env.spaces[0].tabs.push(tabOf("t9", "Tickets"));
  env.panes.push(modPane("t9"));
  sweep?.run(cx());
  expect(closes()).toHaveLength(4);
});

test("a run terminal that starts to wait posts no toast of the mod's own", async () => {
  activeSpace();
  backend();
  const tasks = () => [...all("window.task")].filter((x: any) => x.id.startsWith("ticket."));
  const tick = async () => {
    for (const task of tasks()) await task.run(cx());
    await flush();
  };
  env.terminals = [live("t7", "SHOP-41", { status: "working" })];
  await tick();
  env.terminals = [live("t7", "SHOP-41", { status: "blocked", report: { kind: "question" } })];
  await tick();
  expect(env.calls.filter((c) => c.fn === "notify")).toEqual([]);
});

// HERDRAPP-51 review N1: without a Tickets list the window serves an overlay's request.
test("a requested refresh is read once by the window's own task", async () => {
  activeSpace();
  backend();
  const { getStore, ready, requestRefresh } = await import("../../mods/bakers/ticket/store.js");
  await ready();
  const reads = () =>
    env.calls.filter((c) => c.fn === "fetch" && /bb_run\/ticket/.test(String(c.args[0]))).length;
  const before = reads();
  requestRefresh();
  expect(getStore().started).toBeNull(); // asking starts no read in the asking copy
  const task = get("window.task", "shell.asked");
  expect(task?.every).toBeUndefined(); // it waits for the request, no timer looks for one
  task?.run(cx());
  await flush();
  const once = reads();
  expect(once).toBeGreaterThan(before); // asked for before the task began
  signal();
  await flush();
  expect(reads()).toBe(once);
  requestRefresh();
  await flush();
  expect(reads()).toBe(2 * once - before);
});

test("requested tickets are read by the window's own task, one that hangs holding back no other", async () => {
  activeSpace();
  backend();
  const tickets: any = await import("../../mods/bakers/ticket/store.js");
  const { getStore, loadError, ready, requestRefresh, requestTicket } = tickets;
  await ready();
  const updated = getStore().updated;
  const tick = () => get("window.task", "ticket.watch")?.run(); // ends what hangs
  get("window.task", "shell.asked")?.run(cx());
  const serve = env.fetch;
  env.fetch = (url: string, opts?: any) =>
    url.includes("/bb_ticket/bb_ticket/u41") ? new Promise(() => {}) : serve(url, opts);
  env.calls.length = 0;
  requestTicket("SHOP-41");
  requestTicket("SHOP-56");
  requestTicket("SHOP-56");
  expect(fetched()).toEqual([]); // asking starts no read in the asking copy
  await flush();
  const reads = (id: string) => fetched().filter((u) => u.includes(`/bb_ticket/bb_ticket/${id}`));
  expect(reads("u56").length).toBe(1);
  expect(getStore().isFresh("SHOP-56")).toBe(true);
  expect(env.shared["bakers.myRuns"]).toMatchObject({ updated });
  // the full read is served beside the hanging one, and so is the next request
  requestRefresh();
  requestTicket("SHOP-57");
  await flush();
  expect(getStore().started).toBeNull();
  expect(getStore().isFresh("SHOP-57")).toBe(true);
  expect(loadError()).toBeNull();
  // the tick ends the hanging read by the clock; the refresh since then is newer: nothing to show
  setSystemTime(new Date(Date.now() + 30_000));
  tick();
  await flush();
  expect(loadError()).toBeNull();
  // the ticket is free again; a read that hangs with nothing newer is shown
  env.calls.length = 0;
  requestTicket("SHOP-41");
  await flush();
  expect(reads("u41").length).toBe(1);
  env.fetch = serve;
  setSystemTime(new Date(Date.now() + 30_000));
  tick();
  await flush();
  expect(loadError()).toMatchObject({ offline: true });
  requestTicket("SHOP-41");
  await flush();
  expect(loadError()).toBeNull();
});

test("a full read and a request for the selected ticket read it once", async () => {
  activeSpace();
  backend();
  env.shared["bakers.selected"] = "SHOP-41";
  const { ready, requestRefresh, requestTicket, serveRequested }: any = await import(
    "../../mods/bakers/ticket/store.js"
  );
  await ready();
  await flush();
  env.calls.length = 0;
  requestTicket("SHOP-41");
  requestRefresh();
  await serveRequested();
  await flush();
  expect(fetched().filter((u) => u.includes("/bb_ticket/bb_ticket/u41")).length).toBe(1);
});

/** The requests that read tickets, their runs, their comments or their activity. */
const ticketReads = () =>
  fetched().filter((u) => /bb_ticket|bb_run\/ticket|bb_comment|bb_activity/.test(u));
/** One per full read; the newest change is asked for with a single row. */
const fullReads = () =>
  fetched().filter((u) => u.includes("/bb_run/ticket") && !u.includes("page[limit]=1&")).length;

/** Ten minutes in which every timer fires and nothing else happens. */
async function idle() {
  for (let i = 0; i < 10; i++) {
    setSystemTime(new Date(Date.now() + 60_000));
    fireTimers(60_000);
    await flush();
  }
}

/** The window's status block with the Tickets list, as in a window that just started. */
async function startWindow(views = ["shell.status", "ticket.tree"]) {
  const Bakers = await load("bakers/main.js");
  const copies = views.map((view) => mount(Bakers, { view }));
  await flush();
  return copies;
}

test("after the first load nothing is read while nothing happens", async () => {
  activeSpace();
  backend();
  await startWindow(["shell.status", "ticket.tree", "ticket.context"]);
  expect(ticketReads().length).toBeGreaterThan(0);
  env.calls.length = 0;
  await idle();
  expect(ticketReads()).toEqual([]);
});

test("the start asks for active runs only, whatever has ended", async () => {
  activeSpace();
  const run = (id: string, state: string) => ({
    id,
    state,
    agent: "claude",
    closed: state === "done",
    runner: "c1",
  });
  const ended = Array.from({ length: 120 }, (_, i) => run(`d${i}`, "done"));
  const ticket = { id: "w1", identifier: "SHOP-1", title: "One", state: "working", labels: [] };
  backend({ jsonapi: { tickets: [{ ...ticket, runs: [...ended, run("r1", "running")] }] } });
  const asked = () => {
    const urls = fetched().filter((u) => u.includes("/bb_run/ticket?"));
    const newest = urls.filter((u) => u.includes("page[limit]=1&"));
    const lists = urls.filter((u) => !newest.includes(u));
    expect([lists.length, newest.length]).toEqual([1, 1]);
    expect(lists[0]).toContain("[path]=state&");
    expect(lists[0]).toContain("[value][]=claimed&");
    expect(lists[0]).toContain("[value][]=running");
    expect(newest[0]).toMatch(/fields\[bb_run--ticket\]=changed&/);
  };
  await startWindow();
  asked();
  const stale: any = await import("../../mods/bakers/core/stale.js");
  env.calls.length = 0;
  stale.invalidate();
  await stale.serve(Date.now() + 1000);
  await flush();
  asked();
});

test("the ages on screen move while nothing else happens", async () => {
  activeSpace();
  backend();
  const start = Date.now();
  setSystemTime(new Date(start));
  env.shared["bakers.selected"] = "SHOP-41";
  env.terminals = [live("t7", "SHOP-41", { status: "blocked" })];
  env.agents = [{ address: "t7", since: start - 2 * 60_000 }];
  await startWindow(["shell.status"]);
  const Bakers = await load("bakers/main.js");
  const views = ["ticket.properties"].map((view) => {
    const { c, redraws } = counted();
    env.props = { view };
    const copy = new Bakers({ view });
    copy.init({ view }, c);
    return { copy, redraws };
  });
  await flush();
  const [panel] = views;
  const age = () => texts(panel.copy.render()).join(" ");
  expect(age()).toContain("2m");
  const before = views.map((v) => v.redraws());
  env.calls.length = 0;
  for (let s = 1; s <= 61; s++) {
    setSystemTime(new Date(start + s * 1000));
    fireTimers(1000);
    await flush(2);
  }
  expect(panel.redraws()).toBe(before[0] + 1);
  expect(age()).toContain("3m");
  expect(ticketReads()).toEqual([]);
});

// bakers was unreachable when Herdr started.
for (const [name, broken] of [
  ["failed", async () => new Response("down", { status: 500 }) as any],
  ["hanging", () => new Promise(() => {})],
] as const) {
  test(`a ${name} first load waits for Retry`, async () => {
    activeSpace();
    backend();
    const serve = env.fetch;
    env.fetch = broken as any;
    const [, list] = await startWindow();
    setSystemTime(new Date(Date.now() + 30_000));
    get("window.task", "ticket.watch")?.run(); // ends what hangs
    await flush();
    env.fetch = serve;
    env.calls.length = 0;
    await idle();
    expect(ticketReads()).toEqual([]);
    click(find(list.render(), "retry"));
    await flush();
    expect(fullReads()).toBe(1);
    expect((env.shared["bakers.myRuns"] as any).count).toBeGreaterThan(0);
  });
}

test("My runs follows the store without a list, and an unchanged count signals nothing", async () => {
  activeSpace();
  backend();
  await startWindow(["shell.status"]);
  const { getStore } = await import("../../mods/bakers/ticket/store.js");
  const { version } = await import("../../mods/bakers/core/signal.js");
  expect((env.shared["bakers.myRuns"] as any).ids).toEqual(["SHOP-41"]);
  getStore().user = { uuid: "nobody", name: "", names: [] };
  signal();
  await flush();
  expect((env.shared["bakers.myRuns"] as any).count).toBe(0);
  const rest = version();
  signal();
  await flush();
  expect(version()).toBe(rest + 1);
});

test("the count known from before stays until the first load has answered", async () => {
  activeSpace();
  backend();
  const known = { count: 2, ids: ["SHOP-41", "SHOP-56"], updated: 1 };
  env.shared["bakers.myRuns"] = known;
  const serve = env.fetch;
  let open = () => {};
  const gate = new Promise<void>((ok) => (open = ok));
  env.fetch = async (url: string, o?: any) => {
    await gate;
    return serve(url, o);
  };
  await startWindow(["shell.status"]);
  signal();
  await flush();
  expect(env.shared["bakers.myRuns"]).toEqual(known);
  open();
  await flush();
  expect(env.shared["bakers.myRuns"]).toMatchObject({ count: 1, ids: ["SHOP-41"] });
});

const row = (extra: any = {}) => ({
  closed: false,
  frozen: false,
  run: null,
  state: "working",
  runner: "c1",
  blockers: [],
  ...extra,
});

test("a ticket waits for its runner: open, without a run, in a state a runner takes", async () => {
  const { waitsForRunner }: any = await import("../../mods/bakers/ticket/rules.js");
  const waits = (extra: any, open: string[] = []) =>
    waitsForRunner(row(extra), (uuid: string) => open.includes(uuid));
  for (const state of ["qualification", "working"]) expect(waits({ state })).toBe(true);
  for (const state of ["plan", "review"]) expect(waits({ state })).toBe(false);
  expect(waits({ frozen: true })).toBe(false);
  expect(waits({ run: { uuid: "r" } })).toBe(false);
  // a blocker counts only while it is open
  expect(waits({ blockers: ["b"] }, ["b"])).toBe(false);
  expect(waits({ blockers: ["b"] })).toBe(true);
});

test("the store tells whether a ticket waits for its runner", async () => {
  const tickets: any = await import("../../mods/bakers/ticket/store.js");
  activeSpace();
  world({
    jsonapi: {
      tickets: [{ id: "t1", identifier: "SHOP-1", title: "x", state: "working", runner: "c1" }],
    },
  });
  await tickets.ready();
  expect(tickets.getStore().waitsForRunner(tickets.getStore().byId("SHOP-1"))).toBe(true);
});

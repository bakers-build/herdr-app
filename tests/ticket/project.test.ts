// What the ticket module tells about a project: its counts, its open tickets, Show tickets.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { activeSpace, backend, resetMod } from "../fixtures/shop";
import { env, flush, load, mount, reset, runs } from "../harness";

const { projectCounts, ticketRows }: any = await import(
  "../../mods/bakers/ticket/presenter/project.js"
);
const { showTicketsOf }: any = await import("../../mods/bakers/ticket/operations/project.js");
const { signal }: any = await import("../../mods/bakers/core/signal.js");
const store: any = await import("../../mods/bakers/ticket/store.js");
const registry: any = await import("../../mods/bakers/core/registry.js");
const { perform }: any = await import("../../mods/bakers/core/actions.js");

beforeEach(() => {
  reset();
  resetMod();
});
afterEach(() => setSystemTime());

const run = (id: string, closed: boolean) => ({ id, uuid: id, state: "running", closed });
const ticket = (id: string, project: string, extra: any = {}) => ({
  id: id.toLowerCase(),
  identifier: id,
  title: `Title ${id}`,
  state: "working",
  labels: [],
  frozen: false,
  closed: false,
  project,
  runs: [],
  ...extra,
});
const TICKETS = [
  ticket("A-1", "p1", { runs: [run("r1", false), run("r2", false), run("r3", true)] }),
  ticket("A-2", "p1", { state: "plan" }),
  ticket("A-3", "p1", { state: "done", closed: true, runs: [run("r4", false)] }),
  ticket("B-1", "p2"),
];

test("projectCounts: open tickets and their runs, closed ones left out", () => {
  const counts = projectCounts(TICKETS);
  expect(counts.get("p1")).toEqual({ open: 2, runs: 2 });
  expect(counts.get("p2")).toEqual({ open: 1, runs: 0 });
  expect(counts.get("p3")).toBeUndefined();
  expect(projectCounts(TICKETS)).toBe(counts); // one pass per read
});

test("ticketRows: the project's open tickets in workflow order, then as in the store", () => {
  const records = [
    { id: "A-1", title: "One", state: "working", project: "p1", closed: false },
    { id: "A-2", title: "Two", state: "plan", project: "p1", closed: false },
    { id: "A-4", title: "Four", state: "working", project: "p1", closed: false },
    { id: "A-5", title: "Five", state: null, project: "p1", closed: false },
    { id: "A-3", title: "Three", state: "done", project: "p1", closed: true },
    { id: "B-1", title: "Other", state: "plan", project: "p2", closed: false },
  ];
  expect(ticketRows(records, "p1")).toEqual([
    { id: "A-2", label: "A-2 Two", note: "plan" },
    { id: "A-1", label: "A-1 One", note: "working" },
    { id: "A-4", label: "A-4 Four", note: "working" },
    { id: "A-5", label: "A-5 Five", note: "" },
  ]);
});

const count = (id: string) => registry.get("project.count", id);
const jsonapi = {
  tickets: TICKETS.map((t) => ({
    ...t,
    runs: t.runs.map((r: any) => ({ ...r, agent: "claude", started_at: null, runner: null })),
  })),
  projects: [
    { id: "p1", name: "a", key: "AA", workspace: null },
    { id: "p2", name: "b", key: "BB", workspace: null },
  ],
};

test("the counts and the list say whether the tickets were read, and their numbers in words", async () => {
  activeSpace();
  backend({ jsonapi });
  const list = registry.get("manage.related", "project-tickets");
  for (const c of [count("open-tickets"), count("active-runs"), list])
    expect(c.state()).toEqual({ loaded: false, error: null });
  await store.ready();
  await flush();
  expect(count("open-tickets").of("p1")).toBe(2);
  expect(count("active-runs").of("p1")).toBe(2);
  expect(count("open-tickets").of("p3")).toBe(0);
  expect(count("active-runs").of("p3")).toBe(0);
  expect(count("open-tickets").text(3)).toBe("3 open");
  expect([0, 1, 2].map(count("active-runs").text)).toEqual(["0 runs", "1 run", "2 runs"]);
  expect(registry.all("project.count").map((c: any) => c.id)).toEqual([
    "open-tickets",
    "active-runs",
  ]);
  expect(list.rows("p1").map((r: any) => r.id)).toEqual(["A-2", "A-1"]);
  expect(count("open-tickets").state()).toEqual({ loaded: true, error: null });
  env.fetch = async () => new Response("nope", { status: 500 });
  await store.refresh();
  expect(count("open-tickets").state().loaded).toBe(true);
  expect(count("open-tickets").state().error).not.toBeNull();
});

test("tickets that never answer have failed after 30 s", async () => {
  activeSpace();
  backend({ jsonapi });
  env.fetch = () => new Promise(() => {});
  const start = Date.now();
  void store.ready();
  await flush(3);
  setSystemTime(start + 31000);
  const state = count("open-tickets").state();
  expect(state.loaded).toBe(false);
  expect(state.error.offline).toBe(true);
});

test("a ticket of the list opens as from the Tickets list, and Retry asks for a refresh", async () => {
  const list = registry.get("manage.related", "project-tickets");
  expect([list.of, list.label, list.order]).toEqual(["projects", "Open tickets", 2]);
  await perform(list.open("A-1"));
  expect(env.shared["bakers.selected"]).toBe("A-1");
  expect(runs()).toContainEqual(["layout.select", { stack: "center", child: "detail-ticket" }]);
  await perform(list.retry);
  expect(store.refreshRequested()).toBe(true);
});

test("Show tickets chooses exactly this project, resets the filter and opens the Tickets tab", async () => {
  activeSpace();
  env.shared["bakers.projects"] = ["p1", "p3"];
  env.shared["bakers.filter"] = {
    myRuns: true,
    mine: true,
    state: "plan",
    label: "x",
    type: "bug",
  };
  await perform(["ticket.ofProject", "p2"]);
  expect(env.shared["bakers.projects"]).toEqual(["p2"]);
  expect(env.shared["bakers.filter"]).toEqual({
    myRuns: false,
    mine: false,
    state: "open",
    label: null,
    type: null,
  });
  expect(runs()).toEqual([["tab.select", { id: "t0" }]]);
  env.calls.length = 0;
  env.spaces[0].tabs = [];
  showTicketsOf("p1");
  expect(runs()).toEqual([
    ["tab.new", { mod: "bakers", props: { view: "ticket.list" }, name: "Tickets" }],
  ]);
});

test("an open Tickets list empties its search field after Show tickets; a new one keeps its text", async () => {
  activeSpace();
  backend({ jsonapi });
  env.shared["bakers.searchCleared"] = 1; // cleared before this list was opened
  const copy = mount(await load("bakers/main.js"), { view: "ticket.list" });
  await flush();
  copy.inner.filter.type("xyz");
  signal();
  await flush();
  expect(copy.inner.filter.value()).toBe("xyz");
  showTicketsOf("p1");
  await flush();
  expect(copy.inner.filter.value()).toBe("");
  copy.inner.filter.type("abc");
  signal();
  await flush();
  expect(copy.inner.filter.value()).toBe("abc");
});

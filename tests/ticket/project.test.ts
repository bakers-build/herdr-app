// What the ticket module tells about a project: its open tickets.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { activeSpace, backend, resetMod } from "../fixtures/shop";
import { env, flush, reset, runs } from "../harness";

const { ticketRows }: any = await import("../../mods/bakers/ticket/presenter/project.js");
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

const list = () => registry.get("manage.related", "project-tickets");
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

test("the list says whether the tickets were read; a failed refresh keeps its rows", async () => {
  activeSpace();
  backend({ jsonapi });
  expect(list().state()).toEqual({ loaded: false, error: null });
  await store.ready();
  await flush();
  expect(list().state()).toEqual({ loaded: true, error: null });
  expect(
    list()
      .rows("p1")
      .map((r: any) => r.id),
  ).toEqual(["A-2", "A-1"]);
  env.fetch = async () => new Response("nope", { status: 500 });
  await store.refresh();
  await flush();
  expect(list().state().loaded).toBe(true);
  expect(list().state().error).not.toBeNull();
});

test("tickets that never answer have failed after 30 s", async () => {
  activeSpace();
  backend({ jsonapi });
  env.fetch = () => new Promise(() => {});
  const start = Date.now();
  void store.ready();
  await flush(3);
  setSystemTime(start + 31000);
  const state = list().state();
  expect(state.loaded).toBe(false);
  expect(state.error.offline).toBe(true);
});

test("a ticket of the list opens as from the tree, and Retry asks for a refresh", async () => {
  const { of, label, order, open, retry } = list();
  expect([of, label, order]).toEqual(["projects", "Open tickets", 2]);
  await perform(open("A-1"));
  expect(env.shared["bakers.selected"]).toBe("A-1");
  expect(runs()).toContainEqual(["layout.select", { stack: "center", child: "detail-ticket" }]);
  await perform(retry);
  expect(store.refreshRequested()).toBe(true);
});

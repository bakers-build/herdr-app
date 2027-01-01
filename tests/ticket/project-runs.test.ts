// The tab Runs beside the open project (route ticket.project-runs) and the bar above a run's terminal
// in the overlay (route ticket.run-bar).
import { beforeEach, expect, test } from "bun:test";
import { activeSpace, applies, backend, live, resetMod } from "../fixtures/shop";
import { click, env, find, flush, load, mount, reset, runs, texts } from "../harness";

const { openProject }: any = await import("../../mods/bakers/project/state.js");
const store: any = await import("../../mods/bakers/ticket/store.js");
const { sideTabs }: any = await import("../../mods/bakers/core/side.js");

beforeEach(() => {
  reset();
  resetMod();
});

const run = (id: string, started: string, extra: any = {}) => ({
  id,
  state: "running",
  agent: "claude",
  started_at: started,
  closed: false,
  runner: "c1",
  ...extra,
});
const ticket = (id: string, project: string, runs: any[], extra: any = {}) => ({
  id: id.toLowerCase(),
  identifier: id,
  title: `Title ${id}`,
  state: "working",
  labels: [],
  closed: false,
  project,
  runs,
  ...extra,
});
const TICKETS = [
  ticket("SHOP-1", "p1", [run("r1", "2026-07-02T10:00:00+00:00")]),
  ticket("SHOP-2", "p1", [run("r2", "2026-07-01T10:00:00+00:00")], { claim_machine: "studio-mac" }),
  ticket("SHOP-3", "p1", [run("r3", "2026-07-01T10:00:00+00:00", { state: "done", closed: true })]),
  ticket("SHOP-4", "p1", []),
  ticket("API-1", "p2", [run("r4", "2026-07-01T10:00:00+00:00")]),
];

async function opened(tickets = TICKETS) {
  activeSpace();
  backend({
    jsonapi: { tickets, projects: [{ id: "p1", name: "acme-shop", key: "SHOP", workspace: null }] },
  });
  openProject("p1");
  await applies();
  const copy = mount(await load("bakers/main.js"), { view: "ticket.project-runs" });
  await flush();
  return copy;
}
const row = (copy: any, id: string) => texts(find(copy.render(), `related-${id}`));

test("Runs lists only this project's active runs, the longest first, and its tab counts them", async () => {
  env.terminals = [live("t7", "SHOP-1")];
  const copy = await opened();
  await store.ready();
  await flush();
  expect(row(copy, "SHOP-1")).toEqual(["SHOP-1", "working · claude", "Title SHOP-1"]);
  const all = texts(copy.render());
  expect(all.filter((s) => /^[A-Z]+-\d/.test(s))).toEqual(["SHOP-2", "SHOP-1"]);
  const tab = sideTabs("project", "p1").find((t: any) => t.id === "runs");
  expect([tab.label("p1"), tab.count("p1"), tab.count("p3")]).toEqual(["Runs", 2, 0]);
});

test("each run has the dot of its own status", async () => {
  env.terminals = [live("t7", "SHOP-1", { status: "blocked" })];
  const copy = await opened();
  await store.ready();
  await flush();
  expect(find(find(copy.render(), "related-SHOP-1"), "run-dot-blocked")).toBeDefined();
  expect(find(find(copy.render(), "related-SHOP-2"), "run-dot-unknown").calls.tooltip).toEqual([
    "Unknown · The run is on studio-mac, which Herdr is not connected to",
  ]);
});

test("a run says why its terminal is not here; a click then opens its ticket", async () => {
  env.terminals = [live("t7", "SHOP-1")];
  const copy = await opened();
  await store.ready();
  await flush();
  expect(row(copy, "SHOP-2")).toContain(
    "The run is on studio-mac, which Herdr is not connected to",
  );
  env.calls.length = 0;
  click(find(copy.render(), "related-SHOP-2"));
  await flush(2);
  expect(env.shared["bakers.selected"]).toBe("SHOP-2");
  expect(runs()).toContainEqual(["layout.select", { stack: "center", child: "detail-ticket" }]);
});

test("a run whose terminal is here opens it in the overlay", async () => {
  env.terminals = [live("vps/t7", "SHOP-1")];
  const copy = await opened();
  await store.ready();
  await flush();
  env.calls.length = 0;
  click(find(copy.render(), "related-SHOP-1"));
  await flush(2);
  const overlay = env.calls.filter((c) => c.fn === "openOverlay").map((c) => c.args[0] as any)[0];
  expect(overlay.layout.children.map((c: any) => c.content)).toEqual([
    { mod: "bakers", props: { view: "ticket.run-bar", ticket: "SHOP-1" } },
    { terminal: "vps/t7" },
  ]);
  expect(runs()).toEqual([["pane.focus", { terminal: "vps/t7" }]]);
});

test("the bar names the ticket and its machine and offers Close", async () => {
  env.terminals = [live("vps/t7", "SHOP-1")];
  await opened();
  await store.ready();
  const bar = mount(await load("bakers/main.js"), {
    view: "ticket.run-bar",
    ticket: "SHOP-1",
    overlay: "overlay-9",
  });
  await flush();
  expect(texts(bar.render())).toEqual([
    "SHOP-1 Title SHOP-1",
    "Run 3 · vps",
    "Esc closes, the run goes on",
    "Send Esc",
    "Close",
  ]);
  click(find(bar.render(), "run-escape"));
  expect(runs()).toContainEqual(["terminal.send_key", { keys: "escape", terminal: "vps/t7" }]);
  env.calls.length = 0;
  click(find(bar.render(), "run-close"));
  expect(env.calls).toEqual([{ fn: "closeOverlay", args: ["overlay-9"] }]);
});

test("the bar of a shell says that the shell goes on", async () => {
  const shell = { address: "t8", state: "live", labels: { "bakers.exec": "SHOP-1" } };
  env.terminals = [live("vps/t7", "SHOP-1"), shell];
  await opened();
  await store.ready();
  const bar = mount(await load("bakers/main.js"), {
    view: "ticket.run-bar",
    ticket: "SHOP-1",
    terminal: "t8",
    overlay: "overlay-9",
  });
  await flush();
  expect(texts(bar.render())).toContain("Esc closes, the shell goes on");
});

test("no active run reads None; before the tickets are read it loads", async () => {
  const copy = await opened([]);
  await store.ready();
  await flush();
  expect(texts(copy.render())).toEqual(["None"]);
});

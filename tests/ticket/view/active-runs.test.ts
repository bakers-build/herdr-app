// The list of active runs at the lower left: what stands in it, and mouse and keys.
import { beforeEach, expect, test } from "bun:test";
import { world } from "../../fixtures/runners";
import { activeSpace, live, resetMod } from "../../fixtures/shop";
import {
  click,
  cx,
  env,
  fetched,
  find,
  fireTimers,
  flush,
  key,
  load,
  mount,
  reset,
  runs,
  texts,
  walk,
} from "../../harness";

const store: any = await import("../../../mods/bakers/ticket/store.js");
const runners: any = await import("../../../mods/bakers/runner/store.js");
const { share }: any = await import("../../../mods/bakers/core/signal.js");
const { anyAsked }: any = await import("../../../mods/bakers/core/stale.js");

beforeEach(() => {
  reset();
  resetMod();
  activeSpace();
});

const run = (id: string, number: number, started: string, runner = "c2") => ({
  id,
  number,
  state: "running",
  agent: "claude",
  started_at: started,
  closed: false,
  runner,
});
const ticket = (id: string, runs: any[]) => ({
  id: id.toLowerCase(),
  identifier: id,
  title: `Title ${id}`,
  state: "working",
  project: "p1",
  runs,
});
const TICKETS = [
  ticket("SHOP-1", [run("r1", 1, "2026-07-01T10:00:00+00:00")]),
  ticket("SHOP-2", [run("r2", 2, "2026-07-02T10:00:00+00:00")]),
  ticket("SHOP-3", [run("r3", 3, "2026-07-03T10:00:00+00:00")]),
  ticket("SHOP-4", [run("r4", 4, "2026-07-04T10:00:00+00:00", "c3")]), // pg's runner
];
const at = (address: string, id: string, number: number, extra: any = {}) =>
  live(address, id, {
    labels: { "bakers.ticket": id, "bakers.run": String(number) },
    status: "working",
    ...extra,
  });

const shown = async () => mount(await load("bakers/main.js"), { view: "ticket.active-runs" });
/** The list with SHOP-3, SHOP-2 and SHOP-1, whose terminals are t3, t2 and none. */
async function opened(tickets: any[] = TICKETS) {
  world({ jsonapi: { tickets } });
  env.terminals = [at("t2", "SHOP-2", 2), at("t3", "SHOP-3", 3)];
  await store.ready();
  await runners.load();
  const copy = await shown();
  await flush();
  env.calls.length = 0;
  return copy;
}
const ids = (copy: any) => {
  const out: string[] = [];
  walk(copy.render(), (n) => {
    const id = String(n.calls.id?.[0] ?? "");
    if (id.startsWith("active-r") && !id.startsWith("active-runs")) out.push(id);
  });
  return out;
};
const selected = (copy: any) =>
  ids(copy).filter((id) => find(copy.render(), id).calls.selected?.[0]);
const overlays = () => env.calls.filter((c) => c.fn === "openOverlay").map((c: any) => c.args[0]);
const terminalIn = (overlay: any) => overlay.layout.children[1].content.terminal;
const press = (copy: any, k: string) => key(copy.render(), k);

test("the heading has the number of runs, each row its dot, identifier and title", async () => {
  const copy = await opened();
  expect(ids(copy)).toEqual(["active-r3", "active-r2", "active-r1"]);
  expect(texts(copy.render())).toEqual([
    "Active runs",
    "3",
    "SHOP-3",
    "Title SHOP-3",
    "SHOP-2",
    "Title SHOP-2",
    "SHOP-1",
    "Title SHOP-1",
    "No live run terminal",
  ]);
  expect(find(find(copy.render(), "active-r3"), "run-dot-working")).toBeDefined();
});

test("a run that waits for you says what it needs", async () => {
  const copy = await opened();
  env.terminals = [at("t2", "SHOP-2", 2, { status: "blocked", report: { kind: "permission" } })];
  expect(ids(copy)[0]).toBe("active-r2");
  expect(texts(find(copy.render(), "active-r2"))).toContain("needs you · Asks for permission");
});

test("without any it says so; before the first read it loads", async () => {
  world({ jsonapi: { tickets: [] } });
  const copy = await shown();
  expect(texts(copy.render())).toEqual(["Active runs", "Loading…"]);
  await store.ready();
  expect(texts(copy.render())).toEqual(["Active runs", "Loading…"]); // the runners are not read yet
  await runners.load();
  expect(texts(copy.render())).toEqual(["Active runs", "No active runs"]);
});

test("a failed read says so with Retry, never that there is none; rows that are held stay", async () => {
  const copy = await opened();
  const good = env.fetch;
  env.fetch = async () => {
    throw new Error("network down");
  };
  await runners.load();
  expect(ids(copy)).toHaveLength(3);

  resetMod();
  env.fetch = good;
  await store.ready();
  env.fetch = async () => {
    throw new Error("network down");
  };
  await runners.load();
  const said = texts(copy.render()).join(" ");
  expect(said).not.toContain("No active runs");
  expect(said).toContain("Retry");
  env.fetch = good;
  click(find(copy.render(), "retry"));
  expect(anyAsked()).toBe(true); // the tickets too
  await runners.serveRequested();
  expect(ids(copy)).toHaveLength(3);
});

test("who you are could not be read: it says so with Retry, and Retry brings the runs", async () => {
  world({ jsonapi: { tickets: TICKETS } });
  const good = env.fetch;
  env.fetch = async (url: any, ...more: any[]) => {
    if (/\/jsonapi\/?\??$/.test(String(url?.url ?? url))) throw new Error("network down");
    return (good as any)(url, ...more);
  };
  await store.ready();
  await runners.load();
  expect(runners.getRunners().me).toBe(null);
  const copy = await shown();
  expect(texts(copy.render()).join(" ")).toContain("Who you are in bakers is not known");
  env.fetch = good;
  click(find(copy.render(), "retry"));
  await runners.serveRequested();
  expect(ids(copy)).toHaveLength(3);
});

test("a round of changes that failed: no claim that there is none", async () => {
  const copy = await opened([]);
  expect(texts(copy.render())).toContain("No active runs");
  store.getStore().fallBehind(new Error("bakers offline"), 99);
  const said = texts(copy.render()).join(" ");
  expect(said).not.toContain("No active runs");
  expect(said).toContain("bakers offline");
});

test("Enter on a run that has just ended opens no other one", async () => {
  const copy = await opened();
  press(copy, "down"); // SHOP-3
  const drawn = copy.render();
  const { tickets } = store.getStore();
  tickets.splice(
    tickets.findIndex((t: any) => t.identifier === "SHOP-3"),
    1,
  );
  key(drawn, "enter"); // no draw in between
  await flush(2);
  expect(overlays()).toEqual([]);
  expect(selected(copy)).toEqual(["active-r2"]);
  press(copy, "enter"); // now it was seen
  await flush(2);
  expect(overlays().map(terminalIn)).toEqual(["t2"]);
});

test("a click opens the run's terminal in the overlay and leaves the middle as it is", async () => {
  const copy = await opened();
  click(find(copy.render(), "active-r2"));
  await flush(2);
  expect(overlays().map(terminalIn)).toEqual(["t2"]);
  expect(overlays()[0].layout.children[0].content.props).toEqual({
    view: "ticket.run-bar",
    ticket: "SHOP-2",
    terminal: "t2",
  });
  expect(runs()).toEqual([["pane.focus", { terminal: "t2" }]]); // no layout command
  expect(env.shared["bakers.selected"] ?? null).toBe(null);
  expect(selected(copy)).toEqual(["active-r2"]);
  expect(fetched()).toEqual([]);
});

test("Up and Down select, Enter opens the selected run; nothing is opened before one is selected", async () => {
  const copy = await opened();
  press(copy, "enter");
  expect(overlays()).toEqual([]);
  for (const k of ["down", "down", "up", "up"]) press(copy, k);
  expect(selected(copy)).toEqual(["active-r3"]);
  press(copy, "down");
  press(copy, "enter");
  await flush(2);
  expect(overlays().map(terminalIn)).toEqual(["t2"]);
  expect(press(copy, "down").stopped).toBe(true);
  expect(press(copy, "x").stopped).toBe(false);
});

test("a run that cannot open is only selected, by mouse and by Enter", async () => {
  const copy = await opened();
  click(find(copy.render(), "active-r1"));
  press(copy, "enter");
  await flush(2);
  expect(overlays()).toEqual([]);
  expect(runs()).toEqual([]);
  expect(selected(copy)).toEqual(["active-r1"]);
});

test("the selection stays on its run when the order changes", async () => {
  const copy = await opened();
  press(copy, "down");
  expect(selected(copy)).toEqual(["active-r3"]);
  const drawn = copy.render();
  env.terminals = [at("t2", "SHOP-2", 2, { status: "blocked" }), at("t3", "SHOP-3", 3)];
  key(drawn, "enter"); // no draw in between
  await flush(2);
  expect(overlays().map(terminalIn)).toEqual(["t3"]);
  expect(ids(copy)).toEqual(["active-r2", "active-r3", "active-r1"]);
  expect(selected(copy)).toEqual(["active-r3"]);
});

test("when the selected run ended, the one now in its place is selected", async () => {
  const copy = await opened();
  press(copy, "down");
  press(copy, "down");
  const ended = (n: number) => store.getStore().tickets.splice(n, 1);
  const index = (id: string) => store.getStore().tickets.findIndex((t: any) => t.identifier === id);
  ended(index("SHOP-2"));
  expect(selected(copy)).toEqual(["active-r1"]);
  ended(index("SHOP-1"));
  expect(selected(copy)).toEqual(["active-r3"]);
});

test("it takes the keyboard when it is given to the runs, and with a press", async () => {
  const copy = await opened();
  const { handle } = copy.inner;
  expect(handle.focused).toBe(false);
  share("bakers.keyboard", { by: "tree", at: Date.now() });
  await flush(3);
  expect(handle.focused).toBe(false);
  share("bakers.keyboard", { by: "runs", at: Date.now() });
  await flush(3);
  expect(handle.focused).toBe(true);
  handle.focused = false;
  copy.render().calls["on_mouse_down:left"][1]({}, cx());
  expect(handle.focused).toBe(true);
});

test("it draws anew when a run's status changed, without a request", async () => {
  const copy = await opened();
  fireTimers(300);
  env.terminals = [];
  const before = env.timers.length;
  fireTimers(300);
  expect(env.timers.length).toBe(before);
  expect(texts(find(copy.render(), "active-r3"))).toContain("No live run terminal");
  expect(fetched()).toEqual([]);
});

test("a sidebar too narrow for the tree has no list", async () => {
  const copy = await opened();
  const { findNode }: any = await import("../../../mods/bakers/core/herdr.js");
  findNode(env.layout, "sidebar").size = { px: 44 };
  expect(texts(copy.render())).toEqual([]);
});

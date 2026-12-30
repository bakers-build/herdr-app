// The tab Threads beside the open project (route thread.list).
import { beforeEach, expect, test } from "bun:test";
import { resetMod, settled } from "../fixtures/shop";
import { broken, CORE, intercept, opened, read, terminalOf, thread } from "../fixtures/threads";
import { click, env, find, fireTimers, flush, load, mount, reset, runs, texts } from "../harness";

const store: any = await import("../../mods/bakers/thread/store.js");
const { sideTabs }: any = await import("../../mods/bakers/core/side.js");

beforeEach(() => {
  reset();
  resetMod();
});

async function panel() {
  const copy = mount(await load("bakers/main.js"), { view: "thread.list" });
  await flush();
  fireTimers(300);
  await flush();
  return copy;
}
const section = (copy: any) => find(copy.render(), "related-project-threads");
const row = (copy: any, id: string) => texts(find(copy.render(), `related-${id}`));

test("a running row: title, runner, state and runtime, and End", async () => {
  env.terminals = [terminalOf("t1"), terminalOf("t2", "t8")];
  const runs = [{ id: "r2", n: 1, state: "running", executor: "herdr-core" }];
  await read([
    thread("t1", "running", { title: "Fix the build", created: "2026-07-01T10:00:00+00:00" }),
    thread("t2", "running", { runs }),
  ]);
  const copy = await panel();
  expect(row(copy, "t1")).toEqual([
    "Fix the build",
    "Main thread · cw-macbook · acme-shop · running · host",
    "End",
  ]);
  expect(row(copy, "t2")).toEqual(["Title t2", "cw-macbook · acme-shop · running", "End"]);
});

test("Start only on my new threads, End only on my threads not yet ended", async () => {
  await read([
    thread("a", "new"),
    thread("b", "waiting"),
    thread("c", "ended"),
    thread("d", "new", { runner: "c3" }),
    thread("e", "running", { runner: "c3" }),
  ]);
  const copy = await panel();
  const buttons = (id: string) => row(copy, id).filter((x) => x === "Start" || x === "End");
  expect(["a", "b", "c", "d", "e"].map(buttons)).toEqual([["Start", "End"], ["End"], [], [], []]);
  expect(row(copy, "a")).toContain("Not started");
});

test("a deleted runner is said", async () => {
  await read([thread("t1", "ended", { runner: null })]);
  expect(row(await panel(), "t1")).toEqual(["Title t1", "runner deleted · ended · host", "Ended"]);
});

test("New thread is off with its reason, and on with a runner in herdr-core", async () => {
  await read([], { jsonapi: { runners: [CORE[2]] } });
  const off = find(section(await panel()), "related-tool-project-threads");
  expect(texts(off)).toEqual(["New thread"]);
  expect(off.calls.disabled).toEqual([true]);
  expect(off.calls.tooltip).toEqual([
    "You have no runner in this project whose executor is herdr-core",
  ]);
  resetMod();
  await read([]);
  const on = find(section(await panel()), "related-tool-project-threads");
  expect(on.calls.disabled).toBeUndefined();
});

test("no threads reads None only once they were read", async () => {
  await opened([]);
  const copy = await panel();
  expect(texts(section(copy))).toEqual(["Threads", "New thread", "Loading…"]);
  await store.serve();
  expect(texts(section(copy))).toEqual(["Threads", "New thread", "None"]);
});

test("a failed read shows Retry, never None, and keeps the rows", async () => {
  await opened([]);
  const heal = intercept("/bb_thread/", broken);
  await store.serve();
  const copy = await panel();
  expect(texts(section(copy))).toEqual([
    "Threads",
    "New thread",
    "HTTP 500: bb_thread/bb_thread",
    "Retry",
  ]);
  heal();
  find(section(copy), "retry").calls.on_click[0]({}, { notify() {} });
  await flush(2);
  await store.serve();
  expect(texts(section(copy))).toEqual(["Threads", "New thread", "None"]);
});

test("a thread's new state shows without opening the project again", async () => {
  const threads = [thread("t1", "waiting")];
  await read(threads);
  const copy = await panel();
  expect(row(copy, "t1")).toContain("Waiting for its runner");
  threads[0] = thread("t1", "running");
  env.terminals = [terminalOf("t1")];
  await store.serve(Date.now() + 5000);
  expect(row(copy, "t1")).toEqual([
    "Title t1",
    "Main thread · cw-macbook · acme-shop · running · host",
    "End",
  ]);
});

test("Threads, Runs and Properties are the tabs beside a project; there is none for comments", async () => {
  await read([]);
  expect(sideTabs("project", "p1").map((t: any) => t.label("p1"))).toEqual([
    "Threads",
    "Runs",
    "Properties",
  ]);
});

test("a click on the main thread focuses the middle, one on another opens the overlay", async () => {
  env.terminals = [terminalOf("a", "t7"), terminalOf("b", "t8")];
  await read([
    thread("a", "running", { created: "2026-07-01T10:00:00+00:00" }),
    thread("b", "running", { created: "2026-07-02T10:00:00+00:00" }),
  ]);
  const copy = await panel();
  const overlays = () => env.calls.filter((c) => c.fn === "openOverlay").length;
  env.calls.length = 0;
  click(find(copy.render(), "related-a"));
  await flush(2);
  expect(overlays()).toBe(0);
  expect(await settled()).toEqual(["t7"]);
  env.calls.length = 0;
  click(find(copy.render(), "related-b"));
  await flush(2);
  expect(overlays()).toBe(1);
  expect(runs()).toEqual([["pane.focus", { terminal: "t8" }]]);
});

// The tab Threads beside the open project (route thread.list).
import { beforeEach, expect, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import {
  broken,
  CORE,
  intercept,
  opened,
  read,
  terminalOf,
  thread,
  reread,
} from "../fixtures/threads";
import {
  click,
  cx,
  env,
  find,
  fireTimers,
  flush,
  load,
  mount,
  reset,
  runs,
  texts,
  tools,
} from "../harness";

const { perform }: any = await import("../../mods/bakers/core/actions.js");
const { all }: any = await import("../../mods/bakers/core/registry.js");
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
/** A row with the pointer on it. */
const row = (copy: any, id: string) => {
  over(copy, id, true);
  return texts(find(copy.render(), `related-${id}`));
};
const over = (copy: any, id: string, on: boolean) =>
  find(copy.render(), `related-${id}`).calls.on_hover?.[0](on, cx());

/** The conversation: the oldest of mine that goes on. It is no row here. */
const TALK = thread("talk", "running", { created: "2026-06-01T10:00:00+00:00" });

test("a running row: where it runs, its green dot, its title, and End", async () => {
  env.terminals = [
    terminalOf("t1", "t7", { status: "working" }),
    terminalOf("t2", "t8", { status: "blocked" }),
  ];
  await read([TALK, thread("t1", "running", { title: "Fix the build" }), thread("t2")]);
  const copy = await panel();
  expect(row(copy, "t1")).toEqual(["cw-macbook · host", "Fix the build", "End"]);
  expect(find(find(copy.render(), "related-t1"), "run-dot-working")).toBeDefined();
  // its agent waits
  expect(find(find(copy.render(), "related-t2"), "run-dot-blocked")).toBeDefined();
});

/** The tooltip of a thread's dot by its state; empty without one. */
function dotOf(copy: any, id: string) {
  const at = find(copy.render(), `related-${id}`);
  const names = ["blocked", "waiting", "unknown", "working", "starting", "idle"];
  const drawn = names.map((n) => [n, find(at, `run-dot-${n}`)?.calls.tooltip[0]]);
  return Object.fromEntries(drawn.filter(([, title]) => title !== undefined));
}
const MIN = 60_000;

test.each([
  [
    "running",
    { status: "blocked", report: { kind: "permission" } },
    5,
    { blocked: "Blocked · Asks for permission · 5m" },
  ],
  ["running", { status: "done" }, 12, { waiting: "Waiting · idle for 12m" }],
  ["running", undefined, undefined, { unknown: "Unknown · No live terminal" }],
  ["running", {}, undefined, { unknown: "Unknown · Its terminal reports no status" }],
  ["running", { status: "working" }, 60, { working: "Working" }],
  ["claimed", undefined, undefined, { starting: "Starting" }],
  ["running", { status: "idle" }, 5, { idle: "Idle" }],
  // the server is a moment behind: its run has ended
  ["expired", { status: "working" }, 5, {}],
  ["expired", { status: "blocked" }, undefined, { blocked: "Blocked · Waits for you" }],
] as [string, any, number | undefined, any][])(
  "a running thread whose run is %s, with the terminal %p",
  async (state, terminal, ago, expected) => {
    const runs = [{ id: "r1", n: 1, state, executor: "herdr-core", runtime: "host" }];
    await read([TALK, thread("t1", "running", { runs })]);
    env.terminals = terminal ? [terminalOf("t1", "t7", terminal)] : [];
    env.agents = ago === undefined ? [] : [{ address: "t7", since: Date.now() - ago * MIN }];
    expect(dotOf(await panel(), "t1")).toEqual(expected);
  },
);

test("a thread whose only terminal an earlier run left is unknown, and says there is none", async () => {
  await read([TALK, thread("t1")]);
  const labels = { "bakers.thread": "t1", "bakers.run": "9" };
  env.terminals = [terminalOf("t1", "t7", { status: "idle", labels })];
  expect(dotOf(await panel(), "t1")).toEqual({ unknown: "Unknown · No live terminal" });
});

test("a thread that is not running has no dot, whatever its terminal says", async () => {
  await read([TALK, ...["new", "waiting", "ended"].map((state) => thread(state, state))]);
  env.terminals = ["new", "waiting", "ended"].map((id, i) =>
    terminalOf(id, `t${i}`, { status: "blocked" }),
  );
  const copy = await panel();
  for (const id of ["new", "waiting", "ended"]) expect(dotOf(copy, id)).toEqual({});
});

test("End stands in the row under the pointer only, Start in every row that has it", async () => {
  await read([TALK, thread("a", "new"), thread("b")]);
  const copy = await panel();
  const tools = () =>
    ["a-start", "a-end", "b-end"].filter((id) => find(copy.render(), `related-${id}`));
  expect(tools()).toEqual(["a-start"]);
  over(copy, "a", true);
  expect(tools()).toEqual(["a-start", "a-end"]);
  over(copy, "b", true); // the next row hears of the pointer before this one hears that it left
  over(copy, "a", false);
  expect(tools()).toEqual(["a-start", "b-end"]);
  over(copy, "b", false);
  expect(tools()).toEqual(["a-start"]);
});

test("the pointer is forgotten once the list was not shown: End does not wait there", async () => {
  await read([TALK, thread("a")]);
  const copy = await panel();
  over(copy, "a", true);
  expect(find(copy.render(), "related-a-end")).toBeDefined();
  env.shared["bakers.sideTab"] = { project: "runs" };
  fireTimers(300);
  env.shared["bakers.sideTab"] = { project: "threads" };
  fireTimers(300);
  expect(find(copy.render(), "related-a-end")).toBeUndefined();
});

test("Start only on my new threads, End only on my threads not yet ended", async () => {
  await read([
    TALK,
    thread("a", "new"),
    thread("b", "waiting"),
    thread("c", "ended"),
    thread("d", "new", { runner: "c3" }),
    thread("e", "running", { runner: "c3" }),
  ]);
  const copy = await panel();
  const buttons = (id: string) => row(copy, id).filter((x) => x === "Start" || x === "End");
  expect(["a", "b", "c", "d", "e"].map(buttons)).toEqual([["End", "Start"], ["End"], [], [], []]);
  expect(["a", "b", "c"].map((id) => row(copy, id)[0])).toEqual([
    "cw-macbook · not started",
    "cw-macbook · waiting for its runner",
    "cw-macbook · ended",
  ]);
  expect(row(copy, "e")).toEqual(["vps · host", "Title e", "Only pg can open it"]);
});

test("an ended thread says why in a line of its own, where it is not cut off", async () => {
  const why = "The runner has no agent for this thread, and its checkout is gone";
  const runs = [{ id: "r1", n: 1, state: "failed" }];
  await read([TALK, thread("c", "ended", { runs })], {
    bakers_thread_read: () => ({ reason: why }),
  });
  expect(row(await panel(), "c")).toEqual(["cw-macbook · ended", "Title c", why]);
});

test("a deleted runner is said", async () => {
  await read([thread("t1", "ended", { runner: null })]);
  expect(row(await panel(), "t1")).toEqual(["runner deleted · ended", "Title t1"]);
});

const sidebar = () => sideTabs("project", "p1").find((t: any) => t.id === "threads");

test("the conversation is in neither the rows nor the number, which leaves out the ended ones", async () => {
  await read([TALK, thread("a", "new"), thread("b"), thread("c", "ended")]);
  expect(find((await panel()).render(), "related-talk")).toBeUndefined();
  expect([sidebar().label("p1"), sidebar().count("p1")]).toEqual(["Threads", 2]);
});

test("End conversation... is in cmd-K while there is one and its project is in front", async () => {
  const rows = () =>
    all("palette.rows")
      .flatMap((p: any) => p.rows(""))
      .filter((r: any) => r.label === "End conversation...");
  await read([thread("c", "ended")]);
  expect(rows()).toEqual([]);
  await read([TALK]);
  expect(rows()).toMatchObject([{ action: ["thread.end", "talk"] }]);
});

test("New thread stands below, opens its form, and is off with its reason", async () => {
  await read([], { jsonapi: { runners: [CORE[2]] } });
  const off = find((await panel()).render(), "related-add");
  expect(texts(off)).toEqual(["New thread"]);
  expect(off.calls.h).toEqual([40]);
  expect(off.calls.on_click).toBeUndefined();
  expect(off.calls.tooltip).toEqual([
    "You have no runner in this project whose executor is herdr-core",
  ]);
  resetMod();
  await read([]);
  env.calls.length = 0;
  click(find((await panel()).render(), "related-add"));
  await flush(2);
  const [form]: any = env.calls.filter((c) => c.fn === "openOverlay").map((c) => c.args[0]);
  expect(form.props).toEqual({ view: "dialog", form: "thread-create", project: "p1" });
});

test("no threads reads None only once they were read", async () => {
  await opened([]);
  const copy = await panel();
  expect(texts(copy.render())).toEqual(["Loading…", "New thread"]);
  await reread();
  expect(texts(copy.render())).toEqual(["None", "New thread"]);
});

test("a failed read shows Retry, never None, and keeps the rows", async () => {
  await opened([]);
  const heal = intercept("/bb_thread/", broken);
  await reread();
  const copy = await panel();
  expect(texts(copy.render())).toEqual(["HTTP 500: bb_thread/bb_thread", "Retry", "New thread"]);
  heal();
  find(copy.render(), "retry").calls.on_click[0]({}, { notify() {} });
  await flush(2);
  await reread();
  expect(texts(copy.render())).toEqual(["None", "New thread"]);
});

test("a thread's new state shows without opening the project again", async () => {
  const threads = [TALK, thread("t1", "waiting")];
  await read(threads);
  const copy = await panel();
  expect(row(copy, "t1")[0]).toBe("cw-macbook · waiting for its runner");
  threads[1] = thread("t1", "running");
  env.terminals = [terminalOf("t1")];
  await reread();
  expect(row(copy, "t1")).toEqual(["cw-macbook · host", "Title t1", "End"]);
});

test("Start says it starts and sends one; refused it says why in the row and can be tried again", async () => {
  let refuse: (e: Error) => void = () => {};
  await read([TALK, thread("a", "new")], {
    bakers_thread_start: () =>
      new Promise((_ok, no) => {
        refuse = no;
      }),
  });
  const copy = await panel();
  const press = () => click(find(copy.render(), "related-a-start"));
  const starts = () => tools().filter(([t]) => t === "bakers_thread_start").length;
  press();
  await flush(1);
  expect(row(copy, "a")).toContain("Starting…");
  expect(find(copy.render(), "related-a-start").calls.on_click).toBeUndefined();
  await perform(["thread.start", "a"]);
  expect(starts()).toBe(1);
  refuse(new Error("The runner is gone"));
  await flush(2);
  expect(row(copy, "a")).toEqual([
    "cw-macbook · not started",
    "Title a",
    "Not started: bakers offline: The runner is gone",
    "End",
    "Start",
  ]);
  press();
  await flush(1);
  expect(starts()).toBe(2);
  expect(row(copy, "a")).not.toContain("Not started: bakers offline: The runner is gone");
});

test("a started thread says Starting… until the list shows it under way", async () => {
  const threads = [TALK, thread("a", "new")];
  await read(threads, { bakers_thread_start: {} });
  const copy = await panel();
  await perform(["thread.start", "a"]);
  // the command is through, the list not read yet
  expect(row(copy, "a")).toContain("Starting…");
  await perform(["thread.start", "a"]);
  expect(tools().filter(([t]) => t === "bakers_thread_start")).toHaveLength(1);
  threads[1] = thread("a", "waiting");
  await reread();
  expect(row(copy, "a")).toEqual(["cw-macbook · waiting for its runner", "Title a", "End"]);
});

test("Threads, Runs and Properties are the tabs beside a project; there is none for comments", async () => {
  await read([]);
  expect(sideTabs("project", "p1").map((t: any) => t.label("p1"))).toEqual([
    "Threads",
    "Runs",
    "Properties",
  ]);
});

test("a click on a running thread opens its terminal in the overlay", async () => {
  env.terminals = [terminalOf("talk", "t7"), terminalOf("b", "t8")];
  await read([TALK, thread("b")]);
  const copy = await panel();
  env.calls.length = 0;
  click(find(copy.render(), "related-b"));
  await flush(2);
  expect(env.calls.filter((c) => c.fn === "openOverlay").length).toBe(1);
  expect(runs()).toEqual([["pane.focus", { terminal: "t8" }]]);
});

// A press on a thread: its terminal in a modal under a bar, or nothing when it cannot be opened;
// and Start.
import { beforeEach, expect, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import { read, terminalOf, thread } from "../fixtures/threads";
import {
  click,
  env,
  fetched,
  find,
  flush,
  load,
  mount,
  reset,
  runs,
  texts,
  tools,
} from "../harness";

const store: any = await import("../../mods/bakers/thread/store.js");
const { get }: any = await import("../../mods/bakers/core/registry.js");

beforeEach(() => {
  reset();
  resetMod();
});

const act = (name: string, ...args: any[]) => get("action", name).run(...args);
const opened = () => env.calls.filter((c) => c.fn === "openOverlay").map((c) => c.args[0] as any);
/** Whether a read is due that nobody but a request asked for. */
async function asksForRead() {
  const before = fetched().length;
  await store.serve();
  return fetched().length > before;
}

async function pressed(id: string) {
  const panel = mount(await load("bakers/main.js"), { view: "thread.list" });
  await flush();
  env.calls.length = 0;
  click(find(panel.render(), `related-${id}`));
  await flush(2);
}

test.each(["t7", "worker/t7"])(
  "a press on a running row shows its terminal %s",
  async (address) => {
    env.terminals = [terminalOf("other", "t1"), terminalOf("a", address)];
    // an older one of mine is the main thread
    await read([thread("a"), thread("main", "new", { created: "2026-07-01T10:00:00+00:00" })]);
    await pressed("a");
    expect(opened()).toHaveLength(1);
    const { kind, modal, layout } = opened()[0];
    expect({ kind, modal }).toEqual({ kind: "dialog", modal: true });
    expect(layout.children.map((c: any) => c.content)).toEqual([
      { mod: "bakers", props: { view: "thread.bar", thread: "a" } },
      { terminal: address },
    ]);
    expect(runs()).toEqual([["pane.focus", { terminal: address }]]);
  },
);

test("a thread that ended since the last draw opens nothing and asks for a read", async () => {
  env.terminals = [terminalOf("a")];
  await read([thread("a")]);
  env.terminals = [];
  await act("thread.open", "a");
  await act("thread.open", "gone");
  expect(opened()).toEqual([]);
  expect(await asksForRead()).toBe(true);
});

async function bar(o: any = {}) {
  env.terminals = [terminalOf("a")];
  await read([thread("a", "running", { title: "Fix the build", ...o })]);
  const view = mount(await load("bakers/main.js"), {
    view: "thread.bar",
    thread: "a",
    overlay: "overlay-9",
  });
  env.calls.length = 0;
  return view;
}

test("the bar shows the title, the runner and runtime, where Esc goes, and Close", async () => {
  expect(texts((await bar()).render())).toEqual([
    "Fix the build",
    "cw-macbook · acme-shop · host",
    "Esc goes to the agent",
    "Close",
  ]);
  resetMod();
  const runsUnknown = { runs: [{ id: "r1", n: 1, state: "running" }] };
  expect(texts((await bar(runsUnknown)).render())[1]).toBe("cw-macbook · acme-shop");
});

test("Close closes the overlay and nothing else: the thread and its terminal go on", async () => {
  const view = await bar();
  click(find(view.render(), "thread-close"));
  await flush(2);
  expect(env.calls).toEqual([{ fn: "closeOverlay", args: ["overlay-9"] }]);
});

test("Close is there even for a thread this window does not know", async () => {
  const view = await bar();
  env.props = { ...env.props, thread: "unknown" };
  expect(texts(view.render())).toEqual(["Thread", "Esc goes to the agent", "Close"]);
});

test("Start sends the thread's start and asks for a read; a second press meanwhile sends none", async () => {
  await read([thread("a", "new")], { bakers_thread_start: {} });
  await Promise.all([act("thread.start", "a"), act("thread.start", "a")]);
  expect(tools().filter(([t]) => t === "bakers_thread_start")).toEqual([
    ["bakers_thread_start", { thread: "a" }],
  ]);
  expect(await asksForRead()).toBe(true);
});

test("a refused start says why in a toast and can be tried again", async () => {
  await read([thread("a", "new")], { bakers_thread_start: new Error("The runner is gone") });
  await act("thread.start", "a");
  await act("thread.start", "a");
  const toast = { title: "Thread not started", body: "The runner is gone", level: "error" };
  expect(env.calls.filter((c) => c.fn === "notify").map((c) => c.args[0])).toEqual([toast, toast]);
});

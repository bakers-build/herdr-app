// A press on a thread: its terminal in a modal under a bar, or nothing when it cannot be opened;
// and Start.
import { beforeEach, expect, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import { read, terminalOf, thread, reread } from "../fixtures/threads";
import {
  click,
  cx,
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
  await reread();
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
    expect(runs()).toEqual([]);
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

test("the bar shows the title, the runner and runtime, what Esc does, Send Esc and Close", async () => {
  expect(texts((await bar()).render())).toEqual([
    "Fix the build",
    "cw-macbook · acme-shop · host",
    "Esc closes, the thread goes on",
    "Send Esc",
    "Close",
  ]);
  resetMod();
  const runsUnknown = { runs: [{ id: "r1", n: 1, state: "running" }] };
  expect(texts((await bar(runsUnknown)).render())[1]).toBe("cw-macbook · acme-shop");
});

test("a press in the bar leaves the terminal the keyboard", async () => {
  const c = cx();
  (await bar()).render().calls["on_mouse_down:left"][1]({}, c);
  expect(c.stopped).toBe(true);
});

test("Send Esc sends it to the thread's agent and closes nothing", async () => {
  const view = await bar();
  click(find(view.render(), "thread-escape"));
  expect(env.calls).toEqual([
    { fn: "run", args: ["terminal.send_key", { keys: "escape", terminal: "t7" }] },
  ]);
});

test("the bar says that Esc goes to the agent when Herdr refused to bind it", async () => {
  const view = await bar();
  const { _resetForTests, holdEscape }: any = await import("../../mods/bakers/core/escape.js");
  _resetForTests();
  const bind_keys = () => {
    throw new Error("refused");
  };
  holdEscape({ bind_keys }, "overlay-9");
  expect(texts(view.render())).toContain("Esc goes to the agent");
});

test("the bar's overlay holds Esc for as long as it is open", async () => {
  env.terminals = [terminalOf("a")];
  await read([thread("a")]);
  const bound = () =>
    env.calls.filter((c) => c.fn === "bind_keys").map((c: any) => c.args[0][0].action);
  const view = mount(await load("bakers/main.js"), {
    view: "thread.bar",
    thread: "a",
    overlay: "overlay-9",
  });
  expect(bound()).toEqual(["overlay.close"]);
  await view.close(cx());
  expect(bound()).toEqual(["overlay.close", "terminal.send_key:escape"]);
});

test("a bar opened anew keeps the terminal it had, also when the thread has another one", async () => {
  env.terminals = [terminalOf("a")];
  await read([thread("a")]);
  const view = mount(await load("bakers/main.js"), {
    view: "thread.bar",
    thread: "a",
    terminal: "t1",
    overlay: "overlay-9",
  });
  click(find(view.render(), "thread-escape"));
  expect(runs()).toEqual([["terminal.send_key", { keys: "escape", terminal: "t1" }]]);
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
  expect(texts(view.render())).toEqual([
    "Thread",
    "Esc closes, the thread goes on",
    "Send Esc",
    "Close",
  ]);
});

test("Start sends the thread's start and asks for a read; a second press meanwhile sends none", async () => {
  await read([thread("a", "new")], { bakers_thread_start: {} });
  await Promise.all([act("thread.start", "a"), act("thread.start", "a")]);
  expect(tools().filter(([t]) => t === "bakers_thread_start")).toEqual([
    ["bakers_thread_start", { thread: "a" }],
  ]);
  expect(await asksForRead()).toBe(true);
});

test("a refused start is no message: the row and the middle say why", async () => {
  await read([thread("a", "new")], { bakers_thread_start: new Error("The runner is gone") });
  await act("thread.start", "a");
  expect(env.calls.filter((c) => c.fn === "notify")).toEqual([]);
});

test("the dialog New thread marks its start: Start in the list sends no second one", async () => {
  const { createForm }: any = await import("../../mods/bakers/thread/form/create.js");
  const { isStartingThread }: any = await import("../../mods/bakers/thread/operations/thread.js");
  await read([thread("a", "new")], {
    bakers_thread_create: { uuid: "a", state: "new" },
    bakers_thread_start: {},
  });
  const def = createForm({ project: "p1" });
  await def.steps[0].run({ runner: def.fields[1].options[0], title: "Hi" });
  const sending = def.steps[1].run({});
  expect(isStartingThread("a")).toBe(true);
  await Promise.all([sending, act("thread.start", "a")]);
  expect(tools().filter(([t]) => t === "bakers_thread_start")).toHaveLength(1);
});

test("after a start the thread's own project is read, also when another one is open by then", async () => {
  const project: any = await import("../../mods/bakers/project/state.js");
  const { asked }: any = await import("../../mods/bakers/core/stale.js");
  await read([thread("a", "new")], { bakers_thread_start: {} });
  const sending = act("thread.start", "a");
  project.openProject("p2");
  await sending;
  expect(asked("threads", "p1")).toBe(true);
});

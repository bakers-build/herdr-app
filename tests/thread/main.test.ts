// The project's main thread in the middle (route thread.main, the area thread.main): which thread it
// is, what stands there without its terminal, and Start conversation.
import { beforeEach, expect, test } from "bun:test";
import { refuseLayouts, resetMod, settled } from "../fixtures/shop";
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
  env,
  find,
  fireTimers,
  flush,
  load,
  mount,
  reset,
  sent,
  texts,
  tools,
} from "../harness";

const { mainThread }: any = await import("../../mods/bakers/thread/main.js");
const { findNode }: any = await import("../../mods/bakers/core/herdr.js");
const { perform }: any = await import("../../mods/bakers/core/actions.js");
const { all }: any = await import("../../mods/bakers/core/registry.js");

beforeEach(() => {
  reset();
  resetMod();
});

const at = (day: number) => `2026-07-0${day}T10:00:00+00:00`;
const [OFFLINE, ONLINE, OTHER] = CORE;
const one = { jsonapi: { runners: [ONLINE, OTHER] } };
const started = { bakers_thread_create: { uuid: "t1", state: "new" }, bakers_thread_start: {} };
const written = () => tools().filter(([t]) => /thread_(create|start)$/.test(t));

async function view() {
  const copy = mount(await load("bakers/main.js"), { view: "thread.main" });
  await flush();
  return copy;
}
const stack = () => findNode(env.layout, "thread-stack");
const inStack = () => stack().children.map((c: any) => c.content?.terminal ?? c.id);

test("the main thread is the user's oldest that has not ended", async () => {
  await read([
    thread("gone", "ended", { created: at(1) }),
    thread("theirs", "running", { created: at(2), runner: "c3" }),
    thread("late", "running", { created: at(5) }),
    thread("mine", "new", { created: at(3) }),
    thread("next", "waiting", { created: at(4) }),
  ]);
  expect(mainThread("p1").uuid).toBe("mine");
  expect(mainThread("p2")).toBeNull();
});

test("its live terminal stands in the middle; when it ends, the next one follows", async () => {
  env.terminals = [terminalOf("a", "t7"), terminalOf("b", "t8")];
  const threads = [
    thread("a", "running", { created: at(1) }),
    thread("b", "running", { created: at(2) }),
  ];
  await read(threads);
  await settled();
  expect(inStack()).toEqual(["thread-main", "t7"]);
  expect(stack().active).toBe("thread-terminal");
  threads[0] = thread("a", "ended", { created: at(1) });
  await reread();
  await settled();
  expect(inStack()).toEqual(["thread-main", "t8"]);
  expect(stack().active).toBe("thread-terminal");
});

test("another project never shows this one's terminal", async () => {
  env.terminals = [terminalOf("a", "t7")];
  await read([thread("a")]);
  await settled();
  expect(inStack()).toEqual(["thread-main", "t7"]);
  await perform(["project.open", "p2"]);
  await settled();
  expect(inStack()).toEqual(["thread-main"]);
  expect(stack().active).toBe("thread-main");
});

test("one without a terminal here says why; a new one offers Start", async () => {
  const threads = [thread("a", "running", { title: "Fix the build" })];
  await read(threads, { bakers_thread_start: {} });
  const copy = await view();
  expect(texts(copy.render())).toEqual([
    "Fix the build",
    "cw-macbook · acme-shop · running · host",
    "No live terminal",
  ]);
  threads[0] = thread("a", "new", { title: "Fix the build" });
  await reread();
  expect(texts(copy.render())).toEqual([
    "Fix the build",
    "cw-macbook · acme-shop · new",
    "Not started",
    "Start",
  ]);
  click(find(copy.render(), "thread-main-start"));
  await flush();
  expect(written()).toEqual([["bakers_thread_start", { thread: "a" }]]);
});

test("a new main thread's Start says Starting… and is off once pressed", async () => {
  await read([thread("a", "new", { title: "Fix the build" })], { bakers_thread_start: {} });
  const copy = await view();
  click(find(copy.render(), "thread-main-start"));
  await flush();
  expect(texts(copy.render()).at(-1)).toBe("Starting…");
  expect(find(copy.render(), "thread-main-start").calls.disabled).toEqual([true]);
});

test("one runner: Start conversation creates and starts at once; a second click sends nothing", async () => {
  const threads: any[] = [];
  await read(threads, { ...started, ...one });
  const copy = await view();
  expect(texts(copy.render())).toEqual([
    "Start conversation",
    "Without its own worktree a thread on the host only reads.",
  ]);
  const button = find(copy.render(), "thread-main-new");
  click(button);
  click(button);
  await flush();
  click(button);
  await flush();
  expect(written()).toEqual([
    ["bakers_thread_create", { conductor: "c2", title: "Main thread" }],
    ["bakers_thread_start", { thread: "t1" }],
  ]);
  // until the thread is listed it can not be started twice
  expect(texts(find(copy.render(), "thread-main-new"))).toEqual(["Starting…"]);
  expect(find(copy.render(), "thread-main-new").calls.disabled).toEqual([true]);
  threads.push(thread("t1", "waiting", { title: "Main thread" }));
  await reread();
  expect(texts(copy.render())[0]).toBe("Main thread");
});

test("several runners are asked about in a menu, an offline one says so", async () => {
  await read([], started);
  const copy = await view();
  click(find(copy.render(), "thread-main-new"));
  await flush();
  expect(written()).toEqual([]);
  const menu = env.calls.filter((c) => c.fn === "openOverlay").map((c) => c.args[0] as any)[0];
  expect(menu.props.items.map((i: any) => [i.label, i.hint])).toEqual([
    ["cw-macbook · acme-shop", undefined],
    ["cw-framework · acme-shop", "offline"],
  ]);
  await perform(menu.props.items[1].action);
  await flush();
  expect(written()[0]).toEqual([
    "bakers_thread_create",
    { conductor: OFFLINE.id, title: "Main thread" },
  ]);
});

test("a refused creation says why and can be tried again", async () => {
  await read([], { ...started, ...one, bakers_thread_create: new Error("No seat left") });
  const copy = await view();
  click(find(copy.render(), "thread-main-new"));
  await flush();
  expect(env.calls.filter((c) => c.fn === "notify").map((c) => c.args[0])).toEqual([
    { title: "Conversation not started", body: "No seat left", level: "error" },
  ]);
  expect(texts(copy.render())[0]).toBe("Start conversation");
});

test("created but not started: the thread stays and offers Start", async () => {
  const threads: any[] = [];
  await read(threads, { ...started, ...one, bakers_thread_start: new Error("The runner is gone") });
  const copy = await view();
  click(find(copy.render(), "thread-main-new"));
  await flush();
  threads.push(thread("t1", "new", { title: "Main thread" }));
  await reread();
  expect(find(copy.render(), "thread-main-start")).toBeDefined();
  expect(written()).toHaveLength(2);
});

test("without a runner it is off with the reason New thread gives", async () => {
  await read([], { jsonapi: { runners: [OTHER] } });
  const root = (await view()).render();
  const why = "You have no runner in this project whose executor is herdr-core";
  expect(find(root, "thread-main-new").calls.disabled).toEqual([true]);
  expect(texts(root)).toEqual(["Start conversation", why]);
});

test("before the threads are read, and when they cannot be, nothing can be started", async () => {
  await opened([]);
  const copy = await view();
  expect(texts(copy.render())).toEqual(["Loading…"]);
  const heal = intercept("/bb_thread/", broken);
  await reread();
  expect(texts(copy.render())).toEqual(["HTTP 500: bb_thread/bb_thread", "Retry"]);
  heal();
  click(find(copy.render(), "retry"));
  await reread();
  expect(texts(copy.render())[0]).toBe("Start conversation");
});

test("it redraws when what it says changes, and only then", async () => {
  await read([thread("a")]);
  const copy = await view();
  let notified = 0;
  const poll = () => {
    for (const timer of env.timers.filter((x) => x.every && x.ms === 300))
      timer.fn({ notify: () => notified++, spawn() {} });
  };
  poll();
  notified = 0;
  poll();
  expect(notified).toBe(0);
  env.terminals = [terminalOf("a")];
  poll();
  expect(notified).toBe(1);
  expect(texts(copy.render())).toContain("Its terminal opens…");
  fireTimers(300);
});

test("when Herdr refuses the change, the view stands there, not the other project's thread", async () => {
  env.terminals = [terminalOf("a", "t7")];
  await read([thread("a")]);
  await settled();
  expect(stack().active).toBe("thread-terminal");
  refuseLayouts();
  env.focused = { pane: null, terminal: "t7" };
  await perform(["project.open", "p2"]);
  env.shared["bakers.keyboard"] = null;
  await settled();
  expect(inStack()).toEqual(["thread-main", "t7"]);
  expect(stack().active).toBe("thread-main");
  expect(env.shared["bakers.keyboard"]).not.toBe(null);
  // the project whose thread is still there shows it again
  await perform(["project.open", "p1"]);
  await settled();
  expect(stack().active).toBe("thread-terminal");
});

test("a main thread whose terminal Herdr refused says so", async () => {
  refuseLayouts();
  env.terminals = [terminalOf("a", "t7")];
  await read([thread("a")]);
  await settled();
  const copy = await view();
  expect(texts(copy.render())).toContain("Herdr could not show its terminal");
  env.calls.length = 0;
  click(find(copy.render(), "thread-main-again"));
  expect(sent().some(([c]: any) => c === "layout.set")).toBe(true);
});

/** The window's look once a second, which also remembers the conversation. */
const look = () =>
  all("window.task")
    .find((t: any) => t.id === "thread.opened")
    .run();
const remembered = () => env.shared["bakers.conversations"];

test("an older thread that is reopened does not replace the conversation", async () => {
  env.terminals = [terminalOf("new", "t7"), terminalOf("old", "t8")];
  const threads = [
    thread("old", "ended", { created: at(1) }),
    thread("new", "running", { created: at(5) }),
  ];
  await read(threads);
  look();
  await settled();
  for (const state of ["waiting", "running"]) {
    threads[0] = thread("old", state, { created: at(1) });
    await reread();
    look();
    await settled();
    expect(mainThread("p1").uuid).toBe("new");
    expect(inStack()).toEqual(["thread-main", "t7"]);
  }
});

test("when the conversation ends, the oldest that goes on follows", async () => {
  const threads = [
    thread("a", "ended", { created: at(1) }),
    thread("b", "running", { created: at(2) }),
    thread("c", "running", { created: at(3) }),
  ];
  await read(threads);
  look();
  threads[0] = thread("a", "running", { created: at(1) });
  threads[1] = thread("b", "ended", { created: at(2) });
  await reread();
  expect(mainThread("p1").uuid).toBe("a");
  look();
  expect(remembered()).toEqual({ p1: "a" });
});

test("without a conversation a reopened thread becomes it", async () => {
  const threads = [thread("a", "ended")];
  await read(threads);
  look();
  expect(mainThread("p1")).toBeNull();
  expect(remembered()).toBeUndefined();
  threads[0] = thread("a", "waiting");
  await reread();
  expect(mainThread("p1").uuid).toBe("a");
});

test("a failed read or unknown runners do not forget the conversation", async () => {
  const threads = [
    thread("old", "ended", { created: at(1) }),
    thread("new", "running", { created: at(5) }),
  ];
  await read(threads);
  look();
  const heal = intercept("/bb_thread/", broken);
  await reread();
  look();
  expect(remembered()).toEqual({ p1: "new" });
  heal();
  resetMod(); // as after a restart: nothing is read, and nobody knows whose a runner is
  threads[0] = thread("old", "waiting", { created: at(1) });
  await opened(threads, {}, { runners: false });
  await reread();
  look();
  expect(remembered()).toEqual({ p1: "new" });
  const runners: any = await import("../../mods/bakers/runner/store.js");
  await runners.load();
  expect(mainThread("p1").uuid).toBe("new");
});

test("each project has its own conversation, and looking twice writes once", async () => {
  await read([thread("a"), thread("b", "running", { project: "p2" })]);
  look();
  const writes = () =>
    env.calls.filter((c) => c.fn === "setShared" && c.args[0] === "bakers.conversations").length;
  look();
  expect(writes()).toBe(1);
  await perform(["project.open", "p2"]);
  await reread();
  look();
  expect(remembered()).toEqual({ p1: "a", p2: "b" });
});

// One runtime owner (Review Focus 2): the copy that runs startBakery with commands is the only one that runs a
// bakery.command, however many copies of the mod wait on nextCommand.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { cx, deliver, env, flush } from "../harness";
import { base, cleanup } from "../bakery/scenes";

const registry: any = await import("../../mods/bakers/core/registry.js");
const { startBakery, dispatch } = await import("../../mods/bakers/shell/state.js");
const { nextCommand, shared }: any = await import("herdr");

beforeEach(() => base());
afterEach(cleanup);

const selects = () =>
  env.calls.filter((c) => c.fn === "run" && c.args[0] === "layout.select").map((c) => c.args[1]);

test("one key command reaches every live copy and runs once", async () => {
  startBakery(cx("top"), {}, true);
  // Another copy (the palette, the chat) waits on its own nextCommand and runs no bakery.command.
  const other: string[] = [];
  void nextCommand().then((c: string) => other.push(c));
  await flush();
  const from = env.calls.length;
  deliver("terminal");
  await flush();
  expect(other).toEqual(["terminal"]);
  expect(
    env.calls
      .slice(from)
      .filter((c) => c.fn === "run" && c.args[0] === "layout.select")
      .map((c) => c.args[1]),
  ).toEqual([{ stack: "screen", child: "tab" }]);
});

test("bakers.tickets, the bakers layout's key, does nothing in the Bakery", async () => {
  startBakery(cx("top"), {}, true);
  await flush();
  const from = env.calls.length;
  deliver("tickets");
  await flush();
  expect(
    env.calls
      .slice(from)
      .filter((c) => ["run", "openOverlay", "closeOverlay", "notify"].includes(c.fn)),
  ).toEqual([]);
});

test("the same command within 150 ms runs once", async () => {
  startBakery(cx("top"), {}, true);
  await flush();
  deliver("sidebar");
  await flush();
  deliver("sidebar");
  await flush();
  expect(
    env.calls.filter(
      (c) => c.fn === "run" && ["layout.show", "layout.hide"].includes(c.args[0] as string),
    ),
  ).toEqual([{ fn: "run", args: ["layout.show", { id: "sidebar" }] }]);
});

test("a non-keep command, an unknown one included, runs the dismissers first, and a keep command does not", async () => {
  const order: string[] = [];
  registry.define("bakery.dismiss", "test.palette", { run: () => order.push("dismiss") });
  const record = () => order.push(...selects().map((s: any) => `select ${s.child}`));
  await dispatch("overview");
  record();
  env.calls = [];
  await dispatch("nosuch");
  record();
  await dispatch("terminal");
  record();
  expect(order).toEqual(["dismiss", "select overview", "dismiss", "select tab"]);
});

test("with no cx, startBakery skips the start-time task runs, as legacy did", () => {
  expect(() => startBakery(null, {}, true)).not.toThrow();
  expect(env.timers).toEqual([]);
  expect(env.calls.filter((c) => ["exec", "notify"].includes(c.fn))).toEqual([]);
});

test("a command takes an argument only where legacy split one off (open:<id>), and matches its name exactly", async () => {
  const order: string[] = [];
  registry.define("bakery.dismiss", "test.palette", { run: () => order.push("dismiss") });
  const request = () => shared("bakers.open.request");
  for (const c of ["open", "terminal:x", "asks:x", "sidebar:x"]) {
    env.calls = [];
    order.length = 0;
    await dispatch(c);
    // Legacy closed the palette for each, then matched no command.
    expect(order).toEqual(["dismiss"]);
    expect(env.calls.filter((x) => ["run", "openOverlay"].includes(x.fn))).toEqual([]);
    expect(request()).toBeUndefined();
  }
  await dispatch("open:");
  expect(request()).toBe("");
  await dispatch("open:HERDRAPP-41#run");
  expect(request()).toBe("HERDRAPP-41#run");
});

test("startBakery runs each bakery.task now when it says so, then on its interval; every: null once", () => {
  const seen: string[] = [];
  registry._resetForTests();
  registry.define("bakery.task", "x.now", { every: 1000, now: true, run: () => seen.push("now") });
  registry.define("bakery.task", "x.later", {
    every: 300,
    now: false,
    run: () => seen.push("later"),
  });
  registry.define("bakery.task", "x.once", {
    every: null,
    now: true,
    run: () => seen.push("once"),
  });
  const owner = { seen: "old" };
  startBakery(cx("top"), owner, false);
  expect(owner.seen).toBeUndefined();
  expect(seen).toEqual(["now", "once"]);
  expect(env.timers.map((t) => t.ms)).toEqual([1000, 300]);
  for (const t of env.timers) t.fn(cx("top"));
  expect(seen).toEqual(["now", "once", "now", "later"]);
});

test("shell.top is the runtime owner: its init clears a stale switcher, starts the tasks and runs a key once", async () => {
  const { load, mount } = await import("../harness");
  const Bakers = await load("bakers/main.js");
  env.shared["bakers-switcher.overlay"] = "old";
  mount(Bakers, { view: "shell.top" });
  mount(Bakers, { view: "shell.side" });
  await flush();
  expect(shared("bakers-switcher.overlay")).toBeNull();
  // Every bakery.task with an interval has its timer.
  const every = registry
    .all("bakery.task")
    .filter((t: any) => t.every !== null)
    .map((t: any) => t.every);
  expect(env.timers.filter((t) => t.every).map((t) => t.ms)).toEqual(expect.arrayContaining(every));
  const from = env.calls.length;
  deliver("terminal");
  await flush();
  expect(
    env.calls
      .slice(from)
      .filter((c) => c.fn === "run" && c.args[0] === "layout.select")
      .map((c) => c.args[1]),
  ).toEqual([{ stack: "screen", child: "tab" }]);
});

test("only shell.top calls startBakery", async () => {
  const { readdir, readFile } = await import("node:fs/promises");
  const root = new URL("../../mods/bakers/", import.meta.url).pathname;
  const files = (await readdir(root, { recursive: true })).filter((f) => f.endsWith(".js"));
  const callers: string[] = [];
  for (const f of files)
    if (
      /\bstartBakery\(/.test(
        (await readFile(root + f, "utf8")).replace(/export function startBakery\(/, ""),
      )
    )
      callers.push(f);
  expect(callers).toEqual(["shell/view/top.js"]);
});

test("shell.top starts what legacy top.js started, in its order, after clearing a stale switcher", async () => {
  const { mountRoute, scene } = await import("../bakery/scenes");
  const { effects } = await import("../bakery/normalise");
  await mountRoute(scene("top"));
  const now = effects(env.calls);
  // Task 18: the owner clears it once, then top.js's starts follow (the snapshot, recorded while it existed).
  expect(now[0]).toEqual({ fn: "setShared", args: ["bakers-switcher.overlay", null] });
  expect(now).toMatchSnapshot();
});

test("a toolbar button whose init throws costs the runtime owner nothing", async () => {
  const { load, mount } = await import("../harness");
  const Bakers = await load("bakers/main.js");
  const button = registry.get("route", "chat.terminal-button");
  registry.define("route", "chat.terminal-button", {
    ...button,
    view: class {
      init() {
        throw new Error("a broken button");
      }
      render() {
        return [];
      }
    },
  });
  try {
    mount(Bakers, { view: "shell.top" });
    await flush();
    const every = registry
      .all("bakery.task")
      .filter((t: any) => t.every !== null)
      .map((t: any) => t.every);
    expect(env.timers.filter((t) => t.every).map((t) => t.ms)).toEqual(
      expect.arrayContaining(every),
    );
    const from = env.calls.length;
    deliver("terminal");
    await flush();
    expect(selects().slice(-1)).toEqual([{ stack: "screen", child: "tab" }]);
    expect(env.calls.length).toBeGreaterThan(from);
  } finally {
    registry.define("route", "chat.terminal-button", button);
  }
});

test("no overlay id survives a start: each one left over is cleared, and cmd-K opens the palette", async () => {
  const OVERLAYS = [
    "bakery.palette",
    "bakery.terminal",
    "bakery.sidebar.peek",
    "bakery.settings",
    "bakers-switcher.overlay",
  ];
  for (const k of OVERLAYS) env.shared[k] = "old";
  startBakery(cx("top"), {}, true);
  for (const k of OVERLAYS) expect([k, shared(k)]).toEqual([k, null]);
  await flush();
  deliver("actions");
  await flush();
  expect(
    env.calls.some(
      (c) => c.fn === "openOverlay" && (c.args[0] as any)?.props?.view === "ticket.palette",
    ),
  ).toBe(true);
});

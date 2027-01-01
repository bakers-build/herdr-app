// The tab Threads beside the open project (route thread.list).
import { beforeEach, expect, test } from "bun:test";
import { inFront } from "../fixtures/front";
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
  asCopy,
  click,
  cx,
  env,
  find,
  fireTimers,
  flush,
  key,
  load,
  mount,
  reset,
  retire,
  runs,
  texts,
  tools,
  walk,
} from "../harness";

const { perform }: any = await import("../../mods/bakers/core/actions.js");
const { all }: any = await import("../../mods/bakers/core/registry.js");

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
/** A row with the pointer on it. */
const row = (copy: any, id: string) => {
  over(copy, id, true);
  return texts(find(copy.render(), `related-${id}`));
};
const over = (copy: any, id: string, on: boolean) =>
  find(copy.render(), `related-${id}`).calls.on_hover?.[0](on, cx());

/** The conversation: the oldest of mine that goes on. It is no row here. */
const TALK = thread("talk", "running", { created: "2026-06-01T10:00:00+00:00" });

test("a running row: where it runs, its green dot, its title, and its menu", async () => {
  env.terminals = [
    terminalOf("t1", "t7", { status: "working" }),
    terminalOf("t2", "t8", { status: "blocked" }),
  ];
  await read([TALK, thread("t1", "running", { title: "Fix the build" }), thread("t2")]);
  const copy = await panel();
  expect(row(copy, "t1")).toEqual(["cw-macbook · host", "Fix the build", "..."]);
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

test("the menu stands in the row under the pointer only, Start in every row that has it", async () => {
  await read([TALK, thread("a", "new"), thread("b")]);
  const copy = await panel();
  const tools = () =>
    ["a-start", "a-menu", "b-menu"].filter((id) => find(copy.render(), `related-${id}`));
  expect(tools()).toEqual(["a-start"]);
  over(copy, "a", true);
  expect(tools()).toEqual(["a-start", "a-menu"]);
  over(copy, "b", true); // the next row hears of the pointer before this one hears that it left
  over(copy, "a", false);
  expect(tools()).toEqual(["a-start", "b-menu"]);
  over(copy, "b", false);
  expect(tools()).toEqual(["a-start"]);
});

test("the pointer is forgotten once the list was not shown: the menu does not wait there", async () => {
  await read([TALK, thread("a")]);
  const copy = await panel();
  over(copy, "a", true);
  expect(find(copy.render(), "related-a-menu")).toBeDefined();
  env.shared["bakers.sideTab"] = { project: "runs" };
  fireTimers(300);
  env.shared["bakers.sideTab"] = { project: "threads" };
  fireTimers(300);
  expect(find(copy.render(), "related-a-menu")).toBeUndefined();
});

/** Both groups open, as the user left them. */
const openGroups = () => {
  env.shared["bakers.threadGroups"] = { active: true, resolved: true };
};

test("Start only on my new threads, the menu on all of mine", async () => {
  openGroups();
  await read([
    TALK,
    thread("a", "new"),
    thread("b", "waiting"),
    thread("c", "ended"),
    thread("d", "new", { runner: "c3" }),
    thread("e", "running", { runner: "c3" }),
  ]);
  const copy = await panel();
  const buttons = (id: string) => row(copy, id).filter((x) => x === "Start" || x === "...");
  expect(["a", "b", "c", "d", "e"].map(buttons)).toEqual([
    ["...", "Start"],
    ["..."],
    ["..."],
    [],
    [],
  ]);
  expect(["a", "b", "c"].map((id) => row(copy, id)[0])).toEqual([
    "cw-macbook · not started",
    "cw-macbook · waiting for its runner",
    "cw-macbook · resolved",
  ]);
  expect(row(copy, "e")).toEqual(["vps · host", "Title e", "Only pg can open it"]);
});

test("a failed thread says so and why in a line of its own, where it is not cut off", async () => {
  openGroups();
  const why = "The runner has no agent for this thread, and its checkout is gone";
  const runs = [{ id: "r1", n: 1, state: "failed" }];
  await read([TALK, thread("c", "ended", { runs })], {
    bakers_thread_read: () => ({ reason: why }),
  });
  expect(row(await panel(), "c")).toEqual(["cw-macbook · failed", "Title c", why, "..."]);
});

test("a thread whose runner was deleted has stopped; its owner has the menu", async () => {
  openGroups();
  const runs = [{ id: "r1", n: 1, state: "cancelled", closed: false }];
  const gone = { runner: null, runs };
  await read([thread("a", "ended", { ...gone, owner: "u-me" }), thread("b", "ended", gone)]);
  const copy = await panel();
  const words = (id: string) => [
    "runner deleted · stopped",
    `Title ${id}`,
    "Its runner was deleted",
  ];
  expect(row(copy, "a")).toEqual([...words("a"), "..."]);
  expect(row(copy, "b")).toEqual(words("b"));
});

test("a thread its runner did not start in time has stopped", async () => {
  openGroups();
  await read([TALK, thread("c", "ended", { runs: [{ id: "r1", n: 1, state: "expired" }] })]);
  expect(row(await panel(), "c").slice(0, 3)).toEqual([
    "cw-macbook · stopped",
    "Title c",
    "Its runner did not start it in time",
  ]);
});

const sidebar = () => sideTabs("project", "p1").find((t: any) => t.id === "threads");

test("the conversation is in neither the rows nor the number, which leaves out the ended ones", async () => {
  await read([TALK, thread("a", "new"), thread("b"), thread("c", "ended")]);
  expect(find((await panel()).render(), "related-talk")).toBeUndefined();
  expect([sidebar().label("p1"), sidebar().count("p1")]).toEqual(["Threads", 2]);
});

test("Resolve conversation... is in cmd-K while there is one and its project is in front", async () => {
  const rows = () =>
    all("palette.rows")
      .flatMap((p: any) => p.rows(""))
      .filter((r: any) => r.label === "Resolve conversation...");
  await read([thread("c", "ended")]);
  expect(rows()).toEqual([]);
  await read([TALK]);
  expect(rows()).toMatchObject([{ action: ["thread.resolve", "talk"] }]);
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
  expect(row(copy, "t1")).toEqual(["cw-macbook · host", "Title t1", "..."]);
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
    "...",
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
  expect(row(copy, "a")).toEqual(["cw-macbook · waiting for its runner", "Title a", "..."]);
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
  expect(runs()).toEqual([]);
});

const LATER = { created: "2099-01-01T10:00:00+00:00" };
const done = (id: string, state = "cancelled", o: any = {}) =>
  thread(id, "ended", { runs: [{ id: `r1-${id}`, n: 1, state, closed: true }], ...o });
/** The headings and rows in their order. */
const lines = (copy: any) => {
  const ids: string[] = [];
  walk(copy.render(), (n) => {
    const id = n.calls.id?.[0];
    if (/^(group-\w+|related-\w+)$/.test(id) && !/^related-(add|page|rows)$/.test(id))
      ids.push(id.replace("related-", ""));
  });
  return ids;
};
const heading = (copy: any, id: string) => texts(find(copy.render(), `group-${id}`));

test("two groups with their counts; Resolved is closed at first, the conversation in neither", async () => {
  await read([TALK, thread("a", "new"), thread("b"), done("c")]);
  const copy = await panel();
  expect(heading(copy, "active")).toEqual(["Active threads", "2"]);
  expect(heading(copy, "resolved")).toEqual(["Resolved threads", "1"]);
  expect(lines(copy)).toEqual(["group-active", "a", "b", "group-resolved"]);
});

test("an empty group is left out", async () => {
  await read([TALK, done("c")]);
  expect(lines(await panel())).toEqual(["group-resolved"]);
  resetMod();
  await read([TALK, thread("b")]);
  expect(lines(await panel())).toEqual(["group-active", "b"]);
});

test("a click opens and closes a group, and the choice survives a refresh", async () => {
  await read([TALK, thread("b"), done("c")]);
  const copy = await panel();
  click(find(copy.render(), "group-resolved"));
  click(find(copy.render(), "group-active"));
  await flush(2);
  expect(lines(copy)).toEqual(["group-active", "group-resolved", "c"]);
  await reread();
  expect(lines(copy)).toEqual(["group-active", "group-resolved", "c"]);
  click(find(copy.render(), "group-resolved"));
  await flush(2);
  expect(lines(copy)).toEqual(["group-active", "group-resolved"]);
});

test("a resolved thread moves to the other group without opening the project again", async () => {
  openGroups();
  const threads = [TALK, thread("b"), done("c")];
  await read(threads);
  const copy = await panel();
  threads[1] = done("b");
  await reread();
  expect(lines(copy)).toEqual(["group-resolved", "b", "c"]);
});

test("a reopened thread stands in Active at once, as reopening…", async () => {
  openGroups();
  const threads = [TALK, thread("b"), done("c", "failed", LATER)];
  await read(threads, {
    bakers_thread_resume: { state: "waiting" },
    bakers_thread_read: { reason: "No agent x" },
  });
  const copy = await panel();
  await perform(["thread.reopen", "c"]);
  expect(lines(copy)).toEqual(["group-active", "c", "b"]); // the newest first
  expect(sidebar().count("p1")).toBe(2);
  expect(row(copy, "c")).toEqual(["cw-macbook · reopening…", "Title c", "..."]);
  threads[2] = thread("c", "waiting", LATER);
  await reread();
  expect(row(copy, "c")[0]).toBe("cw-macbook · waiting for its runner");
});

test("a refused reopening says why in the row, which stays resolved and in sight", async () => {
  await read([TALK, done("c")], { bakers_thread_resume: new Error("A ticket has its branch.") });
  const copy = await panel();
  await perform(["thread.reopen", "c"]);
  expect(lines(copy)).toEqual(["group-resolved", "c"]);
  expect(row(copy, "c")).toEqual([
    "cw-macbook · resolved",
    "Title c",
    "Not reopened: A ticket has its branch.",
    "...",
  ]);
});

test("with its group closed a reopened thread stands below the heading until a group is toggled", async () => {
  env.shared["bakers.threadGroups"] = { active: false, resolved: false };
  await read([TALK, thread("b"), done("c")], { bakers_thread_resume: { state: "waiting" } });
  const copy = await panel();
  await perform(["thread.reopen", "c"]);
  expect(lines(copy)).toEqual(["group-active", "c"]);
  expect(heading(copy, "active")).toEqual(["Active threads", "2"]);
  await perform(["thread.group", "active"]);
  await perform(["thread.group", "active"]);
  expect(lines(copy)).toEqual(["group-active"]);
});

test("one of mine that just failed stands below the closed heading, someone else's does not", async () => {
  const theirs = { runner: "c3" };
  const threads = [TALK, thread("b"), thread("d", "running", theirs), done("e", "failed")];
  await read(threads, { bakers_thread_read: { reason: "No agent x" } });
  const copy = await panel();
  threads[1] = done("b", "failed");
  threads[2] = done("d", "failed", theirs);
  await reread();
  await flush();
  expect(lines(copy)).toEqual(["group-resolved", "b"]);
  expect(row(copy, "b").slice(0, 3)).toEqual(["cw-macbook · failed", "Title b", "No agent x"]);
  await perform(["thread.group", "resolved"]);
  await perform(["thread.group", "resolved"]);
  expect(lines(copy)).toEqual(["group-resolved"]);
});

const page = (copy: any) => find(copy.render(), "related-page");
const menus = () =>
  env.calls
    .filter((c) => c.fn === "openOverlay" && (c.args[0] as any).props?.view === "menu")
    .map((c) => (c.args[0] as any).props.items[0].action);
/** Presses keys one after the other; each tells whether the list took it. */
async function press(copy: any, ...keys: string[]) {
  const took = [];
  for (const k of keys) {
    took.push(key(page(copy), k).stopped);
    await flush(2);
  }
  return took;
}
const marked = (copy: any) => {
  let hit = "";
  walk(page(copy), (n) => {
    if (n.calls.bg?.[0] === "selected") hit = n.calls.id?.[0] ?? hit;
  });
  return hit;
};

test("the keyboard moves through headings and rows, opens a group and a terminal", async () => {
  env.terminals = [terminalOf("b", "t8")];
  await read([TALK, thread("b"), done("c")]);
  const copy = await panel();
  await press(copy, "down");
  expect(marked(copy)).toBe("group-active");
  await press(copy, "enter");
  expect(lines(copy)).toEqual(["group-active", "group-resolved"]);
  await press(copy, "left"); // closed already
  expect(lines(copy)).toEqual(["group-active", "group-resolved"]);
  await press(copy, "right", "right");
  expect(lines(copy)).toEqual(["group-active", "b", "group-resolved"]);
  env.calls.length = 0;
  await press(copy, "down", "enter");
  expect(runs()).toEqual([]);
  await press(copy, "down", "right", "down");
  expect(marked(copy)).toBe("related-c");
  await press(copy, "up", "left");
  expect(lines(copy)).toEqual(["group-active", "b", "group-resolved"]);
});

/** Opens the thread b with the keyboard; returns what Esc in its overlay does. */
async function openedByKey(copy: any) {
  inFront.returnKeyboard(); // takes note of an overlay that an earlier test closed
  copy.inner.handle.focus();
  await press(copy, "down", "down", "enter");
  const overlay = "overlay-1";
  const Bakers = await load("bakers/main.js");
  asCopy(overlay, () => mount(Bakers, { view: "thread.bar", thread: "b", overlay }));
  copy.inner.handle.focused = false;
  inFront.returnKeyboard();
  return async () => {
    retire(overlay);
    inFront.returnKeyboard();
    await flush(3);
  };
}

test("after the overlay of a thread closed the keyboard is in the list again, on the same row", async () => {
  env.terminals = [terminalOf("b", "t8")];
  await read([TALK, thread("b"), done("c")]);
  const copy = await panel();
  const close = await openedByKey(copy);
  expect(copy.inner.handle.focused).toBe(false);
  await close();
  expect(copy.inner.handle.focused).toBe(true);
  await press(copy, "down");
  expect(marked(copy)).toBe("group-resolved");
});

test.each([
  ["another tab shows", { "bakers.sideTab": { project: "runs" } }],
  ["the side is hidden", { "bakers.sideHidden": true }],
])("the list does not take the keyboard back once %s", async (_what, shared) => {
  env.terminals = [terminalOf("b", "t8")];
  await read([TALK, thread("b")]);
  const copy = await panel();
  const close = await openedByKey(copy);
  Object.assign(env.shared, shared);
  await close();
  expect(copy.inner.handle.focused).toBe(false);
  expect(env.shared["bakers.keyboard"]).toMatchObject({ by: "tree" });
});

test("'.' opens the menu of the row it is on, and of nothing else", async () => {
  await read([TALK, thread("b"), thread("d", "running", { runner: "c3" })]);
  const copy = await panel();
  await press(copy, ".");
  await press(copy, "down", ".");
  expect(menus()).toEqual([]);
  const order = lines(copy).slice(1);
  for (const id of order) {
    await press(copy, "down", ".");
    expect([id, menus().length]).toEqual([id, order.indexOf("b") <= order.indexOf(id) ? 1 : 0]);
  }
  expect(menus()).toEqual([["thread.resolve", "b"]]);
});

test("'.' opens the menu below its row, wherever the mouse pressed last", async () => {
  await read([TALK, thread("b")]);
  const copy = await panel();
  const at = () =>
    env.calls.flatMap((c) => (c.fn === "openOverlay" ? [(c.args[0] as any).at ?? null] : []));
  await press(copy, "down", "down", ".");
  expect(at()).toEqual([null]); // not laid out yet: Herdr chooses
  find(copy.render(), "related-rows").calls.on_window_mouse_move[0](
    { bounds: { x: 1000, y: 150, width: 300, height: 600 } },
    cx(),
  );
  const tall = { "group-active": 32, "related-b": 64 };
  for (const [id, height] of Object.entries(tall))
    find(copy.render(), id).calls.on_size_change[0]({ width: 300, height }, cx());
  await press(copy, ".");
  const gap = find(copy.render(), "related-rows").calls.gap[0];
  expect(at()[1]).toEqual({ x: 1300 - 220, y: 150 + 32 + gap + 64 });
});

test("once the cursor's row is gone no key acts on another thread", async () => {
  openGroups();
  await read([TALK, done("c", "cancelled", LATER), done("d")]);
  const copy = await panel();
  await press(copy, "down", "down");
  expect(marked(copy)).toBe("related-c");
  store.drop({ threads: ["c"] });
  env.calls.length = 0;
  await press(copy, ".", "enter");
  expect(env.calls.filter((c) => c.fn === "openOverlay")).toEqual([]);
  await press(copy, "down");
  expect(marked(copy)).toBe("group-resolved");
});

test("a press puts the keyboard on the line, and the project's keys work there too", async () => {
  await read([TALK, thread("b"), done("c")]);
  const copy = await panel();
  const c = cx();
  find(copy.render(), "related-b").calls["on_mouse_down:left"][1]({}, c);
  expect(marked(copy)).toBe("related-b");
  expect(c.stopped).toBe(false); // the page below takes the keyboard
  page(copy).calls["on_mouse_down:left"][1]({}, cx());
  expect(copy.inner.handle.focused).toBe(true);
  const tab = () => (env.shared["bakers.leftTab"] as any)?.project;
  const before = tab();
  expect(await press(copy, "d", "x")).toEqual([true, false]);
  expect(tab()).not.toBe(before); // D goes to the project's next tab
});

test("no text of the app says End or ended", async () => {
  const files = [
    ...new Bun.Glob("**/*.js").scanSync(`${import.meta.dir}/../../mods/bakers/thread`),
  ];
  expect(files.length).toBeGreaterThan(15);
  const said: string[] = [];
  for (const f of files) {
    const source = await Bun.file(`${import.meta.dir}/../../mods/bakers/thread/${f}`).text();
    const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "");
    for (const [text] of code.matchAll(/"[^"\n]*"|`[^`]*`/g))
      if (/\b(end|ends|ended)\b/i.test(text) && text !== '"ended"') said.push(`${f}: ${text}`);
  }
  expect(said).toEqual([]);
});

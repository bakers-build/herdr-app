// The menu "..." of a thread: what its owner can do with it now, and why not the rest.
import { beforeEach, expect, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import { read, thread } from "../fixtures/threads";
import { env, reset } from "../harness";

const { perform }: any = await import("../../mods/bakers/core/actions.js");
const { asked }: any = await import("../../mods/bakers/core/stale.js");
const { threadMenu }: any = await import("../../mods/bakers/thread/presenter/menu.js");
const store: any = await import("../../mods/bakers/thread/store.js");

beforeEach(() => {
  reset();
  resetMod();
});

const ended = (o: any = {}, run: any = {}) =>
  thread("a", "ended", {
    runs: [{ id: "r1", n: 1, state: "cancelled", closed: true, ...run }],
    ...o,
  });
const GONE = "Its runner was deleted";
const OPEN = "Its runner has not closed the last run yet";
const FIRST = "Resolve it first";
const mine = { runner: null, owner: "u-me" };

const TABLE: [string, any, [string, string | null][]][] = [
  [
    "new",
    thread("a", "new"),
    [
      ["Resolve...", null],
      ["Delete...", null],
    ],
  ],
  [
    "waiting",
    thread("a", "waiting"),
    [
      ["Resolve...", null],
      ["Delete...", FIRST],
    ],
  ],
  [
    "running",
    thread("a"),
    [
      ["Resolve...", null],
      ["Delete...", FIRST],
    ],
  ],
  [
    "resolved",
    ended(),
    [
      ["Reopen", null],
      ["Delete...", null],
    ],
  ],
  [
    "failed",
    ended({}, { state: "failed" }),
    [
      ["Reopen", null],
      ["Delete...", null],
    ],
  ],
  [
    "never ran",
    ended({ runs: [] }),
    [
      ["Reopen", "It never ran"],
      ["Delete...", null],
    ],
  ],
  [
    "its run is open",
    ended({}, { closed: false }),
    [
      ["Reopen", OPEN],
      ["Delete...", OPEN],
    ],
  ],
  [
    "closed is not told",
    ended({}, { closed: undefined }),
    [
      ["Reopen", null],
      ["Delete...", null],
    ],
  ],
  [
    "no runner",
    ended(mine),
    [
      ["Reopen", GONE],
      ["Delete...", null],
    ],
  ],
  [
    "no runner, open run",
    ended(mine, { closed: false }),
    [
      ["Reopen", GONE],
      ["Delete...", null],
    ],
  ],
];
for (const [name, t, items] of TABLE)
  test(`${name}: each item, with the reason it is off`, async () => {
    await read([t]);
    const menu = threadMenu(store.threadOf("a"));
    expect(menu.map((i: any) => [i.label, i.reason ?? null])).toEqual(items);
    expect(menu.filter((i: any) => i.danger).map((i: any) => i.label)).toEqual(["Delete..."]);
  });

test("while it is being reopened both items are off", async () => {
  await read([ended()], { bakers_thread_resume: { state: "waiting" } });
  await perform(["thread.reopen", "a"]);
  const why = "It is being reopened";
  expect(threadMenu(store.threadOf("a")).map((i: any) => i.reason)).toEqual([why, why]);
});

const menus = () =>
  env.calls.filter((c) => c.fn === "openOverlay").map((c) => (c.args[0] as any).props);

test("thread.menu opens it; each item performs its own action", async () => {
  await read([ended()]);
  await perform(["thread.menu", "a"]);
  expect(menus()).toHaveLength(1);
  expect(menus()[0].view).toBe("menu");
  expect(menus()[0].items.map((i: any) => i.action)).toEqual([
    ["thread.reopen", "a"],
    ["thread.delete", "a"],
  ]);
  expect(asked("threads", "p1")).toBe(false);
});

test("with an open run the threads are asked for, so that the next look is right", async () => {
  await read([ended({}, { closed: false })]);
  await perform(["thread.menu", "a"]);
  expect(asked("threads", "p1")).toBe(true);
});

test("no menu for someone else's thread, nor for one that is gone", async () => {
  await read([thread("a", "running", { runner: "c3" })]);
  await perform(["thread.menu", "a"]);
  await perform(["thread.menu", "gone"]);
  expect(menus()).toEqual([]);
});

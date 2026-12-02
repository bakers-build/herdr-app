// resources/state, resources/repository and resources/presenter/groups do what mods/bakery/resources.js does:
// the same helper asks, the same shared writes and overlays, and the same answers. The window's own cases move
// with it (resources.panel, Task 15); until then this file defines its route.
import { afterEach, expect, test } from "bun:test";
import { cx, env, flush } from "../harness";
import { effects } from "../bakery/normalise";
import { base, cleanup } from "../bakery/scenes";

const legacy: any = await import("../../mods/bakery/resources.js");
const groups: any = await import("../../mods/bakers/resources/presenter/groups.js");
const state: any = await import("../../mods/bakers/resources/state.js");
const helper: any = await import("../../mods/bakers/core/helper.js");
const { define } = await import("../../mods/bakers/core/registry.js");
const now = { ...groups, ...state };

afterEach(cleanup);

const answer = (...lines: unknown[]) => ({
  code: 0,
  stdout: [{ type: "header", protocol: 1 }, ...lines, { type: "end", ok: true }]
    .map((l) => JSON.stringify(l))
    .join("\n"),
  stderr: "",
});

const CASES: [string, (m: any) => unknown][] = [
  [
    "pollResources reads the shown agent's list; badgeFor, dataFor, placeNow and emptyText follow it",
    async (m) => {
      const c = cx();
      const out: unknown[] = [m.dataFor("t7"), m.badgeFor("t7")];
      await m.pollResources(c, true);
      out.push(m.dataFor("t7"), m.badgeFor("t7"), m.emptyText("t7", null, m.dataFor("t7")));
      env.shared[m.seenKey("t7")] = 0;
      out.push(m.badgeFor("hc:t7"));
      m.removeItem(m.dataFor("t7").items[0], "t7");
      out.push(m.badgeFor("t7"));
      env.shared["bakery.window.width"] = 1000;
      env.shared["bakery.window.height"] = 700;
      env.shared["bakery.sidebar"] = true;
      env.shared["bakery.sidebar.width"] = 240;
      env.shared["bakery.input.height"] = 150;
      out.push(m.placeNow(), m.placeNow(["github"]));
      await m.pollResources(c);
      await m.pollResources(c, true);
      await m.pollResources(c, true, true);
      out.push(
        c.notified,
        env.log.exec.map((e: any) => e[1]),
      );
      return out;
    },
  ],
  [
    "toggleResources opens the window where placeNow puts it, and closes it; one from before a restart is closed",
    (m) => {
      env.shared["bakery.window.width"] = 1000;
      env.shared["bakery.window.height"] = 700;
      const out: unknown[] = [m.panelOpen(), m.openFrame()];
      m.toggleResources();
      out.push(m.panelOpen(), m.openFrame());
      m.toggleResources();
      out.push(m.panelOpen(), m.openFrame());
      env.shared["bakery.res.open"] = "o9";
      env.shared["bakery.res.run"] = "before";
      m.toggleResources();
      out.push(m.panelOpen());
      return out;
    },
  ],
  [
    "openItem opens a link, copies a command, opens a file the helper looked at, and says why not",
    async (m) => {
      const scene = env.exec;
      env.exec = async (cmd: string, args: string[]) =>
        args[0] === "open-check"
          ? answer(
              args[2] === "/w/app/README.md"
                ? { type: "openable", ok: true, path: "/real/README.md" }
                : { type: "openable", ok: false, why: "Not a doc." },
            )
          : scene(cmd, args);
      const seen: unknown[] = [];
      const c = {
        open_url: (u: string) => seen.push(["url", u]),
        write_to_clipboard: (t: string) => seen.push(["copy", t]),
      };
      const run = (cmd: string, args: string[]) => seen.push(["run", cmd, args]);
      const items = [
        null,
        { kind: "pr", target: "https://github.com/pascal/herdr-app/pull/32" },
        { kind: "link", target: "file:///etc" },
        { kind: "cmd", target: "bun test" },
        { kind: "cmd" },
        { kind: "doc", target: "/w/app/README.md", exists: true },
        { kind: "doc", target: "/w/app/notes.md", exists: true },
        { kind: "doc", target: "notes.md", exists: true },
        { kind: "doc", target: "/w/app/a.txt", exists: true },
        { kind: "doc", target: "/w/app/gone.md", exists: false },
      ];
      for (const item of items) seen.push(await m.openItem(item, "t7", c, run));
      seen.push(await m.openItem(items[5], "box/t1", c, run));
      seen.push(m.openPlan(items[5], "t7", "linux"));
      return [seen, env.log.exec.map((e: any) => e[1])];
    },
  ],
  [
    "removeItem, jumpTo and toggleGroup",
    (m) => {
      m.removeItem({ id: "r1", last_ts: 5 }, "t7");
      m.removeItem({ id: "r1", last_ts: 9 }, "t7");
      m.removeItem({ id: "r2" }, "t7");
      m.jumpTo({ row: "a1" }, "t7");
      m.toggleGroup("github");
      m.toggleGroup("links");
      m.toggleGroup("github");
      return [env.shared["bakery.res.removed.t7"], env.shared["bakery.res.collapsed"]];
    },
  ],
];

for (const [name, run] of CASES)
  test(`${name} as resources.js`, async () => {
    const side = async (m: any) => {
      base();
      helper.forgetCommands();
      state.forgetResources();
      state.forgetCache();
      define("route", "resources.panel", {
        view: class {},
        open: { kind: "window", frame: "none" },
      });
      const from = env.calls.length;
      const out = await run(m);
      await flush();
      return { out, effects: effects(env.calls.slice(from)) };
    };
    const old = await side(legacy);
    cleanup();
    const got = await side(now);
    expect(got).toEqual(old);
    expect(got).toMatchSnapshot();
  });

const item = (id: string, kind: string, target: string, last_ts: number, extra = {}) => ({
  type: "res",
  id,
  kind,
  target,
  last_ts,
  ...extra,
});
const end = (extra: Record<string, unknown>) => ({ type: "end", ok: true, ...extra });
const ITEMS = [
  item("a", "doc", "/p/Plan.MD", 30),
  item("b", "doc", "/p/page.html", 10),
  item("c", "pr", "https://x/pull/1", 20),
  item("d", "cmd", "bun test", 40),
  item("e", "link", "https://x", 5),
  item("f", "doc", "/p/a.txt", 50),
  item("g", "local", "/p", 1),
  item("h", "weird", "?", 2),
];
const PREV = { terminal: "t1", cursor: "c1", items: ITEMS.slice(0, 2), at: 1 };

test("the pure parts give the answers resources.js gives", () => {
  const ask = (m: any) => [
    [null, PREV].flatMap((prev) =>
      ["t1", "box/t1", "t2"].flatMap((t) =>
        [
          null,
          { error: { code: "remote_helper_outdated" } },
          { error: { code: "remote_helper_missing" } },
          { error: { code: "usage" } },
          { error: { code: "read" } },
          { error: { code: "core" } },
          { lines: [] },
          { lines: [], end: end({ cursor: null }) },
          { lines: ITEMS, end: end({ cursor: "c2" }) },
          { lines: ITEMS.slice(2, 4), end: end({ cursor: "c3", full: false }) },
          { lines: [], end: end({ cursor: "c1", full: false }) },
          { lines: [], end: end({ cursor: "c9", full: false }) },
          { lines: ITEMS, end: end({ cursor: "c4", more: true, read: 10, size: 40 }) },
          { lines: ITEMS, end: end({ cursor: "c5", more: true, read: 10, size: 0 }) },
        ].map((a) => m.applyAnswer(prev, t, a, 7)),
      ),
    ),
    m.applyAnswer({ ...PREV, loading: { read: 1, size: 9 } }, "t1", { error: { code: "read" } }, 7),
    m.applyAnswer({ ...PREV, error: "old" }, "t1", { error: { code: "remote_helper_outdated" } }),
    ITEMS.map((i) => [m.groupOf(i), m.extOf(i.target)]),
    [m.extOf(".bashrc"), m.extOf("/a.b/c"), m.extOf(null), m.extOf("C:\\x\\y.PNG")],
    m.sameItems(ITEMS, [...ITEMS]),
    m.sameItems(ITEMS, ITEMS.slice(1)),
    m.sameItems([{ a: { b: 1 } }], [{ a: { b: 2 } }]),
    m.sameItems([{ a: 1 }], [{ a: 1, b: 2 }]),
    m.newest(ITEMS),
    m.visible(ITEMS, ["a", { id: "c", last_ts: 25 }, { id: "f", last_ts: 60 }, null]),
    m.badgeCount(ITEMS, 15, ["d"]),
    m.badgeCount(ITEMS, null, []),
    m.layoutGroups(ITEMS, ["github"], ["markdown"], 1),
    m.layoutGroups(ITEMS, "bad"),
    [0, 30e3, 60e3, 4 * 60e3, 3 * 3600e3, 2 * 86400e3].map((ms) => m.ago(ms ? 1e9 - ms : 0, 1e9)),
    [null, "t1", "box/t1"].flatMap((a) =>
      [null, "old", "missing", "nolog", "unreadable"].map((e) => m.emptyText(a, e)),
    ),
    m.emptyText("t1", null, { loading: { read: 3, size: 4 } }),
    m.emptyText("t1", null, null),
    m.loadingText({ read: 400, size: 400 }),
    [
      [1200, 800],
      [0, 0],
      [700, 600],
      [1400, 900, 0, 0, 1100, 150],
      [1000, 700, 0, 0, 900],
      [2000, 900, 0, 0, 2000, 200],
    ].map((a) => m.placement(...a)),
    [0, 500, 800, 1600].map((w) => m.readingLayout(w)),
    [
      [null, {}],
      [{ drawer: false, at: { x: 1, y: 2 }, width: 3, height: 100 }, null],
    ]
      .concat(
        [
          { drawer: true },
          { at: { x: 9, y: 2 } },
          { width: 4 },
          { height: 105 },
          { height: 120 },
          { height: 80 },
        ].map((d) => [
          { drawer: false, at: { x: 1, y: 2 }, width: 3, height: 100 },
          { drawer: false, at: { x: 1, y: 2 }, width: 3, height: 100, ...d },
        ]),
      )
      .flatMap(([p, n]) => [m.needsRefit(p, n), m.needsRefit(p, n, true)]),
    m.GROUPS,
    [m.ACT_ICONS, m.OPENS, m.ROW_LIMIT, m.term("hc:t7"), m.seenKey("t"), m.removedKey("t")],
  ];
  const got = ask(now);
  expect(got).toEqual(ask(legacy));
  expect(got).toMatchSnapshot();
  // The rows' icons (the window draws them, Task 15).
  expect(ITEMS.map(now.iconOf)).toEqual([
    "doc",
    "globe",
    "branch",
    "terminal",
    "link",
    "doc",
    "terminal",
    "link",
  ]);
});

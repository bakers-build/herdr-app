// Who gets the keyboard, one test per rule of the table in docs/architecture.md, each named by its rule.
import { beforeEach, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { inFront as f } from "../fixtures/front";
import { asCopy, env, load, mount, reset, retire, runs } from "../harness";

const { decide, openedSince } = f;
const { openRoute, openTerminal }: any = await import("../../mods/bakers/core/router.js");
const { define, _resetForTests: emptyRegistry }: any = await import(
  "../../mods/bakers/core/registry.js"
);
const areas: any = await import("../../mods/bakers/core/areas.js");
const side: any = await import("../../mods/bakers/core/side.js");
const { tickets }: any = await import("../../mods/bakers/ticket/view/commands.js");
const { claimLater }: any = await import("../../mods/bakers/ui/keyboard.js");

/** The layout: a ticket in front, and beside it the panel with the terminals t1 and t2, t1 shown. */
const layout = (center = "detail-ticket", sidebar: object = {}) => ({
  id: "root",
  children: [
    { id: "sidebar", size: { px: 280 }, ...sidebar },
    { id: "center", type: "stack", active: center, children: [{ id: "main" }] },
    {
      id: "panel",
      children: [
        {
          id: "panel-body",
          type: "stack",
          active: "run",
          children: [
            { id: "side" },
            {
              id: "run",
              children: [
                {
                  id: "stack",
                  type: "stack",
                  active: "k1",
                  children: [
                    { id: "head" },
                    { id: "k1", type: "block", content: { terminal: "t1" } },
                    { id: "k2", type: "block", content: { terminal: "t2" } },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
});
/** What the area of t1 and t2 wants to show. */
let active = "k1";

/** One space with these tabs, each with a pane of its own. */
function tabs(ids: string[], shown: string) {
  env.spaces = [
    {
      id: "s",
      active: true,
      tabs: ids.map((id, i) => ({ id, name: id, index: i + 1, active: id === shown })),
    },
  ];
  env.panes = ids.map((id) => ({ pane: `p-${id}`, tab: id, terminal: `t-${id}` }));
}

/** The overlays with a terminal the test opened. */
const larges: string[] = [];

beforeEach(() => {
  for (const id of larges.splice(0)) retire(id);
  f.returnKeyboard(); // sees that they closed, or the next test would have them open
  reset();
  emptyRegistry();
  f._resetForTests();
  areas._resetForTests();
  side._resetForTests();
  active = "k1";
  define("front.object", "ticket", { id: () => "A-1", label: () => "A-1" });
  define("side.tab", "run", {
    of: "ticket",
    label: () => "Run",
    route: "x.run",
    child: () => "run",
  });
  define("side.tab", "more", { of: "ticket", label: () => "More", route: "x.more" });
  define("layout.area", "x", {
    label: "X",
    stack: "stack",
    parent: "run",
    fixed: ["head"],
    want: () => ({
      kids: [
        { id: "k1", terminal: "t1" },
        { id: "k2", terminal: "t2" },
      ],
      active,
      visible: true,
    }),
  });
  env.layout = layout();
  tabs(["a"], "a");
});

const focuses = () => runs().filter(([c]) => c === "pane.focus");
const given = () => f.keyboardAsked()?.by ?? null;
const forget = () => {
  env.shared["bakers.keyboard"] = null;
  env.calls.length = 0;
};
/** Opens an overlay of the mod; returns what a key that closes it does. */
async function overlay(copy: string) {
  const Bakers = await load("bakers/main.js");
  asCopy(copy, () => mount(Bakers, { view: "none", overlay: `${copy}-1` }));
  return () => retire(copy);
}

/** One reading of Herdr: an object in front, no overlay open, nothing happened. */
const look = (more: object = {}) => ({
  open: false,
  closed: null,
  detail: true,
  block: null,
  awaited: false,
  shown: false,
  tab: "a",
  tabs: ["a"],
  panes: ["p"],
  ...more,
});
const state = (more: object = {}) => ({
  next: "object",
  due: false,
  over: null,
  large: null,
  ...more,
});
/** The tree's own overlay, opened over tab a with its one pane. */
const over = { id: "f", tab: "a", panes: ["p"] };

/** An overlay with a terminal, opened while the terminal t1 beside the ticket had the keyboard. */
const T1 = { terminal: "t1" };
const large = { id: "l", to: T1, tab: "a", panes: ["p"] };
/** The same, opened while a view of the mod had it. */
const fromView = { ...large, to: "runs" };

const cases: [string, object, object, string | object | null][] = [
  ["K1 an overlay is open", { due: true }, { open: true }, null],
  ["K2 the tree's own overlay closed by a key", { over }, { closed: "f", detail: false }, "tree"],
  [
    "K2 not when another tab was opened or chosen since",
    { over },
    { closed: "f", detail: false, tab: "b", tabs: ["a", "b"] },
    null,
  ],
  [
    "K2 not when a pane was opened since",
    { over },
    { closed: "f", detail: false, panes: ["p", "q"] },
    null,
  ],
  [
    "K2 also when the tab of then is only gone",
    { over },
    { closed: "f", detail: false, tab: "b", tabs: ["b"], panes: ["r"] },
    "tree",
  ],
  ["K2 not for another overlay", { over }, { closed: "x", detail: false }, null],
  ["K3 a terminal is awaited", { due: true, over }, { closed: "f", awaited: true }, null],
  ["K3 the terminals are in front", { due: true }, { detail: false }, null],
  ["K4 due", { due: true }, {}, "object"],
  ["K4 due, also shown for its terminal", { due: true, next: "nobody" }, { block: "t1" }, "object"],
  ["K5 closed by a key", {}, { closed: "x" }, "object"],
  ["K5 not when shown for its terminal", { next: "nobody" }, { closed: "x" }, null],
  ["K5 not when a terminal beside it has it", {}, { closed: "x", block: "t1" }, null],
  ["K6 nothing happened", {}, {}, null],
  ["K18 a view of the mod had it", { large: fromView }, { closed: "l", shown: true }, "runs"],
  [
    "K18 that view, also with Herdr's terminals in front",
    { large: fromView },
    { closed: "l", detail: false, shown: true },
    "runs",
  ],
  ["K18 that view no longer shows", { large: fromView }, { closed: "l" }, "object"],
  ["K18 the terminal that had it", { large }, { closed: "l", shown: true }, T1],
  ["K18 also when something is due", { large, due: true }, { closed: "l", shown: true }, T1],
  ["K18 that terminal is no longer on screen", { large }, { closed: "l" }, "object"],
  ["K18 nothing known had it", { large: { ...large, to: null } }, { closed: "l" }, "object"],
  ["K18 not for another overlay", { large }, { closed: "x", shown: true }, "object"],
  ["K18 not once a terminal is awaited", { large }, { closed: "l", awaited: true }, null],
  [
    "K18 nobody when a tab was opened meanwhile",
    { large: fromView },
    { closed: "l", tab: "b", tabs: ["a", "b"] },
    null,
  ],
];
for (const [name, s, l, give] of cases)
  test(name, () => expect(decide(state(s), look(l)).give).toEqual(give));

test("K1 the state waits as it is while an overlay is open", () => {
  const s = state({ due: true, next: "nobody", over });
  expect(decide(s, look({ open: true })).state).toEqual(s);
});

test("K3 nothing stays due once a terminal was awaited or the terminals were in front", () => {
  for (const not of [{ awaited: true }, { detail: false }]) {
    const after = decide(state({ due: true }), look({ closed: "x", ...not })).state;
    expect(decide(after, look()).give).toBe(null);
  }
});

test("K4 and every other look without an overlay: nothing stays due", () => {
  for (const before of ["object", "nobody"])
    expect(decide(state({ due: true, next: before }), look()).state).toEqual(state());
});

test("K2 what stood when the overlay opened is kept until it closed", () => {
  expect(decide(state({ over }), look()).state.over).toEqual(over); // its copy does not run yet
  expect(decide(state({ over }), look({ closed: "before" })).state.over).toEqual(over);
  expect(decide(state({ over }), look({ closed: "f" })).state.over).toBe(null);
});

test("K16 panes that Herdr tells only after a start count as opened by nobody", () => {
  expect(openedSince({ id: null, tab: "a", panes: [] }, look())).toBe(false);
  expect(openedSince({ id: null, tab: null, panes: [] }, look())).toBe(false);
  expect(openedSince(over, look())).toBe(false);
});

test("K7 an object that is shown gets the keyboard at once, the detail without a tree", () => {
  f.showDetail("ticket");
  expect(given()).toBe("tree");
  env.layout = layout("detail-ticket", { hidden: true });
  f.showDetail("ticket");
  expect(f.keyboardAsked()).toMatchObject({ by: "detail" });
});

test("K7 an object shown under an overlay gets it at once, and again once that closed", async () => {
  const close = await overlay("k7");
  f.showDetail("ticket");
  expect(given()).toBe("tree");
  forget();
  close();
  f.returnKeyboard();
  expect(given()).toBe("tree");
});

test("K8 an object shown for its terminal gets nothing, also not after the overlay it came from", async () => {
  f.showDetail("ticket");
  const close = await overlay("k8");
  f.showDetail("ticket", { keyboard: false });
  expect(given()).toBe(null);
  close();
  f.returnKeyboard();
  expect(given()).toBe(null);
});

test("K9 Herdr's terminals that are shown: the active tab's pane gets it, and nothing stays due", async () => {
  const close = await overlay("k9");
  f.giveBackKeyboard(); // due, once the overlay closed
  f.showTerminals();
  expect(focuses()).toEqual([["pane.focus", { pane: "p-a" }]]);
  close();
  f.returnKeyboard();
  expect(given()).toBe(null);
});

test("K10 the tree gets it when it is asked for, whatever is in front", () => {
  env.layout = layout("main");
  f.showTree();
  expect(given()).toBe("tree");
});

test("K11 a terminal asked for gets it once it is on screen, and not after 5 s", () => {
  const now = Date.now();
  f.awaitTerminal("t1", now);
  f.terminalsOnScreen(new Set(["t2"]), now + 100);
  expect(focuses()).toEqual([]);
  f.terminalsOnScreen(new Set(["t1", "t2"]), now + 5000);
  expect(focuses()).toEqual([["pane.focus", { terminal: "t1" }]]);
  forget();
  f.awaitTerminal("t1", now);
  f.terminalsOnScreen(new Set(), now + 5001);
  f.terminalsOnScreen(new Set(["t1"]), now + 5002);
  expect(focuses()).toEqual([]);
});

test("K11 a terminal that shows at once keeps it from what an overlay left before the next tick", async () => {
  const close = await overlay("k11");
  f.giveBackKeyboard(); // due, once the overlay closed
  close();
  areas.focusTerminal("t1");
  expect(focuses()).toEqual([["pane.focus", { terminal: "t1" }]]);
  f.returnKeyboard(); // Herdr does not tell the terminal's focus yet
  expect(given()).toBe(null);
});

test("K11 a terminal that shows between an overlay's close and the next tick keeps it", async () => {
  f.awaitTerminal("t1", Date.now());
  const close = await overlay("k11a"); // a menu, while the terminal is still to come
  close();
  f.terminalsOnScreen(new Set(["t1"]), Date.now());
  expect(focuses()).toEqual([["pane.focus", { terminal: "t1" }]]);
  f.returnKeyboard(); // Herdr does not tell the terminal's focus yet
  expect(given()).toBe(null);
});

test("K11 what was due under an overlay is not once the terminal asked for there shows", async () => {
  const close = await overlay("k11b");
  f.giveBackKeyboard();
  f.awaitTerminal("t1", Date.now());
  close();
  f.terminalsOnScreen(new Set(["t1"]), Date.now());
  env.focused = { pane: null, terminal: "t1" };
  f.returnKeyboard();
  expect(given()).toBe(null);
});

test("K11 a terminal asked for ends what an object shown for its terminal left to nobody", async () => {
  const first = await overlay("k11c");
  f.showDetail("ticket", { keyboard: false });
  first();
  f.awaitTerminal("t1", Date.now());
  f.dropAwaited(["t1"]);
  const second = await overlay("k11d");
  second();
  f.returnKeyboard();
  expect(given()).toBe("tree");
});

test("K12 the terminal that covers the one that has it gets it; without one the object does", () => {
  env.focused = { pane: null, terminal: "t1" };
  active = "k2";
  areas.syncAreas();
  expect(env.shared["bakers.focus"]).toBe(null); // on screen in that same call
  expect(focuses()).toEqual([["pane.focus", { terminal: "t2" }]]);
  areas._resetForTests();
  forget();
  active = "head";
  areas.syncAreas();
  expect(focuses()).toEqual([]);
  expect(given()).toBe("tree");
});

test("K13 the awaited terminal that Herdr refused leaves it to the object; others change nothing", () => {
  f.awaitTerminal("t1", Date.now());
  expect(f.dropAwaited(["t7"])).toBe(false);
  expect(env.shared["bakers.focus"]).toMatchObject({ terminal: "t1" });
  expect(f.dropAwaited(["t7", "t1"])).toBe(true);
  expect(env.shared["bakers.focus"]).toBe(null);
  f.giveBackKeyboard();
  expect(given()).toBe("tree");
});

test("K13 the mod that starts with an object in front takes it from the hidden terminal", () => {
  f.followTerminals();
  expect(given()).toBe("tree");
});

test("K14 the terminal of the sidebar that has it is hidden: the object gets it", () => {
  for (const hide of [() => side.showSide("ticket", "more"), () => side.toggleSide()]) {
    side._resetForTests();
    env.shared = {};
    side.syncSide();
    env.focused = { pane: null, terminal: "t1" };
    hide();
    expect(given()).toBe("tree");
  }
});

/** The active tab goes, and Herdr gives the keyboard to its neighbour's pane. */
function tabGoes() {
  tabs(["a", "b"], "b");
  f.followTerminals();
  forget();
  tabs(["a"], "a");
  env.focused = { pane: "p-a", terminal: "t-a" };
  f.followTerminals();
}

test("K15 the active tab is gone behind an object: the terminal beside it that had it, else the object", () => {
  tabGoes();
  expect(given()).toBe("tree");
  f._resetForTests();
  env.focused = { pane: null, terminal: "t1" };
  tabGoes();
  expect(focuses()).toEqual([["pane.focus", { terminal: "t1" }]]);
  expect(given()).toBe(null);
});

test("K15 with the terminals in front the neighbour keeps it", () => {
  env.layout = layout("main");
  tabGoes();
  expect(focuses()).toEqual([]);
  expect(given()).toBe(null);
});

test("K16 an overlay takes it again after 600 ms, unless a tab or a pane was opened since", () => {
  let taken = 0;
  const claim = (between: () => void) => {
    let late = () => {};
    const after = (_ms: number, fn: () => void) => {
      late = fn;
    };
    tabs(["a"], "a");
    claimLater({ timer: { after } }, () => {
      taken += 1;
    });
    between();
    late();
    return taken;
  };
  expect(claim(() => {})).toBe(1);
  expect(claim(() => tabs(["a", "b"], "b"))).toBe(1);
  expect(claim(() => env.panes.push({ pane: "p-new", tab: "a", terminal: "t-new" }))).toBe(1);
  expect(claim(() => tabs([], ""))).toBe(2); // the tab of then is only gone
});

test("K17 a terminal opened in an overlay of its own gets it from Herdr, which would refuse the mod's wish", () => {
  define("route", "x.bar", { view: class {} });
  openTerminal("x.bar", {}, "t9");
  expect(focuses()).toEqual([]);
  expect(env.shared["bakers.focus"] ?? null).toBe(null);
});

/** A view of the mod that has the keyboard, and what changes that. */
function view(by: string) {
  const it = { focused: true, shows: true, closed: false };
  const has = () => {
    if (it.closed) throw new TypeError("this focus handle has been released");
    return it.focused;
  };
  f.holdsKeyboard(by, { has, shown: () => it.shows });
  return it;
}

/** Opens cmd-K and closes it for what is chosen in it. */
async function palette(meanwhile = () => {}) {
  define("route", "x.palette", { view: class {}, open: { kind: "window" } });
  const id = openRoute("x.palette");
  const Bakers = await load("bakers/main.js");
  asCopy(id, () => mount(Bakers, { view: "x.palette", overlay: id }));
  meanwhile();
  retire(id);
}

/** Opens a terminal in an overlay of its own; returns what a key that closes it does. */
async function largeTerminal() {
  define("route", "x.bar", { view: class {} });
  const id = openTerminal("x.bar", {}, "t9");
  larges.push(id);
  const Bakers = await load("bakers/main.js");
  asCopy(id, () => mount(Bakers, { view: "x.bar", overlay: id }));
  env.focused = { pane: null, terminal: "t9" };
  return () => {
    retire(id);
    env.focused = null;
  };
}

test("K18 Esc gives the keyboard back to the terminal beside the ticket, once", async () => {
  env.focused = { pane: null, terminal: "t1" };
  const close = await largeTerminal();
  f.returnKeyboard();
  forget();
  close();
  f.returnKeyboard();
  expect(focuses()).toEqual([["pane.focus", { terminal: "t1" }]]);
  expect(given()).toBe(null);
  forget();
  f.returnKeyboard();
  expect(focuses()).toEqual([]);
});

test("K18 the same when it was chosen in cmd-K, which had the keyboard in between", async () => {
  env.focused = { pane: null, terminal: "t1" };
  await palette(() => {
    env.focused = null;
  });
  const close = await largeTerminal();
  forget();
  close();
  f.returnKeyboard();
  expect(focuses()).toEqual([["pane.focus", { terminal: "t1" }]]);
});

test("K18 a terminal that is covered by then gives way to the object", async () => {
  env.focused = { pane: null, terminal: "t2" }; // k2 is not the child that shows
  const close = await largeTerminal();
  forget();
  close();
  f.returnKeyboard();
  expect(focuses()).toEqual([]);
  expect(given()).toBe("tree");
});

test("K18 it goes back to the view of the mod that had it, not to the tree", async () => {
  const text = view("detail");
  view("other").focused = false;
  const close = await largeTerminal();
  text.focused = false;
  forget();
  close();
  f.returnKeyboard();
  expect(given()).toBe("detail");
  expect(focuses()).toEqual([]);
});

test("K18 the same when it was chosen in cmd-K", async () => {
  const text = view("detail");
  await palette(() => {
    text.focused = false;
  });
  const close = await largeTerminal();
  forget();
  close();
  f.returnKeyboard();
  expect(given()).toBe("detail");
});

test("K18 a view that is gone by then gives way to the object", async () => {
  const list = view("threads");
  const close = await largeTerminal();
  forget();
  list.shows = false;
  close();
  f.returnKeyboard();
  expect(given()).toBe("tree");
});

test("K18 a view whose copy closed has nothing, and keeps no overlay from opening", async () => {
  view("old").closed = true;
  view("detail");
  const close = await largeTerminal();
  forget();
  close();
  f.returnKeyboard();
  expect(given()).toBe("detail");
});

test("K18 an object shown meanwhile has it instead", async () => {
  view("runs");
  const close = await largeTerminal();
  f.showDetail("ticket");
  forget();
  close();
  f.returnKeyboard();
  expect(given()).toBe("tree");
});

const closes = () => env.calls.filter((c) => c.fn === "closeOverlay").map((c) => c.args[0]);

test("K19 another overlay closes the one with a terminal; after it the view from before both has it", async () => {
  const text = view("detail");
  const close = await largeTerminal();
  const id = `overlay-${env.overlays}`;
  text.focused = false;
  forget();
  await palette(() => {
    expect(closes()).toEqual([id]);
    close();
    f.returnKeyboard();
    expect(given()).toBe(null); // cmd-K has it
  });
  f.returnKeyboard();
  expect(given()).toBe("detail");
  forget();
  const later = await overlay("later-form");
  later();
  f.returnKeyboard();
  expect(given()).toBe("tree"); // that view is remembered once
});

test("K19 a second overlay with a terminal takes the place of the first", async () => {
  view("detail").focused = true;
  const first = await largeTerminal();
  const id = `overlay-${env.overlays}`;
  forget();
  const second = await largeTerminal();
  expect(closes()).toEqual([id]);
  first();
  f.returnKeyboard();
  expect(given()).toBe(null);
  second();
  f.returnKeyboard();
  expect(given()).toBe("detail");
});

test("K19 an overlay below the one with a terminal stays", async () => {
  await overlay("form-below");
  await largeTerminal();
  forget();
  await palette();
  expect(closes()).toHaveLength(1);
  retire("form-below");
});

test("K2 the tree's filter opened over an overlay with a terminal leaves the keyboard to the tree", async () => {
  view("detail");
  const close = await largeTerminal();
  define("route", "x.filter", { view: class {}, open: { kind: "popup" } });
  const id = openRoute("x.filter");
  f.treeOverlay(id);
  const Bakers = await load("bakers/main.js");
  asCopy(id, () => mount(Bakers, { view: "x.filter", overlay: id }));
  close();
  forget();
  retire(id);
  f.returnKeyboard();
  expect(given()).toBe("tree");
});

test("K7 and K9 what comes to the front closes an overlay with a terminal, no other one", async () => {
  for (const show of [() => f.showDetail("ticket"), () => f.showTerminals()]) {
    await largeTerminal();
    const id = `overlay-${env.overlays}`;
    const close = await overlay(`form-${id}`);
    forget();
    show();
    expect(closes()).toEqual([id]);
    close();
    retire(id);
  }
});

test("K11 a terminal asked for closes an overlay with a terminal", async () => {
  await largeTerminal();
  forget();
  areas.focusTerminal("t2");
  expect(closes()).toEqual([`overlay-${env.overlays}`]);
});

test("K9 a tab shown by Herdr closes an overlay with a terminal, also with the terminals in front", async () => {
  env.layout = layout("main");
  tabs(["a", "b"], "a");
  f.followTerminals();
  f.followTerminals();
  await largeTerminal();
  const id = `overlay-${env.overlays}`;
  forget();
  f.followTerminals();
  expect(closes()).toEqual([]);
  tabs(["a", "b"], "b");
  f.followTerminals();
  expect(closes()).toEqual([id]);
  expect(focuses()).toEqual([["pane.focus", { pane: "p-b" }]]);
  env.calls.length = 0;
  tabs(["a", "b"], "a"); // without one Herdr does it all
  f.followTerminals();
  expect(runs()).toEqual([]);
});

test("K10 the tree asked for by its key closes an overlay with a terminal", async () => {
  await largeTerminal();
  forget();
  tickets.run();
  expect(closes()).toEqual([`overlay-${env.overlays}`]);
  expect(given()).toBe("tree");
});

test("K10 the tree asked for over an overlay with a terminal keeps it once that closed", async () => {
  for (const front of ["detail-ticket", "main"]) {
    env.layout = layout(front);
    view("tree").focused = false;
    const list = view("runs");
    const close = await largeTerminal();
    list.focused = false;
    tickets.run();
    forget();
    close();
    f.returnKeyboard();
    expect(given()).toBe("tree");
  }
});

test("K9 a tab chosen with the terminals in front has it, not what had it before the overlay", async () => {
  env.layout = layout("main");
  view("runs");
  const close = await largeTerminal();
  forget();
  await palette(() => {
    close();
    f.bringTerminals();
    expect(focuses()).toEqual([["pane.focus", { pane: "p-a" }]]);
    expect(runs()).toHaveLength(1); // they are in front already
  });
  f.returnKeyboard();
  expect(given()).toBe(null);
});

test("K14 the terminal of an overlay is none of the side's, though it is the same", async () => {
  define("route", "x.bar", { view: class {} });
  side.syncSide();
  const id = openTerminal("x.bar", {}, "t1");
  const Bakers = await load("bakers/main.js");
  asCopy(id, () => mount(Bakers, { view: "x.bar", overlay: id }));
  env.focused = { pane: null, terminal: "t1" };
  forget();
  side.toggleSide();
  expect(given()).toBe(null);
  retire(id);
  side.toggleSide();
  side.toggleSide();
  expect(given()).toBe("tree");
});

test("K11 a terminal asked for over an overlay with a terminal keeps it once that closed", async () => {
  view("detail");
  const close = await largeTerminal();
  areas.focusTerminal("t1");
  f.terminalsOnScreen(new Set(["t1"]), Date.now()); // it shows, and has the keyboard
  close();
  forget();
  env.focused = { pane: null, terminal: "t1" };
  f.returnKeyboard();
  expect(given()).toBe(null);
});

test("every rule of the table in docs/architecture.md has a test named after it", () => {
  const read = (path: string) => readFileSync(join(import.meta.dir, path), "utf8");
  const rules = [...read("../../docs/architecture.md").matchAll(/^\| (K\d+) \|/gm)].map(
    (m) => m[1],
  );
  expect(rules).toEqual(Array.from({ length: 19 }, (_, i) => `K${i + 1}`));
  const tests = [...read("keyboard.test.ts").matchAll(/(?:test\(|\[)\s*"(K\d+) /g)].map(
    (m) => m[1],
  );
  expect(rules.filter((r) => !tests.includes(r))).toEqual([]);
});

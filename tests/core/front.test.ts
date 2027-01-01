import { afterEach, beforeEach, expect, test } from "bun:test";
import { asCopy, env, flush, load, mount, reset, retire, runs, walk } from "../harness";
import { inFront } from "../fixtures/front";

const { setLayout, treeNarrow }: any = await import("../../mods/bakers/core/herdr.js");
const f: any = { ...inFront, treeNarrow };

const { define }: any = await import("../../mods/bakers/core/registry.js");

const NOW = 1_000_000;
const realNow = Date.now;
let clock = NOW;

/** The nodes front.js reads, as layout() tells them. */
function tree({ center = "main", panel = { weight: 2 } as any, sidebar = {} as any } = {}) {
  return {
    id: "root",
    children: [
      { id: "sidebar", size: { px: 280 }, children: [], ...sidebar },
      {
        id: "work",
        children: [
          {
            id: "center",
            type: "stack",
            active: center,
            children: [{ id: "main" }, { id: "detail-project" }, { id: "detail-ticket" }],
          },
          { id: "panel", size: panel, children: [] },
        ],
      },
    ],
  };
}

/** One space whose tabs are `ids`, the first of `active` shown; each tab has one shell. */
function tabs(ids: string[], active: string, space = "s1") {
  env.spaces = [
    {
      id: space,
      active: true,
      tabs: ids.map((id, i) => ({ id, name: id, index: i + 1, active: id === active })),
    },
  ];
  env.panes = ids.map((id) => ({ pane: `p-${id}`, tab: id, terminal: `t-${id}` }));
}

afterEach(() => {
  Date.now = realNow;
});

const selected = () => runs().filter(([c]) => c === "layout.select");
const resized = () => runs().filter(([c]) => c === "layout.resize");

beforeEach(() => {
  reset();
  f._resetForTests();
  define("front.object", "ticket", { width: { weight: 2 } });
  define("front.object", "project", { width: { weight: 1 } });
  clock = NOW;
  Date.now = () => clock;
  env.layout = tree();
});

test("showDetail selects the child and asks the tree for the keyboard", () => {
  f.showDetail("ticket");
  expect(runs()).toEqual([["layout.select", { stack: "center", child: "detail-ticket" }]]);
  expect(f.keyboardAsked()).toEqual({ by: "tree", at: NOW });
});

test("with the sidebar hidden, or 44 px wide, the detail's own block shall take the keyboard", () => {
  env.layout = tree({ sidebar: { hidden: true } });
  f.showDetail("ticket");
  expect(f.keyboardAsked()).toEqual({ by: "detail", form: false, at: NOW });
  env.layout = tree({ sidebar: { size: { px: 44 } } });
  f.showDetail("project");
  expect(f.keyboardAsked()).toEqual({ by: "detail", form: false, at: NOW });
});

test("without keyboard it asks for none, and drops an older wish", () => {
  f.showDetail("ticket");
  f.showDetail("ticket", { keyboard: false });
  expect(f.keyboardAsked()).toBe(null);
});

test("the wish counts while layout() lags, for 2 s; then center.active does", () => {
  f.showDetail("ticket");
  expect(f.front()).toBe("ticket");
  clock = NOW + 1999;
  expect(f.front()).toBe("ticket");
  clock = NOW + 2001;
  expect(f.front()).toBe("terminals");
  env.layout = tree({ center: "detail-project" });
  expect(f.front()).toBe("project");
});

test("the wish counts for as long as a tree is being written", async () => {
  let answer: (r: any) => void = () => {};
  env.herdrApp = () => new Promise((ok) => (answer = ok));
  const written = setLayout(env.layout);
  f.showDetail("ticket");
  clock = NOW + 3000;
  expect(f.front()).toBe("ticket");
  answer({ code: 0, stdout: "{}", stderr: "" });
  await written;
  expect(f.front()).toBe("terminals");
});

test("a layout without center counts as terminals and nothing is run", () => {
  env.layout = { id: "root", children: [{ id: "panel", size: { px: 300 } }] };
  tabs(["a"], "a");
  f.showDetail("ticket");
  f.syncWidth(NOW);
  f.showTerminals();
  expect(f.front()).toBe("terminals");
  expect(f.keyboardAsked()).toBe(null);
  expect(runs()).toEqual([]);
});

test("showTerminals selects main and focuses the active tab's pane", () => {
  tabs(["a", "b"], "b");
  env.layout = tree({ center: "detail-ticket" });
  f.showTerminals();
  expect(runs()).toEqual([
    ["layout.select", { stack: "center", child: "main" }],
    ["pane.focus", { pane: "p-b" }],
  ]);
  expect(f.front()).toBe("terminals");
  expect(f.keyboardAsked()).toBe(null);
});

test("showTerminals keeps the pane that has the focus in a split tab", () => {
  tabs(["a"], "a");
  env.panes = [
    { pane: "left", tab: "a", terminal: "t1" },
    { pane: "right", tab: "a", terminal: "t2", focused: true },
  ];
  f.showTerminals();
  expect(runs().at(-1)).toEqual(["pane.focus", { pane: "right" }]);
});

test("a tab the mod did not see before the first look does not bring the terminals", () => {
  env.layout = tree({ center: "detail-ticket" });
  tabs(["a"], "a");
  f.followTerminals(NOW);
  f.followTerminals(NOW + 250);
  expect(runs()).toEqual([]);
});

test("a new active tab, or another space, brings the terminals to the front", () => {
  env.layout = tree({ center: "detail-ticket" });
  tabs(["a"], "a");
  f.followTerminals(NOW);
  tabs(["a", "b"], "b");
  f.followTerminals(NOW + 250);
  expect(selected()).toEqual([["layout.select", { stack: "center", child: "main" }]]);
  expect(runs().at(-1)).toEqual(["pane.focus", { pane: "p-b" }]);
  f.showDetail("ticket");
  env.calls.length = 0;
  tabs(["c"], "c", "s2");
  // the old space is still there
  env.spaces.push({ id: "s1", active: false, tabs: [{ id: "b", active: true }] });
  f.followTerminals(NOW + 500);
  expect(selected()).toEqual([["layout.select", { stack: "center", child: "main" }]]);
});

test("the active tab vanished: the detail stays and asks for the keyboard again", () => {
  tabs(["a", "b"], "b");
  f.showDetail("ticket");
  f.followTerminals(NOW);
  env.calls.length = 0;
  tabs(["a"], "a");
  env.focused = { pane: "p-a", terminal: "t-a" }; // Herdr gave it to the next tab's shell
  clock = NOW + 300;
  f.followTerminals(clock);
  expect(runs()).toEqual([]);
  expect(f.keyboardAsked()).toEqual({ by: "tree", at: NOW + 300 });
});

test("the active tab vanished while a terminal beside the detail is typed into: it keeps the keyboard", () => {
  tabs(["a", "b", "c"], "c");
  f.showDetail("ticket");
  env.focused = { pane: null, terminal: "t9" };
  f.followTerminals(NOW);
  const asked = f.keyboardAsked();
  env.calls.length = 0;
  tabs(["a", "b"], "b");
  clock = NOW + 300;
  f.followTerminals(clock);
  expect(runs()).toEqual([]);
  tabs(["a"], "a");
  env.focused = { pane: "p-a", terminal: "t-a" }; // Herdr took it away: back to where it was
  f.followTerminals(NOW + 550);
  expect(runs()).toEqual([["pane.focus", { terminal: "t9" }]]);
  expect(f.keyboardAsked()).toEqual(asked);
});

test("a press below the agents, on the sidebar's foot, brings nothing", () => {
  tabs(["a"], "a");
  env.layout = tree({
    center: "detail-ticket",
    sidebar: {
      children: [
        { id: "spaces", size: { weight: 2 } },
        { id: "agents", size: { weight: 1 } },
      ],
    },
  });
  f.followTerminals(NOW);
  env.focused = { space: "s1", tab: "a", pane: "p-a" };
  press(100, 800); // the tree ends at 540, the agents at 790
  f.followTerminals(NOW + 250);
  expect(runs()).toEqual([]);
  press(100, 780);
  f.followTerminals(NOW + 500);
  expect(selected()).toEqual([["layout.select", { stack: "center", child: "main" }]]);
});

test("a change of the mod's own tab or space command does not count, for 1 s", () => {
  env.layout = tree({ center: "detail-ticket" });
  tabs(["a", "b"], "b");
  f.followTerminals(NOW);
  f.ownRun("tab.close", { id: "b" });
  expect(runs()).toEqual([["tab.close", { id: "b" }]]);
  tabs(["a", "b"], "a");
  clock = NOW + 900;
  f.followTerminals(clock);
  expect(selected()).toEqual([]);
  tabs(["a", "b"], "b");
  clock = NOW + 1100;
  f.followTerminals(clock);
  expect(selected().length).toBe(1);
});

test("after a start with an open object in front the hidden terminal loses the keyboard", () => {
  env.spaces = [];
  env.layout = tree({ center: "detail-ticket" });
  env.shared["bakers.keyboard"] = { by: "tree", at: NOW - 60_000 }; // from before
  f.followTerminals(NOW);
  tabs(["a"], "a");
  clock = NOW + 250;
  f.followTerminals(clock);
  expect(f.keyboardAsked()).toEqual({ by: "tree", at: NOW + 250 });
  f._resetForTests();
  env.shared["bakers.keyboard"] = null;
  env.layout = tree();
  f.followTerminals(clock);
  expect(f.keyboardAsked()).toBe(null); // the terminals in front keep it
});

test("after a start the open object stays in front while Herdr's spaces arrive", () => {
  env.spaces = [];
  env.layout = tree({ center: "detail-ticket" });
  f.followTerminals(NOW);
  tabs(["a", "b"], "b");
  clock = NOW + 250;
  f.followTerminals(clock);
  expect(runs()).toEqual([]);
  tabs(["a", "b"], "a"); // the user's own change does count
  clock = NOW + 500;
  f.followTerminals(clock);
  expect(selected()).toEqual([["layout.select", { stack: "center", child: "main" }]]);
});

test("after a start a space that comes before its tab does not bring the terminals", () => {
  env.spaces = [];
  env.layout = tree({ center: "detail-ticket" });
  f.followTerminals(NOW);
  env.spaces = [{ id: "s1", active: true, tabs: [] }];
  f.followTerminals(NOW + 250);
  tabs(["a"], "a");
  f.followTerminals(NOW + 500);
  expect(runs()).toEqual([]);
  expect(f.keyboardAsked()).toMatchObject({ by: "tree" }); // the hidden terminal loses it
});

test("after a start a space the mod never saw brings the terminals, a known one never does", () => {
  const start = (space: string, ms: number) => {
    f._resetForTests();
    env.calls.length = 0;
    env.spaces = [];
    env.layout = tree({ center: "detail-ticket" });
    env.shared["bakers.front"] = null;
    clock = NOW;
    f.followTerminals(clock);
    tabs(["a"], "a", space);
    clock = NOW + ms;
    f.followTerminals(clock);
    return selected().length;
  };
  expect(start("s1", 250)).toBe(0); // an older version noted none: Herdr's own
  expect(start("s1", 60_000)).toBe(0); // a slow machine's
  expect(start("s2", 250)).toBe(1); // made since
  expect(start("s2", 250)).toBe(0); // known by now
  expect(start("s1", 250)).toBe(0); // also while it was away
});

test("the mod loaded anew over an open object leaves it in front, also in a space not seen before", () => {
  env.shared["bakers.spaces"] = ["s1"];
  env.layout = tree({ center: "detail-ticket" });
  tabs(["a"], "a", "s2");
  f.followTerminals(NOW);
  expect(selected()).toEqual([]);
});

test("a tab the mod closed itself leaves no keyboard with the hidden one beside it", () => {
  env.layout = tree({ center: "detail-ticket" });
  tabs(["a", "b"], "b");
  f.followTerminals(NOW);
  env.shared["bakers.keyboard"] = null;
  f.ownRun("tab.close", { id: "b" });
  tabs(["a"], "a");
  env.focused = { space: "s1", tab: "a", pane: "p-a" };
  clock = NOW + 250;
  f.followTerminals(clock);
  expect(selected()).toEqual([]);
  expect(f.keyboardAsked()).toEqual({ by: "tree", at: clock });
});

/** Opens an overlay of the mod over an open ticket, with nothing owed. */
async function covered() {
  tabs(["a"], "a");
  env.layout = tree({ center: "detail-ticket" });
  const past = await openList("ticket.actions");
  f.returnKeyboard();
  expect(f.keyboardAsked()).toBe(null); // the overlay has it
  return past;
}

test("an overlay that closed over a detail gives the tree the keyboard, once", async () => {
  await covered();
  retire("list");
  f.returnKeyboard();
  expect(f.keyboardAsked()).toMatchObject({ by: "tree" });
  env.shared["bakers.keyboard"] = null;
  f.returnKeyboard();
  expect(f.keyboardAsked()).toBe(null);
});

test("an overlay over a detail that is typed into gives the keyboard back there", async () => {
  define("front.object", "ticket", { width: { weight: 2 }, typing: () => true });
  await covered();
  retire("list");
  f.returnKeyboard();
  expect(f.keyboardAsked()).toMatchObject({ by: "detail" });
});

test("after a run was opened from an overlay a later overlay gives the tree the keyboard", async () => {
  tabs(["a"], "a");
  env.layout = tree({ center: "detail-ticket" });
  await openList("ticket.actions");
  f.showDetail("ticket", { keyboard: false }); // the run's terminal gets it
  retire("list");
  f.returnKeyboard();
  expect(f.keyboardAsked()).toBe(null);
  await openList("ticket.actions", "next");
  retire("next");
  f.returnKeyboard();
  expect(f.keyboardAsked()).toMatchObject({ by: "tree" });
});

test("the tree's own overlay gives it the keyboard back, also over the terminals or a form", async () => {
  const close = async (
    center: string,
    copy: string,
    how: (past: () => void) => void = () => {},
  ) => {
    tabs(["a"], "a");
    env.layout = tree({ center });
    env.shared["bakers.keyboard"] = null;
    f.returnKeyboard();
    f.treeOverlay(`${copy}-1`);
    const past = await openList("ticket.filter", copy);
    f.returnKeyboard();
    how(past);
    retire(copy);
    f.returnKeyboard();
    return f.keyboardAsked()?.by ?? null;
  };
  expect(await close("main", "x")).toBe("tree");
  expect(await close("main", "y", (past) => past())).toBe(null); // the press put it elsewhere
  define("front.object", "ticket", { width: { weight: 2 }, typing: () => true });
  expect(await close("detail-ticket", "z")).toBe("tree");
});

test("without the tree the wish says whether the edit form had the keyboard", async () => {
  env.layout = tree({ center: "detail-ticket", sidebar: { hidden: true } });
  f.giveBackKeyboard();
  expect(f.keyboardAsked()).toMatchObject({ by: "detail", form: false });
  define("front.object", "ticket", { width: { weight: 2 }, typing: () => true });
  f.giveBackKeyboard();
  expect(f.keyboardAsked()).toMatchObject({ by: "detail", form: true });
  f.showDetail("ticket"); // opened anew: its form was not typed into since
  expect(f.keyboardAsked()).toMatchObject({ by: "detail", form: false });
});

for (const from of ["detail-ticket", "main"])
  test(`a terminal opened over the tree's own overlay keeps the keyboard, from ${from}`, async () => {
    tabs(["a"], "a");
    env.layout = tree({ center: from });
    f.followTerminals(clock);
    env.shared["bakers.keyboard"] = null;
    f.treeOverlay("over-1");
    await openList("ticket.filter", "over");
    f.returnKeyboard();
    tabs(["a", "b"], "b"); // Herdr's key for a new tab
    f.followTerminals(clock);
    retire("over");
    f.returnKeyboard();
    expect(f.front()).toBe("terminals");
    expect(f.keyboardAsked()).toBe(null);
  });

test("a run opened over the tree's own overlay keeps the keyboard for its terminal", async () => {
  tabs(["a"], "a");
  env.layout = tree({ center: "detail-ticket" });
  f.treeOverlay("over-1");
  await openList("ticket.filter", "over");
  f.returnKeyboard();
  f.showDetail("ticket", { keyboard: false });
  retire("over");
  f.returnKeyboard();
  expect(f.keyboardAsked()).toBe(null);
});

test("a tab or pane opened under the tree's own overlay keeps the keyboard, also before the next look", async () => {
  const opens = [
    () => tabs(["a", "b"], "b"),
    () => env.panes.push({ pane: "p-split", tab: "a", terminal: "t-split" }), // the same tab, split
  ];
  for (const [i, open] of opens.entries()) {
    tabs(["a"], "a");
    env.layout = tree();
    f.followTerminals(clock);
    f.treeOverlay(`over${i}-1`);
    await openList("ticket.filter", `over${i}`);
    f.returnKeyboard();
    open();
    retire(`over${i}`);
    f.returnKeyboard(); // a tick of the areas, which does not look at the tabs
    expect(f.keyboardAsked()).toBe(null);
  }
});

test("a tab whose program exits under the tree's own overlay leaves the tree its keyboard", async () => {
  tabs(["a", "b"], "b");
  env.layout = tree();
  f.followTerminals(clock);
  f.treeOverlay("over-1");
  await openList("ticket.filter", "over");
  f.returnKeyboard();
  tabs(["a"], "a");
  f.followTerminals(clock);
  retire("over");
  f.returnKeyboard();
  expect(f.keyboardAsked()).toMatchObject({ by: "tree" });
});

test("the tree's own overlay gives nothing back while a terminal is to get the keyboard", async () => {
  tabs(["a"], "a");
  env.layout = tree({ center: "detail-ticket" });
  f.returnKeyboard();
  f.treeOverlay("over-1");
  await openList("ticket.filter", "over");
  env.shared["bakers.focus"] = { terminal: "t-run", at: NOW };
  retire("over");
  f.returnKeyboard();
  expect(f.keyboardAsked()).toBe(null);
});

test("an overlay a press outside closed leaves the keyboard where the press put it", async () => {
  const past = await covered();
  past();
  retire("list");
  f.returnKeyboard();
  expect(f.keyboardAsked()).toBe(null);
});

test("a terminal beside the detail that has the keyboard after an overlay keeps it", async () => {
  await covered();
  env.focused = { space: null, tab: null, pane: null, terminal: "t-run" };
  retire("list");
  f.returnKeyboard();
  expect(f.keyboardAsked()).toBe(null);
});

test("an overlay that closed over the terminals asks for nothing, also not later", async () => {
  await covered();
  env.layout = tree();
  retire("list");
  f.returnKeyboard();
  env.layout = tree({ center: "detail-ticket" });
  f.returnKeyboard();
  expect(f.keyboardAsked()).toBe(null);
});

const BOUNDS = { x: 0, y: 40, width: 280, height: 500 };
const press = (x: number, y: number) =>
  f.pressedOutside({ position: { x, y }, bounds: BOUNDS }, NOW);

test("a press below the tree with a focused pane shows the terminals on the next look", () => {
  tabs(["a"], "a");
  env.layout = tree({ center: "detail-ticket" });
  f.followTerminals(NOW);
  env.focused = { space: "s1", tab: "a", pane: "p-a" };
  press(100, 600);
  expect(runs()).toEqual([]);
  f.followTerminals(NOW + 250);
  expect(selected()).toEqual([["layout.select", { stack: "center", child: "main" }]]);
  env.calls.length = 0;
  env.layout = tree({ center: "detail-ticket" });
  clock = NOW + 5000;
  f.followTerminals(clock);
  expect(runs()).toEqual([]); // one press, one look
});

test("the same press without a focused pane, or right of or above the tree, does nothing", () => {
  tabs(["a"], "a");
  env.layout = tree({ center: "detail-ticket" });
  f.followTerminals(NOW);
  env.focused = { space: "s1", tab: "a", pane: null };
  press(100, 600);
  f.followTerminals(NOW + 250);
  env.focused = { space: "s1", tab: "a", pane: "p-a" };
  press(300, 600);
  press(100, 20);
  f.pressedOutside({ position: { x: 100, y: 600 } }, NOW); // not painted yet
  f.followTerminals(NOW + 500);
  expect(runs()).toEqual([]);
});

test("a press while an overlay of the mod is open shows nothing; once it closed, one does", async () => {
  tabs(["a"], "a");
  env.layout = tree({ center: "detail-ticket" });
  env.focused = { space: "s1", tab: "a", pane: "p-a" };
  f.followTerminals(NOW);
  const Bakers = await load("bakers/main.js");
  asCopy("overlay", () => mount(Bakers, { view: "none", overlay: "overlay-1" }));
  press(100, 600);
  retire("overlay"); // the press itself may close it, before the next look
  f.followTerminals(NOW + 250);
  expect(selected()).toEqual([]);
  press(100, 600);
  f.followTerminals(NOW + 500);
  expect(selected()).toEqual([["layout.select", { stack: "center", child: "main" }]]);
});

/** Opens the palette or a menu in a copy of its own and draws it. */
async function openList(view: string, copy = "list") {
  const Bakers = await load("bakers/main.js");
  const list = asCopy(copy, () =>
    mount(Bakers, { view, overlay: `${copy}-1`, items: [{ label: "Refresh", action: ["x"] }] }),
  );
  await flush();
  /** A press outside the list, as it learns of it. */
  return () =>
    asCopy(copy, () => {
      let past: any;
      walk(list.render(), (n: any) => {
        past ??= n.calls.on_mouse_down_out?.[0];
      });
      past({ position: { x: 100, y: 600 } });
    });
}

for (const view of ["ticket.actions", "menu"])
  test(`a press on an agent past ${view} closes that and shows the terminals`, async () => {
    tabs(["a"], "a");
    env.layout = tree({ center: "detail-ticket" });
    env.focused = { space: "s1", tab: "a", pane: "p-a" };
    f.followTerminals(NOW);
    const past = await openList(view);
    env.calls.length = 0;
    press(100, 600);
    past();
    retire("list");
    f.followTerminals(NOW + 250);
    expect(selected()).toEqual([["layout.select", { stack: "center", child: "main" }]]);
  });

test("a press on an agent past a menu counts also when the menu closes a tick later", async () => {
  tabs(["a"], "a");
  env.layout = tree({ center: "detail-ticket" });
  env.focused = { space: "s1", tab: "a", pane: "p-a" };
  const look = (after: number) => {
    clock = NOW + after;
    f.followTerminals(clock);
  };
  look(0);
  const past = await openList("menu");
  press(100, 600);
  past();
  look(250);
  expect(selected()).toEqual([]);
  retire("list");
  look(500);
  expect(selected()).toEqual([["layout.select", { stack: "center", child: "main" }]]);
});

test("a press on a menu's frame does not count once the menu closes later", async () => {
  tabs(["a"], "a");
  env.layout = tree({ center: "detail-ticket" });
  env.focused = { space: "s1", tab: "a", pane: "p-a" };
  f.followTerminals(NOW);
  const past = await openList("menu");
  press(100, 600);
  past();
  clock = NOW + 750;
  f.followTerminals(clock);
  retire("list");
  clock = NOW + 1000;
  f.followTerminals(clock);
  expect(selected()).toEqual([]);
});

test("a press in a menu over the agents, or on the palette's frame, shows nothing", async () => {
  tabs(["a"], "a");
  env.layout = tree({ center: "detail-ticket" });
  env.focused = { space: "s1", tab: "a", pane: "p-a" };
  f.followTerminals(NOW);
  const past = await openList("menu");
  press(100, 600);
  past();
  f.followTerminals(NOW + 250); // still open: the press was on its frame
  expect(selected()).toEqual([]);
  clock = NOW + 1000;
  press(100, 600);
  retire("list"); // its row was chosen
  f.followTerminals(NOW + 1250);
  expect(selected()).toEqual([]);
});

test("a dialog open below a menu keeps the press", async () => {
  tabs(["a"], "a");
  env.layout = tree({ center: "detail-ticket" });
  env.focused = { space: "s1", tab: "a", pane: "p-a" };
  f.followTerminals(NOW);
  const Bakers = await load("bakers/main.js");
  asCopy("dialog", () => mount(Bakers, { view: "dialog", overlay: "dialog-1" }));
  const past = await openList("menu");
  press(100, 600);
  past();
  retire("list");
  f.followTerminals(NOW + 250);
  expect(selected()).toEqual([]);
});

test("each front gets its own width back", () => {
  env.layout = tree({ center: "detail-ticket", panel: { px: 420 } });
  f.syncWidth(NOW); // the first look takes what is there
  expect(resized()).toEqual([]);
  f.showDetail("project");
  f.syncWidth(NOW + 100);
  expect(resized()).toEqual([["layout.resize", { id: "panel", weight: 1 }]]);
  env.layout = tree({ center: "detail-project", panel: { weight: 1 } });
  clock = NOW + 3000;
  f.syncWidth(clock);
  f.showDetail("ticket");
  f.syncWidth(clock + 100);
  expect(resized().at(-1)).toEqual(["layout.resize", { id: "panel", px: 420 }]);
});

test("without a kept width: a ticket half, a project a third, the terminals 368 px", () => {
  env.layout = tree({ center: "main", panel: { px: 368 } });
  f.syncWidth(NOW);
  f.showDetail("ticket");
  f.syncWidth(NOW + 1);
  f.showDetail("project");
  f.syncWidth(NOW + 2);
  f.showTerminals();
  f.syncWidth(NOW + 3);
  expect(resized().map(([, a]) => a)).toEqual([
    { id: "panel", weight: 2 },
    { id: "panel", weight: 1 },
    { id: "panel", px: 368 },
  ]);
});

test("a width layout() still tells from the front before is not stored for the new one", () => {
  env.layout = tree({ center: "detail-ticket", panel: { px: 420 } });
  f.syncWidth(NOW);
  f.showDetail("project");
  f.syncWidth(NOW + 100);
  f.syncWidth(NOW + 1000); // layout() still tells 420
  env.layout = tree({ center: "detail-project", panel: { weight: 1 } });
  clock = NOW + 3000;
  f.syncWidth(clock);
  expect(env.shared["bakers.widths"]).toEqual({ ticket: { px: 420 }, project: { weight: 1 } });
});

test("a dragged width is stored for the front it was dragged on", () => {
  env.layout = tree({ center: "detail-ticket", panel: { weight: 2 } });
  f.syncWidth(NOW);
  env.layout = tree({ center: "detail-ticket", panel: { px: 611 } });
  f.syncWidth(NOW + 5000);
  expect(env.shared["bakers.widths"]).toEqual({ ticket: { px: 611 } });
  expect(resized()).toEqual([]);
});

test("asWanted puts the front and its width into a tree copied before they were shown", () => {
  env.layout = tree({ center: "main", panel: { px: 368 } });
  f.syncWidth(NOW);
  const old = tree({ center: "main", panel: { px: 368 } });
  f.showDetail("ticket");
  f.syncWidth(NOW + 1);
  f.asWanted(old);
  expect(old).toEqual(tree({ center: "detail-ticket", panel: { weight: 2 } }));
  // later the tree tells it itself, a drag included
  clock = NOW + 5000;
  env.layout = tree({ center: "detail-ticket", panel: { px: 500 } });
  const now = tree({ center: "detail-ticket", panel: { px: 500 } });
  f.asWanted(now);
  expect(now).toEqual(tree({ center: "detail-ticket", panel: { px: 500 } }));
});

test("showTree shows a hidden sidebar, widens a narrow one and asks for the keyboard", () => {
  env.layout = tree();
  f.showTree();
  expect(runs()).toEqual([]); // it is there already
  expect(f.keyboardAsked()).toEqual({ by: "tree", at: NOW });
  env.layout = tree({ sidebar: { hidden: true, size: { px: 56 } } });
  f.showTree();
  expect(runs()).toEqual([
    ["layout.show", { id: "sidebar" }],
    ["layout.resize", { id: "sidebar", px: 280 }],
  ]);
});

test("the tree is too narrow below 120 px; without a sidebar there is nothing to widen", () => {
  for (const [px, narrow] of [
    [56, true],
    [119, true],
    [120, false],
    [280, false],
  ] as const) {
    env.layout = tree({ sidebar: { size: { px } } });
    expect([px, f.treeNarrow()]).toEqual([px, narrow]);
  }
  env.layout = { id: "root", children: [] };
  env.calls.length = 0;
  f.showTree();
  expect(runs()).toEqual([]);
});

/** The middle's weight, which Herdr changes too when the divider is dragged. */
const middle = (weight: number) => {
  env.layout.children[1].children[0].size = { weight };
};

test("a dragged divider changes the middle's weight too: every front keeps its share", () => {
  env.layout = tree({ center: "detail-ticket", panel: { weight: 2 } });
  middle(2);
  f.syncWidth(NOW);
  env.layout = tree({ center: "detail-ticket", panel: { weight: 1.65 } });
  middle(2.35);
  f.syncWidth(NOW + 5000);
  // as beside a middle of 2
  expect(env.shared["bakers.widths"]).toEqual({ ticket: { weight: 1.404 } });
  // a project's third is a third also beside a middle of 2.35
  env.layout.children[1].children[0].active = "detail-project";
  f.syncWidth(NOW + 5100);
  expect(resized()).toEqual([["layout.resize", { id: "panel", weight: 1.175 }]]);
  const old = tree({ center: "detail-project", panel: { weight: 9 } });
  (old as any).children[1].children[0].size = { weight: 3 };
  clock = NOW + 5100;
  f.asWanted(old);
  expect((old as any).children[1].children[1].size).toEqual({ weight: 1.5 });
});

// HERDRAPP-75: one header block over the middle and the panel. It may never stay over the terminals.
const withHead = (center = "main", hidden = true) => {
  const t: any = tree({ center });
  t.children.push({ id: "detail-head", ...(hidden ? { hidden } : {}) });
  return t;
};
const headRuns = () =>
  runs()
    .filter(([, a]: any) => a?.id === "detail-head")
    .map(([c]) => c);

test("the header shows with a detail and hides with the terminals, once each", () => {
  env.layout = withHead();
  f.syncHead();
  expect(headRuns()).toEqual([]);
  f.showDetail("ticket");
  for (let i = 0; i < 4; i++) f.syncHead(); // layout() still tells it hidden
  expect(headRuns()).toEqual(["layout.show"]);
  env.layout = withHead("detail-ticket", false);
  clock = NOW + 5000;
  f.syncHead();
  f.showTerminals();
  for (let i = 0; i < 4; i++) f.syncHead();
  expect(headRuns()).toEqual(["layout.show", "layout.hide"]);
});

test("a command that got lost is given again once layout() can be believed", () => {
  env.layout = withHead("detail-ticket");
  f.syncHead();
  clock = NOW + 1999;
  f.syncHead();
  expect(headRuns()).toEqual(["layout.show"]);
  clock = NOW + 2000;
  f.syncHead();
  expect(headRuns()).toEqual(["layout.show", "layout.show"]);
});

test("a layout without the header is left alone", () => {
  env.layout = tree({ center: "detail-ticket" });
  f.syncHead();
  expect(runs()).toEqual([]);
});

test("asWanted puts the header's place into a tree copied before", () => {
  env.layout = withHead();
  const old = withHead();
  f.showDetail("ticket");
  f.asWanted(old);
  expect(old.children[2]).toEqual({ id: "detail-head" });
  f.showTerminals();
  const other = withHead("detail-ticket", false);
  f.asWanted(other);
  expect(other.children[2]).toEqual({ id: "detail-head", hidden: true });
  // later the tree tells it itself
  clock = NOW + 5000;
  const now = withHead("detail-ticket", false);
  f.asWanted(now);
  expect(now.children[2]).toEqual({ id: "detail-head" });
});

test("putBack asks again for the header", () => {
  env.layout = withHead();
  f.showDetail("ticket");
  f.syncHead();
  env.calls.length = 0;
  f.putBack(NOW);
  expect(headRuns()).toEqual(["layout.show"]);
  env.calls.length = 0;
  f.putBack(NOW + 1); // the tree was copied after the header showed
  expect(headRuns()).toEqual([]);
});

test("project, terminals, ticket within a tick while a tree is written: the header ends as the front does", () => {
  env.layout = withHead();
  f.showDetail("project");
  f.syncHead();
  for (const last of ["ticket", null]) {
    f.showTerminals();
    f.showDetail("ticket");
    if (!last) f.showTerminals();
    f.syncHead();
    const shown = headRuns().at(-1) === "layout.show";
    expect(shown).toBe(last !== null);
    expect(shown).toBe(f.isDetail());
  }
});

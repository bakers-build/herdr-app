import { beforeEach, expect, test } from "bun:test";
import { env, reset, runs } from "../harness";

const front: any = await import("../../mods/bakers/core/front.js");
const side: any = await import("../../mods/bakers/core/side.js");
const { define, _resetForTests: emptyRegistry }: any = await import(
  "../../mods/bakers/core/registry.js"
);

let open: string | null;
let live: boolean;

const tree = (active: string, body = "files", hidden = false) => ({
  id: "root",
  children: [
    { id: "center", type: "stack", active, children: [] },
    { id: "panel", hidden, children: [{ id: "panel-body", active: body, children: [] }] },
  ],
});
const inPanel = () => runs().filter(([, a]: any) => a?.stack !== "center");

beforeEach(() => {
  reset();
  emptyRegistry();
  front._resetForTests();
  side._resetForTests();
  open = "A-1";
  live = false;
  define("front.object", "a", { id: () => open, label: (id: string) => `<${id}>` });
  define("front.object", "b", { id: () => "B-1", label: (id: string) => id });
  define("side.tab", "two", { of: "a", order: 1, label: () => "Two", route: "x.two" });
  define("side.tab", "one", {
    of: "a",
    order: 0,
    label: (id: string) => `One ${id}`,
    route: "x.one",
    child: () => (live ? "run" : "side"),
  });
  define("side.tab", "maybe", {
    of: "a",
    order: 2,
    label: () => "Maybe",
    route: "x.maybe",
    shown: (id: string) => id === "A-2",
  });
  define("side.tab", "other", { of: "b", order: 0, label: () => "Other", route: "x.other" });
  env.layout = tree("detail-a");
});

test("the tabs are those of the kind that are shown, in order", () => {
  expect(side.sideTabs("a", "A-1").map((t: any) => t.id)).toEqual(["one", "two"]);
  expect(side.sideTabs("a", "A-2").map((t: any) => t.id)).toEqual(["one", "two", "maybe"]);
  expect(side.sideTabs("b", "B-1").map((t: any) => t.id)).toEqual(["other"]);
});

test("the chosen tab is kept per kind; one that is not shown any more gives way to the first", () => {
  expect(side.chosenTab("a", "A-2").id).toBe("one");
  side.chooseTab("a", "maybe");
  side.chooseTab("b", "other");
  expect(side.chosenTab("a", "A-2").id).toBe("maybe");
  expect(side.chosenTab("a", "A-1").id).toBe("one");
  expect(side.chosenTab("b", "B-1").id).toBe("other");
});

test("the open object is the one in front, else the last one that was, also after a restart", () => {
  expect(side.openObject()).toEqual({ kind: "a", id: "A-1", label: "<A-1>" });
  front.showDetail("b");
  expect(side.openObject()).toEqual({ kind: "b", id: "B-1", label: "B-1" });
  front.showTerminals();
  expect(side.openObject().kind).toBe("b");
});

test("without a last one the first kind that has an object is open; without any none is", () => {
  env.layout = tree("main");
  expect(side.openObject().kind).toBe("a");
  open = null;
  expect(side.openObject().kind).toBe("b");
  define("front.object", "b", { id: () => null, label: (id: string) => id });
  expect(side.openObject()).toBe(null);
});

test("a detail in front shows the panel on its tab's child, once", () => {
  env.layout = tree("detail-a", "files", true);
  side.syncSide();
  side.syncSide();
  expect(inPanel()).toEqual([
    ["layout.select", { stack: "panel-body", child: "side" }],
    ["layout.show", { id: "panel" }],
  ]);
});

test("a tab whose terminal came shows its own child", () => {
  side.syncSide();
  env.calls.length = 0;
  live = true;
  side.syncSide();
  expect(inPanel()[0]).toEqual(["layout.select", { stack: "panel-body", child: "run" }]);
  expect(side.sideShows("run")).toBe(true);
  side.chooseTab("a", "two");
  side.syncSide();
  expect(side.sideShows("run")).toBe(false);
  expect(side.sideShows("side")).toBe(true);
});

test("the terminals in front: the side does nothing and shows nothing", () => {
  env.layout = tree("main");
  side.syncSide();
  expect(runs()).toEqual([]);
  expect(side.sideShows("side")).toBe(false);
});

test("toggleSide hides and shows the side of the detail in front; it stays hidden for the next one", () => {
  side.syncSide();
  env.layout = tree("detail-a", "side");
  env.calls.length = 0;
  side.toggleSide();
  expect(inPanel()).toEqual([["layout.hide", { id: "panel" }]]);
  env.layout = tree("detail-a", "side", true);
  front.showDetail("b");
  env.calls.length = 0;
  side.syncSide();
  expect(inPanel()).toEqual([]);
  expect(side.sideShows("side")).toBe(false);
  side.toggleSide();
  expect(inPanel().at(-1)).toEqual(["layout.show", { id: "panel" }]);
  expect(side.sideShows("side")).toBe(true);
});

test("a panel Herdr's own command hid is shown by toggleSide", () => {
  side.syncSide();
  env.layout = tree("detail-a", "side", true);
  env.calls.length = 0;
  side.toggleSide();
  expect(inPanel().at(-1)).toEqual(["layout.show", { id: "panel" }]);
});

test("toggleSide with the terminals in front shows the open object", () => {
  env.layout = tree("main");
  side.toggleSide();
  expect(runs()).toEqual([["layout.select", { stack: "center", child: "detail-a" }]]);
  open = null;
  define("front.object", "b", { id: () => null, label: (id: string) => id });
  front.showTerminals();
  env.calls.length = 0;
  side.toggleSide();
  expect(runs()).toEqual([]);
});

test("showSide shows a tab, also when the side was hidden", () => {
  side.toggleSide();
  side.showSide("a", "two");
  expect(side.chosenTab("a", "A-1").id).toBe("two");
  expect(side.sideShows("side")).toBe(true);
});

/** The panel on the live run, whose terminal or shell has the keyboard. */
function typing(terminal: string) {
  live = true;
  env.layout = tree("detail-a", "run");
  env.layout.children[1].children[0].children = [
    { id: "side" },
    { id: "run", children: [{ id: "x", content: { terminal: "t7" } }] },
  ];
  side.syncSide();
  env.focused = { pane: null, terminal };
}

test("a terminal that gets hidden beside the detail gives its keyboard away", () => {
  for (const hide of [
    () => side.chooseTab("a", "two"),
    () => side.toggleSide(),
    () => {
      live = false; // the run ended, its shell goes on
    },
  ]) {
    front._resetForTests();
    side._resetForTests();
    env.shared = {};
    typing("t7");
    hide();
    side.syncSide();
    expect(front.keyboardAsked()?.by).toBe("detail");
  }
});

test("a terminal elsewhere keeps its keyboard when the side changes", () => {
  typing("t1"); // the one in the middle
  side.toggleSide();
  expect(front.keyboardAsked()).toBe(null);
});

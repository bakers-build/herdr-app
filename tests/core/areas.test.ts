import { beforeEach, expect, test } from "bun:test";
import { asCopy, counted, env, flush, load, mount, reset, retire, sent } from "../harness";
import { inFront as front } from "../fixtures/front";

const { follow }: any = await import("../../mods/bakers/core/signal.js");
const areas: any = await import("../../mods/bakers/core/areas.js");
const { findNode, hidePanel, showPanel }: any = await import("../../mods/bakers/core/herdr.js");
const { define, _resetForTests: emptyRegistry }: any = await import(
  "../../mods/bakers/core/registry.js"
);

const block = (id: string, content: any = { mod: "x" }) => ({ id, type: "block", content });

const layoutTree = (): any => ({
  id: "root",
  type: "row",
  children: [
    {
      id: "center",
      type: "stack",
      active: "detail-a",
      children: [
        block("main"),
        {
          id: "detail-a",
          type: "column",
          children: [
            block("head"),
            { id: "a-stack", type: "stack", active: "a-fixed", children: [block("a-fixed")] },
          ],
        },
        block("detail-b"),
      ],
    },
    {
      id: "panel",
      type: "column",
      size: { weight: 1 },
      children: [{ id: "panel-body", type: "stack", active: "b-col", children: [block("files")] }],
    },
  ],
});

type Want = { kids: { id: string; terminal: string }[]; active: string; visible: boolean } | null;
let a: Want;
let b: Want;
const want = (id: string, terminal: string, visible = true): Want => ({
  kids: [{ id, terminal }],
  active: id,
  visible,
});
const none = (visible = true): Want => ({ kids: [], active: "a-fixed", visible });

const sets = () =>
  sent()
    .filter(([c]) => c === "layout.set")
    .map(([, x]: any) => x.layout);
const focuses = () => sent().filter(([c]) => c === "pane.focus");
const toasts = () => env.calls.filter((c) => c.fn === "notify").map((c) => c.args[0] as any);
const kids = (tree: any, stack: string) =>
  findNode(tree, stack).children.map((c: any) => [c.id, c.content?.terminal]);

/** Herdr's part: takes the written trees and the commands over into layout(). */
function applied() {
  for (const [c, x] of sent() as [string, any][]) {
    if (c === "layout.set") env.layout = structuredClone(x.layout);
    if (c === "layout.select") findNode(env.layout, x.stack).active = x.child;
    if (c === "layout.show") findNode(env.layout, x.id).hidden = false;
    if (c === "layout.hide") findNode(env.layout, x.id).hidden = true;
  }
  env.calls.length = 0;
}

/** Holds back Herdr's answers; each call lets the oldest arrive. */
function slow() {
  const waiting: (() => void)[] = [];
  env.herdrApp = () =>
    new Promise((r) => waiting.push(() => r({ code: 0, stdout: '{"ok":true}', stderr: "" })));
  return async () => {
    waiting.shift()?.();
    await flush(2);
  };
}
/** Herdr refuses the tree under way when the returned function is called. */
function slowRefusal() {
  let no = () => {};
  env.herdrApp = () =>
    new Promise((r) => {
      no = () => r({ code: 1, stdout: '{"error":"no"}', stderr: "" });
    });
  return async () => {
    no();
    await flush(2);
  };
}
/** Refuses the trees `bad` finds fault with. */
const refuse = (bad: (tree: any) => boolean) => {
  env.herdrApp = async (_c, args) =>
    bad(JSON.parse(args[2]).layout)
      ? { code: 1, stdout: '{"error":"no such place"}', stderr: "" }
      : { code: 0, stdout: '{"ok":true}', stderr: "" };
};

beforeEach(() => {
  reset();
  emptyRegistry();
  areas._resetForTests();
  front._resetForTests();
  a = null;
  b = null;
  env.layout = layoutTree();
  define("layout.area", "a", {
    label: "A",
    stack: "a-stack",
    parent: "detail-a",
    fixed: ["a-fixed"],
    want: () => a,
  });
  define("layout.area", "b", {
    label: "B",
    stack: "b-stack",
    parent: "panel-body",
    column: () => ({ id: "b-col", type: "column", children: [block("b-head")] }),
    want: () => b,
  });
});

test("an area without a wish is left alone", () => {
  areas.syncAreas();
  expect(sent()).toEqual([]);
});

test("a terminal goes into its stack beside the fixed children; a tick later nothing is written", async () => {
  a = want("a-term", "t7");
  areas.syncAreas();
  expect(sent().map(([c]) => c)).toEqual(["layout.set"]);
  const stack = findNode(sets()[0], "a-stack");
  expect(kids(sets()[0], "a-stack")).toEqual([
    ["a-fixed", undefined],
    ["a-term", "t7"],
  ]);
  expect(stack.active).toBe("a-term");
  await flush(2);
  applied();
  areas.syncAreas(Date.now() + 5000);
  expect(sent()).toEqual([]);
});

test("an area with a column of its own gets it as the parent's last child", async () => {
  b = want("b-term", "vps/t7");
  areas.syncAreas();
  const body = findNode(sets()[0], "panel-body");
  expect(body.children.map((c: any) => c.id)).toEqual(["files", "b-col"]);
  expect(body.children[1].children.map((c: any) => c.id)).toEqual(["b-head", "b-stack"]);
  expect(kids(sets()[0], "b-stack")).toEqual([["b-term", "vps/t7"]]);
  await flush(2);
  applied();
  findNode(env.layout, "b-head").size = { px: 40 }; // what the developer changed stays
  b = want("b-term", "t8");
  areas.syncAreas();
  expect(findNode(sets()[0], "b-head").size).toEqual({ px: 40 });
  expect(kids(sets()[0], "b-stack")).toEqual([["b-term", "t8"]]);
});

test("two areas that change at once are written in one layout.set", () => {
  a = want("a-term", "t7");
  b = want("b-term", "t8");
  areas.syncAreas();
  expect(sets()).toHaveLength(1);
  expect(kids(sets()[0], "a-stack").at(-1)).toEqual(["a-term", "t7"]);
  expect(kids(sets()[0], "b-stack")).toEqual([["b-term", "t8"]]);
});

test("an area whose terminals ended loses them and keeps its fixed children", async () => {
  a = want("a-term", "t7");
  areas.syncAreas();
  await flush(2);
  applied();
  a = none();
  areas.syncAreas();
  expect(kids(sets()[0], "a-stack")).toEqual([["a-fixed", undefined]]);
  expect(findNode(sets()[0], "a-stack").active).toBe("a-fixed");
});

test("nothing is written into a place that is not shown", () => {
  a = want("a-term", "t7", false);
  areas.syncAreas();
  expect(sent()).toEqual([]);
});

test("only another active child: layout.select, once while layout() lags", async () => {
  a = want("a-term", "t7");
  areas.syncAreas();
  await flush(2);
  applied();
  a = { ...(a as any), active: "a-fixed" };
  const t0 = Date.now() + 5000;
  areas.syncAreas(t0);
  areas.syncAreas(t0 + 500);
  expect(sent()).toEqual([["layout.select", { stack: "a-stack", child: "a-fixed" }]]);
  areas.syncAreas(t0 + 2500);
  expect(sent()).toHaveLength(2);
});

test("a tree is not written again while layout() lags, for 2 s", async () => {
  a = want("a-term", "t7");
  const t0 = Date.now();
  areas.syncAreas(t0);
  await flush(2);
  areas.syncAreas(t0 + 1000);
  expect(sets()).toHaveLength(1);
  areas.syncAreas(t0 + 3000);
  expect(sets()).toHaveLength(2);
});

test("a wish that changed during a write is written after its answer", async () => {
  const answer = slow();
  b = want("b-term", "t1");
  areas.syncAreas();
  b = want("b-term", "t2");
  areas.syncAreas();
  b = want("b-term", "t3");
  areas.syncAreas(Date.now() + 1000);
  expect(sets()).toHaveLength(1);
  applied();
  await answer();
  expect(sets()).toHaveLength(1);
  expect(kids(sets()[0], "b-stack")).toEqual([["b-term", "t3"]]);
});

test("a write that is never answered blocks the next one for 3.5 s only", () => {
  slow();
  a = want("a-term", "t7");
  const t0 = Date.now();
  areas.syncAreas(t0);
  areas.syncAreas(t0 + 3000);
  expect(sets()).toHaveLength(1);
  areas.syncAreas(t0 + 3600);
  expect(sets()).toHaveLength(2);
});

test("a late answer to a write given up starts nothing while the next one is under way", async () => {
  const answer = slow();
  a = want("a-term", "t1");
  const t0 = Date.now() - 3600;
  areas.syncAreas(t0);
  a = want("a-term", "t2");
  areas.syncAreas(t0 + 3600);
  expect(sets()).toHaveLength(2);
  a = want("a-term", "t3");
  await answer();
  expect(sets()).toHaveLength(2);
  await answer();
  expect(sets()).toHaveLength(3);
});

test("a refused write is told once and tried again only for another wish or a focus", async () => {
  refuse(() => true);
  a = want("a-term", "t7");
  areas.syncAreas();
  await flush(2);
  const t0 = Date.now();
  for (const ms of [1000, 4000, 60000]) areas.syncAreas(t0 + ms);
  await flush(2);
  const told = { title: "A not updated", body: "no such place", level: "error" };
  expect(toasts()).toEqual([told]);
  expect(sets()).toHaveLength(1);
  areas.focusTerminal("t7");
  await flush(2);
  expect(sets()).toHaveLength(2);
  expect(focuses()).toEqual([]);
  a = want("a-term", "t8");
  areas.syncAreas();
  await flush(2);
  expect(sets()).toHaveLength(3);
});

test("a refused area does not stop the other one", async () => {
  refuse((tree) => findNode(tree, "b-stack") !== null);
  a = want("a-term", "t7");
  b = want("b-term", "t8");
  areas.syncAreas();
  await flush(6);
  const took = sets().filter((t: any) => !findNode(t, "b-stack"));
  expect(took).toHaveLength(1);
  expect(kids(took[0], "a-stack").at(-1)).toEqual(["a-term", "t7"]);
  expect(toasts().map((t) => t.title)).toEqual(["B not updated"]);
});

test("an area without a place in the layout says so once", () => {
  env.layout.children[1].children = [];
  b = want("b-term", "t8");
  areas.syncAreas();
  areas.syncAreas(Date.now() + 3000);
  expect(sets()).toEqual([]);
  expect(toasts()).toEqual([
    { title: "B not updated", body: "the layout has no panel-body for it", level: "error" },
  ]);
});

test("focusTerminal focuses once layout() shows the block, and is dropped after 5 s", async () => {
  a = want("a-term", "t7");
  areas.focusTerminal("t7");
  expect(focuses()).toEqual([]);
  await flush(2);
  applied();
  areas.syncAreas();
  expect(focuses()).toEqual([["pane.focus", { terminal: "t7" }]]);
  expect(env.shared["bakers.focus"]).toBe(null);
  env.calls.length = 0;
  a = want("a-term", "t7", false);
  const t0 = Date.now();
  areas.focusTerminal("t7");
  areas.syncAreas(t0 + 4000);
  expect(env.shared["bakers.focus"]).not.toBe(null);
  areas.syncAreas(t0 + 6000);
  expect(env.shared["bakers.focus"]).toBe(null);
  a = want("a-term", "t7");
  areas.syncAreas(t0 + 6500);
  expect(focuses()).toEqual([]);
});

test("a terminal behind another child is focused with the select that shows it", async () => {
  a = { ...(want("a-term", "t7") as any), active: "a-fixed" };
  areas.syncAreas();
  await flush(2);
  applied();
  a = want("a-term", "t7");
  areas.focusTerminal("t7");
  expect(sent()).toEqual([
    ["layout.select", { stack: "a-stack", child: "a-term" }],
    ["pane.focus", { terminal: "t7" }],
  ]);
});

// The written tree is a copy from before the command ran: it must not undo what came meanwhile.

test("the panel and the front changed during a write are put back after its answer", async () => {
  const answer = slow();
  a = want("a-term", "t7");
  areas.syncAreas();
  const [tree] = sets();
  env.calls.length = 0;
  front.showDetail("b");
  showPanel("files");
  hidePanel();
  env.calls.length = 0;
  env.layout = tree; // lands after them
  a = null;
  await answer();
  expect(sent()).toContainEqual(["layout.select", { stack: "center", child: "detail-b" }]);
  expect(sent()).toContainEqual(["layout.hide", { id: "panel" }]);
  expect(sent().filter(([, x]: any) => x.stack === "panel-body")).toEqual([]);
});

test("another panel child shown during a write is shown again after its answer", async () => {
  const answer = slow();
  a = want("a-term", "t7");
  areas.syncAreas();
  showPanel("files");
  env.calls.length = 0;
  await answer();
  expect(sent()).toContainEqual(["layout.select", { stack: "panel-body", child: "files" }]);
});

test("a tree copied while layout() lags holds the front, the panel's child and its hiding as asked", () => {
  front.showDetail("b");
  showPanel("files");
  a = want("a-term", "t7");
  areas.syncAreas();
  expect(findNode(sets()[0], "center").active).toBe("detail-b");
  expect(findNode(sets()[0], "panel-body").active).toBe("files");
  areas._resetForTests();
  hidePanel();
  areas.syncAreas();
  expect(findNode(sets()[1], "panel").hidden).toBe(true);
});

test("another shown terminal takes the keyboard from the one it covers, and only from it", () => {
  a = { kids: [], active: "a-fixed", visible: false };
  b = {
    kids: [
      { id: "b-1", terminal: "t1" },
      { id: "b-2", terminal: "t2" },
    ],
    active: "b-2",
    visible: true,
  };
  const at = (active: string) => {
    env.layout = layoutTree();
    findNode(env.layout, "panel-body").children.push({
      id: "b-col",
      type: "column",
      children: [
        {
          id: "b-stack",
          type: "stack",
          active,
          children: [
            { id: "b-1", type: "block", content: { terminal: "t1" } },
            { id: "b-2", type: "block", content: { terminal: "t2" } },
          ],
        },
      ],
    });
  };
  at("b-1");
  env.focused = { pane: null, terminal: "t5" };
  const now = Date.now();
  areas.syncAreas(now);
  at("b-2");
  areas.syncAreas(now + 100);
  expect(focuses()).toEqual([]);
  areas._resetForTests();
  at("b-1");
  env.focused = { pane: null, terminal: "t1" };
  areas.syncAreas(now + 200);
  at("b-2");
  areas.syncAreas(now + 300);
  expect(focuses()).toEqual([["pane.focus", { terminal: "t2" }]]);
});

test("a refusal drops only the focus asked for its own terminals", async () => {
  const refuseNow = slowRefusal();
  a = want("a-term", "t7");
  areas.focusTerminal("t7");
  a = null;
  env.shared["bakers.focus"] = { terminal: "t9", at: Date.now() }; // asked for meanwhile
  await refuseNow();
  expect(env.shared["bakers.focus"]).toMatchObject({ terminal: "t9" });
  expect(front.keyboardAsked()).toBe(null);
});

test("a refusal while an overlay of the mod is open asks for the keyboard once it closed", async () => {
  const Bakers = await load("bakers/main.js");
  asCopy("form", () => mount(Bakers, { view: "none", overlay: "form-1" }));
  const refuseNow = slowRefusal();
  a = want("a-term", "t7");
  areas.focusTerminal("t7");
  await refuseNow();
  areas.syncAreas();
  expect(env.shared["bakers.focus"]).toBe(null);
  expect(front.keyboardAsked()).toBe(null); // the form has it
  retire("form");
  front.returnKeyboard();
  expect(front.keyboardAsked()).not.toBe(null);
  env.shared["bakers.keyboard"] = null;
  front.returnKeyboard();
  expect(front.keyboardAsked()).toBe(null); // asked for once
});

test("what shows meanwhile keeps the keyboard when the overlay closes", async () => {
  const Bakers = await load("bakers/main.js");
  asCopy("form", () => mount(Bakers, { view: "none", overlay: "form-1" }));
  const refuseNow = slowRefusal();
  a = want("a-term", "t7");
  areas.focusTerminal("t7");
  await refuseNow();
  front.showDetail("a", { keyboard: false }); // its terminal shall get it
  retire("form");
  front.returnKeyboard();
  expect(front.keyboardAsked()).toBe(null);
});

test("a refusal redraws the view that stands in the terminals' place", async () => {
  const { c, redraws } = counted();
  follow(c);
  const refuseNow = slowRefusal();
  a = want("a-term", "t7");
  areas.syncAreas();
  await flush();
  expect(redraws()).toBe(0);
  await refuseNow();
  expect(areas.isRefused("a", a?.kids)).toBe(true);
  expect(redraws()).toBe(1);
});

test("a refused focus leaves the keyboard alone once the terminals are in front", async () => {
  const refuseNow = slowRefusal();
  a = want("a-term", "t7");
  areas.focusTerminal("t7");
  front.showTerminals();
  await refuseNow();
  expect(env.shared["bakers.focus"]).toBe(null);
  expect(front.keyboardAsked()).toBe(null);
});

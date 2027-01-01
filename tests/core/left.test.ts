// The tabs above an open object's own content: which there are, which one shows, and Herdr's stack.
import { beforeEach, expect, test } from "bun:test";
import { inFront as front } from "../fixtures/front";
import { env, reset, runs } from "../harness";

const left: any = await import("../../mods/bakers/core/left.js");
const { define, _resetForTests: emptyRegistry }: any = await import(
  "../../mods/bakers/core/registry.js"
);

let open: string | null;
const tree = (active = "talk") => ({
  id: "root",
  children: [
    {
      id: "center",
      type: "stack",
      active: "detail-a",
      children: [{ id: "a-body", active, children: [] }],
    },
  ],
});

beforeEach(() => {
  reset();
  emptyRegistry();
  front._resetForTests();
  left._resetForTests();
  open = "A-1";
  define("front.object", "a", { id: () => open, label: (id: string) => id });
  define("front.object", "b", { id: () => "B-1", label: (id: string) => id });
  define("left.tab", "info", { of: "a", order: 1, label: () => "Info", child: "info-block" });
  define("left.tab", "talk", { of: "a", order: 0, label: () => "Talk", child: "talk" });
  define("left.tab", "extra", {
    of: "a",
    order: 2,
    label: () => "Extra",
    child: "extra-block",
    shown: (id: string) => id === "A-2",
  });
  define("left.tab", "text", { of: "b", order: 0, label: () => "Text" });
  env.layout = tree();
});
const ids = (kind: string, id: string) => left.leftTabs(kind, id).map((t: any) => t.id);
const now = (id = "A-1") => left.chosenLeft("a", id)?.id;

test("the tabs are those of the kind that are shown, in order", () => {
  expect(ids("a", "A-1")).toEqual(["talk", "info"]);
  expect(ids("a", "A-2")).toEqual(["talk", "info", "extra"]);
  expect(ids("b", "B-1")).toEqual(["text"]);
});

test("a chosen tab an object does not have gives the first, and comes back with one that has it", () => {
  expect(now()).toBe("talk");
  left.chooseLeft("a", "extra");
  expect([now("A-2"), now("A-1"), now("A-2")]).toEqual(["extra", "talk", "extra"]);
  expect(left.chosenLeft("b", "B-1").id).toBe("text");
  expect(left.chosenLeft("nothing", "x")).toBeNull();
});

test("the next tab goes round and round", () => {
  const seen = [1, 2, 3].map(() => {
    left.nextLeft("a", "A-2");
    return now("A-2");
  });
  expect(seen).toEqual(["info", "extra", "talk"]);
});

test("choosing a tab shows its block, once, also while Herdr still tells the one before", () => {
  left.chooseLeft("a", "info");
  const select = ["layout.select", { stack: "a-body", child: "info-block" }];
  expect(runs()).toEqual([select]);
  const at = Date.now();
  left.syncLeft(at);
  expect(runs()).toEqual([select]);
  left.syncLeft(at + 5000); // a layout written meanwhile brought the old one back
  expect(runs()).toEqual([select, select]);
  env.layout = tree("info-block");
  left.syncLeft(at + 5001);
  expect(runs()).toEqual([select, select]);
  expect(left.leftShows("info-block")).toBe(true);
  expect(left.leftShows("talk")).toBe(false);
});

test("nothing is asked of Herdr for a kind without a stack, or with no object open", () => {
  env.layout = tree("info-block");
  open = null;
  left.syncLeft();
  (env.layout as any).children[0].active = "detail-b";
  left.syncLeft();
  (env.layout as any).children[0].active = "main";
  left.syncLeft();
  expect(runs()).toEqual([]);
});

test("a terminal in the block that hides gives its keyboard away", () => {
  const layout: any = tree();
  layout.children[0].children[0].children = [{ id: "talk", content: { terminal: "t1" } }];
  env.layout = layout;
  env.focused = { pane: null, terminal: "t1" } as any;
  left.chooseLeft("a", "info");
  expect(env.shared["bakers.keyboard"]).toBeDefined();
});

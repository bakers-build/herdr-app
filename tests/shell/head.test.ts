// The header over the middle and the panel: what the open object's kind says of it, and its Actions.
import { beforeEach, expect, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import {
  asCopy,
  click,
  env,
  find,
  findText,
  fireTimers,
  load,
  mount,
  reset,
  retire,
  texts,
} from "../harness";

const registry: any = await import("../../mods/bakers/core/registry.js");
const { findNode }: any = await import("../../mods/bakers/core/herdr.js");
const { register }: any = await import("../../mods/bakers/shell/register.js");

const { register: registerUi }: any = await import("../../mods/bakers/ui/register.js");

const LONG = "An empty cart crashes the checkout and nobody knows why it does so";
const ITEMS = [{ label: "Zap", action: ["test.zap"], keys: "Z" }];
let head: any;
let items: any[];
let did: any[];

/** Only the shell and a kind "thing". */
beforeEach(async () => {
  await load("bakers/main.js");
  reset();
  resetMod();
  registry._resetForTests();
  registerUi();
  register();
  did = [];
  items = ITEMS;
  head = {
    parent: { label: "House", action: ["test.did", "parent"] },
    name: "T1",
    dot: { state: "working", title: "It works" },
    title: LONG,
    state: "working",
    stateAction: ["test.did", "state"],
    facts: [
      { label: "Type", value: "bug" },
      { label: "Key", value: "SHOP", mono: true },
    ],
    links: [
      { label: "One", url: "https://one.example" },
      { label: "Two", url: "https://two.example" },
      { label: "Mail", url: "mailto:a@example.com" }, // no web address: not drawn
    ],
  };
  registry.define("action", "test.did", { run: (what: string) => did.push(what) });
  registry.define("front.object", "thing", {
    id: () => "T1",
    label: () => "Thing",
    width: 1,
    head: () => head,
    actions: () => items,
  });
  findNode(env.layout, "center").active = "detail-thing";
});

const draw = async () => mount(await load("bakers/main.js"), { view: "shell.head" });

test("a fact in the mono font has the weight of its board", async () => {
  const root = (await draw()).render();
  expect(findText(root, "SHOP").calls.font_weight).toEqual([500]);
});

test("two rows: where it belongs, name, dot, title and Actions; state, facts and links", async () => {
  const root = (await draw()).render();
  expect(texts(find(root, "head-first"))).toEqual(["House", "/", "T1", LONG, "Actions"]);
  expect(find(root, "run-dot-working").calls.tooltip).toEqual(["It works"]);
  expect(texts(find(root, "head-second"))).toEqual([
    "working",
    "Type",
    "bug",
    "Key",
    "SHOP",
    "One",
    "Two",
  ]);
});

test("a fact that may be long is cut at 320 px, its whole text the tooltip", async () => {
  head.facts = [{ label: "Labels", value: "checkout, ready-to-test", cut: true }];
  const value = find((await draw()).render(), "head-fact-labels");
  expect(texts(value)).toEqual(["checkout, ready-to-test"]);
  expect(value.calls.max_w).toEqual([320]);
  expect(value.calls.truncate).toBeDefined();
  expect(value.calls.tooltip).toEqual(["checkout, ready-to-test"]);
});

test("only the title is cut; its whole text is the tooltip", async () => {
  const title = find((await draw()).render(), "head-title");
  expect(title.calls.truncate).toBeDefined();
  expect(title.calls.tooltip).toEqual([LONG]);
});

test("a click on the parent, the state and a link does what it says", async () => {
  const root = (await draw()).render();
  click(find(root, "head-parent"));
  click(find(root, "head-state"));
  expect(did).toEqual(["parent", "state"]);
  env.calls.length = 0;
  click(find(root, "head-link-1"));
  expect(env.calls).toEqual([{ fn: "exec", args: ["open", ["https://two.example"]] }]);
});

test("what there is not is not drawn", async () => {
  head = { title: "Shop", facts: [], links: [] };
  items = [];
  const root = (await draw()).render();
  expect(texts(root)).toEqual(["Shop"]);
  for (const id of ["head-parent", "head-state", "actions"]) expect(find(root, id)).toBeUndefined();
});

test("a state that cannot be changed yet takes no click", async () => {
  head.stateAction = null;
  expect(find((await draw()).render(), "head-state")?.calls.on_click).toBeUndefined();
});

test("nothing with Herdr's tabs in front", async () => {
  findNode(env.layout, "center").active = "main";
  expect(texts((await draw()).render())).toEqual([]);
});

test("it is drawn again when a run starts or ends, of which Herdr tells nothing", async () => {
  const copy = await draw();
  copy.render();
  let drawn = 0;
  const look = () => {
    for (const timer of env.timers.filter((x: any) => x.every && x.ms === 300))
      timer.fn({ notify: () => drawn++, spawn() {} });
  };
  look();
  drawn = 0;
  look();
  expect(drawn).toBe(0);
  head.dot = { state: "blocked", title: "It waits" };
  look();
  expect(drawn).toBe(1);
  fireTimers(300);
});

test("the command Actions... opens the open object's menu, and none when it has none", async () => {
  const command = registry.get("command", "menu");
  expect(command.label).toBe("Actions...");
  const opened = () => env.calls.filter((c: any) => c.fn === "openOverlay");
  env.calls.length = 0;
  command.run();
  expect((opened()[0] as any).args[0].props.items).toEqual(ITEMS);
  items = [];
  env.calls.length = 0;
  command.run();
  expect(opened()).toEqual([]);
});

test("Actions looks pressed while its menu is open", async () => {
  const back = () => find(copy.render(), "actions").calls.bg;
  const copy = await draw();
  const rest = back();
  registry.get("command", "menu").run();
  expect(back()).toEqual(rest); // no other overlay is open either
  const Bakers = await load("bakers/main.js");
  const overlay = `overlay-${env.overlays}`;
  asCopy("menu", () => mount(Bakers, { view: "menu", overlay, items: ITEMS }));
  expect(back()).not.toEqual(rest);
  let drawn = 0;
  for (const timer of env.timers.filter((x: any) => x.every && x.ms === 300))
    timer.fn({ notify: () => drawn++, spawn() {} });
  expect(drawn).toBe(1);
  retire("menu");
  expect(back()).toEqual(rest);
});

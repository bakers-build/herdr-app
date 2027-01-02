// The list of the filters that are on (route ticket.active-filters): each with its value and its ×, and Clear all.
import { beforeEach, expect, test } from "bun:test";
import { activeSpace, backend, resetMod } from "../../fixtures/shop";
import { click, env, find, flush, key, load, mount, reset, texts } from "../../harness";

const store: any = await import("../../../mods/bakers/ticket/store.js");
const projects: any = await import("../../../mods/bakers/project/state.js");
const { DEFAULT_FILTER }: any = await import("../../../mods/bakers/ticket/filter.js");

const TWO = { label: "checkout", states: ["working", "review"] };

beforeEach(() => {
  reset();
  resetMod();
  activeSpace();
});

/** Its own name: one that an earlier test file left open closes in these too. */
const OWN = "overlay-active-filters";

async function open(filter: any) {
  env.shared["bakers.filter"] = { ...DEFAULT_FILTER, ...filter };
  env.shared["bakers.activeFiltersAt"] = { x: 144, y: 136, zoom: 1 };
  backend({
    jsonapi: {
      projects: [{ id: "p1", name: "shop", key: "SHOP", workspace: { id: "w1", name: "acme" } }],
      tickets: [],
    },
  });
  await store.ready();
  await projects.loadChoices();
  const copy = mount(await load("bakers/main.js"), {
    view: "ticket.active-filters",
    overlay: OWN,
  });
  await flush();
  copy.render();
  env.calls.length = 0;
  return copy;
}
const lines = (copy: any) => copy.inner.items().map((i: any) => [i.label, i.value]);
const closed = () => env.calls.filter((c) => c.fn === "closeOverlay" && c.args[0] === OWN).length;
const filter = () => env.shared["bakers.filter"];

test("each kind that is on with its value, by name, then Clear all", async () => {
  const copy = await open(TWO);
  expect(lines(copy)).toEqual([
    ["Label", "checkout"],
    ["State", "working, in review"],
    ["Clear all", undefined],
  ]);
  expect(texts(find(copy.render(), "pick-state"))).toEqual(["State", "working, in review"]);
  const all = await open({
    states: ["closed"],
    mine: true,
    myRuns: true,
    type: "bug",
    project: "p1",
  });
  expect(lines(all).slice(0, -1)).toEqual([
    ["Mine", "assigned to me"],
    ["My runs", "on my runners"],
    ["Project", "shop"],
    ["State", "recently closed"],
    ["Type", "bug"],
  ]);
});

test("the × lets go of one kind and the list stays; with the last one it closes", async () => {
  const copy = await open(TWO);
  const x = find(copy.render(), "remove-label");
  expect(x.calls.tooltip).toEqual(["Remove filter"]);
  expect(x.calls.accessibility_label).toEqual(["Remove filter Label"]);
  expect(click(x).stopped).toBe(true); // the line below it is not chosen
  await flush();
  expect(filter()).toEqual({ ...DEFAULT_FILTER, states: TWO.states });
  expect(closed()).toBe(0);
  expect(env.calls.some((c) => c.fn === "openOverlay")).toBe(false);
  click(find(copy.render(), "remove-state"));
  await flush();
  expect(filter()).toEqual(DEFAULT_FILTER);
  expect(closed()).toBe(1);
});

test("Delete and Backspace let go of the line the keys are on, and not of all on Clear all", async () => {
  const copy = await open({ ...TWO, type: "bug" });
  key(copy.render(), "up"); // Clear all
  key(copy.render(), "delete");
  expect(filter()).toEqual({ ...DEFAULT_FILTER, ...TWO, type: "bug" });
  key(copy.render(), "up"); // Type
  key(copy.render(), "backspace");
  await flush();
  expect(filter()).toEqual({ ...DEFAULT_FILTER, ...TWO });
  key(copy.render(), "up"); // from Clear all, which took the place, to State
  key(copy.render(), "delete");
  await flush();
  expect(filter()).toEqual({ ...DEFAULT_FILTER, label: "checkout" });
  expect(closed()).toBe(0);
});

test("Clear all lets go of every filter and closes the list", async () => {
  const copy = await open(TWO);
  click(find(copy.render(), "pick-clear"));
  await flush();
  expect(filter()).toEqual(DEFAULT_FILTER);
  expect(closed()).toBe(1);
});

test("a click or Enter on a line goes on to that kind's values, at the same place", async () => {
  for (const choose of [
    (copy: any) => click(find(copy.render(), "pick-state")),
    (copy: any) => {
      key(copy.render(), "down");
      key(copy.render(), "enter");
    },
  ]) {
    const copy = await open(TWO);
    choose(copy);
    await flush();
    expect(closed()).toBe(1);
    expect(env.calls.filter((c) => c.fn === "openOverlay").map((c) => c.args[0])).toMatchObject([
      { kind: "popup", props: { view: "ticket.filter", kind: "state" }, at: { x: 144, y: 136 } },
    ]);
    expect(filter()).toEqual({ ...DEFAULT_FILTER, ...TWO });
  }
});

test("its frame is as wide as on the board", async () => {
  expect(find((await open(TWO)).render(), "picker").calls.w).toEqual([258]); // and 2 px of border
});

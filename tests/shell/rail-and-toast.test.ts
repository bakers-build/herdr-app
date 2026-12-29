// The rail and its buttons, and the key command that shows one ticket.
import { beforeEach, expect, test } from "bun:test";
import { activeSpace, backend, NOW, resetMod } from "../fixtures/shop";
import { click, env, find, flush, load, mount, reset, runs, texts } from "../harness";

beforeEach(() => {
  reset();
  resetMod();
});

test("rail: 56 px column with the bakers button 36x36 labelled b 2", async () => {
  const Bakers = await load("bakers/main.js");
  env.shared["bakers.myRuns"] = { count: 2, ids: ["SHOP-41", "SHOP-56"], updated: NOW };
  activeSpace();
  const root = mount(Bakers, { view: "shell.rail" }).render();
  expect(root.calls.w).toEqual([56]);
  const b = find(root, "rail-bakers");
  expect(texts(b)).toEqual(["b 2"]);
  expect(b.calls.size).toEqual([36]);
  expect(b.calls.text_size).toEqual([10]);
  expect(b.calls.border_color).toEqual(["accent"]);
  expect(b.calls.accessibility_label).toEqual(["bakers, My runs: 2 tickets"]);
  click(b);
  expect(env.shared["bakers.filter"]).toEqual({
    myRuns: true,
    mine: false,
    state: "open",
    label: null,
    type: null,
  });
  expect(runs()).toContainEqual(["tab.select", { id: "t0" }]);
  click(find(root, "rail-spaces"));
  expect(runs()).toContainEqual(["layout.toggle", { id: "sidebar" }]);
});

test("the command open:<id> shows that ticket in the panel and never moves focus", async () => {
  activeSpace();
  backend();
  env.commands.push("open:SHOP-41");
  const Bakers = await load("bakers/main.js");
  mount(Bakers, { view: "shell.status" });
  await flush();
  expect(env.shared["bakers.selected"]).toBe("SHOP-41");
  expect(runs()).toContainEqual(["layout.show", { id: "panel" }]);
  expect(runs().some((r) => r[0] === "tab.new")).toBe(false);
  expect(runs().some((r) => String(r[0]).startsWith("pane.focus"))).toBe(false);
});

test("the rail draws registered contributions only", async () => {
  const Bakers = await load("bakers/main.js");
  const { define, _resetForTests } = await import("../../mods/bakers/core/registry.js");
  const { register } = await import("../../mods/bakers/shell/register.js");
  const { div } = await import("gpui-kit");
  _resetForTests();
  register();
  class Y {
    render() {
      return div().id("rail-y").child("y");
    }
  }
  define("route", "test.y", { view: Y });
  define("rail.item", "y", { order: 0, route: "test.y" });
  const rail = mount(Bakers, { view: "shell.rail" }).render();
  expect(texts(rail)).toContain("y");
  expect(texts(rail)).not.toContain("Tickets");
});

test("rail: the gear sits at the foot, is called Manage bakers and opens the overlay", async () => {
  const Bakers = await load("bakers/main.js");
  const root = mount(Bakers, { view: "shell.rail" }).render();
  const foot = find(root, "rail-bottom");
  const gear = find(foot, "rail-manage");
  expect(gear.calls.accessibility_label).toEqual(["Manage bakers"]);
  expect(gear.calls.tooltip).toEqual(["Manage bakers"]);
  expect(find(foot, "rail-bakers")).toBeUndefined();
  click(gear);
  await flush();
  const spec = env.calls.find((c) => c.fn === "openOverlay")?.args[0] as any;
  expect(spec.props).toEqual({ view: "shell.manage" });
});

test("the gear's dot shows exactly while an offline runner has waiting tickets, and names it", async () => {
  const Bakers = await load("bakers/main.js");
  const view = mount(Bakers, { view: "shell.rail" });
  expect(find(view.render(), "rail-manage-dot")).toBeUndefined();
  env.shared["bakers.waitingOffline"] = [
    { id: "c1", label: "box · shop" },
    { id: "c2", label: "box · api" },
  ];
  expect(find(view.render(), "rail-manage-dot")).toBeDefined();
  expect(find(view.render(), "rail-manage").calls.tooltip).toEqual([
    "Manage bakers. Tickets wait for an offline runner: box · shop, box · api",
  ]);
  env.shared["bakers.waitingOffline"] = [];
  expect(find(view.render(), "rail-manage-dot")).toBeUndefined();
});

test("AC1: the rail button Projects opens the Projects tab, or selects it", async () => {
  const Bakers = await load("bakers/main.js");
  activeSpace();
  const root = mount(Bakers, { view: "shell.rail" }).render();
  const b = find(root, "rail-projects");
  expect(b.calls.accessibility_label).toEqual(["Projects"]);
  expect(b.calls.tooltip).toEqual(["Projects"]);
  const ids = root.nodes.map((n: any) => n.calls.id?.[0]).filter(Boolean);
  expect(ids.indexOf("rail-projects")).toBe(ids.indexOf("rail-bakers") + 1);
  click(b);
  expect(runs()).toEqual([
    ["tab.new", { mod: "bakers", props: { view: "project.list" }, name: "Projects" }],
  ]);
  env.calls.length = 0;
  env.spaces[0].tabs.push({ id: "t9", name: "Projects", index: 2, active: false });
  click(b);
  expect(runs()).toEqual([["tab.select", { id: "t9" }]]);
});

// features/needs: the rail button, the toast and the status item's count.
import { beforeEach, expect, test } from "bun:test";
import { activeSpace, backend, NOW, resetMod } from "../fixtures/shop";
import { click, env, find, flush, load, mount, reset, runs, texts } from "../harness";

const { watchNeeds } = await import("../../mods/bakers/ticket/needs.js");

beforeEach(() => {
  reset();
  resetMod();
});

function storeWith(asking: string[]) {
  const rows = asking.map((id) => ({ id, why: "Asked a question" }));
  return {
    records: () => rows,
    cached: (id: string) => ({
      comments: [
        {
          type: "question",
          body: `Should ${id} redirect to the shop home, or show the empty-cart page with suggestions? The spec names both, and this line is long enough to be cut at 120 characters.`,
        },
      ],
    }),
  };
}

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

test("watchNeeds posts one toast per newly asking ticket, never on start or twice", () => {
  let asked = watchNeeds(null, storeWith(["SHOP-41"]));
  expect(env.calls.filter((c) => c.fn === "notify")).toEqual([]);
  asked = watchNeeds(asked, storeWith(["SHOP-41", "SHOP-58"]));
  const posted = env.calls.filter((c) => c.fn === "notify");
  expect(posted.length).toBe(1);
  const n: any = posted[0].args[0];
  expect(n.title).toBe("SHOP-58 asks a question");
  expect(n.body.length).toBeLessThanOrEqual(120);
  expect(n.body.startsWith("Should SHOP-58 redirect")).toBe(true);
  expect(n.level).toBe("warning");
  expect(n.action).toEqual({ name: "bakers.open:SHOP-58" });
  watchNeeds(asked, storeWith(["SHOP-41", "SHOP-58"]));
  expect(env.calls.filter((c) => c.fn === "notify").length).toBe(1);
});

test("watchNeeds posts the toast also for a ticket whose run is not on my runner", () => {
  const rows = [{ id: "SHOP-58", why: "Asked a question", runOwners: ["u-pg"] }];
  watchNeeds([], { records: () => rows, cached: () => ({ comments: [] }) });
  expect(env.calls.filter((c) => c.fn === "notify").map((c: any) => c.args[0].title)).toEqual([
    "SHOP-58 asks a question",
  ]);
});

// HERDRAPP-51: the store holds every readable project; toasts follow the project choice.
test("watchNeeds posts no toast for a question outside the chosen projects", () => {
  const store = (ids: [string, string][]) => ({
    records: () => ids.map(([id, project]) => ({ id, project, why: "Asked a question" })),
    cached: () => ({ comments: [] }),
  });
  let asked = watchNeeds(null, store([["SHOP-41", "p1"]]));
  env.shared["bakers.projects"] = ["p1"];
  asked = watchNeeds(
    asked,
    store([
      ["SHOP-41", "p1"],
      ["API-9", "p2"],
      ["SHOP-42", "p1"],
    ]),
  );
  const posted = env.calls.filter((c) => c.fn === "notify").map((c: any) => c.args[0].title);
  expect(posted).toEqual(["SHOP-42 asks a question"]);
});

// HERDRAPP-51 review F4: a question already open in another project is not new once it is chosen.
test("widening the project choice posts nothing for open questions; a new one posts once", () => {
  const store = (ids: [string, string][]) => ({
    records: () => ids.map(([id, project]) => ({ id, project, why: "Asked a question" })),
    cached: () => ({ comments: [] }),
  });
  const titles = () => env.calls.filter((c) => c.fn === "notify").map((c: any) => c.args[0].title);
  const open: [string, string][] = [
    ["SHOP-41", "p1"],
    ["API-9", "p2"],
  ];
  env.shared["bakers.projects"] = ["p1"];
  let asked = watchNeeds(null, store(open));
  env.shared["bakers.projects"] = [];
  asked = watchNeeds(asked, store(open));
  expect(titles()).toEqual([]);
  asked = watchNeeds(asked, store([...open, ["API-10", "p2"]]));
  watchNeeds(asked, store([...open, ["API-10", "p2"]]));
  expect(titles()).toEqual(["API-10 asks a question"]);
});

test("a toast click shows its own ticket in the panel, not the newest toast's, and never moves focus", async () => {
  activeSpace();
  backend();
  let asked = watchNeeds(null, storeWith([]));
  asked = watchNeeds(asked, storeWith(["SHOP-41"]));
  watchNeeds(asked, storeWith(["SHOP-41", "SHOP-58"]));
  const [first] = env.calls.filter((c) => c.fn === "notify").map((c: any) => c.args[0]);
  expect(first.title).toBe("SHOP-41 asks a question");
  // Herdr delivers an action "bakers.<command>" to the mod's nextCommand() as "<command>".
  env.commands.push(first.action.name.slice("bakers.".length));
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

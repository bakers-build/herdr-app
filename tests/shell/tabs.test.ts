import { beforeEach, expect, test } from "bun:test";
import { click, env, find, load, mount, reset, runs, texts, walk } from "../harness";

const registry: any = await import("../../mods/bakers/core/registry.js");
const front: any = await import("../../mods/bakers/core/front.js");
const { findNode }: any = await import("../../mods/bakers/core/herdr.js");

const tab = (id: string, name: string, index: number, extra: any = {}) => ({
  id,
  name,
  index,
  named: true,
  active: false,
  status: null,
  panes: 1,
  zoomed: false,
  settled: false,
  ...extra,
});

function space(...list: any[]) {
  env.spaces = [{ id: "s1", name: "acme-shop", active: true, tabs: list }];
}

beforeEach(() => {
  reset();
  front._resetForTests();
});

test("bakers-tabs draws Herdr's tabs; a leftover ticket tab gets no dot", async () => {
  const Tabs = await load("bakers/main.js");
  space(
    tab("t0", "notes", 1, { active: true }),
    tab("t5", "SHOP-41 working", 2),
    tab("t6", "SHOP-56 plan", 3),
    tab("t7", "SHOP-49 closed", 4),
  );

  const view = mount(Tabs, { view: "shell.tabs" });
  const root = view.render();
  expect(texts(root).slice(0, 4)).toEqual([
    "notes",
    "SHOP-41 working",
    "SHOP-56 plan",
    "SHOP-49 closed",
  ]);
  const first = find(root, "tab-t0");
  expect(first.calls.h).toEqual([26]);
  expect(first.calls.px).toEqual([8]);
  expect(first.calls.text_size).toEqual([12]);
  expect(first.calls.font_weight).toEqual([600]);

  expect(find(root, "dot-t5")).toBeUndefined();
  expect(find(root, "dot-t7")).toBeUndefined();
  expect(root.calls.h).toEqual([40]);
});

/** The layout with this in front, the panel on Files. */
function inFront(child: string, panelHidden = true) {
  env.layout = {
    id: "root",
    children: [
      {
        id: "center",
        active: child,
        children: ["main", "detail-project", "detail-ticket"].map((id) => ({ id })),
      },
      {
        id: "panel",
        hidden: panelHidden,
        children: [{ id: "panel-body", active: "files", children: [] }],
      },
    ],
  };
}

/** The bar's tabs from left to right: an object's id, or Herdr's tab. */
const bar = (root: any) => {
  const out: string[] = [];
  walk(root, (n: any) => {
    const m = /^(?:object-(?!.*-close$)|tab-(?=t\d))(.+)$/.exec(String(n.calls.id?.[0] ?? ""));
    if (m) out.push(m[1]);
  });
  return out;
};
const { openTicket }: any = await import("../../mods/bakers/ticket/tabs.js");

test("each opened object has a tab before Herdr's; only the one in front is active", async () => {
  const Tabs = await load("bakers/main.js");
  space(tab("t1", "1", 1, { active: true }));
  inFront("main");
  const view = mount(Tabs, { view: "shell.tabs" });
  expect(bar(view.render())).toEqual(["t1"]); // nothing was opened yet
  openTicket("SHOP-41");
  openTicket("SHOP-56", { as: "preview" });
  inFront("detail-ticket");
  let root = view.render();
  expect(bar(root)).toEqual(["ticket-SHOP-41", "ticket-SHOP-56", "t1"]);
  expect(texts(find(root, "object-ticket-SHOP-41"))).toEqual(["SHOP-41", "×"]);
  // a long name is cut in the bar
  expect(find(root, "object-ticket-SHOP-41").calls.tooltip).toEqual(["SHOP-41"]);
  const drawn = (id: string, how: string, value?: number) => {
    const args = find(root, id).calls[how];
    return value === undefined ? Boolean(args) : args?.at(-1) === value;
  };
  expect(drawn("object-ticket-SHOP-56", "font_weight", 600)).toBe(true);
  expect(drawn("object-ticket-SHOP-56", "italic")).toBe(true);
  expect(drawn("object-ticket-SHOP-56", "border_dashed")).toBe(true); // Linux has no italic font
  expect(drawn("object-ticket-SHOP-41", "border_dashed")).toBe(false);
  expect(drawn("object-ticket-SHOP-41", "font_weight", 600)).toBe(false);
  expect(drawn("object-ticket-SHOP-41", "italic")).toBe(false);
  expect(drawn("tab-t1", "font_weight", 600)).toBe(false);
  env.shared["bakers.front"] = null;
  inFront("main");
  root = view.render();
  expect(drawn("object-ticket-SHOP-56", "font_weight", 600)).toBe(false);
  expect(drawn("tab-t1", "font_weight", 600)).toBe(true);
});

test("a click on an object's tab shows it, × closes it and opens nothing", async () => {
  const Tabs = await load("bakers/main.js");
  space(tab("t1", "1", 1, { active: true }));
  inFront("main");
  const view = mount(Tabs, { view: "shell.tabs" });
  for (const id of ["SHOP-41", "SHOP-56"]) openTicket(id);
  env.calls.length = 0;
  click(find(view.render(), "object-ticket-SHOP-41"));
  expect(env.shared["bakers.selected"]).toBe("SHOP-41");
  expect(runs()).toContainEqual(["layout.select", { stack: "center", child: "detail-ticket" }]);
  env.calls.length = 0;
  let stopped = 0;
  const close = find(view.render(), "object-ticket-SHOP-56-close");
  close.calls.on_click[0]({}, { stop_propagation: () => stopped++, notify() {} });
  expect(stopped).toBe(1);
  expect(runs()).toEqual([]);
  expect(bar(view.render())).toEqual(["ticket-SHOP-41", "t1"]);
});

test("the active tab is scrolled into view, an object's and Herdr's", async () => {
  const Tabs = await load("bakers/main.js");
  space(tab("t1", "1", 1), tab("t2", "2", 2, { active: true }));
  inFront("main");
  const view = mount(Tabs, { view: "shell.tabs" });
  for (const id of ["SHOP-41", "SHOP-56", "SHOP-57"]) openTicket(id);
  inFront("detail-ticket");
  view.render();
  expect(env.scrolls.at(-1)).toBe(2);
  openTicket("SHOP-41");
  view.render();
  expect(env.scrolls.at(-1)).toBe(0);
  const before = env.scrolls.length;
  view.render();
  expect(env.scrolls.length).toBe(before);
  env.shared["bakers.front"] = null;
  inFront("main");
  view.render();
  expect(env.scrolls.at(-1)).toBe(4);
});

test("the wheel changes Herdr's tab only while the terminals are in front", async () => {
  const Tabs = await load("bakers/main.js");
  space(tab("t1", "1", 1, { active: true }));
  const view = mount(Tabs, { view: "shell.tabs" });
  openTicket("SHOP-41");
  const wheel = () => {
    env.calls.length = 0;
    view.render().calls.on_scroll_wheel[0]({ delta: { x: 0, y: -3 } });
    return runs();
  };
  inFront("detail-ticket");
  expect(wheel()).toEqual([]);
  env.shared["bakers.front"] = null;
  inFront("main");
  expect(wheel()).toEqual([["tab.next"]]);
});

test("a click on a tab brings the terminals before it selects the tab", async () => {
  const Tabs = await load("bakers/main.js");
  space(tab("t1", "1", 1, { active: true }));
  env.shared["bakers.selected"] = "SHOP-41";
  inFront("detail-ticket");
  const root = mount(Tabs, { view: "shell.tabs" }).render();
  env.calls.length = 0;
  const item = find(root, "tab-t1");
  item.calls["on_mouse_down:left"][1]({ click_count: 1 }, { stop_propagation() {} });
  item.calls["on_mouse_up:left"][1]({}, {});
  const names = runs().map(([c, o]: any) => (c === "layout.select" ? `${c} ${o.child}` : c));
  expect(names).toContain("layout.select main");
  expect(names.indexOf("layout.select main")).toBeLessThan(names.indexOf("tab.select"));
});

for (const [drawn, later, sent] of [
  ["detail-ticket", "main", ["layout.select", "tab.select"]],
  ["main", "detail-ticket", ["tab.select"]],
] as const)
  test(`a tab drawn with ${drawn} in front acts on that, though ${later} is there at its release`, async () => {
    const Tabs = await load("bakers/main.js");
    space(tab("t1", "1", 1, { active: true }));
    inFront(drawn);
    const item = find(mount(Tabs, { view: "shell.tabs" }).render(), "tab-t1");
    inFront(later);
    env.calls.length = 0;
    item.calls["on_mouse_down:left"][1]({ click_count: 1 }, { stop_propagation() {} });
    item.calls["on_mouse_up:left"][1]({}, {});
    expect(runs().map(([command]: any) => command)).toEqual([...sent]);
  });

test("Files and Changes show only while a space's terminals are in front", async () => {
  const Tabs = await load("bakers/main.js");
  space(tab("t1", "1", 1, { active: true }));
  env.shared["bakers.selected"] = "SHOP-41";
  const view = mount(Tabs, { view: "shell.tabs" });
  const buttons = () => {
    const root = view.render();
    return ["panel-files", "panel-changes"].map((id) => Boolean(find(root, id)));
  };
  for (const detail of ["detail-ticket", "detail-project"]) {
    inFront(detail, false);
    expect(buttons()).toEqual([false, false]);
  }
  inFront("main");
  expect(buttons()).toEqual([true, true]);
  env.calls.length = 0;
  click(find(view.render(), "panel-files"));
  expect(runs()).toContainEqual(["layout.select", { stack: "panel-body", child: "files" }]);
  expect(runs()).toContainEqual(["layout.show", { id: "panel" }]);
  env.spaces = [];
  expect(buttons()).toEqual([false, false]);
});

test("the shown panel's own button hides it", async () => {
  const Tabs = await load("bakers/main.js");
  space(tab("t1", "1", 1, { active: true }));
  inFront("main", false);
  const root = mount(Tabs, { view: "shell.tabs" }).render();
  env.calls.length = 0;
  click(find(root, "panel-files"));
  expect(runs()).toEqual([["layout.hide", { id: "panel" }]]);
});

test("a detail in front leaves the space's panel alone; the space's panel comes back after it", async () => {
  const Tabs = await load("bakers/main.js");
  space(tab("t1", "1", 1, { active: true }));
  env.shared["bakers.selected"] = "SHOP-41";
  inFront("main", false);
  const view = mount(Tabs, { view: "shell.tabs" });
  view.render(); // Files is open in this space
  inFront("detail-ticket", false);
  findNode(env.layout, "panel-body").active = "side";
  env.calls.length = 0;
  view.render();
  expect(runs()).toEqual([]);
  findNode(env.layout, "center").active = "main";
  view.render();
  expect(runs()).toContainEqual(["layout.select", { stack: "panel-body", child: "files" }]);
});

test("bakers-tabs selects a tab on mouse up", async () => {
  const Tabs = await load("bakers/main.js");
  space(tab("t0", "notes", 1, { active: true }), tab("t5", "SHOP-41 working", 2));
  const root = mount(Tabs, { view: "shell.tabs" }).render();
  env.calls.length = 0;
  const item = find(root, "tab-t5");
  item.calls["on_mouse_down:left"][1]({ click_count: 1 }, { stop_propagation() {} });
  item.calls["on_mouse_up:left"][1]({}, {});
  expect(runs()).toEqual([["tab.select", { id: "t5" }]]);
});

test("a tab no kind matches is a plain tab", async () => {
  const Tabs = await load("bakers/main.js");
  space(tab("t1", "FOO-1 x", 1, { active: true }));
  env.panes = [{ id: "p1", tab: "t1", program: { name: "zsh", icon: "mods/x/zsh.svg" } }];
  const view = mount(Tabs, { view: "shell.tabs" });
  registry._resetForTests();
  const root = view.render();
  const item = find(root, "tab-t1");
  expect(item.nodes.some((n: any) => n.kind === "image")).toBe(true);
  env.calls.length = 0;
  item.calls["on_mouse_down:left"][1]({ click_count: 2 }, { stop_propagation() {} });
  expect(runs()).toEqual([["tab.rename", { id: "t1" }]]);
});

test("panel buttons come from tabs.panel in order and honour enabled", async () => {
  const Tabs = await load("bakers/main.js");
  const view = mount(Tabs, { view: "shell.tabs" });
  registry._resetForTests();
  registry.define("tabs.panel", "b", { order: 1, label: "Bee", bordered: false });
  registry.define("tabs.panel", "a", { order: 0, label: "Aye", bordered: true });
  registry.define("tabs.panel", "c", {
    order: 2,
    label: "Cee",
    bordered: false,
    enabled: () => false,
  });
  space(tab("t0", "plain", 1, { active: true }));
  const root = view.render();
  const ids: string[] = [];
  walk(root, (n: any) => {
    if (String(n.calls.id?.[0]).startsWith("panel-")) ids.push(n.calls.id[0]);
  });
  expect(ids).toEqual(["panel-a", "panel-b"]);
});

test("every tabs.decorate sees every tab, a plain tab included", async () => {
  const Tabs = await load("bakers/main.js");
  const view = mount(Tabs, { view: "shell.tabs" });
  registry.define("tabs.decorate", "other", {
    decorate: (_tab: any, info: any) => (info.kind === null ? { dot: "done", label: "own" } : null),
  });
  space(
    tab("t0", "notes", 1, { active: true }),
    tab("t5", "SHOP-41 working", 2),
    tab("t9", "tb9", 3),
  );
  const root = view.render();
  expect(find(root, "dot-t9").calls.bg).toEqual(["done"]);
  expect(find(root, "dot-t5")).toBeUndefined();
  expect(texts(root).slice(0, 2)).toEqual(["own", "SHOP-41 working"]);
});

test("syncPanel's enabled ids still include workspace.panels ids no panel registers", async () => {
  const Tabs = await load("bakers/main.js");
  space(tab("t0", "notes", 1, { active: true }));
  env.shared["workspace.panels"] = ["changes", "gone"];
  env.layout = {
    id: "root",
    children: [
      {
        id: "panel",
        hidden: false,
        children: [{ id: "panel-body", active: "files", children: [] }],
      },
    ],
  };
  const view = mount(Tabs, { view: "shell.tabs" });
  view.inner.panels = { s1: "gone" };
  env.calls.length = 0;
  view.render();
  expect(runs()).toEqual([
    ["layout.select", { stack: "panel-body", child: "gone" }],
    ["layout.show", { id: "panel" }],
  ]);
});

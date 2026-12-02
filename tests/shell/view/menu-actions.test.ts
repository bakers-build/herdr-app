// A menu row's action: each item's act, now an action id, does what mods/bakery/menu.js act did, and a row's click
// closes the menu first.
import { afterEach, expect, test } from "bun:test";
import { cx, env, flush, mount } from "../../harness";
import { effects, normalise } from "../../bakery/normalise";
import { base, cleanup } from "../../bakery/scenes";

const legacy: any = await import("../../../mods/bakery/menu.js");
const menu: any = await import("../../../mods/bakers/shell/view/menu.js");

afterEach(cleanup);

// menu.js's acts with their arguments; "settings" opens shell.settings (Task 16).
const ITEMS = [
  { act: "terminal", id: "chat.terminal", args: { address: "t7" } },
  { act: "panes", id: "shell.panes" },
  { act: "chat", id: "shell.chat" },
  { act: "open-agent", id: "shell.open-agent", args: { address: "t9" } },
  { act: "open-tab", id: "shell.open-tab", args: { space: "sp1", tab: "tb2" } },
  { act: "remove-helper", id: "shell.remove-helper", args: { machine: "box" } },
  {
    act: "agent-cmd",
    id: "chat.agent-cmd",
    args: { kind: "model", address: "t7", value: "opus", text: "/model opus" },
  },
  { cmd: "tab.close", args: { id: "tb1" } },
];

async function side(run: () => unknown) {
  base();
  const from = env.calls.length;
  run();
  await flush();
  return effects(env.calls.slice(from));
}

for (const item of ITEMS)
  test(`menu act ${item.act ?? item.cmd} does what menu.js did`, async () => {
    const old = await side(() => legacy.act({ label: "x", ...item }));
    cleanup();
    const now = await side(() => menu.act({ label: "x", ...item, act: item.id }));
    expect(now).toEqual(old);
    expect(now.length).toBeGreaterThan(0);
    expect(now).toMatchSnapshot();
  });

test("a menu row closes the menu, then runs its item; copy writes the clipboard", () => {
  base();
  const items = [
    { label: "Close tab", cmd: "tab.close", args: { id: "tb1" } },
    { label: "Copy", act: "copy", args: { text: "hello" } },
  ];
  const view = mount(menu.MenuView, { view: "shell.menu", items, overlay: "o1" });
  const row = (i: number) => {
    let found: any = null;
    const walk = (el: any) => {
      if (found || !el?.nodes) return;
      if (el.calls?.id?.[0] === `menu-${i}`) found = el;
      for (const n of el.nodes) walk(n);
    };
    walk(view.render(cx()));
    return found;
  };
  row(0)._h.on_click({}, cx());
  row(1)._h.on_click({}, cx());
  expect(
    env.calls
      .filter((c) => ["closeOverlay", "run", "clipboard"].includes(c.fn))
      .map((c) => [c.fn, c.args]),
  ).toEqual([
    ["closeOverlay", ["o1"]],
    ["run", ["tab.close", { id: "tb1" }]],
    ["closeOverlay", ["o1"]],
    ["clipboard", ["hello"]],
  ]);
});

test("openMenu opens shell.menu as menu.js opened its menu: at the pointer or a place, as tall as its rows", async () => {
  base();
  const { openMenu } = await import("../../../mods/bakers/shell/state.js");
  const items = [{ label: "A", cmd: "x" }, null, { label: "B", cmd: "y", sep: true }];
  expect(openMenu([null, false])).toBeNull();
  for (const at of [undefined, { x: 3, y: 4 }]) {
    env.log.overlays = [];
    legacy.openMenu(items, at);
    openMenu(items, at);
    const [old, now] = env.log.overlays;
    expect(now).toEqual(normalise(old));
    expect(now).toMatchSnapshot();
    expect(now).toMatchObject({ kind: "popup", width: 220, height: 6 * 2 + 2 * 28 + 9 + 2 });
  }
});

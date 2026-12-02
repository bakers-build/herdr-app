// Right-click menus: a tab's and a workspace's items, a pill's right-click in the top bar (shell.top), and a menu
// row's own action. The menu cases.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { fake, log, byId, fakeCx, agent, space, useBakery } from "../../fixtures/bakery.ts";

const { props } = await import("herdr");
const { tabItems, spaceItems, act, MenuView } = await import(
  "../../../mods/bakers/shell/view/menu.js"
);
const { TopView } = await import("../../../mods/bakers/shell/view/top.js");
const { screenFor } = await import("../../../mods/bakers/shell/state.js");

useBakery();

const tab = (id, index, extra = {}) => ({
  id,
  index,
  name: String(index),
  named: false,
  active: false,
  status: null,
  panes: 1,
  settled: false,
  ...extra,
});

beforeEach(() => {
  fake.agents = [agent("t1", "idle", { tab: "tb1" })];
  fake.spaces = [space("sp1", { tabs: [tab("tb1", 1, { active: true }), tab("tb2", 2)] })];
});

test("a tab's menu: rename, move, terminal, panes, splits, put away, close; ends of the row lose a move", () => {
  const list = fake.spaces[0].tabs;
  const labels = (items) => items.filter(Boolean).map((i) => i.label);
  assert.deepEqual(labels(tabItems(list[0], { agent: fake.agents[0], list })), [
    "Rename…",
    "Move right",
    "Open terminal",
    "Show panes",
    "Split right",
    "Split down",
    "Put away",
    "Close tab",
  ]);
  assert.deepEqual(labels(tabItems(list[1], { list, spaceId: "sp1" })), [
    "Open",
    "Rename…",
    "Move left",
    "Put away",
    "Close tab",
  ]);
  assert.deepEqual(labels(spaceItems(fake.spaces[0])), [
    "New tab here",
    "Rename…",
    "Close workspace…",
  ]);
});

test("right-click on a pill opens the menu at the pointer; a menu row runs its command and closes", () => {
  const top = new TopView();
  top.init(props(), fakeCx());
  const el = top.render(fakeCx());
  let stopped = false;
  byId(el, "tab-tb2")._h.on_mouse_down_right?.(
    {},
    {
      stop_propagation: () => {
        stopped = true;
      },
    },
  );
  const o = log.overlays.at(-1);
  assert.ok(stopped);
  assert.equal(o.kind, "popup");
  assert.equal(o.at, "pointer");
  assert.equal(o.props.view, "shell.menu");
  fake.props = { view: "menu", items: o.props.items, overlay: "o1" };
  const m = new MenuView(fakeCx()).render(fakeCx());
  const i = o.props.items.findIndex((x) => x.label === "Close tab");
  byId(m, `menu-${i}`)._h.on_click({}, fakeCx());
  assert.deepEqual(log.closed, ["o1"]);
  assert.deepEqual(log.run.at(-1), ["tab.close", { id: "tb2" }]);
});

test("a split tab shows its panes; one pane with an agent shows the chat", () => {
  assert.equal(screenFor(tab("tb1", 1)), "chat");
  assert.equal(screenFor(tab("tb1", 1, { panes: 2 })), "tab");
  act({ act: "shell.panes" });
  assert.equal(fake.shared["bakery.screen"], "tab");
});

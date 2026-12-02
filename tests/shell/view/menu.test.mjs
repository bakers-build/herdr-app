// Right-click menus: a tab's and a workspace's items, and a menu row's own action. The menu cases (the pill's
// right-click case draws the top bar: Task 19).
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { fake, agent, space, useBakery } from "../../fixtures/bakery.ts";

const { tabItems, spaceItems, act } = await import("../../../mods/bakers/shell/view/menu.js");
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

test("a split tab shows its panes; one pane with an agent shows the chat", () => {
  assert.equal(screenFor(tab("tb1", 1)), "chat");
  assert.equal(screenFor(tab("tb1", 1, { panes: 2 })), "tab");
  act({ act: "shell.panes" });
  assert.equal(fake.shared["bakery.screen"], "tab");
});

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { fake, reset } from "./stub/herdr.mjs";
import { agent, space } from "./fixtures.mjs";
import { screenFor, setTabView, canSwitchView } from "../mods/flockbook/state.js";
import { command } from "../mods/flockbook/top.js";

const tab = (id, extra = {}) => ({
  id,
  index: 1,
  name: "run",
  named: true,
  active: true,
  status: null,
  panes: 1,
  settled: false,
  ...extra,
});
beforeEach(() => {
  reset();
  fake.agents = [agent("t1", "idle", { tab: "tb1" })];
  fake.spaces = [space("sp1", { tabs: [tab("tb1")] })];
});

test("a tab with one agent switches between Chat and Terminal, kept per tab", () => {
  const tb = fake.spaces[0].tabs[0];
  assert.ok(canSwitchView(tb));
  assert.equal(screenFor(tb), "chat");
  setTabView(tb, "terminal");
  assert.equal(screenFor(tb), "tab");
  assert.equal(fake.shared["flockbook.screen"], "tab");
  setTabView(tb, "chat");
  assert.equal(screenFor(tb), "chat");
});

test("⌃` flips the switch where it shows; no switch while the chat shows a run's log", () => {
  const tb = fake.spaces[0].tabs[0];
  command("terminal");
  assert.equal(screenFor(tb), "tab");
  command("terminal");
  assert.equal(screenFor(tb), "chat");
  fake.shared["bakers.chat.log"] = { identifier: "HA-1" };
  assert.equal(canSwitchView(tb), false);
});

test("⌘K in a run: Show run becomes Show run as terminal, then as chat; elsewhere it stays Show run", async () => {
  const { PaletteView } = await import("../mods/flockbook/palette.js");
  const { fakeCx } = await import("./fake-cx.mjs");
  const tb = fake.spaces[0].tabs[0];
  fake.terminals = [{ address: "t1", state: "live", labels: { "bakers.ticket": "HA-1" } }];
  fake.shared["bakers.tickets"] = {
    rows: [
      {
        identifier: "HA-1",
        title: "One",
        state: "working",
        project: { id: "p1", name: "x" },
        labels: [],
        run: { number: 1, state: "running" },
      },
    ],
  };
  fake.shared["flockbook.screen"] = "chat";
  const items = () => {
    fake.props = { view: "palette", overlay: "o1", ticket: "HA-1" };
    const cx = fakeCx();
    cx.focus_handle = () => ({ release() {} });
    return new PaletteView(cx).items().filter((x) => x.id === "t-view" || x.id === "t-run");
  };
  assert.deepEqual(
    items().map((x) => x.label),
    ["Show run as terminal"],
  );
  items()[0].run();
  assert.equal(screenFor(tb), "tab");
  assert.deepEqual(
    items().map((x) => x.label),
    ["Show run as chat"],
  );
  fake.shared["flockbook.screen"] = "ticket";
  assert.deepEqual(
    items().map((x) => x.label),
    ["Show run"],
    "on the ticket page",
  );
});

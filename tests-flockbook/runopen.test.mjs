import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { fake, log, reset } from "./stub/herdr.mjs";
import { space } from "./fixtures.mjs";
import { focusRun } from "../mods/flockbook/bk/data.js";

const tab = (id) => ({
  id,
  index: 1,
  name: "run",
  named: true,
  active: false,
  status: null,
  panes: 1,
  settled: false,
});
beforeEach(() => reset());

// VOLKSTHEAT-1 (2026-12-01): the run waited at Claude Code's import dialog inside bakers' launch wrapper, so Herdr
// saw no agent in it; opening the run kept waiting for one and never showed anything.
test("a run terminal with a tab but no agent Herdr knows opens its tab, not a new one", () => {
  fake.agents = [];
  fake.spaces = [space("sp1", { tabs: [tab("tb1"), tab("tb2")] })];
  fake.panes = [{ terminal: "t2r", tab: "tb2" }];
  focusRun("t2r");
  assert.deepEqual(
    log.run.filter(([n]) => n !== "layout.select").map(([n, a]) => [n, a.id ?? a.terminal]),
    [
      ["space.select", "sp1"],
      ["tab.select", "tb2"],
    ],
  );
  assert.equal(fake.shared["flockbook.screen"], "tab");
});

test("a run terminal without a tab gets one (terminal.keep)", () => {
  fake.agents = [];
  focusRun("t9");
  assert.deepEqual(
    log.run.map(([n, a]) => [n, a.terminal]),
    [["terminal.keep", "t9"]],
  );
});

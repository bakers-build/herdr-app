// The Tickets screen (the route ticket.overview). Copied from tests-bakery/overview.test.mjs (plan map M5).
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  fake,
  reset,
  textOf,
  byId,
  fakeCx,
  agent,
  space,
  seedFeed,
  useBakery,
} from "../../fixtures/bakery.ts";

const { props } = await import("herdr");
const { OverviewView, groups, allTabs, ago, greeting } = await import(
  "../../../mods/bakers/ticket/view/overview.js"
);

useBakery();

/** `new X(cx)` of the legacy test: the view made, then started with init. */
const made = (View, cx) => {
  const v = new View();
  v.init(props(), cx);
  return v;
};

const tab = (id, index, extra = {}) => ({
  id,
  index,
  name: String(index),
  named: false,
  active: false,
  status: null,
  panes: 1,
  zoomed: false,
  settled: false,
  settled_at: null,
  changed_at: null,
  working_since: null,
  ...extra,
});

beforeEach(() => {
  reset();
  fake.spaces = [
    space("sp1", {
      name: "app",
      tabs: [
        tab("tb-t1", 1, { status: "working", name: "api", named: true }),
        tab("tb-t2", 2, { status: "done" }),
        tab("tb-x", 3, { settled: true }),
      ],
    }),
    space("sp2", {
      name: "docs",
      active: false,
      tabs: [tab("tb-t3", 1, { status: "blocked" }), tab("tb-sh", 2)],
    }),
  ];
  fake.agents = [
    agent("t1", "working"),
    agent("t2", "done"),
    agent("t3", "blocked", { space: "sp2" }),
  ];
});

test("every tab of every space, except settled ones", () => {
  assert.deepEqual(
    allTabs().map((it) => it.tab.id),
    ["tb-t1", "tb-t2", "tb-t3", "tb-sh"],
  );
});

test("grouped by status: needs you, working, done, then resting; or by space", () => {
  assert.deepEqual(
    groups(allTabs(), "status").map((g) => [g.title, g.items.length]),
    [
      ["Needs you", 1],
      ["Working", 1],
      ["Done", 1],
      ["Resting", 1],
    ],
  );
  assert.deepEqual(
    groups(allTabs(), "space").map((g) => [g.title, g.items.length]),
    [
      ["app", 2],
      ["docs", 2],
    ],
  );
});

const tk = (identifier, extra = {}) => ({
  identifier,
  title: `Title ${identifier}`,
  state: "working",
  project: { id: "p1", name: "App" },
  labels: [],
  changed: null,
  ...extra,
});

test("the Tickets screen: header counts, rows in sections (Needs you, Running, Open), a click opens that ticket", () => {
  seedFeed("mine", {
    at: Date.now(),
    rows: [
      tk("HA-1"),
      tk("HA-2", { attention: "plan_ready" }),
      tk("HA-3", { run: { number: 3, state: "running" } }),
    ],
  });
  const v = made(OverviewView, fakeCx());
  const el = v.render(fakeCx());
  assert.match(textOf(el), /Tickets 3 tickets · 1 need you · 1 running/);
  const text = textOf(el);
  assert.ok(
    text.indexOf("NEEDS YOU") < text.indexOf("RUNNING") &&
      text.indexOf("RUNNING") < text.indexOf("OPEN"),
    "sections in that order",
  );
  assert.match(textOf(byId(el, "tk-HA-2")), /HA-2.*Title HA-2/);
  byId(el, "tk-HA-2")._h.on_click({}, fakeCx());
  assert.equal(fake.shared["bakers.detail"].identifier, "HA-2");
  assert.equal(fake.shared["bakers.detail"].tab, "ticket");
});

test("the Tickets screen before any load says so; the project chips filter the rows", () => {
  assert.match(
    textOf(made(OverviewView, fakeCx()).render(fakeCx())),
    /0 tickets · 0 need you · 0 running.*Loading tickets…/,
  );
  seedFeed("mine", {
    at: Date.now(),
    rows: [tk("HA-1"), tk("OT-1", { project: { id: "p2", name: "Other" } })],
  });
  const v = made(OverviewView, fakeCx());
  let el = v.render(fakeCx());
  assert.ok(byId(el, "tk-HA-1") && byId(el, "tk-OT-1"));
  byId(el, "pf-p2")._h.on_click({}, fakeCx());
  el = v.render(fakeCx());
  assert.equal(byId(el, "tk-HA-1"), null);
  assert.ok(byId(el, "tk-OT-1"));
});

test("ago and greeting", () => {
  const now = 10 * 86400000;
  assert.equal(ago(now - 20000, now), "now");
  assert.equal(ago(now - 13 * 60000, now), "13m");
  assert.equal(ago(now - 5 * 3600000, now), "5h");
  assert.equal(ago(now - 2 * 86400000, now), "2d");
  assert.equal(ago(null, now), "");
  assert.equal(greeting(9), "Good morning");
  assert.equal(greeting(15), "Good afternoon");
  assert.equal(greeting(21), "Good evening");
});

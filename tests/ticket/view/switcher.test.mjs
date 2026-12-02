// The ticket switcher (the route ticket.switcher). Copied from tests-bakery/bakers-switcher.test.mjs (plan map
// M5). Its own command loop takes the layout's keys now: "switcher" (Ctrl+Tab) for legacy's "next",
// "switcher:prev" (Ctrl+Shift+Tab) for "prev".
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  fake,
  log,
  reset,
  byId,
  textOf,
  fakeCx,
  seedFeed,
  useBakery,
} from "../../fixtures/bakery.ts";

const { default: Switcher } = await import("../../../mods/bakers/ticket/view/switcher.js");

useBakery();

const row = (identifier, extra = {}) => ({
  identifier,
  title: `Title ${identifier}`,
  state: "qualification",
  branch: `feat/${identifier.toLowerCase()}`,
  changed: null,
  project: { id: "p1", name: "herdr-app" },
  attention: null,
  run: null,
  ...extra,
});
const terminal = (id, address, status = "working") => ({
  address,
  state: "live",
  status,
  labels: { "bakers.ticket": id },
});

let released;
const open = async (cx = fakeCx()) => {
  released = 0;
  cx.focus_handle = () => ({
    focus() {},
    release() {
      released++;
    },
  });
  const v = new Switcher();
  v.init(undefined, cx);
  await cx.settle();
  return { v, cx };
};
const order = (v) => v.items.map((x) => x.r.identifier);
// What the list shows: its row ids in order, and the one that is highlighted.
const rows = (v) => byId(v.render(fakeCx()), "sw-list").kids;
const selected = (v) => rows(v).find((r) => r._a.bg === "#selected")?._a.id;
const keyDown = (v, key, modifiers = {}) => {
  const cx = fakeCx();
  v.render(cx)._h.on_key_down({ key, modifiers }, cx);
  return cx;
};
const mods = (v, control) => v.render(fakeCx())._h.on_modifiers_changed({ modifiers: { control } });
const text = (v, id) => textOf(byId(v.render(fakeCx()), `sw-${id}`));

beforeEach(() => {
  reset();
  fake.props = { overlay: "ov-sw" };
  seedFeed("mine", {
    rows: [row("HA-1"), row("HA-2"), row("HA-3")],
  });
});

test("the list: the shown chat's ticket first, then recently opened, then needs-you, running, the rest", async () => {
  seedFeed("mine", {
    rows: [
      row("HA-1", { changed: 5 }),
      row("HA-2", { changed: 9 }),
      row("HA-3", { run: { number: 1, state: "running" } }),
      row("HA-4", { attention: "review" }),
      row("HA-5", { attention: "plan_ready" }),
      row("HA-6", { attention: "question" }),
      row("HA-7"),
      row("HA-8"),
    ],
  });
  fake.terminals = [terminal("HA-7", "t7")];
  fake.shared["bakery.agent"] = "t7";
  fake.shared["bakers-switcher.recent"] = ["HA-8", "HA-1"];
  const { v } = await open();
  assert.deepEqual(order(v), [
    "HA-7", // the chat on screen
    "HA-8", // recent, in the order opened
    "HA-1",
    "HA-6", // then a question, a ready plan, a review
    "HA-5",
    "HA-4",
    "HA-3", // a run
    "HA-2",
  ]);
  assert.equal(
    selected(v),
    "sw-HA-8",
    "the shown ticket is skipped: Ctrl+Tab goes to the one before",
  );
});

test("the shown chat is found from the focused agent when none is published", async () => {
  fake.terminals = [terminal("HA-3", "t3")];
  fake.agents = [{ address: "t3", focused: true }];
  const { v } = await open();
  assert.deepEqual(order(v), ["HA-3", "HA-1", "HA-2"]);
});

test("with nothing shown the first of the list is selected; among equals the changed most recently is first", async () => {
  seedFeed("mine", {
    rows: [row("HA-1", { changed: 1 }), row("HA-2", { changed: 3 }), row("HA-3", { changed: 2 })],
  });
  const { v } = await open();
  assert.deepEqual(order(v), ["HA-2", "HA-3", "HA-1"]);
  assert.equal(selected(v), "sw-HA-2");
});

test("each ticket shows its state in words", async () => {
  fake.shared["bakers.cli"] = [{ pane: "p9", status: "working", cwd: "/w/feat/ha-9" }];
  seedFeed("mine", {
    rows: [
      row("HA-1", { attention: "review" }),
      row("HA-2", { attention: "plan_ready" }),
      row("HA-3", { attention: "question" }),
      row("HA-4", { attention: "odd_thing" }),
      row("HA-5"), // a terminal that is blocked
      row("HA-6"), // working
      row("HA-7"), // idle
      row("HA-8"), // a terminal with no status yet
      row("HA-9"), // a herdr CLI agent
      row("HA-10", { run: { number: 2, state: "running" } }),
      row("HA-11", { run: { number: 2, state: "failed" } }),
      row("HA-12", { state: "qualification" }),
    ],
  });
  fake.terminals = [
    terminal("HA-5", "t5", "blocked"),
    terminal("HA-6", "t6", "working"),
    terminal("HA-7", "t7", "idle"),
    { address: "t8", state: "live", labels: { "bakers.ticket": "HA-8" } },
    { address: "t0", state: "gone", labels: { "bakers.ticket": "HA-12" } }, // not live: no agent
  ];
  const { v } = await open();
  const word = (id) => text(v, id);
  assert.match(word("HA-1"), /ready for review/);
  assert.match(word("HA-2"), /plan ready/);
  assert.match(word("HA-3"), /asked a question/);
  assert.match(word("HA-4"), /odd_thing/);
  assert.match(word("HA-5"), /waits for you/);
  assert.match(word("HA-6"), /working/);
  assert.match(word("HA-7"), /idle/);
  assert.match(word("HA-8"), /live/);
  assert.match(word("HA-9"), /working · CLI/);
  assert.match(word("HA-10"), /running/);
  assert.match(word("HA-11"), /failed/);
  assert.match(word("HA-12"), /qualification/);
  assert.match(word("HA-12"), /herdr-app/, "the project's name is there too");
});

test("the dot of a ticket: red for a wait, yellow for a plan or review, a spinner at work, a steady dot for an unreachable run", async () => {
  fake.terminals = [terminal("HA-1", "t1", "blocked"), terminal("HA-2", "t2", "working")];
  seedFeed("mine", {
    rows: [
      row("HA-1"),
      row("HA-2"),
      row("HA-3", { attention: "review" }),
      row("HA-4", { run: { number: 1, state: "running" } }),
      row("HA-5"),
    ],
  });
  const { v } = await open();
  const dot = (id) => {
    const x = v.items.find((i) => i.r.identifier === id);
    return v.mark(x, new Proxy({}, { get: (_t, k) => `#${String(k)}` }));
  };
  assert.equal(dot("HA-1")._a.bg, "#ff453a");
  assert.equal(dot("HA-3")._a.bg, "#ffd60a");
  assert.equal(dot("HA-2").tag, "svg");
  assert.equal(dot("HA-4")._a.bg, "#done");
  assert.equal(dot("HA-5")._a.border_color, "#dim", "an outline for the rest");
});

test("the header says whose tickets and how many; no data and no tickets each say so", async () => {
  seedFeed("mine", { scope: "all", rows: [row("HA-1")] });
  const { v } = await open();
  assert.match(textOf(v.render(fakeCx())), /Tickets · all\s+1/);
  seedFeed("mine", { rows: [] });
  const mine = await open();
  assert.match(textOf(mine.v.render(fakeCx())), /Tickets · my conductors\s+0/);
  assert.match(textOf(mine.v.render(fakeCx())), /No open tickets/);
  seedFeed("mine", undefined);
  const none = await open();
  assert.match(textOf(none.v.render(fakeCx())), /Loading tickets/);
});

test("next and prev commands move the selection and wrap around", async () => {
  fake.commands = ["switcher", "switcher"];
  const { v, cx } = await open();
  assert.equal(selected(v), "sw-HA-3");
  assert.ok(cx.notified >= 2, "the window is redrawn after each move");
  fake.commands = ["switcher", "switcher:prev", "switcher:prev"];
  const back = await open();
  assert.equal(selected(back.v), "sw-HA-3", "prev from the first wraps to the last");
});

test("Tab and the arrow keys move; Shift+Tab goes back; Ctrl+Tab and other keys are left alone", async () => {
  const { v } = await open();
  assert.equal(selected(v), "sw-HA-1");
  assert.equal(keyDown(v, "tab").notified, 1);
  assert.equal(selected(v), "sw-HA-2");
  keyDown(v, "down");
  assert.equal(selected(v), "sw-HA-3");
  keyDown(v, "down");
  assert.equal(selected(v), "sw-HA-1", "down wraps");
  keyDown(v, "up");
  assert.equal(selected(v), "sw-HA-3", "up wraps");
  keyDown(v, "tab", { shift: true });
  assert.equal(selected(v), "sw-HA-2");
  assert.equal(
    keyDown(v, "tab", { control: true }).notified,
    0,
    "Ctrl+Tab is the shortcut's, not a key here",
  );
  assert.equal(keyDown(v, "x").notified, 0);
  assert.equal(selected(v), "sw-HA-2");
});

test("a ticket without a terminal in this app: landing asks the Bakery mod to open it", async () => {
  const { v } = await open();
  keyDown(v, "down");
  keyDown(v, "enter");
  assert.equal(fake.shared["bakers.open.request"], "HA-2");
  assert.deepEqual(log.closed, ["ov-sw"], "the switcher closes");
  assert.equal(released, 1, "the keyboard goes back");
  assert.deepEqual(fake.shared["bakers-switcher.recent"], ["HA-2"], "and it is remembered");
  assert.deepEqual(log.run, []);
});

test("a click on a ticket lands on that one, once", async () => {
  const { v } = await open();
  const el = byId(v.render(fakeCx()), "sw-HA-3");
  el._h.on_click();
  el._h.on_click();
  assert.equal(fake.shared["bakers.open.request"], "HA-3");
  assert.deepEqual(log.closed, ["ov-sw"]);
});

test("a ticket of a herdr CLI agent lands through the Bakery mod as well", async () => {
  fake.shared["bakers.cli"] = [{ pane: "p1", status: "working", cwd: "/w/feat/ha-1" }];
  const { v } = await open();
  keyDown(v, "enter");
  assert.equal(fake.shared["bakers.open.request"], "HA-1");
  assert.deepEqual(log.run, []);
});

test("a ticket with a terminal and a tab: its space and tab are selected and the chat is shown", async () => {
  fake.terminals = [terminal("HA-1", "t1")];
  fake.agents = [{ address: "t1", tab: "tab-1", space: "sp-1" }];
  const { v } = await open();
  keyDown(v, "enter");
  assert.deepEqual(log.run, [
    ["space.select", { id: "sp-1" }],
    ["tab.select", { id: "tab-1" }],
    ["agent.focus", { terminal: "t1" }],
    ["layout.select", { stack: "screen", child: "chat" }],
  ]);
  assert.equal(fake.shared["bakery.agent"], "t1");
  assert.equal(fake.shared["bakery.screen"], "chat");
  assert.equal(fake.shared["bakers.open.request"], undefined);
});

test("a ticket with a terminal but no tab: the terminal is kept (gets a tab) and the Bakery mod is asked to focus it", async () => {
  fake.terminals = [terminal("HA-1", "t1")];
  fake.agents = [{ address: "t1" }];
  const { v } = await open();
  const before = Date.now();
  keyDown(v, "enter");
  assert.deepEqual(log.run, [["terminal.keep", { terminal: "t1" }]]);
  const p = fake.shared["bakers.pendingFocus"];
  assert.equal(p.address, "t1");
  assert.ok(p.at >= before && p.at <= Date.now());
});

test("Esc closes without landing, and letting go of Ctrl afterwards does not land", async () => {
  const { v } = await open();
  mods(v, true);
  keyDown(v, "escape");
  assert.deepEqual(log.closed, ["ov-sw"]);
  assert.equal(released, 1);
  mods(v, false);
  keyDown(v, "enter");
  assert.equal(fake.shared["bakers.open.request"], undefined, "nothing opened");
  assert.deepEqual(log.closed, ["ov-sw"], "closed once");
});

test("after Ctrl+Tab, letting go of Ctrl lands the selected ticket", async () => {
  seedFeed("mine", { rows: [row("HA-1"), row("HA-2")] });
  fake.terminals = [terminal("HA-1", "t1")];
  fake.shared["bakery.agent"] = "t1";
  const { v } = await open();
  assert.equal(selected(v), "sw-HA-2");
  mods(v, true);
  assert.deepEqual(log.closed, []);
  mods(v, false);
  assert.equal(fake.shared["bakers.open.request"], "HA-2");
  assert.deepEqual(log.closed, ["ov-sw"]);
});

test("opened with cmd-shift-K (Ctrl never held), letting go of keys stays open", async () => {
  const { v } = await open();
  mods(v, false);
  assert.deepEqual(log.closed, []);
  assert.equal(fake.shared["bakers.open.request"], undefined);
});

test("one at a time: opening the switcher closes the palette and records its own overlay", async () => {
  fake.shared["bakery.palette"] = "pal-ov";
  await open();
  assert.deepEqual(log.closed, ["pal-ov"]);
  assert.equal(fake.shared["bakery.palette"], null);
  assert.equal(fake.shared["bakers-switcher.overlay"], "ov-sw");
});

test("without a palette open nothing is closed", async () => {
  await open();
  assert.deepEqual(log.closed, []);
  assert.equal(fake.shared["bakers-switcher.overlay"], "ov-sw");
});

test("close() clears the switcher's overlay record and gives the keyboard back; a newer overlay's record stays", async () => {
  const { v } = await open();
  v.close();
  assert.equal(fake.shared["bakers-switcher.overlay"], null);
  assert.equal(released, 1);
  fake.shared["bakers-switcher.overlay"] = "ov-other";
  v.close();
  assert.equal(fake.shared["bakers-switcher.overlay"], "ov-other");
});

test("the focus command takes the keyboard back", async () => {
  let focused = 0;
  const cx = fakeCx();
  fake.commands = ["focus"];
  cx.focus_handle = () => ({ focus: () => focused++, release() {} });
  new Switcher().init(undefined, cx);
  await cx.settle();
  assert.equal(focused, 2, "once at opening, once for the command");
});

// Asks and the chat view are experiments, off by default (Task 26): with the switches off the Bakery shows no Asks
// (sidebar, ticket head, palette, cmd-shift-A) and reads no agent screen for them, and a run always shows its
// terminal (no chat, no cards, no Chat | Terminal switch). The test world turns both on; each case here turns
// them off through config.json, as the settings dialog does, and back on where it says so.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  fake,
  log,
  agent,
  space,
  byId,
  textOf,
  fakeCx,
  seedFeed,
  seedChatLog,
  useBakery,
} from "../fixtures/bakery.ts";
import { shippedDefaults } from "../harness";

const { props } = await import("herdr");
const { KEY_CONFIG, DEFAULTS, setting } = await import("../../mods/bakers/shell/store.js");
const {
  screenFor,
  canSwitchView,
  showAgent,
  showSpace,
  syncScreen,
  dispatch,
  shownScreen,
  startBakery,
} = await import("../../mods/bakers/shell/state.js");
const { AsksItem } = await import("../../mods/bakers/ask/view/side-item.js");
const { default: Asks } = await import("../../mods/bakers/ask/view/screen.js");
const { readState } = await import("../../mods/bakers/ask/state.js");
const { TicketHead } = await import("../../mods/bakers/ticket/view/head.js");
const { PaletteView } = await import("../../mods/bakers/ticket/view/palette.js");
const { openDetail } = await import("../../mods/bakers/ticket/state.js");
const { ChatView } = await import("../../mods/bakers/chat/view/chat.js");
const { tabItems, act } = await import("../../mods/bakers/shell/view/menu.js");
const { all, get } = await import("../../mods/bakers/core/registry.js");
const { ResourcesView } = await import("../../mods/bakers/resources/view/panel.js");
const { forgetCommands } = await import("../../mods/bakers/core/helper.js");
const { KEY_ON, KEY_OPEN, panelOpen, forgetResources, forgetCache } = await import(
  "../../mods/bakers/resources/state.js"
);

useBakery();

/** The switches as config.json holds them. */
const switches = (asks, chat) => {
  fake.shared[KEY_CONFIG] = {
    file: { experimental_asks: asks, experimental_chat: chat },
    bad: false,
    text: "{}",
  };
};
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
const row = (extra = {}) => ({
  identifier: "HA-1",
  title: "One",
  state: "working",
  project: { id: "p1", name: "App" },
  labels: [],
  attention: "question",
  run: { number: 1, state: "running" },
  ...extra,
});
const selected = () => log.run.filter(([n]) => n === "layout.select").map(([, a]) => a.child);
const make = (C, cx = fakeCx()) => {
  const v = new C();
  v.init(props(), cx);
  return { v, cx };
};
const palette = () => {
  fake.props = { view: "palette", overlay: "o1", ticket: "HA-1" };
  const cx = fakeCx();
  cx.focus_handle = () => ({ release() {} });
  return make(PaletteView, cx).v;
};
const blocked = {
  address: "t1",
  state: "live",
  turn: 3,
  status: { state: "blocked", kind: "permission", msg: "Allow Bash: npm test" },
  labels: { "bakers.ticket": "HA-1" },
};

beforeEach(() => {
  fake.agents = [agent("t1", "idle", { tab: "tb1" })];
  fake.spaces = [space("sp1", { tabs: [tab("tb1")] })];
  seedFeed("mine", { at: 1, rows: [row()], error: null });
  switches(false, false);
});

test("both switches ship off; the test world turns them on; config.json decides", () => {
  assert.equal(shippedDefaults.experimental_asks, false);
  assert.equal(shippedDefaults.experimental_chat, false);
  assert.equal(DEFAULTS.experimental_asks, true, "the test world");
  assert.equal(setting("experimental_asks"), false);
  assert.equal(setting("experimental_chat"), false);
  switches(true, true);
  assert.equal(setting("experimental_asks"), true);
  assert.equal(setting("experimental_chat"), true);
});

// --- Asks off ---

test("asks off: no Asks row in the sidebar; switched on it comes back at once", () => {
  assert.deepEqual(new AsksItem().render(fakeCx()), []);
  switches(true, false);
  assert.ok(byId(new AsksItem().render(fakeCx()), "side-asks"));
});

test("asks off: the ticket head has Ticket and Run, no Ask tab", () => {
  fake.shared["bakers.detail"] = { identifier: "HA-1", project: "p1", tab: "ticket", at: 1 };
  const head = () => {
    const { v, cx } = make(TicketHead);
    return v.render(cx);
  };
  let el = head();
  assert.ok(byId(el, "detail-ticket"));
  assert.ok(byId(el, "detail-run"));
  assert.equal(byId(el, "detail-ask"), null);
  switches(true, false);
  el = head();
  assert.ok(byId(el, "detail-ask"));
});

test("asks off: cmd-shift-A (and Needs) does nothing", async () => {
  fake.shared["bakery.screen"] = "ticket";
  await dispatch("asks");
  await dispatch("needs");
  assert.equal(shownScreen(), "ticket");
  assert.ok(!selected().includes("asks"));
  switches(true, false);
  await dispatch("asks");
  assert.equal(shownScreen(), "asks");
});

test("asks off: the palette lists no Asks entries, and a waiting ticket opens on its Ticket tab", () => {
  const ids = () =>
    palette()
      .items()
      .map((x) => x.id);
  assert.ok(!ids().includes("g-asks"));
  assert.ok(!ids().includes("t-answer"));
  const need = palette()
    .items()
    .find((x) => x.id === "n-HA-1");
  need.run();
  assert.equal(fake.shared["bakers.detail"].tab, "ticket");
  assert.equal(shownScreen(), "ticket");
  switches(true, false);
  assert.ok(ids().includes("g-asks"));
  assert.ok(ids().includes("t-answer"));
});

test("asks off: the ticket page's Ask tab (a #ask link) opens the Ticket tab", () => {
  openDetail(row(), "ask");
  assert.equal(fake.shared["bakers.detail"].tab, "ticket");
  assert.equal(shownScreen(), "ticket");
});

test("asks off: the Asks screen's timers read no agent screen and load nothing", () => {
  fake.terminals = [blocked];
  let execs = 0;
  fake.exec = () => {
    execs++;
    return { code: 0, stdout: "{}", stderr: "" };
  };
  const { cx } = make(Asks);
  for (const tm of cx.timers) tm.f(cx);
  assert.equal(readState().asks.length, 0);
  assert.equal(execs, 0);
  switches(true, false);
  for (const tm of cx.timers.filter((x) => !x.once)) tm.f(cx);
  assert.equal(readState().asks.length, 1, "on: the engine reads the dialog again");
});

test("asks switched off while the Asks screen shows: the Tickets screen", () => {
  switches(true, false);
  fake.shared["bakery.screen"] = "asks";
  fake.shared["bakers.detail"] = { identifier: "HA-1", project: "p1", tab: "ask", at: 1 };
  const gate = all("bakery.task").find((t) => t.id === "ask.gate");
  gate.run(fakeCx(), {});
  assert.equal(shownScreen(), "asks", "on: it stays");
  switches(false, false);
  gate.run(fakeCx(), {});
  assert.equal(shownScreen(), "overview");
  assert.equal(fake.shared["bakers.detail"], null);
});

// --- the chat off ---

test("chat off: a one-agent tab shows its terminal; no Chat | Terminal switch; switched on the chat comes back", () => {
  const tb = fake.spaces[0].tabs[0];
  assert.equal(screenFor(tb), "tab");
  assert.equal(canSwitchView(tb), false);
  switches(false, true);
  assert.equal(screenFor(tb), "chat");
  assert.equal(canSwitchView(tb), true);
});

test("chat off: showing an agent or a workspace shows the terminal", () => {
  showAgent("t1");
  assert.equal(shownScreen(), "tab");
  showSpace("sp1");
  assert.equal(shownScreen(), "tab");
});

test("chat off: ctrl-` does nothing", async () => {
  fake.shared["bakery.screen"] = "tab";
  const overlays = log.overlays.length;
  await dispatch("terminal");
  assert.equal(shownScreen(), "tab");
  assert.equal(fake.shared["bakery.tab.view"], undefined);
  assert.equal(log.overlays.length, overlays, "no terminal window either");
});

test("chat off: the palette lists no Show run as chat or as terminal; the tab menu no Show chat or panes", () => {
  fake.terminals = [{ address: "t1", state: "live", labels: { "bakers.ticket": "HA-1" } }];
  fake.shared["bakery.screen"] = "tab";
  const labels = () =>
    palette()
      .items()
      .map((x) => x.label);
  assert.ok(labels().includes("Show run"));
  assert.ok(!labels().some((l) => /Show run as/.test(l)));
  const menu = tabItems(fake.spaces[0].tabs[0], { agent: fake.agents[0] }).filter(Boolean);
  assert.ok(!menu.some((i) => /Show (chat|panes)/.test(i.label)));
  switches(false, true);
  assert.ok(labels().includes("Show run as terminal"));
});

test("chat off: the chat's timers poll no cards and read no feed", () => {
  let polled = 0;
  let execs = 0;
  fake.exec = () => {
    execs++;
    return { code: 0, stdout: "", stderr: "" };
  };
  const { v, cx } = make(ChatView);
  v.cards.poll = () => polled++;
  for (const tm of cx.timers) tm.f(cx);
  for (const tm of cx.timers) tm.f(cx);
  assert.equal(polled, 0);
  assert.equal(execs, 0);
  switches(false, true);
  for (const tm of cx.timers) tm.f(cx);
  assert.ok(polled > 0, "on: the cards poll again");
});

test("chat off: the Run tab of a live run shows its terminal", () => {
  fake.terminals = [{ address: "t1", state: "live", labels: { "bakers.ticket": "HA-1" } }];
  fake.agents = [agent("t1", "idle", { tab: "tb1", space: "sp1" })];
  openDetail(row({ terminal: { address: "t1" } }), "run");
  assert.equal(fake.shared["bakers.detail"].tab, "run");
  assert.equal(shownScreen(), "tab");
});

test("chat off: the Run tab of an ended run shows the Ticket tab with a note, and no log is looked up", () => {
  let execs = 0;
  fake.exec = () => {
    execs++;
    return { code: 0, stdout: "", stderr: "" };
  };
  fake.agents = [];
  openDetail(row({ run: { number: 1, state: "done" } }), "run");
  const d = fake.shared["bakers.detail"];
  assert.equal(d.tab, "ticket");
  assert.equal(
    d.note,
    "No live run here. The run's log shows in the chat view (Bakery settings, Experimental).",
  );
  assert.equal(shownScreen(), "ticket");
  assert.equal(execs, 0);
});

test("chat switched off while the chat shows: the tab's terminal; while it shows a run's log: the Tickets screen", () => {
  const owner = {};
  switches(false, true);
  syncScreen(owner);
  assert.equal(shownScreen(), "chat", "on: the chat");
  switches(false, false);
  syncScreen(owner);
  assert.equal(shownScreen(), "tab");
  switches(false, true);
  seedChatLog({ identifier: "HA-1" });
  fake.shared["bakery.screen"] = "chat";
  syncScreen(owner);
  assert.equal(shownScreen(), "chat");
  switches(false, false);
  syncScreen(owner);
  assert.equal(shownScreen(), "overview");
  assert.equal(fake.shared["bakery.chat.log.rev"], null);
});

test("Needs you stays: the palette lists the ticket that waits", () => {
  assert.ok(
    palette()
      .items()
      .some((x) => x.id === "n-HA-1"),
  );
});

test("asks off: the ticket page's next step answers an agent's dialog in its run, and a ticket's question has no button", async () => {
  const { TicketView } = await import("../../mods/bakers/ticket/view/page.js");
  const page = () => {
    fake.shared["bakers.ticket.open"] = "HA-1";
    const { v, cx } = make(TicketView);
    return { el: v.render(cx), cx };
  };
  // The ticket's own question: nothing in the Bakery answers it while Asks are off.
  let { el } = page();
  assert.equal(byId(el, "tk-next"), null);
  // An agent at a dialog: Answer opens the Run tab (its terminal).
  fake.terminals = [blocked];
  seedFeed("mine", {
    at: 1,
    rows: [row({ attention: null, terminal: { address: "t1", status: "blocked" } })],
    error: null,
  });
  ({ el } = page());
  byId(el, "tk-next")._h.on_click({}, fakeCx());
  assert.equal(fake.shared["bakers.detail"].tab, "run");
  switches(true, false);
  seedFeed("mine", { at: 1, rows: [row()], error: null });
  ({ el } = page());
  byId(el, "tk-next")._h.on_click({}, fakeCx());
  assert.equal(fake.shared["bakers.detail"].tab, "ask", "on: the Ask tab");
});

// --- fix round 1 ---

test("asks on, chat off: an Asks card's Open terminal shows the run's terminal, never the chat", () => {
  switches(true, false);
  fake.terminals = [{ address: "t1", state: "live" }];
  fake.agents = [agent("t1", "idle", { tab: "tb1", space: "sp1" })];
  const { v } = make(Asks);
  log.run.length = 0;
  assert.equal(v.openTerminal("t1", null), true);
  assert.deepEqual(selected(), ["tab"]);
  assert.equal(shownScreen(), "tab");
  switches(true, true);
  v.openTerminal("t1", null);
  assert.equal(shownScreen(), "chat", "on: the chat");
});

test("flipping the chat switch moves no screen but a shown chat: Tickets, a ticket page and Asks stay", () => {
  const owner = {};
  switches(true, true);
  syncScreen(owner);
  assert.equal(shownScreen(), "chat");
  for (const s of ["overview", "ticket", "asks"]) {
    fake.shared["bakery.screen"] = s;
    switches(true, false);
    syncScreen(owner);
    assert.equal(shownScreen(), s, `off on ${s}`);
    switches(true, true);
    syncScreen(owner);
    assert.equal(shownScreen(), s, `on on ${s}`);
  }
  // A tab change after a flip still shows that tab's screen, from a tab's screen (Asks stay, Task 27).
  fake.shared["bakery.screen"] = "chat";
  fake.spaces = [space("sp1", { tabs: [tab("tb1", { active: false }), tab("tb2")] })];
  syncScreen(owner);
  assert.equal(shownScreen(), "tab");
});

test("chat off: the Bakery's start shows the terminal at once, not the empty chat first", () => {
  startBakery(fakeCx(), {}, false);
  assert.equal(shownScreen(), "tab");
  assert.ok(!selected().includes("chat"));
});

test("chat off: the tab menu keeps Remove helper; the screen shows only its card, then the terminal again", async () => {
  fake.agents = [agent("box/t7", "idle", { tab: "tb1" })];
  const item = tabItems(fake.spaces[0].tabs[0], { agent: fake.agents[0] })
    .filter(Boolean)
    .find((i) => i.label === "Remove helper from box…");
  assert.ok(item, "the row stays");
  const menu = tabItems(fake.spaces[0].tabs[0], { agent: fake.agents[0] }).filter(Boolean);
  assert.ok(!menu.some((i) => /Show (chat|panes)/.test(i.label)), "the chat rows hide");
  const owner = {};
  syncScreen(owner);
  assert.equal(shownScreen(), "tab");
  act(item);
  syncScreen(owner);
  assert.equal(shownScreen(), "chat", "the card shows while it asks");
  let execs = 0;
  fake.exec = () => {
    execs++;
    return { code: 0, stdout: "", stderr: "" };
  };
  const { v, cx } = make(ChatView);
  v.tick(cx);
  const el = v.render(cx);
  assert.match(textOf(el), /Remove the Flockbook helper from box\?/);
  assert.doesNotMatch(textOf(el), /No agent to show|Loading|log yet/);
  assert.equal(execs, 0, "no feed read");
  // A failed removal keeps the ask, so its card and the message stay on the screen.
  fake.exec = () => ({ code: 1, stdout: "", stderr: "timed out" });
  byId(el, "helper-remove")._h.on_click({}, cx);
  await cx.settle();
  syncScreen(owner);
  assert.equal(shownScreen(), "chat");
  v.tick(cx);
  assert.match(textOf(v.render(cx)), /timed out/);
  byId(v.render(cx), "helper-keep")._h.on_click({}, cx);
  syncScreen(owner);
  assert.equal(shownScreen(), "tab");
});

test("chat on: a failed removal clears the ask as before, so the next ask starts fresh", async () => {
  switches(true, true);
  fake.agents = [agent("box/t7", "idle", { tab: "tb1" })];
  const item = tabItems(fake.spaces[0].tabs[0], { agent: fake.agents[0] })
    .filter(Boolean)
    .find((i) => i.label === "Remove helper from box…");
  act(item);
  const { v, cx } = make(ChatView);
  v.tick(cx);
  fake.exec = () => ({ code: 1, stdout: "", stderr: "timed out" });
  byId(v.render(cx), "helper-remove")._h.on_click({}, cx);
  await cx.settle();
  assert.equal(fake.shared["bakery.helper.remove"] ?? null, null);
});

// Resources reads the same transcript as the chat view, so it follows the chat switch.
const resourcesWorld = () => {
  forgetResources();
  forgetCache();
  forgetCommands(); // the helper's command list is module state another file may have filled
  fake.shared[KEY_ON] = true;
  fake.shared["bakery.window.width"] = 1400;
  fake.shared["bakery.window.height"] = 900;
};

test("chat off: cmd-shift-R does nothing; on, it opens the Resources window", () => {
  resourcesWorld();
  dispatch("resources");
  assert.equal(log.overlays.length, 0);
  assert.equal(panelOpen(), false);
  switches(false, true);
  dispatch("resources");
  assert.equal(log.overlays.length, 1);
  assert.equal(panelOpen(), true);
});

test("chat off: the resources.poll task makes no helper call; on, it asks the helper", async () => {
  resourcesWorld();
  let execs = 0;
  fake.exec = () => {
    execs++;
    return { code: 0, stdout: "", stderr: "" };
  };
  const task = get("bakery.task", "resources.poll");
  task.run(fakeCx());
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(execs, 0);
  switches(false, true);
  task.run(fakeCx());
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(execs > 0, "on: the helper is asked");
});

test("an open Resources window closes when the chat switch goes off, and stays while it is on", () => {
  resourcesWorld();
  switches(false, true);
  dispatch("resources");
  assert.equal(panelOpen(), true);
  const id = fake.shared[KEY_OPEN];
  fake.props = { view: "resources.panel", overlay: id };
  const { cx } = make(ResourcesView);
  for (const tm of cx.timers) tm.f(cx);
  assert.equal(panelOpen(), true, "on: stays");
  switches(false, false);
  for (const tm of cx.timers) tm.f(cx);
  assert.equal(panelOpen(), false);
  assert.ok(log.closed.includes(id), "the window was closed");
});
